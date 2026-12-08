package repository

import (
	"context"
	"errors"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5/pgconn"
)

func (s StudentStore) CreateStudent(ctx context.Context, schoolID, login, email, passwordHash string, entryDate, expirationDate time.Time) (service.CreatedStudent, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return service.CreatedStudent{}, err
	}
	defer func() { _ = tx.Rollback(context.Background()) }()

	var student service.CreatedStudent
	var entry, expiration time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO student (school_id, login, email, password_hash, entry_date, expiration_date)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING student_id::text, school_id::text, login, email, entry_date, expiration_date`,
		schoolID, login, email, passwordHash, entryDate, expirationDate,
	).Scan(&student.StudentID, &student.SchoolID, &student.Login, &student.Email, &entry, &expiration)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" &&
			(pgErr.ConstraintName == "student_email_unique" || pgErr.ConstraintName == "student_login_unique") {
			return service.CreatedStudent{}, service.ErrAccountExists
		}
		return service.CreatedStudent{}, err
	}
	// The existing student_create_info trigger inserts profile and balance in this
	// transaction. Read them before commit, so even a missing profile rolls back.
	if err := tx.QueryRow(ctx, `SELECT balance FROM student_info WHERE student_id = $1`, student.StudentID).Scan(&student.BalanceMinor); err != nil {
		return service.CreatedStudent{}, err
	}
	student.EntryDate = entry.Format(time.DateOnly)
	student.ExpirationDate = expiration.Format(time.DateOnly)
	if err := tx.Commit(ctx); err != nil {
		return service.CreatedStudent{}, err
	}
	return student, nil
}
