package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
)

const ratingRosterSQL = `
SELECT student.student_id::text, student.login, profile.balance,
       holding.instrument_isin, holding.quantity
FROM student
JOIN student_info AS profile USING (student_id)
LEFT JOIN portfolio_position AS holding USING (student_id)
WHERE student.school_id = $1
ORDER BY student.student_id, holding.instrument_isin`

func (store StudentStore) SchoolRoster(requestContext context.Context, studentID string) ([]service.RosterStudent, error) {
	schoolID, queryError := store.schoolOfStudent(requestContext, studentID)
	if queryError != nil {
		return nil, queryError
	}
	return store.rosterBySchool(requestContext, schoolID)
}

func (store StudentStore) schoolOfStudent(requestContext context.Context, studentID string) (string, error) {
	var schoolID string
	queryError := store.Pool.QueryRow(requestContext, `SELECT school_id::text FROM student WHERE student_id = $1`, studentID).Scan(&schoolID)
	if errors.Is(queryError, pgx.ErrNoRows) {
		return "", fmt.Errorf("student profile missing")
	}
	return schoolID, queryError
}

func (store StudentStore) rosterBySchool(requestContext context.Context, schoolID string) ([]service.RosterStudent, error) {
	rows, queryError := store.Pool.Query(requestContext, ratingRosterSQL, schoolID)
	if queryError != nil {
		return nil, queryError
	}
	defer rows.Close()
	return collectRoster(rows)
}

func collectRoster(rows pgx.Rows) ([]service.RosterStudent, error) {
	roster := make([]service.RosterStudent, 0)
	for rows.Next() {
		student, holding, queryError := scanRosterRow(rows)
		if queryError != nil {
			return nil, queryError
		}
		roster = appendRoster(roster, student, holding)
	}
	return roster, rows.Err()
}

func scanRosterRow(rows pgx.Rows) (service.RosterStudent, *service.RatingHolding, error) {
	var student service.RosterStudent
	var isin *string
	var quantity *int64
	queryError := rows.Scan(&student.StudentID, &student.Login, &student.BalanceMinor, &isin, &quantity)
	if queryError != nil {
		return service.RosterStudent{}, nil, queryError
	}
	if isin == nil || quantity == nil {
		return student, nil, nil
	}
	holding := service.RatingHolding{ISIN: *isin, Quantity: *quantity}
	return student, &holding, nil
}

func appendRoster(roster []service.RosterStudent, student service.RosterStudent, holding *service.RatingHolding) []service.RosterStudent {
	if len(roster) == 0 || roster[len(roster)-1].StudentID != student.StudentID {
		roster = append(roster, student)
	}
	if holding == nil {
		return roster
	}
	last := len(roster) - 1
	roster[last].Holdings = append(roster[last].Holdings, *holding)
	return roster
}
