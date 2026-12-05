package service

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"time"
)

const minimumSessionLifetime = time.Second

var ErrSessionWindowTooShort = errors.New("session expiry must be at least one second in the future")

type sessionOptions struct {
	maxExpiry *time.Time
}

type SessionOption func(*sessionOptions)

func WithMaxExpiry(t time.Time) SessionOption {
	return func(options *sessionOptions) {
		expiry := t
		options.maxExpiry = &expiry
	}
}

func newLoginSession(now time.Time, random io.Reader, options ...SessionOption) (LoginSession, string, time.Time, error) {
	var config sessionOptions
	for _, option := range options {
		if option == nil {
			return LoginSession{}, "", time.Time{}, errors.New("session option is nil")
		}
		option(&config)
	}

	expiresAt := now.Add(sessionLifetime)
	if config.maxExpiry != nil && config.maxExpiry.Before(expiresAt) {
		expiresAt = *config.maxExpiry
	}
	lifetime := expiresAt.Sub(now)
	if lifetime < minimumSessionLifetime {
		return LoginSession{}, "", time.Time{}, ErrSessionWindowTooShort
	}

	tokenBytes := make([]byte, 32)
	if _, err := io.ReadFull(random, tokenBytes); err != nil {
		return LoginSession{}, "", time.Time{}, fmt.Errorf("generate session token: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(tokenBytes)
	tokenHash := sha256.Sum256([]byte(token))

	return LoginSession{
		AccessToken: token,
		TokenType:   "Bearer",
		ExpiresIn:   int64(lifetime / time.Second),
	}, hex.EncodeToString(tokenHash[:]), expiresAt, nil
}
