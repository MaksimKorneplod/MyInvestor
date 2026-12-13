package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"net/http/httptest"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

type homeFixture struct{ failQuotes bool }

func (f homeFixture) Search(context.Context, string, int, int) (service.Page, error) {
	return service.Page{Items: []service.Instrument{{Ticker: "SBER"}}}, nil
}

func (f homeFixture) Market(context.Context, quotes.Instrument) ([]quotes.Quote, error) {
	if f.failQuotes {
		return nil, errors.New("source unavailable")
	}
	return []quotes.Quote{{SecID: "SBER"}, {SecID: "GAZP"}, {SecID: "OTHER"}}, nil
}

func (f homeFixture) List(_ context.Context, id string) ([]string, error) {
	if id != "authenticated" {
		return nil, errors.New("unexpected identity")
	}
	return []string{"GAZP"}, nil
}

func TestHomeEndpoint(t *testing.T) {
	sessions := studentSessionStub(func(_ context.Context, hash string) (string, error) {
		if hash == bearerHash(authorizedHomeRequest()) {
			return "authenticated", nil
		}
		return "", service.ErrSessionNotFound
	})
	for _, tc := range []struct {
		name             string
		token            string
		failQuotes       bool
		code, quoteCount int
		wantFavorites    bool
	}{
		{"anonymous", "", false, 200, 1, false},
		{"student", "Bearer good", false, 200, 2, true},
		{"partial", "Bearer good", true, 200, 0, true},
		{"invalid", "Bearer bad", false, 401, 0, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			fixture := homeFixture{failQuotes: tc.failQuotes}
			s := service.Home{Catalog: fixture, Quotes: fixture, Favorites: fixture}
			r := httptest.NewRequest("GET", "/api/v1/home?student_id=other", nil)
			if tc.token != "" {
				r.Header.Set("Authorization", tc.token)
			}
			w := httptest.NewRecorder()
			Home(sessions, s.Get)(w, r)
			if w.Code != tc.code || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("%d: %s", w.Code, w.Body)
			}
			if tc.code != 200 {
				return
			}
			var result struct {
				Instruments []service.Instrument
				Quotes      []QuoteDTO
				Favorites   *[]string
				Unavailable []string
			}
			if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if len(result.Instruments) != 1 || len(result.Quotes) != tc.quoteCount || (result.Favorites != nil) != tc.wantFavorites {
				t.Fatalf("%s", w.Body)
			}
			if tc.failQuotes && (len(result.Unavailable) != 1 || result.Unavailable[0] != "quotes") {
				t.Fatalf("%s", w.Body)
			}
		})
	}
}

func authorizedHomeRequest() *http.Request {
	r := httptest.NewRequest("GET", "/api/v1/home", nil)
	r.Header.Set("Authorization", "Bearer good")
	return r
}
