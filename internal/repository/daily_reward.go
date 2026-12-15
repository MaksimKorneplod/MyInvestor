package repository

import (
	"context"
	"math"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DailyRewardStore struct{ Pool *pgxpool.Pool }

func (s DailyRewardStore) ClaimDailyReward(ctx context.Context, studentID string) (service.DailyRewardResult, error) {
	var result service.DailyRewardResult
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)
	var last *time.Time
	err = tx.QueryRow(ctx, `SELECT balance, streak_count, streak_last_active_date FROM student_info WHERE student_id=$1 FOR UPDATE`, studentID).Scan(&result.Balance, &result.Streak, &last)
	if err != nil {
		return result, err
	}
	var now time.Time
	if err = tx.QueryRow(ctx, `SELECT clock_timestamp()`).Scan(&now); err != nil {
		return result, err
	}
	result.Awarded, result.Streak = service.RewardDecision(now, last, result.Streak)
	if result.Awarded {
		if result.Balance > math.MaxInt64-service.DailyRewardAmount {
			return result, service.ErrBalanceLimit
		}
		result.Amount = service.DailyRewardAmount
		result.Balance += result.Amount
		result.LastClaimDate = service.RewardDate(now)
		_, err = tx.Exec(ctx, `UPDATE student_info SET balance=$2, streak_count=$3, streak_last_active_date=$4 WHERE student_id=$1`, studentID, result.Balance, result.Streak, now)
		if err != nil {
			return service.DailyRewardResult{}, err
		}
	} else {
		result.LastClaimDate = service.RewardDate(*last)
	}
	if err = tx.Commit(ctx); err != nil {
		return service.DailyRewardResult{}, err
	}
	return result, nil
}
