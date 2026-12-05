package service

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"testing"
	"time"
)

type studentLoginStoreStub struct {
	email          string
	studentID      string
	passwordHash   string
	expirationDate time.Time
	findErr        error
	sessionErr     error
	savedID        string
	savedHash      string
	expiresAt      time.Time
	sessionCalls   int
}

func (s *studentLoginStoreStub) FindStudent(_ context.Context, email string) (string, string, time.Time, time.Time, error) {
	s.email = email
	return s.studentID, s.passwordHash, time.Now().UTC().AddDate(0, 0, -1), s.expirationDate, s.findErr
}

func (s *studentLoginStoreStub) CreateStudentSession(_ context.Context, studentID, tokenHash string, expiresAt time.Time) error {
	s.sessionCalls++
	s.savedID = studentID
	s.savedHash = tokenHash
	s.expiresAt = expiresAt
	return s.sessionErr
}

func newStudentLoginForTest(store *studentLoginStoreStub, now time.Time) StudentLogin {
	return StudentLogin{
		Store:  store,
		now:    func() time.Time { return now },
		random: bytes.NewReader(bytes.Repeat([]byte{0x42}, 32)),
		verifyPassword: func(password, hash string) error {
			if password == "correct password" && hash == "stored-hash" {
				return nil
			}
			return ErrPasswordMismatch
		},
	}
}

func TestStudentLoginAuthenticateSuccess(t *testing.T) {
	now := time.Date(2026, time.April, 2, 0, 30, 0, 0, time.FixedZone("MSK", 3*60*60))
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		expirationDate: time.Date(2026, time.April, 2, 0, 0, 0, 0, time.UTC),
	}
	login := newStudentLoginForTest(store, now)

	got, err := login.Authenticate(context.Background(), " STUDENT@EXAMPLE.COM ", "correct password")
	if err != nil {
		t.Fatalf("Authenticate() error = %v", err)
	}
	if got.AccessToken == "" || got.TokenType != "Bearer" || got.ExpiresIn != 86400 {
		t.Fatalf("Authenticate() session = %+v", got)
	}
	if store.email != "student@example.com" {
		t.Fatalf("FindStudent() email = %q, want normalized email", store.email)
	}
	if store.sessionCalls != 1 || store.savedID != "student-id" || store.savedHash == "" {
		t.Fatalf("CreateStudentSession() values: calls=%d id=%q hash=%q", store.sessionCalls, store.savedID, store.savedHash)
	}
	if !store.expiresAt.Equal(now.Add(sessionLifetime)) {
		t.Fatalf("session expiry = %s, want %s", store.expiresAt, now.Add(sessionLifetime))
	}
	sum := sha256.Sum256([]byte(got.AccessToken))
	if store.savedHash != hex.EncodeToString(sum[:]) {
		t.Fatal("stored token hash does not match access token")
	}
}

func TestStudentLoginAuthenticateExpirationDateInclusive(t *testing.T) {
	now := time.Date(2026, time.April, 2, 0, 30, 0, 0, time.FixedZone("MSK", 3*60*60))
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		expirationDate: time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
	}

	got, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if err != nil {
		t.Fatalf("Authenticate() error = %v, want access on expiration date in UTC", err)
	}
	if got.AccessToken == "" || store.sessionCalls != 1 {
		t.Fatal("access on the expiration date did not create a session")
	}
}

func TestStudentLoginAuthenticateExpiredAccess(t *testing.T) {
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		expirationDate: time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
	}
	now := time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC)

	got, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if !errors.Is(err, ErrAccessExpired) {
		t.Fatalf("Authenticate() error = %v, want %v", err, ErrAccessExpired)
	}
	if got.AccessToken != "" || store.sessionCalls != 0 {
		t.Fatal("expired account received a token or session")
	}
}

