package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type rewardStoreFunc func(context.Context, string) (service.DailyRewardResult, error)

func (f rewardStoreFunc) ClaimDailyReward(ctx context.Context, id string) (service.DailyRewardResult, error) {
	return f(ctx, id)
}

func TestDailyRewardAuthenticationAndResponse(t *testing.T) {
	called := false
	store := rewardStoreFunc(func(_ context.Context, id string) (service.DailyRewardResult, error) {
		called = true
		if id != "student" {
			t.Fatalf("wrong identity %q", id)
		}
		return service.DailyRewardResult{Awarded: true, Amount: 10000, Balance: 110000, Streak: 1, LastClaimDate: "2026-01-01"}, nil
	})
	sessions := studentSessionStub(func(context.Context, string) (string, error) { return "student", nil })
	handler := StudentAuth(sessions, DailyReward(store))
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/v1/student/daily-reward", nil))
	if w.Code != http.StatusUnauthorized || called {
		t.Fatalf("unauthenticated: %d called=%v", w.Code, called)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/student/daily-reward?student_id=other", nil)
	req.Header.Set("Authorization", "Bearer token")
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	var result service.DailyRewardResult
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if w.Code != http.StatusOK || !called || !result.Awarded || result.Amount != 10000 || result.Streak != 1 {
		t.Fatalf("response %d %+v", w.Code, result)
	}
}
