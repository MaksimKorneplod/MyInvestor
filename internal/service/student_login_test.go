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
	entryDate      time.Time
	expirationDate time.Time
	suspended      bool
	findErr        error
	sessionErr     error
	savedID        string
	savedHash      string
	expiresAt      time.Time
	sessionCalls   int
}

func (s *studentLoginStoreStub) FindStudent(_ context.Context, email string) (string, string, time.Time, time.Time, bool, error) {
	s.email = email
	return s.studentID, s.passwordHash, s.entryDate, s.expirationDate, s.suspended, s.findErr
}

func (s *studentLoginStoreStub) CreateStudentSession(_ context.Context, studentID, tokenHash string, expiresAt time.Time) error {
	s.sessionCalls++
	s.savedID = studentID
	s.savedHash = tokenHash
	s.expiresAt = expiresAt
	return s.sessionErr
}

func newStudentLoginForTest(store *studentLoginStoreStub, now time.Time) StudentLogin {
	if store.entryDate.IsZero() {
		store.entryDate = calendarDateUTC(now.UTC()).AddDate(0, 0, -1)
	}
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
		entryDate:      time.Date(2026, time.March, 30, 0, 0, 0, 0, time.UTC),
		expirationDate: time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
	}

	got, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if err != nil {
		t.Fatalf("Authenticate() error = %v, want access on expiration date in UTC", err)
	}
	if got.AccessToken == "" || got.ExpiresIn != 9000 || store.sessionCalls != 1 {
		t.Fatal("access on the expiration date did not create a session")
	}
	if want := time.Date(2026, time.April, 2, 0, 0, 0, 0, time.UTC); !store.expiresAt.Equal(want) {
		t.Fatalf("session expiry = %s, want %s", store.expiresAt, want)
	}
}

func TestStudentLoginAuthenticateEntryDateIsInclusive(t *testing.T) {
	now := time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC)
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		entryDate:      time.Date(2026, time.April, 2, 23, 0, 0, 0, time.FixedZone("UTC+14", 14*60*60)),
		expirationDate: time.Date(2026, time.April, 5, 0, 0, 0, 0, time.UTC),
	}

	got, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if err != nil {
		t.Fatalf("Authenticate() error = %v, want access on entry date", err)
	}
	if got.AccessToken == "" || store.sessionCalls != 1 {
		t.Fatal("access on the entry date did not create a session")
	}
}

func TestStudentLoginAuthenticateBeforeEntryDate(t *testing.T) {
	now := time.Date(2026, time.April, 2, 23, 59, 0, 0, time.UTC)
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		entryDate:      time.Date(2026, time.April, 3, 0, 0, 0, 0, time.FixedZone("UTC+14", 14*60*60)),
		expirationDate: time.Date(2026, time.April, 10, 0, 0, 0, 0, time.UTC),
	}

	got, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if !errors.Is(err, ErrAccessNotStarted) {
		t.Fatalf("Authenticate() error = %v, want %v", err, ErrAccessNotStarted)
	}
	if got.AccessToken != "" || store.sessionCalls != 0 {
		t.Fatal("account before entry date received a token or session")
	}
}

func TestStudentLoginAuthenticateBeforeEntryDateWrongPasswordIsInvalidCredentials(t *testing.T) {
	now := time.Date(2026, time.April, 2, 23, 59, 0, 0, time.UTC)
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		entryDate:      time.Date(2026, time.April, 3, 0, 0, 0, 0, time.UTC),
		expirationDate: time.Date(2026, time.April, 10, 0, 0, 0, 0, time.UTC),
	}

	_, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "wrong password")
	if !errors.Is(err, ErrInvalidCredentials) || errors.Is(err, ErrAccessNotStarted) {
		t.Fatalf("Authenticate() error = %v, want only %v", err, ErrInvalidCredentials)
	}
	if store.sessionCalls != 0 {
		t.Fatal("session was created for invalid credentials")
	}
}

