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

var ErrAccessExpired = errors.New("access expired")

type StudentLoginStore interface {
	// FindStudent returns entry_date before expiration_date.
	FindStudent(ctx context.Context, email string) (studentID, passwordHash string, entryDate, expirationDate time.Time, err error)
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
	studentID, hash, _, expirationDate, err := s.Store.FindStudent(ctx, email)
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

	now := s.clock()
	if isAfterUTCDate(now, expirationDate) {
		return LoginSession{}, ErrAccessExpired
	}

	random := s.random
	if random == nil {
		random = rand.Reader
	}
	session, tokenHash, expiresAt, err := newLoginSession(now, random)
	if err != nil {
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

func isAfterUTCDate(now, expirationDate time.Time) bool {
	nowYear, nowMonth, nowDay := now.UTC().Date()
	expirationYear, expirationMonth, expirationDay := expirationDate.UTC().Date()
	if expirationYear != nowYear {
		return nowYear > expirationYear
	}
	if expirationMonth != nowMonth {
		return nowMonth > expirationMonth
	}
	return nowDay > expirationDay
}
