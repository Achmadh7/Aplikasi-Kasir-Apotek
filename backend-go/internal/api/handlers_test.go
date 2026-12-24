package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"apotek-lestari/backend-go/internal/store"
)

type fakeVerifier struct {
	uid          string
	email        string
	verified     bool
	authTimeUnix int64
	err          error
}

func (f fakeVerifier) VerifyIDToken(ctx context.Context, idToken string) (string, string, bool, int64, error) {
	if f.err != nil {
		return "", "", false, 0, f.err
	}
	at := f.authTimeUnix
	if at == 0 {
		at = time.Now().Unix()
	}
	return f.uid, f.email, f.verified, at, nil
}

type fakeStore struct {
	cfg           store.AuthorityConfig
	cfgCalls      atomic.Int32
	lastPushRole  string
	closedMonths  []string
	checkoutErr   error
	checkoutCalls atomic.Int32
	stockResponse map[string]store.StockUpdateResult
	pinSalt       string
	pinHash       string
	pinLength     int
	pinTracker    *store.PinLockTracker
	resetAt       int64
	forcePanic    bool
}

func (f *fakeStore) GetAuthorityConfig(ctx context.Context) (store.AuthorityConfig, error) {
	f.cfgCalls.Add(1)
	if f.forcePanic {
		panic("unexpected failure")
	}
	return f.cfg, nil
}

func (f *fakeStore) SaveAuthorityConfig(ctx context.Context, cfg store.AuthorityConfig) (store.AuthorityConfig, error) {
	owners := store.NormalizeEmailList(cfg.OwnerEmails)
	if len(owners) == 0 {
		return store.AuthorityConfig{}, store.ErrValidation
	}
	emails := store.NormalizeEmailList(append(cfg.Emails, owners...))
	f.cfg = store.AuthorityConfig{Emails: emails, OwnerEmails: owners}
	return f.cfg, nil
}

func (f *fakeStore) GetAuthorityPinStatus(ctx context.Context) (store.PinStatus, error) {
	return store.PinStatus{Exists: f.pinHash != "", PinLength: f.pinLength}, nil
}

func (f *fakeStore) VerifyAuthorityPin(ctx context.Context, uid, pin string) (store.PinVerifyResult, error) {
	if f.pinTracker == nil {
		f.pinTracker = store.NewPinLockTracker()
	}
	now := time.Now()
	if f.pinTracker.IsLocked(uid, now) {
		return store.PinVerifyResult{}, store.ErrTooManyRequests
	}
	ok := store.VerifyPinHash(pin, "pbkdf2-sha256-100k", f.pinSalt, f.pinHash)
	if f.pinTracker.RecordResult(uid, ok, now) {
		return store.PinVerifyResult{Valid: false, PinLength: f.pinLength}, store.ErrTooManyRequests
	}
	return store.PinVerifyResult{Valid: ok, PinLength: f.pinLength}, nil
}

func (f *fakeStore) SaveAuthorityPin(ctx context.Context, pin string) (store.PinStatus, error) {
	if !store.IsValidPinDigits(pin) {
		return store.PinStatus{}, store.ErrValidation
	}
	f.pinSalt = "fixedtestsalt001122334455667788"
	f.pinHash = store.HashPinPBKDF2Hex(pin, f.pinSalt)
	f.pinLength = len(pin)
	return store.PinStatus{Exists: true, PinLength: f.pinLength}, nil
}

func (f *fakeStore) PullSync(ctx context.Context, sinceMs int64) (store.SyncPullResponse, error) {
	if f.forcePanic {
		panic("unexpected failure")
	}
	return store.SyncPullResponse{
		Meta:        store.SyncMeta{ClosedMonths: f.closedMonths},
		Collections: map[string][]store.DocSnapshot{"obat": {}},
	}, nil
}

func (f *fakeStore) GetSyncMeta(ctx context.Context) (store.SyncMeta, error) {
	return store.SyncMeta{ClosedMonths: f.closedMonths}, nil
}

func (f *fakeStore) CommitAtomicCheckout(ctx context.Context, req store.CheckoutRequest) (map[string]store.StockUpdateResult, error) {
	if err := store.ValidateCheckoutConsistency(req); err != nil {
		return nil, err
	}
	f.checkoutCalls.Add(1)
	if f.checkoutErr != nil {
		return nil, f.checkoutErr
	}
	return f.stockResponse, nil
}

