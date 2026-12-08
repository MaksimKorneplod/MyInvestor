package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type studentRegistrationService interface {
	Register(context.Context, string, service.StudentRegistrationInput) (service.StudentRegistrationResult, error)
}

// StudentRegistration must be wrapped with SchoolAuth when mounted.
func StudentRegistration(s studentRegistrationService) http.HandlerFunc {
	inFlight := make(chan struct{}, 2)
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		schoolID := schoolIDFromRequest(r)
		if schoolID == "" {
			writeError(w, http.StatusUnauthorized, "unauthorized", "Valid school bearer token required.")
			return
		}
		var input service.StudentRegistrationInput
		r.Body = http.MaxBytesReader(w, r.Body, 8192)
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&input); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_request", "Expected login, email and expirationDate only.")
			return
		}
		if err := decoder.Decode(new(any)); err != io.EOF {
			writeError(w, http.StatusBadRequest, "invalid_request", "Expected exactly one JSON object.")
			return
		}
		select {
		case inFlight <- struct{}{}:
			defer func() { <-inFlight }()
		default:
			writeError(w, http.StatusServiceUnavailable, "registration_busy", "Too many registrations; retry later.")
			return
		}
		student, err := s.Register(r.Context(), schoolID, input)
		switch {
		case errors.Is(err, service.ErrInvalidRegistration):
			writeError(w, http.StatusBadRequest, "validation_error", err.Error())
		case errors.Is(err, service.ErrAccountExists):
			writeError(w, http.StatusConflict, "account_exists", "Email or login already registered.")
		case errors.Is(err, service.ErrSessionNotFound):
			writeError(w, http.StatusUnauthorized, "unauthorized", "Valid school bearer token required.")
		case err != nil:
			if r.Context().Err() != nil {
				return
			}
			slog.Error("student registration failed", "error", err)
			writeError(w, http.StatusInternalServerError, "internal", "Unable to create student.")
		default:
			writeJSON(w, http.StatusCreated, student)
		}
	}
}
