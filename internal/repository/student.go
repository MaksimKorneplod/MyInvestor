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
func (s StudentStore) FindStudent(ctx context.Context, email string) (studentID, passwordHash string, entryDate, expirationDate time.Time, err error) {
	err = s.Pool.QueryRow(ctx, `SELECT student_id::text,password_hash,entry_date,expiration_date FROM student WHERE lower(email)=lower($1)`, email).Scan(&studentID, &passwordHash, &entryDate, &expirationDate)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", time.Time{}, time.Time{}, service.ErrAccountNotFound
	}
	if err != nil {
		return "", "", time.Time{}, time.Time{}, err
	}
	return studentID, passwordHash, entryDate, expirationDate, nil
}

func (s StudentStore) CreateStudentSession(ctx context.Context, studentID, tokenHash string, expiresAt time.Time) error {
	_, err := s.Pool.Exec(ctx, `
		INSERT INTO student_sessions (student_id, token_hash, expires_at)
		VALUES ($1, $2, $3)`,
		studentID, tokenHash, expiresAt,
	)
	return err
}
