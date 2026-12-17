package handler

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/jackc/pgx/v5"
)

type CourseStore interface {
	List(context.Context, string, bool, int) ([]service.Course, error)
	Get(context.Context, string, bool, string) (service.Course, error)
	Create(context.Context, string, service.Course) (service.Course, error)
	Update(context.Context, string, service.Course) (service.Course, error)
	AddImage(context.Context, string, string, string, string) error
	ImageType(context.Context, string, string) (string, error)
}

type CourseImages interface {
	Put(context.Context, string, string, []byte) error
	Open(context.Context, string) (io.ReadCloser, error)
	Delete(context.Context, string) error
}

type Courses struct {
	Store  CourseStore
	Images CourseImages
}

func (h Courses) Register(mux *http.ServeMux, schoolAuth, studentAuth func(http.Handler) http.Handler) {
	school := "/api/v1/schools/courses"
	student := "/api/v1/student/courses"
	mux.Handle("GET "+school, schoolAuth(http.HandlerFunc(h.list)))
	mux.Handle("POST "+school, schoolAuth(http.HandlerFunc(h.save)))
	mux.Handle("GET "+school+"/{course}", schoolAuth(http.HandlerFunc(h.get)))
	mux.Handle("PUT "+school+"/{course}", schoolAuth(http.HandlerFunc(h.save)))
	mux.Handle("POST "+school+"/{course}/images", schoolAuth(http.HandlerFunc(h.upload)))
	mux.Handle("GET "+school+"/{course}/images/{image}", schoolAuth(http.HandlerFunc(h.download)))
	mux.Handle("GET "+student, studentAuth(http.HandlerFunc(h.list)))
	mux.Handle("GET "+student+"/{course}", studentAuth(http.HandlerFunc(h.get)))
	mux.Handle("GET "+student+"/{course}/images/{image}", studentAuth(http.HandlerFunc(h.download)))
}

func courseActor(r *http.Request) (string, bool) {
	if id := studentID(r); id != "" {
		return id, true
	}
	return schoolIDFromRequest(r), false
}

func courseFailure(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 404, "course_not_found", "Курс или фотография не найдены")
		return
	}
	writeMapped(w, err)
}

func (h Courses) list(w http.ResponseWriter, r *http.Request) {
	offset := 0
	if value := r.URL.Query().Get("offset"); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil || parsed < 0 {
			writeError(w, 400, "invalid_offset", "Некорректная страница")
			return
		}
		offset = parsed
	}
	id, student := courseActor(r)
	items, err := h.Store.List(r.Context(), id, student, offset)
	if err != nil {
		courseFailure(w, r, err)
		return
	}
	more := len(items) > 20
	if more {
		items = items[:20]
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, map[string]any{"items": items, "more": more, "imageUploads": !student && h.Images != nil})
}

func (h Courses) load(r *http.Request) (service.Course, error) {
	id := r.PathValue("course")
	if !service.CourseID.MatchString(id) {
		return service.Course{}, pgx.ErrNoRows
	}
	actor, student := courseActor(r)
	return h.Store.Get(r.Context(), actor, student, id)
}

func (h Courses) get(w http.ResponseWriter, r *http.Request) {
	course, err := h.load(r)
	if err != nil {
		courseFailure(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, 200, course)
}

func (h Courses) save(w http.ResponseWriter, r *http.Request) {
	var course service.Course
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&course) != nil || decoder.Decode(new(any)) != io.EOF || !course.Validate() {
		writeError(w, 400, "invalid_course", "Проверьте название, длину текста и содержание уроков")
		return
	}
	school := schoolIDFromRequest(r)
	if r.Method == http.MethodPost {
		if len(course.ImageIDs()) != 0 || course.Published {
			writeError(w, 400, "invalid_course", "Сначала сохраните черновик")
			return
		}
		created, err := h.Store.Create(r.Context(), school, course)
		if err != nil {
			courseFailure(w, r, err)
			return
		}
		writeJSON(w, 201, created)
		return
	}
	stored, err := h.load(r)
	if err != nil {
		courseFailure(w, r, err)
		return
	}
	course.ID = stored.ID
	updated, err := h.Store.Update(r.Context(), school, course)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, 409, "course_conflict", "Курс изменился или фотография недоступна. Откройте курс заново.")
		return
	}
	if err != nil {
		courseFailure(w, r, err)
		return
	}
	writeJSON(w, 200, updated)
}

func imageKey(course, id string) string { return "school-courses/" + course + "/" + id }

func (h Courses) upload(w http.ResponseWriter, r *http.Request) {
	course, err := h.load(r)
	if err != nil {
		courseFailure(w, r, err)
		return
	}
	if h.Images == nil {
		writeError(w, 503, "images_unavailable", "Хранилище фотографий не настроено")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 5<<20))
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeError(w, 413, "image_too_large", "Фото должно весить до 5 МБ")
		return
	}
	if err != nil {
		writeError(w, 400, "invalid_image", "Не удалось прочитать файл")
		return
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "jpeg" && format != "png") || cfg.Width < 1 || cfg.Height < 1 || int64(cfg.Width)*int64(cfg.Height) > 20_000_000 {
		writeError(w, 400, "invalid_image", "Поддерживаются PNG и JPEG до 20 мегапикселей")
		return
	}
	if _, _, err = image.Decode(bytes.NewReader(data)); err != nil {
		writeError(w, 400, "invalid_image", "Файл повреждён")
		return
	}
	random := make([]byte, 16)
	rand.Read(random)
	id := fmt.Sprintf("%x-%x-%x-%x-%x", random[:4], random[4:6], random[6:8], random[8:10], random[10:])
	mediaType := "image/" + format
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	key := imageKey(course.ID, id)
	if err = h.Images.Put(ctx, key, mediaType, data); err != nil {
		writeError(w, 503, "images_unavailable", "Не удалось сохранить фотографию")
		return
	}
	if err = h.Store.AddImage(ctx, schoolIDFromRequest(r), course.ID, id, mediaType); err != nil {
		// Commit status may be unknown after a lost connection. Keep the object if the row exists.
		cleanup, stop := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer stop()
		if _, checkErr := h.Store.ImageType(cleanup, course.ID, id); errors.Is(checkErr, pgx.ErrNoRows) {
			if deleteErr := h.Images.Delete(cleanup, key); deleteErr != nil {
				slog.Warn("course image cleanup failed", "image", id)
			}
		}
		courseFailure(w, r, err)
		return
	}
	writeJSON(w, 201, map[string]string{"id": id})
}

func (h Courses) download(w http.ResponseWriter, r *http.Request) {
	c, err := h.load(r)
	if err != nil {
		courseFailure(w, r, err)
		return
	}
	id := r.PathValue("image")
	_, student := courseActor(r)
	if !service.CourseID.MatchString(id) || (student && !slices.Contains(c.ImageIDs(), id)) {
		courseFailure(w, r, pgx.ErrNoRows)
		return
	}
	mediaType, err := h.Store.ImageType(r.Context(), c.ID, id)
	if err != nil {
		courseFailure(w, r, err)
		return
	}
	if h.Images == nil {
		writeError(w, 503, "images_unavailable", "Хранилище фотографий недоступно")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	body, err := h.Images.Open(ctx, imageKey(c.ID, id))
	if err != nil {
		writeError(w, 503, "images_unavailable", "Не удалось загрузить фотографию")
		return
	}
	defer body.Close()
	w.Header().Set("Content-Type", mediaType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	if _, err = io.Copy(w, body); err != nil {
		slog.Warn("course image stream interrupted", "image", id)
	}
}
