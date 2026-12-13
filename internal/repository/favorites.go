package repository

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type FavoritesStore struct{ Pool *pgxpool.Pool }

func (s FavoritesStore) List(ctx context.Context, student string) ([]string, error) {
	rows, err := s.Pool.Query(ctx, `SELECT stock_symbol FROM favorite_stocks WHERE student_id=$1 ORDER BY stock_symbol`, student)
	if err != nil {
		return nil, err
	}
	tickers, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if tickers == nil && err == nil {
		tickers = []string{}
	}
	return tickers, err
}

func (s FavoritesStore) Add(ctx context.Context, student, ticker string) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO favorite_stocks(student_id,stock_symbol) VALUES ($1,$2) ON CONFLICT DO NOTHING`, student, ticker)
	return err
}

func (s FavoritesStore) Remove(ctx context.Context, student, ticker string) (bool, error) {
	tag, err := s.Pool.Exec(ctx, `DELETE FROM favorite_stocks WHERE student_id=$1 AND stock_symbol=$2`, student, ticker)
	return tag.RowsAffected() != 0, err
}
