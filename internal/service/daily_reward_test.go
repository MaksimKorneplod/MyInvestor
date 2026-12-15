package service

import (
	"testing"
	"time"
)

func TestRewardDecision(t *testing.T) {
	parse := func(s string) time.Time {
		t.Helper()
		v, err := time.Parse(time.RFC3339, s)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	cases := []struct {
		name, now, last string
		streak          int
		awarded         bool
		want            int
	}{
		{"first claim", "2026-01-02T00:00:00+03:00", "", 0, true, 1},
		{"same Moscow day despite UTC boundary", "2026-01-02T00:30:00+03:00", "2026-01-01T22:00:00Z", 4, false, 4},
		{"across Moscow midnight", "2026-01-02T00:00:00+03:00", "2026-01-01T23:59:59+03:00", 4, true, 5},
		{"missed calendar day", "2026-01-03T00:00:00+03:00", "2026-01-01T23:59:59+03:00", 4, true, 1},
		{"future timestamp", "2026-01-02T12:00:00+03:00", "2026-01-03T00:00:00+03:00", 4, false, 4},
		{"year boundary", "2027-01-01T00:00:00+03:00", "2026-12-31T23:59:59+03:00", 1, true, 2},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var last *time.Time
			if c.last != "" {
				v := parse(c.last)
				last = &v
			}
			got, streak := RewardDecision(parse(c.now), last, c.streak)
			if got != c.awarded || streak != c.want {
				t.Fatalf("got %v, %d; want %v, %d", got, streak, c.awarded, c.want)
			}
		})
	}
}
