package service

import (
	"context"
	"time"
	_ "time/tzdata"
)

const DailyRewardAmount int64 = 10000

var rewardLocation = func() *time.Location {
	loc, err := time.LoadLocation("Europe/Moscow")
	if err != nil {
		panic(err)
	}
	return loc
}()

type DailyRewardResult struct {
	Awarded       bool   `json:"awarded"`
	Amount        int64  `json:"amount"`
	Balance       int64  `json:"balance"`
	Streak        int    `json:"streak"`
	LastClaimDate string `json:"last_claim_date"`
}

type DailyRewardStore interface {
	ClaimDailyReward(context.Context, string) (DailyRewardResult, error)
}

func RewardDecision(now time.Time, last *time.Time, streak int) (bool, int) {
	date := func(t time.Time) time.Time {
		y, m, d := t.In(rewardLocation).Date()
		return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
	}
	today := date(now)
	if last == nil {
		return true, 1
	}
	previous := date(*last)
	if !previous.Before(today) {
		return false, streak
	}
	if previous.Equal(today.AddDate(0, 0, -1)) {
		return true, streak + 1
	}
	return true, 1
}

func RewardDate(t time.Time) string { return t.In(rewardLocation).Format("2006-01-02") }
