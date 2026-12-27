import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseAndValidateBackupJson } from '../src/backup.ts';
import {
  HELD_CART_STORAGE_KEY,
  buildHeldLabel,
  createHeldTransaction,
  loadHeldTransactions,
  sanitizeHeldCart,
  saveHeldTransactions,
} from '../src/kasirDrafts.ts';
import {
  buildLabaExportRows,
  buildPbfExportData,
  buildStockExportRows,
  buildSupplierExportRows,
  parseMedicineSpreadsheet,
  sanitizeExcelCellValue,
} from '../src/excel.ts';
import {
  DELTA_OVERLAP_MS,
  REALTIME_MEDICINE_OVERLAP_MS,
  applyCloudResetEpoch,
  buildUpdatedMedicineFromImport,
  commitSaleIntoState,
  computeAtomicStockUpdates,
  computeDeltaSinceMs,
  computeRealtimeMedicineSinceMs,
  mergeCatalogStage1,
  mergeClosedMonthsLww,
  mergeMedicineDeltaRows,
  mergeSyncIntoState,
  nextMonotonicTimestamp,
  shouldPushRowForMonth,
} from '../src/syncMerge.ts';
import {
  AUTHORITY_CACHE_TTL_MS,
  DEFAULT_AUTHORITY_EMAILS,
  LEGACY_PIN_LOCK_KEY,
  MAX_INT32,
  PIN_COOLDOWN_MS,
  PIN_LOCK_STATE_KEY,
  PIN_MAX_FAILED_ATTEMPTS,
  assertInt32Range,
  cleanNumericDigits,
  compareNameID,
  extractGreetingName,
  filterAndRankMedicines,
  formatAuthError,
  formatFullDateWIB,
  formatLocaleDateTimeWIB,
  formatThousandID,
  getTimestampMs,
  getWibGreeting,
  isEmailAuthorized,
  isExpiryOnOrBeforeKey,
  isWithinInt32Range,
  mergeClosedIntoPastMonths,
  nextProgressiveLimit,
  paginateSlice,
  parseAuthorityCachePayload,
  parseThousandID,
  readPinLockState,
  recordPinFailure,
  resolveAuthorityConfigDoc,
  resolvePinAutoSubmitLength,
  writePinLockState,
} from '../src/types.ts';

let seq = 1;
const fakeGenId = (prefix) => `${prefix}-test-${seq++}`;

function sampleBackupObject() {
  return {
    version: 1,
    app: 'apotek-lestari',
    exportedAtMillis: 1700000000000,
    medicines: [
      {
        id: 1,
        name: 'Paracetamol 500mg',
        category: 'Pereda Nyeri',
        unit: 'Strip',
        buyPrice: 3000,
        sellPrice: 5000,
        wholesalePrice: 4500,
        stock: 20,
        expiryDate: '2027-12-31',
        barcode: '899123456',
        createdAt: '2026-11-01T02:00:00.000Z',
        remoteId: 'obat-1',
        updatedAt: 1000,
      },
    ],
    sales: [
      {
        id: 1,
        invoiceNo: 'INV - 01/11/26',
        total: 10000,
        paymentMethod: 'Tunai',
        amountPaid: 15000,
        changeAmount: 5000,
        createdAt: '2026-11-01T03:00:00.000Z',
        remoteId: 'jual-1',
        updatedAt: 1000,
      },
    ],
    saleItems: [
      {
        id: 1,
        saleId: 1,
        medicineId: 1,
        medicineName: 'Paracetamol 500mg',
        category: 'Pereda Nyeri',
        unit: 'Strip',
        qty: 2,
        price: 5000,
        priceType: 'ECER',
        buyPrice: 3000,
        subtotal: 10000,
        remoteId: 'jualitem-1',
        updatedAt: 1000,
      },
    ],
    cashEntries: [
      {
        id: 1,
        type: 'in',
        category: 'Penjualan',
        description: 'INV - 01/11/26',
        amount: 10000,
        source: 'sale',
        createdAt: '2026-11-01T03:00:00.000Z',
        remoteId: 'kas-1',
        updatedAt: 1000,
      },
    ],
    purchases: [
      {
        id: 1,
        pbfName: 'Kimia Farma',
        invoiceNo: 'KF-1',
        date: '2026-11-02',
        total: 33000,
        ppn: 3000,
        paymentType: 'CASH',
        dueDate: '',
        createdAt: '2026-11-02T04:00:00.000Z',
        remoteId: 'pbf-1',
        updatedAt: 1000,
      },
    ],
    purchaseItems: [
      {
        id: 1,
        purchaseId: 1,
        medicineName: 'Paracetamol 500mg',
        qty: 10,
        unit: 'Strip',
        buyPrice: 3000,
        subtotal: 30000,
        remoteId: 'pbfitem-1',
        updatedAt: 1000,
      },
    ],
    suppliers: [
      {
        id: 1,
        name: 'Kimia Farma',
        contact: '081234',
        createdAt: '2026-11-01T01:00:00.000Z',
        remoteId: 'pemasok-1',
        updatedAt: 1000,
      },
    ],
    closedMonths: ['2026-10', 'invalid-month'],
  };
}

test('parseAndValidateBackupJson parses valid backup and bumps updatedAt to restore time', () => {
  const nowMs = 9999999;
  const parsed = parseAndValidateBackupJson(JSON.stringify(sampleBackupObject()), fakeGenId, nowMs);
  assert.equal(parsed.medicines.length, 1);
  assert.equal(parsed.medicines[0].updatedAt, nowMs);
  assert.equal(parsed.sales[0].kotor, true);
  assert.deepEqual(parsed.closedMonths, ['2026-10']);
});

test('parseAndValidateBackupJson rejects tampered math, negative numbers, orphans, and duplicates', () => {
  const badSub = sampleBackupObject();
  badSub.saleItems[0].subtotal = 1;
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify(badSub), fakeGenId, 1000), /subtotal/);

  const badTotal = sampleBackupObject();
  badTotal.sales[0].total = 9999;
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify(badTotal), fakeGenId, 1000), /total/);

  const badPaid = sampleBackupObject();
  badPaid.sales[0].amountPaid = 5000;
  badPaid.sales[0].changeAmount = 0;
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify(badPaid), fakeGenId, 1000), /amountPaid/);

  const badNeg = sampleBackupObject();
  badNeg.medicines[0].stock = -5;
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify(badNeg), fakeGenId, 1000), /di luar batas/);

  const badOrphan = sampleBackupObject();
  badOrphan.saleItems[0].saleId = 999;
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify(badOrphan), fakeGenId, 1000), /saleId 999/);

  const badBarcode = sampleBackupObject();
  badBarcode.medicines.push({ ...badBarcode.medicines[0], id: 2, remoteId: 'obat-2' });
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify(badBarcode), fakeGenId, 1000), /Barcode duplikat/);

  const badType = sampleBackupObject();
  badType.cashEntries[0].type = 'transfer';
  assert.throws(() => parseAndValidateBackupJson(JSON.stringify(badType), fakeGenId, 1000), /type harus/);
});

test('applyCloudResetEpoch wipes pre-reset rows and preserves post-reset mutations', () => {
  const db = {
    medicines: [
      { id: 1, remoteId: 'obat-old', updatedAt: 500, terhapus: false, kotor: true, name: 'Lama', category: 'Umum', unit: 'Strip', buyPrice: 1, sellPrice: 2, wholesalePrice: 0, stock: 5, expiryDate: null, barcode: null, createdAt: '' },
      { id: 2, remoteId: 'obat-new', updatedAt: 2000, terhapus: false, kotor: true, name: 'Baru', category: 'Umum', unit: 'Strip', buyPrice: 1, sellPrice: 2, wholesalePrice: 0, stock: 5, expiryDate: null, barcode: null, createdAt: '' },
    ],
    sales: [{ id: 1, remoteId: 'jual-old', updatedAt: 500, terhapus: false, kotor: false, invoiceNo: 'INV', total: 2, paymentMethod: 'Tunai', amountPaid: 2, changeAmount: 0, createdAt: '' }],
    saleItems: [],
    cashEntries: [],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: ['2026-10'],
    lastSyncAt: 400,
    lastResetSeenAt: 0,
    pendingCloudReplaceAt: 500,
  };

  const next = applyCloudResetEpoch(db, 1000);
  assert.equal(next.medicines.length, 1);
  assert.equal(next.medicines[0].remoteId, 'obat-new');
  assert.equal(next.sales.length, 0);
  assert.deepEqual(next.closedMonths, []);
  assert.equal(next.lastResetSeenAt, 1000);
  assert.equal(next.pendingCloudReplaceAt, 0);
});

