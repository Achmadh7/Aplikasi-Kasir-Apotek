import type { CashEntry, Medicine, Sale, SaleItem } from './types.ts';

export class GoApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status: number = 0) {
    super(message);
    this.name = 'GoApiError';
    this.code = code;
    this.status = status;
  }
}

export class GoStockConflictError extends Error {
  remoteId: string;
  serverStock: number;
  constructor(message: string, remoteId: string, serverStock: number) {
    super(message);
    this.name = 'GoStockConflictError';
    this.remoteId = remoteId;
    this.serverStock = serverStock;
  }
}

export interface GoSyncPullPayload {
  meta: {
    sharedResetAt: number;
    closedMonths: string[];
    closedMonthsUpdatedAt: number;
  };
  collections: Record<string, Array<{ id: string; data: Record<string, any> }>>;
}

export function resolveApiBaseUrl(raw?: string): string | null {
  const candidate =
    typeof raw === 'string'
      ? raw
      : typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL
        ? String((import.meta as any).env.VITE_API_BASE_URL)
        : '';
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  if (trimmed === '/' || trimmed.toLowerCase() === 'same-origin') {
    return typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '/';
  }
  const normalized = trimmed.replace(/\/+$/, '');
  return normalized ? normalized : null;
}

export function isGoBackendEnabled(override?: string): boolean {
  return resolveApiBaseUrl(override) !== null;
}

function mapHttpCode(status: number, bodyCode?: string): string {
  if (bodyCode === 'closed_month' || status === 403) return 'permission-denied';
  if (status === 401) return 'unauthenticated';
  if (status === 408 || status === 429 || status === 502 || status === 503 || status === 504) {
    return status === 429 ? 'resource-exhausted' : 'unavailable';
  }
  return bodyCode || 'internal';
}

export async function requestGoJson<T>(
  baseUrl: string,
  path: string,
  idToken: string,
  options?: {
    method?: string;
    body?: unknown;
    fetchImpl?: typeof fetch;
  }
): Promise<T> {
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  if (!fetchFn) {
    throw new GoApiError('Fetch API tidak tersedia', 'unavailable', 0);
  }
  const prefix = baseUrl === '/' ? '' : baseUrl.replace(/\/+$/, '');
  const url = `${prefix}${path}`;
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: options?.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        ...(options?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err: any) {
    throw new GoApiError(
      err?.message || 'Gagal menghubungi API backend Go',
      'unavailable',
      0
    );
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 409 && data?.code === 'stock_conflict') {
      throw new GoStockConflictError(
        String(data.error || 'Stok di server tidak mencukupi'),
        String(data.remoteId || ''),
        Number(data.serverStock) || 0
      );
    }
    const msg = String(data?.error || `Permintaan API gagal (${res.status})`);
    throw new GoApiError(msg, mapHttpCode(res.status, data?.code), res.status);
  }

  return data as T;
}

// Short coalescing cache so 7 concurrent collection fetches in store.tsx share 1 GET /api/v1/sync/pull call.
let pendingPullKey = '';
let pendingPullExpiresAt = 0;
let pendingPullPromise: Promise<GoSyncPullPayload> | null = null;

export function clearPullCoalesceCache() {
  pendingPullKey = '';
  pendingPullExpiresAt = 0;
  pendingPullPromise = null;
}

export async function pullSyncViaGoApi(
  baseUrl: string,
  idToken: string,
  sinceMs: number = 0,
  fetchImpl?: typeof fetch
): Promise<GoSyncPullPayload> {
  const cleanSince = Math.max(0, Math.trunc(sinceMs || 0));
  const key = `${baseUrl.replace(/\/+$/, '')}|${cleanSince}`;
  const now = Date.now();
  if (!fetchImpl && pendingPullPromise && pendingPullKey === key && now < pendingPullExpiresAt) {
    return pendingPullPromise;
  }
  const reqPromise = requestGoJson<GoSyncPullPayload>(
    baseUrl,
    `/api/v1/sync/pull?since=${cleanSince}`,
    idToken,
    { fetchImpl }
  );
  if (!fetchImpl) {
    pendingPullKey = key;
    pendingPullExpiresAt = now + 2000;
    pendingPullPromise = reqPromise.finally(() => {
      if (pendingPullPromise === reqPromise) {
        pendingPullExpiresAt = Date.now() + 1200;
      }
    });
  }
  return reqPromise;
}

export async function fetchSyncMetaViaGoApi(
  baseUrl: string,
  idToken: string,
  fetchImpl?: typeof fetch
): Promise<{
  sharedResetAt: number;
  closedMonths: string[];
  closedMonthsUpdatedAt: number;
}> {
  return requestGoJson(baseUrl, '/api/v1/sync/meta', idToken, { fetchImpl });
}

