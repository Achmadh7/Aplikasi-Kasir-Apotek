package store

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	fbauth "firebase.google.com/go/v4/auth"
	"golang.org/x/sync/errgroup"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type FirebaseTokenVerifier struct {
	Client *fbauth.Client
}

func (v *FirebaseTokenVerifier) VerifyIDToken(ctx context.Context, idToken string) (string, string, bool, int64, error) {
	tok, err := v.Client.VerifyIDToken(ctx, idToken)
	if err != nil {
		return "", "", false, 0, err
	}
	email, _ := tok.Claims["email"].(string)
	verified, _ := tok.Claims["email_verified"].(bool)
	authTime, _ := Int64FromAny(tok.Claims["auth_time"])
	return tok.UID, email, verified, authTime, nil
}

type FirestoreStore struct {
	Client  *firestore.Client
	pinLock *PinLockTracker
}

func NewFirestoreStore(client *firestore.Client) *FirestoreStore {
	return &FirestoreStore{
		Client:  client,
		pinLock: NewPinLockTracker(),
	}
}

func (s *FirestoreStore) pinTracker() *PinLockTracker {
	if s.pinLock == nil {
		s.pinLock = NewPinLockTracker()
	}
	return s.pinLock
}

func (s *FirestoreStore) sharedCollection(colName string) *firestore.CollectionRef {
	return s.Client.Collection(SharedRootCol).Doc(SharedRootDoc).Collection("web_" + colName)
}

func (s *FirestoreStore) metaDoc() *firestore.DocumentRef {
	return s.Client.Collection(SharedRootCol).Doc(SharedRootDoc).Collection(SharedMetaCol).Doc(SharedMetaDoc)
}

func (s *FirestoreStore) authorityConfigDoc() *firestore.DocumentRef {
	return s.Client.Collection(AuthorityCol).Doc(AuthorityCfgDoc)
}

func (s *FirestoreStore) authorityPinDoc() *firestore.DocumentRef {
	return s.Client.Collection(AuthorityCol).Doc(AuthorityPinDoc)
}

func (s *FirestoreStore) GetAuthorityConfig(ctx context.Context) (AuthorityConfig, error) {
	snap, err := s.authorityConfigDoc().Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return AuthorityConfig{
				Emails:      append([]string(nil), DefaultAuthorityEmails...),
				OwnerEmails: append([]string(nil), DefaultAuthorityEmails...),
			}, nil
		}
		return AuthorityConfig{}, err
	}
	data := snap.Data()
	emails := stringSliceFromAny(data["emails"])
	owners := stringSliceFromAny(data["ownerEmails"])
	if len(owners) == 0 {
		owners = append([]string(nil), DefaultAuthorityEmails...)
	}
	return AuthorityConfig{
		Emails:      NormalizeEmailList(emails),
		OwnerEmails: NormalizeEmailList(owners),
	}, nil
}

func (s *FirestoreStore) SaveAuthorityConfig(ctx context.Context, cfg AuthorityConfig) (AuthorityConfig, error) {
	cleanOwners := NormalizeEmailList(cfg.OwnerEmails)
	if len(cleanOwners) == 0 {
		return AuthorityConfig{}, fmt.Errorf("%w: minimal harus ada 1 akun Owner", ErrValidation)
	}
	combined := make([]string, 0, len(cfg.Emails)+len(cleanOwners))
	combined = append(combined, cfg.Emails...)
	combined = append(combined, cleanOwners...)
	cleanEmails := NormalizeEmailList(combined)

	_, err := s.authorityConfigDoc().Set(ctx, map[string]any{
		"emails":      cleanEmails,
		"ownerEmails": cleanOwners,
		"updatedAt":   time.Now().UnixMilli(),
	}, firestore.MergeAll)
	if err != nil {
		return AuthorityConfig{}, err
	}
	return AuthorityConfig{Emails: cleanEmails, OwnerEmails: cleanOwners}, nil
}

type storedPinRecord struct {
	pinHash   string
	pinSalt   string
	algo      string
	pinLength int
}

