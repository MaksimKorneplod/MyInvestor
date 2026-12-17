package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type tradeHistorySessions struct{}

func (tradeHistorySessions) FindActiveStudentSession(_ context.Context, hash string) (string, error) {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer valid-token")
	if hash != bearerHash(req) {
		return "", service.ErrSessionNotFound
	}
	return "current-student", nil
}

func TestTradeHistoryAuthenticationAndPagination(t *testing.T) {
	for _, tc := range []struct {
		name, query, token    string
		status, limit, offset int
		rows                  []service.StudentTrade
		wantCount             int
		hasMore               bool
	}{
		{name: "missing session", status: 401},
		{name: "invalid session", token: "revoked-token", status: 401},
		{name: "invalid offset", query: "?offset=-1", token: "valid-token", status: 400},
		{name: "invalid limit", query: "?limit=0", token: "valid-token", status: 400},
		{name: "empty default page", token: "valid-token", status: 200, limit: 50},
		{name: "page with lookahead", query: "?limit=1&offset=2&student_id=another-student", token: "valid-token", status: 200,
			limit: 1, offset: 2, rows: []service.StudentTrade{{TradeID: 9}, {TradeID: 8}}, wantCount: 1, hasMore: true},
		{name: "exact final page", query: "?limit=1", token: "valid-token", status: 200,
			limit: 1, rows: []service.StudentTrade{{TradeID: 9}}, wantCount: 1},
		{name: "capped limit", query: "?limit=101", token: "valid-token", status: 200, limit: 100},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			mux := http.NewServeMux()
			mux.Handle("GET /api/v1/student/trades", StudentAuth(tradeHistorySessions{}, TradeHistory(
				func(_ context.Context, student string, limit, offset int) ([]service.StudentTrade, error) {
					calls++
					if student != "current-student" || limit != tc.limit+1 || offset != tc.offset {
						t.Fatalf("query used student %q, limit %d, offset %d", student, limit, offset)
					}
					return tc.rows, nil
				},
			)))
			req := httptest.NewRequest(http.MethodGet, "/api/v1/student/trades"+tc.query, nil)
			if tc.token != "" {
				req.Header.Set("Authorization", "Bearer "+tc.token)
			}
			res := httptest.NewRecorder()
			mux.ServeHTTP(res, req)
			if res.Code != tc.status {
				t.Fatalf("status %d, body %s", res.Code, res.Body)
			}
			if tc.status != 200 {
				if calls != 0 {
					t.Fatalf("called history %d times for a rejected request", calls)
				}
				return
			}
			var page struct {
				Items         []service.StudentTrade
				Limit, Offset int
				HasMore       bool
			}
			if err := json.Unmarshal(res.Body.Bytes(), &page); err != nil {
				t.Fatal(err)
			}
			if calls != 1 || page.Items == nil || len(page.Items) != tc.wantCount ||
				page.Limit != tc.limit || page.Offset != tc.offset || page.HasMore != tc.hasMore {
				t.Fatalf("unexpected page: %+v, calls: %d", page, calls)
			}
			if tc.wantCount > 0 && page.Items[0].TradeID != 9 {
				t.Fatalf("unexpected trade: %+v", page.Items[0])
			}
		})
	}
}
