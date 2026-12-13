package database

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/repository"
	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5/pgxpool"
)

func tradeFixture(t *testing.T) (context.Context, *pgxpool.Pool, string) {
	t.Helper()
	address := os.Getenv("TEST_DATABASE_URL")
	if address == "" {
		t.Skip("set TEST_DATABASE_URL to run trade tests")
	}
	parsed, err := url.Parse(address)
	if err != nil || !strings.HasSuffix(parsed.Path, "_test") {
		t.Fatal("expected an isolated *_test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(cancel)
	admin, err := pgxpool.New(ctx, address)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	schema := fmt.Sprintf("trade_test_%d", time.Now().UnixNano())
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	cfg, err := pgxpool.ParseConfig(address)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	for _, name := range []string{"000001_init_schema", "000002_school_accounts", "000004_portfolio"} {
		data, err := os.ReadFile("../../migrations/" + name + ".up.sql")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(data)); err != nil {
			t.Fatal(err)
		}
	}
	var id string
	err = pool.QueryRow(ctx, `
 WITH school_row AS (INSERT INTO school(login,email,password_hash) VALUES ('school','school@example.test','hash') RETURNING school_id)
 INSERT INTO student(school_id,login,email,password_hash,expiration_date)
 SELECT school_id,'student','student@example.test','hash',CURRENT_DATE+1 FROM school_row
 RETURNING student_id::text`).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return ctx, pool, id
}

func TestBuyIsAtomic(t *testing.T) {
	ctx, pool, id := tradeFixture(t)
	store := repository.TradeStore{Pool: pool}
	const isin = "RU0009029540"
	for _, price := range []string{"10", "20"} {
		if _, err := store.Buy(ctx, id, isin, 1, price); err != nil {
			t.Fatal(err)
		}
	}
	// Only one of these two purchases can spend 800 of the remaining 970 rubles.
	results := make(chan error, 2)
	for range 2 {
		go func() { _, err := store.Buy(ctx, id, isin, 1, "800"); results <- err }()
	}
	a, b := <-results, <-results
	if !((a == nil && errors.Is(b, service.ErrInsufficientBalance)) || (b == nil && errors.Is(a, service.ErrInsufficientBalance))) {
		t.Fatalf("unexpected results: %v / %v", a, b)
	}
	var balance, quantity, trades int64
	var average string
	err := pool.QueryRow(ctx, `SELECT balance, quantity, average_price::text, (SELECT count(*) FROM trade_operation)
 FROM student_info JOIN portfolio_position USING(student_id) WHERE student_id=$1`, id).Scan(&balance, &quantity, &average, &trades)
	if err != nil || balance != 17000 || quantity != 3 || average != "276.66666667" || trades != 3 {
		t.Fatalf("balance=%d qty=%d avg=%s trades=%d err=%v", balance, quantity, average, trades, err)
	}
}

func TestSellClosesPositionAndRejectsOversell(t *testing.T) {
	ctx, pool, id := tradeFixture(t)
	store := repository.TradeStore{Pool: pool}
	const isin = "RU0009029540"
	if _, err := store.Buy(ctx, id, isin, 2, "10"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Sell(ctx, id, isin, 3, "20"); !errors.Is(err, service.ErrInsufficientQuantity) {
		t.Fatalf("oversell: %v", err)
	}
	for _, want := range []int64{100000, 102000} {
		result, err := store.Sell(ctx, id, isin, 1, "20")
		if err != nil || result.Balance != want {
			t.Fatalf("sale: %+v %v", result, err)
		}
	}
	var positions, trades int
	err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM portfolio_position), (SELECT count(*) FROM trade_operation)`).Scan(&positions, &trades)
	if err != nil || positions != 0 || trades != 3 {
		t.Fatalf("positions=%d trades=%d err=%v", positions, trades, err)
	}
}

func TestTradeSettlementIsIndependentOfSplitting(t *testing.T) {
	ctx, pool, student := tradeFixture(t)
	store := repository.TradeStore{Pool: pool}
	const isin = "RU0009029540"
	for _, tc := range []struct {
		name            string
		price           string
		unitPrice       string
		buy, sell       []int64
		purchaseBalance int64
	}{
		{"split sales", "10.005", "10.01000000", []int64{2}, []int64{1, 1}, 97998},
		{"split sales at a low price", "0.015", "0.02000000", []int64{2}, []int64{1, 1}, 99996},
		{"split purchases", "10.004", "10.00000000", []int64{1, 1, 1}, []int64{3}, 97000},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var result service.TradeResult
			for _, quantity := range tc.buy {
				trade, err := store.Buy(ctx, student, isin, quantity, tc.price)
				if err != nil || trade.Price != tc.unitPrice {
					t.Fatalf("buy: %+v error=%v", trade, err)
				}
				result = trade
			}
			if result.Balance != tc.purchaseBalance {
				t.Fatalf("balance after buying: %d", result.Balance)
			}
			for _, quantity := range tc.sell {
				trade, err := store.Sell(ctx, student, isin, quantity, tc.price)
				if err != nil || trade.Price != tc.unitPrice {
					t.Fatalf("sell: %+v error=%v", trade, err)
				}
				result = trade
			}
			if result.Balance != 100000 {
				t.Fatalf("balance after round trip: %d", result.Balance)
			}
		})
	}
}