func TestStudentLoginAuthenticateExpiredWrongPasswordIsInvalidCredentials(t *testing.T) {
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		expirationDate: time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
	}
	now := time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC)

	_, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "wrong password")
	if !errors.Is(err, ErrInvalidCredentials) || errors.Is(err, ErrAccessExpired) {
		t.Fatalf("Authenticate() error = %v, want only %v", err, ErrInvalidCredentials)
	}
	if store.sessionCalls != 0 {
		t.Fatal("session was created for invalid credentials")
	}
}

func TestStudentLoginAuthenticateInvalidCredentialsAreIndistinguishable(t *testing.T) {
	tests := []struct {
		name  string
		store *studentLoginStoreStub
	}{
		{
			name: "unknown email",
			store: &studentLoginStoreStub{
				findErr: ErrAccountNotFound,
			},
		},
		{
			name: "wrong password",
			store: &studentLoginStoreStub{
				studentID:      "student-id",
				passwordHash:   "stored-hash",
				expirationDate: time.Date(2026, time.April, 3, 0, 0, 0, 0, time.UTC),
			},
		},
	}
	var firstErr error
	for i, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := newStudentLoginForTest(tt.store, time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC)).
				Authenticate(context.Background(), "student@example.com", "wrong password")
			if !errors.Is(err, ErrInvalidCredentials) {
				t.Fatalf("Authenticate() error = %v, want %v", err, ErrInvalidCredentials)
			}
			if i == 0 {
				firstErr = err
			} else if err.Error() != firstErr.Error() {
				t.Fatalf("invalid-credential error differs: got %q, want %q", err, firstErr)
			}
			if tt.store.sessionCalls != 0 {
				t.Fatal("session was created for invalid credentials")
			}
		})
	}
}

func TestStudentLoginAuthenticateUnknownEmailVerifiesDummyHash(t *testing.T) {
	store := &studentLoginStoreStub{findErr: ErrAccountNotFound}
	login := newStudentLoginForTest(store, time.Now())
	var verifiedHash string
	login.verifyPassword = func(_, hash string) error {
		verifiedHash = hash
		return ErrPasswordMismatch
	}

	_, err := login.Authenticate(context.Background(), "unknown@example.com", "password")
	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("Authenticate() error = %v, want %v", err, ErrInvalidCredentials)
	}
	if verifiedHash != dummyPasswordHash {
		t.Fatalf("verified hash = %q, want dummy password hash", verifiedHash)
	}
}

func TestStudentLoginAuthenticateStoreError(t *testing.T) {
	storeErr := errors.New("database unavailable")
	store := &studentLoginStoreStub{findErr: storeErr}

	_, err := newStudentLoginForTest(store, time.Now()).Authenticate(context.Background(), "student@example.com", "password")
	if !errors.Is(err, storeErr) {
		t.Fatalf("Authenticate() error = %v, want wrapped %v", err, storeErr)
	}
}

func TestStudentLoginAuthenticateTokenGenerationError(t *testing.T) {
	randomErr := errors.New("random source unavailable")
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		expirationDate: time.Date(2026, time.April, 3, 0, 0, 0, 0, time.UTC),
	}
	login := newStudentLoginForTest(store, time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC))
	login.random = errorReader{err: randomErr}

	got, err := login.Authenticate(context.Background(), "student@example.com", "correct password")
	if !errors.Is(err, randomErr) {
		t.Fatalf("Authenticate() error = %v, want wrapped %v", err, randomErr)
	}
	if got.AccessToken != "" || store.sessionCalls != 0 {
		t.Fatal("token or session was created despite token-generation failure")
	}
}

func TestStudentLoginAuthenticateSessionStoreError(t *testing.T) {
	sessionErr := errors.New("session database unavailable")
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		expirationDate: time.Date(2026, time.April, 3, 0, 0, 0, 0, time.UTC),
		sessionErr:     sessionErr,
	}

	_, err := newStudentLoginForTest(store, time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC)).
		Authenticate(context.Background(), "student@example.com", "correct password")
	if !errors.Is(err, sessionErr) {
		t.Fatalf("Authenticate() error = %v, want wrapped %v", err, sessionErr)
	}
}

type errorReader struct {
	err error
}

func (r errorReader) Read([]byte) (int, error) {
	return 0, r.err
}
