import type {
  BaseEntity,
  CashEntry,
  Medicine,
  Purchase,
  PurchaseItem,
  Sale,
  SaleItem,
  Supplier,
} from './types.ts';
import { bulanKeyDariIso, bulanValid, remoteMenang } from './types.ts';

export interface LocalDB {
  medicines: Medicine[];
  sales: Sale[];
  saleItems: SaleItem[];
  cashEntries: CashEntry[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  suppliers: Supplier[];
  closedMonths: string[];
  closedMonthsUpdatedAt?: number;
  lastSyncAt: number;
  pendingCloudReplaceAt?: number;
  lastResetSeenAt?: number;
  lastUserResetSeenAt?: number;
}

export const DELTA_OVERLAP_MS = 10_000;
export const REALTIME_MEDICINE_OVERLAP_MS = 5_000;

/**
 * Anchors the realtime medicine listener to at least `lastSyncAt` so devices
 * with lagging clocks do not re-download previously synced records on refresh.
 */
export function computeRealtimeMedicineSinceMs(nowMs: number, lastSyncAt = 0): number {
  return Math.max(0, Math.max(nowMs, lastSyncAt || 0) - REALTIME_MEDICINE_OVERLAP_MS);
}

/**
 * Ensures any local mutation advances strictly past both the record's previous timestamp
 * and the highest synced timestamp seen so slower-clock devices never lose LWW sync.
 */
export function nextMonotonicTimestamp(
  nowMs: number,
  existingUpdatedAt = 0,
  lastSyncAt = 0
): number {
  return Math.max(nowMs, (existingUpdatedAt || 0) + 1, (lastSyncAt || 0) + 1);
}

/**
 * Computes the Firestore `updatedAt > sinceMs` cutoff for incremental pulls.
 * Falls back to 0 (full collection fetch) on first sync, pending legacy migration,
 * pending backup replacement, unseen cloud reset, or explicit manual sync.
 */
export function computeDeltaSinceMs(params: {
  lastSyncAt: number;
  alreadyMigrated: boolean;
  pendingCloudReplaceAt: number;
  remoteResetAt: number;
  lastResetSeenAt: number;
  forceFull: boolean;
}): number {
  if (
    params.forceFull ||
    !params.alreadyMigrated ||
    params.lastSyncAt <= 0 ||
    params.pendingCloudReplaceAt > 0 ||
    params.remoteResetAt > params.lastResetSeenAt
  ) {
    return 0;
  }
  return Math.max(0, params.lastSyncAt - DELTA_OVERLAP_MS);
}

export type ResetEpochScope = 'all' | 'medicines' | 'account';

export function applyCloudResetEpoch(
  prev: LocalDB,
  resetAt: number,
  scope: ResetEpochScope = 'all'
): LocalDB {
  const seenKey = scope === 'account' ? prev.lastUserResetSeenAt || 0 : prev.lastResetSeenAt || 0;
  if (!resetAt || resetAt <= seenKey) return prev;
  const keepAfterReset = <T extends BaseEntity>(rows: T[]) =>
    rows.filter((r) => r.updatedAt > resetAt);
  const resetMed = scope === 'all' || scope === 'medicines';
  const resetAccount = scope === 'all' || scope === 'account';

  const medicines = resetMed ? keepAfterReset(prev.medicines) : prev.medicines;
  const sales = resetAccount ? keepAfterReset(prev.sales) : prev.sales;
  const saleItems = resetAccount ? keepAfterReset(prev.saleItems) : prev.saleItems;
  const cashEntries = resetAccount ? keepAfterReset(prev.cashEntries) : prev.cashEntries;
  const purchases = resetAccount ? keepAfterReset(prev.purchases) : prev.purchases;
  const purchaseItems = resetAccount ? keepAfterReset(prev.purchaseItems) : prev.purchaseItems;
  const suppliers = resetAccount ? keepAfterReset(prev.suppliers) : prev.suppliers;
  const noTransactionsLeft =
    sales.length === 0 && purchases.length === 0 && cashEntries.length === 0;
  return {
    medicines,
    sales,
    saleItems,
    cashEntries,
    purchases,
    purchaseItems,
    suppliers,
    closedMonths: resetAccount && noTransactionsLeft ? [] : prev.closedMonths,
    closedMonthsUpdatedAt:
      scope === 'all' || (resetAccount && noTransactionsLeft)
        ? Math.max(prev.closedMonthsUpdatedAt || 0, resetAt)
        : prev.closedMonthsUpdatedAt || 0,
    lastSyncAt: prev.lastSyncAt,
    pendingCloudReplaceAt:
      (prev.pendingCloudReplaceAt || 0) > resetAt ? prev.pendingCloudReplaceAt : 0,
    lastResetSeenAt: resetMed ? resetAt : prev.lastResetSeenAt || 0,
    lastUserResetSeenAt: resetAccount
      ? Math.max(prev.lastUserResetSeenAt || 0, scope === 'account' ? resetAt : 0)
      : prev.lastUserResetSeenAt || 0,
  };
}

export interface RemoteDocSnap {
  id: string;
  data: Record<string, any>;
}

export interface RemoteCollections {
  obat: RemoteDocSnap[];
  penjualan: RemoteDocSnap[];
  pbf: RemoteDocSnap[];
  kas: RemoteDocSnap[];
  pemasok: RemoteDocSnap[];
  penjualan_item: RemoteDocSnap[];
  pbf_item: RemoteDocSnap[];
}

export interface PushedWatermarks {
  medicines: Map<string, number>;
  sales: Map<string, number>;
  purchases: Map<string, number>;
  cashEntries: Map<string, number>;
  suppliers: Map<string, number>;
  saleItems: Map<string, number>;
  purchaseItems: Map<string, number>;
}

export interface SyncEntityMappers {
  obatFromMap: (m: Record<string, any>, localId: number) => Medicine | null;
  penjualanFromMap: (m: Record<string, any>, localId: number) => Sale | null;
  pbfFromMap: (m: Record<string, any>, localId: number) => Purchase | null;
  kasFromMap: (m: Record<string, any>, localId: number) => CashEntry | null;
  pemasokFromMap: (m: Record<string, any>, localId: number) => Supplier | null;
  itemJualFromMap: (
    m: Record<string, any>,
    localId: number,
    saleId: number,
    medicineId: number
  ) => SaleItem | null;
  itemPbfFromMap: (
    m: Record<string, any>,
    localId: number,
    purchaseId: number
  ) => PurchaseItem | null;
}

/**
 * Clears `kotor` only if `updatedAt` still matches the snapshot pushed in this sync cycle.
 * Rows modified while `syncNow` awaited network I/O keep `kotor: true` and flag `stillDirty`.
 */
function clearPushedDirty<T extends BaseEntity>(
  rows: T[],
  pushed: Map<string, number>
): { rows: T[]; stillDirty: boolean } {
  let stillDirty = false;
  const nextRows = rows.map((row) => {
    if (!row.kotor) return row;
    if (!row.remoteId) return { ...row, kotor: false };
    const pushedAt = pushed.get(row.remoteId);
    if (pushedAt !== undefined && pushedAt === row.updatedAt) {
      return { ...row, kotor: false };
    }
    stillDirty = true;
    return row;
  });
  return { rows: nextRows, stillDirty };
}

function mergeRemoteParentTable<T extends BaseEntity>(
  baseRows: T[],
  remoteDocs: RemoteDocSnap[],
  mapFn: (data: Record<string, any>, localId: number) => T | null,
  isClosedIso: (iso?: string | null) => boolean,
  getMonthIso?: (row: T) => string | null | undefined
): {
  rows: T[];
  pulled: number;
  stillDirty: boolean;
  tombstoned: Map<number, number>;
} {
  const rows = [...baseRows];
  const idxByRemote = new Map<string, number>();
  let nextId = 1;
  rows.forEach((r, idx) => {
    if (r.id >= nextId) nextId = r.id + 1;
    if (r.remoteId) idxByRemote.set(r.remoteId, idx);
  });

  let pulled = 0;
  let stillDirty = false;
  const tombstoned = new Map<number, number>();

  for (const docSnap of remoteDocs) {
    const existingIdx = idxByRemote.get(docSnap.id);
    const existing = existingIdx !== undefined ? rows[existingIdx] : undefined;
    const mapped = mapFn(docSnap.data, existing?.id ?? nextId);
    if (!mapped) continue;

    if (getMonthIso) {
      if (isClosedIso(getMonthIso(mapped))) continue;
      if (existing && isClosedIso(getMonthIso(existing))) continue;
    }

    if (!existing) {
      if (!mapped.terhapus) {
        nextId++;
        idxByRemote.set(mapped.remoteId, rows.length);
        rows.push({ ...mapped, kotor: false });
        pulled++;
      }
    } else if (
      remoteMenang(mapped.updatedAt, mapped.terhapus, existing.updatedAt, existing.terhapus)
    ) {
      rows[existingIdx!] = { ...mapped, id: existing.id, kotor: false };
      pulled++;
      if (mapped.terhapus) {
        tombstoned.set(existing.id, mapped.updatedAt);
      }
    } else if (mapped.updatedAt < existing.updatedAt && !existing.kotor) {
      rows[existingIdx!] = { ...existing, kotor: true };
      stillDirty = true;
    }
  }

  return { rows, pulled, stillDirty, tombstoned };
}

function cascadeTombstones<T extends BaseEntity>(
  items: T[],
  parentTombstones: Map<number, number>,
  getParentId: (item: T) => number
): { items: T[]; anyCascaded: boolean } {
  if (parentTombstones.size === 0) return { items, anyCascaded: false };
  let anyCascaded = false;
  const next = items.map((it) => {
    const deletedAt = parentTombstones.get(getParentId(it));
    if (deletedAt === undefined || it.terhapus) return it;
    anyCascaded = true;
    return { ...it, terhapus: true, updatedAt: Math.max(it.updatedAt, deletedAt), kotor: true };
  });
  return { items: next, anyCascaded };
}

function mergeRemoteChildTable<T extends BaseEntity>(
  baseItems: T[],
  remoteDocs: RemoteDocSnap[],
  resolveAndMap: (data: Record<string, any>, fallbackId: number) => T | null
): { items: T[]; pulled: number; stillDirty: boolean } {
  const items = [...baseItems];
  const idxByRemote = new Map<string, number>();
  let nextId = 1;
  items.forEach((it, idx) => {
    if (it.id >= nextId) nextId = it.id + 1;
    if (it.remoteId) idxByRemote.set(it.remoteId, idx);
  });

  let pulled = 0;
  let stillDirty = false;

  for (const docSnap of remoteDocs) {
    const existingIdx = idxByRemote.get(docSnap.id);
    const existing = existingIdx !== undefined ? items[existingIdx] : undefined;
    const mapped = resolveAndMap(docSnap.data, existing?.id ?? nextId);
    if (!mapped) continue;

    if (!existing) {
      if (!mapped.terhapus) {
        nextId++;
        idxByRemote.set(mapped.remoteId, items.length);
        items.push({ ...mapped, kotor: false });
        pulled++;
      }
    } else if (
      remoteMenang(mapped.updatedAt, mapped.terhapus, existing.updatedAt, existing.terhapus)
    ) {
      items[existingIdx!] = { ...mapped, id: existing.id, kotor: false };
      pulled++;
    } else if (mapped.updatedAt < existing.updatedAt && !existing.kotor) {
      items[existingIdx!] = { ...existing, kotor: true };
      stillDirty = true;
    }
  }

  return { items, pulled, stillDirty };
}

export function mergeClosedMonthsLww(params: {
  localMonths: readonly string[];
  localUpdatedAt: number;
  remoteMonths?: readonly string[];
  remoteUpdatedAt: number;
  isOwner: boolean;
}): {
  closedMonths: string[];
  closedMonthsUpdatedAt: number;
  shouldPushToCloud: boolean;
} {
  const norm = (rows?: readonly string[]) =>
    Array.from(new Set((rows || []).filter((b) => bulanValid(b))))
      .sort()
      .reverse();
  const localNorm = norm(params.localMonths);
  const remoteNorm = norm(params.remoteMonths);
  const localAt = params.localUpdatedAt || 0;
  const remoteAt = params.remoteUpdatedAt || 0;

  if (remoteAt > localAt) {
    return { closedMonths: remoteNorm, closedMonthsUpdatedAt: remoteAt, shouldPushToCloud: false };
  }
  if (localAt > remoteAt) {
    return {
      closedMonths: localNorm,
      closedMonthsUpdatedAt: localAt,
      shouldPushToCloud: params.isOwner,
    };
  }
  if (remoteAt === 0 && localNorm.length > 0) {
    return {
      closedMonths: localNorm,
      closedMonthsUpdatedAt: localAt,
      shouldPushToCloud: params.isOwner,
    };
  }
  return { closedMonths: localNorm, closedMonthsUpdatedAt: localAt, shouldPushToCloud: false };
}

interface SyncHeaderOptions {
  remoteResetAt?: number;
  sharedResetAt?: number;
  userResetAt?: number;
  remoteClosedMonths?: string[];
  remoteClosedMonthsUpdatedAt?: number;
  isOwner?: boolean;
}

function resolveSyncHeaderState(prev: LocalDB, options?: SyncHeaderOptions) {
  let basePrev =
    options?.remoteResetAt && options.remoteResetAt > (prev.lastResetSeenAt || 0)
      ? applyCloudResetEpoch(prev, options.remoteResetAt, 'all')
      : prev;
  if (options?.sharedResetAt && options.sharedResetAt > (basePrev.lastResetSeenAt || 0)) {
    basePrev = applyCloudResetEpoch(basePrev, options.sharedResetAt, 'medicines');
  }
  if (options?.userResetAt && options.userResetAt > (basePrev.lastUserResetSeenAt || 0)) {
    basePrev = applyCloudResetEpoch(basePrev, options.userResetAt, 'account');
  }
  const mergedClosed =
    options?.remoteClosedMonthsUpdatedAt !== undefined
      ? mergeClosedMonthsLww({
          localMonths: basePrev.closedMonths,
          localUpdatedAt: basePrev.closedMonthsUpdatedAt || 0,
          remoteMonths: options.remoteClosedMonths,
          remoteUpdatedAt: options.remoteClosedMonthsUpdatedAt,
          isOwner: Boolean(options.isOwner),
        })
      : {
          closedMonths: basePrev.closedMonths,
          closedMonthsUpdatedAt: basePrev.closedMonthsUpdatedAt || 0,
          shouldPushToCloud: false,
        };
  const closedSet = new Set(mergedClosed.closedMonths);
  const isClosedIso = (iso?: string | null): boolean => {
    const b = bulanKeyDariIso(iso);
    return Boolean(b && closedSet.has(b));
  };
  return { basePrev, mergedClosed, isClosedIso };
}

/**
 * Stage 1 priority merge: commits catalog (`medicines` and `suppliers`) immediately
 * so Kasir and Stok become operational without advancing `lastSyncAt` ahead of Stage 2.
 */
export function mergeCatalogStage1(
  prev: LocalDB,
  remote: Pick<RemoteCollections, 'obat' | 'pemasok'>,
  pushed: Pick<PushedWatermarks, 'medicines' | 'suppliers'>,
  mappers: Pick<SyncEntityMappers, 'obatFromMap' | 'pemasokFromMap'>,
  options?: SyncHeaderOptions
): { nextDb: LocalDB; pulled: number } {
  const { basePrev, mergedClosed, isClosedIso } = resolveSyncHeaderState(prev, options);
  const cMed = clearPushedDirty(basePrev.medicines, pushed.medicines);
  const cSup = clearPushedDirty(basePrev.suppliers, pushed.suppliers);
  const mMed = mergeRemoteParentTable(cMed.rows, remote.obat, mappers.obatFromMap, isClosedIso);
  const mSup = mergeRemoteParentTable(cSup.rows, remote.pemasok, mappers.pemasokFromMap, isClosedIso);

  return {
    nextDb: {
      ...basePrev,
      medicines: mMed.rows,
      suppliers: mSup.rows,
      closedMonths: mergedClosed.closedMonths,
      closedMonthsUpdatedAt: mergedClosed.closedMonthsUpdatedAt,
      lastResetSeenAt: Math.max(
        basePrev.lastResetSeenAt || 0,
        options?.remoteResetAt || 0,
        options?.sharedResetAt || 0
      ),
      lastUserResetSeenAt: Math.max(
        basePrev.lastUserResetSeenAt || 0,
        options?.userResetAt || 0
      ),
    },
    pulled: mMed.pulled + mSup.pulled,
  };
}

/**
 * Pure LWW merge applied inside React functional state update (`setDbState(prev => ...)`),
 * preserving concurrent local edits and enforcing `closedMonths` locks.
 */
export function mergeSyncIntoState(
  prev: LocalDB,
  remote: RemoteCollections,
  pushed: PushedWatermarks,
  mappers: SyncEntityMappers,
  nowMs: number = Date.now(),
  options?: SyncHeaderOptions & {
    replaceHandledAt?: number;
  }
): { nextDb: LocalDB; pulled: number; stillDirty: boolean } {
  const { basePrev, mergedClosed, isClosedIso } = resolveSyncHeaderState(prev, options);

  const cMed = clearPushedDirty(basePrev.medicines, pushed.medicines);
  const cSale = clearPushedDirty(basePrev.sales, pushed.sales);
  const cPbf = clearPushedDirty(basePrev.purchases, pushed.purchases);
  const cKas = clearPushedDirty(basePrev.cashEntries, pushed.cashEntries);
  const cSup = clearPushedDirty(basePrev.suppliers, pushed.suppliers);
  const cSaleItem = clearPushedDirty(basePrev.saleItems, pushed.saleItems);
  const cPbfItem = clearPushedDirty(basePrev.purchaseItems, pushed.purchaseItems);

  const mMed = mergeRemoteParentTable(cMed.rows, remote.obat, mappers.obatFromMap, isClosedIso);
  const mSale = mergeRemoteParentTable(
    cSale.rows,
    remote.penjualan,
    mappers.penjualanFromMap,
    isClosedIso,
    (s) => s.createdAt
  );
  const mPbf = mergeRemoteParentTable(
    cPbf.rows,
    remote.pbf,
    mappers.pbfFromMap,
    isClosedIso,
    (p) => p.date
  );
  const mKas = mergeRemoteParentTable(
    cKas.rows,
    remote.kas,
    mappers.kasFromMap,
    isClosedIso,
    (k) => k.createdAt
  );
  const mSup = mergeRemoteParentTable(
    cSup.rows,
    remote.pemasok,
    mappers.pemasokFromMap,
    isClosedIso
  );

  const medsByRemote = new Map(mMed.rows.map((m) => [m.remoteId, m]));
  const medsByKey = new Map(
    mMed.rows
      .filter((m) => !m.terhapus)
      .map((m) => [
        `${m.name.trim().toLowerCase()}|${m.category.trim().toLowerCase()}|${m.unit.trim().toLowerCase()}`,
        m,
      ])
  );
  const salesByRemote = new Map(mSale.rows.map((s) => [s.remoteId, s]));
  const pbfByRemote = new Map(mPbf.rows.map((p) => [p.remoteId, p]));

  const cascadedSaleItems = cascadeTombstones(cSaleItem.rows, mSale.tombstoned, (it) => it.saleId);
  const cascadedPbfItems = cascadeTombstones(cPbfItem.rows, mPbf.tombstoned, (it) => it.purchaseId);

  const mSaleItems = mergeRemoteChildTable(cascadedSaleItems.items, remote.penjualan_item, (d, id) => {
    const parentSale = salesByRemote.get(String(d.saleRemoteId || ''));
    if (!parentSale || isClosedIso(parentSale.createdAt)) return null;
    const med =
      medsByRemote.get(String(d.medicineRemoteId || '')) ??
      medsByKey.get(
        `${String(d.medicineName || '').trim().toLowerCase()}|${String(d.category || '').trim().toLowerCase()}|${String(d.unit || '').trim().toLowerCase()}`
      );
    return mappers.itemJualFromMap(d, id, parentSale.id, med?.id ?? 0);
  });

  const mPbfItems = mergeRemoteChildTable(cascadedPbfItems.items, remote.pbf_item, (d, id) => {
    const parentPbf = pbfByRemote.get(String(d.purchaseRemoteId || ''));
    if (!parentPbf || isClosedIso(parentPbf.date)) return null;
    return mappers.itemPbfFromMap(d, id, parentPbf.id);
  });

  const pulled =
    mMed.pulled +
    mSale.pulled +
    mPbf.pulled +
    mKas.pulled +
    mSup.pulled +
    mSaleItems.pulled +
    mPbfItems.pulled;

  const stillDirty =
    cMed.stillDirty ||
    cSale.stillDirty ||
    cPbf.stillDirty ||
    cKas.stillDirty ||
    cSup.stillDirty ||
    cSaleItem.stillDirty ||
    cPbfItem.stillDirty ||
    mMed.stillDirty ||
    mSale.stillDirty ||
    mPbf.stillDirty ||
    mKas.stillDirty ||
    mSup.stillDirty ||
    mSaleItems.stillDirty ||
    mPbfItems.stillDirty ||
    cascadedSaleItems.anyCascaded ||
    cascadedPbfItems.anyCascaded;

  let maxRemoteUpdatedAt = 0;
  for (const docs of Object.values(remote)) {
    for (const d of docs) {
      const uAt = Number(d.data?.updatedAt) || 0;
      if (uAt > maxRemoteUpdatedAt) maxRemoteUpdatedAt = uAt;
    }
  }

  return {
    nextDb: {
      medicines: mMed.rows,
      sales: mSale.rows,
      saleItems: mSaleItems.items,
      cashEntries: mKas.rows,
      purchases: mPbf.rows,
      purchaseItems: mPbfItems.items,
      suppliers: mSup.rows,
      closedMonths: mergedClosed.closedMonths,
      closedMonthsUpdatedAt: mergedClosed.closedMonthsUpdatedAt,
      lastSyncAt: Math.max(nowMs, basePrev.lastSyncAt || 0, maxRemoteUpdatedAt),
      pendingCloudReplaceAt:
        options?.replaceHandledAt && basePrev.pendingCloudReplaceAt === options.replaceHandledAt
          ? 0
          : basePrev.pendingCloudReplaceAt || 0,
      lastResetSeenAt: Math.max(
        basePrev.lastResetSeenAt || 0,
        options?.remoteResetAt || 0,
        options?.sharedResetAt || 0
      ),
      lastUserResetSeenAt: Math.max(
        basePrev.lastUserResetSeenAt || 0,
        options?.userResetAt || 0
      ),
    },
    pulled,
    stillDirty,
  };
}

export interface AtomicStockDeduction {
  medicine: Medicine;
  qty: number;
}

export interface AtomicServerSnap {
  exists: boolean;
  data?: Record<string, any>;
}

export type AtomicStockResult =
  | {
      ok: true;
      updates: Array<{
        remoteId: string;
        stock: number;
        updatedAt: number;
        docData: Record<string, any>;
      }>;
    }
  | {
      ok: false;
      error: string;
      remoteId: string;
      serverStock: number;
    };

/**
 * Validates and computes new stock documents inside a Firestore checkout transaction
 * so concurrent cashiers never clobber each other's deductions or oversell stock.
 */
export function computeAtomicStockUpdates(
  deductions: readonly AtomicStockDeduction[],
  serverSnaps: readonly AtomicServerSnap[],
  nowMs: number,
  obatToMap: (m: Medicine) => Record<string, any>
): AtomicStockResult {
  const updates: Array<{
    remoteId: string;
    stock: number;
    updatedAt: number;
    docData: Record<string, any>;
  }> = [];

  for (let i = 0; i < deductions.length; i++) {
    const { medicine, qty } = deductions[i];
    const snap = serverSnaps[i];
    if (snap?.exists && snap.data) {
      if (snap.data.terhapus === true) {
        return {
          ok: false,
          error: `Obat ${medicine.name} sudah dihapus di server`,
          remoteId: medicine.remoteId,
          serverStock: 0,
        };
      }
      const serverStock = Math.max(0, Math.round(Number(snap.data.stock) || 0));
      if (serverStock < qty) {
        return {
          ok: false,
          error: `Stok ${medicine.name} di server tidak cukup (sisa ${serverStock})`,
          remoteId: medicine.remoteId,
          serverStock,
        };
      }
      const nextStock = serverStock - qty;
      const serverUpdatedAt = Number(snap.data.updatedAt) || 0;
      const nextUpdatedAt = Math.max(nowMs, serverUpdatedAt + 1);
      updates.push({
        remoteId: medicine.remoteId,
        stock: nextStock,
        updatedAt: nextUpdatedAt,
        docData: {
          ...snap.data,
          remoteId: medicine.remoteId,
          stock: nextStock,
          updatedAt: nextUpdatedAt,
        },
      });
    } else {
      if (medicine.stock < qty) {
        return {
          ok: false,
          error: `Stok ${medicine.name} tidak cukup (sisa ${medicine.stock})`,
          remoteId: medicine.remoteId,
          serverStock: medicine.stock,
        };
      }
      const nextStock = medicine.stock - qty;
      const nextUpdatedAt = Math.max(nowMs, (medicine.updatedAt || 0) + 1);
      const docData = obatToMap({
        ...medicine,
        stock: nextStock,
        updatedAt: nextUpdatedAt,
      });
      updates.push({
        remoteId: medicine.remoteId,
        stock: nextStock,
        updatedAt: nextUpdatedAt,
        docData,
      });
    }
  }

  return { ok: true, updates };
}

/**
 * Applies realtime medicine delta snapshots without disturbing newer local dirty edits
 * or triggering unnecessary state updates on self-echoed documents.
 */
export function mergeMedicineDeltaRows(
  prev: LocalDB,
  docs: readonly RemoteDocSnap[],
  obatFromMap: (m: Record<string, any>, localId: number) => Medicine | null
): LocalDB {
  if (docs.length === 0) return prev;
  let nextMeds: Medicine[] | null = null;
  let nextId = prev.medicines.reduce((max, x) => Math.max(max, x.id), 0) + 1;
  const idxByRemote = new Map<string, number>();
  prev.medicines.forEach((m, i) => {
    if (m.remoteId) idxByRemote.set(m.remoteId, i);
  });

  for (const d of docs) {
    const idx = idxByRemote.get(d.id);
    if (idx !== undefined) {
      const local = (nextMeds ?? prev.medicines)[idx];
      const remoteUpdatedAt = Number(d.data.updatedAt) || 0;
      const remoteTerhapus = d.data.terhapus === true;
      if (local.kotor && local.updatedAt >= remoteUpdatedAt) continue;
      if (!remoteMenang(remoteUpdatedAt, remoteTerhapus, local.updatedAt, local.terhapus)) {
        continue;
      }
      const parsed = obatFromMap(d.data, local.id);
      if (!parsed) continue;
      if (!nextMeds) nextMeds = [...prev.medicines];
      nextMeds[idx] = { ...parsed, kotor: false };
    } else if (d.data.terhapus !== true) {
      const parsed = obatFromMap(d.data, nextId);
      if (!parsed) continue;
      if (!nextMeds) nextMeds = [...prev.medicines];
      idxByRemote.set(d.id, nextMeds.length);
      nextMeds.push({ ...parsed, kotor: false });
      nextId++;
    }
  }

  if (!nextMeds) return prev;
  return { ...prev, medicines: nextMeds };
}

export interface ImportedMedicineInput {
  name: string;
  category: string;
  medicineType?: string;
  unit: string;
  buyPrice: number;
  sellPrice: number;
  wholesalePrice: number;
  stock: number;
  expiryDate: string | null;
  barcode: string | null;
}

/**
 * Computes an updated medicine row during bulk spreadsheet import, returning `null`
 * when every field already matches so unchanged rows are not dirtied or re-uploaded.
 */
export function buildUpdatedMedicineFromImport(
  existing: Medicine,
  item: ImportedMedicineInput,
  cleanBarcode: string | null,
  nowMs: number,
  lastSyncAt = 0
): Medicine | null {
  const nextName = item.name.trim();
  const nextCategory = item.category || existing.category;
  const nextType = item.medicineType?.trim() || existing.medicineType || '';
  const nextUnit = item.unit || existing.unit;
  const nextSell = item.sellPrice > 0 ? item.sellPrice : existing.sellPrice;
  const nextBuy = item.buyPrice > 0 ? item.buyPrice : existing.buyPrice;
  const nextWholesale =
    item.wholesalePrice > 0 ? item.wholesalePrice : existing.wholesalePrice;
  const nextStock = item.stock;
  const nextExpiry = item.expiryDate || existing.expiryDate;
  const nextBarcode = cleanBarcode || existing.barcode;

  if (
    !existing.terhapus &&
    existing.name === nextName &&
    existing.category === nextCategory &&
    (existing.medicineType || '') === nextType &&
    existing.unit === nextUnit &&
    existing.sellPrice === nextSell &&
    existing.buyPrice === nextBuy &&
    existing.wholesalePrice === nextWholesale &&
    existing.stock === nextStock &&
    (existing.expiryDate || null) === (nextExpiry || null) &&
    (existing.barcode || null) === (nextBarcode || null)
  ) {
    return null;
  }

  return {
    ...existing,
    name: nextName,
    category: nextCategory,
    medicineType: nextType,
    unit: nextUnit,
    sellPrice: nextSell,
    buyPrice: nextBuy,
    wholesalePrice: nextWholesale,
    stock: nextStock,
    expiryDate: nextExpiry,
    barcode: nextBarcode,
    terhapus: false,
    updatedAt: nextMonotonicTimestamp(nowMs, existing.updatedAt, lastSyncAt),
    kotor: true,
  };
}

/**
 * Closed months block normal sync pushes, except right after an Owner backup
 * restore (`pendingCloudReplaceAt > 0`) so historical records match the cloud.
 */
export function shouldPushRowForMonth(
  isClosed: boolean,
  pendingCloudReplaceAt = 0
): boolean {
  return !isClosed || pendingCloudReplaceAt > 0;
}

/**
 * Appends a completed sale (plus its items, cash entry, and stock updates) inside a React
 * functional state updater so local numeric IDs never collide with concurrent sync pulls.
 */
export function commitSaleIntoState(
  prev: LocalDB,
  sale: Sale,
  items: SaleItem[],
  cash: CashEntry,
  opts:
    | { mode: 'synced'; serverStocks: Map<string, { stock: number; updatedAt: number }> }
    | { mode: 'offline'; qtyByMed: Map<number, number>; nowMs: number }
): LocalDB {
  const saleId = prev.sales.reduce((max, x) => Math.max(max, x.id), 0) + 1;
  let nextItemId = prev.saleItems.reduce((max, x) => Math.max(max, x.id), 0) + 1;
  const nextCashId = prev.cashEntries.reduce((max, x) => Math.max(max, x.id), 0) + 1;

  const kotor = opts.mode === 'offline';
  const assignedSale: Sale = { ...sale, id: saleId, kotor };
  const assignedItems: SaleItem[] = items.map((it) => ({
    ...it,
    id: nextItemId++,
    saleId,
    kotor,
  }));
  const assignedCash: CashEntry = { ...cash, id: nextCashId, kotor };

  const medicines =
    opts.mode === 'synced'
      ? prev.medicines.map((m) => {
          const u = opts.serverStocks.get(m.remoteId);
          return u ? { ...m, stock: u.stock, updatedAt: u.updatedAt, kotor: false } : m;
        })
      : prev.medicines.map((m) => {
          const deduct = opts.qtyByMed.get(m.id);
          return deduct
            ? {
                ...m,
                stock: m.stock - deduct,
                updatedAt: nextMonotonicTimestamp(opts.nowMs, m.updatedAt, prev.lastSyncAt),
                kotor: true,
              }
            : m;
        });

  return {
    ...prev,
    medicines,
    sales: [assignedSale, ...prev.sales],
    saleItems: [...prev.saleItems, ...assignedItems],
    cashEntries: [assignedCash, ...prev.cashEntries],
  };
}
