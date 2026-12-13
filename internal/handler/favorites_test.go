package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

type favoriteTestStore map[string]map[string]bool

func (s favoriteTestStore) List(_ context.Context, id string) ([]string, error) {
	out := []string{}
	for ticker := range s[id] {
		out = append(out, ticker)
	}
	return out, nil
}
func (s favoriteTestStore) Add(_ context.Context, id, ticker string) error {
	s[id][ticker] = true
	return nil
}
func (s favoriteTestStore) Remove(_ context.Context, id, ticker string) (bool, error) {
	had := s[id][ticker]
	delete(s[id], ticker)
	return had, nil
}

type favoriteCatalogFixture struct{}

func (favoriteCatalogFixture) ListStocks(context.Context) ([]service.Instrument, error) {
	return []service.Instrument{{Ticker: "SBER"}, {Ticker: "GAZP"}}, nil
}

func TestFavoritesEndpoints(t *testing.T) {
	store := favoriteTestStore{"student": {"GAZP": true}, "other": {"SBER": true}}
	sessions := studentSessionStub(func(context.Context, string) (string, error) { return "student", nil })
	mux := http.NewServeMux()
	MountFavorites(mux, sessions, service.Favorites{Store: store, Catalog: service.NewCatalog(favoriteCatalogFixture{}, 0)})
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{"PUT", "/sber", "", 204}, {"PUT", "/SBER", "", 204}, {"PUT", "/unknown", "", 404},
		{"DELETE", "/GAZP", "", 204}, {"GET", "", "{\"tickers\":[\"SBER\"]}", 200},
		{"DELETE", "/SBER", "", 204}, {"GET", "", "{\"tickers\":[]}", 200},
	} {
		r := httptest.NewRequest(tc.method, "/api/v1/student/favorites"+tc.path+"?student_id=other", nil)
		r.Header.Set("Authorization", "Bearer good")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != tc.status || strings.TrimSpace(w.Body.String()) != tc.body && tc.status < 400 {
			t.Fatalf("%s %s: %d %s", tc.method, tc.path, w.Code, w.Body)
		}
	}
	if !store["other"]["SBER"] {
		t.Fatal("modified another student's favorites")
	}
}
