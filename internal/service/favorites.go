package service

import (
	"context"
	"errors"
	"regexp"
	"strings"
)

var (
	ErrInvalidFavorite  = errors.New("invalid favorites ticker")
	ErrFavoriteNotFound = errors.New("favorite not found")
	favoriteTicker      = regexp.MustCompile(`^[A-Z0-9._-]{1,20}$`)
)

type FavoriteStore interface {
	List(context.Context, string) ([]string, error)
	Add(context.Context, string, string) error
	Remove(context.Context, string, string) (bool, error)
}

type Favorites struct {
	Store   FavoriteStore
	Catalog *Catalog
}

func (s Favorites) List(ctx context.Context, student string) ([]string, error) {
	return s.Store.List(ctx, student)
}

func (s Favorites) Add(ctx context.Context, student, ticker string) error {
	ticker = strings.ToUpper(ticker)
	if !favoriteTicker.MatchString(ticker) {
		return ErrInvalidFavorite
	}
	items, err := s.Catalog.listStocks(ctx)
	if err != nil {
		return err
	}
	for _, item := range items {
		if item.Ticker == ticker {
			return s.Store.Add(ctx, student, ticker)
		}
	}
	return ErrFavoriteNotFound
}

func (s Favorites) Remove(ctx context.Context, student, ticker string) error {
	ticker = strings.ToUpper(ticker)
	if !favoriteTicker.MatchString(ticker) {
		return ErrInvalidFavorite
	}
	removed, err := s.Store.Remove(ctx, student, ticker)
	if err == nil && !removed {
		return ErrFavoriteNotFound
	}
	return err
}
