package database

import (
	"testing"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/repository"
)

func TestTradeHistoryIsScopedAndOrdered(t *testing.T) {
	ctx, pool, student := tradeFixture(t)
	store := repository.TradeStore{Pool: pool}
	const isin = "RU0009029540"
	var otherStudent string
	if err := pool.QueryRow(ctx, `
		INSERT INTO student (school_id, login, email, password_hash, expiration_date)
		SELECT school_id, 'other', 'other@example.test', 'hash', CURRENT_DATE+1
		FROM student WHERE student_id = $1
		RETURNING student_id::text`, student).Scan(&otherStudent); err != nil {
		t.Fatal(err)
	}

	buy, err := store.Buy(ctx, student, isin, 3, "10.25")
	if err != nil {
		t.Fatal(err)
	}
	sell, err := store.Sell(ctx, student, isin, 1, "20.50")
	if err != nil {
		t.Fatal(err)
	}
	executedAt := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	if _, err := pool.Exec(ctx, `
		UPDATE trade_operation SET executed_at = $1 WHERE student_id = $2`, executedAt, student); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO trade_operation (student_id, instrument_isin, side, quantity, price, executed_at)
		VALUES ($1, $2, 'buy', 1, 1, $3)`, otherStudent, isin, executedAt.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}

	first, err := store.History(ctx, student, 1, 0)
	if err != nil || len(first) != 1 || first[0].TradeID != sell.TradeID ||
		first[0].Side != "sell" || first[0].ISIN != isin || first[0].Quantity != 1 ||
		first[0].Price != "20.50000000" || !first[0].ExecutedAt.Equal(executedAt) {
		t.Fatalf("first page = %+v, err = %v", first, err)
	}
	second, err := store.History(ctx, student, 1, 1)
	if err != nil || len(second) != 1 || second[0].TradeID != buy.TradeID || second[0].Side != "buy" {
		t.Fatalf("second page = %+v, err = %v", second, err)
	}
	end, err := store.History(ctx, student, 1, 2)
	if err != nil || len(end) != 0 {
		t.Fatalf("past the end = %+v, err = %v", end, err)
	}
}