func (s *FirestoreStore) readStoredPin(ctx context.Context) (*storedPinRecord, error) {
	snap, err := s.authorityPinDoc().Get(ctx)
	if err != nil && status.Code(err) != codes.NotFound {
		return nil, err
	}
	if err == nil && snap.Exists() {
		data := snap.Data()
		h, _ := data["pinHash"].(string)
		salt, _ := data["pinSalt"].(string)
		algo, _ := data["algo"].(string)
		if h != "" && salt != "" {
			if algo != "sha256-v1" {
				algo = "pbkdf2-sha256-100k"
			}
			return &storedPinRecord{
				pinHash:   h,
				pinSalt:   salt,
				algo:      algo,
				pinLength: NormalizePinLength(data["pinLength"]),
			}, nil
		}
	}

	legacySnap, err := s.authorityConfigDoc().Get(ctx)
	if err != nil && status.Code(err) != codes.NotFound {
		return nil, err
	}
	if err == nil && legacySnap.Exists() {
		data := legacySnap.Data()
		h, _ := data["pinHash"].(string)
		salt, _ := data["pinSalt"].(string)
		if h != "" && salt != "" {
			return &storedPinRecord{
				pinHash:   h,
				pinSalt:   salt,
				algo:      "sha256-v1",
				pinLength: NormalizePinLength(data["pinLength"]),
			}, nil
		}
	}
	return nil, nil
}

func (s *FirestoreStore) GetAuthorityPinStatus(ctx context.Context) (PinStatus, error) {
	rec, err := s.readStoredPin(ctx)
	if err != nil {
		return PinStatus{}, err
	}
	if rec == nil {
		return PinStatus{Exists: false}, nil
	}
	return PinStatus{Exists: true, PinLength: rec.pinLength}, nil
}

func (s *FirestoreStore) VerifyAuthorityPin(ctx context.Context, uid, pin string) (PinVerifyResult, error) {
	now := time.Now()
	tracker := s.pinTracker()
	if tracker.IsLocked(uid, now) {
		return PinVerifyResult{}, ErrTooManyRequests
	}
	if !IsValidPinDigits(pin) {
		return PinVerifyResult{}, fmt.Errorf("%w: PIN harus 4 sampai 6 digit angka", ErrValidation)
	}
	rec, err := s.readStoredPin(ctx)
	if err != nil {
		return PinVerifyResult{}, err
	}
	if rec == nil {
		return PinVerifyResult{}, fmt.Errorf("%w: PIN Authority belum dibuat", ErrValidation)
	}
	ok := VerifyPinHash(pin, rec.algo, rec.pinSalt, rec.pinHash)
	justLocked := tracker.RecordResult(uid, ok, now)
	if justLocked {
		return PinVerifyResult{Valid: false, PinLength: rec.pinLength}, ErrTooManyRequests
	}
	return PinVerifyResult{Valid: ok, PinLength: rec.pinLength}, nil
}

func (s *FirestoreStore) SaveAuthorityPin(ctx context.Context, pin string) (PinStatus, error) {
	if !IsValidPinDigits(pin) {
		return PinStatus{}, fmt.Errorf("%w: PIN harus 4 sampai 6 digit angka", ErrValidation)
	}
	salt, err := GeneratePinSaltHex()
	if err != nil {
		return PinStatus{}, err
	}
	hash := HashPinPBKDF2Hex(pin, salt)
	pinLen := len(pin)
	if _, err := s.authorityPinDoc().Set(ctx, map[string]any{
		"pinHash":      hash,
		"pinSalt":      salt,
		"algo":         "pbkdf2-sha256-100k",
		"pinLength":    pinLen,
		"pinUpdatedAt": time.Now().UnixMilli(),
	}, firestore.MergeAll); err != nil {
		return PinStatus{}, err
	}
	_, _ = s.authorityConfigDoc().Update(ctx, []firestore.Update{
		{Path: "pinHash", Value: firestore.Delete},
		{Path: "pinSalt", Value: firestore.Delete},
		{Path: "pinUpdatedAt", Value: firestore.Delete},
	})
	return PinStatus{Exists: true, PinLength: pinLen}, nil
}

