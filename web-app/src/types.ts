// Models & Helpers, 100% compatible with Kotlin Android (Models.kt, SyncLogic.kt, TutupBukuLogic.kt, Theme.kt)

export const CATEGORIES = [
  'Obat Bebas',
  'Obat Bebas Terbatas',
  'Obat Keras',
  'Narkotika',
  'Obat Herbal/Tradisional',
];

export const MEDICINE_TYPES = [
  'Analgesik & Antipiretik',
  'Antihistamin/Alergi',
  'Antibiotik',
  'Antivirus',
  'Saluran Cerna',
  'Kardiovaskular',
  'Saluran Pernafasan',
];

export const UNITS = [
  'Strip',
  'Botol',
  'Vial',
  'Ampul',
  'Box',
  'Tablet',
  'Kapsul',
  'Tube',
  'Drop',
  'Sachet',
  'Pcs',
];

export interface BaseEntity {
  id: number;
  remoteId: string;
  updatedAt: number;
  terhapus: boolean; // stored as boolean in Firestore, 0/1 in Room
  kotor?: boolean;
}

export interface Medicine extends BaseEntity {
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
  createdAt: string;
}

export interface SaleItem extends BaseEntity {
  saleId: number;
  saleRemoteId: string;
  medicineId: number;
  medicineRemoteId: string;
  medicineName: string;
  category: string;
  unit: string;
  qty: number;
  price: number;
  priceType: 'ECER' | 'GROSIR';
  buyPrice: number;
  subtotal: number;
}

export interface Sale extends BaseEntity {
  invoiceNo: string;
  total: number;
  paymentMethod: 'Tunai' | 'QRIS' | 'Transfer';
  amountPaid: number;
  changeAmount: number;
  createdAt: string;
}

export interface CashEntry extends BaseEntity {
  type: 'in' | 'out';
  category: string;
  description: string;
  amount: number;
  source: 'sale' | 'manual';
  createdAt: string;
}

export interface PurchaseItem extends BaseEntity {
  purchaseId: number;
  purchaseRemoteId: string;
  medicineName: string;
  qty: number;
  unit: string;
  buyPrice: number;
  subtotal: number;
}

export interface Purchase extends BaseEntity {
  pbfName: string;
  invoiceNo: string;
  date: string; // yyyy-MM-dd
  total: number;
  ppn: number;
  paymentType: 'CASH' | 'KREDIT';
  dueDate: string; // yyyy-MM-dd or ""
  createdAt: string;
}

export interface Supplier extends BaseEntity {
  name: string;
  contact: string;
  createdAt: string;
}

export function remoteMenang(
  remoteUpdatedAt: number,
  remoteTerhapus: boolean,
  lokalUpdatedAt: number,
  lokalTerhapus: boolean
): boolean {
  if (remoteUpdatedAt !== lokalUpdatedAt) return remoteUpdatedAt > lokalUpdatedAt;
  return remoteTerhapus && !lokalTerhapus;
}

export function genRemoteId(prefix: string): string {
  const uuid =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === 'x' ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });
  return `${prefix}-${uuid}`;
}

const ID_INT_FMT = new Intl.NumberFormat('id-ID');

export function formatIDR(n: number): string {
  const val = Math.round(n || 0);
  return 'Rp ' + ID_INT_FMT.format(val);
}

