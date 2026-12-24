// Firebase configuration from apotek-bdf28 Web App

import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  deleteField,
  query,
  runTransaction,
  where,
  writeBatch,
} from 'firebase/firestore';
import { computeAtomicStockUpdates } from './syncMerge';
import {
  GoStockConflictError,
  checkoutViaGoApi,
  clearPullCoalesceCache,
  fetchAuthorityConfigViaGoApi,
  fetchAuthorityPinStatusViaGoApi,
  fetchSyncMetaViaGoApi,
  pullSyncViaGoApi,
  pushClosedMonthsViaGoApi,
  pushDocsViaGoApi,
  resetSharedDataViaGoApi,
  resolveApiBaseUrl,
  saveAuthorityConfigViaGoApi,
  saveAuthorityPinViaGoApi,
  verifyAuthorityPinViaGoApi,
} from './backendApi';
import {
  DEFAULT_AUTHORITY_EMAILS,
  Medicine,
  Sale,
  SaleItem,
  CashEntry,
  Purchase,
  PurchaseItem,
  Supplier,
  isEmailAuthorized,
  normalizeEmail,
  normalizeEmailList,
  normalizePinLength,
  parseAuthorityCachePayload,
  resolveAuthorityConfigDoc,
} from './types';

export { DEFAULT_AUTHORITY_EMAILS, normalizeEmail, isEmailAuthorized };

