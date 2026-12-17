package main

import (
	"context"

	"errors"
	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/MaksimKorneplod/MyInvestor/internal/config"
	"github.com/MaksimKorneplod/MyInvestor/internal/database"
	"github.com/MaksimKorneplod/MyInvestor/internal/handler"
	"github.com/MaksimKorneplod/MyInvestor/internal/repository"
	"github.com/MaksimKorneplod/MyInvestor/internal/repository/moex"
	"github.com/MaksimKorneplod/MyInvestor/internal/repository/rss"
	"github.com/MaksimKorneplod/MyInvestor/internal/service"
	"github.com/MaksimKorneplod/MyInvestor/internal/service/quotes"
)

const (
	serverWriteTimeout = 15 * time.Second
	// Reserve time to return the result after the trade deadline.
	tradeTimeout = serverWriteTimeout - 5*time.Second
	// Один предел на Listed и все страницы свечей. Он короче WriteTimeout,
	// чтобы сервер успел отдать 503, а не оборвать соединение.
	instrumentHistoryBudget = 10 * time.Second
)

const instrumentCatalogTTL = 30 * time.Minute

func serverStart(server *http.Server) error {
	slog.Info("Starting server", "addr", server.Addr)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func main() {

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		slog.Error("Failed to load configuration", "error", err)
		os.Exit(1)
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: cfg.LogLevel,
	}))
	slog.SetDefault(logger)

	slog.Info("Connecting to the database")
	dbPool, err := database.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		slog.Error("Failed to connect to the database", "error", err)
		os.Exit(1)
	}
	slog.Info("Connected to the database successfully")
	defer dbPool.Close()

	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/v1/health", handler.HealthHandler)
	mux.HandleFunc("POST /api/v1/schools/register", handler.SchoolRegistration(service.Registration{Store: repository.SchoolStore{Pool: dbPool}}))

	moexClient := moex.New("")
	quotesService := quotes.New(moexClient, 3*time.Second)
	quotesHandler := handler.New(quotesService)
	quotesHandler.Register(mux)
	schoolStore := repository.SchoolStore{Pool: dbPool}
	mux.HandleFunc("POST /api/v1/schools/login", handler.SchoolLogin(service.Login{Store: schoolStore}))
	schoolAPI := handler.SchoolAuth(schoolStore, handler.SchoolStudents(service.SchoolStudents{
		Store: repository.SchoolStudentsStore{Pool: dbPool},
	}))
	mux.Handle("/api/v1/schools/", schoolAPI)
	mux.Handle("POST /api/v1/schools/students", handler.SchoolAuth(schoolStore,
		handler.StudentRegistration(service.StudentRegistration{Store: repository.StudentStore{Pool: dbPool}})))
	studentStore := repository.StudentStore{Pool: dbPool}
	courses := handler.Courses{Store: repository.CourseStore{Pool: dbPool}}
	if bucket := os.Getenv("COURSE_S3_BUCKET"); bucket != "" {
		cloud, err := awsconfig.LoadDefaultConfig(ctx)
		if err != nil || cloud.Region == "" {
			slog.Error("Course image storage requires valid AWS configuration and a region")
			os.Exit(1)
		}
		client := s3.NewFromConfig(cloud, func(options *s3.Options) {
			if endpoint := os.Getenv("COURSE_S3_ENDPOINT"); endpoint != "" {
				options.BaseEndpoint = aws.String(endpoint)
				options.UsePathStyle = true
			}
		})
		courses.Images = repository.CourseImages{Client: client, Bucket: bucket}
	}
	courses.Register(mux, func(next http.Handler) http.Handler { return handler.SchoolAuth(schoolStore, next) },
		func(next http.Handler) http.Handler { return handler.StudentAuth(studentStore, next) })

	studentLogin := service.StudentLogin{Store: studentStore}
	mux.Handle("POST /api/v1/student/daily-reward", handler.StudentAuth(studentStore, handler.DailyReward(repository.DailyRewardStore{Pool: dbPool})))
	mux.HandleFunc("POST /api/v1/logout", handler.Logout(studentStore.RevokeSession))
	mux.HandleFunc("POST /api/v1/student/login", handler.StudentLogin(studentLogin))
	feedURL := os.Getenv("RSS_FEED_URL")
	if feedURL == "" {
		feedURL = rss.DefaultFeedURL
	}
	newsClient := rss.NewClient(&http.Client{Timeout: 10 * time.Second}, feedURL)
	mux.HandleFunc("GET /api/v1/news", handler.NewsHandler(newsClient))
	handler.MountInstrumentHistory(mux, service.NewHistory(moexClient), instrumentHistoryBudget)

	stockLister := moex.NewStockLister(moexClient)
	stockSource := service.NewMOEXStockSource(stockLister)
	instrumentCatalog := service.NewCatalog(stockSource, instrumentCatalogTTL)
	favorites := service.Favorites{Store: repository.FavoritesStore{Pool: dbPool}, Catalog: instrumentCatalog}
	handler.MountFavorites(mux, studentStore, favorites)

	home := service.Home{Catalog: instrumentCatalog, Quotes: quotesService, Favorites: favorites}
	mux.HandleFunc("GET /api/v1/home", handler.Home(studentStore, home.Get))
	mux.HandleFunc("GET /api/v1/instruments", handler.InstrumentsHandler(instrumentCatalog))

	tradeStore := repository.TradeStore{Pool: dbPool}
	mux.Handle("GET /api/v1/student/trades", handler.StudentAuth(studentStore, handler.TradeHistory(tradeStore.History)))
	trading := service.Trading{Catalog: instrumentCatalog, Quotes: quotesService, Store: tradeStore}
	mux.Handle("POST /api/v1/student/trades/buy", handler.WithTradeDeadline(tradeTimeout, handler.StudentAuth(studentStore, handler.Trade(trading.Buy))))
	mux.Handle("POST /api/v1/student/trades/sell", handler.WithTradeDeadline(tradeTimeout, handler.StudentAuth(studentStore, handler.Trade(trading.Sell))))

	mux.Handle("GET /api/v1/student/portfolio/history", handler.StudentAuth(studentStore, handler.PortfolioHistory(tradeStore.PortfolioHistory)))
	portfolio := service.Portfolio{Store: tradeStore, Catalog: instrumentCatalog, Quotes: quotesService}
	mux.Handle("GET /api/v1/student/portfolio", handler.StudentAuth(studentStore, handler.Portfolio(func(ctx context.Context, student string) (service.PortfolioView, error) {
		observed := time.Now()
		view, err := portfolio.Get(ctx, student)
		if err == nil && view.TotalValue != nil {
			if saveErr := tradeStore.SaveSnapshot(ctx, student, *view.TotalValue, observed); saveErr != nil {
				slog.Error("failed to save portfolio snapshot", "error", saveErr)
			}
		}
		return view, err
	})))
	rating := service.Rating{Store: studentStore, Catalog: instrumentCatalog, Quotes: quotesService}
	mux.Handle("GET /api/v1/rating", handler.StudentAuth(studentStore, handler.Rating(rating.Page)))

	port := cfg.HTTPAddr
	server := &http.Server{
		Addr:              port,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      serverWriteTimeout,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		errCh <- serverStart(server)
	}()

	select {
	case <-ctx.Done():
		slog.Info("Received shutdown signal")
		slog.Info("Shutting down server...")
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(ctx); err != nil {
			slog.Error("Server shutdown failed", "error", err)
			_ = server.Close()
		}
		if err := <-errCh; err != nil {
			slog.Error("Server stopped with error", "error", err)
		}
		slog.Info("Server shutdown complete")
	case err := <-errCh:
		if err != nil {
			slog.Error("Server failed to start", "error", err)
			os.Exit(1)
		}
	}

}
