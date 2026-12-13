package service

import (
	"context"
	"errors"
	"regexp"
	"strings"

	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

var (
	ErrUnknownInstrument    = errors.New("unknown instrument")
	ErrInvalidTrade         = errors.New("invalid trade")
	ErrPriceUnavailable     = errors.New("price unavailable")
	ErrInsufficientQuantity = errors.New("insufficient quantity")
	ErrBalanceLimit         = errors.New("balance limit exceeded")
	ErrInsufficientBalance  = errors.New("insufficient balance")
	isinPattern             = regexp.MustCompile(`^[A-Z]{2}[A-Z0-9]{9}[0-9]$`)
	pricePattern            = regexp.MustCompile(`^[0-9]{1,16}(\.[0-9]{1,8})?$`)
)

func (c *Catalog) ByISIN(ctx context.Context, isin string) (Instrument, error) {
	items, err := c.listStocks(ctx)
	if err != nil {
		return Instrument{}, err
	}
	for _, item := range items {
		if item.ID == isin {
			return item, nil
		}
	}
	return Instrument{}, ErrUnknownInstrument
}

func ShareMarket() quotes.Instrument {
	return quotes.Instrument{Engine: "stock", Market: "shares", Board: "TQBR"}
}

type ShareQuotes interface {
	One(context.Context, quotes.Instrument) (*quotes.Quote, error)
}

func usablePrice(q *quotes.Quote) bool {
	if q == nil || q.Last == nil || !pricePattern.MatchString(q.Last.String()) {
		return false
	}
	return strings.Trim(q.Last.String(), "0.") != ""
}

type TradeResult struct {
	TradeID  int64  `json:"trade_id"`
	ISIN     string `json:"isin"`
	Quantity int64  `json:"quantity"`
	Price    string `json:"price"`
	Balance  int64  `json:"balance_minor"`
}

type Trading struct {
	Catalog interface {
		ByISIN(context.Context, string) (Instrument, error)
	}
	Quotes ShareQuotes
	Store  interface {
		Buy(context.Context, string, string, int64, string) (TradeResult, error)
		Sell(context.Context, string, string, int64, string) (TradeResult, error)
	}
}

func (s Trading) Buy(ctx context.Context, student, isin string, quantity int64) (TradeResult, error) {
	price, err := s.tradePrice(ctx, isin, quantity)
	if err != nil {
		return TradeResult{}, err
	}
	return s.Store.Buy(ctx, student, isin, quantity, price)
}

func (s Trading) tradePrice(ctx context.Context, isin string, quantity int64) (string, error) {
	if !isinPattern.MatchString(isin) || quantity <= 0 || quantity > 1_000_000 {
		return "", ErrInvalidTrade
	}
	item, err := s.Catalog.ByISIN(ctx, isin)
	if err != nil {
		return "", err
	}
	ref := ShareMarket()
	ref.Security = item.Ticker
	q, err := s.Quotes.One(ctx, ref)
	if err != nil {
		return "", err
	}
	if !usablePrice(q) {
		return "", ErrPriceUnavailable
	}
	return q.Last.String(), nil
}

func (s Trading) Sell(ctx context.Context, student, isin string, quantity int64) (TradeResult, error) {
	price, err := s.tradePrice(ctx, isin, quantity)
	if err != nil {
		return TradeResult{}, err
	}
	return s.Store.Sell(ctx, student, isin, quantity, price)
}