const firebaseConfig = {
  apiKey: 'AIzaSyBmg5tBPcGqvSzLwJ36VAuSgeDxffo4ZKI',
  authDomain: 'apotek-bdf28.firebaseapp.com',
  projectId: 'apotek-bdf28',
  storageBucket: 'apotek-bdf28.firebasestorage.app',
  messagingSenderId: '362980002657',
  appId: '1:362980002657:web:405919217d6e3a999c9320',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export type AuthorityRole = 'owner' | 'kasir';

export interface AuthorityConfig {
  emails: string[];
  ownerEmails: string[];
}

const AUTHORITY_CACHE_KEY = 'apotek_lestari_authority_cfg_v1';

function readAuthorityCache(): AuthorityConfig | null {
  try {
    const raw = localStorage.getItem(AUTHORITY_CACHE_KEY);
    if (!raw) return null;
    const parsed = parseAuthorityCachePayload(raw);
    if (!parsed) {
      localStorage.removeItem(AUTHORITY_CACHE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeAuthorityCache(cfg: AuthorityConfig) {
  try {
    const allowed = Array.from(new Set([...cfg.emails, ...cfg.ownerEmails]));
    localStorage.setItem(
      AUTHORITY_CACHE_KEY,
      JSON.stringify({ emails: allowed, cachedAt: Date.now() })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthorityCache() {
  try {
    localStorage.removeItem(AUTHORITY_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function fetchAuthorityConfig(seedIfEmpty = false): Promise<AuthorityConfig> {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      const cfg = await fetchAuthorityConfigViaGoApi(apiBase, token);
      writeAuthorityCache(cfg);
      return cfg;
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'permission-denied' || code === 'unauthenticated') {
        return { emails: [], ownerEmails: [] };
      }
      const cached = readAuthorityCache();
      if (cached) return cached;
      return { emails: [], ownerEmails: [] };
    }
  }
  const ref = doc(db, 'authority', 'config');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const cfg = resolveAuthorityConfigDoc(true, snap.data());
      writeAuthorityCache(cfg);
      return cfg;
    }
    if (seedIfEmpty) {
      const defCfg = resolveAuthorityConfigDoc(false);
      await setDoc(
        ref,
        {
          emails: defCfg.emails,
          ownerEmails: defCfg.ownerEmails,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      writeAuthorityCache(defCfg);
      return defCfg;
    }
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'permission-denied' || code === 'unauthenticated') {
      return { emails: [], ownerEmails: [] };
    }
    const cached = readAuthorityCache();
    if (cached) return cached;
  }
  return { emails: [], ownerEmails: [] };
}

export async function saveAuthorityConfig(
  emails: string[],
  ownerEmails: string[]
): Promise<AuthorityConfig> {
  const cleanOwners = normalizeEmailList(ownerEmails);
  if (cleanOwners.length === 0) {
    throw new Error('Minimal harus ada 1 akun dengan role Owner.');
  }
  const cleanEmails = normalizeEmailList([
    ...(Array.isArray(emails) ? emails : []),
    ...cleanOwners,
  ]);
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    const saved = await saveAuthorityConfigViaGoApi(apiBase, token, cleanEmails, cleanOwners);
    writeAuthorityCache(saved);
    return saved;
  }
  await setDoc(
    doc(db, 'authority', 'config'),
    {
      emails: cleanEmails,
      ownerEmails: cleanOwners,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
  return { emails: cleanEmails, ownerEmails: cleanOwners };
}

export function subscribeAuthorityConfig(onUpdate: (cfg: AuthorityConfig) => void): () => void {
  const ref = doc(db, 'authority', 'config');
  return onSnapshot(
    ref,
    (snap) => {
      const cfg = resolveAuthorityConfigDoc(snap.exists(), snap.exists() ? snap.data() : null);
      if (snap.exists()) {
        writeAuthorityCache(cfg);
      }
      onUpdate(cfg);
    },
    () => {
      // Ignore transient listener errors during sign-out or offline state
    }
  );
}

export async function loginWithGoogle(): Promise<User> {
  const res = await signInWithPopup(auth, googleProvider);
  return res.user;
}

export async function reauthenticateOwnerWithGoogle(): Promise<void> {
  const cur = auth.currentUser;
  if (!cur) {
    throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');
  }
  await reauthenticateWithPopup(cur, googleProvider);
}

export type PinAlgo = 'pbkdf2-sha256-100k' | 'sha256-v1' | 'server-pbkdf2';

export interface AuthorityPinConfig {
  pinHash: string;
  pinSalt: string;
  algo?: PinAlgo;
  pinLength?: 4 | 5 | 6;
}

const PIN_PBKDF2_ITERATIONS = 100_000;

async function hashPinLegacySha256(pin: string, salt: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Browser tidak mendukung enkripsi PIN (butuh HTTPS).');
  }
  const bytes = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPinPbkdf2(pin: string, salt: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Browser tidak mendukung enkripsi PIN (butuh HTTPS).');
  }
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: PIN_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}

function generatePinSalt(): string {
  const buf = new Uint8Array(16);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function fetchAuthorityPin(): Promise<AuthorityPinConfig | null> {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    const status = await fetchAuthorityPinStatusViaGoApi(apiBase, token);
    if (!status.exists) return null;
    return {
      pinHash: '',
      pinSalt: '',
      algo: 'server-pbkdf2',
      pinLength: normalizePinLength(status.pinLength),
    };
  }
  const pinSnap = await getDoc(doc(db, 'authority', 'pin'));
  if (pinSnap.exists()) {
    const data = pinSnap.data();
    if (typeof data?.pinHash === 'string' && data.pinHash && typeof data?.pinSalt === 'string' && data.pinSalt) {
      return {
        pinHash: data.pinHash,
        pinSalt: data.pinSalt,
        algo: data.algo === 'sha256-v1' ? 'sha256-v1' : 'pbkdf2-sha256-100k',
        pinLength: normalizePinLength(data?.pinLength),
      };
    }
  }
  // Backward-compatible read for legacy SHA-256 PIN still stored on authority/config
  const legacySnap = await getDoc(doc(db, 'authority', 'config'));
  if (legacySnap.exists()) {
    const data = legacySnap.data();
    if (typeof data?.pinHash === 'string' && data.pinHash && typeof data?.pinSalt === 'string' && data.pinSalt) {
      return {
        pinHash: data.pinHash,
        pinSalt: data.pinSalt,
        algo: 'sha256-v1',
        pinLength: normalizePinLength(data?.pinLength),
      };
    }
  }
  return null;
}

export async function saveAuthorityPin(pin: string): Promise<AuthorityPinConfig> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error('PIN harus berupa 4 sampai 6 digit angka.');
  }
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    const res = await saveAuthorityPinViaGoApi(apiBase, token, pin);
    return {
      pinHash: '',
      pinSalt: '',
      algo: 'server-pbkdf2',
      pinLength: normalizePinLength(res.pinLength) ?? (pin.length as 4 | 5 | 6),
    };
  }
  const pinSalt = generatePinSalt();
  const pinHash = await hashPinPbkdf2(pin, pinSalt);
  const pinLength = pin.length as 4 | 5 | 6;
  await setDoc(
    doc(db, 'authority', 'pin'),
    {
      pinHash,
      pinSalt,
      algo: 'pbkdf2-sha256-100k',
      pinLength,
      pinUpdatedAt: Date.now(),
    },
    { merge: true }
  );
  // Strip legacy hash fields from readable authority/config document
  await setDoc(
    doc(db, 'authority', 'config'),
    {
      pinHash: deleteField(),
      pinSalt: deleteField(),
      pinUpdatedAt: deleteField(),
    },
    { merge: true }
  ).catch(() => {});
  return { pinHash, pinSalt, algo: 'pbkdf2-sha256-100k', pinLength };
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyAuthorityPin(pin: string, config: AuthorityPinConfig): Promise<boolean> {
  if (!/^\d{4,6}$/.test(pin)) return false;
  if (config.algo === 'server-pbkdf2') {
    const apiBase = resolveApiBaseUrl();
    if (!apiBase || !auth.currentUser) {
      throw new Error('Koneksi backend tidak tersedia untuk verifikasi PIN.');
    }
    const token = await auth.currentUser.getIdToken();
    const res = await verifyAuthorityPinViaGoApi(apiBase, token, pin);
    return Boolean(res.valid);
  }
  const candidate =
    config.algo === 'sha256-v1'
      ? await hashPinLegacySha256(pin, config.pinSalt)
      : await hashPinPbkdf2(pin, config.pinSalt);
  return timingSafeEqualStr(candidate, config.pinHash);
}

export async function logoutFirebase(): Promise<void> {
  await fbSignOut(auth);
}

export { onAuthStateChanged };
export type { User };

// Firestore document mappers matching SyncLogic.kt
const clampInt = (v: unknown): number => {
  const n = typeof v === 'number' ? Math.trunc(v) : Number(v) || 0;
  return Math.max(0, Math.min(2147483647, n));
};

export const FirestoreMapper = {
  obatToMap: (e: Medicine) => ({
    remoteId: e.remoteId,
    updatedAt: e.updatedAt,
    terhapus: Boolean(e.terhapus),
    name: e.name,
    category: e.category,
    medicineType: (e.medicineType || '').trim(),
    unit: e.unit,
    buyPrice: clampInt(e.buyPrice),
    sellPrice: clampInt(e.sellPrice),
    wholesalePrice: clampInt(e.wholesalePrice),
    stock: clampInt(e.stock),
    expiryDate: e.expiryDate || null,
    barcode: e.barcode || null,
    createdAt: e.createdAt,
  }),
  obatFromMap: (m: Record<string, any>, localId: number): Medicine | null => {
    if (!m.remoteId || typeof m.remoteId !== 'string') return null;
    return {
      id: localId,
      remoteId: m.remoteId,
      updatedAt: Number(m.updatedAt) || 0,
      terhapus: m.terhapus === true,
      name: String(m.name || ''),
      category: String(m.category || 'Umum'),
      medicineType: typeof m.medicineType === 'string' ? m.medicineType.trim() : '',
      unit: String(m.unit || 'Strip'),
      buyPrice: clampInt(m.buyPrice),
      sellPrice: clampInt(m.sellPrice),
      wholesalePrice: clampInt(m.wholesalePrice),
      stock: clampInt(m.stock),
      expiryDate: typeof m.expiryDate === 'string' ? m.expiryDate : null,
      barcode: typeof m.barcode === 'string' ? m.barcode : null,
      createdAt: String(m.createdAt || ''),
      kotor: false,
    };
  },

  penjualanToMap: (e: Sale) => ({
    remoteId: e.remoteId,
    updatedAt: e.updatedAt,
    terhapus: Boolean(e.terhapus),
    invoiceNo: e.invoiceNo,
    total: clampInt(e.total),
    paymentMethod: e.paymentMethod,
    amountPaid: clampInt(e.amountPaid),
    changeAmount: clampInt(e.changeAmount),
    createdAt: e.createdAt,
  }),
  penjualanFromMap: (m: Record<string, any>, localId: number): Sale | null => {
    if (!m.remoteId || typeof m.remoteId !== 'string') return null;
    const pm = m.paymentMethod;
    return {
      id: localId,
      remoteId: m.remoteId,
      updatedAt: Number(m.updatedAt) || 0,
      terhapus: m.terhapus === true,
      invoiceNo: String(m.invoiceNo || ''),
      total: clampInt(m.total),
      paymentMethod: pm === 'QRIS' || pm === 'Transfer' ? pm : 'Tunai',
      amountPaid: clampInt(m.amountPaid),
      changeAmount: clampInt(m.changeAmount),
      createdAt: String(m.createdAt || ''),
      kotor: false,
    };
  },

  itemJualToMap: (e: SaleItem) => ({
    remoteId: e.remoteId,
    updatedAt: e.updatedAt,
    terhapus: Boolean(e.terhapus),
    saleRemoteId: e.saleRemoteId,
    medicineRemoteId: e.medicineRemoteId || '',
    medicineName: e.medicineName,
    category: e.category,
    unit: e.unit,
    qty: clampInt(e.qty),
    price: clampInt(e.price),
    priceType: e.priceType || 'ECER',
    buyPrice: clampInt(e.buyPrice),
    subtotal: clampInt(e.subtotal),
  }),
  itemJualFromMap: (
    m: Record<string, any>,
    localId: number,
    saleId: number,
    medicineId: number
  ): SaleItem | null => {
    if (!m.remoteId || typeof m.remoteId !== 'string') return null;
    if (!m.saleRemoteId || typeof m.saleRemoteId !== 'string') return null;
    return {
      id: localId,
      saleId,
      saleRemoteId: m.saleRemoteId,
      medicineId,
      medicineRemoteId: String(m.medicineRemoteId || ''),
      remoteId: m.remoteId,
      updatedAt: Number(m.updatedAt) || 0,
      terhapus: m.terhapus === true,
      medicineName: String(m.medicineName || ''),
      category: String(m.category || ''),
      unit: String(m.unit || ''),
      qty: clampInt(m.qty),
      price: clampInt(m.price),
      priceType: m.priceType === 'GROSIR' ? 'GROSIR' : 'ECER',
      buyPrice: clampInt(m.buyPrice),
      subtotal: clampInt(m.subtotal),
      kotor: false,
    };
  },

  kasToMap: (e: CashEntry) => ({
    remoteId: e.remoteId,
    updatedAt: e.updatedAt,
    terhapus: Boolean(e.terhapus),
    type: e.type,
    category: e.category,
    description: e.description,
    amount: clampInt(e.amount),
    source: e.source,
    createdAt: e.createdAt,
  }),
  kasFromMap: (m: Record<string, any>, localId: number): CashEntry | null => {
    if (!m.remoteId || typeof m.remoteId !== 'string') return null;
    if (m.type !== 'in' && m.type !== 'out') return null;
    return {
      id: localId,
      remoteId: m.remoteId,
      updatedAt: Number(m.updatedAt) || 0,
      terhapus: m.terhapus === true,
      type: m.type,
      category: String(m.category || ''),
      description: String(m.description || ''),
      amount: clampInt(m.amount),
      source: m.source === 'sale' ? 'sale' : 'manual',
      createdAt: String(m.createdAt || ''),
      kotor: false,
    };
  },

  pbfToMap: (e: Purchase) => ({
    remoteId: e.remoteId,
    updatedAt: e.updatedAt,
    terhapus: Boolean(e.terhapus),
    pbfName: e.pbfName,
    invoiceNo: e.invoiceNo,
    date: e.date,
    total: clampInt(e.total),
    ppn: clampInt(e.ppn),
    paymentType: e.paymentType,
    dueDate: e.dueDate,
    createdAt: e.createdAt,
  }),
  pbfFromMap: (m: Record<string, any>, localId: number): Purchase | null => {
    if (!m.remoteId || typeof m.remoteId !== 'string') return null;
    return {
      id: localId,
      remoteId: m.remoteId,
      updatedAt: Number(m.updatedAt) || 0,
      terhapus: m.terhapus === true,
      pbfName: String(m.pbfName || ''),
      invoiceNo: String(m.invoiceNo || ''),
      date: String(m.date || ''),
      total: clampInt(m.total),
      ppn: clampInt(m.ppn),
      paymentType: m.paymentType === 'KREDIT' ? 'KREDIT' : 'CASH',
      dueDate: String(m.dueDate || ''),
      createdAt: String(m.createdAt || ''),
      kotor: false,
    };
  },

  itemPbfToMap: (e: PurchaseItem) => ({
    remoteId: e.remoteId,
    updatedAt: e.updatedAt,
    terhapus: Boolean(e.terhapus),
    purchaseRemoteId: e.purchaseRemoteId,
    medicineName: e.medicineName,
    qty: clampInt(e.qty),
    unit: e.unit || 'Strip',
    buyPrice: clampInt(e.buyPrice),
    subtotal: clampInt(e.subtotal),
  }),
  itemPbfFromMap: (
    m: Record<string, any>,
    localId: number,
    purchaseId: number
  ): PurchaseItem | null => {
    if (!m.remoteId || typeof m.remoteId !== 'string') return null;
    if (!m.purchaseRemoteId || typeof m.purchaseRemoteId !== 'string') return null;
    return {
      id: localId,
      purchaseId,
      purchaseRemoteId: m.purchaseRemoteId,
      remoteId: m.remoteId,
      updatedAt: Number(m.updatedAt) || 0,
      terhapus: m.terhapus === true,
      medicineName: String(m.medicineName || ''),
      qty: clampInt(m.qty),
      unit: String(m.unit || 'Strip'),
      buyPrice: clampInt(m.buyPrice),
      subtotal: clampInt(m.subtotal),
      kotor: false,
    };
  },

  pemasokToMap: (e: Supplier) => ({
    remoteId: e.remoteId,
    updatedAt: e.updatedAt,
    terhapus: Boolean(e.terhapus),
    name: e.name,
    contact: e.contact,
    createdAt: e.createdAt,
  }),
  pemasokFromMap: (m: Record<string, any>, localId: number): Supplier | null => {
    if (!m.remoteId || typeof m.remoteId !== 'string') return null;
    return {
      id: localId,
      remoteId: m.remoteId,
      updatedAt: Number(m.updatedAt) || 0,
      terhapus: m.terhapus === true,
      name: String(m.name || ''),
      contact: String(m.contact || ''),
      createdAt: String(m.createdAt || ''),
      kotor: false,
    };
  },
};

// Prefix with `web_` so web-app data stays isolated from APK:
// all 7 `web_*` collections live in shared `apotek/main` so Owner and Kasir share ledger & Firestore rules.
const webCol = (colName: string) => `web_${colName}`;
const SHARED_ROOT = ['apotek', 'main'] as const;
export const SHARED_WEB_COLS = [
  'obat',
  'penjualan',
  'penjualan_item',
  'kas',
  'pbf',
  'pbf_item',
  'pemasok',
] as const;
const IMMUTABLE_FOR_KASIR_COLS = new Set(['penjualan', 'penjualan_item']);

function colTuple(colName: string): [string, string, string] {
  return [SHARED_ROOT[0], SHARED_ROOT[1], webCol(colName)];
}

export async function pushBatchDocs(
  colName: string,
  items: Array<{ remoteId: string; data: Record<string, any> }>
) {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    await pushDocsViaGoApi(apiBase, token, colName, items);
    return;
  }
  const [r0, r1, cName] = colTuple(colName);
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db);
    for (const item of items.slice(i, i + 400)) {
      batch.set(doc(db, r0, r1, cName, item.remoteId), item.data);
    }
    await batch.commit();
  }
}

export async function fetchCollectionDocs(colName: string, sinceMs: number = 0) {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    const pull = await pullSyncViaGoApi(apiBase, token, sinceMs);
    return pull.collections?.[colName] || [];
  }
  const [r0, r1, cName] = colTuple(colName);
  const colRef = collection(db, r0, r1, cName);
  const q = sinceMs > 0 ? query(colRef, where('updatedAt', '>', sinceMs)) : colRef;
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}

export async function hasLegacyWebMigrationMarker(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() && Number(snap.data()?.webAllSharedMigratedAt) > 0;
  } catch {
    return false;
  }
}

