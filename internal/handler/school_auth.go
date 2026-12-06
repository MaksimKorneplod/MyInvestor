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

type schoolSessionStore interface {
	FindActiveSchoolSession(ctx context.Context, tokenHash string) (string, error)
}

type schoolIDKey struct{}

func schoolIDFromRequest(r *http.Request) string {
	schoolID, _ := r.Context().Value(schoolIDKey{}).(string)
	return schoolID
}

func SchoolAuth(store schoolSessionStore, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		parts := strings.Fields(r.Header.Get("Authorization"))
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || len(parts[1]) > 256 {
			writeError(w, http.StatusUnauthorized, "unauthorized", "Valid school bearer token required.")
			return
		}
		sum := sha256.Sum256([]byte(parts[1]))
		schoolID, err := store.FindActiveSchoolSession(r.Context(), hex.EncodeToString(sum[:]))
		if errors.Is(err, service.ErrSessionNotFound) {
			writeError(w, http.StatusUnauthorized, "unauthorized", "Valid school bearer token required.")
			return
		}
		if err != nil {
			if r.Context().Err() != nil {
				return
			}
			slog.Error("school session lookup failed", "error", err)
			writeError(w, http.StatusInternalServerError, "internal", "Internal server error.")
			return
		}
		ctx := context.WithValue(r.Context(), schoolIDKey{}, schoolID)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}
