package database

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/handler"
	"github.com/MaksimKorneplod/MyInvestor/internal/repository"
	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func studentRegistrationTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set TEST_DATABASE_URL to run PostgreSQL student creation tests")
	}
	parsed, err := url.Parse(databaseURL)
	if err != nil || !strings.HasSuffix(parsed.Path, "_test") {
		t.Fatal("TEST_DATABASE_URL must target an isolated *_test database")
	}
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(context.Background()) })
	schema := fmt.Sprintf("student_registration_test_%d", time.Now().UnixNano())
	if _, err := conn.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = conn.Exec(context.Background(), "DROP SCHEMA "+schema+" CASCADE") })
	if _, err := conn.Exec(ctx, "SET search_path TO "+schema); err != nil {
		t.Fatal(err)
	}
	migrations, err := filepath.Glob("../../migrations/*.up.sql")
	if err != nil || len(migrations) == 0 {
		t.Fatal("no migrations found", err)
	}
	for _, path := range migrations {
		migration, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, string(migration)); err != nil {
			t.Fatalf("apply %s: %v", path, err)
		}
	}
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestStudentRegistrationAPIWithPostgres(t *testing.T) {
	pool := studentRegistrationTestPool(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	schoolStore := repository.SchoolStore{Pool: pool}
	studentStore := repository.StudentStore{Pool: pool}
	registration := service.Registration{Store: schoolStore}
	school, err := registration.Register(ctx, "school", "school@example.com", "school-password")
	if err != nil {
		t.Fatal(err)
	}
	other, err := registration.Register(ctx, "other", "other@example.com", "other-password")
	if err != nil {
		t.Fatal(err)
	}
	login := service.Login{Store: schoolStore}
	session, err := login.Authenticate(ctx, school.Email, "school-password")
	if err != nil {
		t.Fatal(err)
	}
	otherSession, err := login.Authenticate(ctx, other.Email, "other-password")
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("POST /api/v1/schools/students", handler.SchoolAuth(schoolStore, handler.StudentRegistration(service.StudentRegistration{Store: studentStore})))
	mux.Handle("/api/v1/schools/", handler.SchoolAuth(schoolStore, handler.SchoolStudents(service.SchoolStudents{Store: repository.SchoolStudentsStore{Pool: pool}})))
	mux.HandleFunc("POST /api/v1/student/login", handler.StudentLogin(service.StudentLogin{Store: studentStore}))
	request := func(path, token, body string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body)).WithContext(ctx)
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	const body = `{"login":" Learner ","email":" LEARNER@example.com ","expirationDate":"2099-12-31"}`
	w := request("/api/v1/schools/students?schoolId="+other.ID, session.AccessToken, body)
	if w.Code != 201 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("creation: %d %s", w.Code, w.Body)
	}
	var created service.StudentRegistrationResult
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.StudentID == "" || created.SchoolID != school.ID || created.Login != "Learner" || created.Email != "learner@example.com" || created.BalanceMinor != 100000 || created.InitialPassword == "" {
		t.Fatalf("unexpected created student: %+v", created.CreatedStudent)
	}
	var storedSchool, hash string
	var balance int64
	var streak, favorites, positions, trades int
	var suspended bool
	var lastActive *time.Time
	err = pool.QueryRow(ctx, `SELECT s.school_id::text, s.password_hash, s.is_suspended, i.balance, i.streak_count, i.streak_last_active_date,
		(SELECT count(*) FROM favorite_stocks WHERE student_id=s.student_id),
		(SELECT count(*) FROM portfolio_position WHERE student_id=s.student_id),
		(SELECT count(*) FROM trade_operation WHERE student_id=s.student_id)
		FROM student s JOIN student_info i USING(student_id) WHERE s.student_id=$1`, created.StudentID).
		Scan(&storedSchool, &hash, &suspended, &balance, &streak, &lastActive, &favorites, &positions, &trades)
	if err != nil {
		t.Fatal(err)
	}
	if storedSchool != school.ID || balance != 100000 || streak != 0 || lastActive != nil || favorites != 0 || positions != 0 || trades != 0 || suspended {
		t.Fatal("incorrect initial profile or school binding")
	}
	if hash == created.InitialPassword || service.VerifyPassword(created.InitialPassword, hash) != nil {
		t.Fatal("password was not securely hashed")
	}
	credentials, err := json.Marshal(map[string]string{"email": created.Email, "password": created.InitialPassword})
	if err != nil {
		t.Fatal(err)
	}
	w = request("/api/v1/student/login", "", string(credentials))
	if w.Code != 200 {
		t.Fatalf("issued credentials cannot log in: %d %s", w.Code, w.Body)
	}
	var studentSession service.LoginSession
	if err := json.Unmarshal(w.Body.Bytes(), &studentSession); err != nil {
		t.Fatal(err)
	}

	for _, token := range []string{"", "unknown-token", studentSession.AccessToken} {
		if got := request("/api/v1/schools/students", token, body); got.Code != 401 {
			t.Fatalf("unauthorized status=%d", got.Code)
		}
	}
	for _, token := range []string{session.AccessToken, otherSession.AccessToken} {
		for _, duplicate := range []string{
			`{"login":"another","email":"LEARNER@example.com","expirationDate":"2099-12-31"}`,
			`{"login":"LEARNER","email":"another@example.com","expirationDate":"2099-12-31"}`,
		} {
			if got := request("/api/v1/schools/students", token, duplicate); got.Code != 409 || strings.Contains(got.Body.String(), "initialPassword") {
				t.Fatalf("duplicate: %d %s", got.Code, got.Body)
			}
		}
	}
	for _, field := range []string{"schoolId", "school_id"} {
		spoof := strings.TrimSuffix(body, "}") + fmt.Sprintf(",%q:%q}", field, other.ID)
		if got := request("/api/v1/schools/students", session.AccessToken, spoof); got.Code != 400 {
			t.Fatalf("spoofed school accepted: %d", got.Code)
		}
	}
	if got := request("/api/v1/schools/students", session.AccessToken, `null`); got.Code != 400 {
		t.Fatalf("null body: %d", got.Code)
	}
	if got := request("/api/v1/register", "", body); got.Code != 404 {
		t.Fatalf("self-registration route exists: %d", got.Code)
	}

	otherBody := `{"login":"other-learner","email":"other-learner@example.com","expirationDate":"2099-12-31"}`
	w = request("/api/v1/schools/students", otherSession.AccessToken, otherBody)
	var otherCreated service.StudentRegistrationResult
	if err := json.Unmarshal(w.Body.Bytes(), &otherCreated); err != nil {
		t.Fatal(err)
	}
	if w.Code != 201 || otherCreated.SchoolID != other.ID {
		t.Fatal("second school binding failed")
	}
	managed := repository.SchoolStudentsStore{Pool: pool}
	if _, err := managed.GetStudent(ctx, other.ID, created.StudentID); !errors.Is(err, service.ErrManagedStudentNotFound) {
		t.Fatalf("other school can see student: %v", err)
	}
	for _, id := range []string{school.ID, other.ID} {
		page, err := managed.ListStudents(ctx, id, "", 10, 0)
		if err != nil || page.Total != 1 {
			t.Fatalf("school roster total=%d err=%v", page.Total, err)
		}
	}
	if _, err := pool.Exec(ctx, `UPDATE school_sessions SET expires_at=now()-interval '1 second' WHERE school_id=$1`, school.ID); err != nil {
		t.Fatal(err)
	}
	if got := request("/api/v1/schools/students", session.AccessToken, body); got.Code != 401 {
		t.Fatalf("expired session accepted: %d", got.Code)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM school_sessions WHERE school_id=$1`, other.ID); err != nil {
		t.Fatal(err)
	}
	if got := request("/api/v1/schools/students", otherSession.AccessToken, body); got.Code != 401 {
		t.Fatalf("revoked session accepted: %d", got.Code)
	}
}

func TestStudentRegistrationRollbackAndConcurrentDuplicates(t *testing.T) {
	pool := studentRegistrationTestPool(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	var schoolID string
	if err := pool.QueryRow(ctx, `INSERT INTO school(login,email,password_hash) VALUES ('school','school@example.com','unused') RETURNING school_id::text`).Scan(&schoolID); err != nil {
		t.Fatal(err)
	}
	store := repository.StudentStore{Pool: pool}
	entry := time.Now().UTC()
	expiration := entry.AddDate(1, 0, 0)
	hash, err := service.HashPassword("test-initial-password")
	if err != nil {
		t.Fatal(err)
	}
	assertCounts := func(want int) {
		t.Helper()
		var students, profiles int
		if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM student), (SELECT count(*) FROM student_info)`).Scan(&students, &profiles); err != nil {
			t.Fatal(err)
		}
		if students != want || profiles != want {
			t.Fatalf("partial state: students=%d profiles=%d want=%d", students, profiles, want)
		}
	}
	for _, tc := range []struct{ name, setup, cleanup string }{
		{"profile insert fails", `CREATE FUNCTION reject_profile() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected profile failure'; END; $$;
		CREATE TRIGGER reject_profile AFTER INSERT ON student_info FOR EACH ROW EXECUTE FUNCTION reject_profile()`, `DROP TRIGGER reject_profile ON student_info; DROP FUNCTION reject_profile()`},
		{"profile is missing", `CREATE FUNCTION skip_profile() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END; $$;
		CREATE TRIGGER skip_profile BEFORE INSERT ON student_info FOR EACH ROW EXECUTE FUNCTION skip_profile()`, `DROP TRIGGER skip_profile ON student_info; DROP FUNCTION skip_profile()`},
		{"commit fails", `CREATE FUNCTION reject_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected commit failure'; END; $$;
		CREATE CONSTRAINT TRIGGER reject_commit AFTER INSERT ON student_info DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_commit()`, `DROP TRIGGER reject_commit ON student_info; DROP FUNCTION reject_commit()`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := pool.Exec(ctx, tc.setup); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() {
				if _, err := pool.Exec(ctx, tc.cleanup); err != nil {
					t.Error(err)
				}
			})
			result, err := store.CreateStudent(ctx, schoolID, "failed", "failed@example.com", hash, entry, expiration)
			if err == nil || result != (service.CreatedStudent{}) {
				t.Fatalf("expected empty result and failure, got %+v %v", result, err)
			}
			assertCounts(0)
		})
	}
	if _, err := store.CreateStudent(ctx, "00000000-0000-0000-0000-000000000000", "orphan", "orphan@example.com", hash, entry, expiration); err == nil {
		t.Fatal("unknown school accepted")
	}
	assertCounts(0)
	results := make(chan error, 2)
	for range 2 {
		go func() {
			_, err := store.CreateStudent(ctx, schoolID, "same", "same@example.com", hash, entry, expiration)
			results <- err
		}()
	}
	successes, conflicts := 0, 0
	for range 2 {
		err := <-results
		switch {
		case err == nil:
			successes++
		case errors.Is(err, service.ErrAccountExists):
			conflicts++
		default:
			t.Fatal(err)
		}
	}
	if successes != 1 || conflicts != 1 {
		t.Fatalf("successes=%d conflicts=%d", successes, conflicts)
	}
	assertCounts(1)
}
