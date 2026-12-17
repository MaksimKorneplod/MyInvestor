package repository

import (
	"context"
	"encoding/json"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type CourseStore struct{ Pool *pgxpool.Pool }

const courseColumns = "id::text, title, published, version, content"

func scanCourse(row pgx.Row) (service.Course, error) {
	var c service.Course
	var data []byte
	err := row.Scan(&c.ID, &c.Title, &c.Published, &c.Version, &data)
	if err != nil {
		return c, err
	}
	err = json.Unmarshal(data, &c.CourseContent)
	return c, err
}

const courseScope = `(($2 AND published AND school_id = (SELECT school_id FROM student WHERE student_id = $1)) OR (NOT $2 AND school_id = $1))`

func (s CourseStore) List(ctx context.Context, identity string, student bool, offset int) ([]service.Course, error) {
	rows, err := s.Pool.Query(ctx, "SELECT id::text,title,published,version,jsonb_build_object('description',content->'description','cover',content->'cover','lessons','[]'::jsonb) FROM school_course WHERE "+courseScope+" ORDER BY title,id LIMIT 21 OFFSET $3", identity, student, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (service.Course, error) { return scanCourse(row) })
}

func (s CourseStore) Get(ctx context.Context, identity string, student bool, id string) (service.Course, error) {
	return scanCourse(s.Pool.QueryRow(ctx, "SELECT "+courseColumns+" FROM school_course WHERE "+courseScope+" AND id=$3", identity, student, id))
}

func (s CourseStore) Create(ctx context.Context, school string, c service.Course) (service.Course, error) {
	return scanCourse(s.Pool.QueryRow(ctx, "INSERT INTO school_course(school_id,title,content) VALUES($1,$2,$3) RETURNING "+courseColumns, school, c.Title, c.CourseContent))
}

func (s CourseStore) Update(ctx context.Context, school string, c service.Course) (service.Course, error) {
	return scanCourse(s.Pool.QueryRow(ctx, `UPDATE school_course SET title=$3,published=$4,content=$5,version=version+1
 WHERE school_id=$1 AND id=$2 AND version=$6 AND NOT EXISTS (
   SELECT FROM unnest($7::text[]) AS requested(image_id)
   WHERE NOT EXISTS (SELECT FROM school_course_image WHERE course_id=$2 AND id=requested.image_id::uuid)
 ) RETURNING `+courseColumns, school, c.ID, c.Title, c.Published, c.CourseContent, c.Version, c.ImageIDs()))
}

func (s CourseStore) AddImage(ctx context.Context, school, course, id, mediaType string) error {
	tag, err := s.Pool.Exec(ctx, `INSERT INTO school_course_image(id,course_id,media_type)
 SELECT $3,id,$4 FROM school_course WHERE school_id=$1 AND id=$2`, school, course, id, mediaType)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

func (s CourseStore) ImageType(ctx context.Context, course, id string) (string, error) {
	var mediaType string
	err := s.Pool.QueryRow(ctx, `SELECT media_type FROM school_course_image WHERE course_id=$1 AND id=$2`, course, id).Scan(&mediaType)
	return mediaType, err
}