func (s *FirestoreStore) PullSync(ctx context.Context, sinceMs int64) (SyncPullResponse, error) {
	g, gCtx := errgroup.WithContext(ctx)
	var meta SyncMeta
	colResults := make([][]DocSnapshot, len(SharedCollections))

	g.Go(func() error {
		m, err := s.getSyncMeta(gCtx)
		if err != nil {
			return err
		}
		meta = m
		return nil
	})

	for idx, colName := range SharedCollections {
		idx := idx
		colName := colName
		g.Go(func() error {
			var q firestore.Query
			colRef := s.sharedCollection(colName)
			if sinceMs > 0 {
				q = colRef.Where("updatedAt", ">", sinceMs)
			} else {
				q = colRef.Query
			}
			it := q.Documents(gCtx)
			defer it.Stop()
			snaps := make([]DocSnapshot, 0)
			for {
				docSnap, err := it.Next()
				if err == iterator.Done {
					break
				}
				if err != nil {
					return err
				}
				snaps = append(snaps, DocSnapshot{
					ID:   docSnap.Ref.ID,
					Data: docSnap.Data(),
				})
			}
			colResults[idx] = snaps
			return nil
		})
	}

	if err := g.Wait(); err != nil {
		return SyncPullResponse{}, err
	}
	cols := make(map[string][]DocSnapshot, len(SharedCollections))
	for idx, colName := range SharedCollections {
		cols[colName] = colResults[idx]
	}
	return SyncPullResponse{Meta: meta, Collections: cols}, nil
}

