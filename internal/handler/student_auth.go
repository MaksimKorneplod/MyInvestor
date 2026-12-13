package handler

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type StudentSessionStore interface {
	FindActiveStudentSession(context.Context, string) (string, error)
}

type studentIdentityKey struct{}

func studentID(r *http.Request) string {
	id, _ := r.Context().Value(studentIdentityKey{}).(string)
	return id
}

func bearerHash(r *http.Request) string {
	parts := strings.Fields(r.Header.Get("Authorization"))
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || len(parts[1]) > 256 {
		return ""
	}
	hash := sha256.Sum256([]byte(parts[1]))
	return hex.EncodeToString(hash[:])
}

func StudentAuth(store StudentSessionStore, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		id, err := authenticateStudent(r, store)
		if !writeSessionError(w, r, err) {
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), studentIdentityKey{}, id)))
		}
	})
}

func authenticateStudent(r *http.Request, store StudentSessionStore) (string, error) {
	hash := bearerHash(r)
	if hash == "" {
		return "", service.ErrSessionNotFound
	}
	return store.FindActiveStudentSession(r.Context(), hash)
}

func Logout(revoke func(context.Context, string) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		hash := bearerHash(r)
		if hash == "" {
			writeSessionError(w, r, service.ErrSessionNotFound)
			return
		}
		if !writeSessionError(w, r, revoke(r.Context(), hash)) {
			w.WriteHeader(http.StatusNoContent)
		}
	}
}

func writeSessionError(w http.ResponseWriter, r *http.Request, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(r.Context().Err(), context.DeadlineExceeded):
		writeError(w, http.StatusGatewayTimeout, "request_timeout", "Session lookup timed out.")
	case errors.Is(err, service.ErrSessionNotFound):
		w.Header().Set("WWW-Authenticate", "Bearer")
		writeError(w, http.StatusUnauthorized, "unauthorized", "Valid bearer token required.")
	case r.Context().Err() == nil:
		slog.Error("session operation failed", "error", err)
		writeError(w, http.StatusInternalServerError, "internal", "Internal server error.")
	}
	return true
}
