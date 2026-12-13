package service

import (
	"context"
	"math/big"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

type PortfolioPosition struct {
	ISIN         string `json:"isin"`
	Quantity     int64  `json:"quantity"`
	AveragePrice string `json:"average_price"`
}

type ValuedPosition struct {
	PortfolioPosition
	Ticker       *string `json:"ticker"`
	CurrentPrice *string `json:"current_price"`
	Value        *string `json:"value"`
	ProfitLoss   *string `json:"profit_loss"`
}

type PortfolioView struct {
	Balance    int64            `json:"balance_minor"`
	Positions  []ValuedPosition `json:"positions"`
	TotalValue *string          `json:"total_value"`
}

type ShareMarketQuotes interface {
	Market(context.Context, quotes.Instrument) ([]quotes.Quote, error)
}

type Portfolio struct {
	Store interface {
		Portfolio(context.Context, string) (int64, []PortfolioPosition, error)
	}
	Catalog interface {
		InstrumentsByISIN(context.Context) (map[string]Instrument, error)
	}
	Quotes ShareMarketQuotes
}

func (s Portfolio) Get(ctx context.Context, student string) (PortfolioView, error) {
	balance, positions, err := s.Store.Portfolio(ctx, student)
	if err != nil {
		return PortfolioView{}, err
	}
	view := PortfolioView{Balance: balance, Positions: make([]ValuedPosition, 0, len(positions))}
	total := new(big.Rat).SetFrac64(balance, 100)
	complete := true
	market := make(map[string]quotes.Quote)
	var catalog map[string]Instrument
	if len(positions) > 0 {
		marketCtx, cancel := context.WithTimeout(ctx, 6*time.Second)
		defer cancel()
		catalog, _ = s.Catalog.InstrumentsByISIN(marketCtx)
		rows, err := s.Quotes.Market(marketCtx, ShareMarket())
		if ctx.Err() != nil {
			return PortfolioView{}, ctx.Err()
		}
		if err == nil {
			for _, row := range rows {
				market[row.SecID] = row
			}
		}
	}
	for _, position := range positions {
		valued := ValuedPosition{PortfolioPosition: position}
		if item, ok := catalog[position.ISIN]; ok {
			valued.Ticker = &item.Ticker
			quote := market[item.Ticker]
			if usablePrice(&quote) {
				total.Add(total, valuePosition(&valued, quote.Last.String()))
			}
		}
		complete = complete && valued.Value != nil
		view.Positions = append(view.Positions, valued)
	}
	if complete {
		value := total.FloatString(2)
		view.TotalValue = &value
	}
	return view, nil
}

func valuePosition(position *ValuedPosition, price string) *big.Rat {
	current, _ := new(big.Rat).SetString(price)
	average, _ := new(big.Rat).SetString(position.AveragePrice)
	units := new(big.Rat).SetInt64(position.Quantity)
	value := new(big.Rat).Mul(current, units)
	profitLoss := new(big.Rat).Mul(new(big.Rat).Sub(current, average), units)
	valueText, profitText := value.FloatString(2), profitLoss.FloatString(2)
	position.CurrentPrice, position.Value, position.ProfitLoss = &price, &valueText, &profitText
	return value
}