func (s *FirestoreStore) CommitAtomicCheckout(ctx context.Context, req CheckoutRequest) (map[string]StockUpdateResult, error) {
	if len(req.Deductions) == 0 || req.Sale == nil || req.Cash == nil {
		return nil, fmt.Errorf("%w: checkout butuh deductions, sale, dan cash", ErrValidation)
	}
	if err := ValidateCheckoutConsistency(req); err != nil {
		return nil, err
	}

	saleID, _ := req.Sale["remoteId"].(string)
	cashID, _ := req.Cash["remoteId"].(string)

	merged := make(map[string]CheckoutDeduction, len(req.Deductions))
	for _, d := range req.Deductions {
		if d.MedicineRemoteID == "" || d.Qty <= 0 {
			return nil, fmt.Errorf("%w: item checkout tidak valid", ErrValidation)
		}
		if prev, ok := merged[d.MedicineRemoteID]; ok {
			prev.Qty += d.Qty
			merged[d.MedicineRemoteID] = prev
		} else {
			merged[d.MedicineRemoteID] = d
		}
	}
	keys := make([]string, 0, len(merged))
	for k := range merged {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	saleCreatedAt, _ := req.Sale["createdAt"].(string)
	saleMonth := CreatedAtMonth(saleCreatedAt)

	result := make(map[string]StockUpdateResult, len(keys))
	err := s.Client.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		saleRef := s.sharedCollection("penjualan").Doc(saleID)
		saleSnap, err := tx.Get(saleRef)
		if err != nil && status.Code(err) != codes.NotFound {
			return err
		}

		metaSnap, err := tx.Get(s.metaDoc())
		if err != nil && status.Code(err) != codes.NotFound {
			return err
		}
		if err == nil && ContainsMonth(stringSliceFromAny(metaSnap.Data()["closedMonths"]), saleMonth) {
			return fmt.Errorf("%w: bulan %s sudah tutup buku", ErrClosedMonth, saleMonth)
		}

		obatRefs := make([]*firestore.DocumentRef, len(keys))
		obatSnaps := make([]*firestore.DocumentSnapshot, len(keys))
		for i, id := range keys {
			obatRefs[i] = s.sharedCollection("obat").Doc(id)
			snap, err := tx.Get(obatRefs[i])
			if err != nil && status.Code(err) != codes.NotFound {
				return err
			}
			obatSnaps[i] = snap
		}

		// Idempotent retry: if this sale ID already committed, return live server stocks without double-deducting.
		if saleSnap != nil && saleSnap.Exists() {
			for i, id := range keys {
				snap := obatSnaps[i]
				if snap != nil && snap.Exists() {
					data := snap.Data()
					stk, _ := Int64FromAny(data["stock"])
					upd, _ := Int64FromAny(data["updatedAt"])
					result[id] = StockUpdateResult{Stock: stk, UpdatedAt: upd}
				}
			}
			return nil
		}

		pendingDocs := make([]map[string]any, len(keys))
		for i, id := range keys {
			d := merged[id]
			snap := obatSnaps[i]
			if snap != nil && snap.Exists() {
				data := snap.Data()
				if terhapus, _ := data["terhapus"].(bool); terhapus {
					return &ConflictError{
						Message:     fmt.Sprintf("Obat %s sudah dihapus di server", d.MedicineName),
						RemoteID:    id,
						ServerStock: 0,
					}
				}
				srvStock, _ := Int64FromAny(data["stock"])
				if srvStock < 0 {
					srvStock = 0
				}
				if srvStock < d.Qty {
					return &ConflictError{
						Message:     fmt.Sprintf("Stok %s di server tidak cukup (sisa %d)", d.MedicineName, srvStock),
						RemoteID:    id,
						ServerStock: srvStock,
					}
				}
				nextStock := srvStock - d.Qty
				srvUpdated, _ := Int64FromAny(data["updatedAt"])
				nextUpdated := req.NowMs
				if srvUpdated+1 > nextUpdated {
					nextUpdated = srvUpdated + 1
				}
				copyMap := make(map[string]any, len(data)+3)
				for k, v := range data {
					copyMap[k] = v
				}
				copyMap["remoteId"] = id
				copyMap["stock"] = nextStock
				copyMap["updatedAt"] = nextUpdated
				pendingDocs[i] = copyMap
				result[id] = StockUpdateResult{Stock: nextStock, UpdatedAt: nextUpdated}
			} else {
				if d.MedicineDoc == nil {
					return &ConflictError{
						Message:     fmt.Sprintf("Obat %s belum tersimpan di server", d.MedicineName),
						RemoteID:    id,
						ServerStock: 0,
					}
				}
				if err := ValidateEntityPayload("obat", id, d.MedicineDoc); err != nil {
					return err
				}
				if d.FallbackStock < d.Qty {
					return &ConflictError{
						Message:     fmt.Sprintf("Stok %s tidak cukup (sisa %d)", d.MedicineName, d.FallbackStock),
						RemoteID:    id,
						ServerStock: d.FallbackStock,
					}
				}
				nextStock := d.FallbackStock - d.Qty
				copyMap := make(map[string]any, len(d.MedicineDoc)+3)
				for k, v := range d.MedicineDoc {
					copyMap[k] = v
				}
				copyMap["remoteId"] = id
				copyMap["stock"] = nextStock
				copyMap["updatedAt"] = req.NowMs
				pendingDocs[i] = copyMap
				result[id] = StockUpdateResult{Stock: nextStock, UpdatedAt: req.NowMs}
			}
		}

		for i := range keys {
			if err := tx.Set(obatRefs[i], pendingDocs[i]); err != nil {
				return err
			}
		}
		if err := tx.Set(saleRef, req.Sale); err != nil {
			return err
		}
		for _, it := range req.Items {
			itID, _ := it["remoteId"].(string)
			if err := tx.Set(s.sharedCollection("penjualan_item").Doc(itID), it); err != nil {
				return err
			}
		}
		return tx.Set(s.sharedCollection("kas").Doc(cashID), req.Cash)
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

func (s *FirestoreStore) PushDocs(ctx context.Context, colName string, items []PushItem, role string) error {
	if !IsValidCollection(colName) {
		return fmt.Errorf("%w: koleksi tidak dikenal", ErrValidation)
	}
	if len(items) == 0 {
		return nil
	}
	if len(items) > MaxPushItemsPerCall {
		return fmt.Errorf("%w: maksimal %d item per panggilan push", ErrValidation, MaxPushItemsPerCall)
	}

	meta, err := s.getSyncMeta(ctx)
	if err != nil {
		return err
	}

	for _, it := range items {
		if err := ValidateEntityPayload(colName, it.RemoteID, it.Data); err != nil {
			return err
		}
		if role != RoleOwner {
			terhapus, _ := it.Data["terhapus"].(bool)
			if (colName == "penjualan" || colName == "penjualan_item" || colName == "kas") && terhapus {
				return fmt.Errorf("%w: kasir tidak diizinkan menghapus transaksi", ErrForbidden)
			}
			if m := monthForDoc(colName, it.Data); ContainsMonth(meta.ClosedMonths, m) {
				return fmt.Errorf("%w: bulan %s sudah tutup buku", ErrClosedMonth, m)
			}
		}
	}

	colRef := s.sharedCollection(colName)
	for start := 0; start < len(items); start += 400 {
		end := start + 400
		if end > len(items) {
			end = len(items)
		}
		chunk := items[start:end]
		if err := s.Client.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
			if role != RoleOwner && (colName == "penjualan" || colName == "penjualan_item" || colName == "kas" || colName == "pbf") {
				for _, it := range chunk {
					snap, err := tx.Get(colRef.Doc(it.RemoteID))
					if err != nil && status.Code(err) != codes.NotFound {
						return err
					}
					if snap != nil && snap.Exists() {
						if colName == "penjualan" || colName == "penjualan_item" {
							return fmt.Errorf("%w: kasir tidak boleh mengubah transaksi penjualan yang sudah tersimpan", ErrForbidden)
						}
						if colName == "kas" {
							oldSrc, _ := snap.Data()["source"].(string)
							newSrc, _ := it.Data["source"].(string)
							if oldSrc == "sale" || newSrc == "sale" {
								return fmt.Errorf("%w: kasir tidak boleh mengubah kas hasil penjualan", ErrForbidden)
							}
						}
						if m := monthForDoc(colName, snap.Data()); ContainsMonth(meta.ClosedMonths, m) {
							return fmt.Errorf("%w: dokumen masuk bulan tutup buku %s", ErrClosedMonth, m)
						}
					}
				}
			}
			for _, it := range chunk {
				if err := tx.Set(colRef.Doc(it.RemoteID), it.Data); err != nil {
					return err
				}
			}
			return nil
		}); err != nil {
			return err
		}
	}
	return nil
}

