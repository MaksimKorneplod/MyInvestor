package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

func TestRatingRejectsBadPageQuery(testingT *testing.T) {
	endpoint := Rating(func(context.Context, string, int, int) (service.RatingPage, error) {
		testingT.Fatal("service called")
		return service.RatingPage{}, nil
	})
	for _, rawQuery := range []string{"limit=0", "limit=-1", "limit=abc", "offset=-1", "offset=abc"} {
		request := httptest.NewRequest(http.MethodGet, "/api/v1/rating?"+rawQuery, nil)
		recorder := httptest.NewRecorder()
		endpoint.ServeHTTP(recorder, request)
		if recorder.Code != http.StatusBadRequest || !strings.Contains(recorder.Body.String(), "invalid") {
			testingT.Fatalf("%s: %d %s", rawQuery, recorder.Code, recorder.Body.String())
		}
	}
}

func TestRatingDefaultsPageSize(testingT *testing.T) {
	var seenLimit, seenOffset int
	endpoint := Rating(func(_ context.Context, _ string, limit, offset int) (service.RatingPage, error) {
		seenLimit, seenOffset = limit, offset
		return service.RatingPage{Items: []service.RatingRow{}, Total: 0, Limit: limit, Offset: offset}, nil
	})
	recorder := httptest.NewRecorder()
	endpoint.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/rating", nil))
	if recorder.Code != http.StatusOK || seenLimit != 50 || seenOffset != 0 || !strings.Contains(recorder.Body.String(), `"items":[]`) {
		testingT.Fatalf("limit %d offset %d body %s", seenLimit, seenOffset, recorder.Body.String())
	}
}

func TestRatingWritesPageWithoutPrivateFields(testingT *testing.T) {
	endpoint := Rating(func(_ context.Context, studentID string, limit, offset int) (service.RatingPage, error) {
		if studentID != "student-1" || limit != 100 || offset != 2 {
			testingT.Fatalf("query %s %d %d", studentID, limit, offset)
		}
		return sampleRatingPage(limit, offset), nil
	})
	request := httptest.NewRequest(http.MethodGet, "/api/v1/rating?limit=500&offset=2", nil)
	request = request.WithContext(context.WithValue(request.Context(), studentIdentityKey{}, "student-1"))
	recorder := httptest.NewRecorder()
	endpoint.ServeHTTP(recorder, request)
	assertPublicRatingJSON(testingT, recorder)
}

func TestRatingRequiresStudentBearer(testingT *testing.T) {
	sessions := studentSessionStub(func(context.Context, string) (string, error) {
		return "", service.ErrSessionNotFound
	})
	endpoint := StudentAuth(sessions, Rating(func(context.Context, string, int, int) (service.RatingPage, error) {
		testingT.Fatal("service called")
		return service.RatingPage{}, nil
	}))
	request := httptest.NewRequest(http.MethodGet, "/api/v1/rating", nil)
	recorder := httptest.NewRecorder()
	endpoint.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized || !strings.Contains(recorder.Body.String(), `"error":"unauthorized"`) {
		testingT.Fatalf("status %d body %s", recorder.Code, recorder.Body.String())
	}
}

func TestRatingReportsMarketUnavailable(testingT *testing.T) {
	for _, marketError := range []error{service.ErrPriceUnavailable, service.ErrSourceUnavailable} {
		endpoint := Rating(func(context.Context, string, int, int) (service.RatingPage, error) {
			return service.RatingPage{}, marketError
		})
		recorder := httptest.NewRecorder()
		endpoint.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/rating", nil))
		if recorder.Code != http.StatusServiceUnavailable || !strings.Contains(recorder.Body.String(), `"error":"market_unavailable"`) {
			testingT.Fatalf("%v: %d %s", marketError, recorder.Code, recorder.Body.String())
		}
	}
}

func TestRatingMapsOtherQuoteErrors(testingT *testing.T) {
	endpoint := Rating(func(context.Context, string, int, int) (service.RatingPage, error) {
		return service.RatingPage{}, quotes.ErrTimeout
	})
	recorder := httptest.NewRecorder()
	endpoint.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/rating", nil))
	if recorder.Code != http.StatusGatewayTimeout || !strings.Contains(recorder.Body.String(), `"error":"upstream_timeout"`) {
		testingT.Fatalf("status %d body %s", recorder.Code, recorder.Body.String())
	}
}

func sampleRatingPage(limit, offset int) service.RatingPage {
	return service.RatingPage{
		Items:  []service.RatingRow{{Place: 3, Login: "anna", TotalRubles: "1500.25", Current: true}},
		Total:  12,
		Limit:  limit,
		Offset: offset,
	}
}

func assertPublicRatingJSON(testingT *testing.T, recorder *httptest.ResponseRecorder) {
	testingT.Helper()
	body := recorder.Body.String()
	if recorder.Code != http.StatusOK || strings.Contains(body, "email") || strings.Contains(body, "student_id") || strings.Contains(body, "balance") {
		testingT.Fatalf("status %d body %s", recorder.Code, body)
	}
	for _, fragment := range []string{`"place":3`, `"login":"anna"`, `"totalRubles":"1500.25"`, `"current":true`, `"total":12`, `"limit":100`, `"offset":2`} {
		if !strings.Contains(body, fragment) {
			testingT.Fatalf("missing %s in %s", fragment, body)
		}
	}
}
