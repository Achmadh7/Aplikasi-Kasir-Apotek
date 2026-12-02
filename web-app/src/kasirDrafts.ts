import type { Medicine, Sale } from './types.ts';

export type PaymentMethod = Sale['paymentMethod'];

export interface CartEntry {
  medicineId: number;
  qty: number;
  useWholesale: boolean;
}

export interface HeldTransaction {
  id: string;
  label: string;
  createdAt: number;
  items: CartEntry[];
  paymentMethod: PaymentMethod;
  amountPaidStr: string;
}

export const HELD_CART_STORAGE_KEY = 'apotek_kasir_held_v1';
const MAX_HELD_CARTS = 12;

const WIB_TIME_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatTimeWibShort(ts: number): string {
  const safe = Number.isFinite(ts) ? new Date(ts) : new Date();
  return `${WIB_TIME_FMT.format(safe)} WIB`;
}

/**
 * Validates and merges held cart items against current live inventory so stale or
 * depleted medicines never enter the active cashier cart.
 */
export function sanitizeHeldCart(
  items: readonly CartEntry[],
  medById: ReadonlyMap<number, Medicine>
): { validItems: CartEntry[]; droppedCount: number; clampedCount: number } {
  const merged = new Map<number, CartEntry>();
  let droppedCount = 0;
  let clampedCount = 0;

  for (const raw of items) {
    const med = medById.get(raw.medicineId);
    if (!med || med.stock <= 0 || med.sellPrice <= 0) {
      droppedCount += 1;
      continue;
    }

    const reqQty = Math.max(1, Math.floor(raw.qty || 1));
    const existing = merged.get(med.id);
    const combinedQty = (existing?.qty || 0) + reqQty;
    const boundedQty = Math.min(med.stock, combinedQty);
    if (boundedQty < combinedQty) {
      clampedCount += 1;
    }

    const useWholesale =
      (existing?.useWholesale || Boolean(raw.useWholesale)) &&
      med.wholesalePrice > 0;

    merged.set(med.id, {
      medicineId: med.id,
      qty: boundedQty,
      useWholesale,
    });
  }

  return {
    validItems: Array.from(merged.values()),
    droppedCount,
    clampedCount,
  };
}

/**
 * Generates an identifiable, factual label for a held transaction using its
 * WIB timestamp and primary item name.
 */
export function buildHeldLabel(
  items: readonly CartEntry[],
  medById: ReadonlyMap<number, Medicine>,
  createdAt = Date.now()
): string {
  const firstItem = items.find((i) => medById.has(i.medicineId));
  const firstName = firstItem ? medById.get(firstItem.medicineId)?.name : 'Transaksi';
  const extraCount = Math.max(0, items.length - 1);
  const timeTag = formatTimeWibShort(createdAt);
  return extraCount > 0
    ? `${timeTag} - ${firstName} (+${extraCount} obat)`
    : `${timeTag} - ${firstName}`;
}

export function createHeldTransaction(
  items: readonly CartEntry[],
  paymentMethod: PaymentMethod,
  amountPaidStr: string,
  medById: ReadonlyMap<number, Medicine>,
  now = Date.now()
): HeldTransaction {
  return {
    id: `held-${now}-${Math.random().toString(36).slice(2, 7)}`,
    label: buildHeldLabel(items, medById, now),
    createdAt: now,
    items: items.map((c) => ({ ...c })),
    paymentMethod,
    amountPaidStr,
  };
}

function isPaymentMethod(v: unknown): v is PaymentMethod {
  return v === 'Tunai' || v === 'QRIS' || v === 'Transfer';
}

export function loadHeldTransactions(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): HeldTransaction[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(HELD_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is HeldTransaction =>
          Boolean(entry) &&
          typeof entry.id === 'string' &&
          typeof entry.label === 'string' &&
          typeof entry.createdAt === 'number' &&
          Array.isArray(entry.items) &&
          entry.items.length > 0 &&
          isPaymentMethod(entry.paymentMethod)
      )
      .slice(0, MAX_HELD_CARTS);
  } catch {
    return [];
  }
}

export function saveHeldTransactions(
  list: readonly HeldTransaction[],
  storage: Pick<Storage, 'setItem'> | null | undefined =
    typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(
      HELD_CART_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_HELD_CARTS))
    );
  } catch {
    // Ignore storage quota or private-browsing errors cleanly
  }
}
