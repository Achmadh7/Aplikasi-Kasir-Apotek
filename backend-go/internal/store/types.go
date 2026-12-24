package store

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/pbkdf2"
)

const (
	MaxInt32             = 2147483647
	MaxPushItemsPerCall  = 500
	PinPBKDF2Iterations  = 100000
	PinMaxFailedAttempts = 5
	PinCooldownDuration  = 30 * time.Second
	ReauthMaxAgeSeconds  = 600
	FirebaseProject      = "apotek-bdf28"
	RoleOwner            = "owner"
	RoleKasir            = "kasir"
	SharedRootCol        = "apotek"
	SharedRootDoc        = "main"
	SharedMetaCol        = "web_meta"
	SharedMetaDoc        = "sync"
	AuthorityCol         = "authority"
	AuthorityCfgDoc      = "config"
	AuthorityPinDoc      = "pin"
)

var DefaultAuthorityEmails = []string{
	"achmadhida66@gmail.com",
	"hanyrahayu19@gmail.com",
}

var SharedCollections = []string{
	"obat",
	"penjualan",
	"penjualan_item",
	"kas",
	"pbf",
	"pbf_item",
	"pemasok",
}

var (
	ErrForbidden          = errors.New("akses ditolak")
	ErrClosedMonth        = errors.New("bulan sudah tutup buku")
	ErrValidation         = errors.New("payload tidak valid")
	ErrTooManyRequests    = errors.New("terlalu banyak percobaan salah, tunggu 30 detik")
	ErrRecentAuthRequired = errors.New("butuh login ulang Google dalam 10 menit terakhir")
)

type ConflictError struct {
	Message     string `json:"error"`
	RemoteID    string `json:"remoteId"`
	ServerStock int64  `json:"serverStock"`
}

func (e *ConflictError) Error() string {
	return e.Message
}

type AuthorityConfig struct {
	Emails      []string `json:"emails"`
	OwnerEmails []string `json:"ownerEmails"`
}

type AuthorityConfigRequest struct {
	Emails      []string `json:"emails"`
	OwnerEmails []string `json:"ownerEmails"`
}

type PinStatus struct {
	Exists    bool `json:"exists"`
	PinLength int  `json:"pinLength,omitempty"`
}

type PinVerifyRequest struct {
	Pin string `json:"pin"`
}

type PinVerifyResult struct {
	Valid     bool `json:"valid"`
	PinLength int  `json:"pinLength,omitempty"`
}

type PinSaveRequest struct {
	Pin string `json:"pin"`
}

type ResetRequest struct {
	ResetAt int64 `json:"resetAt"`
}

type DocSnapshot struct {
	ID   string         `json:"id"`
	Data map[string]any `json:"data"`
}

type SyncMeta struct {
	ResetAt               int64    `json:"sharedResetAt"`
	ClosedMonths          []string `json:"closedMonths"`
	ClosedMonthsUpdatedAt int64    `json:"closedMonthsUpdatedAt"`
}

type SyncPullResponse struct {
	Meta        SyncMeta                 `json:"meta"`
	Collections map[string][]DocSnapshot `json:"collections"`
}

type CheckoutDeduction struct {
	MedicineRemoteID string         `json:"medicineRemoteId"`
	MedicineName     string         `json:"medicineName"`
	Qty              int64          `json:"qty"`
	FallbackStock    int64          `json:"fallbackStock"`
	MedicineDoc      map[string]any `json:"medicineDoc,omitempty"`
}

type CheckoutRequest struct {
	Deductions []CheckoutDeduction `json:"deductions"`
	Sale       map[string]any      `json:"sale"`
	Items      []map[string]any    `json:"items"`
	Cash       map[string]any      `json:"cash"`
	NowMs      int64               `json:"nowMs"`
}

type StockUpdateResult struct {
	Stock     int64 `json:"stock"`
	UpdatedAt int64 `json:"updatedAt"`
}

type PushItem struct {
	RemoteID string         `json:"remoteId"`
	Data     map[string]any `json:"data"`
}

type SyncPushRequest struct {
	Collection string     `json:"collection"`
	Items      []PushItem `json:"items"`
}

type TutupBukuRequest struct {
	ClosedMonths []string `json:"closedMonths"`
	UpdatedAt    int64    `json:"updatedAt"`
}

