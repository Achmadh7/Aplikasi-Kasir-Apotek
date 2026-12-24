package main

import (
	"context"
	"flag"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"apotek-lestari/backend-go/internal/api"
	"apotek-lestari/backend-go/internal/store"
	firebase "firebase.google.com/go/v4"
	"google.golang.org/api/option"
)

func firebaseClientOptions(rawJSON string) ([]option.ClientOption, error) {
	trimmed := strings.TrimSpace(rawJSON)
	if trimmed == "" {
		return nil, nil
	}
	if !strings.HasPrefix(trimmed, "{") {
		return nil, flag.ErrHelp
	}
	return []option.ClientOption{option.WithCredentialsJSON([]byte(trimmed))}, nil
}

func runHealthcheck(port string) int {
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://127.0.0.1:" + port + "/health")
	if err != nil {
		return 1
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}

func main() {
	healthFlag := flag.Bool("healthcheck", false, "jalankan pengecekan kesiapan endpoint /health")
	flag.Parse()

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}

	if *healthFlag {
		os.Exit(runHealthcheck(port))
	}

	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	ctx := context.Background()
	projectID := strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID"))
	if projectID == "" {
		projectID = store.FirebaseProject
	}

	fbOpts, err := firebaseClientOptions(os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON"))
	if err != nil {
		logger.Error("FIREBASE_SERVICE_ACCOUNT_JSON bukan JSON service account yang valid")
		os.Exit(1)
	}

	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, fbOpts...)
	if err != nil {
		logger.Error("gagal inisialisasi Firebase App", "error", err)
		os.Exit(1)
	}
	authClient, err := app.Auth(ctx)
	if err != nil {
		logger.Error("gagal inisialisasi Firebase Auth", "error", err)
		os.Exit(1)
	}
	fsClient, err := app.Firestore(ctx)
	if err != nil {
		logger.Error("gagal inisialisasi Firestore", "error", err)
		os.Exit(1)
	}
	defer func() {
		_ = fsClient.Close()
	}()

	allowedOriginsEnv := strings.TrimSpace(os.Getenv("ALLOWED_ORIGINS"))
	if allowedOriginsEnv == "" {
		allowedOriginsEnv = "https://apoteklestari.web.id,https://apotek-bdf28.web.app,http://localhost:5173"
	}
	origins := strings.Split(allowedOriginsEnv, ",")

	router := api.NewRouter(api.RouterConfig{
		AllowedOrigins:    origins,
		Store:             store.NewFirestoreStore(fsClient),
		Verifier:          &store.FirebaseTokenVerifier{Client: authClient},
		AuthorityCacheTTL: 30 * time.Second,
		Logger:            logger,
	})

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("Apotek Lestari Go API siap melayani", "port", port, "project", projectID)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("server berhenti dengan error", "error", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
