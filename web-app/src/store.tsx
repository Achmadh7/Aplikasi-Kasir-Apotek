import React, { createContext, useContext, useEffect, useMemo, useState, useRef } from 'react';
import {
  Medicine,
  Sale,
  SaleItem,
  CashEntry,
  Purchase,
  PurchaseItem,
  Supplier,
  genRemoteId,
  nowIso,
  invoiceDateWIB,
  bulanKeyDariIso,
  bulanValid,
  bulanSelesai,
  assertInt32Range,
  isWithinInt32Range,
} from './types';
import {
  LocalDB,
  PushedWatermarks,
  applyCloudResetEpoch,
  buildUpdatedMedicineFromImport,
  commitSaleIntoState,
  computeDeltaSinceMs,
  computeRealtimeMedicineSinceMs,
  mergeCatalogStage1,
  mergeClosedMonthsLww,
  mergeMedicineDeltaRows,
  mergeSyncIntoState,
  nextMonotonicTimestamp,
  shouldPushRowForMonth,
} from './syncMerge';
import { parseAndValidateBackupJson } from './backup';
import {
  auth,
  onAuthStateChanged,
  logoutFirebase,
  User,
  FirestoreMapper,
  StockConflictError,
  commitAtomicSaleToCloud,
  subscribeMedicineDelta,
  fetchCollectionDocs,
  fetchCloudSyncMeta,
  pushBatchDocs,
  pushCloudClosedMonths,
  tombstoneCloudDocs,
  hasLegacyWebMigrationMarker,
  migrateLegacyUserWebData,
  resetAllCloudData,
  DEFAULT_AUTHORITY_EMAILS,
  AuthorityRole,
  fetchAuthorityConfig,
  saveAuthorityConfig,
  subscribeAuthorityConfig,
  clearAuthorityCache,
  isEmailAuthorized,
  normalizeEmail,
} from './firebase';
import { idbDel, idbDelMany, idbGet, idbGetMany, idbSetMany } from './idb';

export type SyncStatus = 'BELUM_MASUK' | 'PROSES' | 'BERHASIL' | 'GAGAL';

const STORAGE_KEY = 'apotek_lestari_web_db_v1';
const IDB_V2_PREFIX = 'apotek_lestari_web_db_v2';
const V2_PARTS = [
  'meta',
  'medicines',
  'sales',
  'saleItems',
  'cashEntries',
  'purchases',
  'purchaseItems',
  'suppliers',
] as const;
const storageKeyForUid = (uid?: string | null) =>
  uid ? `${STORAGE_KEY}_u_${uid}` : STORAGE_KEY;
const v2KeyForUid = (uid: string, part: (typeof V2_PARTS)[number]) =>
  `${IDB_V2_PREFIX}_u_${uid}_${part}`;
const allV2KeysForUid = (uid: string) => V2_PARTS.map((p) => v2KeyForUid(uid, p));

interface LocalDBMeta {
  closedMonths: string[];
  closedMonthsUpdatedAt: number;
  lastSyncAt: number;
  pendingCloudReplaceAt: number;
  lastResetSeenAt: number;
  lastUserResetSeenAt: number;
}

function extractMeta(db: LocalDB): LocalDBMeta {
  return {
    closedMonths: db.closedMonths,
    closedMonthsUpdatedAt: db.closedMonthsUpdatedAt || 0,
    lastSyncAt: db.lastSyncAt || 0,
    pendingCloudReplaceAt: db.pendingCloudReplaceAt || 0,
    lastResetSeenAt: db.lastResetSeenAt || 0,
    lastUserResetSeenAt: db.lastUserResetSeenAt || 0,
  };
}

function metaChanged(a: LocalDBMeta, b: LocalDBMeta): boolean {
  return (
    a.closedMonths !== b.closedMonths ||
    a.closedMonthsUpdatedAt !== b.closedMonthsUpdatedAt ||
    a.lastSyncAt !== b.lastSyncAt ||
    a.pendingCloudReplaceAt !== b.pendingCloudReplaceAt ||
    a.lastResetSeenAt !== b.lastResetSeenAt ||
    a.lastUserResetSeenAt !== b.lastUserResetSeenAt
  );
}

function diffIdbEntries(
  uid: string,
  prev: LocalDB | null,
  next: LocalDB
): Array<[string, unknown]> {
  const entries: Array<[string, unknown]> = [];
  const nextMeta = extractMeta(next);
  if (!prev || metaChanged(extractMeta(prev), nextMeta)) {
    entries.push([v2KeyForUid(uid, 'meta'), nextMeta]);
  }
  if (!prev || prev.medicines !== next.medicines) {
    entries.push([v2KeyForUid(uid, 'medicines'), next.medicines]);
  }
  if (!prev || prev.sales !== next.sales) {
    entries.push([v2KeyForUid(uid, 'sales'), next.sales]);
  }
  if (!prev || prev.saleItems !== next.saleItems) {
    entries.push([v2KeyForUid(uid, 'saleItems'), next.saleItems]);
  }
  if (!prev || prev.cashEntries !== next.cashEntries) {
    entries.push([v2KeyForUid(uid, 'cashEntries'), next.cashEntries]);
  }
  if (!prev || prev.purchases !== next.purchases) {
    entries.push([v2KeyForUid(uid, 'purchases'), next.purchases]);
  }
  if (!prev || prev.purchaseItems !== next.purchaseItems) {
    entries.push([v2KeyForUid(uid, 'purchaseItems'), next.purchaseItems]);
  }
  if (!prev || prev.suppliers !== next.suppliers) {
    entries.push([v2KeyForUid(uid, 'suppliers'), next.suppliers]);
  }
  return entries;
}

async function loadUserDbFromIdb(uid: string): Promise<LocalDB> {
  const keys = allV2KeysForUid(uid);
  const raw = await idbGetMany<any>(keys).catch(() => ({} as Record<string, any>));
  const meta = raw[v2KeyForUid(uid, 'meta')];
  if (meta && typeof meta === 'object') {
    return normalizeDB({
      ...meta,
      medicines: raw[v2KeyForUid(uid, 'medicines')],
      sales: raw[v2KeyForUid(uid, 'sales')],
      saleItems: raw[v2KeyForUid(uid, 'saleItems')],
      cashEntries: raw[v2KeyForUid(uid, 'cashEntries')],
      purchases: raw[v2KeyForUid(uid, 'purchases')],
      purchaseItems: raw[v2KeyForUid(uid, 'purchaseItems')],
      suppliers: raw[v2KeyForUid(uid, 'suppliers')],
    });
  }
  const legacy = await idbGet<LocalDB>(storageKeyForUid(uid)).catch(() => undefined);
  if (!legacy) return emptyDB();
  const migrated = normalizeDB(legacy);
  await idbSetMany(diffIdbEntries(uid, null, migrated)).catch(() => {});
  await idbDel(storageKeyForUid(uid)).catch(() => {});
  return migrated;
}

const emptyDB = (): LocalDB => ({
  medicines: [],
  sales: [],
  saleItems: [],
  cashEntries: [],
  purchases: [],
  purchaseItems: [],
  suppliers: [],
  closedMonths: [],
  closedMonthsUpdatedAt: 0,
  lastSyncAt: 0,
  pendingCloudReplaceAt: 0,
  lastResetSeenAt: 0,
  lastUserResetSeenAt: 0,
});

function normalizeDB(parsed: any): LocalDB {
  if (!parsed || typeof parsed !== 'object') return emptyDB();
  return {
    medicines: Array.isArray(parsed.medicines) ? parsed.medicines : [],
    sales: Array.isArray(parsed.sales) ? parsed.sales : [],
    saleItems: Array.isArray(parsed.saleItems) ? parsed.saleItems : [],
    cashEntries: Array.isArray(parsed.cashEntries) ? parsed.cashEntries : [],
    purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
    purchaseItems: Array.isArray(parsed.purchaseItems) ? parsed.purchaseItems : [],
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    closedMonths: Array.isArray(parsed.closedMonths) ? parsed.closedMonths : [],
    closedMonthsUpdatedAt: Number(parsed.closedMonthsUpdatedAt) || 0,
    lastSyncAt: Number(parsed.lastSyncAt) || 0,
    pendingCloudReplaceAt: Number(parsed.pendingCloudReplaceAt) || 0,
    lastResetSeenAt: Number(parsed.lastResetSeenAt) || 0,
    lastUserResetSeenAt: Number(parsed.lastUserResetSeenAt) || 0,
  };
}