export function formatCompactIDR(n: number): string {
  if (!n) return '0';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs < 1000) return `${sign}${abs}`;
  if (abs < 1_000_000) {
    const s = (abs / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${sign}${s}rb`;
  }
  const s = (abs / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
  return `${sign}${s}jt`;
}

export function stockLabel(stock: number): 'Habis' | 'Rendah' | 'Sedang' | 'Aman' {
  if (stock <= 0) return 'Habis';
  if (stock < 10) return 'Rendah';
  if (stock <= 15) return 'Sedang';
  return 'Aman';
}

const WIB_TZ = 'Asia/Jakarta';
const WIB_DAY_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: WIB_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const WIB_DATETIME_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB_TZ,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const WIB_DATE_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB_TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const WIB_MONTH_YEAR_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB_TZ,
  month: 'long',
  year: 'numeric',
});
const WIB_FULL_DATE_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB_TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const WIB_HOUR_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: WIB_TZ,
  hour: 'numeric',
  hourCycle: 'h23',
});
const WIB_TIME_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: WIB_TZ,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

let cachedWibTodayStart = 0;
let cachedWibTomorrowStart = 0;

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatLocaleDateTimeWIB(d: Date = new Date()): string {
  return d.toLocaleString('id-ID', { timeZone: WIB_TZ });
}

export function dayKeyID(d: Date = new Date()): string {
  const parts = WIB_DAY_FMT.formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${day}`;
}

export function monthKeyID(d: Date = new Date()): string {
  return dayKeyID(d).slice(0, 7);
}

export function invoiceDateWIB(d: Date = new Date()): string {
  const key = dayKeyID(d); // yyyy-MM-dd
  const [y, m, day] = key.split('-');
  return `INV - ${day}/${m}/${y.slice(2)}`;
}

export function jakartaDayStartMillis(offsetDays = 0): number {
  const now = Date.now();
  if (now < cachedWibTodayStart || now >= cachedWibTomorrowStart) {
    const todayStr = dayKeyID(new Date(now));
    cachedWibTodayStart = new Date(`${todayStr}T00:00:00+07:00`).getTime();
    cachedWibTomorrowStart = cachedWibTodayStart + 86_400_000;
  }
  return cachedWibTodayStart + offsetDays * 86_400_000;
}

export function jakartaMonthStartMillis(): number {
  const mKey = monthKeyID(new Date());
  return new Date(`${mKey}-01T00:00:00+07:00`).getTime();
}

export function parseISODate(s?: string | null): Date | null {
  if (!s || !s.trim()) return null;
  const v = s.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T00:00:00Z`);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

const TIMESTAMP_CACHE_MAX = 20_000;
const timestampCache = new Map<string, number>();

export function getTimestampMs(s?: string | null): number {
  if (!s) return 0;
  const v = s.trim();
  if (!v) return 0;
  const cached = timestampCache.get(v);
  if (cached !== undefined) return cached;
  const ms = parseISODate(v)?.getTime() ?? 0;
  if (timestampCache.size >= TIMESTAMP_CACHE_MAX) {
    timestampCache.clear();
  }
  timestampCache.set(v, ms);
  return ms;
}

export function formatDateTimeID(s?: string | null): string {
  const d = parseISODate(s);
  if (!d) return s || '-';
  return WIB_DATETIME_FMT.format(d);
}

export function formatDateID(s?: string | null): string {
  const d = parseISODate(s);
  if (!d) return s || '-';
  return WIB_DATE_FMT.format(d);
}

export function daysUntilExpiry(expiry?: string | null): number | null {
  if (!expiry) return null;
  const expMs = new Date(`${expiry.slice(0, 10)}T00:00:00+07:00`).getTime();
  if (isNaN(expMs)) return null;
  const todayMs = jakartaDayStartMillis(0);
  return Math.floor((expMs - todayMs) / 86_400_000);
}

/** Fast string check equivalent to `daysUntilExpiry(expiry) <= 30` when passed `dayKeyID(new Date(jakartaDayStartMillis(30)))`. */
export function isExpiryOnOrBeforeKey(expiry: string | null | undefined, cutoffKey: string): boolean {
  if (!expiry) return false;
  const prefix = expiry.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(prefix)) return false;
  return prefix <= cutoffKey;
}

export function dueDaysLeft(dueDate?: string | null): number | null {
  if (!dueDate) return null;
  return daysUntilExpiry(dueDate);
}

export function bulanValid(bulan: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(bulan)) return false;
  const m = parseInt(bulan.slice(5, 7), 10);
  return m >= 1 && m <= 12;
}

export function bulanKeyDariIso(iso?: string | null): string | null {
  if (!iso || !iso.trim()) return null;
  const s = iso.trim();
  if (s.length === 7 && bulanValid(s)) return s;
  const d = parseISODate(s);
  if (!d) return null;
  return monthKeyID(d);
}

export function rentangBulan(bulan: string): [number, number] | null {
  if (!bulanValid(bulan)) return null;
  const [yStr, mStr] = bulan.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  const start = new Date(`${bulan}-01T00:00:00+07:00`).getTime();
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const nextBulan = `${nextY}-${String(nextM).padStart(2, '0')}`;
  const end = new Date(`${nextBulan}-01T00:00:00+07:00`).getTime();
  return [start, end];
}

export function bulanSelesai(bulan: string): boolean {
  const r = rentangBulan(bulan);
  if (!r) return false;
  return r[1] <= jakartaMonthStartMillis();
}

export function namaBulanIndonesia(bulan: string): string {
  const r = rentangBulan(bulan);
  if (!r) return bulan;
  return WIB_MONTH_YEAR_FMT.format(new Date(r[0]));
}

const ID_NAME_COLLATOR = new Intl.Collator('id-ID', {
  sensitivity: 'base',
  numeric: true,
});

export function compareNameID(a: string, b: string): number {
  return ID_NAME_COLLATOR.compare(a, b);
}

export function nextProgressiveLimit(current: number, step: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(total, Math.max(0, current) + Math.max(1, step));
}

export function paginateSlice(
  total: number,
  page: number,
  pageSize: number
): { page: number; totalPages: number; start: number; end: number } {
  const safeSize = Math.max(1, Math.floor(pageSize || 1));
  if (total <= 0) {
    return { page: 1, totalPages: 1, start: 0, end: 0 };
  }
  const totalPages = Math.ceil(total / safeSize);
  const safePage = Math.min(Math.max(1, Math.floor(page || 1)), totalPages);
  const start = (safePage - 1) * safeSize;
  const end = Math.min(total, start + safeSize);
  return { page: safePage, totalPages, start, end };
}

interface PreparedMedEntry {
  med: Medicine;
  nameLower: string;
  barcodeLower: string;
  haystackLower: string;
  sellable: boolean;
}

interface PreparedMedIndex {
  az: PreparedMedEntry[];
  za?: PreparedMedEntry[];
}

const medIndexCache = new WeakMap<readonly Medicine[], PreparedMedIndex>();

function getPreparedMedicines(medicines: readonly Medicine[], sortAz: boolean): PreparedMedEntry[] {
  let idx = medIndexCache.get(medicines);
  if (!idx) {
    const az: PreparedMedEntry[] = medicines.map((med) => ({
      med,
      nameLower: med.name.toLowerCase(),
      barcodeLower: med.barcode ? med.barcode.toLowerCase() : '',
      haystackLower: `${med.name} ${med.category} ${med.medicineType || ''} ${med.barcode || ''}`.toLowerCase(),
      sellable: med.stock > 0 && med.sellPrice > 0,
    }));
    az.sort((a, b) => compareNameID(a.med.name, b.med.name));
    idx = { az };
    medIndexCache.set(medicines, idx);
  }
  if (sortAz) return idx.az;
  if (!idx.za) {
    idx.za = [...idx.az].sort((a, b) => compareNameID(b.med.name, a.med.name));
  }
  return idx.za;
}

export function filterAndRankMedicines(
  medicines: readonly Medicine[],
  rawQuery: string,
  opts: { sortAz?: boolean; prioritizeSellable?: boolean; predicate?: (m: Medicine) => boolean } = {}
): Medicine[] {
  const { sortAz = true, prioritizeSellable = false, predicate } = opts;
  const q = rawQuery.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const entries = getPreparedMedicines(medicines, sortAz);
  const bucketCount = prioritizeSellable ? 10 : 5;
  const buckets: Medicine[][] = Array.from({ length: bucketCount }, () => []);

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (predicate && !predicate(entry.med)) continue;

    let score = 0;
    if (tokens.length > 0) {
      let matchedAll = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!entry.haystackLower.includes(tokens[t])) {
          matchedAll = false;
          break;
        }
      }
      if (!matchedAll) continue;

      if (entry.barcodeLower && entry.barcodeLower === q) {
        score = 0;
      } else if (entry.nameLower.startsWith(q)) {
        score = 1;
      } else if (entry.nameLower.startsWith(tokens[0])) {
        score = 2;
      } else if (entry.nameLower.includes(q) || tokens.every((t) => entry.nameLower.includes(t))) {
        score = 3;
      } else {
        score = 4;
      }
    }

    const bucketIdx = prioritizeSellable ? score * 2 + (entry.sellable ? 0 : 1) : score;
    buckets[bucketIdx].push(entry.med);
  }

  if (bucketCount === 5 && tokens.length === 0) return buckets[0];
  const out: Medicine[] = [];
  for (let b = 0; b < buckets.length; b++) {
    const arr = buckets[b];
    for (let j = 0; j < arr.length; j++) out.push(arr[j]);
  }
  return out;
}

export interface AuthErrorInfo {
  title: string;
  message: string;
  tone: 'warning' | 'error';
}

export function formatAuthError(err: unknown): AuthErrorInfo {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const raw = typeof err === 'object' && err !== null && 'message' in err ? String((err as { message?: unknown }).message || '') : '';
  const haystack = `${code} ${raw}`.toLowerCase();

  if (haystack.includes('auth/popup-closed-by-user') || haystack.includes('auth/cancelled-popup-request')) {
    return {
      title: 'Login dibatalkan',
      message: 'Jendela login Google ditutup sebelum selesai. Klik tombol di bawah untuk mencoba lagi.',
      tone: 'warning',
    };
  }
  if (haystack.includes('auth/popup-blocked')) {
    return {
      title: 'Popup diblokir browser',
      message: 'Izinkan popup untuk situs ini di pengaturan browser, lalu klik Masuk dengan Google lagi.',
      tone: 'warning',
    };
  }
  if (haystack.includes('auth/network-request-failed')) {
    return {
      title: 'Koneksi bermasalah',
      message: 'Tidak dapat terhubung ke Google. Periksa koneksi internet lalu coba lagi.',
      tone: 'error',
    };
  }
  if (haystack.includes('auth/unauthorized-domain')) {
    return {
      title: 'Domain belum diizinkan',
      message: 'Domain situs ini belum terdaftar di Firebase Auth. Hubungi pemilik apotek.',
      tone: 'error',
    };
  }
  if (raw && !raw.startsWith('Firebase:')) {
    return { title: 'Login gagal', message: raw, tone: 'error' };
  }
  return {
    title: 'Login gagal',
    message: 'Terjadi kendala saat masuk dengan Google. Silakan coba lagi.',
    tone: 'error',
  };
}

export const MAX_INT32 = 2_147_483_647;

export function isWithinInt32Range(value: number, min = 0): boolean {
  return (
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= min &&
    value <= MAX_INT32
  );
}

export function assertInt32Range(value: number, label: string, min = 0): void {
  if (!isWithinInt32Range(value, min)) {
    throw new Error(
      `${label} harus berupa bilangan bulat antara ${min.toLocaleString('id-ID')} dan ${MAX_INT32.toLocaleString('id-ID')}`
    );
  }
}

export function mergeClosedIntoPastMonths(
  baseMonths: string[],
  closedMonths: string[],
  currentMonth: string = monthKeyID()
): string[] {
  const extras = closedMonths.filter(
    (b) => bulanValid(b) && b < currentMonth && !baseMonths.includes(b)
  );
  return Array.from(new Set([...baseMonths, ...extras])).sort().reverse();
}

export function cleanNumericDigits(raw: string): string {
  return raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

export function formatThousandID(raw: string): string {
  const digits = cleanNumericDigits(raw);
  return digits ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
}

export function parseThousandID(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

export function formatFullDateWIB(d: Date = new Date()): string {
  return WIB_FULL_DATE_FMT.format(Number.isNaN(d.getTime()) ? new Date() : d);
}

export function formatTimeWIB(d: Date = new Date()): string {
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  return `${WIB_TIME_FMT.format(safeDate).replace(/\./g, ':')} WIB`;
}

export function getWibGreeting(d: Date = new Date()): string {
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const parsedHour = Number.parseInt(WIB_HOUR_FMT.format(safeDate), 10);
  const hour = Number.isNaN(parsedHour)
    ? (safeDate.getUTCHours() + 7) % 24
    : parsedHour % 24;
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function titleCaseWord(word: string): string {
  if (!word) return '';
  if (word === word.toUpperCase() || word === word.toLowerCase()) {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const HONORIFIC_PREFIXES = new Set(['dr', 'drs', 'drg', 'apt', 'hj', 'prof']);

export function extractGreetingName(
  displayName?: string | null,
  email?: string | null
): string {
  const rawName = (displayName || '').trim();
  if (rawName && !rawName.includes('@')) {
    const tokens = rawName
      .split(/\s+/)
      .map((t) => t.replace(/^[^a-zA-Z0-9\u00C0-\u024F]+|[^a-zA-Z0-9\u00C0-\u024F]+$/g, ''))
      .filter((t) => /[a-zA-Z\u00C0-\u024F]/.test(t));
    const picked =
      tokens.find(
        (t) => t.length > 1 && !HONORIFIC_PREFIXES.has(t.toLowerCase())
      ) ?? tokens[0];
    if (picked) return titleCaseWord(picked);
  }

  const rawEmail = (email || '').trim();
  const localPart = rawEmail.includes('@') ? rawEmail.split('@')[0] : '';
  if (localPart) {
    const plusStripped = localPart.split('+')[0];
    const emailTokens = plusStripped
      .split(/[._-]+/)
      .map((t) => t.replace(/[^a-zA-Z\u00C0-\u024F]+/g, ''))
      .filter(Boolean);
    const picked = emailTokens.find((t) => t.length > 1) ?? emailTokens[0];
    if (picked) return titleCaseWord(picked);
  }

  return '';
}

export const DEFAULT_AUTHORITY_EMAILS = [
  'achmadhida66@gmail.com',
  'hanyrahayu19@gmail.com',
];

export const AUTHORITY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function parseAuthorityCachePayload(
  raw: string | null | undefined,
  nowMs: number = Date.now()
): { emails: string[]; ownerEmails: string[] } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const cachedAt = Number(parsed?.cachedAt);
    if (!Number.isFinite(cachedAt) || cachedAt <= 0 || nowMs - cachedAt > AUTHORITY_CACHE_TTL_MS) {
      return null;
    }
    const emails = normalizeEmailList(parsed?.emails);
    if (emails.length === 0) return null;
    // Fail-closed offline: never grant Owner privilege from localStorage.
    return {
      emails,
      ownerEmails: [],
    };
  } catch {
    return null;
  }
}

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function normalizeEmailList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = normalizeEmail(item);
    if (clean && clean.includes('@')) seen.add(clean);
  }
  return Array.from(seen);
}

/**
 * Resolves authority config consistently with firestore.rules:
 * - Missing doc falls back to default owners/emails.
 * - Existing doc preserves `emails` (even if empty) and resolves `ownerEmails`
 *   independently, falling back ONLY to default owners (never `emails[0]`).
 */
export function resolveAuthorityConfigDoc(
  exists: boolean,
  data?: Record<string, any> | null
): { emails: string[]; ownerEmails: string[] } {
  if (!exists) {
    return {
      emails: [...DEFAULT_AUTHORITY_EMAILS],
      ownerEmails: [...DEFAULT_AUTHORITY_EMAILS],
    };
  }
  const emails = normalizeEmailList(data?.emails);
  const parsedOwners = normalizeEmailList(data?.ownerEmails);
  return {
    emails,
    ownerEmails:
      parsedOwners.length > 0 ? parsedOwners : [...DEFAULT_AUTHORITY_EMAILS],
  };
}

export function isEmailAuthorized(
  email: string | null | undefined,
  allowed: string[],
  ownerAllowed: string[] = []
): boolean {
  const norm = normalizeEmail(email);
  return (
    Boolean(norm) && (allowed.includes(norm) || ownerAllowed.includes(norm))
  );
}

export const PIN_MAX_FAILED_ATTEMPTS = 5;
export const PIN_COOLDOWN_MS = 30 * 1000;
export const PIN_LOCK_STATE_KEY = 'apotek_lestari_pin_lock_state_v1';
export const LEGACY_PIN_LOCK_KEY = 'apotek_lestari_pin_lock_until';

export interface PinLockState {
  failedAttempts: number;
  lockedUntil: number;
}

export interface PinLockStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export function readPinLockState(
  storage?: PinLockStorageLike | null,
  legacySessionStorage?: PinLockStorageLike | null,
  nowMs: number = Date.now()
): PinLockState {
  let failedAttempts = 0;
  let lockedUntil = 0;

  try {
    const raw = storage?.getItem(PIN_LOCK_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const rawFails = Number(parsed?.failedAttempts);
      if (Number.isFinite(rawFails) && rawFails > 0) {
        failedAttempts = Math.min(PIN_MAX_FAILED_ATTEMPTS, Math.trunc(rawFails));
      }
      const rawUntil = Number(parsed?.lockedUntil);
      if (Number.isFinite(rawUntil) && rawUntil > nowMs) {
        lockedUntil = Math.trunc(rawUntil);
      } else if (Number.isFinite(rawUntil) && rawUntil > 0 && rawUntil <= nowMs) {
        failedAttempts = 0;
        storage?.removeItem?.(PIN_LOCK_STATE_KEY);
      }
    }
  } catch {
    // ignore storage/parse errors
  }

  try {
    const legacyRaw = Number(legacySessionStorage?.getItem(LEGACY_PIN_LOCK_KEY) || 0);
    if (Number.isFinite(legacyRaw) && legacyRaw > nowMs) {
      lockedUntil = Math.max(lockedUntil, Math.trunc(legacyRaw));
      failedAttempts = Math.max(failedAttempts, PIN_MAX_FAILED_ATTEMPTS);
    }
  } catch {
    // ignore storage errors
  }

  return { failedAttempts, lockedUntil };
}

export function writePinLockState(
  state: PinLockState,
  storage?: PinLockStorageLike | null,
  legacySessionStorage?: PinLockStorageLike | null,
  nowMs: number = Date.now()
): void {
  const safeFails = Math.max(
    0,
    Math.min(PIN_MAX_FAILED_ATTEMPTS, Math.trunc(state.failedAttempts) || 0)
  );
  const safeUntil =
    Number.isFinite(state.lockedUntil) && state.lockedUntil > nowMs
      ? Math.trunc(state.lockedUntil)
      : 0;

  try {
    if (safeFails === 0 && safeUntil === 0) {
      storage?.removeItem?.(PIN_LOCK_STATE_KEY);
    } else {
      storage?.setItem(
        PIN_LOCK_STATE_KEY,
        JSON.stringify({ failedAttempts: safeFails, lockedUntil: safeUntil })
      );
    }
  } catch {
    // ignore storage errors
  }

  try {
    if (safeUntil === 0) {
      legacySessionStorage?.removeItem?.(LEGACY_PIN_LOCK_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function recordPinFailure(
  prev: PinLockState,
  nowMs: number = Date.now()
): PinLockState & { justLocked: boolean } {
  const nextFails = Math.max(0, Math.trunc(prev.failedAttempts) || 0) + 1;
  if (nextFails >= PIN_MAX_FAILED_ATTEMPTS) {
    return {
      failedAttempts: PIN_MAX_FAILED_ATTEMPTS,
      lockedUntil: nowMs + PIN_COOLDOWN_MS,
      justLocked: true,
    };
  }
  return {
    failedAttempts: nextFails,
    lockedUntil: 0,
    justLocked: false,
  };
}

export function normalizePinLength(raw: unknown): 4 | 5 | 6 | undefined {
  const n = Number(raw);
  return n === 4 || n === 5 || n === 6 ? n : undefined;
}

export function resolvePinAutoSubmitLength(pinLength?: number | null): 4 | 5 | 6 {
  return normalizePinLength(pinLength) ?? 6;
}