func (s *FirestoreStore) PushClosedMonths(ctx context.Context, months []string, updatedAt int64) error {
	clean := make([]string, 0, len(months))
	seen := make(map[string]struct{}, len(months))
	for _, m := range months {
		m = strings.TrimSpace(m)
		if !IsValidMonthKey(m) {
			return fmt.Errorf("%w: format bulan harus yyyy-MM", ErrValidation)
		}
		if _, ok := seen[m]; !ok {
			seen[m] = struct{}{}
			clean = append(clean, m)
		}
	}
	_, err := s.metaDoc().Set(ctx, map[string]any{
		"closedMonths":          clean,
		"closedMonthsUpdatedAt": updatedAt,
	}, firestore.MergeAll)
	return err
}

func (s *FirestoreStore) ResetSharedData(ctx context.Context, resetAt int64) error {
	if resetAt <= 0 {
		resetAt = time.Now().UnixMilli()
	}
	if _, err := s.metaDoc().Set(ctx, map[string]any{
		"resetAt":               resetAt,
		"closedMonths":          []string{},
		"closedMonthsUpdatedAt": resetAt,
	}, firestore.MergeAll); err != nil {
		return err
	}
	bw := s.Client.BulkWriter(ctx)
	for _, colName := range SharedCollections {
		it := s.sharedCollection(colName).Documents(ctx)
		for {
			docSnap, err := it.Next()
			if err == iterator.Done {
				break
			}
			if err != nil {
				it.Stop()
				bw.End()
				return err
			}
			if _, err := bw.Delete(docSnap.Ref); err != nil {
				it.Stop()
				bw.End()
				return err
			}
		}
		it.Stop()
	}
	bw.End()
	return nil
}

func (s *FirestoreStore) GetSyncMeta(ctx context.Context) (SyncMeta, error) {
	return s.getSyncMeta(ctx)
}

func (s *FirestoreStore) getSyncMeta(ctx context.Context) (SyncMeta, error) {
	snap, err := s.metaDoc().Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return SyncMeta{ClosedMonths: []string{}}, nil
		}
		return SyncMeta{}, err
	}
	data := snap.Data()
	resetAt, _ := Int64FromAny(data["resetAt"])
	closedUpdated, _ := Int64FromAny(data["closedMonthsUpdatedAt"])
	return SyncMeta{
		ResetAt:               resetAt,
		ClosedMonths:          stringSliceFromAny(data["closedMonths"]),
		ClosedMonthsUpdatedAt: closedUpdated,
	}, nil
}

func monthForDoc(colName string, data map[string]any) string {
	switch colName {
	case "pbf":
		dt, _ := data["date"].(string)
		return CreatedAtMonth(dt)
	case "penjualan", "kas":
		ca, _ := data["createdAt"].(string)
		return CreatedAtMonth(ca)
	default:
		return ""
	}
}

func stringSliceFromAny(v any) []string {
	raw, ok := v.([]any)
	if !ok {
		if s, ok := v.([]string); ok {
			return s
		}
		return []string{}
	}
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		if str, ok := item.(string); ok {
			out = append(out, str)
		}
	}
	return out
}