// One-time migration from legacy per-account `users/{uid}/web_*` into shared `apotek/main/web_*`.
export async function migrateLegacyUserWebData(
  uid: string,
  existingByCol: Partial<Record<string, Array<{ id: string; data: Record<string, any> }>>>,
  isOwner = false
): Promise<number> {
  let migrated = 0;
  for (const colName of SHARED_WEB_COLS) {
    const legacySnap = await getDocs(collection(db, 'users', uid, webCol(colName)));
    if (legacySnap.empty) continue;
    const targetList = existingByCol[colName] ?? (existingByCol[colName] = []);
    const existingMap = new Map(targetList.map((d) => [d.id, d]));
    const toWrite: Array<{ id: string; data: Record<string, any> }> = [];

    for (const d of legacySnap.docs) {
      const legacyData = d.data();
      const cur = existingMap.get(d.id);
      if (!cur && legacyData.terhapus === true) continue;
      if (
        cur &&
        !isOwner &&
        (IMMUTABLE_FOR_KASIR_COLS.has(colName) ||
          (colName === 'kas' && (cur.data?.source === 'sale' || legacyData?.source === 'sale')))
      ) {
        continue;
      }
      const legacyUpdated = Number(legacyData.updatedAt) || 0;
      const curUpdated = cur ? Number(cur.data.updatedAt) || 0 : -1;
      if (!cur || legacyUpdated > curUpdated) {
        toWrite.push({ id: d.id, data: legacyData });
        if (cur) {
          cur.data = legacyData;
        } else {
          const entry = { id: d.id, data: legacyData };
          targetList.push(entry);
          existingMap.set(d.id, entry);
        }
      }
    }

    for (let i = 0; i < toWrite.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of toWrite.slice(i, i + 400)) {
        batch.set(doc(db, SHARED_ROOT[0], SHARED_ROOT[1], webCol(colName), item.id), item.data);
      }
      await batch.commit();
      migrated += Math.min(400, toWrite.length - i);
    }
  }
  const now = Date.now();
  await setDoc(
    doc(db, 'users', uid),
    { webMigratedAt: now, webAllSharedMigratedAt: now },
    { merge: true }
  ).catch(() => {});
  return migrated;
}