type Store interface {
	GetAuthorityConfig(ctx context.Context) (AuthorityConfig, error)
	SaveAuthorityConfig(ctx context.Context, cfg AuthorityConfig) (AuthorityConfig, error)
	GetAuthorityPinStatus(ctx context.Context) (PinStatus, error)
	VerifyAuthorityPin(ctx context.Context, uid, pin string) (PinVerifyResult, error)
	SaveAuthorityPin(ctx context.Context, pin string) (PinStatus, error)
	PullSync(ctx context.Context, sinceMs int64) (SyncPullResponse, error)
	GetSyncMeta(ctx context.Context) (SyncMeta, error)
	CommitAtomicCheckout(ctx context.Context, req CheckoutRequest) (map[string]StockUpdateResult, error)
	PushDocs(ctx context.Context, colName string, items []PushItem, role string) error
	PushClosedMonths(ctx context.Context, months []string, updatedAt int64) error
	ResetSharedData(ctx context.Context, resetAt int64) error
}

func NormalizeEmail(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

func NormalizeEmailList(raw []string) []string {
	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, s := range raw {
		clean := NormalizeEmail(s)
		if clean == "" || !strings.Contains(clean, "@") {
			continue
		}
		if _, ok := seen[clean]; ok {
			continue
		}
		seen[clean] = struct{}{}
		out = append(out, clean)
	}
	return out
}

func ResolveRole(email string, cfg AuthorityConfig) (string, bool) {
	norm := NormalizeEmail(email)
	if norm == "" {
		return "", false
	}
	owners := NormalizeEmailList(cfg.OwnerEmails)
	if len(owners) == 0 {
		owners = DefaultAuthorityEmails
	}
	for _, o := range owners {
		if o == norm {
			return RoleOwner, true
		}
	}
	for _, e := range NormalizeEmailList(cfg.Emails) {
		if e == norm {
			return RoleKasir, true
		}
	}
	return "", false
}

func IsValidCollection(col string) bool {
	for _, c := range SharedCollections {
		if c == col {
			return true
		}
	}
	return false
}

func IsValidMonthKey(bulan string) bool {
	if len(bulan) != 7 || bulan[4] != '-' {
		return false
	}
	y, errY := strconv.Atoi(bulan[:4])
	m, errM := strconv.Atoi(bulan[5:7])
	return errY == nil && errM == nil && y >= 2000 && m >= 1 && m <= 12
}

var wibLoc = func() *time.Location {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		return time.FixedZone("WIB", 7*3600)
	}
	return loc
}()

// CreatedAtMonth extracts the yyyy-MM accounting month in WIB (UTC+7).
func CreatedAtMonth(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) < 7 {
		return ""
	}
	if len(s) == 10 && s[4] == '-' && s[7] == '-' {
		if IsValidMonthKey(s[:7]) {
			return s[:7]
		}
		return ""
	}
	if t, err := time.Parse(time.RFC3339Nano, s); err == nil {
		return t.In(wibLoc).Format("2006-01")
	}
	if IsValidMonthKey(s[:7]) {
		return s[:7]
	}
	return ""
}

func Int64FromAny(v any) (int64, bool) {
	switch x := v.(type) {
	case int:
		return int64(x), true
	case int64:
		return x, true
	case float64:
		if math.IsNaN(x) || math.IsInf(x, 0) {
			return 0, false
		}
		return int64(math.Round(x)), true
	default:
		return 0, false
	}
}

func NonNegInt32(data map[string]any, field string) error {
	val, ok := Int64FromAny(data[field])
	if !ok || val < 0 || val > MaxInt32 {
		return fmt.Errorf("%w: field %s harus integer 0..%d", ErrValidation, field, MaxInt32)
	}
	return nil
}