func (f *fakeStore) PushDocs(ctx context.Context, colName string, items []store.PushItem, role string) error {
	f.lastPushRole = role
	return nil
}

func (f *fakeStore) PushClosedMonths(ctx context.Context, months []string, updatedAt int64) error {
	f.closedMonths = months
	return nil
}

func (f *fakeStore) ResetSharedData(ctx context.Context, resetAt int64) error {
	f.resetAt = resetAt
	return nil
}

func TestHealthEndpoint(t *testing.T) {
	h := NewRouter(RouterConfig{
		AllowedOrigins: []string{"https://apoteklestari.web.id"},
		Store:          &fakeStore{},
		Verifier:       fakeVerifier{},
	})

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
}

func TestAuthMiddlewareRejectsMissingUnauthorizedAndCachesConfig(t *testing.T) {
	st := &fakeStore{
		cfg: store.AuthorityConfig{
			OwnerEmails: []string{"owner@apotek.id"},
			Emails:      []string{"kasir@apotek.id"},
		},
	}

	h := NewRouter(RouterConfig{
		Store:             st,
		Verifier:          fakeVerifier{uid: "u1", email: "owner@apotek.id", verified: true},
		AuthorityCacheTTL: 30 * time.Second,
	})

	req1 := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	rec1 := httptest.NewRecorder()
	h.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing header, got %d", rec1.Code)
	}

	// Two authenticated calls hit GetAuthorityConfig only once because of TTL cache.
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
		req.Header.Set("Authorization", "Bearer valid-token")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
	}
	if calls := st.cfgCalls.Load(); calls != 1 {
		t.Fatalf("expected AuthorityConfig cache hit (1 firestore call), got %d", calls)
	}

	// Saving Authority config invalidates cache cleanly.
	putReq := httptest.NewRequest(http.MethodPut, "/api/v1/authority/config", bytes.NewBufferString(`{"ownerEmails":["owner@apotek.id"],"emails":["kasir2@apotek.id"]}`))
	putReq.Header.Set("Authorization", "Bearer valid-token")
	putRec := httptest.NewRecorder()
	h.ServeHTTP(putRec, putReq)
	if putRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on PUT authority/config, got %d", putRec.Code)
	}

	reqAfter := httptest.NewRequest(http.MethodGet, "/api/v1/me", nil)
	reqAfter.Header.Set("Authorization", "Bearer valid-token")
	recAfter := httptest.NewRecorder()
	h.ServeHTTP(recAfter, reqAfter)
	if calls := st.cfgCalls.Load(); calls != 2 {
		t.Fatalf("expected cache invalidation to re-fetch config (2 calls), got %d", calls)
	}
}

