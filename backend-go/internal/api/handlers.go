package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"apotek-lestari/backend-go/internal/auth"
	"apotek-lestari/backend-go/internal/store"
)

const (
	maxRequestBodyBytes = 2 << 20 // 2 MB
	requestTimeout      = 25 * time.Second
)

type RouterConfig struct {
	AllowedOrigins    []string
	Store             store.Store
	Verifier          auth.TokenVerifier
	AuthorityCacheTTL time.Duration
	Logger            *slog.Logger
}

func NewRouter(cfg RouterConfig) http.Handler {
	logger := cfg.Logger
	if logger == nil {
		logger = slog.New(slog.NewJSONHandler(io.Discard, nil))
	}
	authCache := auth.NewAuthorityCache(cfg.AuthorityCacheTTL)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", handleHealth)

	authedMux := http.NewServeMux()
	authedMux.HandleFunc("GET /api/v1/me", handleMe)
	authedMux.HandleFunc("GET /api/v1/sync/meta", handleSyncMeta(cfg.Store))
	authedMux.HandleFunc("GET /api/v1/sync/pull", handleSyncPull(cfg.Store))
	authedMux.HandleFunc("POST /api/v1/sales/checkout", handleCheckout(cfg.Store))
	authedMux.HandleFunc("POST /api/v1/sync/push", handleSyncPush(cfg.Store))
	authedMux.HandleFunc("POST /api/v1/tutup-buku", handleTutupBuku(cfg.Store))
	authedMux.HandleFunc("POST /api/v1/sync/reset", handleResetSharedData(cfg.Store))

	authedMux.HandleFunc("GET /api/v1/authority/config", handleGetAuthorityConfig(cfg.Store))
	authedMux.HandleFunc("PUT /api/v1/authority/config", handleSaveAuthorityConfig(cfg.Store, authCache))
	authedMux.HandleFunc("GET /api/v1/authority/pin/status", handlePinStatus(cfg.Store))
	authedMux.HandleFunc("POST /api/v1/authority/pin/verify", handleVerifyPin(cfg.Store))
	authedMux.HandleFunc("PUT /api/v1/authority/pin", handleSavePin(cfg.Store))

	authedHandler := auth.Middleware(cfg.Verifier, cfg.Store, authCache, authedMux)
	mux.Handle("/api/v1/", authedHandler)

	return withRecoveryAndLogging(logger, withSecurityAndCORS(cfg.AllowedOrigins, mux))
}

func handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"service": "apotek-lestari-backend-go",
		"project": store.FirebaseProject,
	})
}

func handleMe(w http.ResponseWriter, r *http.Request) {
	user, ok := auth.UserFromContext(r.Context())
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized"})
		return
	}
	writeJSON(w, http.StatusOK, user)
}

func handleSyncMeta(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		meta, err := st.GetSyncMeta(r.Context())
		if err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, meta)
	}
}

func handleSyncPull(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var sinceMs int64
		if rawSince := strings.TrimSpace(r.URL.Query().Get("since")); rawSince != "" {
			parsed, err := strconv.ParseInt(rawSince, 10, 64)
			if err != nil || parsed < 0 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Parameter since harus bilangan bulat >= 0"})
				return
			}
			sinceMs = parsed
		}
		res, err := st.PullSync(r.Context(), sinceMs)
		if err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, res)
	}
}

func handleCheckout(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req store.CheckoutRequest
		if err := decodeJSON(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		if req.NowMs <= 0 {
			req.NowMs = time.Now().UnixMilli()
		}
		stocks, err := st.CommitAtomicCheckout(r.Context(), req)
		if err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"stocks": stocks})
	}
}

func handleSyncPush(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := auth.UserFromContext(r.Context())
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Unauthorized"})
			return
		}
		var req store.SyncPushRequest
		if err := decodeJSON(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		if err := st.PushDocs(r.Context(), req.Collection, req.Items, user.Role); err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "count": len(req.Items)})
	}
}

func handleTutupBuku(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := auth.UserFromContext(r.Context())
		if !ok || user.Role != store.RoleOwner {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Owner yang dapat menutup buku."})
			return
		}
		var req store.TutupBukuRequest
		if err := decodeJSON(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		if req.UpdatedAt <= 0 {
			req.UpdatedAt = time.Now().UnixMilli()
		}
		if err := st.PushClosedMonths(r.Context(), req.ClosedMonths, req.UpdatedAt); err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	}
}

func handleResetSharedData(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := auth.UserFromContext(r.Context())
		if !ok || user.Role != store.RoleOwner {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Owner yang dapat mereset data cloud."})
			return
		}
		var req store.ResetRequest
		if r.ContentLength != 0 {
			if err := decodeJSON(w, r, &req); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
				return
			}
		}
		if req.ResetAt <= 0 {
			req.ResetAt = time.Now().UnixMilli()
		}
		if err := st.ResetSharedData(r.Context(), req.ResetAt); err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "resetAt": req.ResetAt})
	}
}

