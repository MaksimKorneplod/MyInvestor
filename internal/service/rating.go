package service

import (
	"context"
	"math/big"
	"sort"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

type RatingHolding struct {
	ISIN     string
	Quantity int64
}

type RosterStudent struct {
	StudentID    string
	Login        string
	BalanceMinor int64
	Holdings     []RatingHolding
}

type RatingRow struct {
	Place       int    `json:"place"`
	Login       string `json:"login"`
	TotalRubles string `json:"totalRubles"`
	Current     bool   `json:"current"`
}

type RatingPage struct {
	Items  []RatingRow `json:"items"`
	Total  int         `json:"total"`
	Limit  int         `json:"limit"`
	Offset int         `json:"offset"`
}

type scoredStudent struct {
	student RosterStudent
	total   *big.Rat
}

type Rating struct {
	Store interface {
		SchoolRoster(context.Context, string) ([]RosterStudent, error)
	}
	Catalog interface {
		InstrumentsByISIN(context.Context) (map[string]Instrument, error)
	}
	Quotes ShareMarketQuotes
}

func (rating Rating) Page(requestContext context.Context, studentID string, limit, offset int) (RatingPage, error) {
	roster, queryError := rating.Store.SchoolRoster(requestContext, studentID)
	if queryError != nil {
		return RatingPage{}, queryError
	}
	scored, priceError := rating.scoreRoster(requestContext, roster)
	if priceError != nil {
		return RatingPage{}, priceError
	}
	sortScored(scored)
	return pageScored(scored, studentID, limit, offset), nil
}

func (rating Rating) scoreRoster(requestContext context.Context, roster []RosterStudent) ([]scoredStudent, error) {
	prices, priceError := rating.pricesByISIN(requestContext, roster)
	if priceError != nil {
		return nil, priceError
	}
	scored := make([]scoredStudent, 0, len(roster))
	for _, student := range roster {
		total, priceError := studentTotal(student, prices)
		if priceError != nil {
			return nil, priceError
		}
		scored = append(scored, scoredStudent{student: student, total: total})
	}
	return scored, nil
}

func (rating Rating) pricesByISIN(requestContext context.Context, roster []RosterStudent) (map[string]*big.Rat, error) {
	if !rosterHasHoldings(roster) {
		return map[string]*big.Rat{}, nil
	}
	marketContext, cancel := context.WithTimeout(requestContext, 6*time.Second)
	defer cancel()
	catalog, catalogError := rating.Catalog.InstrumentsByISIN(marketContext)
	if catalogError != nil {
		return nil, catalogError
	}
	return rating.quotePrices(marketContext, requestContext, catalog)
}

func (rating Rating) quotePrices(marketContext, requestContext context.Context, catalog map[string]Instrument) (map[string]*big.Rat, error) {
	rows, quoteError := rating.Quotes.Market(marketContext, ShareMarket())
	if requestContext.Err() != nil {
		return nil, requestContext.Err()
	}
	if quoteError != nil {
		return nil, quoteError
	}
	return pricesFromCatalog(catalog, quotesByTicker(rows)), nil
}

func rosterHasHoldings(roster []RosterStudent) bool {
	for _, student := range roster {
		if len(student.Holdings) > 0 {
			return true
		}
	}
	return false
}

func quotesByTicker(rows []quotes.Quote) map[string]quotes.Quote {
	byTicker := make(map[string]quotes.Quote, len(rows))
	for _, quote := range rows {
		byTicker[quote.SecID] = quote
	}
	return byTicker
}

func pricesFromCatalog(catalog map[string]Instrument, byTicker map[string]quotes.Quote) map[string]*big.Rat {
	prices := make(map[string]*big.Rat)
	for isin, instrument := range catalog {
		quote := byTicker[instrument.Ticker]
		if price, parsed := parsedPrice(&quote); parsed {
			prices[isin] = price
		}
	}
	return prices
}

func parsedPrice(quote *quotes.Quote) (*big.Rat, bool) {
	if !usablePrice(quote) {
		return nil, false
	}
	price, parsed := new(big.Rat).SetString(quote.Last.String())
	if !parsed {
		return nil, false
	}
	return price, true
}

func studentTotal(student RosterStudent, prices map[string]*big.Rat) (*big.Rat, error) {
	total := new(big.Rat).SetFrac64(student.BalanceMinor, 100)
	for _, holding := range student.Holdings {
		price, found := prices[holding.ISIN]
		if !found {
			return nil, ErrPriceUnavailable
		}
		units := new(big.Rat).SetInt64(holding.Quantity)
		total.Add(total, new(big.Rat).Mul(price, units))
	}
	return total, nil
}

func sortScored(scored []scoredStudent) {
	sort.SliceStable(scored, func(left, right int) bool {
		return scoredLess(scored[left], scored[right])
	})
}

func scoredLess(left, right scoredStudent) bool {
	order := left.total.Cmp(right.total)
	if order != 0 {
		return order > 0
	}
	if left.student.Login != right.student.Login {
		return left.student.Login < right.student.Login
	}
	return left.student.StudentID < right.student.StudentID
}

func pageScored(scored []scoredStudent, studentID string, limit, offset int) RatingPage {
	page := RatingPage{Items: []RatingRow{}, Total: len(scored), Limit: limit, Offset: offset}
	if offset < 0 || offset >= len(scored) {
		return page
	}
	pageEnd := offset + limit
	if pageEnd > len(scored) {
		pageEnd = len(scored)
	}
	page.Items = rowsForPage(scored[offset:pageEnd], studentID, offset)
	return page
}

func rowsForPage(scored []scoredStudent, studentID string, offset int) []RatingRow {
	rows := make([]RatingRow, 0, len(scored))
	for index, entry := range scored {
		rows = append(rows, RatingRow{
			Place:       offset + index + 1,
			Login:       entry.student.Login,
			TotalRubles: entry.total.FloatString(2),
			Current:     entry.student.StudentID == studentID,
		})
	}
	return rows
}