func TestCheckoutMathValidationAndConflict409(t *testing.T) {
	st := &fakeStore{
		cfg: store.AuthorityConfig{OwnerEmails: []string{"owner@apotek.id"}},
		checkoutErr: &store.ConflictError{
			Message:     "Stok Paracetamol di server tidak cukup (sisa 2)",
			RemoteID:    "obt_1",
			ServerStock: 2,
		},
	}

	h := NewRouter(RouterConfig{
		Store:    st,
		Verifier: fakeVerifier{uid: "o1", email: "owner@apotek.id", verified: true},
	})

	// Mismatched cash amount -> 400 invalid_payload before hitting store transaction
	badReq := httptest.NewRequest(http.MethodPost, "/api/v1/sales/checkout", bytes.NewBufferString(`{
		"deductions":[{"medicineRemoteId":"obt_1","medicineName":"Paracetamol","qty":1}],
		"sale":{"remoteId":"sl_1","updatedAt":100,"terhapus":false,"total":5000,"amountPaid":10000,"changeAmount":5000,"paymentMethod":"Tunai","createdAt":"2026-12-24T08:00:00+07:00"},
		"items":[],
		"cash":{"remoteId":"kas_1","updatedAt":100,"terhapus":false,"type":"in","source":"sale","amount":0,"createdAt":"2026-12-24T08:00:00+07:00"},
		"nowMs":1700000000000
	}`))
	badReq.Header.Set("Authorization", "Bearer tok")
	badRec := httptest.NewRecorder()
	h.ServeHTTP(badRec, badReq)
	if badRec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for inconsistent cash amount, got %d (%s)", badRec.Code, badRec.Body.String())
	}

	// Consistent payload hitting stock conflict -> 409 Conflict
	conflictReq := httptest.NewRequest(http.MethodPost, "/api/v1/sales/checkout", bytes.NewBufferString(`{
		"deductions":[{"medicineRemoteId":"obt_1","medicineName":"Paracetamol","qty":5}],
		"sale":{"remoteId":"sl_1","updatedAt":100,"terhapus":false,"total":25000,"amountPaid":30000,"changeAmount":5000,"paymentMethod":"Tunai","createdAt":"2026-12-24T08:00:00+07:00"},
		"items":[{"remoteId":"it_1","updatedAt":100,"terhapus":false,"saleRemoteId":"sl_1","qty":5,"price":5000,"buyPrice":3000,"subtotal":25000}],
		"cash":{"remoteId":"kas_1","updatedAt":100,"terhapus":false,"type":"in","source":"sale","amount":25000,"createdAt":"2026-12-24T08:00:00+07:00"},
		"nowMs":1700000000000
	}`))
	conflictReq.Header.Set("Authorization", "Bearer tok")
	conflictRec := httptest.NewRecorder()
	h.ServeHTTP(conflictRec, conflictReq)

	if conflictRec.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict, got %d (%s)", conflictRec.Code, conflictRec.Body.String())
	}
	var resp map[string]any
	if err := json.Unmarshal(conflictRec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid json response: %v", err)
	}
	if resp["remoteId"] != "obt_1" || int(resp["serverStock"].(float64)) != 2 {
		t.Fatalf("unexpected conflict body: %#v", resp)
	}
}

func TestAuthorityPinServerVerificationAndLockout(t *testing.T) {
	st := &fakeStore{
		cfg: store.AuthorityConfig{OwnerEmails: []string{"owner@apotek.id"}},
	}
	if _, err := st.SaveAuthorityPin(context.Background(), "2468"); err != nil {
		t.Fatalf("setup pin failed: %v", err)
	}

	h := NewRouter(RouterConfig{
		Store:    st,
		Verifier: fakeVerifier{uid: "owner-1", email: "owner@apotek.id", verified: true},
	})

	// Status must NOT leak pinHash or pinSalt
	stReq := httptest.NewRequest(http.MethodGet, "/api/v1/authority/pin/status", nil)
	stReq.Header.Set("Authorization", "Bearer tok")
	stRec := httptest.NewRecorder()
	h.ServeHTTP(stRec, stReq)
	if stRec.Code != http.StatusOK {
		t.Fatalf("expected 200 on pin/status, got %d", stRec.Code)
	}
	if bytes.Contains(stRec.Body.Bytes(), []byte("pinHash")) || bytes.Contains(stRec.Body.Bytes(), []byte("pinSalt")) {
		t.Fatalf("pin/status leaked secret fields: %s", stRec.Body.String())
	}

	// Correct PIN -> valid: true
	okReq := httptest.NewRequest(http.MethodPost, "/api/v1/authority/pin/verify", bytes.NewBufferString(`{"pin":"2468"}`))
	okReq.Header.Set("Authorization", "Bearer tok")
	okRec := httptest.NewRecorder()
	h.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK || !bytes.Contains(okRec.Body.Bytes(), []byte(`"valid":true`)) {
		t.Fatalf("expected valid:true, got %d (%s)", okRec.Code, okRec.Body.String())
	}

	// 5 wrong attempts trigger 429 Too Many Requests
	for i := 1; i <= store.PinMaxFailedAttempts; i++ {
		badReq := httptest.NewRequest(http.MethodPost, "/api/v1/authority/pin/verify", bytes.NewBufferString(`{"pin":"0000"}`))
		badReq.Header.Set("Authorization", "Bearer tok")
		badRec := httptest.NewRecorder()
		h.ServeHTTP(badRec, badReq)
		expected := http.StatusOK
		if i == store.PinMaxFailedAttempts {
			expected = http.StatusTooManyRequests
		}
		if badRec.Code != expected {
			t.Fatalf("attempt %d: expected %d, got %d (%s)", i, expected, badRec.Code, badRec.Body.String())
		}
	}
}

