package service

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"time"
)

func newLoginSession(now time.Time, random io.Reader) (LoginSession, string, time.Time, error) {
	tokenBytes := make([]byte, 32)
	if _, err := io.ReadFull(random, tokenBytes); err != nil {
		return LoginSession{}, "", time.Time{}, fmt.Errorf("generate session token: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(tokenBytes)
	tokenHash := sha256.Sum256([]byte(token))
	expiresAt := now.Add(sessionLifetime)

	return LoginSession{
		AccessToken: token,
		TokenType:   "Bearer",
		ExpiresIn:   int64(sessionLifetime.Seconds()),
	}, hex.EncodeToString(tokenHash[:]), expiresAt, nil
}