export interface CloudSyncMeta {
  sharedResetAt: number;
  userResetAt: number;
  closedMonths: string[];
  closedMonthsUpdatedAt: number;
}

export async function fetchCloudSyncMeta(): Promise<CloudSyncMeta> {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      const meta = await fetchSyncMetaViaGoApi(apiBase, token);
      return {
        sharedResetAt: Number(meta?.sharedResetAt) || 0,
        userResetAt: 0,
        closedMonths: Array.isArray(meta?.closedMonths)
          ? meta.closedMonths.filter((b): b is string => typeof b === 'string')
          : [],
        closedMonthsUpdatedAt: Number(meta?.closedMonthsUpdatedAt) || 0,
      };
    } catch {
      return {
        sharedResetAt: 0,
        userResetAt: 0,
        closedMonths: [],
        closedMonthsUpdatedAt: 0,
      };
    }
  }
  let sharedData: Record<string, any> | null = null;
  try {
    const snap = await getDoc(doc(db, SHARED_ROOT[0], SHARED_ROOT[1], 'web_meta', 'sync'));
    sharedData = snap.exists() ? snap.data() : null;
  } catch {
    sharedData = null;
  }
  return {
    sharedResetAt: Number(sharedData?.resetAt) || 0,
    userResetAt: 0,
    closedMonths: Array.isArray(sharedData?.closedMonths)
      ? sharedData.closedMonths.filter((b): b is string => typeof b === 'string')
      : [],
    closedMonthsUpdatedAt: Number(sharedData?.closedMonthsUpdatedAt) || 0,
  };
}

