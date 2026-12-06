package service

import (
	"context"
	"errors"
	"strings"
	"testing"
)

type schoolStudentsStoreStub struct {
	query        string
	limit        int
	offset       int
	update       StudentAccessUpdate
	listErr      error
	updateDetail StudentDetail
}

func (s *schoolStudentsStoreStub) ListStudents(_ context.Context, _, query string, limit, offset int) (StudentPage, error) {
	s.query, s.limit, s.offset = query, limit, offset
	return StudentPage{Limit: limit, Offset: offset}, s.listErr
}
func (*schoolStudentsStoreStub) GetStudent(context.Context, string, string) (StudentDetail, error) {
	return StudentDetail{}, nil
}
func (s *schoolStudentsStoreStub) UpdateStudentAccess(_ context.Context, _, _ string, update StudentAccessUpdate) (StudentDetail, error) {
	s.update = update
	return s.updateDetail, nil
}
func (*schoolStudentsStoreStub) ListStudentReport(context.Context, string, string, int, int) ([]StudentReportRow, int, error) {
	return nil, 0, nil
}

func TestSchoolStudentsListValidatesPaginationAndSearch(t *testing.T) {
	store := &schoolStudentsStoreStub{}
	svc := SchoolStudents{Store: store}
	if _, err := svc.List(context.Background(), "school", "alex", 0, 0); err != nil {
		t.Fatalf("List() with default limit returned error: %v", err)
	}
	if store.limit != 50 || store.query != "alex" {
		t.Fatalf("List() arguments = limit %d query %q; want 50 and alex", store.limit, store.query)
	}
	for _, tt := range []struct {
		limit  int
		offset int
		query  string
	}{
		{limit: 101},
		{offset: -1},
		{query: strings.Repeat("x", 101)},
	} {
		if _, err := svc.List(context.Background(), "school", tt.query, tt.limit, tt.offset); !errors.Is(err, ErrInvalidStudentRequest) {
			t.Errorf("List(%q, %d, %d) error = %v, want invalid request", tt.query, tt.limit, tt.offset, err)
		}
	}
}

func TestSchoolStudentsUpdateValidatesAndDelegates(t *testing.T) {
	store := &schoolStudentsStoreStub{}
	svc := SchoolStudents{Store: store}
	date := "2027-01-31"
	suspended := true
	update := StudentAccessUpdate{ExpirationDate: &date, Suspended: &suspended}
	if _, err := svc.Update(context.Background(), "school", "student", update); err != nil {
		t.Fatalf("Update() error = %v", err)
	}
	if store.update.ExpirationDate == nil || *store.update.ExpirationDate != date || store.update.Suspended == nil || !*store.update.Suspended {
		t.Fatalf("UpdateStudentAccess() received %+v", store.update)
	}
	for _, invalid := range []StudentAccessUpdate{
		{},
		{ExpirationDate: stringPointer("31/01/2027")},
	} {
		if _, err := svc.Update(context.Background(), "school", "student", invalid); !errors.Is(err, ErrInvalidStudentAccess) {
			t.Errorf("Update(%+v) error = %v, want invalid access update", invalid, err)
		}
	}
}

func stringPointer(value string) *string { return &value }
