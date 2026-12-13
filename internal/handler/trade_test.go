package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func TestTradeDeadlineCoversAuthenticationAndExecution(t *testing.T) {
	for _, stage := range []string{"authentication", "execution"} {
		t.Run(stage, func(t *testing.T) {
			var sessionDeadline time.Time
			called := false
			sessions := studentSessionStub(func(ctx context.Context, _ string) (string, error) {
				var ok bool
				sessionDeadline, ok = ctx.Deadline()
				if !ok {
					t.Fatal("missing authentication deadline")
				}
				if stage == "authentication" {
					<-ctx.Done()
					return "", ctx.Err()
				}
				return "student", nil
			})
			trade := Trade(func(ctx context.Context, id, _ string, _ int64) (service.TradeResult, error) {
				called = true
				if deadline, ok := ctx.Deadline(); !ok || !deadline.Equal(sessionDeadline) || id != "student" {
					t.Fatalf("execution deadline = %v, session deadline = %v, student = %q", deadline, sessionDeadline, id)
				}
				<-ctx.Done()
				return service.TradeResult{}, ctx.Err()
			})
			h := WithTradeDeadline(50*time.Millisecond, StudentAuth(sessions, trade))
			r := httptest.NewRequest(http.MethodPost, "/api/v1/student/trades/buy", strings.NewReader(`{"isin":"RU0009029540","quantity":1}`))
			r.Header.Set("Authorization", "Bearer good")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != http.StatusGatewayTimeout || !strings.Contains(w.Body.String(), "request_timeout") {
				t.Fatalf("status = %d, body = %s", w.Code, w.Body.String())
			}
			if called != (stage == "execution") {
				t.Fatalf("trade called = %v", called)
			}
		})
	}
}