export async function pushCloudClosedMonths(closedMonths: string[], updatedAt: number) {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    await pushClosedMonthsViaGoApi(apiBase, token, closedMonths, updatedAt);
    return;
  }
  await setDoc(
    doc(db, SHARED_ROOT[0], SHARED_ROOT[1], 'web_meta', 'sync'),
    { closedMonths, closedMonthsUpdatedAt: updatedAt },
    { merge: true }
  );
}

export async function tombstoneCloudDocs(
  colName: string,
  docsToTombstone: Array<{ id: string; data: Record<string, any> }>,
  updatedAt: number
) {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    await pushDocsViaGoApi(
      apiBase,
      token,
      colName,
      docsToTombstone.map((d) => ({
        remoteId: d.id,
        data: { ...d.data, remoteId: d.id, terhapus: true, updatedAt },
      }))
    );
    return;
  }
  const [r0, r1, cName] = colTuple(colName);
  for (let i = 0; i < docsToTombstone.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of docsToTombstone.slice(i, i + 400)) {
      batch.set(doc(db, r0, r1, cName, d.id), {
        ...d.data,
        remoteId: d.id,
        terhapus: true,
        updatedAt,
      });
    }
    await batch.commit();
  }
}

export class StockConflictError extends Error {
  remoteId: string;
  serverStock: number;
  constructor(message: string, remoteId: string, serverStock: number) {
    super(message);
    this.name = 'StockConflictError';
    this.remoteId = remoteId;
    this.serverStock = serverStock;
  }
}

