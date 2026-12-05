package service

import (
	"bytes"
	"errors"
	"testing"
	"time"
)

func TestNewLoginSessionExpiry(t *testing.T) {
	now := time.Date(2026, time.December, 5, 12, 0, 0, 0, time.UTC)
	tests := []struct {
		name        string
		option      SessionOption
		wantExpires time.Time
		wantSeconds int64
	}{
		{
			name:        "without upper bound",
			wantExpires: now.Add(24 * time.Hour),
			wantSeconds: 86400,
		},
		{
			name:        "upper bound beyond 24 hours",
			option:      WithMaxExpiry(now.Add(48 * time.Hour)),
			wantExpires: now.Add(24 * time.Hour),
			wantSeconds: 86400,
		},
		{
			name:        "upper bound before 24 hours",
			option:      WithMaxExpiry(now.Add(90 * time.Minute)),
			wantExpires: now.Add(90 * time.Minute),
			wantSeconds: 5400,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			random := bytes.NewReader(bytes.Repeat([]byte{0x42}, 32))
			var (
				session   LoginSession
				tokenHash string
				expiresAt time.Time
				err       error
			)
			if tt.option == nil {
				session, tokenHash, expiresAt, err = newLoginSession(now, random)
			} else {
				session, tokenHash, expiresAt, err = newLoginSession(now, random, tt.option)
			}
			if err != nil {
				t.Fatalf("newLoginSession() error = %v", err)
			}
			if session.AccessToken == "" || session.TokenType != "Bearer" || tokenHash == "" {
				t.Fatalf("unexpected session: %+v, hash empty=%t", session, tokenHash == "")
			}
			if !expiresAt.Equal(tt.wantExpires) {
				t.Fatalf("expiry = %s, want %s", expiresAt, tt.wantExpires)
			}
			if session.ExpiresIn != tt.wantSeconds {
				t.Fatalf("ExpiresIn = %d, want %d", session.ExpiresIn, tt.wantSeconds)
			}
		})
	}
}

func TestNewLoginSessionRejectsShortUpperBound(t *testing.T) {
	now := time.Date(2026, time.December, 5, 12, 0, 0, 0, time.UTC)
	tests := []struct {
		name string
		at   time.Time
	}{
		{name: "equal to now", at: now},
		{name: "before now", at: now.Add(-time.Second)},
		{name: "half a second ahead", at: now.Add(500 * time.Millisecond)},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			random := &countingSessionReader{}
			session, tokenHash, expiresAt, err := newLoginSession(now, random, WithMaxExpiry(tt.at))
			if !errors.Is(err, ErrSessionWindowTooShort) {
				t.Fatalf("newLoginSession() error = %v, want %v", err, ErrSessionWindowTooShort)
			}
			if session.AccessToken != "" || tokenHash != "" || !expiresAt.IsZero() {
				t.Fatal("session data returned for an invalid expiry window")
			}
			if random.reads != 0 {
				t.Fatal("token generation started for an invalid expiry window")
			}
		})
	}
}

func TestNewLoginSessionAcceptsOneSecondUpperBound(t *testing.T) {
	now := time.Date(2026, time.December, 5, 12, 0, 0, 0, time.UTC)
	expiry := now.Add(time.Second)
	session, _, expiresAt, err := newLoginSession(now, bytes.NewReader(bytes.Repeat([]byte{0x42}, 32)), WithMaxExpiry(expiry))
	if err != nil {
		t.Fatalf("newLoginSession() error = %v", err)
	}
	if !expiresAt.Equal(expiry) || session.ExpiresIn != 1 {
		t.Fatalf("expiry = %s, ExpiresIn = %d; want %s and 1", expiresAt, session.ExpiresIn, expiry)
	}
}

func TestNewLoginSessionRoundsExpiresInDown(t *testing.T) {
	now := time.Date(2026, time.December, 5, 12, 0, 0, 0, time.UTC)
	expiry := now.Add(1500 * time.Millisecond)
	session, _, expiresAt, err := newLoginSession(now, bytes.NewReader(bytes.Repeat([]byte{0x42}, 32)), WithMaxExpiry(expiry))
	if err != nil {
		t.Fatalf("newLoginSession() error = %v", err)
	}
	if !expiresAt.Equal(expiry) || session.ExpiresIn != 1 {
		t.Fatalf("expiry = %s, ExpiresIn = %d; want %s and 1", expiresAt, session.ExpiresIn, expiry)
	}
}

type countingSessionReader struct {
	reads int
}

func (r *countingSessionReader) Read(p []byte) (int, error) {
	r.reads++
	for i := range p {
		p[i] = 0x42
	}
	return len(p), nil
}
