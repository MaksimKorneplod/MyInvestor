package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func Trade(action func(context.Context, string, string, int64) (service.TradeResult, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ISIN     string `json:"isin"`
			Quantity int64  `json:"quantity"`
		}
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
		dec.DisallowUnknownFields()
		if dec.Decode(&req) != nil || dec.Decode(&struct{}{}) != io.EOF {
			writeError(w, 400, "bad_request", "Expected an ISIN and an integer quantity.")
			return
		}
		result, err := action(r.Context(), studentID(r), req.ISIN, req.Quantity)
		switch {
		case err == nil:
			writeJSON(w, 201, result)
		case errors.Is(err, service.ErrInvalidTrade):
			writeError(w, 400, "bad_request", "Expected an ISIN and a quantity from 1 to 1000000.")
		case errors.Is(err, service.ErrUnknownInstrument):
			writeError(w, 404, "instrument_not_found", "Instrument not found.")
		case errors.Is(err, service.ErrInsufficientBalance):
			writeError(w, 409, "insufficient_balance", "Insufficient balance.")
		case errors.Is(err, service.ErrInsufficientQuantity):
			writeError(w, 409, "insufficient_quantity", "Insufficient position quantity.")
		case errors.Is(err, service.ErrBalanceLimit):
			writeError(w, 409, "balance_limit", "Virtual balance limit exceeded.")
		case errors.Is(err, service.ErrPriceUnavailable), errors.Is(err, service.ErrSourceUnavailable):
			writeError(w, 503, "market_unavailable", "Market price unavailable.")
		default:
			writeMapped(w, err)
		}
	}
}
