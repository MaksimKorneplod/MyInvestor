package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type studentLoginService interface {
	Authenticate(ctx context.Context, email, password string) (service.LoginSession, error)
}

func StudentLogin(s studentLoginService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Method not allowed."})
			return
		}

		var input struct {
			Email    string `json:"email"`
			Password string `json:"password"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 8192)
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&input); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request."})
			return
		}
		if err := decoder.Decode(new(any)); err != io.EOF {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request."})
			return
		}
		if strings.TrimSpace(input.Email) == "" || input.Password == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Email and password are required."})
			return
		}

		session, err := s.Authenticate(r.Context(), input.Email, input.Password)
		switch {
		case errors.Is(err, service.ErrInvalidCredentials):
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Invalid email or password."})
		case errors.Is(err, service.ErrAccessNotStarted):
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Account access has not started yet."})
		case errors.Is(err, service.ErrAccessExpired):
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Account access has expired."})
		case errors.Is(err, service.ErrAccessSuspended):
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Account access has been suspended."})
		case err != nil:
			slog.Error("student login failed", "error", err)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Internal server error."})
		default:
			writeJSON(w, http.StatusOK, session)
		}
	}
}
