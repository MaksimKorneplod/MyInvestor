package handler

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func Rating(page func(context.Context, string, int, int) (service.RatingPage, error)) http.HandlerFunc {
	return func(writer http.ResponseWriter, request *http.Request) {
		limit, offset, validationError := ratingPageQuery(request)
		if validationError != nil {
			writeJSON(writer, http.StatusBadRequest, map[string]string{"error": validationError.Error()})
			return
		}
		result, queryError := page(request.Context(), studentID(request), limit, offset)
		writeRating(writer, result, queryError)
	}
}

func ratingPageQuery(request *http.Request) (int, int, error) {
	limit, limitError := ratingLimit(request.URL.Query().Get("limit"))
	if limitError != nil {
		return 0, 0, limitError
	}
	offset, offsetError := ratingOffset(request.URL.Query().Get("offset"))
	if offsetError != nil {
		return 0, 0, offsetError
	}
	return limit, offset, nil
}

func ratingLimit(rawLimit string) (int, error) {
	if rawLimit == "" {
		return 50, nil
	}
	limit, parseError := strconv.Atoi(rawLimit)
	if parseError != nil {
		return 0, errors.New("invalid limit parameter")
	}
	if limit < 1 {
		return 0, errors.New("invalid limit parameter (must be >= 1)")
	}
	if limit > 100 {
		return 100, nil
	}
	return limit, nil
}

func ratingOffset(rawOffset string) (int, error) {
	if rawOffset == "" {
		return 0, nil
	}
	offset, parseError := strconv.Atoi(rawOffset)
	if parseError != nil {
		return 0, errors.New("invalid offset parameter")
	}
	if offset < 0 {
		return 0, errors.New("invalid offset parameter (must be >= 0)")
	}
	return offset, nil
}

func writeRating(writer http.ResponseWriter, page service.RatingPage, queryError error) {
	switch {
	case queryError == nil:
		writeJSON(writer, http.StatusOK, page)
	case errors.Is(queryError, service.ErrPriceUnavailable), errors.Is(queryError, service.ErrSourceUnavailable):
		writeError(writer, http.StatusServiceUnavailable, "market_unavailable", "Market price unavailable.")
	default:
		writeMapped(writer, queryError)
	}
}
