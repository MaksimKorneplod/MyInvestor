package database

import (
	"errors"
	"os"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/repository"
	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
)

func TestSchoolCourseIsolation(t *testing.T) {
	ctx, pool, student := tradeFixture(t)
	apply := func(direction string) {
		t.Helper()
		migration, err := os.ReadFile("../../migrations/000007_school_courses." + direction + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = pool.Exec(ctx, string(migration)); err != nil {
			t.Fatal(err)
		}
	}
	apply("up")
	apply("down")
	apply("up")
	var school, otherSchool, otherStudent string
	if err := pool.QueryRow(ctx, `SELECT school_id::text FROM student WHERE student_id=$1`, student).Scan(&school); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `WITH s AS (
  INSERT INTO school(login,email,password_hash) VALUES ('other','other@example.test','hash') RETURNING school_id
 )
 INSERT INTO student(school_id,login,email,password_hash,expiration_date)
 SELECT school_id,'other','other-student@example.test','hash',CURRENT_DATE+1 FROM s
 RETURNING school_id::text,student_id::text`).Scan(&otherSchool, &otherStudent); err != nil {
		t.Fatal(err)
	}

	store := repository.CourseStore{Pool: pool}
	course, err := store.Create(ctx, school, service.Course{Title: "Курс", CourseContent: service.CourseContent{Lessons: []service.CourseLesson{}}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = store.Get(ctx, student, true, course.ID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("draft visible: %v", err)
	}
	if _, err = store.Get(ctx, otherSchool, false, course.ID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("foreign school can read course: %v", err)
	}
	const cover = "d873a169-3a05-4d3a-835a-fa9eb4be2102"
	course.Published = true
	course.Cover = cover
	course.Lessons = []service.CourseLesson{{Title: "Урок", Blocks: []service.CourseBlock{{Text: "Материал"}}}}
	if _, err = store.Update(ctx, school, course); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("missing image accepted: %v", err)
	}
	if err = store.AddImage(ctx, otherSchool, course.ID, cover, "image/png"); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("foreign upload registered: %v", err)
	}
	if err = store.AddImage(ctx, school, course.ID, cover, "image/png"); err != nil {
		t.Fatal(err)
	}
	saved, err := store.Update(ctx, school, course)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = store.Update(ctx, school, course); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("stale update accepted: %v", err)
	}
	if _, err = store.Get(ctx, otherStudent, true, course.ID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("foreign student can read course: %v", err)
	}
	got, err := store.Get(ctx, student, true, course.ID)
	if err != nil || got.Cover != cover || len(got.Lessons) != 1 {
		t.Fatalf("published course: %+v, %v", got, err)
	}
	items, err := store.List(ctx, student, true, 0)
	if err != nil || len(items) != 1 || items[0].ID != course.ID {
		t.Fatalf("published list: %+v, %v", items, err)
	}
	saved.Published = false
	if _, err = store.Update(ctx, school, saved); err != nil {
		t.Fatal(err)
	}
	if _, err = store.Get(ctx, student, true, course.ID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("unpublished course visible: %v", err)
	}
}
