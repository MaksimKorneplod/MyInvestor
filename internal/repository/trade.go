package repository

import (
	"context"
	"errors"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type TradeStore struct{ Pool *pgxpool.Pool }

func (s TradeStore) Buy(ctx context.Context, student, isin string, quantity int64, price string) (service.TradeResult, error) {
	var result service.TradeResult
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)

	// Updating the balance first serializes trades on the same account.
	err = tx.QueryRow(ctx, `
  UPDATE student_info
  SET balance = (balance - round($2::text::numeric * $3::bigint * 100))::bigint
  WHERE student_id = $1 AND balance >= round($2::text::numeric * $3::bigint * 100)
    AND round($2::text::numeric * $3::bigint * 100) >= 1
  RETURNING balance
 `, student, price, quantity).Scan(&result.Balance)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, service.ErrInsufficientBalance
	}
	if err != nil {
		return result, err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO trading_instrument(isin) VALUES ($1) ON CONFLICT DO NOTHING`, isin); err != nil {
		return result, err
	}
	if _, err = tx.Exec(ctx, `
  INSERT INTO portfolio_position(student_id,instrument_isin,quantity,average_price) VALUES ($1,$2,$3,$4::text::numeric)
  ON CONFLICT (student_id,instrument_isin) DO UPDATE SET
   average_price = (portfolio_position.average_price * portfolio_position.quantity + EXCLUDED.average_price * EXCLUDED.quantity)
      / (portfolio_position.quantity::numeric + EXCLUDED.quantity),
   quantity = portfolio_position.quantity + EXCLUDED.quantity
 `, student, isin, quantity, price); err != nil {
		return result, err
	}
	if err = recordTrade(ctx, tx, &result, student, isin, "buy", quantity, price); err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}

func recordTrade(ctx context.Context, tx pgx.Tx, result *service.TradeResult, student, isin, side string, quantity int64, price string) error {
	return tx.QueryRow(ctx, `
  INSERT INTO trade_operation(student_id,instrument_isin,side,quantity,price) VALUES ($1,$2,$3,$4,$5::text::numeric)
  RETURNING trade_id,instrument_isin,quantity,price::text
 `, student, isin, side, quantity, price).Scan(&result.TradeID, &result.ISIN, &result.Quantity, &result.Price)
}

func (s TradeStore) Sell(ctx context.Context, student, isin string, quantity int64, price string) (service.TradeResult, error) {
	var result service.TradeResult
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)

	// Lock in the same order as Buy. If the position cannot be sold, the credit is rolled back.
	err = tx.QueryRow(ctx, `
  UPDATE student_info
  SET balance = (balance + round($2::text::numeric * $3::bigint * 100))::bigint
  WHERE student_id = $1 AND balance + round($2::text::numeric * $3::bigint * 100) <= 9223372036854775807
  RETURNING balance
 `, student, price, quantity).Scan(&result.Balance)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, service.ErrBalanceLimit
	}
	if err != nil {
		return result, err
	}

	var held int64
	err = tx.QueryRow(ctx, `
  SELECT quantity FROM portfolio_position WHERE student_id=$1 AND instrument_isin=$2 FOR UPDATE
 `, student, isin).Scan(&held)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, service.ErrInsufficientQuantity
	}
	if err != nil {
		return result, err
	}
	if held < quantity {
		return result, service.ErrInsufficientQuantity
	}
	if held == quantity {
		_, err = tx.Exec(ctx, `DELETE FROM portfolio_position WHERE student_id=$1 AND instrument_isin=$2`, student, isin)
	} else {
		_, err = tx.Exec(ctx, `UPDATE portfolio_position SET quantity=quantity-$3 WHERE student_id=$1 AND instrument_isin=$2`, student, isin, quantity)
	}
	if err != nil {
		return result, err
	}
	if err = recordTrade(ctx, tx, &result, student, isin, "sell", quantity, price); err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}

func (s TradeStore) Portfolio(ctx context.Context, student string) (int64, []service.PortfolioPosition, error) {
	rows, err := s.Pool.Query(ctx, `
  SELECT i.balance, p.instrument_isin,p.quantity,p.average_price::text
  FROM student_info i LEFT JOIN portfolio_position p USING(student_id)
  WHERE i.student_id=$1 ORDER BY p.instrument_isin
 `, student)
	if err != nil {
		return 0, nil, err
	}
	defer rows.Close()
	var balance int64
	positions := make([]service.PortfolioPosition, 0)
	found := false
	for rows.Next() {
		found = true
		var isin, price *string
		var quantity *int64
		if err := rows.Scan(&balance, &isin, &quantity, &price); err != nil {
			return 0, nil, err
		}
		if isin != nil {
			positions = append(positions, service.PortfolioPosition{ISIN: *isin, Quantity: *quantity, AveragePrice: *price})
		}
	}
	if err := rows.Err(); err != nil {
		return 0, nil, err
	}
	if !found {
		return 0, nil, pgx.ErrNoRows
	}
	return balance, positions, nil
}
