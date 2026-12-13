package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type studentSessionStub func(context.Context, string) (string, error)

func (s studentSessionStub) FindActiveStudentSession(ctx context.Context, hash string) (string, error) {
	return s(ctx, hash)
}

func TestStudentAuthUsesSessionIdentity(t *testing.T) {
	store := studentSessionStub(func(_ context.Context, hash string) (string, error) {
		if hash != "770e607624d689265ca6c44884d0807d9b054d23c473c106c72be9de08b7376c" {
			return "", service.ErrSessionNotFound
		}
		return "own-student", nil
	})
	h := StudentAuth(store, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if studentID(r) != "own-student" {
			t.Errorf("wrong student: %s", studentID(r))
		}
		w.WriteHeader(204)
	}))
	for _, tc := range []struct {
		token string
		want  int
	}{{"", 401}, {"Bearer expired-or-other-role", 401}, {"Basic good", 401}, {"Bearer good", 204}} {
		r := httptest.NewRequest("GET", "/private?student_id=another", nil)
		r.Header.Set("Authorization", tc.token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Errorf("%q: got %d want %d", tc.token, w.Code, tc.want)
		}
	}
}
