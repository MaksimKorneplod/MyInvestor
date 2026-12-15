package repository

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestDailyRewardPostgres(t *testing.T) {
	dbURL := os.Getenv("TEST_DATABASE_URL")
	if dbURL == "" {
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL integration tests")
	}
	u, err := url.Parse(dbURL)
	if err != nil || !strings.HasSuffix(u.Path, "_test") {
		t.Fatal("TEST_DATABASE_URL must target an isolated *_test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	admin, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := fmt.Sprintf("daily_reward_test_%d", time.Now().UnixNano())
	if _, err = admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer admin.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	config, err := pgxpool.ParseConfig(dbURL)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	for _, name := range []string{"000001_init_schema.up.sql", "000002_school_accounts.up.sql"} {
		data, e := os.ReadFile("../../migrations/" + name)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = pool.Exec(ctx, string(data)); e != nil {
			t.Fatal(e)
		}
	}
	if _, err = pool.Exec(ctx, `INSERT INTO school(login,email,password_hash) VALUES ('school','s@example.org','hash')`); err != nil {
		t.Fatal(err)
	}
	var id string
	err = pool.QueryRow(ctx, `INSERT INTO student(school_id,login,email,password_hash,expiration_date) SELECT school_id,'student','u@example.org','hash',CURRENT_DATE+30 FROM school RETURNING student_id::text`).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	store := DailyRewardStore{Pool: pool}
	const n = 12
	results := make(chan service.DailyRewardResult, n)
	errs := make(chan error, n)
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); result, e := store.ClaimDailyReward(ctx, id); results <- result; errs <- e }()
	}
	wg.Wait()
	close(results)
	close(errs)
	for e := range errs {
		if e != nil {
			t.Fatal(e)
		}
	}
	awarded := 0
	for result := range results {
		if result.Awarded {
			awarded++
		}
		if result.Balance != 110000 || result.Streak != 1 {
			t.Fatalf("unexpected result: %+v", result)
		}
	}
	if awarded != 1 {
		t.Fatalf("awarded %d times", awarded)
	}
	for _, tc := range []struct{ days, prior, want int }{{1, 4, 5}, {2, 5, 1}} {
		_, err = pool.Exec(ctx, `UPDATE student_info SET streak_count=$2, streak_last_active_date=clock_timestamp()-make_interval(days => $3) WHERE student_id=$1`, id, tc.prior, tc.days)
		if err != nil {
			t.Fatal(err)
		}
		result, e := store.ClaimDailyReward(ctx, id)
		if e != nil || !result.Awarded || result.Streak != tc.want {
			t.Fatalf("days=%d: %+v %v", tc.days, result, e)
		}
	}
	_, err = pool.Exec(ctx, `UPDATE student_info SET balance=9223372036854775807, streak_last_active_date=clock_timestamp()-interval '2 days' WHERE student_id=$1`, id)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = store.ClaimDailyReward(ctx, id); err != service.ErrBalanceLimit {
		t.Fatalf("expected balance limit, got %v", err)
	}
	var streak int
	if err = pool.QueryRow(ctx, `SELECT streak_count FROM student_info WHERE student_id=$1`, id).Scan(&streak); err != nil || streak != 1 {
		t.Fatalf("failed claim changed streak: %d %v", streak, err)
	}
}
