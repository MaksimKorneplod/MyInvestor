package service

import "time"

type PortfolioSnapshot struct {
	Time  time.Time `json:"time"`
	Value string    `json:"value"`
}
