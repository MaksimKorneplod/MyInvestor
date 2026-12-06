package handler

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type schoolSessionStoreStub struct {
	wantHash string
	schoolID string
	err      error
}

func (s schoolSessionStoreStub) FindActiveSchoolSession(_ context.Context, tokenHash string) (string, error) {
	if tokenHash != s.wantHash && s.err == nil {
		return "", service.ErrSessionNotFound
	}
	return s.schoolID, s.err
}

func TestSchoolAuthRequiresActiveSchoolBearerToken(t *testing.T) {
	const token = "opaque-school-token"
	sum := sha256.Sum256([]byte(token))
	store := schoolSessionStoreStub{wantHash: hex.EncodeToString(sum[:]), schoolID: "school-id"}
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if got := schoolIDFromRequest(r); got != store.schoolID {
			t.Errorf("school ID = %q, want %q", got, store.schoolID)
		}
		w.WriteHeader(http.StatusNoContent)
	})
	handler := SchoolAuth(store, next)

	for _, authorization := range []string{"", "Bearer", "Basic " + token, "Bearer invalid"} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodGet, "/api/v1/schools/students", nil)
		if authorization != "Bearer invalid" {
			request.Header.Set("Authorization", authorization)
			SchoolAuth(schoolSessionStoreStub{err: service.ErrSessionNotFound}, next).ServeHTTP(recorder, request)
		} else {
			request.Header.Set("Authorization", "Bearer invalid")
			handler.ServeHTTP(recorder, request)
		}
		if recorder.Code != http.StatusUnauthorized {
			t.Fatalf("authorization %q status = %d, want %d", authorization, recorder.Code, http.StatusUnauthorized)
		}
	}

	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/api/v1/schools/students", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusNoContent {
		t.Fatalf("valid school token status = %d, want %d", recorder.Code, http.StatusNoContent)
	}
}

func TestSchoolAuthDoesNotExposeStoreErrors(t *testing.T) {
	handler := SchoolAuth(schoolSessionStoreStub{err: errors.New("private database error")}, http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		t.Fatal("next handler called after a store error")
	}))
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/api/v1/schools/students", nil)
	request.Header.Set("Authorization", "Bearer token")
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusInternalServerError)
	}
	if recorder.Body.String() == "" || strings.Contains(recorder.Body.String(), "private database error") {
		t.Fatalf("unexpected error response: %s", recorder.Body)
	}
}
