package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"apotek-lestari/backend-go/internal/store"
)

type ctxKey struct{}

type VerifiedUser struct {
	UID           string `json:"uid"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"emailVerified"`
	Role          string `json:"role"`
	AuthTimeUnix  int64  `json:"-"`
}

type TokenVerifier interface {
	VerifyIDToken(ctx context.Context, idToken string) (uid, email string, verified bool, authTimeUnix int64, err error)
}

func UserFromContext(ctx context.Context) (VerifiedUser, bool) {
	u, ok := ctx.Value(ctxKey{}).(VerifiedUser)
	return u, ok
}

type AuthorityCache struct {
	mu        sync.RWMutex
	ttl       time.Duration
	cfg       store.AuthorityConfig
	expiresAt time.Time
}

func NewAuthorityCache(ttl time.Duration) *AuthorityCache {
	if ttl <= 0 {
		ttl = 30 * time.Second
	}
	return &AuthorityCache{ttl: ttl}
}

func (c *AuthorityCache) Get(ctx context.Context, loader func(context.Context) (store.AuthorityConfig, error)) (store.AuthorityConfig, error) {
	now := time.Now()
	c.mu.RLock()
	if !c.expiresAt.IsZero() && now.Before(c.expiresAt) {
		cfg := c.cfg
		c.mu.RUnlock()
		return cfg, nil
	}
	c.mu.RUnlock()

	cfg, err := loader(ctx)
	if err != nil {
		return store.AuthorityConfig{}, err
	}
	c.mu.Lock()
	c.cfg = cfg
	c.expiresAt = time.Now().Add(c.ttl)
	c.mu.Unlock()
	return cfg, nil
}

func (c *AuthorityCache) Invalidate() {
	c.mu.Lock()
	c.expiresAt = time.Time{}
	c.mu.Unlock()
}

func Middleware(verifier TokenVerifier, dataStore store.Store, cache *AuthorityCache, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rawHeader := strings.TrimSpace(r.Header.Get("Authorization"))
		if !strings.HasPrefix(strings.ToLower(rawHeader), "bearer ") {
			writeJSONError(w, http.StatusUnauthorized, "Token autentikasi tidak ditemukan.")
			return
		}
		token := strings.TrimSpace(rawHeader[7:])
		if token == "" {
			writeJSONError(w, http.StatusUnauthorized, "Token Bearer kosong.")
			return
		}

		uid, email, verified, authTimeUnix, err := verifier.VerifyIDToken(r.Context(), token)
		if err != nil {
			writeJSONError(w, http.StatusUnauthorized, "Sesi login tidak valid atau kedaluwarsa.")
			return
		}
		if !verified {
			writeJSONError(w, http.StatusForbidden, "Email Google harus terverifikasi.")
			return
		}

		var cfg store.AuthorityConfig
		if cache != nil {
			cfg, err = cache.Get(r.Context(), dataStore.GetAuthorityConfig)
		} else {
			cfg, err = dataStore.GetAuthorityConfig(r.Context())
		}
		if err != nil {
			writeJSONError(w, http.StatusServiceUnavailable, "Gagal membaca otoritas akun.")
			return
		}
		role, ok := store.ResolveRole(email, cfg)
		if !ok {
			writeJSONError(w, http.StatusForbidden, "Akun belum terdaftar di Authority Apotek Lestari.")
			return
		}

		user := VerifiedUser{
			UID:           uid,
			Email:         store.NormalizeEmail(email),
			EmailVerified: true,
			Role:          role,
			AuthTimeUnix:  authTimeUnix,
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, user)))
	})
}

func writeJSONError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}
