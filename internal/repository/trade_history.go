package repository

import (
	"context"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
)

func (s TradeStore) History(ctx context.Context, student string, limit, offset int) ([]service.StudentTrade, error) {
	rows, err := s.Pool.Query(ctx, `
		SELECT trade_id, instrument_isin, side, quantity, price::text, executed_at
		FROM trade_operation
		WHERE student_id = $1
		ORDER BY executed_at DESC, trade_id DESC
		LIMIT $2 OFFSET $3`, student, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var items []service.StudentTrade
	for rows.Next() {
		var item service.StudentTrade
		if err := rows.Scan(&item.TradeID, &item.ISIN, &item.Side, &item.Quantity, &item.Price, &item.ExecutedAt); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
