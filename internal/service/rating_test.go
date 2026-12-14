package service

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/repository/moex"
	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

type ratingRoster []RosterStudent

func (roster ratingRoster) SchoolRoster(context.Context, string) ([]RosterStudent, error) {
	return roster, nil
}

type schoolRatingStore struct {
	byStudent map[string][]RosterStudent
}

func (store schoolRatingStore) SchoolRoster(_ context.Context, studentID string) ([]RosterStudent, error) {
	return store.byStudent[studentID], nil
}

type ratingCatalog map[string]Instrument

func (catalog ratingCatalog) InstrumentsByISIN(context.Context) (map[string]Instrument, error) {
	return catalog, nil
}

type ratingMarket struct {
	rows      []quotes.Quote
	failure   error
	calls     int
	requested quotes.Instrument
}

func (market *ratingMarket) Market(_ context.Context, instrument quotes.Instrument) ([]quotes.Quote, error) {
	market.calls++
	market.requested = instrument
	return market.rows, market.failure
}

func TestRatingOrdersByTotalThenLogin(testingT *testing.T) {
	roster := ratingRoster{
		{StudentID: "student-b", Login: "boris", BalanceMinor: 200000},
		{StudentID: "student-a", Login: "anna", BalanceMinor: 100000, Holdings: []RatingHolding{{ISIN: "RU0009029540", Quantity: 10}}},
		{StudentID: "student-c", Login: "mira", BalanceMinor: 50000},
	}
	catalog := ratingCatalog{"RU0009029540": {Ticker: "SBER"}}
	market := &ratingMarket{rows: []quotes.Quote{{SecID: "SBER", Last: decimalQuote("100.00")}}}
	page, priceError := (Rating{Store: roster, Catalog: catalog, Quotes: market}).Page(context.Background(), "student-a", 50, 0)
	if priceError != nil || page.Total != 3 || market.calls != 1 || market.requested != ShareMarket() {
		testingT.Fatalf("page=%+v calls=%d requested=%+v err=%v", page, market.calls, market.requested, priceError)
	}
	requireRatingRow(testingT, page.Items[0], 1, "anna", "2000.00", true)
	requireRatingRow(testingT, page.Items[1], 2, "boris", "2000.00", false)
	requireRatingRow(testingT, page.Items[2], 3, "mira", "500.00", false)
}

func TestRatingBreaksRemainingTiesByStudent(testingT *testing.T) {
	roster := ratingRoster{
		{StudentID: "student-2", Login: "anna", BalanceMinor: 100000},
		{StudentID: "student-1", Login: "anna", BalanceMinor: 100000},
	}
	page, queryError := (Rating{Store: roster}).Page(context.Background(), "student-2", 50, 0)
	if queryError != nil || len(page.Items) != 2 {
		testingT.Fatalf("%+v %v", page, queryError)
	}
	requireRatingRow(testingT, page.Items[0], 1, "anna", "1000.00", false)
	requireRatingRow(testingT, page.Items[1], 2, "anna", "1000.00", true)
}

func TestRatingPlaceFollowsFullList(testingT *testing.T) {
	roster := make(ratingRoster, 51)
	for index := range roster {
		roster[index] = RosterStudent{
			StudentID:    fmt.Sprintf("student-%03d", index),
			Login:        fmt.Sprintf("login-%03d", index),
			BalanceMinor: int64(200000 - index),
		}
	}
	page, queryError := (Rating{Store: roster}).Page(context.Background(), "student-050", 1, 50)
	if queryError != nil || page.Total != 51 || len(page.Items) != 1 {
		testingT.Fatalf("%+v %v", page, queryError)
	}
	requireRatingRow(testingT, page.Items[0], 51, "login-050", "1999.50", true)
}

func TestRatingCashBalanceIsRubles(testingT *testing.T) {
	roster := ratingRoster{{StudentID: "student-1", Login: "anna", BalanceMinor: 100000}}
	page, queryError := (Rating{Store: roster}).Page(context.Background(), "student-1", 50, 0)
	if queryError != nil || page.Total != 1 || len(page.Items) != 1 {
		testingT.Fatalf("%+v %v", page, queryError)
	}
	requireRatingRow(testingT, page.Items[0], 1, "anna", "1000.00", true)
}

func TestRatingUsesOnlySessionSchool(testingT *testing.T) {
	store := schoolRatingStore{byStudent: map[string][]RosterStudent{
		"student-a": {{StudentID: "student-a", Login: "anna", BalanceMinor: 100000}},
		"student-b": {{StudentID: "student-b", Login: "boris", BalanceMinor: 900000}},
	}}
	page, queryError := (Rating{Store: store}).Page(context.Background(), "student-a", 50, 0)
	if queryError != nil || page.Total != 1 || len(page.Items) != 1 {
		testingT.Fatalf("%+v %v", page, queryError)
	}
	requireRatingRow(testingT, page.Items[0], 1, "anna", "1000.00", true)
}

func TestRatingMissingLastIsUnavailable(testingT *testing.T) {
	priceError := ratingPriceError(ratingCatalog{"RU0009029540": {Ticker: "SBER"}}, []quotes.Quote{{SecID: "SBER"}}, "RU0009029540")
	if !errors.Is(priceError, ErrPriceUnavailable) {
		testingT.Fatal(priceError)
	}
}

func TestRatingZeroLastIsUnavailable(testingT *testing.T) {
	rows := []quotes.Quote{{SecID: "SBER", Last: decimalQuote("0.00")}}
	priceError := ratingPriceError(ratingCatalog{"RU0009029540": {Ticker: "SBER"}}, rows, "RU0009029540")
	if !errors.Is(priceError, ErrPriceUnavailable) {
		testingT.Fatal(priceError)
	}
}

func TestRatingUnknownISINIsUnavailable(testingT *testing.T) {
	rows := []quotes.Quote{{SecID: "SBER", Last: decimalQuote("100.00")}}
	priceError := ratingPriceError(ratingCatalog{"RU0009029540": {Ticker: "SBER"}}, rows, "RU000A0JR0K1")
	if !errors.Is(priceError, ErrPriceUnavailable) {
		testingT.Fatal(priceError)
	}
}

func TestRatingReturnsQuoteFailure(testingT *testing.T) {
	market := &ratingMarket{failure: quotes.ErrUnavailable}
	store := ratingRoster{{StudentID: "student-1", Login: "anna", Holdings: []RatingHolding{{ISIN: "RU0009029540", Quantity: 1}}}}
	_, queryError := (Rating{Store: store, Catalog: ratingCatalog{}, Quotes: market}).Page(context.Background(), "student-1", 50, 0)
	if !errors.Is(queryError, quotes.ErrUnavailable) {
		testingT.Fatal(queryError)
	}
}

func ratingPriceError(catalog ratingCatalog, rows []quotes.Quote, isin string) error {
	store := ratingRoster{{StudentID: "student-1", Login: "anna", BalanceMinor: 100000, Holdings: []RatingHolding{{ISIN: isin, Quantity: 1}}}}
	_, priceError := (Rating{Store: store, Catalog: catalog, Quotes: &ratingMarket{rows: rows}}).Page(context.Background(), "student-1", 50, 0)
	return priceError
}

func requireRatingRow(testingT *testing.T, row RatingRow, place int, login, total string, current bool) {
	testingT.Helper()
	if row.Place != place || row.Login != login || row.TotalRubles != total || row.Current != current {
		testingT.Fatalf("row %+v", row)
	}
}

func decimalQuote(text string) *moex.Decimal {
	return &moex.Decimal{Text: text}
}
