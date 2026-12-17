package repository

import (
	"context"
	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"time"
)

func (s TradeStore) SaveSnapshot(ctx context.Context, student, value string, observed time.Time) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO portfolio_snapshot(student_id, observed_at, total_value) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, student, observed.UTC().Truncate(time.Minute), value)
	return err
}

func (s TradeStore) PortfolioHistory(ctx context.Context, student string, since time.Time) ([]service.PortfolioSnapshot, error) {
	rows, err := s.Pool.Query(ctx, `SELECT DISTINCT ON (bucket) observed_at, total_value::text FROM (SELECT observed_at, total_value, floor(extract(epoch from observed_at) / GREATEST(60, extract(epoch from (now() - $2::timestamptz)) / 700)) AS bucket FROM portfolio_snapshot WHERE student_id=$1 AND observed_at >= $2) samples ORDER BY bucket, observed_at DESC`, student, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]service.PortfolioSnapshot, 0)
	for rows.Next() {
		var item service.PortfolioSnapshot
		if err := rows.Scan(&item.Time, &item.Value); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
