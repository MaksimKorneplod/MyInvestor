package service

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
)

var (
	ErrAccessNotStarted = errors.New("access has not started")
	ErrAccessExpired    = errors.New("access expired")
	ErrAccessSuspended  = errors.New("access suspended")
)

type StudentLoginStore interface {
	// FindStudent returns entry_date before expiration_date and suspension state.
	FindStudent(ctx context.Context, email string) (studentID, passwordHash string, entryDate, expirationDate time.Time, suspended bool, err error)
	CreateStudentSession(ctx context.Context, studentID, tokenHash string, expiresAt time.Time) error
}

type StudentLogin struct {
	Store          StudentLoginStore
	now            func() time.Time
	verifyPassword func(password, hash string) error
	random         io.Reader
}

func (s StudentLogin) Authenticate(ctx context.Context, email, password string) (LoginSession, error) {
	if s.Store == nil {
		return LoginSession{}, errors.New("student login store is nil")
	}
	email = strings.ToLower(strings.TrimSpace(email))
	studentID, hash, entryDate, expirationDate, suspended, err := s.Store.FindStudent(ctx, email)
	if err != nil {
		if errors.Is(err, ErrAccountNotFound) {
			verifyPassword := s.passwordVerifier()
			if verifyErr := verifyPassword(password, dummyPasswordHash); verifyErr != nil && !errors.Is(verifyErr, ErrPasswordMismatch) {
				return LoginSession{}, fmt.Errorf("verify dummy password hash: %w", verifyErr)
			}
			return LoginSession{}, ErrInvalidCredentials
		}
		return LoginSession{}, fmt.Errorf("find student: %w", err)
	}
	if err := s.passwordVerifier()(password, hash); err != nil {
		if errors.Is(err, ErrPasswordMismatch) {
			return LoginSession{}, ErrInvalidCredentials
		}
		return LoginSession{}, fmt.Errorf("verify stored password: %w", err)
	}
	if suspended {
		return LoginSession{}, ErrAccessSuspended
	}

	now := s.clock()
	today := calendarDateUTC(now.UTC())
	entryDate = calendarDateUTC(entryDate)
	expirationDate = calendarDateUTC(expirationDate)
	if today.Before(entryDate) {
		return LoginSession{}, ErrAccessNotStarted
	}
	if today.After(expirationDate) {
		return LoginSession{}, ErrAccessExpired
	}
	accessEnd := expirationDate.AddDate(0, 0, 1)

	random := s.random
	if random == nil {
		random = rand.Reader
	}
	session, tokenHash, expiresAt, err := newLoginSession(now, random, WithMaxExpiry(accessEnd))
	if err != nil {
		if errors.Is(err, ErrSessionWindowTooShort) {
			return LoginSession{}, ErrAccessExpired
		}
		return LoginSession{}, err
	}
	if err := s.Store.CreateStudentSession(ctx, studentID, tokenHash, expiresAt); err != nil {
		return LoginSession{}, fmt.Errorf("create student session: %w", err)
	}
	return session, nil
}

func (s StudentLogin) clock() time.Time {
	if s.now != nil {
		return s.now()
	}
	return time.Now()
}

func (s StudentLogin) passwordVerifier() func(password, hash string) error {
	if s.verifyPassword != nil {
		return s.verifyPassword
	}
	return VerifyPassword
}

func calendarDateUTC(value time.Time) time.Time {
	year, month, day := value.Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