export async function commitAtomicSaleToCloud(params: {
  deductions: Array<{ medicine: Medicine; qty: number }>;
  sale: Sale;
  items: SaleItem[];
  cash: CashEntry;
  nowMs: number;
}): Promise<Map<string, { stock: number; updatedAt: number }>> {
  const apiBase = resolveApiBaseUrl();
  if (apiBase && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    try {
      return await checkoutViaGoApi(apiBase, token, params, {
        obatToMap: FirestoreMapper.obatToMap,
        penjualanToMap: FirestoreMapper.penjualanToMap,
        itemJualToMap: FirestoreMapper.itemJualToMap,
        kasToMap: FirestoreMapper.kasToMap,
      });
    } catch (err) {
      if (err instanceof GoStockConflictError) {
        throw new StockConflictError(err.message, err.remoteId, err.serverStock);
      }
      throw err;
    }
  }
  const ordered = [...params.deductions].sort((a, b) =>
    a.medicine.remoteId.localeCompare(b.medicine.remoteId)
  );
  return runTransaction(db, async (tx) => {
    const obatRefs = ordered.map((d) =>
      doc(db, SHARED_ROOT[0], SHARED_ROOT[1], webCol('obat'), d.medicine.remoteId)
    );
    const snaps = await Promise.all(obatRefs.map((ref) => tx.get(ref)));
    const plan = computeAtomicStockUpdates(
      ordered,
      snaps.map((s) => ({ exists: s.exists(), data: s.exists() ? s.data() : undefined })),
      params.nowMs,
      FirestoreMapper.obatToMap
    );
    if (!plan.ok) {
      throw new StockConflictError(plan.error, plan.remoteId, plan.serverStock);
    }

    const updatedStocks = new Map<string, { stock: number; updatedAt: number }>();
    plan.updates.forEach((u, i) => {
      tx.set(obatRefs[i], u.docData);
      updatedStocks.set(u.remoteId, { stock: u.stock, updatedAt: u.updatedAt });
    });

    tx.set(
      doc(db, SHARED_ROOT[0], SHARED_ROOT[1], webCol('penjualan'), params.sale.remoteId),
      FirestoreMapper.penjualanToMap(params.sale)
    );
    for (const it of params.items) {
      tx.set(
        doc(db, SHARED_ROOT[0], SHARED_ROOT[1], webCol('penjualan_item'), it.remoteId),
        FirestoreMapper.itemJualToMap(it)
      );
    }
    tx.set(
      doc(db, SHARED_ROOT[0], SHARED_ROOT[1], webCol('kas'), params.cash.remoteId),
      FirestoreMapper.kasToMap(params.cash)
    );
    return updatedStocks;
  });
}