func ValidateEntityPayload(colName, docID string, data map[string]any) error {
	if docID == "" {
		return fmt.Errorf("%w: remoteId kosong", ErrValidation)
	}
	remoteID, _ := data["remoteId"].(string)
	if remoteID != docID {
		return fmt.Errorf("%w: remoteId tidak cocok dengan id dokumen", ErrValidation)
	}
	updatedAt, ok := Int64FromAny(data["updatedAt"])
	if !ok || updatedAt < 0 {
		return fmt.Errorf("%w: updatedAt tidak valid", ErrValidation)
	}
	if _, ok := data["terhapus"].(bool); !ok {
		return fmt.Errorf("%w: terhapus harus boolean", ErrValidation)
	}

	switch colName {
	case "obat":
		for _, f := range []string{"buyPrice", "sellPrice", "wholesalePrice", "stock"} {
			if err := NonNegInt32(data, f); err != nil {
				return err
			}
		}
	case "penjualan":
		for _, f := range []string{"total", "amountPaid", "changeAmount"} {
			if err := NonNegInt32(data, f); err != nil {
				return err
			}
		}
		pm, _ := data["paymentMethod"].(string)
		if pm != "Tunai" && pm != "QRIS" && pm != "Transfer" {
			return fmt.Errorf("%w: paymentMethod tidak valid", ErrValidation)
		}
		ca, _ := data["createdAt"].(string)
		if CreatedAtMonth(ca) == "" {
			return fmt.Errorf("%w: createdAt penjualan tidak valid", ErrValidation)
		}
	case "penjualan_item":
		parentID, _ := data["saleRemoteId"].(string)
		if strings.TrimSpace(parentID) == "" {
			return fmt.Errorf("%w: saleRemoteId wajib diisi", ErrValidation)
		}
		for _, f := range []string{"qty", "price", "buyPrice", "subtotal"} {
			if err := NonNegInt32(data, f); err != nil {
				return err
			}
		}
	case "kas":
		if err := NonNegInt32(data, "amount"); err != nil {
			return err
		}
		typ, _ := data["type"].(string)
		if typ != "in" && typ != "out" {
			return fmt.Errorf("%w: tipe kas harus in/out", ErrValidation)
		}
		src, _ := data["source"].(string)
		if src != "sale" && src != "manual" {
			return fmt.Errorf("%w: source kas tidak valid", ErrValidation)
		}
		ca, _ := data["createdAt"].(string)
		if CreatedAtMonth(ca) == "" {
			return fmt.Errorf("%w: createdAt kas tidak valid", ErrValidation)
		}
	case "pbf":
		for _, f := range []string{"total", "ppn"} {
			if err := NonNegInt32(data, f); err != nil {
				return err
			}
		}
		pt, _ := data["paymentType"].(string)
		if pt != "CASH" && pt != "KREDIT" {
			return fmt.Errorf("%w: paymentType PBF harus CASH/KREDIT", ErrValidation)
		}
		dt, _ := data["date"].(string)
		if CreatedAtMonth(dt) == "" {
			return fmt.Errorf("%w: date PBF tidak valid", ErrValidation)
		}
	case "pbf_item":
		parentID, _ := data["purchaseRemoteId"].(string)
		if strings.TrimSpace(parentID) == "" {
			return fmt.Errorf("%w: purchaseRemoteId wajib diisi", ErrValidation)
		}
		for _, f := range []string{"qty", "buyPrice", "subtotal"} {
			if err := NonNegInt32(data, f); err != nil {
				return err
			}
		}
	case "pemasok":
		name, _ := data["name"].(string)
		if strings.TrimSpace(name) == "" {
			return fmt.Errorf("%w: nama pemasok wajib diisi", ErrValidation)
		}
	default:
		return fmt.Errorf("%w: koleksi tidak dikenal", ErrValidation)
	}
	return nil
}

