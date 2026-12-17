package handler

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCourseRoutesRequireRoleSession(t *testing.T) {
	mux := http.NewServeMux()
	mux.Handle("/api/v1/schools/", http.NotFoundHandler())
	Courses{}.Register(mux,
		func(next http.Handler) http.Handler { return SchoolAuth(nil, next) },
		func(next http.Handler) http.Handler { return StudentAuth(nil, next) },
	)
	for _, target := range []struct{ method, path string }{
		{"GET", "/api/v1/schools/courses"},
		{"POST", "/api/v1/schools/courses"},
		{"PUT", "/api/v1/schools/courses/course"},
		{"POST", "/api/v1/schools/courses/course/images"},
		{"GET", "/api/v1/student/courses"},
		{"GET", "/api/v1/student/courses/course/images/image"},
	} {
		recorder := httptest.NewRecorder()
		mux.ServeHTTP(recorder, httptest.NewRequest(target.method, target.path, nil))
		if recorder.Code != http.StatusUnauthorized {
			t.Errorf("%s %s: got %d", target.method, target.path, recorder.Code)
		}
	}
	recorder := httptest.NewRecorder()
	mux.ServeHTTP(recorder, httptest.NewRequest("PUT", "/api/v1/student/courses/course", nil))
	if recorder.Code != http.StatusMethodNotAllowed {
		t.Fatalf("student write route: got %d", recorder.Code)
	}
}
