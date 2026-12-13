package repository

import (
	"context"
	"errors"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type StudentStore struct{ Pool *pgxpool.Pool }

// FindStudent returns entry_date before expiration_date.
func (s StudentStore) FindStudent(ctx context.Context, email string) (studentID, passwordHash string, entryDate, expirationDate time.Time, suspended bool, err error) {
	err = s.Pool.QueryRow(ctx, `SELECT student_id::text,password_hash,entry_date,expiration_date,is_suspended FROM student WHERE lower(email)=lower($1)`, email).Scan(&studentID, &passwordHash, &entryDate, &expirationDate, &suspended)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", time.Time{}, time.Time{}, false, service.ErrAccountNotFound
	}
	if err != nil {
		return "", "", time.Time{}, time.Time{}, false, err
	}
	return studentID, passwordHash, entryDate, expirationDate, suspended, nil
}

func (s StudentStore) CreateStudentSession(ctx context.Context, studentID, tokenHash string, expiresAt time.Time) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var suspended, notStarted, expired bool
	var expirationDate time.Time
	if err := tx.QueryRow(ctx, `
		SELECT is_suspended,
		       entry_date > (now() AT TIME ZONE 'UTC')::date,
		       expiration_date < (now() AT TIME ZONE 'UTC')::date,
		       expiration_date
		FROM student
		WHERE student_id = $1
		FOR UPDATE`,
		studentID,
	).Scan(&suspended, &notStarted, &expired, &expirationDate); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return service.ErrAccountNotFound
		}
		return err
	}
	if suspended {
		return service.ErrAccessSuspended
	}
	if notStarted {
		return service.ErrAccessNotStarted
	}
	if expired || expiresAt.After(expirationDate.AddDate(0, 0, 1)) || !expiresAt.After(time.Now()) {
		return service.ErrAccessExpired
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO student_sessions (student_id, token_hash, expires_at)
		VALUES ($1, $2, $3)`,
		studentID, tokenHash, expiresAt,
	); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s StudentStore) FindActiveStudentSession(ctx context.Context, tokenHash string) (string, error) {
	var id string
	err := s.Pool.QueryRow(ctx, `
  SELECT s.student_id::text
  FROM student_sessions AS session
  JOIN student AS s USING (student_id)
  WHERE session.token_hash = $1 AND session.expires_at > now()
    AND NOT s.is_suspended
    AND (now() AT TIME ZONE 'UTC')::date BETWEEN s.entry_date AND s.expiration_date
 `, tokenHash).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", service.ErrSessionNotFound
	}
	return id, err
}

func (s StudentStore) RevokeSession(ctx context.Context, tokenHash string) error {
	var revoked bool
	err := s.Pool.QueryRow(ctx, `
  WITH school_deleted AS (
   DELETE FROM school_sessions WHERE token_hash = $1 AND expires_at > now() RETURNING 1
  ), student_deleted AS (
   DELETE FROM student_sessions WHERE token_hash = $1 AND expires_at > now() RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM school_deleted) OR EXISTS (SELECT 1 FROM student_deleted)
 `, tokenHash).Scan(&revoked)
	if err == nil && !revoked {
		return service.ErrSessionNotFound
	}
	return err
}
