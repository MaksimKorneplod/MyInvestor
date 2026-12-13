package handler

import (
	"context"
	"errors"
	"net/http"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type favoritesAPI interface {
	List(context.Context, string) ([]string, error)
	Add(context.Context, string, string) error
	Remove(context.Context, string, string) error
}

func MountFavorites(mux *http.ServeMux, sessions StudentSessionStore, favorites favoritesAPI) {
	const path = "/api/v1/student/favorites"
	mux.Handle("GET "+path, StudentAuth(sessions, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		items, err := favorites.List(r.Context(), studentID(r))
		if err != nil {
			writeFavoriteError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, struct {
			Tickers []string `json:"tickers"`
		}{Tickers: items})
	})))
	mux.Handle("PUT "+path+"/{ticker}", StudentAuth(sessions, favoriteMutation(favorites.Add)))
	mux.Handle("DELETE "+path+"/{ticker}", StudentAuth(sessions, favoriteMutation(favorites.Remove)))
}

func favoriteMutation(action func(context.Context, string, string) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := action(r.Context(), studentID(r), r.PathValue("ticker")); err != nil {
			writeFavoriteError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}

func writeFavoriteError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, service.ErrInvalidFavorite):
		writeError(w, 400, "bad_request", "Invalid ticker.")
	case errors.Is(err, service.ErrFavoriteNotFound):
		writeError(w, 404, "not_found", "Instrument or favorite not found.")
	case errors.Is(err, service.ErrSourceUnavailable):
		writeError(w, 503, "market_unavailable", "Instrument catalog unavailable.")
	default:
		writeMapped(w, err)
	}
}