func TestStudentLoginAuthenticateLimitsSessionOnExpirationDate(t *testing.T) {
	for _, tt := range []struct {
		name        string
		now         time.Time
		wantSeconds int64
	}{
		{
			name:        "noon",
			now:         time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC),
			wantSeconds: 43200,
		},
		{
			name:        "thirty seconds before midnight",
			now:         time.Date(2026, time.April, 2, 23, 59, 30, 0, time.UTC),
			wantSeconds: 30,
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			store := &studentLoginStoreStub{
				studentID:      "student-id",
				passwordHash:   "stored-hash",
				entryDate:      time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
				expirationDate: time.Date(2026, time.April, 2, 0, 0, 0, 0, time.UTC),
			}
			got, err := newStudentLoginForTest(store, tt.now).Authenticate(context.Background(), "student@example.com", "correct password")
			if err != nil {
				t.Fatalf("Authenticate() error = %v", err)
			}
			if got.AccessToken == "" || got.ExpiresIn != tt.wantSeconds || store.sessionCalls != 1 {
				t.Fatalf("session = %+v, session calls = %d; want ExpiresIn %d and one session",
					got, store.sessionCalls, tt.wantSeconds)
			}
			wantExpiry := time.Date(2026, time.April, 3, 0, 0, 0, 0, time.UTC)
			if !store.expiresAt.Equal(wantExpiry) {
				t.Fatalf("session expiry = %s, want %s", store.expiresAt, wantExpiry)
			}
		})
	}
}

func TestStudentLoginAuthenticateRejectsLessThanOneSecondBeforeAccessEnd(t *testing.T) {
	now := time.Date(2026, time.April, 2, 23, 59, 59, 500000000, time.UTC)
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		entryDate:      time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
		expirationDate: time.Date(2026, time.April, 2, 0, 0, 0, 0, time.UTC),
	}

	got, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if !errors.Is(err, ErrAccessExpired) {
		t.Fatalf("Authenticate() error = %v, want %v", err, ErrAccessExpired)
	}
	if got.AccessToken != "" || store.sessionCalls != 0 {
		t.Fatal("account with less than one second remaining received a token or session")
	}
}

func TestStudentLoginAuthenticateUsesDatabaseCalendarDates(t *testing.T) {
	now := time.Date(2026, time.April, 3, 0, 0, 0, 0, time.UTC)
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		entryDate:      time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
		expirationDate: time.Date(2026, time.April, 2, 23, 59, 0, 0, time.FixedZone("UTC-12", -12*60*60)),
	}

	_, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if !errors.Is(err, ErrAccessExpired) {
		t.Fatalf("Authenticate() error = %v, want database calendar date to be expired: %v", err, ErrAccessExpired)
	}
	if store.sessionCalls != 0 {
		t.Fatal("session was created after the database expiration calendar date")
	}
}

func TestStudentLoginAuthenticateTwoDaysBeforeExpirationAllows24Hours(t *testing.T) {
	now := time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC)
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		entryDate:      time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
		expirationDate: time.Date(2026, time.April, 4, 0, 0, 0, 0, time.UTC),
	}

	got, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if err != nil {
		t.Fatalf("Authenticate() error = %v", err)
	}
	if got.ExpiresIn != 86400 || !store.expiresAt.Equal(now.Add(24*time.Hour)) {
		t.Fatalf("ExpiresIn = %d, expiry = %s; want 86400 and %s", got.ExpiresIn, store.expiresAt, now.Add(24*time.Hour))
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

func TestStudentLoginAuthenticateSuspendedAfterPasswordVerification(t *testing.T) {
	store := &studentLoginStoreStub{
		studentID:      "student-id",
		passwordHash:   "stored-hash",
		entryDate:      time.Date(2026, time.April, 1, 0, 0, 0, 0, time.UTC),
		expirationDate: time.Date(2026, time.April, 30, 0, 0, 0, 0, time.UTC),
		suspended:      true,
	}
	now := time.Date(2026, time.April, 2, 12, 0, 0, 0, time.UTC)

	_, err := newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "wrong password")
	if !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("Authenticate() with wrong password error = %v, want invalid credentials", err)
	}
	_, err = newStudentLoginForTest(store, now).Authenticate(context.Background(), "student@example.com", "correct password")
	if !errors.Is(err, ErrAccessSuspended) {
		t.Fatalf("Authenticate() with correct password error = %v, want suspended access", err)
	}
	if store.sessionCalls != 0 {
		t.Fatal("session was created for a suspended student")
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