export async function checkoutViaGoApi(
  baseUrl: string,
  idToken: string,
  params: {
    deductions: Array<{ medicine: Medicine; qty: number }>;
    sale: Sale;
    items: SaleItem[];
    cash: CashEntry;
    nowMs: number;
  },
  mappers: {
    obatToMap: (m: Medicine) => Record<string, any>;
    penjualanToMap: (s: Sale) => Record<string, any>;
    itemJualToMap: (it: SaleItem) => Record<string, any>;
    kasToMap: (c: CashEntry) => Record<string, any>;
  },
  fetchImpl?: typeof fetch
): Promise<Map<string, { stock: number; updatedAt: number }>> {
  const payload = {
    deductions: params.deductions.map((d) => ({
      medicineRemoteId: d.medicine.remoteId,
      medicineName: d.medicine.name,
      qty: d.qty,
      fallbackStock: d.medicine.stock,
      medicineDoc: mappers.obatToMap(d.medicine),
    })),
    sale: mappers.penjualanToMap(params.sale),
    items: params.items.map((it) => mappers.itemJualToMap(it)),
    cash: mappers.kasToMap(params.cash),
    nowMs: params.nowMs,
  };

  const resp = await requestGoJson<{
    stocks: Record<string, { stock: number; updatedAt: number }>;
  }>(baseUrl, '/api/v1/sales/checkout', idToken, {
    method: 'POST',
    body: payload,
    fetchImpl,
  });

  const out = new Map<string, { stock: number; updatedAt: number }>();
  for (const [remoteId, entry] of Object.entries(resp?.stocks || {})) {
    out.set(remoteId, {
      stock: Number(entry.stock) || 0,
      updatedAt: Number(entry.updatedAt) || params.nowMs,
    });
  }
  return out;
}

export async function pushDocsViaGoApi(
  baseUrl: string,
  idToken: string,
  colName: string,
  items: Array<{ remoteId: string; data: Record<string, any> }>,
  fetchImpl?: typeof fetch
): Promise<void> {
  for (let i = 0; i < items.length; i += 400) {
    await requestGoJson(baseUrl, '/api/v1/sync/push', idToken, {
      method: 'POST',
      body: {
        collection: colName,
        items: items.slice(i, i + 400),
      },
      fetchImpl,
    });
  }
}

export async function pushClosedMonthsViaGoApi(
  baseUrl: string,
  idToken: string,
  closedMonths: string[],
  updatedAt: number,
  fetchImpl?: typeof fetch
): Promise<void> {
  await requestGoJson(baseUrl, '/api/v1/tutup-buku', idToken, {
    method: 'POST',
    body: { closedMonths, updatedAt },
    fetchImpl,
  });
}

export async function fetchAuthorityConfigViaGoApi(
  baseUrl: string,
  idToken: string,
  fetchImpl?: typeof fetch
): Promise<{ emails: string[]; ownerEmails: string[] }> {
  return requestGoJson(baseUrl, '/api/v1/authority/config', idToken, { fetchImpl });
}

export async function saveAuthorityConfigViaGoApi(
  baseUrl: string,
  idToken: string,
  emails: string[],
  ownerEmails: string[],
  fetchImpl?: typeof fetch
): Promise<{ emails: string[]; ownerEmails: string[] }> {
  return requestGoJson(baseUrl, '/api/v1/authority/config', idToken, {
    method: 'PUT',
    body: { emails, ownerEmails },
    fetchImpl,
  });
}

export async function fetchAuthorityPinStatusViaGoApi(
  baseUrl: string,
  idToken: string,
  fetchImpl?: typeof fetch
): Promise<{ exists: boolean; pinLength?: number }> {
  return requestGoJson(baseUrl, '/api/v1/authority/pin/status', idToken, { fetchImpl });
}

export async function verifyAuthorityPinViaGoApi(
  baseUrl: string,
  idToken: string,
  pin: string,
  fetchImpl?: typeof fetch
): Promise<{ valid: boolean; pinLength?: number }> {
  return requestGoJson(baseUrl, '/api/v1/authority/pin/verify', idToken, {
    method: 'POST',
    body: { pin },
    fetchImpl,
  });
}

export async function saveAuthorityPinViaGoApi(
  baseUrl: string,
  idToken: string,
  pin: string,
  fetchImpl?: typeof fetch
): Promise<{ exists: boolean; pinLength?: number }> {
  return requestGoJson(baseUrl, '/api/v1/authority/pin', idToken, {
    method: 'PUT',
    body: { pin },
    fetchImpl,
  });
}

export async function resetSharedDataViaGoApi(
  baseUrl: string,
  idToken: string,
  resetAt: number,
  fetchImpl?: typeof fetch
): Promise<void> {
  await requestGoJson(baseUrl, '/api/v1/sync/reset', idToken, {
    method: 'POST',
    body: { resetAt },
    fetchImpl,
  });
}