test('mergeSyncIntoState clears matching replaceHandledAt and keeps newer restore', () => {
  const base = {
    medicines: [],
    sales: [],
    saleItems: [],
    cashEntries: [],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: [],
    lastSyncAt: 0,
    pendingCloudReplaceAt: 5000,
    lastResetSeenAt: 0,
  };
  const emptyRemote = { obat: [], penjualan: [], pbf: [], kas: [], pemasok: [], penjualan_item: [], pbf_item: [] };
  const emptyPush = { medicines: new Map(), sales: new Map(), purchases: new Map(), cashEntries: new Map(), suppliers: new Map(), saleItems: new Map(), purchaseItems: new Map() };
  const nopMappers = {
    obatFromMap: () => null,
    penjualanFromMap: () => null,
    pbfFromMap: () => null,
    kasFromMap: () => null,
    pemasokFromMap: () => null,
    itemJualFromMap: () => null,
    itemPbfFromMap: () => null,
  };

  const cleared = mergeSyncIntoState(base, emptyRemote, emptyPush, nopMappers, 6000, { replaceHandledAt: 5000 });
  assert.equal(cleared.nextDb.pendingCloudReplaceAt, 0);

  const newerRestore = { ...base, pendingCloudReplaceAt: 7000 };
  const kept = mergeSyncIntoState(newerRestore, emptyRemote, emptyPush, nopMappers, 8000, { replaceHandledAt: 5000 });
  assert.equal(kept.nextDb.pendingCloudReplaceAt, 7000);
});

test('computeDeltaSinceMs uses overlap window for auto-sync and falls back to full pull when needed', () => {
  const okBase = {
    lastSyncAt: 1_000_000,
    alreadyMigrated: true,
    pendingCloudReplaceAt: 0,
    remoteResetAt: 500,
    lastResetSeenAt: 500,
    forceFull: false,
  };
  assert.equal(computeDeltaSinceMs(okBase), 1_000_000 - DELTA_OVERLAP_MS);
  assert.equal(computeDeltaSinceMs({ ...okBase, lastSyncAt: 5000 }), 0);
  assert.equal(computeDeltaSinceMs({ ...okBase, lastSyncAt: 0 }), 0);
  assert.equal(computeDeltaSinceMs({ ...okBase, alreadyMigrated: false }), 0);
  assert.equal(computeDeltaSinceMs({ ...okBase, pendingCloudReplaceAt: 999 }), 0);
  assert.equal(computeDeltaSinceMs({ ...okBase, remoteResetAt: 600 }), 0);
  assert.equal(computeDeltaSinceMs({ ...okBase, forceFull: true }), 0);
});

test('nextProgressiveLimit clamps batches cleanly and compareNameID sorts numerically', () => {
  assert.equal(nextProgressiveLimit(0, 60, 0), 0);
  assert.equal(nextProgressiveLimit(60, 60, 1609), 120);
  assert.equal(nextProgressiveLimit(1580, 60, 1609), 1609);
  assert.equal(nextProgressiveLimit(-10, 50, 25), 25);

  const sorted = ['Obat 10', 'Obat 2', 'amoxicillin'].sort(compareNameID);
  assert.deepEqual(sorted, ['amoxicillin', 'Obat 2', 'Obat 10']);
});

test('filterAndRankMedicines matches multi-token queries, ranks prefixes, and prioritizes sellable items', () => {
  const mk = (id, name, stock, sellPrice, barcode = null) => ({
    id,
    name,
    category: 'Obat Bebas',
    medicineType: 'Analgesik',
    unit: 'Strip',
    buyPrice: 0,
    sellPrice,
    wholesalePrice: 0,
    stock,
    expiryDate: null,
    barcode,
    createdAt: '2026-11-01T00:00:00.000Z',
    remoteId: `m-${id}`,
    updatedAt: 1,
    terhapus: false,
    kotor: false,
  });

  const meds = [
    mk(1, 'DEXTRAL 500 PARACETAMOL', 20, 8000),
    mk(2, 'PARACETAMOL 500MG TAB', 0, 0),
    mk(3, 'PARACETAMOL 500MG KAP', 15, 4000),
    mk(4, 'AMOXICILLIN 500MG', 10, 6000, '8990001'),
  ];

  // Multi-token match ranks name prefix ahead of middle match, and sellable first in Kasir
  const kasirRes = filterAndRankMedicines(meds, 'para 500', { prioritizeSellable: true });
  assert.deepEqual(
    kasirRes.map((m) => m.name),
    ['PARACETAMOL 500MG KAP', 'PARACETAMOL 500MG TAB', 'DEXTRAL 500 PARACETAMOL']
  );

  // Empty query in Kasir surfaces ready-to-sell items ahead of unpriced/empty stock
  const kasirDefault = filterAndRankMedicines(meds, '', { prioritizeSellable: true });
  assert.equal(kasirDefault[kasirDefault.length - 1].name, 'PARACETAMOL 500MG TAB');

  // Exact barcode wins top rank
  const byBarcode = filterAndRankMedicines(meds, '8990001');
  assert.deepEqual(byBarcode.map((m) => m.name), ['AMOXICILLIN 500MG']);
});

test('computeAtomicStockUpdates prevents concurrent oversell and handles clock skew monotonically', () => {
  const med = {
    id: 1,
    name: 'Paracetamol 500mg',
    category: 'Obat Bebas',
    medicineType: 'Analgesik',
    unit: 'Strip',
    buyPrice: 2000,
    sellPrice: 4000,
    wholesalePrice: 3500,
    stock: 10,
    expiryDate: null,
    barcode: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    remoteId: 'obat-1',
    updatedAt: 5000,
    terhapus: false,
    kotor: false,
  };
  const toMap = (m) => ({ ...m });

  // Cashier A sells 2 from server stock 10 -> 8
  const resA = computeAtomicStockUpdates(
    [{ medicine: med, qty: 2 }],
    [{ exists: true, data: { remoteId: 'obat-1', stock: 10, updatedAt: 5000, terhapus: false } }],
    6000,
    toMap
  );
  assert.equal(resA.ok, true);
  assert.equal(resA.updates[0].stock, 8);
  assert.equal(resA.updates[0].updatedAt, 6000);

  // Cashier B (stale local stock 10, slower clock 5500) retries against server stock 8 buying 3 -> 5, updatedAt 6001
  const resB = computeAtomicStockUpdates(
    [{ medicine: med, qty: 3 }],
    [{ exists: true, data: resA.updates[0].docData }],
    5500,
    toMap
  );
  assert.equal(resB.ok, true);
  assert.equal(resB.updates[0].stock, 5);
  assert.equal(resB.updates[0].updatedAt, 6001);

  // Cashier C tries buying 6 against server stock 5 -> rejected with exact remaining stock 5
  const resC = computeAtomicStockUpdates(
    [{ medicine: med, qty: 6 }],
    [{ exists: true, data: resB.updates[0].docData }],
    7000,
    toMap
  );
  assert.equal(resC.ok, false);
  assert.equal(resC.serverStock, 5);
  assert.equal(resC.remoteId, 'obat-1');
});

test('mergeMedicineDeltaRows applies newer remote stock and ignores self-echo or older docs', () => {
  const med = {
    id: 1,
    name: 'Paracetamol 500mg',
    category: 'Obat Bebas',
    medicineType: '',
    unit: 'Strip',
    buyPrice: 2000,
    sellPrice: 4000,
    wholesalePrice: 0,
    stock: 10,
    expiryDate: null,
    barcode: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    remoteId: 'obat-1',
    updatedAt: 5000,
    terhapus: false,
    kotor: false,
  };
  const db = {
    medicines: [med],
    sales: [],
    saleItems: [],
    cashEntries: [],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: [],
    lastSyncAt: 5000,
  };
  const fromMap = (m, localId) => ({ ...med, ...m, id: localId, kotor: false });

  // Self-echo with same updatedAt returns exact same reference (no spurious re-render)
  const echo = mergeMedicineDeltaRows(db, [{ id: 'obat-1', data: { ...med, updatedAt: 5000 } }], fromMap);
  assert.equal(echo, db);

  // Newer remote stock deduction from another cashier updates immediately
  const updated = mergeMedicineDeltaRows(
    db,
    [{ id: 'obat-1', data: { ...med, stock: 7, updatedAt: 6000 } }],
    fromMap
  );
  assert.notEqual(updated, db);
  assert.equal(updated.medicines[0].stock, 7);
  assert.equal(updated.medicines[0].updatedAt, 6000);
});