func handleGetAuthorityConfig(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cfg, err := st.GetAuthorityConfig(r.Context())
		if err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, cfg)
	}
}

func handleSaveAuthorityConfig(st store.Store, cache *auth.AuthorityCache) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := auth.UserFromContext(r.Context())
		if !ok || user.Role != store.RoleOwner {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Owner yang dapat mengubah daftar Authority."})
			return
		}
		var req store.AuthorityConfigRequest
		if err := decodeJSON(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		saved, err := st.SaveAuthorityConfig(r.Context(), store.AuthorityConfig(req))
		if err != nil {
			writeStoreError(w, err)
			return
		}
		if cache != nil {
			cache.Invalidate()
		}
		writeJSON(w, http.StatusOK, saved)
	}
}

func handlePinStatus(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := auth.UserFromContext(r.Context())
		if !ok || user.Role != store.RoleOwner {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Owner yang dapat mengakses PIN Authority."})
			return
		}
		status, err := st.GetAuthorityPinStatus(r.Context())
		if err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, status)
	}
}

func handleVerifyPin(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := auth.UserFromContext(r.Context())
		if !ok || user.Role != store.RoleOwner {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Owner yang dapat memverifikasi PIN Authority."})
			return
		}
		var req store.PinVerifyRequest
		if err := decodeJSON(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		res, err := st.VerifyAuthorityPin(r.Context(), user.UID, req.Pin)
		if err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, res)
	}
}

func handleSavePin(st store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, ok := auth.UserFromContext(r.Context())
		if !ok || user.Role != store.RoleOwner {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Hanya Owner yang dapat mengatur PIN Authority."})
			return
		}
		if user.AuthTimeUnix <= 0 || time.Now().Unix()-user.AuthTimeUnix > store.ReauthMaxAgeSeconds {
			writeStoreError(w, store.ErrRecentAuthRequired)
			return
		}
		var req store.PinSaveRequest
		if err := decodeJSON(w, r, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		status, err := st.SaveAuthorityPin(r.Context(), req.Pin)
		if err != nil {
			writeStoreError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, status)
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		return errors.New("JSON body tidak valid atau melebihi batas 2MB")
	}
	var extra any
	if err := dec.Decode(&extra); err != io.EOF {
		return errors.New("JSON body tidak boleh memiliki data tambahan di luar objek utama")
	}
	return nil
}

func writeStoreError(w http.ResponseWriter, err error) {
	var conflict *store.ConflictError
	if errors.As(err, &conflict) {
		writeJSON(w, http.StatusConflict, map[string]any{
			"code":        "stock_conflict",
			"error":       conflict.Message,
			"remoteId":    conflict.RemoteID,
			"serverStock": conflict.ServerStock,
		})
		return
	}
	switch {
	case errors.Is(err, store.ErrTooManyRequests):
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"code": "too_many_requests", "error": err.Error()})
	case errors.Is(err, store.ErrRecentAuthRequired):
		writeJSON(w, http.StatusForbidden, map[string]string{"code": "requires_recent_login", "error": err.Error()})
	case errors.Is(err, store.ErrClosedMonth):
		writeJSON(w, http.StatusForbidden, map[string]string{"code": "closed_month", "error": err.Error()})
	case errors.Is(err, store.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"code": "forbidden", "error": err.Error()})
	case errors.Is(err, store.ErrValidation):
		writeJSON(w, http.StatusBadRequest, map[string]string{"code": "invalid_payload", "error": err.Error()})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Terjadi kesalahan server."})
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (sr *statusRecorder) WriteHeader(code int) {
	sr.status = code
	sr.ResponseWriter.WriteHeader(code)
}

func withRecoveryAndLogging(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), requestTimeout)
		defer cancel()

		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}

		defer func() {
			if recVal := recover(); recVal != nil {
				logger.Error("http handler panic",
					"method", r.Method,
					"path", r.URL.Path,
					"panic", recVal,
				)
				writeJSON(rec, http.StatusInternalServerError, map[string]string{"error": "Terjadi kesalahan internal server."})
			}
		}()

		next.ServeHTTP(rec, r.WithContext(ctx))

		logger.Info("http_request",
			"method", r.Method,
			"path", r.URL.Path,
			"status", rec.status,
			"duration_ms", time.Since(start).Milliseconds(),
		)
	})
}

func withSecurityAndCORS(allowedOrigins []string, next http.Handler) http.Handler {
	allowSet := make(map[string]struct{}, len(allowedOrigins))
	for _, o := range allowedOrigins {
		clean := strings.TrimRight(strings.TrimSpace(o), "/")
		if clean != "" {
			allowSet[clean] = struct{}{}
		}
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")

		origin := strings.TrimRight(r.Header.Get("Origin"), "/")
		if origin != "" {
			if _, ok := allowSet[origin]; ok {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
			}
		}

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
