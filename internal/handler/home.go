package handler

import (
	"context"
	"net/http"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func Home(sessions StudentSessionStore, get func(context.Context, string) (service.HomeSnapshot, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		var student string
		if len(r.Header.Values("Authorization")) > 0 {
			var err error
			student, err = authenticateStudent(r, sessions)
			if writeSessionError(w, r, err) {
				return
			}
		}
		snapshot, err := get(r.Context(), student)
		if err != nil {
			writeMapped(w, err)
			return
		}
		writeJSON(w, http.StatusOK, struct {
			Instruments []service.Instrument `json:"instruments"`
			Quotes      []QuoteDTO           `json:"quotes"`
			Favorites   *[]string            `json:"favorites,omitempty"`
			Unavailable []string             `json:"unavailable"`
		}{snapshot.Instruments, toDTOs(snapshot.Quotes), snapshot.Favorites, snapshot.Unavailable})
	}
}
