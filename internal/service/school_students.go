package service

import (
	"context"
	"errors"
	"fmt"
	"time"
	"unicode/utf8"
)

var (
	ErrManagedStudentNotFound = errors.New("student not found")
	ErrInvalidStudentRequest  = errors.New("invalid student request")
	ErrInvalidStudentAccess   = errors.New("invalid student access update")
)

type StudentSummary struct {
	StudentID      string     `json:"studentId"`
	Login          string     `json:"login"`
	Email          string     `json:"email"`
	EntryDate      string     `json:"entryDate"`
	ExpirationDate string     `json:"expirationDate"`
	Suspended      bool       `json:"suspended"`
	BalanceMinor   int64      `json:"balanceMinorUnits"`
	PositionsCount int        `json:"positionsCount"`
	TradesCount    int        `json:"tradesCount"`
	LastTradeAt    *time.Time `json:"lastTradeAt"`
}

type StudentPosition struct {
	ISIN         string `json:"isin"`
	Quantity     int64  `json:"quantity"`
	AveragePrice string `json:"averagePrice"`
}

type StudentTrade struct {
	TradeID    int64     `json:"tradeId"`
	ISIN       string    `json:"isin"`
	Side       string    `json:"side"`
	Quantity   int64     `json:"quantity"`
	Price      string    `json:"price"`
	ExecutedAt time.Time `json:"executedAt"`
}

type StudentDetail struct {
	StudentSummary
	Positions []StudentPosition `json:"positions"`
	Trades    []StudentTrade    `json:"recentTrades"`
}

type StudentPage struct {
	Items  []StudentSummary `json:"items"`
	Total  int              `json:"total"`
	Limit  int              `json:"limit"`
	Offset int              `json:"offset"`
}

type StudentReportRow struct {
	StudentSummary
}

type StudentAccessUpdate struct {
	ExpirationDate *string `json:"expirationDate"`
	Suspended      *bool   `json:"suspended"`
}

type SchoolStudentsStore interface {
	ListStudents(ctx context.Context, schoolID, query string, limit, offset int) (StudentPage, error)
	GetStudent(ctx context.Context, schoolID, studentID string) (StudentDetail, error)
	UpdateStudentAccess(ctx context.Context, schoolID, studentID string, update StudentAccessUpdate) (StudentDetail, error)
	ListStudentReport(ctx context.Context, schoolID, query string, limit, offset int) ([]StudentReportRow, int, error)
}

type SchoolStudents struct{ Store SchoolStudentsStore }

func (s SchoolStudents) List(ctx context.Context, schoolID, query string, limit, offset int) (StudentPage, error) {
	if s.Store == nil {
		return StudentPage{}, errors.New("school students store is nil")
	}
	if limit == 0 {
		limit = 50
	}
	if limit < 1 || limit > 100 || offset < 0 {
		return StudentPage{}, ErrInvalidStudentRequest
	}
	if utf8.RuneCountInString(query) > 100 {
		return StudentPage{}, ErrInvalidStudentRequest
	}
	return s.Store.ListStudents(ctx, schoolID, query, limit, offset)
}

func (s SchoolStudents) Get(ctx context.Context, schoolID, studentID string) (StudentDetail, error) {
	if s.Store == nil {
		return StudentDetail{}, errors.New("school students store is nil")
	}
	return s.Store.GetStudent(ctx, schoolID, studentID)
}

func (s SchoolStudents) Update(ctx context.Context, schoolID, studentID string, update StudentAccessUpdate) (StudentDetail, error) {
	if s.Store == nil {
		return StudentDetail{}, errors.New("school students store is nil")
	}
	if update.ExpirationDate == nil && update.Suspended == nil {
		return StudentDetail{}, fmt.Errorf("%w: no fields to update", ErrInvalidStudentAccess)
	}
	if update.ExpirationDate != nil {
		if _, err := time.Parse("2006-01-02", *update.ExpirationDate); err != nil {
			return StudentDetail{}, fmt.Errorf("%w: expirationDate must use YYYY-MM-DD", ErrInvalidStudentAccess)
		}
	}
	return s.Store.UpdateStudentAccess(ctx, schoolID, studentID, update)
}

func (s SchoolStudents) Report(ctx context.Context, schoolID, query string, limit, offset int) ([]StudentReportRow, int, error) {
	if s.Store == nil {
		return nil, 0, errors.New("school students store is nil")
	}
	if limit == 0 {
		limit = 500
	}
	if limit < 1 || limit > 5000 || offset < 0 {
		return nil, 0, ErrInvalidStudentRequest
	}
	if utf8.RuneCountInString(query) > 100 {
		return nil, 0, ErrInvalidStudentRequest
	}
	return s.Store.ListStudentReport(ctx, schoolID, query, limit, offset)
}
