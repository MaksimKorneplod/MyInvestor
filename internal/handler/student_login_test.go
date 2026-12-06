package handler

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type studentLoginServiceStub struct {
	session  service.LoginSession
	err      error
	email    string
	password string
	calls    int
}

func (s *studentLoginServiceStub) Authenticate(_ context.Context, email, password string) (service.LoginSession, error) {
	s.calls++
	s.email = email
	s.password = password
	return s.session, s.err
}

func TestStudentLoginSuccess(t *testing.T) {
	login := &studentLoginServiceStub{
		session: service.LoginSession{
			AccessToken: "opaque-token",
			TokenType:   "Bearer",
			ExpiresIn:   60,
		},
	}
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/v1/student/login",
		strings.NewReader(`{"email":"student@example.com","password":"student-password"}`))

	StudentLogin(login).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d: %s", recorder.Code, http.StatusOK, recorder.Body)
	}
	if got := recorder.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q, want application/json; charset=utf-8", got)
	}
	want := `{"accessToken":"opaque-token","tokenType":"Bearer","expiresIn":60}` + "\n"
	if recorder.Body.String() != want {
		t.Fatalf("body = %q, want %q", recorder.Body.String(), want)
	}
}

func TestStudentLoginInvalidCredentialsAreIndistinguishable(t *testing.T) {
	tests := []struct {
		name string
		body string
		err  error
	}{
		{
			name: "unknown email",
			body: `{"email":"unknown@example.com","password":"wrong-password"}`,
			err:  service.ErrInvalidCredentials,
		},
		{
			name: "wrong password",
			body: `{"email":"student@example.com","password":"wrong-password"}`,
			err:  service.ErrInvalidCredentials,
		},
	}

	var firstStatus int
	var firstBody string
	for i, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			request := httptest.NewRequest(http.MethodPost, "/api/v1/student/login",
				strings.NewReader(tt.body))
			StudentLogin(&studentLoginServiceStub{err: tt.err}).ServeHTTP(recorder, request)

			if recorder.Code != http.StatusUnauthorized {
				t.Fatalf("status = %d, want %d", recorder.Code, http.StatusUnauthorized)
			}
			if got := recorder.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
				t.Fatalf("Content-Type = %q, want application/json; charset=utf-8", got)
			}
			if want := "{\"error\":\"Invalid email or password.\"}\n"; recorder.Body.String() != want {
				t.Fatalf("body = %q, want %q", recorder.Body.String(), want)
			}
			if i == 0 {
				firstStatus = recorder.Code
				firstBody = recorder.Body.String()
			} else if recorder.Code != firstStatus || recorder.Body.String() != firstBody {
				t.Fatalf("invalid-credential response differs: status=%d body=%q; want status=%d body=%q",
					recorder.Code, recorder.Body.String(), firstStatus, firstBody)
			}
		})
	}
}

func TestStudentLoginAccessForbidden(t *testing.T) {
	for _, tt := range []struct {
		name string
		err  error
		body string
	}{
		{
			name: "access not started",
			err:  service.ErrAccessNotStarted,
			body: "{\"error\":\"Account access has not started yet.\"}\n",
		},
		{
			name: "access expired",
			err:  service.ErrAccessExpired,
			body: "{\"error\":\"Account access has expired.\"}\n",
		},
		{
			name: "access suspended",
			err:  service.ErrAccessSuspended,
			body: "{\"error\":\"Account access has been suspended.\"}\n",
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			request := httptest.NewRequest(http.MethodPost, "/api/v1/student/login",
				strings.NewReader(`{"email":"student@example.com","password":"student-password"}`))
			StudentLogin(&studentLoginServiceStub{err: tt.err}).ServeHTTP(recorder, request)

			if recorder.Code != http.StatusForbidden {
				t.Fatalf("status = %d, want %d", recorder.Code, http.StatusForbidden)
			}
			if got := recorder.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
				t.Fatalf("Content-Type = %q, want application/json; charset=utf-8", got)
			}
			if recorder.Body.String() != tt.body {
				t.Fatalf("body = %q, want %q", recorder.Body.String(), tt.body)
			}
			for _, privateValue := range []string{"student@example.com", "student-password", "student-id"} {
				if strings.Contains(recorder.Body.String(), privateValue) {
					t.Fatalf("response contains private account data %q", privateValue)
				}
			}
		})
	}
}

func TestStudentLoginInvalidCredentialsTakePrecedence(t *testing.T) {
	wrappedErr := fmt.Errorf("wrapped authentication failure: %w",
		errors.Join(service.ErrInvalidCredentials, service.ErrAccessNotStarted))
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/v1/student/login",
		strings.NewReader(`{"email":"student@example.com","password":"student-password"}`))
	StudentLogin(&studentLoginServiceStub{err: wrappedErr}).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusUnauthorized)
	}
	if want := "{\"error\":\"Invalid email or password.\"}\n"; recorder.Body.String() != want {
		t.Fatalf("body = %q, want %q", recorder.Body.String(), want)
	}
}

func TestStudentLoginRejectsInvalidRequest(t *testing.T) {
	valid := `{"email":"student@example.com","password":"student-password"}`
	for _, tt := range []struct {
		name string
		body string
	}{
		{name: "malformed JSON", body: `{`},
		{name: "null", body: `null`},
		{name: "missing fields", body: `{}`},
		{name: "empty email", body: `{"email":" ","password":"student-password"}`},
		{name: "empty password", body: `{"email":"student@example.com","password":""}`},
		{name: "non-string field", body: `{"email":12,"password":"student-password"}`},
		{name: "unknown field", body: `{"email":"student@example.com","password":"student-password","extra":true}`},
		{name: "multiple JSON objects", body: valid + valid},
		{name: "oversized body", body: strings.Repeat("x", 9000)},
	} {
		t.Run(tt.name, func(t *testing.T) {
			login := &studentLoginServiceStub{}
			recorder := httptest.NewRecorder()
			request := httptest.NewRequest(http.MethodPost, "/api/v1/student/login", strings.NewReader(tt.body))
			StudentLogin(login).ServeHTTP(recorder, request)

			if recorder.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d: %s", recorder.Code, http.StatusBadRequest, recorder.Body)
			}
			if login.calls != 0 {
				t.Fatal("service was called for an invalid request")
			}
		})
	}
}

func TestStudentLoginDoesNotExposeInternalErrorOrLogPassword(t *testing.T) {
	const password = "secret-login-password"
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/v1/student/login",
		strings.NewReader(`{"email":"student@example.com","password":"`+password+`"}`))
	StudentLogin(&studentLoginServiceStub{err: errors.New("private database details")}).
		ServeHTTP(recorder, request)

	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusInternalServerError)
	}
	if strings.Contains(recorder.Body.String(), "private database details") {
		t.Fatal("internal error leaked in response")
	}
	if strings.Contains(logs.String(), password) {
		t.Fatal("password leaked in logs")
	}
}

func TestStudentLoginRejectsNonPostMethod(t *testing.T) {
	mux := http.NewServeMux()
	mux.Handle("POST /api/v1/student/login", StudentLogin(&studentLoginServiceStub{}))
	recorder := httptest.NewRecorder()

	mux.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/student/login", nil))

	if recorder.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusMethodNotAllowed)
	}
}
