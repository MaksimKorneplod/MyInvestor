package handler

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type studentRegistrationFunc func(context.Context, string, service.StudentRegistrationInput) (service.StudentRegistrationResult, error)

func (f studentRegistrationFunc) Register(ctx context.Context, schoolID string, input service.StudentRegistrationInput) (service.StudentRegistrationResult, error) {
	return f(ctx, schoolID, input)
}

func studentRegistrationRouter(s studentRegistrationService) http.Handler {
	sum := sha256.Sum256([]byte("school-token"))
	auth := schoolSessionStoreStub{wantHash: hex.EncodeToString(sum[:]), schoolID: "school-from-token"}
	mux := http.NewServeMux()
	mux.Handle("POST /api/v1/schools/students", SchoolAuth(auth, StudentRegistration(s)))
	return mux
}

const studentCreationBody = `{"login":"learner","email":"learner@example.com","expirationDate":"2099-12-31"}`

func TestStudentRegistrationRequiresSchool(t *testing.T) {
	s := studentRegistrationFunc(func(context.Context, string, service.StudentRegistrationInput) (service.StudentRegistrationResult, error) {
		t.Fatal("unauthorized request reached service")
		return service.StudentRegistrationResult{}, nil
	})
	for _, auth := range []string{"", "Basic school-token", "Bearer", "Bearer invalid", "Bearer student-token", "Bearer " + strings.Repeat("x", 257)} {
		request := httptest.NewRequest(http.MethodPost, "/api/v1/schools/students", strings.NewReader(studentCreationBody))
		request.Header.Set("Authorization", auth)
		w := httptest.NewRecorder()
		studentRegistrationRouter(s).ServeHTTP(w, request)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("auth %q: status %d", auth, w.Code)
		}
	}
	w := httptest.NewRecorder()
	StudentRegistration(s).ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(studentCreationBody)))
	if w.Code != http.StatusUnauthorized {
		t.Fatal("unwrapped handler must fail closed")
	}
}

func TestStudentRegistrationRejectsUntrustedFieldsAndMalformedBodies(t *testing.T) {
	s := studentRegistrationFunc(func(context.Context, string, service.StudentRegistrationInput) (service.StudentRegistrationResult, error) {
		t.Fatal("invalid body reached service")
		return service.StudentRegistrationResult{}, nil
	})
	for _, body := range []string{
		`{"school_id":"other"}`, `{"schoolId":"other"}`, `{"password":"chosen"}`, `{"balanceMinorUnits":999999}`, `{"entryDate":"2000-01-01"}`,
		`{"login":1}`, `[]`, `{`, studentCreationBody + `{}`, strings.Repeat(" ", 8193) + studentCreationBody,
	} {
		request := httptest.NewRequest(http.MethodPost, "/api/v1/schools/students", strings.NewReader(body))
		request.Header.Set("Authorization", "Bearer school-token")
		w := httptest.NewRecorder()
		studentRegistrationRouter(s).ServeHTTP(w, request)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("body %.100q: status %d", body, w.Code)
		}
	}
}

func TestStudentRegistrationUsesContextSchoolAndDoesNotCacheCredentials(t *testing.T) {
	s := studentRegistrationFunc(func(_ context.Context, schoolID string, input service.StudentRegistrationInput) (service.StudentRegistrationResult, error) {
		if schoolID != "school-from-token" || input.Login != "learner" {
			t.Fatalf("school=%q input=%+v", schoolID, input)
		}
		return service.StudentRegistrationResult{CreatedStudent: service.CreatedStudent{StudentID: "student", SchoolID: schoolID, BalanceMinor: 100000}, InitialPassword: "generated-secret"}, nil
	})
	request := httptest.NewRequest(http.MethodPost, "/api/v1/schools/students?school_id=other&schoolId=other", strings.NewReader(studentCreationBody))
	request.Header.Set("Authorization", "bEaReR school-token")
	request.Header.Set("X-School-ID", "other")
	w := httptest.NewRecorder()
	studentRegistrationRouter(s).ServeHTTP(w, request)
	if w.Code != http.StatusCreated || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("status=%d headers=%v body=%s", w.Code, w.Header(), w.Body)
	}
	var result service.StudentRegistrationResult
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.SchoolID != "school-from-token" || result.InitialPassword != "generated-secret" || result.BalanceMinor != 100000 {
		t.Fatal("unexpected response")
	}
}

func TestStudentRegistrationHTTPFailures(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{service.ErrInvalidRegistration, 400, "validation_error"},
		{service.ErrAccountExists, 409, "account_exists"},
		{service.ErrSessionNotFound, 401, "unauthorized"},
		{errors.New("private database details"), 500, "internal"},
	} {
		s := studentRegistrationFunc(func(context.Context, string, service.StudentRegistrationInput) (service.StudentRegistrationResult, error) {
			return service.StudentRegistrationResult{InitialPassword: "must-not-leak"}, tc.err
		})
		request := httptest.NewRequest(http.MethodPost, "/api/v1/schools/students", strings.NewReader(studentCreationBody))
		request.Header.Set("Authorization", "Bearer school-token")
		w := httptest.NewRecorder()
		studentRegistrationRouter(s).ServeHTTP(w, request)
		var body struct {
			Error string `json:"error"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if w.Code != tc.status || body.Error != tc.code || strings.Contains(w.Body.String(), "must-not-leak") || strings.Contains(w.Body.String(), "private database details") {
			t.Fatalf("status=%d body=%s", w.Code, w.Body)
		}
	}
}

func TestStudentRegistrationLimitsConcurrentHashing(t *testing.T) {
	entered, release := make(chan struct{}, 2), make(chan struct{})
	s := studentRegistrationFunc(func(context.Context, string, service.StudentRegistrationInput) (service.StudentRegistrationResult, error) {
		entered <- struct{}{}
		<-release
		return service.StudentRegistrationResult{}, nil
	})
	h := studentRegistrationRouter(s)
	request := func() *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/schools/students", strings.NewReader(studentCreationBody))
		r.Header.Set("Authorization", "Bearer school-token")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	done := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		go func() { done <- request() }()
	}
	for range 2 {
		<-entered
	}
	w := request()
	close(release)
	for range 2 {
		if got := <-done; got.Code != 201 {
			t.Errorf("in-flight status=%d", got.Code)
		}
	}
	if w.Code != 503 {
		t.Fatalf("overload status=%d", w.Code)
	}
	if request().Code != 201 {
		t.Fatal("capacity not released")
	}
}
