package handler

import (
	"context"
	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"net/http"
	"time"
)

func PortfolioHistory(list func(context.Context, string, time.Time) ([]service.PortfolioSnapshot, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		days, ok := map[string]int{"day": 1, "week": 7, "month": 30, "halfYear": 183, "year": 365, "fiveYears": 1826}[r.URL.Query().Get("period")]
		if !ok {
			writeError(w, 400, "invalid_period", "Некорректный период")
			return
		}
		items, err := list(r.Context(), studentID(r), time.Now().UTC().Add(-time.Duration(days)*24*time.Hour))
		if err != nil {
			writeMapped(w, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, 200, map[string]any{"items": items})
	}
}