export function subscribeMedicineDelta(
  sinceMs: number,
  onDocs: (docs: Array<{ id: string; data: Record<string, any> }>) => void,
  onError?: (err: unknown) => void
): () => void {
  const colRef = collection(db, SHARED_ROOT[0], SHARED_ROOT[1], webCol('obat'));
  const q = query(colRef, where('updatedAt', '>', sinceMs));
  return onSnapshot(
    q,
    (snap) => {
      const changed = snap
        .docChanges()
        .filter((ch) => ch.type === 'added' || ch.type === 'modified')
        .map((ch) => ({ id: ch.doc.id, data: ch.doc.data() }));
      if (changed.length > 0) onDocs(changed);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function resetAllCloudData(
  resetAt: number = Date.now(),
  uid?: string,
  options?: { resetSharedMedicines?: boolean }
) {
  const wipeCol = async (colRef: ReturnType<typeof collection>) => {
    const snap = await getDocs(colRef);
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  };

  if (options?.resetSharedMedicines !== false) {
    clearPullCoalesceCache();
    const apiBase = resolveApiBaseUrl();
    if (apiBase && auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      await resetSharedDataViaGoApi(apiBase, token, resetAt);
    } else {
      // Write resetAt before batch deletes so interrupted resets stay idempotent across clients.
      await setDoc(
        doc(db, SHARED_ROOT[0], SHARED_ROOT[1], 'web_meta', 'sync'),
        { resetAt, closedMonths: [], closedMonthsUpdatedAt: resetAt },
        { merge: true }
      );
      for (const colName of SHARED_WEB_COLS) {
        await wipeCol(collection(db, SHARED_ROOT[0], SHARED_ROOT[1], webCol(colName)));
      }
    }
  }

  if (uid) {
    for (const colName of SHARED_WEB_COLS) {
      await wipeCol(collection(db, 'users', uid, webCol(colName))).catch(() => {});
    }
  }
}
