package handler

import (
	"context"
	"net/http"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func TradeHistory(list func(context.Context, string, int, int) ([]service.StudentTrade, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		limit, offset, err := readPageQuery(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}

		items, err := list(r.Context(), studentID(r), limit+1, offset)
		if err != nil {
			writeMapped(w, err)
			return
		}
		hasMore := len(items) > limit
		if hasMore {
			items = items[:limit]
		}
		if items == nil {
			items = []service.StudentTrade{}
		}
		writeJSON(w, http.StatusOK, struct {
			Items   []service.StudentTrade `json:"items"`
			Limit   int                    `json:"limit"`
			Offset  int                    `json:"offset"`
			HasMore bool                   `json:"hasMore"`
		}{Items: items, Limit: limit, Offset: offset, HasMore: hasMore})
	}
}
