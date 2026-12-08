package service

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"
)

type StudentRegistrationInput struct {
	Login          string `json:"login"`
	Email          string `json:"email"`
	ExpirationDate string `json:"expirationDate"`
}

type CreatedStudent struct {
	StudentID      string `json:"studentId"`
	SchoolID       string `json:"schoolId"`
	Login          string `json:"login"`
	Email          string `json:"email"`
	EntryDate      string `json:"entryDate"`
	ExpirationDate string `json:"expirationDate"`
	BalanceMinor   int64  `json:"balanceMinorUnits"`
}

type StudentRegistrationResult struct {
	CreatedStudent
	InitialPassword string `json:"initialPassword"`
}

type StudentRegistrationStore interface {
	CreateStudent(ctx context.Context, schoolID, login, email, passwordHash string, entryDate, expirationDate time.Time) (CreatedStudent, error)
}

type StudentRegistration struct{ Store StudentRegistrationStore }

// Register accepts the school ID from the authenticated request context only.
// Plaintext credentials never enter the persistence layer.
func (s StudentRegistration) Register(ctx context.Context, schoolID string, input StudentRegistrationInput) (StudentRegistrationResult, error) {
	if schoolID == "" {
		return StudentRegistrationResult{}, ErrSessionNotFound
	}
	if s.Store == nil {
		return StudentRegistrationResult{}, errors.New("student registration store is nil")
	}
	input.Login = strings.TrimSpace(input.Login)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	address, emailErr := mail.ParseAddress(input.Email)
	validLogin := input.Login != "" && utf8.RuneCountInString(input.Login) <= 50 && !strings.ContainsRune(input.Login, '\x00')
	validEmail := len(input.Email) <= 254 && emailErr == nil && address.Address == input.Email && strings.Contains(input.Email, "@")
	expiration, dateErr := time.Parse(time.DateOnly, input.ExpirationDate)
	entry := calendarDateUTC(time.Now().UTC())
	if !validLogin || !validEmail || dateErr != nil || expiration.Before(entry) {
		return StudentRegistrationResult{}, fmt.Errorf("%w: login (1–50 characters), valid email and expirationDate (YYYY-MM-DD, today or later in UTC) are required", ErrInvalidRegistration)
	}
	if err := ctx.Err(); err != nil {
		return StudentRegistrationResult{}, err
	}
	// 192 random bits, encoded as 32 URL-safe characters. Returned only on success.
	secret := make([]byte, 24)
	if _, err := rand.Read(secret); err != nil {
		return StudentRegistrationResult{}, fmt.Errorf("generate initial password: %w", err)
	}
	password := base64.RawURLEncoding.EncodeToString(secret)
	hash, err := HashPassword(password)
	if err != nil {
		return StudentRegistrationResult{}, fmt.Errorf("hash initial password: %w", err)
	}
	student, err := s.Store.CreateStudent(ctx, schoolID, input.Login, input.Email, hash, entry, expiration)
	if err != nil {
		return StudentRegistrationResult{}, err
	}
	return StudentRegistrationResult{CreatedStudent: student, InitialPassword: password}, nil
}