test('root and web-app firestore.rules stay identical, lock users web_* writes, enforce bounds/closedMonths, and firebase.ts uses shared apotek/main', () => {
  const webRules = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  const rootRules = fs.readFileSync(path.resolve('..', 'firestore.rules'), 'utf8');
  const firebaseSrc = fs.readFileSync(path.resolve('src', 'firebase.ts'), 'utf8');
  assert.equal(webRules, rootRules);
  assert.match(webRules, /!\(col in \['web_penjualan', 'web_penjualan_item'\]\)/);
  assert.match(webRules, /resource\.data\.source != 'sale' && request\.resource\.data\.source != 'sale'/);
  assert.match(webRules, /request\.resource\.data\.terhapus == false/);
  assert.match(webRules, /validEntityBase\(docId\)/);
  assert.match(webRules, /validCollectionPayload\(col\)/);
  assert.match(webRules, /!docInClosedMonth\(col, request\.resource\.data\)/);
  assert.match(webRules, /auth\.token\.auth_time \* 1000/);
  assert.match(webRules, /allow create, update: if !col\.matches\('web_\.\*'\)/);
  assert.doesNotMatch(firebaseSrc, /ACCOUNT_SCOPED_COLS/);
  assert.doesNotMatch(firebaseSrc, /doc\(db,\s*'users',\s*params\.uid/);
  assert.match(firebaseSrc, /webAllSharedMigratedAt/);
});

test('sanitizeExcelCellValue escapes formula prefixes including leading spaces and firebase.json defines CSP + security headers', () => {
  assert.equal(sanitizeExcelCellValue('=CMD|"/C calc"!A0'), '\'=CMD|"/C calc"!A0');
  assert.equal(sanitizeExcelCellValue('  =SUM(A1:A2)'), '\'  =SUM(A1:A2)');
  assert.equal(sanitizeExcelCellValue(' +1+1'), '\' +1+1');
  assert.equal(sanitizeExcelCellValue('+1+1'), '\'+1+1');
  assert.equal(sanitizeExcelCellValue('-2+3'), '\'-2+3');
  assert.equal(sanitizeExcelCellValue('@SUM(A1:A2)'), '\'@SUM(A1:A2)');
  assert.equal(sanitizeExcelCellValue('Paracetamol 500mg'), 'Paracetamol 500mg');
  assert.equal(sanitizeExcelCellValue(-5000), -5000);

  const fb = JSON.parse(fs.readFileSync(path.resolve('firebase.json'), 'utf8'));
  const globalRule = fb.hosting.headers.find((h) => h.source === '**');
  assert.ok(globalRule);
  const headerMap = Object.fromEntries(globalRule.headers.map((h) => [h.key, h.value]));
  assert.equal(headerMap['X-Content-Type-Options'], 'nosniff');
  assert.equal(headerMap['X-Frame-Options'], 'DENY');
  assert.equal(headerMap['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.match(headerMap['Content-Security-Policy'], /object-src 'none'/);
  assert.match(headerMap['Content-Security-Policy'], /frame-ancestors 'none'/);
});

test('formatAuthError maps raw Firebase auth errors into clear Indonesian messages', () => {
  const closed = formatAuthError({ code: 'auth/popup-closed-by-user', message: 'Firebase: Error (auth/popup-closed-by-user).' });
  assert.equal(closed.tone, 'warning');
  assert.doesNotMatch(closed.message, /Firebase:/);

  const blocked = formatAuthError({ code: 'auth/popup-blocked' });
  assert.equal(blocked.tone, 'warning');

  const net = formatAuthError({ code: 'auth/network-request-failed' });
  assert.equal(net.tone, 'error');

  const rawFb = formatAuthError({ message: 'Firebase: Error (auth/internal-error).' });
  assert.equal(rawFb.tone, 'error');
  assert.doesNotMatch(rawFb.message, /Firebase:/);
});

test('buildUpdatedMedicineFromImport skips unchanged rows and clears missing remoteId dirty flag cleanly', () => {
  const existing = {
    id: 1,
    name: 'Paracetamol 500mg',
    category: 'Obat Bebas',
    medicineType: 'Tablet',
    unit: 'Strip',
    buyPrice: 2000,
    sellPrice: 4000,
    wholesalePrice: 3500,
    stock: 20,
    expiryDate: '2027-12-31',
    barcode: '899123',
    createdAt: '2026-11-01T00:00:00.000Z',
    remoteId: 'obat-1',
    updatedAt: 1000,
    terhapus: false,
    kotor: false,
  };

  // Identical Excel row must return null so 1609 unchanged medicines do not dirty/re-sync
  const unchanged = buildUpdatedMedicineFromImport(
    existing,
    {
      name: ' Paracetamol 500mg ',
      category: 'Obat Bebas',
      medicineType: 'Tablet',
      unit: 'Strip',
      buyPrice: 2000,
      sellPrice: 4000,
      wholesalePrice: 3500,
      stock: 20,
      expiryDate: '2027-12-31',
      barcode: '899123',
    },
    '899123',
    9000
  );
  assert.equal(unchanged, null);

  // Changed stock bumps updatedAt and sets kotor: true
  const changed = buildUpdatedMedicineFromImport(
    existing,
    {
      name: 'Paracetamol 500mg',
      category: 'Obat Bebas',
      medicineType: 'Tablet',
      unit: 'Strip',
      buyPrice: 0,
      sellPrice: 0,
      wholesalePrice: 0,
      stock: 15,
      expiryDate: null,
      barcode: null,
    },
    null,
    9000
  );
  assert.ok(changed);
  assert.equal(changed.stock, 15);
  assert.equal(changed.sellPrice, 4000);
  assert.equal(changed.updatedAt, 9000);
  assert.equal(changed.kotor, true);

  // Dirty row without remoteId must clear kotor instead of leaving stillDirty true forever
  const baseWithOrphan = {
    medicines: [{ ...existing, remoteId: '', kotor: true }],
    sales: [],
    saleItems: [],
    cashEntries: [],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: [],
    lastSyncAt: 0,
  };
  const emptyRemote = { obat: [], penjualan: [], pbf: [], kas: [], pemasok: [], penjualan_item: [], pbf_item: [] };
  const emptyPush = { medicines: new Map(), sales: new Map(), purchases: new Map(), cashEntries: new Map(), suppliers: new Map(), saleItems: new Map(), purchaseItems: new Map() };
  const nopMappers = {
    obatFromMap: () => null,
    penjualanFromMap: () => null,
    pbfFromMap: () => null,
    kasFromMap: () => null,
    pemasokFromMap: () => null,
    itemJualFromMap: () => null,
    itemPbfFromMap: () => null,
  };
  const merged = mergeSyncIntoState(baseWithOrphan, emptyRemote, emptyPush, nopMappers, 9500);
  assert.equal(merged.stillDirty, false);
  assert.equal(merged.nextDb.medicines[0].kotor, false);
});

test('mergeSyncIntoState and nextMonotonicTimestamp keep slower-clock edits from reverting', () => {
  const remoteFutureTs = 2_000_000_000_000;
  const localClockBehind = 1_700_000_000_000;
  const fromMap = (m, localId) => ({
    id: localId,
    remoteId: m.remoteId,
    updatedAt: m.updatedAt,
    terhapus: Boolean(m.terhapus),
    kotor: false,
    name: m.name,
    category: m.category || 'Umum',
    medicineType: m.medicineType || '',
    unit: m.unit || 'Strip',
    buyPrice: m.buyPrice || 0,
    sellPrice: m.sellPrice || 0,
    wholesalePrice: m.wholesalePrice || 0,
    stock: m.stock || 0,
    expiryDate: m.expiryDate ?? null,
    barcode: m.barcode ?? null,
    createdAt: m.createdAt || '',
  });
  const nopMappers = {
    obatFromMap: fromMap,
    penjualanFromMap: () => null,
    pbfFromMap: () => null,
    kasFromMap: () => null,
    pemasokFromMap: () => null,
    itemJualFromMap: () => null,
    itemPbfFromMap: () => null,
  };
  const emptyRemote = { obat: [], penjualan: [], pbf: [], kas: [], pemasok: [], penjualan_item: [], pbf_item: [] };
  const emptyPush = { medicines: new Map(), sales: new Map(), purchases: new Map(), cashEntries: new Map(), suppliers: new Map(), saleItems: new Map(), purchaseItems: new Map() };

  // Device 2 pulls medicine created on Device 1 whose clock is ahead
  const base = {
    medicines: [],
    sales: [],
    saleItems: [],
    cashEntries: [],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: [],
    lastSyncAt: 0,
  };
  const remoteObatDoc = {
    id: 'obat-skew',
    data: { remoteId: 'obat-skew', name: 'Amoxicillin', stock: 10, updatedAt: remoteFutureTs, terhapus: false },
  };
  const pulled = mergeSyncIntoState(
    base,
    { ...emptyRemote, obat: [remoteObatDoc] },
    emptyPush,
    nopMappers,
    localClockBehind
  );
  // Cursor advances to maxRemoteUpdatedAt so next delta sync does not re-pull 1609 docs
  assert.equal(pulled.nextDb.lastSyncAt, remoteFutureTs);

  // Device 2 edits stock even though Date.now() is still behind remoteFutureTs
  const medPulled = pulled.nextDb.medicines[0];
  const editedAt = nextMonotonicTimestamp(localClockBehind, medPulled.updatedAt, pulled.nextDb.lastSyncAt);
  assert.equal(editedAt, remoteFutureTs + 1);
  const afterEdit = {
    ...pulled.nextDb,
    medicines: [{ ...medPulled, stock: 25, updatedAt: editedAt, kotor: true }],
  };

  // Realtime echo or older server snapshot does not overwrite edited stock
  const afterDelta = mergeMedicineDeltaRows(afterEdit, [remoteObatDoc], fromMap);
  assert.equal(afterDelta.medicines[0].stock, 25);
  assert.equal(afterDelta.medicines[0].kotor, true);
});

test('scoped resets isolate shared medicine reset from per-account sales and cash', () => {
  const db = {
    medicines: [
      { id: 1, remoteId: 'obat-old', updatedAt: 500, terhapus: false, kotor: false, name: 'Lama', category: 'Umum', unit: 'Strip', buyPrice: 1, sellPrice: 2, wholesalePrice: 0, stock: 5, expiryDate: null, barcode: null, createdAt: '' },
    ],
    sales: [
      { id: 1, remoteId: 'jual-akun2', updatedAt: 500, terhapus: false, kotor: false, invoiceNo: 'INV', total: 2000, paymentMethod: 'Tunai', amountPaid: 2000, changeAmount: 0, createdAt: '' },
    ],
    saleItems: [],
    cashEntries: [
      { id: 1, remoteId: 'kas-akun2', updatedAt: 500, terhapus: false, kotor: false, type: 'in', category: 'Penjualan', description: 'INV', amount: 2000, source: 'sale', createdAt: '' },
    ],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: ['2026-10'],
    lastSyncAt: 600,
    lastResetSeenAt: 0,
    lastUserResetSeenAt: 0,
  };

  // Owner resets shared medicines (sharedResetAt=1000) -> Account 2 keeps its own sales/cash/closedMonths
  const afterMedReset = applyCloudResetEpoch(db, 1000, 'medicines');
  assert.equal(afterMedReset.medicines.length, 0);
  assert.equal(afterMedReset.sales.length, 1);
  assert.equal(afterMedReset.cashEntries.length, 1);
  assert.deepEqual(afterMedReset.closedMonths, ['2026-10']);
  assert.equal(afterMedReset.lastResetSeenAt, 1000);
  assert.equal(afterMedReset.lastUserResetSeenAt, 0);

  // Per-account reset clears account tables without wiping shared medicines
  const afterAccReset = applyCloudResetEpoch(db, 1200, 'account');
  assert.equal(afterAccReset.medicines.length, 1);
  assert.equal(afterAccReset.sales.length, 0);
  assert.equal(afterAccReset.cashEntries.length, 0);
  assert.deepEqual(afterAccReset.closedMonths, []);
  assert.equal(afterAccReset.lastResetSeenAt, 0);
  assert.equal(afterAccReset.lastUserResetSeenAt, 1200);
});

test('computeRealtimeMedicineSinceMs anchors to lastSyncAt when local clock lags', () => {
  const localClock = 1_700_000_000_000;
  const serverAheadSyncAt = 1_700_003_600_000;
  assert.equal(
    computeRealtimeMedicineSinceMs(localClock, 0),
    localClock - REALTIME_MEDICINE_OVERLAP_MS
  );
  assert.equal(
    computeRealtimeMedicineSinceMs(localClock, serverAheadSyncAt),
    serverAheadSyncAt - REALTIME_MEDICINE_OVERLAP_MS
  );
  assert.equal(computeRealtimeMedicineSinceMs(1000, 0), 0);
});

test('shouldPushRowForMonth blocks routine closed-month pushes but allows backup restore pushes', () => {
  assert.equal(shouldPushRowForMonth(false, 0), true);
  assert.equal(shouldPushRowForMonth(true, 0), false);
  assert.equal(shouldPushRowForMonth(true, 1_700_000_000_000), true);
  assert.equal(shouldPushRowForMonth(false, 1_700_000_000_000), true);
});

test('isWithinInt32Range and assertInt32Range enforce 32-bit integer sync bounds', () => {
  assert.equal(isWithinInt32Range(0), true);
  assert.equal(isWithinInt32Range(MAX_INT32), true);
  assert.equal(isWithinInt32Range(-1), false);
  assert.equal(isWithinInt32Range(MAX_INT32 + 1), false);
  assert.equal(isWithinInt32Range(10.5), false);
  assert.equal(isWithinInt32Range(Number.POSITIVE_INFINITY), false);
  assert.equal(isWithinInt32Range(0, 1), false);

  assert.doesNotThrow(() => assertInt32Range(MAX_INT32, 'Total'));
  assert.throws(() => assertInt32Range(MAX_INT32 + 1, 'Total'), /Total/);
  assert.throws(() => assertInt32Range(0, 'Jumlah', 1), /Jumlah/);
});

test('parseMedicineSpreadsheet skips invalid wholesale price text instead of coercing to zero', () => {
  const res = parseMedicineSpreadsheet([
    ['Nama Obat', 'Harga Beli', 'Harga Jual Ecer', 'Harga Grosir', 'Stok'],
    ['Obat Valid', '3000', '5000', '', '10'],
    ['Obat Rusak Grosir', '3000', '5000', 'abc', '10'],
  ]);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].name, 'Obat Valid');
  assert.equal(res.rows[0].wholesalePrice, 0);
  assert.equal(res.skippedInvalid, 1);
});

test('mergeClosedIntoPastMonths retains closed months older than 12 months and excludes current or invalid', () => {
  const merged = mergeClosedIntoPastMonths(
    ['2026-11', '2026-10', '2026-09'],
    ['2024-03', '2026-10', '2026-12', 'invalid'],
    '2026-12'
  );
  assert.deepEqual(merged, ['2026-11', '2026-10', '2026-09', '2024-03']);
  assert.match(formatLocaleDateTimeWIB(new Date('2026-12-01T17:30:00.000Z')), /2\/12\/2026/);
});

test('cleanNumericDigits, formatThousandID, and parseThousandID handle empty, zero, leading zeros, and formatted inputs', () => {
  assert.equal(cleanNumericDigits(''), '');
  assert.equal(cleanNumericDigits('abc'), '');
  assert.equal(cleanNumericDigits('0'), '0');
  assert.equal(cleanNumericDigits('0500'), '500');
  assert.equal(cleanNumericDigits('Rp 1.250.000'), '1250000');

  assert.equal(formatThousandID(''), '');
  assert.equal(formatThousandID('0'), '0');
  assert.equal(formatThousandID('0500'), '500');
  assert.equal(formatThousandID('1250000'), '1.250.000');
  assert.equal(formatThousandID('Rp 25.000'), '25.000');

  assert.equal(parseThousandID(''), 0);
  assert.equal(parseThousandID('abc'), 0);
  assert.equal(parseThousandID('0'), 0);
  assert.equal(parseThousandID('1.250.000'), 1250000);
});

test('getWibGreeting and extractGreetingName follow WIB hours and Google/Gmail naming fallbacks', () => {
  assert.equal(getWibGreeting(new Date('2026-12-01T20:59:00.000Z')), 'Selamat malam');
  assert.equal(getWibGreeting(new Date('2026-12-01T21:00:00.000Z')), 'Selamat pagi');
  assert.equal(getWibGreeting(new Date('2026-12-02T03:59:00.000Z')), 'Selamat pagi');
  assert.equal(getWibGreeting(new Date('2026-12-02T04:00:00.000Z')), 'Selamat siang');
  assert.equal(getWibGreeting(new Date('2026-12-02T08:00:00.000Z')), 'Selamat sore');
  assert.equal(getWibGreeting(new Date('2026-12-02T11:00:00.000Z')), 'Selamat malam');
  assert.match(formatFullDateWIB(new Date('2026-12-02T01:30:00.000Z')), /2 Desember 2026/);

  assert.equal(extractGreetingName('Achmad Hidayat', 'achmadhida66@gmail.com'), 'Achmad');
  assert.equal(extractGreetingName('ACHMAD HIDAYAT', 'achmadhida66@gmail.com'), 'Achmad');
  assert.equal(extractGreetingName('Apt. Hany Rahayu', 'hany@gmail.com'), 'Hany');
  assert.equal(extractGreetingName('M. Achmad', 'achmad@gmail.com'), 'Achmad');
  assert.equal(extractGreetingName('achmad@gmail.com', 'achmad.hida66@gmail.com'), 'Achmad');
  assert.equal(extractGreetingName(null, 'hany.rahayu19+pos@gmail.com'), 'Hany');
  assert.equal(extractGreetingName('', 'kasir2@gmail.com'), 'Kasir');
  assert.equal(extractGreetingName('', '12345@gmail.com'), '');
  assert.equal(extractGreetingName(null, null), '');
});

test('kasirDrafts sanitizes held carts against live stock, formats labels, and survives invalid storage', () => {
  const sampleMeds = new Map([
    [
      1,
      {
        id: 1,
        remoteId: 'obat-1',
        updatedAt: 1000,
        terhapus: false,
        name: 'Paracetamol 500mg',
        category: 'Obat Bebas',
        unit: 'Strip',
        buyPrice: 3000,
        sellPrice: 7500,
        wholesalePrice: 7000,
        stock: 5,
        expiryDate: null,
        barcode: null,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    [
      2,
      {
        id: 2,
        remoteId: 'obat-2',
        updatedAt: 1000,
        terhapus: false,
        name: 'Betadine 15ml',
        category: 'Obat Bebas',
        unit: 'Botol',
        buyPrice: 12000,
        sellPrice: 17500,
        wholesalePrice: 0,
        stock: 0,
        expiryDate: null,
        barcode: null,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
  ]);

  const sanitized = sanitizeHeldCart(
    [
      { medicineId: 1, qty: 4, useWholesale: false },
      { medicineId: 1, qty: 3, useWholesale: true },
      { medicineId: 2, qty: 1, useWholesale: false },
      { medicineId: 99, qty: 2, useWholesale: true },
    ],
    sampleMeds
  );

  assert.equal(sanitized.droppedCount, 2);
  assert.equal(sanitized.clampedCount, 1);
  assert.deepEqual(sanitized.validItems, [
    { medicineId: 1, qty: 5, useWholesale: true },
  ]);

  const ts = Date.parse('2026-12-02T03:15:00.000Z'); // 10:15 WIB
  const labelOne = buildHeldLabel([{ medicineId: 1, qty: 2, useWholesale: false }], sampleMeds, ts);
  assert.match(labelOne, /10[.:]15 WIB - Paracetamol 500mg/);

  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
  };
  const draft = createHeldTransaction(
    [{ medicineId: 1, qty: 2, useWholesale: false }],
    'Tunai',
    '50000',
    sampleMeds,
    ts
  );
  saveHeldTransactions([draft], fakeStorage);
  assert.equal(loadHeldTransactions(fakeStorage).length, 1);
  assert.equal(loadHeldTransactions(fakeStorage)[0].id, draft.id);

  mem.set(HELD_CART_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadHeldTransactions(fakeStorage), []);
});

test('paginateSlice clamps page bounds and slices 60-item pages accurately', () => {
  assert.deepEqual(paginateSlice(0, 2, 60), {
    page: 1,
    totalPages: 1,
    start: 0,
    end: 0,
  });
  assert.deepEqual(paginateSlice(1609, 1, 60), {
    page: 1,
    totalPages: 27,
    start: 0,
    end: 60,
  });
  assert.deepEqual(paginateSlice(1609, 27, 60), {
    page: 27,
    totalPages: 27,
    start: 1560,
    end: 1609,
  });
  assert.deepEqual(paginateSlice(120, 99, 60), {
    page: 2,
    totalPages: 2,
    start: 60,
    end: 120,
  });
});

test('Authority PIN failure counter persists across tab switches/reloads and triggers cooldown after 5 attempts', () => {
  const mem = new Map();
  const sessionMem = new Map();
  const makeStorage = (map) => ({
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  });
  const local = makeStorage(mem);
  const session = makeStorage(sessionMem);

  const t0 = 1_700_000_000_000;
  let state = readPinLockState(local, session, t0);
  assert.deepEqual(state, { failedAttempts: 0, lockedUntil: 0 });

  for (let i = 1; i < PIN_MAX_FAILED_ATTEMPTS; i++) {
    state = recordPinFailure(state, t0 + i * 1000);
    assert.equal(state.justLocked, false);
    assert.equal(state.failedAttempts, i);
    writePinLockState(state, local, session, t0 + i * 1000);
  }

  // Simulates tab switch / browser reload: count stays at 4 instead of resetting to 0
  const reloaded = readPinLockState(local, session, t0 + 5000);
  assert.equal(reloaded.failedAttempts, 4);
  assert.equal(reloaded.lockedUntil, 0);

  // 5th failed attempt locks for PIN_COOLDOWN_MS and persists across reload
  const locked = recordPinFailure(reloaded, t0 + 6000);
  assert.equal(locked.justLocked, true);
  assert.equal(locked.lockedUntil, t0 + 6000 + PIN_COOLDOWN_MS);
  writePinLockState(locked, local, session, t0 + 6000);
  assert.equal(readPinLockState(local, session, t0 + 10_000).lockedUntil, locked.lockedUntil);

  // Once cooldown expires, attempt counter resets cleanly
  const afterCooldown = readPinLockState(local, session, locked.lockedUntil + 1);
  assert.deepEqual(afterCooldown, { failedAttempts: 0, lockedUntil: 0 });
  assert.equal(mem.has(PIN_LOCK_STATE_KEY), false);

  // Legacy sessionStorage lock migrates cleanly while active
  sessionMem.set(LEGACY_PIN_LOCK_KEY, String(t0 + 50_000));
  const fromLegacy = readPinLockState(local, session, t0 + 40_000);
  assert.equal(fromLegacy.lockedUntil, t0 + 50_000);
  assert.equal(fromLegacy.failedAttempts, PIN_MAX_FAILED_ATTEMPTS);
});

test('resolveAuthorityConfigDoc and isEmailAuthorized match firestore.rules without promoting kasir', () => {
  const missing = resolveAuthorityConfigDoc(false, null);
  assert.deepEqual(missing.emails, DEFAULT_AUTHORITY_EMAILS);
  assert.deepEqual(missing.ownerEmails, DEFAULT_AUTHORITY_EMAILS);

  // Existing doc with owner outside `emails` preserves owner and does not promote kasir[0]
  const ownerOutsideEmails = resolveAuthorityConfigDoc(true, {
    emails: ['kasir1@apotek.id', 'kasir2@apotek.id'],
    ownerEmails: ['OwnerBoss@Apotek.id'],
  });
  assert.deepEqual(ownerOutsideEmails.emails, ['kasir1@apotek.id', 'kasir2@apotek.id']);
  assert.deepEqual(ownerOutsideEmails.ownerEmails, ['ownerboss@apotek.id']);
  assert.equal(
    isEmailAuthorized('ownerboss@apotek.id', ownerOutsideEmails.emails, ownerOutsideEmails.ownerEmails),
    true
  );
  assert.equal(
    ownerOutsideEmails.ownerEmails.includes('kasir1@apotek.id'),
    false
  );

  // Empty emails + empty ownerEmails preserves empty emails and falls back only to default owners
  const emptyExisting = resolveAuthorityConfigDoc(true, { emails: [], ownerEmails: [] });
  assert.deepEqual(emptyExisting.emails, []);
  assert.deepEqual(emptyExisting.ownerEmails, DEFAULT_AUTHORITY_EMAILS);
  assert.equal(
    isEmailAuthorized(DEFAULT_AUTHORITY_EMAILS[0], emptyExisting.emails, emptyExisting.ownerEmails),
    true
  );
  assert.equal(
    isEmailAuthorized('stranger@gmail.com', emptyExisting.emails, emptyExisting.ownerEmails),
    false
  );
});

test('mergeClosedMonthsLww resolves Owner vs Kasir cloud sync and preserves valid months', () => {
  const remoteWins = mergeClosedMonthsLww({
    localMonths: ['2026-09'],
    localUpdatedAt: 1000,
    remoteMonths: ['2026-10', 'invalid', '2026-10'],
    remoteUpdatedAt: 2000,
    isOwner: false,
  });
  assert.deepEqual(remoteWins, {
    closedMonths: ['2026-10'],
    closedMonthsUpdatedAt: 2000,
    shouldPushToCloud: false,
  });

  const ownerLocalWins = mergeClosedMonthsLww({
    localMonths: ['2026-09', '2026-10'],
    localUpdatedAt: 3000,
    remoteMonths: ['2026-09'],
    remoteUpdatedAt: 2000,
    isOwner: true,
  });
  assert.deepEqual(ownerLocalWins, {
    closedMonths: ['2026-10', '2026-09'],
    closedMonthsUpdatedAt: 3000,
    shouldPushToCloud: true,
  });

  const kasirNeverPushes = mergeClosedMonthsLww({
    localMonths: ['2026-09'],
    localUpdatedAt: 0,
    remoteMonths: [],
    remoteUpdatedAt: 0,
    isOwner: false,
  });
  assert.equal(kasirNeverPushes.shouldPushToCloud, false);

  const ownerUpgradeSeed = mergeClosedMonthsLww({
    localMonths: ['2026-09'],
    localUpdatedAt: 0,
    remoteMonths: [],
    remoteUpdatedAt: 0,
    isOwner: true,
  });
  assert.equal(ownerUpgradeSeed.shouldPushToCloud, true);
});

test('mergeSyncIntoState applies remote closedMonths before blocking remote closed-month pulls', () => {
  const base = {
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
  };
  const remote = {
    obat: [],
    penjualan: [
      {
        id: 'jual-closed',
        data: {
          remoteId: 'jual-closed',
          updatedAt: 5000,
          terhapus: false,
          invoiceNo: 'INV - 05/10/26',
          total: 10000,
          paymentMethod: 'Tunai',
          amountPaid: 10000,
          changeAmount: 0,
          createdAt: '2026-10-05T03:00:00.000Z',
        },
      },
    ],
    pbf: [],
    kas: [],
    pemasok: [],
    penjualan_item: [],
    pbf_item: [],
  };
  const emptyPush = {
    medicines: new Map(),
    sales: new Map(),
    purchases: new Map(),
    cashEntries: new Map(),
    suppliers: new Map(),
    saleItems: new Map(),
    purchaseItems: new Map(),
  };
  const mappers = {
    obatFromMap: () => null,
    penjualanFromMap: (m, id) => ({
      id,
      remoteId: m.remoteId,
      updatedAt: m.updatedAt,
      terhapus: false,
      invoiceNo: m.invoiceNo,
      total: m.total,
      paymentMethod: 'Tunai',
      amountPaid: m.amountPaid,
      changeAmount: m.changeAmount,
      createdAt: m.createdAt,
    }),
    pbfFromMap: () => null,
    kasFromMap: () => null,
    pemasokFromMap: () => null,
    itemJualFromMap: () => null,
    itemPbfFromMap: () => null,
  };

  const merged = mergeSyncIntoState(base, remote, emptyPush, mappers, 6000, {
    remoteClosedMonths: ['2026-10'],
    remoteClosedMonthsUpdatedAt: 4000,
    isOwner: false,
  });
  assert.deepEqual(merged.nextDb.closedMonths, ['2026-10']);
  assert.equal(merged.nextDb.closedMonthsUpdatedAt, 4000);
  assert.equal(merged.nextDb.sales.length, 0);
});

test('computeAtomicStockUpdates rejects deleted server medicines across multi-item carts', () => {
  const mkMed = (id, name, stock) => ({
    id,
    name,
    category: 'Obat Bebas',
    medicineType: '',
    unit: 'Strip',
    buyPrice: 1000,
    sellPrice: 2000,
    wholesalePrice: 0,
    stock,
    expiryDate: null,
    barcode: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    remoteId: `obat-${id}`,
    updatedAt: 1000,
    terhapus: false,
    kotor: false,
  });
  const m1 = mkMed(1, 'Obat Aktif', 10);
  const m2 = mkMed(2, 'Obat Dihapus', 5);
  const res = computeAtomicStockUpdates(
    [
      { medicine: m1, qty: 2 },
      { medicine: m2, qty: 1 },
    ],
    [
      { exists: true, data: { remoteId: 'obat-1', stock: 10, updatedAt: 1000, terhapus: false } },
      { exists: true, data: { remoteId: 'obat-2', stock: 5, updatedAt: 2000, terhapus: true } },
    ],
    3000,
    (m) => ({ ...m })
  );
  assert.equal(res.ok, false);
  assert.equal(res.remoteId, 'obat-2');
  assert.equal(res.serverStock, 0);
});

test('mergeSyncIntoState cascades parent sale tombstone to items and ignores orphan remote items', () => {
  const base = {
    medicines: [],
    sales: [
      {
        id: 1,
        remoteId: 'jual-1',
        updatedAt: 1000,
        terhapus: false,
        kotor: false,
        invoiceNo: 'INV-1',
        total: 5000,
        paymentMethod: 'Tunai',
        amountPaid: 5000,
        changeAmount: 0,
        createdAt: '2026-12-02T03:00:00.000Z',
      },
    ],
    saleItems: [
      {
        id: 1,
        saleId: 1,
        saleRemoteId: 'jual-1',
        medicineId: 1,
        medicineRemoteId: 'obat-1',
        remoteId: 'jualitem-1',
        updatedAt: 1000,
        terhapus: false,
        kotor: false,
        medicineName: 'Paracetamol',
        category: 'Umum',
        unit: 'Strip',
        qty: 1,
        price: 5000,
        priceType: 'ECER',
        buyPrice: 2000,
        subtotal: 5000,
      },
    ],
    cashEntries: [],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: [],
    lastSyncAt: 1000,
  };
  const emptyPush = {
    medicines: new Map(),
    sales: new Map(),
    purchases: new Map(),
    cashEntries: new Map(),
    suppliers: new Map(),
    saleItems: new Map(),
    purchaseItems: new Map(),
  };
  const mappers = {
    obatFromMap: () => null,
    penjualanFromMap: (m, id) => ({
      id,
      remoteId: m.remoteId,
      updatedAt: m.updatedAt,
      terhapus: m.terhapus === true,
      kotor: false,
      invoiceNo: m.invoiceNo,
      total: m.total,
      paymentMethod: 'Tunai',
      amountPaid: m.amountPaid,
      changeAmount: m.changeAmount,
      createdAt: m.createdAt,
    }),
    pbfFromMap: () => null,
    kasFromMap: () => null,
    pemasokFromMap: () => null,
    itemJualFromMap: (m, id, saleId, medicineId) => ({
      id,
      saleId,
      saleRemoteId: m.saleRemoteId,
      medicineId,
      medicineRemoteId: m.medicineRemoteId || '',
      remoteId: m.remoteId,
      updatedAt: m.updatedAt,
      terhapus: m.terhapus === true,
      kotor: false,
      medicineName: m.medicineName,
      category: 'Umum',
      unit: 'Strip',
      qty: m.qty,
      price: m.price,
      priceType: 'ECER',
      buyPrice: 2000,
      subtotal: m.subtotal,
    }),
    itemPbfFromMap: () => null,
  };
  const remote = {
    obat: [],
    penjualan: [
      {
        id: 'jual-1',
        data: {
          remoteId: 'jual-1',
          updatedAt: 5000,
          terhapus: true,
          invoiceNo: 'INV-1',
          total: 5000,
          paymentMethod: 'Tunai',
          amountPaid: 5000,
          changeAmount: 0,
          createdAt: '2026-12-02T03:00:00.000Z',
        },
      },
    ],
    pbf: [],
    kas: [],
    pemasok: [],
    penjualan_item: [
      {
        id: 'jualitem-yatim',
        data: {
          remoteId: 'jualitem-yatim',
          saleRemoteId: 'jual-hilang',
          updatedAt: 5000,
          terhapus: false,
          medicineName: 'Orphan',
          qty: 1,
          price: 1000,
          subtotal: 1000,
        },
      },
    ],
    pbf_item: [],
  };

  const res = mergeSyncIntoState(base, remote, emptyPush, mappers, 6000);
  assert.equal(res.nextDb.sales[0].terhapus, true);
  assert.equal(res.nextDb.saleItems.length, 1);
  assert.equal(res.nextDb.saleItems[0].terhapus, true);
});

test('commitSaleIntoState assigns collision-free IDs after concurrent sync additions', () => {
  const concurrentState = {
    medicines: [
      {
        id: 1,
        name: 'Paracetamol',
        category: 'Obat Bebas',
        medicineType: '',
        unit: 'Strip',
        buyPrice: 2000,
        sellPrice: 5000,
        wholesalePrice: 0,
        stock: 10,
        expiryDate: null,
        barcode: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        remoteId: 'obat-1',
        updatedAt: 1000,
        terhapus: false,
        kotor: false,
      },
    ],
    sales: [
      {
        id: 1,
        remoteId: 'jual-concurrent',
        updatedAt: 2000,
        terhapus: false,
        kotor: false,
        invoiceNo: 'INV-1',
        total: 5000,
        paymentMethod: 'Tunai',
        amountPaid: 5000,
        changeAmount: 0,
        createdAt: '2026-12-02T01:00:00.000Z',
      },
    ],
    saleItems: [
      {
        id: 1,
        saleId: 1,
        saleRemoteId: 'jual-concurrent',
        medicineId: 1,
        medicineRemoteId: 'obat-1',
        remoteId: 'jualitem-concurrent',
        updatedAt: 2000,
        terhapus: false,
        kotor: false,
        medicineName: 'Paracetamol',
        category: 'Obat Bebas',
        unit: 'Strip',
        qty: 1,
        price: 5000,
        priceType: 'ECER',
        buyPrice: 2000,
        subtotal: 5000,
      },
    ],
    cashEntries: [
      {
        id: 1,
        remoteId: 'kas-concurrent',
        updatedAt: 2000,
        terhapus: false,
        kotor: false,
        type: 'in',
        category: 'Penjualan',
        description: 'INV-1',
        amount: 5000,
        source: 'sale',
        createdAt: '2026-12-02T01:00:00.000Z',
      },
    ],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: [],
    lastSyncAt: 2000,
  };

  // Pre-await sale computed stale IDs (1), simulating concurrent sync inserting id=1 above
  const staleSale = {
    id: 1,
    remoteId: 'jual-new',
    updatedAt: 3000,
    terhapus: false,
    kotor: false,
    invoiceNo: 'INV-2',
    total: 10000,
    paymentMethod: 'Tunai',
    amountPaid: 10000,
    changeAmount: 0,
    createdAt: '2026-12-02T02:00:00.000Z',
  };
  const staleItems = [
    {
      id: 1,
      saleId: 1,
      saleRemoteId: 'jual-new',
      medicineId: 1,
      medicineRemoteId: 'obat-1',
      remoteId: 'jualitem-new',
      updatedAt: 3000,
      terhapus: false,
      kotor: false,
      medicineName: 'Paracetamol',
      category: 'Obat Bebas',
      unit: 'Strip',
      qty: 2,
      price: 5000,
      priceType: 'ECER',
      buyPrice: 2000,
      subtotal: 10000,
    },
  ];
  const staleCash = {
    id: 1,
    remoteId: 'kas-new',
    updatedAt: 3000,
    terhapus: false,
    kotor: false,
    type: 'in',
    category: 'Penjualan',
    description: 'INV-2',
    amount: 10000,
    source: 'sale',
    createdAt: '2026-12-02T02:00:00.000Z',
  };

  const next = commitSaleIntoState(concurrentState, staleSale, staleItems, staleCash, {
    mode: 'synced',
    serverStocks: new Map([['obat-1', { stock: 8, updatedAt: 3000 }]]),
  });

  assert.equal(next.sales.length, 2);
  assert.equal(next.sales[0].id, 2);
  assert.equal(next.saleItems[1].id, 2);
  assert.equal(next.saleItems[1].saleId, 2);
  assert.equal(next.cashEntries[0].id, 2);
  assert.equal(next.medicines[0].stock, 8);
});

test('parseAuthorityCachePayload enforces TTL and never restores ownerEmails offline', () => {
  const now = 1_760_000_000_000;
  const fresh = parseAuthorityCachePayload(
    JSON.stringify({ emails: ['Kasir@Apotek.id'], cachedAt: now - 60_000 }),
    now
  );
  assert.deepEqual(fresh, { emails: ['kasir@apotek.id'], ownerEmails: [] });

  const expired = parseAuthorityCachePayload(
    JSON.stringify({ emails: ['kasir@apotek.id'], cachedAt: now - AUTHORITY_CACHE_TTL_MS - 1 }),
    now
  );
  assert.equal(expired, null);

  const legacyNoTimestamp = parseAuthorityCachePayload(
    JSON.stringify({ emails: ['kasir@apotek.id'] }),
    now
  );
  assert.equal(legacyNoTimestamp, null);
});

test('resolvePinAutoSubmitLength adapts to saved pinLength (4-6) and defaults legacy PINs to 6', () => {
  assert.equal(resolvePinAutoSubmitLength(4), 4);
  assert.equal(resolvePinAutoSubmitLength(5), 5);
  assert.equal(resolvePinAutoSubmitLength(6), 6);
  assert.equal(resolvePinAutoSubmitLength(undefined), 6);
  assert.equal(resolvePinAutoSubmitLength(null), 6);
  assert.equal(resolvePinAutoSubmitLength(3), 6);
  assert.equal(resolvePinAutoSubmitLength(8), 6);
});

test('mergeCatalogStage1 updates medicines and suppliers without advancing lastSyncAt or losing dirty rows', () => {
  const prev = {
    medicines: [
      {
        id: 1,
        remoteId: 'obat-1',
        updatedAt: 500,
        terhapus: false,
        kotor: true,
        name: 'Obat Lokal Baru',
        category: 'Obat Bebas',
        unit: 'Strip',
        buyPrice: 1000,
        sellPrice: 2000,
        wholesalePrice: 0,
        stock: 9,
        expiryDate: null,
        barcode: null,
        createdAt: '2026-12-24T00:00:00Z',
      },
    ],
    sales: [
      {
        id: 1,
        remoteId: 'sl-1',
        updatedAt: 200,
        terhapus: false,
        kotor: true,
        invoiceNo: 'INV-1',
        total: 5000,
        paymentMethod: 'Tunai',
        amountPaid: 5000,
        changeAmount: 0,
        createdAt: '2026-12-24T00:00:00Z',
      },
    ],
    saleItems: [],
    cashEntries: [],
    purchases: [],
    purchaseItems: [],
    suppliers: [],
    closedMonths: [],
    closedMonthsUpdatedAt: 0,
    lastSyncAt: 100,
    pendingCloudReplaceAt: 400,
    lastResetSeenAt: 0,
    lastUserResetSeenAt: 0,
  };

  const res = mergeCatalogStage1(
    prev,
    {
      obat: [
        {
          id: 'obat-1',
          data: {
            remoteId: 'obat-1',
            updatedAt: 450,
            terhapus: false,
            name: 'Obat Lama Server',
            category: 'Obat Bebas',
            unit: 'Strip',
            buyPrice: 1000,
            sellPrice: 1800,
            stock: 5,
          },
        },
        {
          id: 'obat-2',
          data: {
            remoteId: 'obat-2',
            updatedAt: 600,
            terhapus: false,
            name: 'Amoxicillin 500mg',
            category: 'Obat Keras',
            unit: 'Strip',
            buyPrice: 3000,
            sellPrice: 6000,
            stock: 20,
          },
        },
      ],
      pemasok: [
        {
          id: 'sup-1',
          data: {
            remoteId: 'sup-1',
            updatedAt: 600,
            terhapus: false,
            name: 'PBF KimFarma',
            contact: '08123',
            createdAt: '2026-12-24T00:00:00Z',
          },
        },
      ],
    },
    {
      medicines: new Map([['obat-1', 490]]),
      suppliers: new Map(),
    },
    {
      obatFromMap: (m, localId) => ({
        id: localId,
        remoteId: m.remoteId,
        updatedAt: m.updatedAt,
        terhapus: Boolean(m.terhapus),
        kotor: false,
        name: m.name,
        category: m.category,
        unit: m.unit,
        buyPrice: m.buyPrice,
        sellPrice: m.sellPrice,
        wholesalePrice: 0,
        stock: m.stock,
        expiryDate: null,
        barcode: null,
        createdAt: '2026-12-24T00:00:00Z',
      }),
      pemasokFromMap: (m, localId) => ({
        id: localId,
        remoteId: m.remoteId,
        updatedAt: m.updatedAt,
        terhapus: Boolean(m.terhapus),
        kotor: false,
        name: m.name,
        contact: m.contact,
        createdAt: m.createdAt,
      }),
    }
  );

  // Stage 1 updates catalog & pulled count
  assert.equal(res.pulled, 2);
  assert.equal(res.nextDb.medicines.length, 2);
  assert.equal(res.nextDb.suppliers.length, 1);
  // Concurrent local edit (updatedAt 500 > pushed 490) stays kotor and keeps local name
  const m1 = res.nextDb.medicines.find((m) => m.remoteId === 'obat-1');
  assert.equal(m1?.name, 'Obat Lokal Baru');
  assert.equal(m1?.kotor, true);
  // Stage 1 MUST NOT advance lastSyncAt or clear pendingCloudReplaceAt or touch Stage 2 sales
  assert.equal(res.nextDb.lastSyncAt, 100);
  assert.equal(res.nextDb.pendingCloudReplaceAt, 400);
  assert.equal(res.nextDb.sales.length, 1);
});

test('filterAndRankMedicines supports predicate, reverse Z-A sort, and O(N) indexed 10k scan', () => {
  const mk = (id, name, category = 'Obat Bebas', stock = 10, sellPrice = 5000) => ({
    id,
    name,
    category,
    medicineType: '',
    unit: 'Strip',
    buyPrice: 3000,
    sellPrice,
    wholesalePrice: 0,
    stock,
    expiryDate: null,
    barcode: null,
    createdAt: '2026-12-24T00:00:00.000Z',
    remoteId: `m-${id}`,
    updatedAt: 1,
    terhapus: false,
  });

  const sample = [
    mk(1, 'Alpha', 'Obat Bebas', 5, 5000),
    mk(2, 'Beta', 'Obat Keras', 10, 5000),
    mk(3, 'Gamma', 'Obat Bebas', 0, 5000),
  ];

  const za = filterAndRankMedicines(sample, '', { sortAz: false });
  assert.deepEqual(
    za.map((m) => m.name),
    ['Gamma', 'Beta', 'Alpha']
  );

  const kerasOnly = filterAndRankMedicines(sample, '', {
    predicate: (m) => m.category === 'Obat Keras',
  });
  assert.deepEqual(
    kerasOnly.map((m) => m.name),
    ['Beta']
  );

  // 10,000 items repeated search should stay sub-100ms in O(N) WeakMap mode
  const big = Array.from({ length: 10000 }, (_, i) =>
    mk(i + 1, `Obat Seri ${String(i).padStart(5, '0')}`, i % 2 === 0 ? 'Obat Bebas' : 'Obat Keras')
  );
  const res1 = filterAndRankMedicines(big, 'seri 0999', { sortAz: true });
  assert.equal(res1.length, 11);
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) {
    filterAndRankMedicines(big, 'seri 005', { sortAz: true, prioritizeSellable: true });
  }
  assert.ok(performance.now() - t0 < 250);
});

test('getTimestampMs and isExpiryOnOrBeforeKey parse valid dates accurately and reject invalid inputs', () => {
  assert.equal(getTimestampMs(null), 0);
  assert.equal(getTimestampMs('   '), 0);
  assert.equal(getTimestampMs('not-a-date'), 0);
  assert.equal(
    getTimestampMs('2026-12-24T01:00:00.000Z'),
    new Date('2026-12-24T01:00:00.000Z').getTime()
  );
  assert.equal(
    getTimestampMs('2026-12-24'),
    new Date('2026-12-24T00:00:00Z').getTime()
  );

  assert.equal(isExpiryOnOrBeforeKey('2026-12-20', '2027-01-23'), true);
  assert.equal(isExpiryOnOrBeforeKey('2027-02-01', '2027-01-23'), false);
  assert.equal(isExpiryOnOrBeforeKey('   ', '2027-01-23'), false);
  assert.equal(isExpiryOnOrBeforeKey(null, '2027-01-23'), false);
});

test('buildPbfExportData and buildSupplierExportRows build sorted recap sheets and skip deleted rows', () => {
  const purchases = [
    {
      id: 1,
      remoteId: 'pbf-1',
      updatedAt: 100,
      terhapus: false,
      pbfName: 'PT Enseval',
      invoiceNo: 'INV-001',
      date: '2026-12-10T08:00:00+07:00',
      total: 111000,
      ppn: 11000,
      paymentType: 'CASH',
      dueDate: '',
      createdAt: '2026-12-10T08:00:00+07:00',
    },
    {
      id: 2,
      remoteId: 'pbf-2',
      updatedAt: 200,
      terhapus: false,
      pbfName: 'pt enseval ',
      invoiceNo: 'INV-002',
      date: '2026-12-20',
      total: 250000,
      ppn: 0,
      paymentType: 'KREDIT',
      dueDate: '2027-01-20',
      createdAt: '2026-12-20T09:00:00+07:00',
    },
    {
      id: 3,
      remoteId: 'pbf-3',
      updatedAt: 300,
      terhapus: false,
      pbfName: 'PT Kimia Farma',
      invoiceNo: 'KF-01',
      date: '2026-12-15',
      total: 80000,
      ppn: 5000,
      paymentType: 'CASH',
      dueDate: '',
      createdAt: '2026-12-15T10:00:00+07:00',
    },
    {
      id: 4,
      remoteId: 'pbf-del',
      updatedAt: 400,
      terhapus: true,
      pbfName: 'PT Terhapus',
      invoiceNo: 'DEL-1',
      date: '2026-12-25',
      total: 999999,
      ppn: 0,
      paymentType: 'KREDIT',
      dueDate: '2027-01-01',
      createdAt: '2026-12-25T10:00:00+07:00',
    },
  ];
  const purchaseItems = [
    {
      id: 10,
      purchaseId: 1,
      purchaseRemoteId: 'pbf-1',
      remoteId: 'pi-10',
      updatedAt: 100,
      terhapus: false,
      medicineName: 'Paracetamol 500mg',
      qty: 10,
      unit: 'Strip',
      buyPrice: 4000,
      subtotal: 40000,
    },
    {
      id: 11,
      purchaseId: 1,
      purchaseRemoteId: 'pbf-1',
      remoteId: 'pi-11',
      updatedAt: 100,
      terhapus: false,
      medicineName: 'Amoxicillin 500mg',
      qty: 12,
      unit: 'Strip',
      buyPrice: 5000,
      subtotal: 60000,
    },
    {
      id: 12,
      purchaseId: 2,
      purchaseRemoteId: 'pbf-2',
      remoteId: 'pi-12',
      updatedAt: 200,
      terhapus: false,
      medicineName: 'Vitamin C',
      qty: 50,
      unit: 'Box',
      buyPrice: 5000,
      subtotal: 250000,
    },
    {
      id: 13,
      purchaseId: 2,
      purchaseRemoteId: 'pbf-2',
      remoteId: 'pi-13',
      updatedAt: 201,
      terhapus: true,
      medicineName: 'Obat Dihapus',
      qty: 1,
      unit: 'Box',
      buyPrice: 1000,
      subtotal: 1000,
    },
  ];

  const { invoiceRows, itemRows, supplierRows } = buildPbfExportData(purchases, purchaseItems);
  assert.equal(invoiceRows.length, 3);
  assert.deepEqual(
    invoiceRows.map((r) => r['No. Faktur']),
    ['INV-002', 'KF-01', 'INV-001']
  );
  // Invoice with no item rows falls back to total - ppn
  assert.equal(invoiceRows[1]['Subtotal (Rp)'], 75000);
  assert.equal(invoiceRows[1]['Jumlah Item'], 0);
  // Invoice with active items uses summed item subtotals
  assert.equal(invoiceRows[2]['Tanggal Beli'], '2026-12-10');
  assert.equal(invoiceRows[2]['Subtotal (Rp)'], 100000);
  assert.equal(invoiceRows[2]['PPN (Rp)'], 11000);
  assert.equal(invoiceRows[2]['Total Faktur (Rp)'], 111000);
  assert.equal(invoiceRows[2]['Jumlah Item'], 2);

  assert.equal(itemRows.length, 3);
  assert.deepEqual(
    itemRows.map((r) => r['Nama Obat']),
    ['Vitamin C', 'Paracetamol 500mg', 'Amoxicillin 500mg']
  );

  // Case-insensitive trimmed grouping across PT Enseval & pt enseval
  assert.equal(supplierRows.length, 2);
  assert.deepEqual(supplierRows[0], {
    'Nama PBF': 'pt enseval',
    'Jumlah Faktur': 2,
    'Faktur Tunai': 1,
    'Faktur Kredit': 1,
    'Total Kredit (Rp)': 250000,
    'Total PPN (Rp)': 11000,
    'Total Belanja (Rp)': 361000,
  });
  assert.equal(supplierRows[1]['Nama PBF'], 'PT Kimia Farma');
  assert.equal(supplierRows[1]['Total Belanja (Rp)'], 80000);

  const suppliers = [
    { id: 1, remoteId: 's-1', updatedAt: 1, terhapus: false, name: 'PT Enseval', contact: '0812', createdAt: '' },
    { id: 2, remoteId: 's-2', updatedAt: 1, terhapus: false, name: 'PT Baru', contact: '', createdAt: '' },
    { id: 3, remoteId: 's-3', updatedAt: 1, terhapus: true, name: 'PT Lama', contact: '0800', createdAt: '' },
  ];
  const supRows = buildSupplierExportRows(suppliers, purchases);
  assert.deepEqual(supRows, [
    { 'Nama Supplier': 'PT Baru', 'Kontak / WhatsApp': '', 'Jumlah Faktur': 0, 'Total Belanja (Rp)': 0 },
    { 'Nama Supplier': 'PT Enseval', 'Kontak / WhatsApp': '0812', 'Jumlah Faktur': 2, 'Total Belanja (Rp)': 361000 },
  ]);
});

test('buildStockExportRows skips deleted medicines and computes stock value', () => {
  const rows = buildStockExportRows([
    {
      id: 1,
      remoteId: 'obat-1',
      updatedAt: 100,
      terhapus: false,
      name: 'Paracetamol 500mg',
      category: 'Obat Bebas',
      medicineType: 'Analgesik & Antipiretik',
      unit: 'Strip',
      buyPrice: 2500,
      sellPrice: 4000,
      wholesalePrice: 3500,
      stock: 10,
      expiryDate: '2027-12-31',
      barcode: '899001',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 2,
      remoteId: 'obat-del',
      updatedAt: 200,
      terhapus: true,
      name: 'Obat Terhapus',
      category: 'Obat Keras',
      unit: 'Box',
      buyPrice: 9000,
      sellPrice: 12000,
      wholesalePrice: 11000,
      stock: 5,
      expiryDate: null,
      barcode: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    'Nama Obat': 'Paracetamol 500mg',
    Golongan: 'Obat Bebas',
    'Jenis Obat': 'Analgesik & Antipiretik',
    Satuan: 'Strip',
    'Harga Beli': 2500,
    'Harga Jual Ecer': 4000,
    'Harga Grosir': 3500,
    Stok: 10,
    'Kadaluarsa (YYYY-MM-DD)': '2027-12-31',
    Barcode: '899001',
    'Nilai Stok (Rp)': 25000,
  });
});

test('buildLabaExportRows filters by range, skips deleted records, and sorts by revenue desc', () => {
  const medicines = [
    {
      id: 1,
      remoteId: 'm-1',
      updatedAt: 1,
      terhapus: false,
      name: 'Amoxicillin 500mg',
      category: 'Obat Keras',
      unit: 'Strip',
      buyPrice: 3000,
      sellPrice: 6000,
      wholesalePrice: 5500,
      stock: 20,
      expiryDate: null,
      barcode: null,
      createdAt: '',
    },
  ];
  const sales = [
    { id: 10, remoteId: 's-10', updatedAt: 1, terhapus: false, invoiceNo: 'INV-1', total: 60000, paymentMethod: 'Tunai', amountPaid: 60000, changeAmount: 0, createdAt: '2026-12-15T10:00:00+07:00' },
    { id: 11, remoteId: 's-11', updatedAt: 1, terhapus: false, invoiceNo: 'INV-2', total: 100000, paymentMethod: 'QRIS', amountPaid: 100000, changeAmount: 0, createdAt: '2026-11-01T10:00:00+07:00' },
    { id: 12, remoteId: 's-12', updatedAt: 1, terhapus: true, invoiceNo: 'INV-DEL', total: 50000, paymentMethod: 'Tunai', amountPaid: 50000, changeAmount: 0, createdAt: '2026-12-16T10:00:00+07:00' },
  ];
  const saleItems = [
    { id: 1, saleId: 10, saleRemoteId: 's-10', medicineId: 1, medicineRemoteId: 'm-1', medicineName: 'Amox', category: 'Umum', unit: 'Strip', qty: 5, price: 6000, priceType: 'ECER', buyPrice: 3000, subtotal: 30000, remoteId: 'si-1', updatedAt: 1, terhapus: false },
    { id: 2, saleId: 10, saleRemoteId: 's-10', medicineId: 0, medicineRemoteId: '', medicineName: 'Racikan Khusus', category: 'Racikan', unit: 'Bungkus', qty: 2, price: 20000, priceType: 'ECER', buyPrice: 12000, subtotal: 40000, remoteId: 'si-2', updatedAt: 1, terhapus: false },
    { id: 3, saleId: 10, saleRemoteId: 's-10', medicineId: 1, medicineRemoteId: 'm-1', medicineName: 'Amox', category: 'Umum', unit: 'Strip', qty: 9, price: 6000, priceType: 'ECER', buyPrice: 3000, subtotal: 54000, remoteId: 'si-3', updatedAt: 2, terhapus: true },
    { id: 4, saleId: 11, saleRemoteId: 's-11', medicineId: 1, medicineRemoteId: 'm-1', medicineName: 'Amox', category: 'Umum', unit: 'Strip', qty: 10, price: 10000, priceType: 'ECER', buyPrice: 3000, subtotal: 100000, remoteId: 'si-4', updatedAt: 1, terhapus: false },
    { id: 5, saleId: 12, saleRemoteId: 's-12', medicineId: 1, medicineRemoteId: 'm-1', medicineName: 'Amox', category: 'Umum', unit: 'Strip', qty: 1, price: 50000, priceType: 'ECER', buyPrice: 3000, subtotal: 50000, remoteId: 'si-5', updatedAt: 1, terhapus: false },
  ];

  const startDec = new Date('2026-12-01T00:00:00+07:00').getTime();
  const endDec = new Date('2027-01-01T00:00:00+07:00').getTime();
  const rows = buildLabaExportRows(medicines, sales, saleItems, startDec, endDec);

  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    'Nama Obat': 'Racikan Khusus',
    Kategori: 'Racikan',
    'Qty Terjual': 2,
    'Omzet (Rp)': 40000,
    'HPP (Rp)': 24000,
    'Laba Kotor (Rp)': 16000,
    'Margin (%)': 0.4,
  });
  assert.deepEqual(rows[1], {
    'Nama Obat': 'Amoxicillin 500mg',
    Kategori: 'Obat Keras',
    'Qty Terjual': 5,
    'Omzet (Rp)': 30000,
    'HPP (Rp)': 15000,
    'Laba Kotor (Rp)': 15000,
    'Margin (%)': 0.5,
  });
});

