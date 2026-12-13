package service

import (
	"context"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/repository/moex"
	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

type portfolioFixture struct {
	positions []PortfolioPosition
	hasQuote  bool
}

func (f portfolioFixture) Portfolio(context.Context, string) (int64, []PortfolioPosition, error) {
	return 12345, f.positions, nil
}
func (f portfolioFixture) InstrumentsByISIN(context.Context) (map[string]Instrument, error) {
	return map[string]Instrument{"RU0009029540": {Ticker: "SBER"}}, nil
}
func (f portfolioFixture) Market(context.Context, quotes.Instrument) ([]quotes.Quote, error) {
	if !f.hasQuote {
		return nil, nil
	}
	return []quotes.Quote{{SecID: "SBER", Last: &moex.Decimal{Text: "11.005"}}}, nil
}

func TestPortfolioValuation(t *testing.T) {
	f := portfolioFixture{}
	get := func() PortfolioView {
		t.Helper()
		view, err := (Portfolio{Store: f, Catalog: f, Quotes: f}).Get(context.Background(), "student")
		if err != nil {
			t.Fatal(err)
		}
		return view
	}
	empty := get()
	if empty.Positions == nil || empty.TotalValue == nil || *empty.TotalValue != "123.45" {
		t.Fatalf("empty: %+v", empty)
	}
	f.positions = []PortfolioPosition{{ISIN: "RU0009029540", Quantity: 2, AveragePrice: "12.00000000"}}
	missing := get()
	if missing.TotalValue != nil || missing.Positions[0].CurrentPrice != nil {
		t.Fatalf("missing price: %+v", missing)
	}
	f.hasQuote = true
	valued := get()
	if valued.TotalValue == nil || *valued.TotalValue != "145.46" || *valued.Positions[0].ProfitLoss != "-1.99" {
		t.Fatalf("valued: %+v", valued)
	}
}
