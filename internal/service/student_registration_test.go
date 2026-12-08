package service

import (
	"context"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"
)

type studentCreationStoreStub struct {
	calls                        int
	schoolID, login, email, hash string
	entry, expiration            time.Time
	err                          error
}

func (s *studentCreationStoreStub) CreateStudent(_ context.Context, schoolID, login, email, hash string, entry, expiration time.Time) (CreatedStudent, error) {
	s.calls++
	s.schoolID, s.login, s.email, s.hash = schoolID, login, email, hash
	s.entry, s.expiration = entry, expiration
	return CreatedStudent{StudentID: "student", SchoolID: schoolID, Login: login, Email: email, BalanceMinor: 100000}, s.err
}

func TestStudentRegistrationCredentials(t *testing.T) {
	store := &studentCreationStoreStub{}
	s := StudentRegistration{Store: store}
	input := StudentRegistrationInput{Login: " Learner ", Email: " LEARNER@example.com ", ExpirationDate: "2099-12-31"}
	first, err := s.Register(context.Background(), "school-from-session", input)
	if err != nil {
		t.Fatal(err)
	}
	if store.schoolID != "school-from-session" || store.login != "Learner" || store.email != "learner@example.com" {
		t.Fatalf("unexpected persistence input: school=%q login=%q email=%q", store.schoolID, store.login, store.email)
	}
	secret, err := base64.RawURLEncoding.DecodeString(first.InitialPassword)
	if err != nil || len(secret) != 24 {
		t.Fatal("expected a 192-bit initial password")
	}
	if store.hash == first.InitialPassword || VerifyPassword(first.InitialPassword, store.hash) != nil {
		t.Fatal("stored hash does not verify generated password")
	}
	if first.SchoolID != store.schoolID || first.BalanceMinor != 100000 {
		t.Fatalf("unexpected result: %+v", first.CreatedStudent)
	}
	if store.entry.Location() != time.UTC || store.entry.Hour() != 0 || store.expiration.Format(time.DateOnly) != input.ExpirationDate {
		t.Fatal("expected UTC calendar dates")
	}
	firstHash := store.hash
	second, err := s.Register(context.Background(), "school-from-session", input)
	if err != nil {
		t.Fatal(err)
	}
	if second.InitialPassword == first.InitialPassword || store.hash == firstHash {
		t.Fatal("credentials reused between students")
	}
}

func TestStudentRegistrationValidation(t *testing.T) {
	valid := StudentRegistrationInput{Login: "learner", Email: "learner@example.com", ExpirationDate: "2099-12-31"}
	for _, tc := range []struct{ name, login, email, date string }{
		{"empty login", " ", valid.Email, valid.ExpirationDate},
		{"long login", strings.Repeat("я", 51), valid.Email, valid.ExpirationDate},
		{"nul login", "a\x00b", valid.Email, valid.ExpirationDate},
		{"invalid email", valid.Login, "invalid", valid.ExpirationDate},
		{"display name", valid.Login, "Name <a@example.com>", valid.ExpirationDate},
		{"long email", valid.Login, strings.Repeat("a", 250) + "@example.com", valid.ExpirationDate},
		{"missing date", valid.Login, valid.Email, ""},
		{"invalid date", valid.Login, valid.Email, "2099-02-30"},
		{"past date", valid.Login, valid.Email, "2000-01-01"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &studentCreationStoreStub{}
			result, err := (StudentRegistration{Store: store}).Register(context.Background(), "school", StudentRegistrationInput{Login: tc.login, Email: tc.email, ExpirationDate: tc.date})
			if !errors.Is(err, ErrInvalidRegistration) || store.calls != 0 || result != (StudentRegistrationResult{}) {
				t.Fatalf("invalid input: result=%+v err=%v calls=%d", result, err, store.calls)
			}
		})
	}
	t.Run("today allowed", func(t *testing.T) {
		valid.ExpirationDate = time.Now().UTC().Format(time.DateOnly)
		_, err := (StudentRegistration{Store: &studentCreationStoreStub{}}).Register(context.Background(), "school", valid)
		if err != nil {
			t.Fatal(err)
		}
	})
}

func TestStudentRegistrationErrorsReturnNoCredentials(t *testing.T) {
	input := StudentRegistrationInput{Login: "learner", Email: "learner@example.com", ExpirationDate: "2099-12-31"}
	for _, storeErr := range []error{ErrAccountExists, errors.New("database failure")} {
		store := &studentCreationStoreStub{err: storeErr}
		result, err := (StudentRegistration{Store: store}).Register(context.Background(), "school", input)
		if !errors.Is(err, storeErr) || result != (StudentRegistrationResult{}) {
			t.Fatalf("result=%+v err=%v", result, err)
		}
	}
	store := &studentCreationStoreStub{}
	result, err := (StudentRegistration{Store: store}).Register(context.Background(), "", input)
	if !errors.Is(err, ErrSessionNotFound) || store.calls != 0 || result != (StudentRegistrationResult{}) {
		t.Fatal("missing school must fail closed")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, err = (StudentRegistration{Store: store}).Register(ctx, "school", input)
	if !errors.Is(err, context.Canceled) || store.calls != 0 {
		t.Fatal("canceled request reached persistence")
	}
	if _, err := (StudentRegistration{}).Register(context.Background(), "school", input); err == nil {
		t.Fatal("nil store accepted")
	}
}