func TestSavePinRequiresRecentAuthAndStrictTrailingJSON(t *testing.T) {
	st := &fakeStore{
		cfg: store.AuthorityConfig{OwnerEmails: []string{"owner@apotek.id"}},
	}

	// Stale login (> 10 min ago) -> 403 requires_recent_login
	hStale := NewRouter(RouterConfig{
		Store: st,
		Verifier: fakeVerifier{
			uid:          "owner-1",
			email:        "owner@apotek.id",
			verified:     true,
			authTimeUnix: time.Now().Unix() - 700,
		},
	})
	req1 := httptest.NewRequest(http.MethodPut, "/api/v1/authority/pin", bytes.NewBufferString(`{"pin":"1357"}`))
	req1.Header.Set("Authorization", "Bearer tok")
	rec1 := httptest.NewRecorder()
	hStale.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusForbidden || !bytes.Contains(rec1.Body.Bytes(), []byte("requires_recent_login")) {
		t.Fatalf("expected 403 requires_recent_login, got %d (%s)", rec1.Code, rec1.Body.String())
	}

	// Trailing JSON garbage -> 400 Bad Request
	hFresh := NewRouter(RouterConfig{
		Store:    st,
		Verifier: fakeVerifier{uid: "owner-1", email: "owner@apotek.id", verified: true},
	})
	req2 := httptest.NewRequest(http.MethodPut, "/api/v1/authority/pin", bytes.NewBufferString(`{"pin":"1357"}{"extra":1}`))
	req2.Header.Set("Authorization", "Bearer tok")
	rec2 := httptest.NewRecorder()
	hFresh.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for trailing JSON payload, got %d", rec2.Code)
	}
}

func TestPanicRecoveryAndTutupBukuOwnerOnly(t *testing.T) {
	st := &fakeStore{
		cfg: store.AuthorityConfig{
			OwnerEmails: []string{"owner@apotek.id"},
			Emails:      []string{"kasir@apotek.id"},
		},
	}

	// Kasir forbidden on /api/v1/tutup-buku
	hKasir := NewRouter(RouterConfig{
		Store:    st,
		Verifier: fakeVerifier{uid: "k1", email: "kasir@apotek.id", verified: true},
	})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/tutup-buku", bytes.NewBufferString(`{"closedMonths":["2026-11"],"updatedAt":1700000000000}`))
	req.Header.Set("Authorization", "Bearer tok")
	rec := httptest.NewRecorder()
	hKasir.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for kasir, got %d", rec.Code)
	}

	// Panic recovery returns 500 JSON cleanly
	st.forcePanic = true
	reqPanic := httptest.NewRequest(http.MethodGet, "/api/v1/sync/pull", nil)
	reqPanic.Header.Set("Authorization", "Bearer tok")
	recPanic := httptest.NewRecorder()
	hKasir.ServeHTTP(recPanic, reqPanic)
	if recPanic.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500 on panic recovery, got %d", recPanic.Code)
	}
}

func TestValidateEntityPayloadRules(t *testing.T) {
	validSale := map[string]any{
		"remoteId":      "sl_1",
		"updatedAt":     float64(1700000000000),
		"terhapus":      false,
		"total":         float64(15000),
		"amountPaid":    float64(20000),
		"changeAmount":  float64(5000),
		"paymentMethod": "QRIS",
		"createdAt":     "2026-12-24T08:00:00+07:00",
	}
	if err := store.ValidateEntityPayload("penjualan", "sl_1", validSale); err != nil {
		t.Fatalf("expected valid sale payload, got error: %v", err)
	}

	invalidObat := map[string]any{
		"remoteId":       "obt_1",
		"updatedAt":      float64(100),
		"terhapus":       false,
		"buyPrice":       float64(-5),
		"sellPrice":      float64(1000),
		"wholesalePrice": float64(900),
		"stock":          float64(10),
	}
	if err := store.ValidateEntityPayload("obat", "obt_1", invalidObat); !errors.Is(err, store.ErrValidation) {
		t.Fatalf("expected ErrValidation for negative buyPrice, got %v", err)
	}
}
