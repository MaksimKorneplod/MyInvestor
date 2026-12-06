package handler

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type schoolStudentsService interface {
	List(ctx context.Context, schoolID, query string, limit, offset int) (service.StudentPage, error)
	Get(ctx context.Context, schoolID, studentID string) (service.StudentDetail, error)
	Update(ctx context.Context, schoolID, studentID string, update service.StudentAccessUpdate) (service.StudentDetail, error)
	Report(ctx context.Context, schoolID, query string, limit, offset int) ([]service.StudentReportRow, int, error)
}

func SchoolStudents(s schoolStudentsService) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/schools/students", func(w http.ResponseWriter, r *http.Request) {
		limit, offset, err := pageQuery(r, 50, 100)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid_pagination", err.Error())
			return
		}
		page, err := s.List(r.Context(), schoolIDFromRequest(r), strings.TrimSpace(r.URL.Query().Get("q")), limit, offset)
		if err != nil {
			writeStudentServiceError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, page)
	})
	mux.HandleFunc("GET /api/v1/schools/students/{studentID}", func(w http.ResponseWriter, r *http.Request) {
		detail, err := s.Get(r.Context(), schoolIDFromRequest(r), r.PathValue("studentID"))
		if err != nil {
			writeStudentServiceError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, detail)
	})
	mux.HandleFunc("PATCH /api/v1/schools/students/{studentID}/access", func(w http.ResponseWriter, r *http.Request) {
		var update service.StudentAccessUpdate
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		decoder := json.NewDecoder(r.Body)
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&update); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_request", "Expected expirationDate and/or suspended.")
			return
		}
		if err := decoder.Decode(new(any)); err != io.EOF {
			writeError(w, http.StatusBadRequest, "invalid_request", "Expected exactly one JSON object.")
			return
		}
		if update.ExpirationDate == nil && update.Suspended == nil {
			writeError(w, http.StatusBadRequest, "invalid_access_update", "At least one access field is required.")
			return
		}
		detail, err := s.Update(r.Context(), schoolIDFromRequest(r), r.PathValue("studentID"), update)
		if err != nil {
			writeStudentServiceError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, detail)
	})
	mux.HandleFunc("GET /api/v1/schools/reports/students.csv", func(w http.ResponseWriter, r *http.Request) {
		limit, offset, err := pageQuery(r, 500, 5000)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid_pagination", err.Error())
			return
		}
		rows, total, err := s.Report(r.Context(), schoolIDFromRequest(r), strings.TrimSpace(r.URL.Query().Get("q")), limit, offset)
		if err != nil {
			writeStudentServiceError(w, err)
			return
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="students-report.csv"`)
		w.Header().Set("X-Total-Count", strconv.Itoa(total))
		w.Header().Set("X-Limit", strconv.Itoa(limit))
		w.Header().Set("X-Offset", strconv.Itoa(offset))
		if offset+len(rows) < total {
			w.Header().Set("X-Next-Offset", strconv.Itoa(offset+len(rows)))
		}
		writer := csv.NewWriter(w)
		if err := writer.Write([]string{"student_id", "login", "email", "entry_date", "expiration_date", "suspended", "balance_minor_units", "positions_count", "trades_count", "last_trade_at"}); err != nil {
			slog.Error("write school student report header failed", "error", err)
			return
		}
		for _, row := range rows {
			item := row.StudentSummary
			values := []string{
				item.StudentID,
				csvSafeText(item.Login),
				csvSafeText(item.Email),
				item.EntryDate,
				item.ExpirationDate,
				strconv.FormatBool(item.Suspended),
				strconv.FormatInt(item.BalanceMinor, 10),
				strconv.Itoa(item.PositionsCount),
				strconv.Itoa(item.TradesCount),
				"",
			}
			if item.LastTradeAt != nil {
				values[len(values)-1] = item.LastTradeAt.UTC().Format("2006-01-02T15:04:05Z")
			}
			if err := writer.Write(values); err != nil {
				slog.Error("write school student report row failed", "error", err)
				return
			}
		}
		writer.Flush()
		if err := writer.Error(); err != nil {
			slog.Error("flush school student report failed", "error", err)
		}
	})
	return mux
}

func pageQuery(r *http.Request, defaultLimit, maxLimit int) (limit, offset int, err error) {
	limit = defaultLimit
	if raw := r.URL.Query().Get("limit"); raw != "" {
		limit, err = strconv.Atoi(raw)
		if err != nil || limit < 1 || limit > maxLimit {
			return 0, 0, errors.New("limit is out of range")
		}
	}
	if raw := r.URL.Query().Get("offset"); raw != "" {
		offset, err = strconv.Atoi(raw)
		if err != nil || offset < 0 {
			return 0, 0, errors.New("offset must be non-negative")
		}
	}
	return limit, offset, nil
}

func writeStudentServiceError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, service.ErrInvalidStudentRequest):
		writeError(w, http.StatusBadRequest, "invalid_student_request", err.Error())
	case errors.Is(err, service.ErrInvalidStudentAccess):
		writeError(w, http.StatusBadRequest, "invalid_access_update", err.Error())
	case errors.Is(err, service.ErrManagedStudentNotFound):
		writeError(w, http.StatusNotFound, "student_not_found", "Student not found.")
	default:
		slog.Error("school student request failed", "error", err)
		writeError(w, http.StatusInternalServerError, "internal", "Internal server error.")
	}
}

func csvSafeText(value string) string {
	trimmed := strings.TrimLeft(value, " \t\r\n")
	if trimmed != "" && strings.ContainsRune("=+-@", rune(trimmed[0])) {
		return "'" + value
	}
	return value
}
