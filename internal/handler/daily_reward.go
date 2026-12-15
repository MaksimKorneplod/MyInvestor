package handler

import (
	"errors"
	"net/http"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func DailyReward(store service.DailyRewardStore) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		result, err := store.ClaimDailyReward(r.Context(), studentID(r))
		switch {
		case err == nil:
			writeJSON(w, http.StatusOK, result)
		case errors.Is(err, service.ErrBalanceLimit):
			writeError(w, http.StatusConflict, "balance_limit", "Virtual balance limit exceeded.")
		default:
			writeMapped(w, err)
		}
	}
}
