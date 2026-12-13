package handler

import (
	"context"
	"net/http"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func Portfolio(get func(context.Context, string) (service.PortfolioView, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		view, err := get(r.Context(), studentID(r))
		if err != nil {
			writeMapped(w, err)
			return
		}
		writeJSON(w, http.StatusOK, view)
	}
}