interface StoreContextType {
  medicines: Medicine[];
  sales: Sale[];
  saleItems: SaleItem[];
  cashEntries: CashEntry[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  suppliers: Supplier[];
  closedMonths: string[];
  user: User | null;
  authLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  authorityEmails: string[];
  ownerEmails: string[];
  currentRole: AuthorityRole;
  addAuthorityEmail: (email: string, role?: AuthorityRole) => Promise<void>;
  setAuthorityRole: (email: string, role: AuthorityRole) => Promise<void>;
  removeAuthorityEmail: (email: string) => Promise<void>;
  syncStatus: SyncStatus;
  syncSilent: boolean;
  lastSyncAt: number;
  syncMessage: string | null;
  autoSync: boolean;
  setAutoSync: (enabled: boolean) => void;
  syncNow: (silent?: boolean, overrideUser?: User | null, forceFull?: boolean) => Promise<void>;
  saveMedicine: (
    med: Omit<Medicine, 'id' | 'remoteId' | 'updatedAt' | 'terhapus' | 'createdAt' | 'kotor'>,
    editId?: number
  ) => void;
  deleteMedicine: (id: number) => void;
  bulkImportMedicines: (
    rows: Array<{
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
    }>
  ) => { inserted: number; updated: number; skipped: number };
  createSale: (
    cart: Array<{ medicineId: number; qty: number; useWholesale: boolean }>,
    paymentMethod: 'Tunai' | 'QRIS' | 'Transfer',
    amountPaid: number
  ) => Promise<{ sale: Sale; items: SaleItem[] }>;
  createCashEntry: (
    type: 'in' | 'out',
    category: string,
    description: string,
    amount: number,
    createdAt?: string
  ) => void;
  deleteCashEntry: (id: number) => void;
  createPurchase: (args: {
    pbfName: string;
    invoiceNo: string;
    date: string;
    ppn: number;
    paymentType: 'CASH' | 'KREDIT';
    dueDate: string;
    items: Array<{ medicineName: string; qty: number; unit: string; buyPrice: number }>;
  }) => void;
  updatePurchase: (
    id: number,
    args: {
      pbfName: string;
      invoiceNo: string;
      date: string;
      ppn: number;
      paymentType: 'CASH' | 'KREDIT';
      dueDate: string;
      items: Array<{ medicineName: string; qty: number; unit: string; buyPrice: number }>;
    }
  ) => void;
  markPurchasePaid: (id: number) => void;
  deletePurchase: (id: number) => void;
  saveSupplier: (name: string, contact: string, editId?: number) => void;
  deleteSupplier: (id: number) => void;
  tutupBulan: (bulan: string) => void;
  bukaBulan: (bulan: string) => void;
  bulanTerkunci: (bulan: string | null) => boolean;
  exportBackupJson: () => string;
  importBackupJson: (jsonStr: string) => string;
  resetAllData: () => Promise<void>;
  logoutAndClear: () => Promise<void>;
}

const StoreContext = createContext<StoreContextType | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dbState, setDbState] = useState<LocalDB>(() => emptyDB());
  const [idbReady, setIdbReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authorityEmails, setAuthorityEmails] = useState<string[]>(DEFAULT_AUTHORITY_EMAILS);
  const [ownerEmails, setOwnerEmails] = useState<string[]>(DEFAULT_AUTHORITY_EMAILS);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('BELUM_MASUK');
  const [syncSilent, setSyncSilent] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [autoSync, setAutoSyncState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('apotek_lestari_auto_sync');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const dbRef = useRef(dbState);
  dbRef.current = dbState;
  const persistedDbRef = useRef<LocalDB | null>(null);
  const syncingRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const resyncStreakRef = useRef(0);
  const autoSyncTimerRef = useRef<number | null>(null);
  const resyncTimerRef = useRef<number | null>(null);
  const idbSaveTimerRef = useRef<number | null>(null);
  const dirtyIdbRef = useRef(false);
  const lastPullAttemptRef = useRef(0);
  const autoSyncRef = useRef(autoSync);
  autoSyncRef.current = autoSync;
  const initialSyncedUidRef = useRef<string | null>(null);
  const activeCacheUidRef = useRef<string | null>(null);
  const syncNowRef = useRef<
    (silent?: boolean, overrideUser?: User | null, forceFull?: boolean) => Promise<void>
  >(async () => {});

  const setAutoSync = (enabled: boolean) => {
    setAutoSyncState(enabled);
    autoSyncRef.current = enabled;
    try {
      localStorage.setItem('apotek_lestari_auto_sync', String(enabled));
    } catch {
      // ignore storage quota/privacy mode errors
    }
    if (enabled && auth.currentUser) {
      void syncNowRef.current(true, auth.currentUser);
    }
  };

  useEffect(() => {
    return () => {
      if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
      if (resyncTimerRef.current) window.clearTimeout(resyncTimerRef.current);
    };
  }, []);

  const clearSyncTimersAndMemory = (deletePersistentCache: boolean) => {
    dirtyIdbRef.current = false;
    resyncStreakRef.current = 0;
    if (idbSaveTimerRef.current) {
      window.clearTimeout(idbSaveTimerRef.current);
      idbSaveTimerRef.current = null;
    }
    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
    if (resyncTimerRef.current) {
      window.clearTimeout(resyncTimerRef.current);
      resyncTimerRef.current = null;
    }
    const clean = emptyDB();
    dbRef.current = clean;
    persistedDbRef.current = null;
    setDbState(clean);
    clearAuthorityCache();
    if (!deletePersistentCache) return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const persistDiffToIdb = async (uid: string, nextDb: LocalDB) => {
    const entries = diffIdbEntries(uid, persistedDbRef.current, nextDb);
    persistedDbRef.current = nextDb;
    if (entries.length > 0) {
      await idbSetMany(entries);
    }
  };

  const wipeLocalSessionData = async (uid?: string | null) => {
    const targetUid = uid ?? activeCacheUidRef.current;
    activeCacheUidRef.current = null;
    setIdbReady(false);
    clearSyncTimersAndMemory(true);
    const delKeys = [STORAGE_KEY];
    if (targetUid) {
      delKeys.push(storageKeyForUid(targetUid), ...allV2KeysForUid(targetUid));
    }
    await idbDelMany(delKeys).catch(() => {});
  };

  const clearInMemorySessionKeepCache = async () => {
    const flushUid = activeCacheUidRef.current || auth.currentUser?.uid || user?.uid;
    activeCacheUidRef.current = null;
    setUser(null);
    setIdbReady(false);
    if (dirtyIdbRef.current && flushUid) {
      await persistDiffToIdb(flushUid, dbRef.current).catch(() => {});
    }
    clearSyncTimersAndMemory(false);
  };

  useEffect(() => {
    if (!idbReady || !user) return;
    if (persistedDbRef.current === dbState) return;
    dirtyIdbRef.current = true;
    const uid = user.uid;
    if (idbSaveTimerRef.current) window.clearTimeout(idbSaveTimerRef.current);
    idbSaveTimerRef.current = window.setTimeout(() => {
      idbSaveTimerRef.current = null;
      dirtyIdbRef.current = false;
      persistDiffToIdb(uid, dbRef.current).catch((e) => {
        console.error('Failed saving IndexedDB', e);
      });
    }, 200);
  }, [dbState, idbReady, user]);

  useEffect(() => {
    const flushIdb = () => {
      const uid = activeCacheUidRef.current || auth.currentUser?.uid;
      if (!dirtyIdbRef.current || !uid) return;
      dirtyIdbRef.current = false;
      if (idbSaveTimerRef.current) {
        window.clearTimeout(idbSaveTimerRef.current);
        idbSaveTimerRef.current = null;
      }
      void persistDiffToIdb(uid, dbRef.current).catch(() => {});
    };
    window.addEventListener('pagehide', flushIdb);
    window.addEventListener('beforeunload', flushIdb);
    return () => {
      window.removeEventListener('pagehide', flushIdb);
      window.removeEventListener('beforeunload', flushIdb);
      if (idbSaveTimerRef.current) window.clearTimeout(idbSaveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!active) return;
      if (!u) {
        setUser(null);
        setAuthLoading(false);
        setSyncStatus('BELUM_MASUK');
        await clearInMemorySessionKeepCache();
        return;
      }
      setAuthLoading(true);
      setIdbReady(false);
      const cfg = await fetchAuthorityConfig(true);
      if (!active) return;
      if (!isEmailAuthorized(u.email, cfg.emails, cfg.ownerEmails)) {
        await wipeLocalSessionData(u.uid);
        await logoutFirebase().catch(() => {});
        if (!active) return;
        setUser(null);
        setAuthLoading(false);
        setSyncStatus('BELUM_MASUK');
        setAuthError(
          `Akses ditolak: email ${u.email || '(tanpa email)'} tidak terdaftar di kolom Authority.`
        );
        return;
      }
      const nextDb = await loadUserDbFromIdb(u.uid);
      if (!active) return;
      dbRef.current = nextDb;
      persistedDbRef.current = nextDb;
      setDbState(nextDb);
      activeCacheUidRef.current = u.uid;
      setAuthError(null);
      setAuthorityEmails(Array.from(new Set([...cfg.emails, ...cfg.ownerEmails])));
      setOwnerEmails(cfg.ownerEmails);
      setUser(u);
      setIdbReady(true);
      setAuthLoading(false);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Wait for both auth and IndexedDB load before initial delta sync so lastSyncAt is intact
  useEffect(() => {
    if (!user) {
      initialSyncedUidRef.current = null;
      return;
    }
    if (!idbReady) return;
    if (initialSyncedUidRef.current === user.uid) return;
    initialSyncedUidRef.current = user.uid;
    void syncNowRef.current(false, user, false);
  }, [user, idbReady]);

  // Realtime delta listener on web_obat so concurrent cashiers see stock changes in <1s
  useEffect(() => {
    if (!user || !idbReady || !autoSync) return;
    const sinceMs = computeRealtimeMedicineSinceMs(Date.now(), dbRef.current.lastSyncAt);
    const unsub = subscribeMedicineDelta(
      sinceMs,
      (docs) => {
        setDbState((prev) => mergeMedicineDeltaRows(prev, docs, FirestoreMapper.obatFromMap));
      },
      (err) => {
        console.warn('Realtime obat delta listener warning:', err);
      }
    );
    return () => unsub();
  }, [user, idbReady, autoSync]);

  // Auto-logout immediately when the signed-in email is removed from Authority
  useEffect(() => {
    if (!user) return;
    let active = true;
    const unsub = subscribeAuthorityConfig((cfg) => {
      if (!active) return;
      setAuthorityEmails(Array.from(new Set([...cfg.emails, ...cfg.ownerEmails])));
      setOwnerEmails(cfg.ownerEmails);
      if (!isEmailAuthorized(user.email, cfg.emails, cfg.ownerEmails)) {
        setAuthError(
          `Akses dicabut: email ${user.email || '(tanpa email)'} telah dihapus dari kolom Authority.`
        );
        void wipeLocalSessionData(user.uid).finally(() => {
          void logoutFirebase().catch(() => {});
        });
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [user]);

  const currentRole: AuthorityRole =
    user && ownerEmails.includes(normalizeEmail(user.email)) ? 'owner' : 'kasir';

  const addAuthorityEmail = async (email: string, role: AuthorityRole = 'kasir') => {
    const clean = normalizeEmail(email);
    if (!clean || !clean.includes('@')) {
      throw new Error('Format email tidak valid.');
    }
    if (authorityEmails.includes(clean)) {
      throw new Error('Email sudah terdaftar di kolom Authority.');
    }
    const nextOwners = role === 'owner' ? [...ownerEmails, clean] : ownerEmails;
    const saved = await saveAuthorityConfig([...authorityEmails, clean], nextOwners);
    setAuthorityEmails(saved.emails);
    setOwnerEmails(saved.ownerEmails);
  };

  const setAuthorityRole = async (email: string, role: AuthorityRole) => {
    const clean = normalizeEmail(email);
    if (!authorityEmails.includes(clean) && !ownerEmails.includes(clean)) {
      throw new Error('Email tidak ditemukan di kolom Authority.');
    }
    const nextOwners =
      role === 'owner'
        ? [...ownerEmails, clean]
        : ownerEmails.filter((e) => e !== clean);
    if (nextOwners.length === 0) {
      throw new Error('Minimal harus tersisa 1 akun dengan role Owner.');
    }
    const saved = await saveAuthorityConfig(authorityEmails, nextOwners);
    setAuthorityEmails(saved.emails);
    setOwnerEmails(saved.ownerEmails);
  };

  const removeAuthorityEmail = async (email: string) => {
    const clean = normalizeEmail(email);
    const nextEmails = authorityEmails.filter((e) => e !== clean);
    if (nextEmails.length === 0) {
      throw new Error('Minimal harus tersisa 1 email di kolom Authority.');
    }
    const nextOwners = ownerEmails.filter((e) => e !== clean);
    if (nextOwners.length === 0) {
      throw new Error('Minimal harus tersisa 1 akun dengan role Owner.');
    }
    const saved = await saveAuthorityConfig(nextEmails, nextOwners);
    setAuthorityEmails(saved.emails);
    setOwnerEmails(saved.ownerEmails);
    if (user && normalizeEmail(user.email) === clean) {
      await logoutFirebase();
    }
  };

  const bulanTerkunci = (bulan: string | null): boolean => {
    if (!bulan) return false;
    return dbRef.current.closedMonths.includes(bulan);
  };

  // Two-way Last-Write-Wins Sync matching OnlineSync.kt
  const syncNow = async (
    silent = false,
    overrideUser?: User | null,
    forceFull = false
  ) => {
    const activeUser = overrideUser !== undefined ? overrideUser : (user ?? auth.currentUser);
    if (!activeUser) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncSilent(silent);
      setSyncMessage('Offline, menunggu koneksi internet');
      if (!silent) {
        setSyncStatus('GAGAL');
      }
      return;
    }
    if (syncingRef.current) {
      pendingSyncRef.current = true;
      return;
    }
    syncingRef.current = true;
    pendingSyncRef.current = false;
    lastPullAttemptRef.current = Date.now();
    setSyncSilent(silent);
    setSyncStatus('PROSES');
    if (!silent) setSyncMessage(null);

    try {
      const uid = activeUser.uid;
      const rawSnap = dbRef.current;
      let pushed = 0;

      const {
        sharedResetAt,
        closedMonths: remoteClosedMonths,
        closedMonthsUpdatedAt: remoteClosedMonthsUpdatedAt,
      } = await fetchCloudSyncMeta();
      const snap = applyCloudResetEpoch(rawSnap, sharedResetAt, 'all');
      const closedMerge = mergeClosedMonthsLww({
        localMonths: snap.closedMonths,
        localUpdatedAt: snap.closedMonthsUpdatedAt || 0,
        remoteMonths: remoteClosedMonths,
        remoteUpdatedAt: remoteClosedMonthsUpdatedAt,
        isOwner: currentRole === 'owner',
      });
      const activeClosedUpdatedAt =
        closedMerge.shouldPushToCloud && !closedMerge.closedMonthsUpdatedAt
          ? nextMonotonicTimestamp(Date.now(), 0, snap.lastSyncAt)
          : closedMerge.closedMonthsUpdatedAt;

      const legacyFlagKey = `apotek_lestari_migrated_shared_v2_${uid}`;
      let alreadyMigrated = false;
      try {
        alreadyMigrated = localStorage.getItem(legacyFlagKey) === '1';
      } catch {
        alreadyMigrated = false;
      }
      if (!alreadyMigrated) {
        alreadyMigrated = await hasLegacyWebMigrationMarker(uid);
        if (alreadyMigrated) {
          try {
            localStorage.setItem(legacyFlagKey, '1');
          } catch {
            // ignore storage errors
          }
        }
      }

      const sharedSinceMs = computeDeltaSinceMs({
        lastSyncAt: snap.lastSyncAt,
        alreadyMigrated,
        pendingCloudReplaceAt: snap.pendingCloudReplaceAt || 0,
        remoteResetAt: sharedResetAt,
        lastResetSeenAt: rawSnap.lastResetSeenAt || 0,
        forceFull,
      });

      const pushedWatermarks: PushedWatermarks = {
        medicines: new Map(),
        sales: new Map(),
        purchases: new Map(),
        cashEntries: new Map(),
        suppliers: new Map(),
        saleItems: new Map(),
        purchaseItems: new Map(),
      };

      const remoteUpdatedMap = (docs: Array<{ id: string; data: Record<string, any> }>) => {
        const m = new Map<string, number>();
        docs.forEach((d) => m.set(d.id, Number(d.data.updatedAt) || 0));
        return m;
      };

      const pushTable = async <T extends { remoteId: string; updatedAt: number; kotor?: boolean }>(
        rows: T[],
        colName: string,
        remoteUpdated: Map<string, number>,
        watermark: Map<string, number>,
        toMap: (row: T) => Record<string, any>,
        canPush: (row: T) => boolean = () => true
      ) => {
        const toPush: Array<{ remoteId: string; data: Record<string, any> }> = [];
        const marked: Array<[string, number]> = [];
        for (const e of rows) {
          if (!e.kotor) continue;
          if (!e.remoteId || !canPush(e)) {
            // Unpushable rows (e.g. closed-month backup items) clear `kotor` locally without uploading
            if (e.remoteId) marked.push([e.remoteId, e.updatedAt]);
            continue;
          }
          if ((remoteUpdated.get(e.remoteId) || 0) <= e.updatedAt) {
            toPush.push({ remoteId: e.remoteId, data: toMap(e) });
          }
          marked.push([e.remoteId, e.updatedAt]);
        }
        if (toPush.length > 0) {
          await pushBatchDocs(colName, toPush);
          pushed += toPush.length;
        }
        for (const [rid, uAt] of marked) {
          watermark.set(rid, uAt);
        }
      };

      const closedSet = new Set(closedMerge.closedMonths);
      const isClosedMonth = (iso?: string | null) => {
        const b = bulanKeyDariIso(iso);
        return Boolean(b && closedSet.has(b));
      };
      const replaceAt = currentRole === 'owner' ? snap.pendingCloudReplaceAt || 0 : 0;

      // Stage 1 (Operational Priority): pull & apply catalog (`obat`, `pemasok`) immediately so
      // Kasir and Stok become interactive right away without advancing `lastSyncAt` ahead of Stage 2.
      const [remObat, remPemasok] = await Promise.all([
        fetchCollectionDocs('obat', sharedSinceMs),
        fetchCollectionDocs('pemasok', sharedSinceMs),
      ]);
      if (activeCacheUidRef.current !== uid) return;

      await pushTable(snap.medicines, 'obat', remoteUpdatedMap(remObat), pushedWatermarks.medicines, FirestoreMapper.obatToMap);
      await pushTable(snap.suppliers, 'pemasok', remoteUpdatedMap(remPemasok), pushedWatermarks.suppliers, FirestoreMapper.pemasokToMap);

      const stageHeaderOpts = {
        remoteResetAt: sharedResetAt,
        remoteClosedMonths: closedMerge.shouldPushToCloud
          ? closedMerge.closedMonths
          : remoteClosedMonths,
        remoteClosedMonthsUpdatedAt: closedMerge.shouldPushToCloud
          ? activeClosedUpdatedAt
          : remoteClosedMonthsUpdatedAt,
        isOwner: currentRole === 'owner',
      };
      if (activeCacheUidRef.current !== uid) return;
      const stage1Base = dbRef.current;
      const stage1Res = mergeCatalogStage1(
        stage1Base,
        { obat: remObat, pemasok: remPemasok },
        pushedWatermarks,
        FirestoreMapper,
        stageHeaderOpts
      );
      setDbState((prev) =>
        prev === stage1Base
          ? stage1Res.nextDb
          : mergeCatalogStage1(
              prev,
              { obat: remObat, pemasok: remPemasok },
              pushedWatermarks,
              FirestoreMapper,
              stageHeaderOpts
            ).nextDb
      );
      await persistDiffToIdb(uid, stage1Res.nextDb).catch(() => {});

      // Stage 2 (Ledger & History): pull transactions/items in parallel and advance `lastSyncAt`.
      const [remJual, remPbf, remKas, remItemJual, remItemPbf] = await Promise.all([
        fetchCollectionDocs('penjualan', sharedSinceMs),
        fetchCollectionDocs('pbf', sharedSinceMs),
        fetchCollectionDocs('kas', sharedSinceMs),
        fetchCollectionDocs('penjualan_item', sharedSinceMs),
        fetchCollectionDocs('pbf_item', sharedSinceMs),
      ]);

      if (!alreadyMigrated) {
        const migratedCount = await migrateLegacyUserWebData(
          uid,
          {
            obat: remObat,
            penjualan: remJual,
            penjualan_item: remItemJual,
            kas: remKas,
            pbf: remPbf,
            pbf_item: remItemPbf,
            pemasok: remPemasok,
          },
          currentRole === 'owner'
        );
        pushed += migratedCount;
        try {
          localStorage.setItem(legacyFlagKey, '1');
        } catch {
          // ignore storage errors
        }
      }

      const txSnap = applyCloudResetEpoch(dbRef.current, sharedResetAt, 'all');
      const saleMonthByRemote = new Map(txSnap.sales.map((s) => [s.remoteId, s.createdAt]));
      const pbfMonthByRemote = new Map(txSnap.purchases.map((p) => [p.remoteId, p.date]));
      const canPushMonth = (iso?: string | null) =>
        shouldPushRowForMonth(isClosedMonth(iso), replaceAt);

      // Push parents before children; skip closed months unless restoring.
      await pushTable(txSnap.sales, 'penjualan', remoteUpdatedMap(remJual), pushedWatermarks.sales, FirestoreMapper.penjualanToMap, (e) => canPushMonth(e.createdAt));
      await pushTable(txSnap.purchases, 'pbf', remoteUpdatedMap(remPbf), pushedWatermarks.purchases, FirestoreMapper.pbfToMap, (e) => canPushMonth(e.date));
      await pushTable(txSnap.cashEntries, 'kas', remoteUpdatedMap(remKas), pushedWatermarks.cashEntries, FirestoreMapper.kasToMap, (e) => canPushMonth(e.createdAt));
      await pushTable(
        txSnap.saleItems,
        'penjualan_item',
        remoteUpdatedMap(remItemJual),
        pushedWatermarks.saleItems,
        FirestoreMapper.itemJualToMap,
        (e) => Boolean(e.saleRemoteId) && canPushMonth(saleMonthByRemote.get(e.saleRemoteId))
      );
      await pushTable(
        txSnap.purchaseItems,
        'pbf_item',
        remoteUpdatedMap(remItemPbf),
        pushedWatermarks.purchaseItems,
        FirestoreMapper.itemPbfToMap,
        (e) => Boolean(e.purchaseRemoteId) && canPushMonth(pbfMonthByRemote.get(e.purchaseRemoteId))
      );

      // After a local backup restore (Owner-only), tombstone older remote docs missing from backup
      if (replaceAt > 0) {
        const replacePairs: Array<[string, Array<{ id: string; data: Record<string, any> }>, Array<{ remoteId: string; terhapus: boolean }>]> = [
          ['obat', remObat, txSnap.medicines],
          ['penjualan', remJual, txSnap.sales],
          ['pbf', remPbf, txSnap.purchases],
          ['kas', remKas, txSnap.cashEntries],
          ['pemasok', remPemasok, txSnap.suppliers],
          ['penjualan_item', remItemJual, txSnap.saleItems],
          ['pbf_item', remItemPbf, txSnap.purchaseItems],
        ];
        for (const [colName, remDocs, localRows] of replacePairs) {
          const keepSet = new Set(localRows.filter((x) => !x.terhapus && x.remoteId).map((x) => x.remoteId));
          const staleDocs = remDocs.filter(
            (d) => !keepSet.has(d.id) && d.data?.terhapus !== true && (Number(d.data?.updatedAt) || 0) <= replaceAt
          );
          if (staleDocs.length > 0) {
            await tombstoneCloudDocs(colName, staleDocs, replaceAt);
            pushed += staleDocs.length;
            for (const d of staleDocs) {
              d.data = { ...d.data, terhapus: true, updatedAt: replaceAt };
            }
          }
        }
      }

      if (closedMerge.shouldPushToCloud) {
        await pushCloudClosedMonths(closedMerge.closedMonths, activeClosedUpdatedAt);
      }

      // Pull & merge atomically against live React state without clobbering mid-sync mutations
      const remoteBundle = {
        obat: remObat,
        penjualan: remJual,
        pbf: remPbf,
        kas: remKas,
        pemasok: remPemasok,
        penjualan_item: remItemJual,
        pbf_item: remItemPbf,
      };
      const nowMs = Date.now();
      const mergeOpts = {
        ...stageHeaderOpts,
        replaceHandledAt: replaceAt,
      };
      if (activeCacheUidRef.current !== uid) return;
      const stage2Base = dbRef.current;
      const stage2Result = mergeSyncIntoState(
        stage2Base,
        remoteBundle,
        pushedWatermarks,
        FirestoreMapper,
        nowMs,
        mergeOpts
      );
      setDbState((prev) =>
        prev === stage2Base
          ? stage2Result.nextDb
          : mergeSyncIntoState(prev, remoteBundle, pushedWatermarks, FirestoreMapper, nowMs, mergeOpts).nextDb
      );
      // Persist synced state & lastSyncAt immediately so fast refreshes never lose the delta cursor
      await persistDiffToIdb(uid, stage2Result.nextDb).catch(() => {});
      if (stage2Result.stillDirty) {
        if (pushed > 0 || resyncStreakRef.current < 2) {
          resyncStreakRef.current = pushed > 0 ? 0 : resyncStreakRef.current + 1;
          pendingSyncRef.current = true;
        }
      } else {
        resyncStreakRef.current = 0;
      }
      setSyncStatus('BERHASIL');
      if (!silent) {
        setSyncMessage(`Tersinkron (↑${pushed} ↓${stage1Res.pulled + stage2Result.pulled})`);
      }
    } catch (e: any) {
      console.error('Sync error:', e);
      setSyncStatus('GAGAL');
      setSyncMessage(e?.message || 'Sinkronisasi gagal');
    } finally {
      syncingRef.current = false;
      if (pendingSyncRef.current && autoSyncRef.current && auth.currentUser) {
        pendingSyncRef.current = false;
        if (resyncTimerRef.current) window.clearTimeout(resyncTimerRef.current);
        resyncTimerRef.current = window.setTimeout(() => {
          resyncTimerRef.current = null;
          void syncNowRef.current(true, auth.currentUser);
        }, 250);
      }
    }
  };
  syncNowRef.current = syncNow;

  useEffect(() => {
    const VISIBILITY_COOLDOWN_MS = 300_000;
    const onOnline = () => {
      if (!autoSyncRef.current || !auth.currentUser) return;
      void syncNowRef.current(true, auth.currentUser);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (!autoSyncRef.current || !auth.currentUser || !navigator.onLine) return;
      if (Date.now() - lastPullAttemptRef.current < VISIBILITY_COOLDOWN_MS) return;
      void syncNowRef.current(true, auth.currentUser);
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const queueAutoSync = () => {
    if (!auth.currentUser || !autoSyncRef.current) return;
    if (syncingRef.current) {
      pendingSyncRef.current = true;
      return;
    }
    if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null;
      void syncNowRef.current(true, auth.currentUser);
    }, 1200);
  };

  const saveMedicine: StoreContextType['saveMedicine'] = (med, editId) => {
    if (!med.name.trim()) throw new Error('Nama obat tidak boleh kosong');
    if (med.stock < 0 || med.buyPrice < 0 || med.sellPrice < 0 || med.wholesalePrice < 0)
      throw new Error('Stok / Harga tidak boleh negatif');
    assertInt32Range(med.stock, 'Stok');
    assertInt32Range(med.buyPrice, 'Harga beli');
    assertInt32Range(med.sellPrice, 'Harga jual');
    assertInt32Range(med.wholesalePrice, 'Harga grosir');

    const bc = med.barcode?.trim() || null;
    if (bc) {
      const dup = dbRef.current.medicines.find(
        (m) => !m.terhapus && m.id !== editId && m.barcode?.toLowerCase() === bc.toLowerCase()
      );
      if (dup) throw new Error(`Barcode ${bc} sudah dipakai untuk ${dup.name}`);
    }
    const now = Date.now();

    setDbState((prev) => {
      if (editId !== undefined) {
        return {
          ...prev,
          medicines: prev.medicines.map((m) =>
            m.id === editId
              ? {
                  ...m,
                  ...med,
                  name: med.name.trim(),
                  medicineType: (med.medicineType || '').trim(),
                  barcode: bc,
                  updatedAt: nextMonotonicTimestamp(now, m.updatedAt, prev.lastSyncAt),
                  kotor: true,
                }
              : m
          ),
        };
      } else {
        const nextId = prev.medicines.reduce((max, x) => Math.max(max, x.id), 0) + 1;
        const newMed: Medicine = {
          id: nextId,
          remoteId: genRemoteId('obat'),
          updatedAt: nextMonotonicTimestamp(now, 0, prev.lastSyncAt),
          terhapus: false,
          kotor: true,
          name: med.name.trim(),
          category: med.category || 'Umum',
          medicineType: (med.medicineType || '').trim(),
          unit: med.unit || 'Strip',
          buyPrice: med.buyPrice || 0,
          sellPrice: med.sellPrice,
          wholesalePrice: med.wholesalePrice || 0,
          stock: med.stock || 0,
          expiryDate: med.expiryDate || null,
          barcode: bc,
          createdAt: nowIso(),
        };
        return { ...prev, medicines: [...prev.medicines, newMed] };
      }
    });
    queueAutoSync();
  };

  const deleteMedicine = (id: number) => {
    const now = Date.now();
    setDbState((prev) => ({
      ...prev,
      medicines: prev.medicines.map((m) =>
        m.id === id
          ? {
              ...m,
              terhapus: true,
              updatedAt: nextMonotonicTimestamp(now, m.updatedAt, prev.lastSyncAt),
              kotor: true,
            }
          : m
      ),
    }));
    queueAutoSync();
  };

  const bulkImportMedicines: StoreContextType['bulkImportMedicines'] = (rows) => {
    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    const now = Date.now();
    const lastSyncAt = dbRef.current.lastSyncAt || 0;
    const curMeds = [...dbRef.current.medicines];
    let nextId = curMeds.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    const byBarcode = new Map<string, number>();
    const byKey = new Map<string, number>();
    const keyOf = (name: string, cat: string, unit: string) =>
      `${name.trim().toLowerCase()}|${(cat || 'Umum').toLowerCase()}|${(unit || 'Strip').toLowerCase()}`;
    curMeds.forEach((m, idx) => {
      if (m.barcode) {
        const bk = m.barcode.toLowerCase();
        if (!byBarcode.has(bk)) byBarcode.set(bk, idx);
      }
      const k = keyOf(m.name, m.category, m.unit);
      if (!byKey.has(k)) byKey.set(k, idx);
    });

    for (const item of rows) {
      if (
        !item.name?.trim() ||
        !isWithinInt32Range(item.sellPrice) ||
        !isWithinInt32Range(item.stock) ||
        !isWithinInt32Range(item.buyPrice) ||
        !isWithinInt32Range(item.wholesalePrice || 0)
      ) {
        skipped++;
        continue;
      }
      const bc = item.barcode?.trim() || null;
      const itemKey = keyOf(item.name, item.category || 'Umum', item.unit || 'Strip');
      const existingIdx = bc
        ? (byBarcode.get(bc.toLowerCase()) ?? -1)
        : (byKey.get(itemKey) ?? -1);

      if (existingIdx >= 0) {
        const existing = curMeds[existingIdx];
        const nextMed = buildUpdatedMedicineFromImport(existing, item, bc, now, lastSyncAt);
        if (!nextMed) {
          skipped++;
          continue;
        }
        curMeds[existingIdx] = nextMed;
        if (bc) byBarcode.set(bc.toLowerCase(), existingIdx);
        byKey.set(keyOf(nextMed.name, nextMed.category, nextMed.unit), existingIdx);
        updated++;
      } else {
        const newIdx = curMeds.length;
        curMeds.push({
          id: nextId++,
          remoteId: genRemoteId('obat'),
          updatedAt: nextMonotonicTimestamp(now, 0, lastSyncAt),
          terhapus: false,
          kotor: true,
          name: item.name.trim(),
          category: item.category || 'Umum',
          medicineType: (item.medicineType || '').trim(),
          unit: item.unit || 'Strip',
          buyPrice: item.buyPrice || 0,
          sellPrice: item.sellPrice,
          wholesalePrice: item.wholesalePrice || 0,
          stock: item.stock || 0,
          expiryDate: item.expiryDate || null,
          barcode: bc,
          createdAt: nowIso(),
        });
        if (bc) byBarcode.set(bc.toLowerCase(), newIdx);
        byKey.set(itemKey, newIdx);
        inserted++;
      }
    }

    if (inserted > 0 || updated > 0) {
      setDbState((prev) => ({ ...prev, medicines: curMeds }));
      queueAutoSync();
    }
    return { inserted, updated, skipped };
  };

  const createSale: StoreContextType['createSale'] = async (cart, paymentMethod, amountPaid) => {
    if (cart.length === 0) throw new Error('Keranjang kosong');
    const cur = dbRef.current;
    const rawNowMs = Date.now();
    const createdAt = nowIso();
    const bKey = bulanKeyDariIso(createdAt);
    if (bKey && cur.closedMonths.includes(bKey)) {
      throw new Error(`Bulan ${bKey} sudah ditutup, penjualan tidak bisa ditambah`);
    }

    const qtyByMed = new Map<number, number>();
    for (const c of cart) {
      if (c.qty <= 0) throw new Error('Jumlah obat harus lebih dari 0');
      qtyByMed.set(c.medicineId, (qtyByMed.get(c.medicineId) || 0) + c.qty);
    }

    const medMap = new Map(cur.medicines.filter((m) => !m.terhapus).map((m) => [m.id, m]));
    const deductions: Array<{ medicine: Medicine; qty: number }> = [];
    let maxMedUpdatedAt = 0;
    for (const [mId, totalQty] of qtyByMed.entries()) {
      const m = medMap.get(mId);
      if (!m) throw new Error('Obat tidak ditemukan');
      if (m.stock < totalQty) throw new Error(`Stok ${m.name} tidak cukup (sisa ${m.stock})`);
      if ((m.updatedAt || 0) > maxMedUpdatedAt) maxMedUpdatedAt = m.updatedAt || 0;
      deductions.push({ medicine: m, qty: totalQty });
    }
    const nowMs = nextMonotonicTimestamp(rawNowMs, maxMedUpdatedAt, cur.lastSyncAt);

    let total = 0;
    const saleId = cur.sales.reduce((max, x) => Math.max(max, x.id), 0) + 1;
    const saleRemoteId = genRemoteId('jual');
    let nextItemId = cur.saleItems.reduce((max, x) => Math.max(max, x.id), 0) + 1;

    const newItems: SaleItem[] = cart.map((c) => {
      const med = medMap.get(c.medicineId)!;
      const wholesale = c.useWholesale && med.wholesalePrice > 0;
      const unitPrice = wholesale ? med.wholesalePrice : med.sellPrice;
      if (unitPrice <= 0) {
        throw new Error(`Harga jual ${med.name} belum diatur`);
      }
      assertInt32Range(c.qty, `Jumlah ${med.name}`, 1);
      const subtotal = unitPrice * c.qty;
      assertInt32Range(subtotal, `Subtotal ${med.name}`, 1);
      total += subtotal;
      assertInt32Range(total, 'Total penjualan', 1);
      return {
        id: nextItemId++,
        saleId,
        saleRemoteId,
        medicineId: med.id,
        medicineRemoteId: med.remoteId,
        remoteId: genRemoteId('jualitem'),
        updatedAt: nowMs,
        terhapus: false,
        kotor: true,
        medicineName: med.name,
        category: med.category,
        unit: med.unit,
        qty: c.qty,
        price: unitPrice,
        priceType: wholesale ? 'GROSIR' : 'ECER',
        buyPrice: med.buyPrice,
        subtotal,
      };
    });

    if (amountPaid < total) throw new Error('Uang dibayar kurang dari total');
    assertInt32Range(amountPaid, 'Uang dibayar');
    const changeAmount = amountPaid - total;
    const invoiceNo = invoiceDateWIB(new Date());

    const newSale: Sale = {
      id: saleId,
      remoteId: saleRemoteId,
      updatedAt: nowMs,
      terhapus: false,
      kotor: true,
      invoiceNo,
      total,
      paymentMethod,
      amountPaid,
      changeAmount,
      createdAt,
    };

    const nextCashId = cur.cashEntries.reduce((max, x) => Math.max(max, x.id), 0) + 1;
    const newCash: CashEntry = {
      id: nextCashId,
      remoteId: genRemoteId('kas'),
      updatedAt: nowMs,
      terhapus: false,
      kotor: true,
      type: 'in',
      category: 'Penjualan',
      description: `Penjualan ${invoiceNo}`,
      amount: total,
      source: 'sale',
      createdAt,
    };

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (auth.currentUser && isOnline) {
      const atomicPayload = {
        deductions,
        sale: newSale,
        items: newItems,
        cash: newCash,
        nowMs,
      };
      try {
        let serverStocks: Map<string, { stock: number; updatedAt: number }>;
        try {
          serverStocks = await commitAtomicSaleToCloud(atomicPayload);
        } catch (err: any) {
          if (String(err?.code || '') === 'aborted') {
            serverStocks = await commitAtomicSaleToCloud(atomicPayload);
          } else {
            throw err;
          }
        }
        const syncedSale: Sale = { ...newSale, kotor: false };
        const syncedItems: SaleItem[] = newItems.map((it) => ({ ...it, kotor: false }));

        setDbState((prev) =>
          commitSaleIntoState(prev, syncedSale, syncedItems, newCash, {
            mode: 'synced',
            serverStocks,
          })
        );
        return { sale: syncedSale, items: syncedItems };
      } catch (err: any) {
        if (err instanceof StockConflictError) {
          setDbState((prev) => ({
            ...prev,
            medicines: prev.medicines.map((m) =>
              m.remoteId === err.remoteId
                ? { ...m, stock: err.serverStock, updatedAt: Math.max(m.updatedAt, nowMs), kotor: false }
                : m
            ),
          }));
          throw err;
        }
        const code = String(err?.code || '');
        const isTransientNet =
          code === 'unavailable' ||
          code === 'deadline-exceeded' ||
          code === 'cancelled' ||
          code === 'aborted' ||
          (typeof navigator !== 'undefined' && navigator.onLine === false);
        if (!isTransientNet) {
          throw err;
        }
        // shortcut: offline fallback uses LWW stock; upgrade to ledger only if multi-cashier offline concurrency is needed
      }
    }

    setDbState((prev) =>
      commitSaleIntoState(prev, newSale, newItems, newCash, {
        mode: 'offline',
        qtyByMed,
        nowMs,
      })
    );

    queueAutoSync();
    return { sale: newSale, items: newItems };
  };

  const createCashEntry: StoreContextType['createCashEntry'] = (
    type,
    category,
    description,
    amount,
    createdAt
  ) => {
    if (amount <= 0) throw new Error('Jumlah kas harus lebih dari 0');
    assertInt32Range(amount, 'Jumlah kas', 1);
    const iso = createdAt || nowIso();
    const bKey = bulanKeyDariIso(iso);
    if (bKey && bulanTerkunci(bKey)) {
      throw new Error(`Bulan ${bKey} sudah ditutup, entri kas tidak bisa ditambah`);
    }
    const now = nextMonotonicTimestamp(Date.now(), 0, dbRef.current.lastSyncAt);
    setDbState((prev) => {
      const nextId = prev.cashEntries.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      const entry: CashEntry = {
        id: nextId,
        remoteId: genRemoteId('kas'),
        updatedAt: nextMonotonicTimestamp(now, 0, prev.lastSyncAt),
        terhapus: false,
        kotor: true,
        type,
        category: category.trim() || (type === 'in' ? 'Kas Masuk' : 'Operasional'),
        description: description.trim(),
        amount,
        source: 'manual',
        createdAt: iso,
      };
      return { ...prev, cashEntries: [entry, ...prev.cashEntries] };
    });
    queueAutoSync();
  };

  const deleteCashEntry = (id: number) => {
    const entry = dbRef.current.cashEntries.find((c) => c.id === id);
    if (!entry) return;
    if (entry.source === 'sale') throw new Error('Kas otomatis dari penjualan tidak bisa dihapus');
    const bKey = bulanKeyDariIso(entry.createdAt);
    if (bKey && bulanTerkunci(bKey)) {
      throw new Error(`Bulan ${bKey} sudah ditutup, entri kas tidak bisa dihapus`);
    }
    const now = Date.now();
    setDbState((prev) => ({
      ...prev,
      cashEntries: prev.cashEntries.map((c) =>
        c.id === id
          ? {
              ...c,
              terhapus: true,
              updatedAt: nextMonotonicTimestamp(now, c.updatedAt, prev.lastSyncAt),
              kotor: true,
            }
          : c
      ),
    }));
    queueAutoSync();
  };

  const buildValidatedPurchaseItems = (
    rawItems: Array<{ medicineName: string; qty: number; unit: string; buyPrice: number }>,
    ppn: number,
    purchaseId: number,
    purchaseRemoteId: string,
    nextItemIdStart: number,
    now: number
  ): { items: PurchaseItem[]; total: number } => {
    assertInt32Range(ppn, 'PPN');
    let nextItemId = nextItemIdStart;
    const items: PurchaseItem[] = rawItems.map((it) => {
      const name = it.medicineName.trim();
      if (!name || it.qty <= 0 || it.buyPrice <= 0) {
        throw new Error('Nama obat, jumlah, dan harga beli wajib diisi dengan benar');
      }
      assertInt32Range(it.qty, `Jumlah ${name}`, 1);
      assertInt32Range(it.buyPrice, `Harga beli ${name}`, 1);
      const subtotal = it.qty * it.buyPrice;
      assertInt32Range(subtotal, `Subtotal ${name}`, 1);
      return {
        id: nextItemId++,
        purchaseId,
        purchaseRemoteId,
        remoteId: genRemoteId('pbfitem'),
        updatedAt: now,
        terhapus: false,
        kotor: true,
        medicineName: name,
        qty: it.qty,
        unit: it.unit || 'Strip',
        buyPrice: it.buyPrice,
        subtotal,
      };
    });
    const total = items.reduce((acc, x) => acc + x.subtotal, 0) + ppn;
    assertInt32Range(total, 'Total faktur', 1);
    return { items, total };
  };

  const createPurchase: StoreContextType['createPurchase'] = (args) => {
    const pbfClean = args.pbfName.trim();
    if (!pbfClean) throw new Error('Pilih Nama PBF dari daftar Supplier terlebih dahulu');
    if (args.items.length === 0) throw new Error('Isi minimal satu obat yang dibeli');
    const bKey = bulanKeyDariIso(args.date);
    if (bKey && bulanTerkunci(bKey)) {
      throw new Error(`Bulan ${bKey} sudah ditutup, faktur PBF tidak bisa ditambah`);
    }
    const cur = dbRef.current;
    const now = nextMonotonicTimestamp(Date.now(), 0, cur.lastSyncAt);
    const validSupplier = cur.suppliers.some(
      (s) => !s.terhapus && s.name.trim().toLowerCase() === pbfClean.toLowerCase()
    );
    if (!validSupplier) {
      throw new Error('Nama PBF belum terdaftar. Tambahkan supplier terlebih dahulu di menu Supplier.');
    }
    const purchaseId = cur.purchases.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    const purchaseRemoteId = genRemoteId('pbf');
    const nextItemId = cur.purchaseItems.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    const cleanPpn = args.ppn || 0;
    const { items: pItems, total } = buildValidatedPurchaseItems(
      args.items,
      cleanPpn,
      purchaseId,
      purchaseRemoteId,
      nextItemId,
      now
    );

    const newPurchase: Purchase = {
      id: purchaseId,
      remoteId: purchaseRemoteId,
      updatedAt: now,
      terhapus: false,
      kotor: true,
      pbfName: pbfClean,
      invoiceNo: args.invoiceNo.trim(),
      date: args.date,
      total,
      ppn: cleanPpn,
      paymentType: args.paymentType,
      dueDate: args.paymentType === 'KREDIT' ? args.dueDate.trim() : '',
      createdAt: nowIso(),
    };

    setDbState((prev) => ({
      ...prev,
      purchases: [newPurchase, ...prev.purchases],
      purchaseItems: [...prev.purchaseItems, ...pItems],
    }));
    queueAutoSync();
  };

  const updatePurchase: StoreContextType['updatePurchase'] = (id, args) => {
    const cur = dbRef.current;
    const existing = cur.purchases.find((x) => x.id === id && !x.terhapus);
    if (!existing) throw new Error('Faktur PBF tidak ditemukan');
    const pbfClean = args.pbfName.trim();
    if (!pbfClean) throw new Error('Pilih Nama PBF dari daftar Supplier terlebih dahulu');
    if (args.items.length === 0) throw new Error('Isi minimal satu obat yang dibeli');
    const cleanPpn = args.ppn || 0;

    const oldMonth = bulanKeyDariIso(existing.date);
    if (oldMonth && bulanTerkunci(oldMonth)) {
      throw new Error(`Bulan ${oldMonth} sudah ditutup, faktur PBF tidak bisa diubah`);
    }
    const newMonth = bulanKeyDariIso(args.date);
    if (newMonth && bulanTerkunci(newMonth)) {
      throw new Error(`Bulan ${newMonth} sudah ditutup, tanggal faktur tidak bisa dipindahkan ke bulan tersebut`);
    }

    const sameOldSupplier = pbfClean.toLowerCase() === existing.pbfName.trim().toLowerCase();
    const validSupplier =
      sameOldSupplier ||
      cur.suppliers.some(
        (s) => !s.terhapus && s.name.trim().toLowerCase() === pbfClean.toLowerCase()
      );
    if (!validSupplier) {
      throw new Error('Nama PBF belum terdaftar. Tambahkan supplier terlebih dahulu di menu Supplier.');
    }

    const now = nextMonotonicTimestamp(Date.now(), existing.updatedAt, cur.lastSyncAt);
    const nextItemId = cur.purchaseItems.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    const { items: newItems, total } = buildValidatedPurchaseItems(
      args.items,
      cleanPpn,
      existing.id,
      existing.remoteId,
      nextItemId,
      now
    );

    setDbState((prev) => ({
      ...prev,
      purchases: prev.purchases.map((x) =>
        x.id === id
          ? {
              ...x,
              pbfName: pbfClean,
              invoiceNo: args.invoiceNo.trim(),
              date: args.date,
              total,
              ppn: cleanPpn,
              paymentType: args.paymentType,
              dueDate: args.paymentType === 'KREDIT' ? args.dueDate.trim() : '',
              updatedAt: now,
              kotor: true,
            }
          : x
      ),
      purchaseItems: [
        ...prev.purchaseItems.map((it) =>
          it.purchaseId === id && !it.terhapus
            ? { ...it, terhapus: true, updatedAt: now, kotor: true }
            : it
        ),
        ...newItems,
      ],
    }));
    queueAutoSync();
  };

  const markPurchasePaid = (id: number) => {
    const p = dbRef.current.purchases.find((x) => x.id === id);
    if (!p) return;
    const bKey = bulanKeyDariIso(p.date);
    if (bKey && bulanTerkunci(bKey)) {
      throw new Error(`Bulan ${bKey} sudah ditutup, status faktur tidak bisa diubah`);
    }
    const now = Date.now();
    setDbState((prev) => ({
      ...prev,
      purchases: prev.purchases.map((x) =>
        x.id === id
          ? {
              ...x,
              paymentType: 'CASH',
              updatedAt: nextMonotonicTimestamp(now, x.updatedAt, prev.lastSyncAt),
              kotor: true,
            }
          : x
      ),
    }));
    queueAutoSync();
  };

  const deletePurchase = (id: number) => {
    const p = dbRef.current.purchases.find((x) => x.id === id);
    if (!p) return;
    const bKey = bulanKeyDariIso(p.date);
    if (bKey && bulanTerkunci(bKey)) {
      throw new Error(`Bulan ${bKey} sudah ditutup, faktur PBF tidak bisa dihapus`);
    }
    const now = Date.now();
    setDbState((prev) => ({
      ...prev,
      purchases: prev.purchases.map((x) =>
        x.id === id
          ? {
              ...x,
              terhapus: true,
              updatedAt: nextMonotonicTimestamp(now, x.updatedAt, prev.lastSyncAt),
              kotor: true,
            }
          : x
      ),
      purchaseItems: prev.purchaseItems.map((it) =>
        it.purchaseId === id
          ? {
              ...it,
              terhapus: true,
              updatedAt: nextMonotonicTimestamp(now, it.updatedAt, prev.lastSyncAt),
              kotor: true,
            }
          : it
      ),
    }));
    queueAutoSync();
  };

  const saveSupplier = (name: string, contact: string, editId?: number) => {
    const clean = name.trim();
    if (!clean) throw new Error('Nama supplier tidak boleh kosong');
    const dup = dbRef.current.suppliers.find(
      (s) => !s.terhapus && s.id !== editId && s.name.toLowerCase() === clean.toLowerCase()
    );
    if (dup) throw new Error(`Supplier "${clean}" sudah ada di daftar`);
    const now = Date.now();

    setDbState((prev) => {
      if (editId !== undefined) {
        return {
          ...prev,
          suppliers: prev.suppliers.map((s) =>
            s.id === editId
              ? {
                  ...s,
                  name: clean,
                  contact: contact.trim(),
                  updatedAt: nextMonotonicTimestamp(now, s.updatedAt, prev.lastSyncAt),
                  kotor: true,
                }
              : s
          ),
        };
      }
      const nextId = prev.suppliers.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      return {
        ...prev,
        suppliers: [
          ...prev.suppliers,
          {
            id: nextId,
            remoteId: genRemoteId('pemasok'),
            updatedAt: nextMonotonicTimestamp(now, 0, prev.lastSyncAt),
            terhapus: false,
            kotor: true,
            name: clean,
            contact: contact.trim(),
            createdAt: nowIso(),
          },
        ],
      };
    });
    queueAutoSync();
  };

  const deleteSupplier = (id: number) => {
    const now = Date.now();
    setDbState((prev) => ({
      ...prev,
      suppliers: prev.suppliers.map((s) =>
        s.id === id
          ? {
              ...s,
              terhapus: true,
              updatedAt: nextMonotonicTimestamp(now, s.updatedAt, prev.lastSyncAt),
              kotor: true,
            }
          : s
      ),
    }));
    queueAutoSync();
  };

  const requireOwner = (aksi: string) => {
    if (currentRole !== 'owner') {
      throw new Error(`Hanya akun Owner yang dapat ${aksi}.`);
    }
  };

  const tutupBulan = (bulan: string) => {
    requireOwner('menutup buku bulanan');
    if (!bulanValid(bulan)) throw new Error(`Format bulan tidak valid: ${bulan}`);
    if (!bulanSelesai(bulan)) throw new Error(`Bulan ${bulan} belum selesai`);
    if (bulanTerkunci(bulan)) throw new Error(`Bulan ${bulan} sudah ditutup`);
    setDbState((prev) => ({
      ...prev,
      closedMonths: [bulan, ...prev.closedMonths].sort().reverse(),
      closedMonthsUpdatedAt: nextMonotonicTimestamp(
        Date.now(),
        prev.closedMonthsUpdatedAt || 0,
        prev.lastSyncAt
      ),
    }));
    queueAutoSync();
  };

  const bukaBulan = (bulan: string) => {
    requireOwner('membuka kembali buku bulanan');
    setDbState((prev) => ({
      ...prev,
      closedMonths: prev.closedMonths.filter((b) => b !== bulan),
      closedMonthsUpdatedAt: nextMonotonicTimestamp(
        Date.now(),
        prev.closedMonthsUpdatedAt || 0,
        prev.lastSyncAt
      ),
    }));
    queueAutoSync();
  };

  const exportBackupJson = (): string => {
    const cur = dbRef.current;
    const payload = {
      version: 1,
      app: 'apotek-lestari',
      exportedAtMillis: Date.now(),
      medicines: cur.medicines.filter((x) => !x.terhapus),
      sales: cur.sales.filter((x) => !x.terhapus),
      saleItems: cur.saleItems.filter((x) => !x.terhapus),
      cashEntries: cur.cashEntries.filter((x) => !x.terhapus),
      purchases: cur.purchases.filter((x) => !x.terhapus),
      purchaseItems: cur.purchaseItems.filter((x) => !x.terhapus),
      suppliers: cur.suppliers.filter((x) => !x.terhapus),
      closedMonths: cur.closedMonths,
    };
    return JSON.stringify(payload, null, 2);
  };

  const importBackupJson = (jsonStr: string): string => {
    requireOwner('memulihkan (restore) data backup');
    const cur = dbRef.current;
    const nowMs = nextMonotonicTimestamp(Date.now(), cur.lastResetSeenAt || 0, cur.lastSyncAt || 0);
    const parsed = parseAndValidateBackupJson(jsonStr, genRemoteId, nowMs);

    const withOrphanTombstones = <
      T extends { remoteId: string; updatedAt: number; terhapus: boolean; kotor?: boolean }
    >(
      oldRows: T[],
      nextRows: T[]
    ): T[] => {
      const nextRemote = new Set(nextRows.map((x) => x.remoteId));
      const orphans = oldRows
        .filter((r) => Boolean(r.remoteId) && !nextRemote.has(r.remoteId))
        .map((r) => ({ ...r, terhapus: true, updatedAt: nowMs, kotor: true }));
      return [...nextRows, ...orphans];
    };

    const unionClosed = Array.from(
      new Set([...cur.closedMonths, ...parsed.closedMonths])
    )
      .sort()
      .reverse();

    setDbState({
      medicines: withOrphanTombstones(cur.medicines, parsed.medicines),
      sales: withOrphanTombstones(cur.sales, parsed.sales),
      saleItems: withOrphanTombstones(cur.saleItems, parsed.saleItems),
      cashEntries: withOrphanTombstones(cur.cashEntries, parsed.cashEntries),
      purchases: withOrphanTombstones(cur.purchases, parsed.purchases),
      purchaseItems: withOrphanTombstones(cur.purchaseItems, parsed.purchaseItems),
      suppliers: withOrphanTombstones(cur.suppliers, parsed.suppliers),
      closedMonths: unionClosed,
      closedMonthsUpdatedAt: Math.max(nowMs, cur.closedMonthsUpdatedAt || 0),
      lastSyncAt: cur.lastSyncAt,
      pendingCloudReplaceAt: nowMs,
      lastResetSeenAt: cur.lastResetSeenAt || 0,
      lastUserResetSeenAt: cur.lastUserResetSeenAt || 0,
    });

    queueAutoSync();
    return `Dipulihkan: ${parsed.medicines.length} obat, ${parsed.sales.length} penjualan, ${parsed.cashEntries.length} kas, ${parsed.purchases.length} faktur PBF.`;
  };

  const logoutAndClear = async () => {
    await clearInMemorySessionKeepCache();
    await logoutFirebase();
  };

  const resetAllData = async () => {
    const cur = dbRef.current;
    const resetAt = nextMonotonicTimestamp(
      Date.now(),
      Math.max(cur.lastResetSeenAt || 0, cur.lastUserResetSeenAt || 0),
      cur.lastSyncAt || 0
    );
    requireOwner('mereset seluruh data cloud');
    if (user) {
      await resetAllCloudData(resetAt, user.uid);
    }
    setDbState({
      ...emptyDB(),
      closedMonthsUpdatedAt: resetAt,
      lastResetSeenAt: resetAt,
      lastUserResetSeenAt: resetAt,
    });
  };

  const activeMedicines = useMemo(
    () => dbState.medicines.filter((x) => !x.terhapus),
    [dbState.medicines]
  );
  const activeSales = useMemo(
    () => dbState.sales.filter((x) => !x.terhapus),
    [dbState.sales]
  );
  const activeSaleItems = useMemo(
    () => dbState.saleItems.filter((x) => !x.terhapus),
    [dbState.saleItems]
  );
  const activeCashEntries = useMemo(
    () => dbState.cashEntries.filter((x) => !x.terhapus),
    [dbState.cashEntries]
  );
  const activePurchases = useMemo(
    () => dbState.purchases.filter((x) => !x.terhapus),
    [dbState.purchases]
  );
  const activePurchaseItems = useMemo(
    () => dbState.purchaseItems.filter((x) => !x.terhapus),
    [dbState.purchaseItems]
  );
  const activeSuppliers = useMemo(
    () => dbState.suppliers.filter((x) => !x.terhapus),
    [dbState.suppliers]
  );

  const contextValue = useMemo(
    () => ({
      medicines: activeMedicines,
      sales: activeSales,
      saleItems: activeSaleItems,
      cashEntries: activeCashEntries,
      purchases: activePurchases,
      purchaseItems: activePurchaseItems,
      suppliers: activeSuppliers,
      closedMonths: dbState.closedMonths,
      user,
      authLoading,
      authError,
      clearAuthError: () => setAuthError(null),
      authorityEmails,
      ownerEmails,
      currentRole,
      addAuthorityEmail,
      setAuthorityRole,
      removeAuthorityEmail,
      syncStatus,
      syncSilent,
      lastSyncAt: dbState.lastSyncAt,
      syncMessage,
      autoSync,
      setAutoSync,
      syncNow,
      saveMedicine,
      deleteMedicine,
      bulkImportMedicines,
      createSale,
      createCashEntry,
      deleteCashEntry,
      createPurchase,
      updatePurchase,
      markPurchasePaid,
      deletePurchase,
      saveSupplier,
      deleteSupplier,
      tutupBulan,
      bukaBulan,
      bulanTerkunci,
      exportBackupJson,
      importBackupJson,
      resetAllData,
      logoutAndClear,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      activeMedicines,
      activeSales,
      activeSaleItems,
      activeCashEntries,
      activePurchases,
      activePurchaseItems,
      activeSuppliers,
      dbState.closedMonths,
      dbState.lastSyncAt,
      user,
      authLoading,
      authError,
      authorityEmails,
      ownerEmails,
      currentRole,
      syncStatus,
      syncSilent,
      syncMessage,
      autoSync,
    ]
  );

  return (
    <StoreContext.Provider value={contextValue}>
      {children}
    </StoreContext.Provider>
  );
};

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