// ValidateCheckoutConsistency enforces sale, item, and cash accounting invariants before checkout.
func ValidateCheckoutConsistency(req CheckoutRequest) error {
	saleID, _ := req.Sale["remoteId"].(string)
	cashID, _ := req.Cash["remoteId"].(string)
	if err := ValidateEntityPayload("penjualan", saleID, req.Sale); err != nil {
		return err
	}
	if err := ValidateEntityPayload("kas", cashID, req.Cash); err != nil {
		return err
	}

	total, _ := Int64FromAny(req.Sale["total"])
	amountPaid, _ := Int64FromAny(req.Sale["amountPaid"])
	changeAmount, _ := Int64FromAny(req.Sale["changeAmount"])
	if amountPaid < total {
		return fmt.Errorf("%w: nominal bayar kurang dari total", ErrValidation)
	}
	if changeAmount != amountPaid-total {
		return fmt.Errorf("%w: kembalian tidak sesuai selisih bayar dan total", ErrValidation)
	}

	cashType, _ := req.Cash["type"].(string)
	cashSrc, _ := req.Cash["source"].(string)
	cashAmt, _ := Int64FromAny(req.Cash["amount"])
	if cashType != "in" || cashSrc != "sale" || cashAmt != total {
		return fmt.Errorf("%w: entri kas penjualan tidak konsisten dengan total", ErrValidation)
	}

	if len(req.Items) > 0 {
		var sumSubtotal int64
		for _, it := range req.Items {
			itemID, _ := it["remoteId"].(string)
			if err := ValidateEntityPayload("penjualan_item", itemID, it); err != nil {
				return err
			}
			itSaleID, _ := it["saleRemoteId"].(string)
			if itSaleID != saleID {
				return fmt.Errorf("%w: saleRemoteId item tidak cocok", ErrValidation)
			}
			qty, _ := Int64FromAny(it["qty"])
			price, _ := Int64FromAny(it["price"])
			subtotal, _ := Int64FromAny(it["subtotal"])
			if qty <= 0 || qty*price != subtotal {
				return fmt.Errorf("%w: subtotal item penjualan tidak cocok", ErrValidation)
			}
			sumSubtotal += subtotal
		}
		if sumSubtotal != total {
			return fmt.Errorf("%w: total penjualan tidak sama dengan jumlah subtotal item", ErrValidation)
		}
	}
	return nil
}

func ContainsMonth(months []string, target string) bool {
	if target == "" {
		return false
	}
	for _, m := range months {
		if m == target {
			return true
		}
	}
	return false
}

func IsValidPinDigits(pin string) bool {
	if len(pin) < 4 || len(pin) > 6 {
		return false
	}
	for i := 0; i < len(pin); i++ {
		if pin[i] < '0' || pin[i] > '9' {
			return false
		}
	}
	return true
}

func NormalizePinLength(raw any) int {
	val, ok := Int64FromAny(raw)
	if !ok {
		return 0
	}
	if val == 4 || val == 5 || val == 6 {
		return int(val)
	}
	return 0
}

func GeneratePinSaltHex() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func HashPinPBKDF2Hex(pin, salt string) string {
	dk := pbkdf2.Key([]byte(pin), []byte(salt), PinPBKDF2Iterations, 32, sha256.New)
	return hex.EncodeToString(dk)
}

func VerifyPinHash(pin, algo, salt, expectedHex string) bool {
	if !IsValidPinDigits(pin) || salt == "" || expectedHex == "" {
		return false
	}
	var candidateHex string
	if algo == "sha256-v1" {
		sum := sha256.Sum256([]byte(salt + ":" + pin))
		candidateHex = hex.EncodeToString(sum[:])
	} else {
		candidateHex = HashPinPBKDF2Hex(pin, salt)
	}
	if len(candidateHex) != len(expectedHex) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(candidateHex), []byte(expectedHex)) == 1
}

type pinAttemptEntry struct {
	failures    int
	lockedUntil time.Time
}

type PinLockTracker struct {
	mu      sync.Mutex
	entries map[string]pinAttemptEntry
}

func NewPinLockTracker() *PinLockTracker {
	return &PinLockTracker{entries: make(map[string]pinAttemptEntry)}
}

func (p *PinLockTracker) IsLocked(key string, now time.Time) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	ent, ok := p.entries[key]
	if !ok {
		return false
	}
	if now.Before(ent.lockedUntil) {
		return true
	}
	if !ent.lockedUntil.IsZero() {
		delete(p.entries, key)
	}
	return false
}

func (p *PinLockTracker) RecordResult(key string, ok bool, now time.Time) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if ok {
		delete(p.entries, key)
		return false
	}
	ent := p.entries[key]
	if !ent.lockedUntil.IsZero() && !now.Before(ent.lockedUntil) {
		ent = pinAttemptEntry{}
	}
	ent.failures++
	if ent.failures >= PinMaxFailedAttempts {
		ent.failures = PinMaxFailedAttempts
		ent.lockedUntil = now.Add(PinCooldownDuration)
		p.entries[key] = ent
		return true
	}
	p.entries[key] = ent
	return false
}
