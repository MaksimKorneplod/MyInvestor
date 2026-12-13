package service

import (
	"context"
	"sync"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

type Home struct {
	Catalog interface {
		Search(context.Context, string, int, int) (Page, error)
	}
	Quotes interface {
		Market(context.Context, quotes.Instrument) ([]quotes.Quote, error)
	}
	Favorites interface {
		List(context.Context, string) ([]string, error)
	}
}

type HomeSnapshot struct {
	Instruments []Instrument
	Quotes      []quotes.Quote
	Favorites   *[]string
	Unavailable []string
}

func (s Home) Get(ctx context.Context, student string) (HomeSnapshot, error) {
	ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()

	var page Page
	var market []quotes.Quote
	var favorites []string
	var catalogErr, quotesErr, favoritesErr error
	var wg sync.WaitGroup
	wg.Go(func() { page, catalogErr = s.Catalog.Search(ctx, "", 20, 0) })
	wg.Go(func() {
		market, quotesErr = s.Quotes.Market(ctx, quotes.Instrument{Engine: "stock", Market: "shares", Board: "TQBR"})
	})
	if student != "" {
		wg.Go(func() { favorites, favoritesErr = s.Favorites.List(ctx, student) })
	}
	wg.Wait()
	if ctx.Err() == context.Canceled {
		return HomeSnapshot{}, ctx.Err()
	}

	result := HomeSnapshot{Instruments: []Instrument{}, Quotes: []quotes.Quote{}, Unavailable: []string{}}
	wanted := make(map[string]bool)
	if catalogErr != nil {
		result.Unavailable = append(result.Unavailable, "catalog")
	} else {
		result.Instruments = append(result.Instruments, page.Items...)
		for _, item := range page.Items {
			wanted[item.Ticker] = true
		}
	}
	if favoritesErr != nil {
		result.Unavailable = append(result.Unavailable, "favorites")
	} else if student != "" {
		favorites = append([]string{}, favorites...)
		result.Favorites = &favorites
		for _, ticker := range favorites {
			wanted[ticker] = true
		}
	}
	if quotesErr != nil {
		result.Unavailable = append(result.Unavailable, "quotes")
	} else {
		for _, quote := range market {
			if wanted[quote.SecID] {
				result.Quotes = append(result.Quotes, quote)
			}
		}
	}
	return result, nil
}
