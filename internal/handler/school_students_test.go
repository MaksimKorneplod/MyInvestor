package handler

import (
	"context"
	"encoding/csv"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type schoolStudentsServiceStub struct {
	schoolID string
	query    string
	limit    int
	offset   int
	update   service.StudentAccessUpdate
	err      error
}

func (s *schoolStudentsServiceStub) List(_ context.Context, schoolID, query string, limit, offset int) (service.StudentPage, error) {
	s.schoolID, s.query, s.limit, s.offset = schoolID, query, limit, offset
	return service.StudentPage{Items: []service.StudentSummary{}, Total: 0, Limit: limit, Offset: offset}, s.err
}

func (s *schoolStudentsServiceStub) Get(_ context.Context, schoolID, _ string) (service.StudentDetail, error) {
	s.schoolID = schoolID
	return service.StudentDetail{}, s.err
}

func (s *schoolStudentsServiceStub) Update(_ context.Context, schoolID, _ string, update service.StudentAccessUpdate) (service.StudentDetail, error) {
	s.schoolID, s.update = schoolID, update
	return service.StudentDetail{}, s.err
}

func (s *schoolStudentsServiceStub) Report(_ context.Context, schoolID, query string, limit, offset int) ([]service.StudentReportRow, int, error) {
	s.schoolID, s.query, s.limit, s.offset = schoolID, query, limit, offset
	at := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	return []service.StudentReportRow{{StudentSummary: service.StudentSummary{
		StudentID: "student-id", Login: "=2+2", Email: "student@example.test",
		EntryDate: "2026-01-01", ExpirationDate: "2026-12-31", BalanceMinor: 12345,
		LastTradeAt: &at,
	}}}, 1, s.err
}

func TestSchoolStudentsListUsesAuthenticatedSchoolAndPagination(t *testing.T) {
	svc := &schoolStudentsServiceStub{}
	handler := SchoolStudents(svc)
	request := httptest.NewRequest(http.MethodGet, "/api/v1/schools/students?q=alex&limit=20&offset=40", nil)
	request = request.WithContext(context.WithValue(request.Context(), schoolIDKey{}, "school-id"))
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d: %s", recorder.Code, http.StatusOK, recorder.Body)
	}
	if svc.schoolID != "school-id" || svc.query != "alex" || svc.limit != 20 || svc.offset != 40 {
		t.Fatalf("service arguments: school=%q query=%q limit=%d offset=%d", svc.schoolID, svc.query, svc.limit, svc.offset)
	}
}

func TestSchoolStudentsAccessUpdateValidatesAndPassesFields(t *testing.T) {
	svc := &schoolStudentsServiceStub{}
	handler := SchoolStudents(svc)
	request := httptest.NewRequest(http.MethodPatch, "/api/v1/schools/students/student-id/access",
		strings.NewReader(`{"expirationDate":"2027-01-31","suspended":true}`))
	request = request.WithContext(context.WithValue(request.Context(), schoolIDKey{}, "school-id"))
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d: %s", recorder.Code, http.StatusOK, recorder.Body)
	}
	if svc.schoolID != "school-id" || svc.update.ExpirationDate == nil || *svc.update.ExpirationDate != "2027-01-31" || svc.update.Suspended == nil || !*svc.update.Suspended {
		t.Fatalf("service arguments: school=%q update=%+v", svc.schoolID, svc.update)
	}
}

func TestSchoolStudentsRejectsInvalidAccessUpdateBody(t *testing.T) {
	for _, body := range []string{
		`{}`,
		`{"suspended":"true"}`,
		`{"suspended":false,"extra":true}`,
		`{"suspended":false}{"suspended":true}`,
	} {
		svc := &schoolStudentsServiceStub{}
		request := httptest.NewRequest(http.MethodPatch, "/api/v1/schools/students/student-id/access", strings.NewReader(body))
		recorder := httptest.NewRecorder()
		SchoolStudents(svc).ServeHTTP(recorder, request)
		if recorder.Code != http.StatusBadRequest {
			t.Errorf("body %q status = %d, want %d", body, recorder.Code, http.StatusBadRequest)
		}
	}
}

func TestSchoolStudentReportEscapesSpreadsheetFormulas(t *testing.T) {
	svc := &schoolStudentsServiceStub{}
	request := httptest.NewRequest(http.MethodGet, "/api/v1/schools/reports/students.csv?limit=10", nil)
	request = request.WithContext(context.WithValue(request.Context(), schoolIDKey{}, "school-id"))
	recorder := httptest.NewRecorder()
	SchoolStudents(svc).ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK || recorder.Header().Get("Content-Type") != "text/csv; charset=utf-8" {
		t.Fatalf("status/content type = %d/%q", recorder.Code, recorder.Header().Get("Content-Type"))
	}
	rows, err := csv.NewReader(strings.NewReader(recorder.Body.String())).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[1][1] != "'=2+2" {
		t.Fatalf("CSV rows = %#v; formula should be escaped", rows)
	}
}
