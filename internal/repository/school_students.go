package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type SchoolStudentsStore struct{ Pool *pgxpool.Pool }

const studentSummarySelect = `
	SELECT s.student_id::text, s.login, s.email, s.entry_date, s.expiration_date,
	       s.is_suspended, si.balance,
	       (SELECT count(*) FROM portfolio_position p WHERE p.student_id = s.student_id),
	       (SELECT count(*) FROM trade_operation t WHERE t.student_id = s.student_id),
	       (SELECT max(executed_at) FROM trade_operation t WHERE t.student_id = s.student_id)
	FROM student s
	JOIN student_info si ON si.student_id = s.student_id`

func (s SchoolStudentsStore) ListStudents(ctx context.Context, schoolID, query string, limit, offset int) (service.StudentPage, error) {
	var total int
	if err := s.Pool.QueryRow(ctx, `
		SELECT count(*)
		FROM student
		WHERE school_id = $1
		  AND ($2 = '' OR strpos(lower(login), lower($2)) > 0 OR strpos(lower(email), lower($2)) > 0)`,
		schoolID, query,
	).Scan(&total); err != nil {
		return service.StudentPage{}, err
	}

	rows, err := s.Pool.Query(ctx, studentSummarySelect+`
		WHERE s.school_id = $1
		  AND ($2 = '' OR strpos(lower(s.login), lower($2)) > 0 OR strpos(lower(s.email), lower($2)) > 0)
		ORDER BY lower(s.login), s.student_id
		LIMIT $3 OFFSET $4`,
		schoolID, query, limit, offset,
	)
	if err != nil {
		return service.StudentPage{}, err
	}
	defer rows.Close()

	items := make([]service.StudentSummary, 0)
	for rows.Next() {
		item, err := scanStudentSummary(rows)
		if err != nil {
			return service.StudentPage{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return service.StudentPage{}, err
	}
	return service.StudentPage{Items: items, Total: total, Limit: limit, Offset: offset}, nil
}

func (s SchoolStudentsStore) GetStudent(ctx context.Context, schoolID, studentID string) (service.StudentDetail, error) {
	summary, err := s.getStudentSummary(ctx, schoolID, studentID)
	if err != nil {
		return service.StudentDetail{}, err
	}
	detail := service.StudentDetail{StudentSummary: summary, Positions: []service.StudentPosition{}, Trades: []service.StudentTrade{}}

	positionRows, err := s.Pool.Query(ctx, `
		SELECT instrument_isin, quantity, average_price::text
		FROM portfolio_position
		WHERE student_id = $1
		ORDER BY instrument_isin`,
		studentID,
	)
	if err != nil {
		return service.StudentDetail{}, err
	}
	for positionRows.Next() {
		var position service.StudentPosition
		if err := positionRows.Scan(&position.ISIN, &position.Quantity, &position.AveragePrice); err != nil {
			positionRows.Close()
			return service.StudentDetail{}, err
		}
		detail.Positions = append(detail.Positions, position)
	}
	if err := positionRows.Err(); err != nil {
		positionRows.Close()
		return service.StudentDetail{}, err
	}
	positionRows.Close()

	tradeRows, err := s.Pool.Query(ctx, `
		SELECT trade_id, instrument_isin, side, quantity, price::text, executed_at
		FROM trade_operation
		WHERE student_id = $1
		ORDER BY executed_at DESC, trade_id DESC
		LIMIT 50`,
		studentID,
	)
	if err != nil {
		return service.StudentDetail{}, err
	}
	defer tradeRows.Close()
	for tradeRows.Next() {
		var trade service.StudentTrade
		if err := tradeRows.Scan(&trade.TradeID, &trade.ISIN, &trade.Side, &trade.Quantity, &trade.Price, &trade.ExecutedAt); err != nil {
			return service.StudentDetail{}, err
		}
		detail.Trades = append(detail.Trades, trade)
	}
	if err := tradeRows.Err(); err != nil {
		return service.StudentDetail{}, err
	}
	return detail, nil
}

func (s SchoolStudentsStore) UpdateStudentAccess(ctx context.Context, schoolID, studentID string, update service.StudentAccessUpdate) (service.StudentDetail, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return service.StudentDetail{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var entryDate, currentExpiration time.Time
	if err := tx.QueryRow(ctx, `
		SELECT entry_date, expiration_date FROM student
		WHERE student_id::text = $1 AND school_id = $2
		FOR UPDATE`,
		studentID, schoolID,
	).Scan(&entryDate, &currentExpiration); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return service.StudentDetail{}, service.ErrManagedStudentNotFound
		}
		return service.StudentDetail{}, err
	}

	var expiration any
	revokeSessions := false
	if update.ExpirationDate != nil {
		expirationDate, err := time.Parse("2006-01-02", *update.ExpirationDate)
		if err != nil {
			return service.StudentDetail{}, fmt.Errorf("%w: expirationDate must use YYYY-MM-DD", service.ErrInvalidStudentAccess)
		}
		if expirationDate.Before(entryDate) {
			return service.StudentDetail{}, fmt.Errorf("%w: expirationDate cannot be before entryDate", service.ErrInvalidStudentAccess)
		}
		expiration = expirationDate
		if !expirationDate.Equal(currentExpiration) {
			revokeSessions = true
		}
	}
	var suspended any
	if update.Suspended != nil {
		suspended = *update.Suspended
	}
	if _, err := tx.Exec(ctx, `
		UPDATE student
		SET expiration_date = COALESCE($3::date, expiration_date),
		    is_suspended = COALESCE($4::boolean, is_suspended)
		WHERE student_id::text = $1 AND school_id = $2`,
		studentID, schoolID, expiration, suspended,
	); err != nil {
		return service.StudentDetail{}, err
	}
	if (update.Suspended != nil && *update.Suspended) || revokeSessions {
		if _, err := tx.Exec(ctx, `DELETE FROM student_sessions WHERE student_id::text = $1`, studentID); err != nil {
			return service.StudentDetail{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return service.StudentDetail{}, err
	}
	return s.GetStudent(ctx, schoolID, studentID)
}

func (s SchoolStudentsStore) ListStudentReport(ctx context.Context, schoolID, query string, limit, offset int) ([]service.StudentReportRow, int, error) {
	var total int
	if err := s.Pool.QueryRow(ctx, `
		SELECT count(*)
		FROM student
		WHERE school_id = $1
		  AND ($2 = '' OR strpos(lower(login), lower($2)) > 0 OR strpos(lower(email), lower($2)) > 0)`,
		schoolID, query,
	).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.Pool.Query(ctx, studentSummarySelect+`
		WHERE s.school_id = $1
		  AND ($2 = '' OR strpos(lower(s.login), lower($2)) > 0 OR strpos(lower(s.email), lower($2)) > 0)
		ORDER BY lower(s.login), s.student_id
		LIMIT $3 OFFSET $4`,
		schoolID, query, limit, offset,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	items := make([]service.StudentReportRow, 0)
	for rows.Next() {
		item, err := scanStudentSummary(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, service.StudentReportRow{StudentSummary: item})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func (s SchoolStudentsStore) getStudentSummary(ctx context.Context, schoolID, studentID string) (service.StudentSummary, error) {
	row := s.Pool.QueryRow(ctx, studentSummarySelect+`
		WHERE s.school_id = $1 AND s.student_id::text = $2`,
		schoolID, studentID,
	)
	item, err := scanStudentSummary(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.StudentSummary{}, service.ErrManagedStudentNotFound
	}
	return item, err
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanStudentSummary(row rowScanner) (service.StudentSummary, error) {
	var item service.StudentSummary
	var entryDate, expirationDate time.Time
	var lastTrade pgtype.Timestamptz
	if err := row.Scan(
		&item.StudentID,
		&item.Login,
		&item.Email,
		&entryDate,
		&expirationDate,
		&item.Suspended,
		&item.BalanceMinor,
		&item.PositionsCount,
		&item.TradesCount,
		&lastTrade,
	); err != nil {
		return service.StudentSummary{}, err
	}
	item.EntryDate = entryDate.Format("2006-01-02")
	item.ExpirationDate = expirationDate.Format("2006-01-02")
	if lastTrade.Valid {
		value := lastTrade.Time
		item.LastTradeAt = &value
	}
	return item, nil
}
