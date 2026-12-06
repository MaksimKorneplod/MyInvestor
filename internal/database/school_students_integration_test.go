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
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSchoolStudentsRepository(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL repository tests")
	}
	parsed, err := url.Parse(databaseURL)
	if err != nil || !strings.HasSuffix(parsed.Path, "_test") {
		t.Fatal("TEST_DATABASE_URL must target an isolated *_test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(context.Background())

	schema := fmt.Sprintf("school_students_test_%d", time.Now().UnixNano())
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE")
	if _, err := conn.Exec(ctx, "SET search_path TO "+schema); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{
		"000001_init_schema.up",
		"000002_school_accounts.up",
		"000003_school_sessions.up",
		"000004_portfolio.up",
		"000005_student_sessions.up",
		"000006_student_access.up",
	} {
		migration, err := os.ReadFile("../../migrations/" + name + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, string(migration)); err != nil {
			t.Fatalf("apply %s: %v", name, err)
		}
	}

	poolConfig, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	poolConfig.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	var schoolID, otherSchoolID, studentID string
	if err := pool.QueryRow(ctx, `INSERT INTO school(login,email,password_hash) VALUES ('school','school@example.test','hash') RETURNING school_id::text`).Scan(&schoolID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO school(login,email,password_hash) VALUES ('other','other@example.test','hash') RETURNING school_id::text`).Scan(&otherSchoolID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO school_sessions(school_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')`, schoolID, strings.Repeat("e", 64)); err != nil {
		t.Fatal(err)
	}
	authenticatedSchool, err := (repository.SchoolStore{Pool: pool}).FindActiveSchoolSession(ctx, strings.Repeat("e", 64))
	if err != nil || authenticatedSchool != schoolID {
		t.Fatalf("active school session lookup = %q, err=%v", authenticatedSchool, err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO school_sessions(school_id,token_hash,expires_at) VALUES ($1,$2,now()-interval '1 minute')`, schoolID, strings.Repeat("f", 64)); err != nil {
		t.Fatal(err)
	}
	if _, err := (repository.SchoolStore{Pool: pool}).FindActiveSchoolSession(ctx, strings.Repeat("f", 64)); !errors.Is(err, service.ErrSessionNotFound) {
		t.Fatalf("expired school session lookup error = %v, want session not found", err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO student(school_id,login,email,password_hash,entry_date,expiration_date)
		VALUES ($1,'learner','learner@example.test','hash',CURRENT_DATE,CURRENT_DATE+30) RETURNING student_id::text`, schoolID).Scan(&studentID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO trading_instrument(isin) VALUES ('RU0009029540')`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO portfolio_position(student_id,instrument_isin,quantity,average_price) VALUES ($1,'RU0009029540',2,'10.12345678')`, studentID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO trade_operation(student_id,instrument_isin,side,quantity,price) VALUES ($1,'RU0009029540','buy',2,'10.12345678')`, studentID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO student_sessions(student_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')`, studentID, strings.Repeat("a", 64)); err != nil {
		t.Fatal(err)
	}

	store := repository.SchoolStudentsStore{Pool: pool}
	page, err := store.ListStudents(ctx, schoolID, "LEARN", 10, 0)
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != 1 || len(page.Items) != 1 || page.Items[0].StudentID != studentID || page.Items[0].BalanceMinor != 100000 || page.Items[0].PositionsCount != 1 || page.Items[0].TradesCount != 1 {
		t.Fatalf("student page = %+v", page)
	}
	detail, err := store.GetStudent(ctx, schoolID, studentID)
	if err != nil {
		t.Fatal(err)
	}
	if len(detail.Positions) != 1 || detail.Positions[0].AveragePrice != "10.12345678" || len(detail.Trades) != 1 || detail.Trades[0].Price != "10.12345678" {
		t.Fatalf("student detail did not preserve portfolio/trade values: %+v", detail)
	}
	if _, err := store.GetStudent(ctx, otherSchoolID, studentID); !errors.Is(err, service.ErrManagedStudentNotFound) {
		t.Fatalf("cross-school student lookup error = %v, want not found", err)
	}

	expirationDate := time.Now().UTC().AddDate(0, 0, 10).Format("2006-01-02")
	updated, err := store.UpdateStudentAccess(ctx, schoolID, studentID, service.StudentAccessUpdate{
		ExpirationDate: &expirationDate,
	})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Suspended || updated.ExpirationDate != expirationDate {
		t.Fatalf("updated student access = suspended %t, expiration %s", updated.Suspended, updated.ExpirationDate)
	}
	var sessionCount int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM student_sessions WHERE student_id=$1`, studentID).Scan(&sessionCount); err != nil {
		t.Fatal(err)
	}
	if sessionCount != 0 {
		t.Fatalf("shortening access left %d active sessions", sessionCount)
	}
	studentStore := repository.StudentStore{Pool: pool}
	if err := studentStore.CreateStudentSession(ctx, studentID, strings.Repeat("c", 64), time.Now().Add(20*24*time.Hour)); !errors.Is(err, service.ErrAccessExpired) {
		t.Fatalf("session creation past shortened access error = %v, want expired access", err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO student_sessions(student_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')`, studentID, strings.Repeat("b", 64)); err != nil {
		t.Fatal(err)
	}
	suspended := true
	updated, err = store.UpdateStudentAccess(ctx, schoolID, studentID, service.StudentAccessUpdate{Suspended: &suspended})
	if err != nil {
		t.Fatal(err)
	}
	if !updated.Suspended || updated.ExpirationDate != expirationDate {
		t.Fatalf("updated student access = suspended %t, expiration %s", updated.Suspended, updated.ExpirationDate)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM student_sessions WHERE student_id=$1`, studentID).Scan(&sessionCount); err != nil {
		t.Fatal(err)
	}
	if sessionCount != 0 {
		t.Fatalf("suspension left %d active sessions", sessionCount)
	}
	if err := studentStore.CreateStudentSession(ctx, studentID, strings.Repeat("d", 64), time.Now().Add(time.Hour)); !errors.Is(err, service.ErrAccessSuspended) {
		t.Fatalf("session creation for suspended student error = %v, want suspended access", err)
	}
	report, total, err := store.ListStudentReport(ctx, schoolID, "", 10, 0)
	if err != nil {
		t.Fatal(err)
	}
	if total != 1 || len(report) != 1 || report[0].BalanceMinor != 100000 {
		t.Fatalf("student report = %+v, total %d", report, total)
	}
}
