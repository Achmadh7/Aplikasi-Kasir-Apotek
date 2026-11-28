import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import { exportRowsToXlsx } from '../excel';
import {
  UNITS,
  Sale,
  SaleItem,
  Purchase,
  PurchaseItem,
  formatIDR,
  jakartaDayStartMillis,
  jakartaMonthStartMillis,
  parseISODate,
  dayKeyID,
  monthKeyID,
  formatDateTimeID,
  formatDateID,
  daysUntilExpiry,
  dueDaysLeft,
  namaBulanIndonesia,
} from '../types';
import { PageHeader, StockPill, ReceiptModal } from './ScreensPart1';
import { AnimatedNumber } from './AnimatedNumber';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import {
  Plus,
  Pencil,
  Trash2,
  Printer,
  Download,
  Upload,
  CheckCircle,
  Lock,
  Unlock,
  AlertTriangle,
  Calendar,
  ArrowDownLeft,
  ArrowUpRight,
  X,
} from 'lucide-react';

const ACTIVE_PILL_CLS = 'bg-[#15803D] text-white border-[#15803D]';
const INACTIVE_PILL_CLS =
  'bg-[#DCEBE2] text-[#1C1917] border-[#B7D6C3] hover:border-[#15803D] hover:bg-[#D0E3D8]';

function filterPillClass(isActive: boolean): string {
  return `min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-semibold transition whitespace-nowrap ${
    isActive ? ACTIVE_PILL_CLS : INACTIVE_PILL_CLS
  }`;
}

// Helper for previous months list in Tutup Buku
function getPastMonthsList(count = 12): string[] {
  const list: string[] = [];
  const nowM = monthKeyID(new Date());
  let [y, m] = nowM.split('-').map(Number);
  for (let i = 0; i < count; i++) {
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    list.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return list;
}

function formatThousandID(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function parseThousandID(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

// ============================================================================
// 4. KEUANGAN / KAS SCREEN (Matches KeuanganScreen.kt)
// ============================================================================
export const KeuanganScreen: React.FC = () => {
  const { cashEntries, createCashEntry, deleteCashEntry } = useStore();
  const { notify } = useFeedback();
  const [period, setPeriod] = useState<'today' | 'month' | 'all'>('today');
  const [typeFilter, setTypeFilter] = useState<'all' | 'in' | 'out'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showKasModal, setShowKasModal] = useState(false);
  const [type, setType] = useState<'in' | 'out'>('out');
  const [category, setCategory] = useState('Operasional');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const openBtnRef = useRef<HTMLButtonElement | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const openKasModal = () => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : openBtnRef.current;
    setShowKasModal(true);
  };

  const closeKasModal = () => {
    setShowKasModal(false);
    requestAnimationFrame(() => {
      const target = previousFocusRef.current;
      if (target?.isConnected) target.focus();
      else openBtnRef.current?.focus();
    });
  };

  useEffect(() => {
    if (!showKasModal) return;
    const raf = requestAnimationFrame(() => amountInputRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeKasModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showKasModal]);

  const startToday = jakartaDayStartMillis(0);
  const endToday = jakartaDayStartMillis(1);
  const startMonth = jakartaMonthStartMillis();

  const filtered = useMemo(() => {
    return cashEntries
      .filter((e) => {
        if (period === 'all') return true;
        const t = parseISODate(e.createdAt)?.getTime() ?? -1;
        if (period === 'today') return t >= startToday && t < endToday;
        return t >= startMonth && t < endToday;
      })
      .sort(
        (a, b) =>
          (parseISODate(b.createdAt)?.getTime() ?? 0) -
          (parseISODate(a.createdAt)?.getTime() ?? 0)
      );
  }, [cashEntries, period, startToday, endToday, startMonth]);

  const totals = useMemo(() => {
    let totalIn = 0,
      totalOut = 0,
      inCount = 0,
      outCount = 0,
      allBalance = 0;
    for (const e of cashEntries) {
      if (e.type === 'in') allBalance += e.amount;
      else allBalance -= e.amount;
    }
    for (const e of filtered) {
      if (e.type === 'in') {
        totalIn += e.amount;
        inCount += 1;
      } else {
        totalOut += e.amount;
        outCount += 1;
      }
    }
    return {
      totalIn,
      totalOut,
      inCount,
      outCount,
      netFlow: totalIn - totalOut,
      allBalance,
    };
  }, [cashEntries, filtered]);

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filtered.filter((e) => {
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (q && !`${e.description} ${e.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filtered, typeFilter, searchQuery]);

  const cashPager = useProgressiveList(visibleEntries, {
    initial: 50,
    step: 50,
    resetKey: `${period}|${typeFilter}|${searchQuery}`,
  });

  const periodLabel =
    period === 'today' ? 'Hari Ini' : period === 'month' ? 'Bulan Ini' : 'Semua';

  const emptyState = (() => {
    const q = searchQuery.trim();
    if (q) {
      return {
        reason: `Tidak ada catatan kas yang cocok dengan "${q}".`,
        actionLabel: 'Reset Pencarian',
        onAction: () => setSearchQuery(''),
      };
    }
    if (filtered.length === 0 && period !== 'all') {
      return {
        reason: `Belum ada mutasi pada periode ${periodLabel.toLowerCase()}.`,
        actionLabel: 'Lihat Semua Periode',
        onAction: () => setPeriod('all'),
      };
    }
    if (typeFilter !== 'all') {
      return {
        reason: `Tidak ada mutasi ${typeFilter === 'in' ? 'uang masuk' : 'uang keluar'} pada filter ${periodLabel.toLowerCase()}.`,
        actionLabel: 'Tampilkan Semua Tipe',
        onAction: () => setTypeFilter('all'),
      };
    }
    return {
      reason: 'Belum ada transaksi penjualan ataupun catatan kas manual.',
      actionLabel: 'Catat Kas Pertama',
      onAction: () => openKasModal(),
    };
  })();

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const finalCategory =
        category === 'Lainnya' ? customCategory.trim() || 'Lainnya' : category;
      createCashEntry(type, finalCategory, description, parseThousandID(amount));
      setCustomCategory('');
      setDescription('');
      setAmount('');
      closeKasModal();
      notify('Catatan kas tersimpan', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Ledger-First Header Summary + CTA Modal Trigger */}
      <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="hdr-slideup text-xl font-extrabold tracking-tight text-[#1C1917]">
            Keuangan &amp; Arus Kas
          </h1>
          <p className="text-sm font-bold text-[#1C1917] mt-1">
            Saldo Kas Keseluruhan:{' '}
            <span
              className={`tabular-nums ${
                totals.allBalance >= 0 ? 'text-[#166534]' : 'text-[#BA1A1A]'
              }`}
            >
              {totals.allBalance < 0 ? '- ' : ''}
              <AnimatedNumber value={Math.abs(totals.allBalance)} format={formatIDR} />
            </span>
          </p>
          <p className="text-xs text-[#57534E] mt-1">
            {periodLabel}: Masuk{' '}
            <strong className="text-[#166534] tabular-nums">
              + <AnimatedNumber value={totals.totalIn} format={formatIDR} />
            </strong>{' '}
            · Keluar{' '}
            <strong className="text-[#BA1A1A] tabular-nums">
              - <AnimatedNumber value={totals.totalOut} format={formatIDR} />
            </strong>{' '}
            · Bersih{' '}
            <strong
              className={`tabular-nums ${
                totals.netFlow >= 0 ? 'text-[#166534]' : 'text-[#BA1A1A]'
              }`}
            >
              {totals.netFlow >= 0 ? '+ ' : '- '}
              <AnimatedNumber value={Math.abs(totals.netFlow)} format={formatIDR} />
            </strong>
          </p>
        </div>

        <button
          ref={openBtnRef}
          type="button"
          onClick={openKasModal}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shrink-0 transition"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Catat Kas Manual
        </button>
      </div>

      {/* Period Filter Pill Group (Preserved rounded-full style) */}
      <div
        className="flex flex-wrap gap-2 min-w-0"
        role="group"
        aria-label="Filter periode keuangan"
      >
        {(
          [
            ['today', 'Hari Ini'],
            ['month', 'Bulan Ini'],
            ['all', 'Semua'],
          ] as const
        ).map(([k, lbl]) => {
          const isActive = period === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={isActive}
              onClick={() => setPeriod(k)}
              className={filterPillClass(isActive)}
            >
              {lbl}
            </button>
          );
        })}
      </div>

      {/* Full-Width Riwayat Kas Ledger */}
      <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] shadow-xs overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[#B7D6C3] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold text-base text-[#1C1917]">Riwayat Kas</h2>
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <label htmlFor="kas-search" className="sr-only">
              Cari riwayat kas
            </label>
            <input
              id="kas-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari keterangan / kategori..."
              className="min-h-[44px] w-full sm:w-56 px-3.5 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-sm sm:text-xs text-[#1C1917] placeholder:text-[#57534E]"
            />
            <div
              className="flex flex-wrap gap-2 min-w-0"
              role="group"
              aria-label="Filter tipe kas"
            >
              {(
                [
                  ['all', `Semua (${filtered.length})`],
                  ['in', `Uang Masuk (${totals.inCount})`],
                  ['out', `Uang Keluar (${totals.outCount})`],
                ] as const
              ).map(([k, lbl]) => {
                const isActive = typeFilter === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setTypeFilter(k)}
                    className={filterPillClass(isActive)}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#B7D6C3]">
          {visibleEntries.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-3">
              <p className="text-sm font-bold text-[#1C1917]">Belum ada riwayat kas</p>
              <p className="text-xs text-[#57534E] max-w-sm mx-auto">{emptyState.reason}</p>
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={emptyState.onAction}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold transition"
                >
                  {emptyState.actionLabel}
                </button>
              </div>
            </div>
          ) : (
            <>
              {cashPager.visibleItems.map((e) => (
                <div
                  key={e.id}
                  className="cv-card p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:bg-[#DCEBE2]/70 transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${
                        e.type === 'in'
                          ? 'bg-[#DCFCE7] text-[#166534]'
                          : 'bg-[#FEE2E2] text-[#991B1B]'
                      }`}
                    >
                      {e.type === 'in' ? (
                        <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                            e.type === 'in'
                              ? 'bg-[#DCFCE7] text-[#166534]'
                              : 'bg-[#FEE2E2] text-[#991B1B]'
                          }`}
                        >
                          {e.category}
                        </span>
                        <span className="text-xs text-[#57534E]">
                          {formatDateTimeID(e.createdAt)}
                        </span>
                      </div>
                      <p className="font-bold text-sm text-[#1C1917] mt-1 truncate">
                        {e.description || e.category}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-extrabold text-sm tabular-nums ${
                        e.type === 'in' ? 'text-[#166534]' : 'text-[#991B1B]'
                      }`}
                    >
                      {e.type === 'in' ? '+' : '-'} {formatIDR(e.amount)}
                    </span>
                    {e.source !== 'sale' && (
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            deleteCashEntry(e.id);
                            notify('Catatan kas dihapus', 'info');
                          } catch (err: any) {
                            notify(err.message, 'error');
                          }
                        }}
                        aria-label="Hapus catatan kas"
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#991B1B] hover:bg-[#FEE2E2] transition"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <ListPaginationFooter
                shown={cashPager.shownCount}
                total={cashPager.total}
                remaining={cashPager.remaining}
                step={cashPager.step}
                itemLabel="catatan kas"
                onLoadMore={cashPager.loadMore}
                sentinelRef={cashPager.sentinelRef}
                className="bg-[#DCEBE2]/45"
              />
            </>
          )}
        </div>
      </div>

      {/* Modal Catat Kas Manual */}
      {showKasModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="kas-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeKasModal();
            }}
            className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[#FAF8F4] border border-[#B7D6C3] p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#B7D6C3]">
                <h2 id="kas-modal-title" className="text-base font-extrabold text-[#1C1917]">
                  Catat Kas Manual
                </h2>
                <button
                  type="button"
                  onClick={closeKasModal}
                  aria-label="Tutup form catatan kas"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#E8F2EC] text-[#1C1917] transition"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleAdd} className="space-y-3.5 text-sm">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#DCEBE2] border border-[#B7D6C3]">
                  <button
                    type="button"
                    aria-pressed={type === 'in'}
                    onClick={() => {
                      setType('in');
                      setCategory('Tambah Modal');
                      setCustomCategory('');
                    }}
                    className={`min-h-[44px] py-2 rounded-lg font-bold text-xs transition ${
                      type === 'in'
                        ? 'bg-[#15803D] text-white shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    + Uang Masuk
                  </button>
                  <button
                    type="button"
                    aria-pressed={type === 'out'}
                    onClick={() => {
                      setType('out');
                      setCategory('Operasional');
                      setCustomCategory('');
                    }}
                    className={`min-h-[44px] py-2 rounded-lg font-bold text-xs transition ${
                      type === 'out'
                        ? 'bg-[#BA1A1A] text-white shadow-xs'
                        : 'text-[#57534E] hover:text-[#1C1917]'
                    }`}
                  >
                    - Uang Keluar
                  </button>
                </div>

                <div>
                  <label htmlFor="kas-category" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Kategori
                  </label>
                  <select
                    id="kas-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#B7D6C3] text-sm text-[#1C1917]"
                  >
                    {type === 'out'
                      ? ['Operasional', 'Beli Stok', 'Listrik & Air', 'Gaji', 'Lainnya'].map(
                          (c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          )
                        )
                      : ['Tambah Modal', 'Pendapatan Lain', 'Lainnya'].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                  </select>
                </div>

                {category === 'Lainnya' && (
                  <div>
                    <label
                      htmlFor="kas-custom-cat"
                      className="block text-xs font-bold text-[#1C1917] mb-1"
                    >
                      Kategori Lainnya *
                    </label>
                    <input
                      id="kas-custom-cat"
                      required
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value)}
                      placeholder="Tulis nama kategori..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#B7D6C3] text-sm text-[#1C1917] placeholder:text-[#57534E]"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="kas-amount" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Nominal *
                  </label>
                  <div className="flex items-center rounded-xl bg-white border border-[#B7D6C3] focus-within:ring-2 focus-within:ring-[#15803D] overflow-hidden">
                    <span className="px-3 text-xs font-bold text-[#57534E] bg-[#F6F4EF] self-stretch flex items-center border-r border-[#B7D6C3]">
                      Rp
                    </span>
                    <input
                      ref={amountInputRef}
                      id="kas-amount"
                      required
                      type="text"
                      inputMode="numeric"
                      value={amount}
                      onChange={(e) => setAmount(formatThousandID(e.target.value))}
                      placeholder="Contoh: 50.000"
                      className="w-full min-h-[44px] px-3 py-2 bg-transparent text-sm text-[#1C1917] placeholder:text-[#57534E] focus:ring-0 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="kas-desc" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Keterangan
                  </label>
                  <input
                    id="kas-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Contoh: Token listrik apotek"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#B7D6C3] text-sm text-[#1C1917] placeholder:text-[#57534E]"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[46px] py-3 rounded-xl bg-[#142E27] hover:bg-[#1C3D34] text-white font-bold transition"
                >
                  Simpan Catatan Kas
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

// ============================================================================
// 5. LAPORAN LABA & HPP SCREEN (Matches LabaScreen.kt + Repository.getProfitReport)
// ============================================================================
export const LabaScreen: React.FC = () => {
  const { medicines, sales, saleItems, cashEntries } = useStore();
  const [period, setPeriod] = useState<'today' | 'month' | 'last30' | 'all'>('today');

  const report = useMemo(() => {
    const startToday = jakartaDayStartMillis(0);
    const endToday = jakartaDayStartMillis(1);
    const startMonth = jakartaMonthStartMillis();
    const startLast30 = jakartaDayStartMillis(-29);
    const start =
      period === 'today'
        ? startToday
        : period === 'month'
        ? startMonth
        : period === 'last30'
        ? startLast30
        : 0;
    const end = period === 'all' ? Number.MAX_SAFE_INTEGER : endToday;

    const inPeriod = (iso: string) => {
      const t = parseISODate(iso)?.getTime();
      return t !== undefined && t >= start && t < end;
    };

    const periodSales = sales.filter((s) => inPeriod(s.createdAt));
    const saleIds = new Set(periodSales.map((s) => s.id));
    const pItems = saleItems.filter((it) => saleIds.has(it.saleId));

    const revenue = pItems.reduce((a, it) => a + it.subtotal, 0);
    const itemsSold = pItems.reduce((a, it) => a + it.qty, 0);
    const hpp = pItems.reduce((a, it) => a + it.qty * (it.buyPrice || 0), 0);
    const grossProfit = revenue - hpp;
    const grossMarginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;

    const periodOut = cashEntries.filter(
      (e) => e.type === 'out' && inPeriod(e.createdAt)
    );
    const operationalExpense = periodOut
      .filter((e) => e.category.trim().toLowerCase() !== 'beli stok')
      .reduce((a, e) => a + e.amount, 0);
    const stockPurchaseExpense = periodOut
      .filter((e) => e.category.trim().toLowerCase() === 'beli stok')
      .reduce((a, e) => a + e.amount, 0);

    const netProfit = grossProfit - operationalExpense;
    const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    const medById = new Map(medicines.map((m) => [m.id, m]));
    const byMedMap = new Map<
      string,
      { name: string; category: string; qty: number; revenue: number; hpp: number }
    >();
    for (const it of pItems) {
      const key = it.medicineId > 0 ? String(it.medicineId) : `name:${it.medicineName}`;
      const med = medById.get(it.medicineId);
      const cur = byMedMap.get(key) || {
        name: med?.name || it.medicineName,
        category: med?.category || it.category || 'Umum',
        qty: 0,
        revenue: 0,
        hpp: 0,
      };
      cur.qty += it.qty;
      cur.revenue += it.subtotal;
      cur.hpp += it.qty * (it.buyPrice || 0);
      byMedMap.set(key, cur);
    }

    return {
      revenue,
      hpp,
      grossProfit,
      grossMarginPct,
      operationalExpense,
      stockPurchaseExpense,
      netProfit,
      marginPct,
      transactionCount: periodSales.length,
      itemsSold,
      byMedicine: Array.from(byMedMap.values()).sort(
        (a, b) => b.revenue - a.revenue
      ),
    };
  }, [medicines, sales, saleItems, cashEntries, period]);

  const labaScrollRef = useRef<HTMLDivElement>(null);
  const labaPager = useProgressiveList(report.byMedicine, {
    initial: 60,
    step: 60,
    resetKey: period,
    scrollContainerRef: labaScrollRef,
  });

  const exportRekapExcel = () => {
    const periodLabel =
      period === 'today'
        ? 'Hari Ini'
        : period === 'month'
          ? 'Bulan Ini'
          : period === 'last30'
            ? '30 Hari Terakhir'
            : 'Semua Waktu';
    const rows = report.byMedicine.map((m) => {
      const laba = m.revenue - m.hpp;
      return {
        'Nama Obat': m.name,
        Kategori: m.category,
        'Qty Terjual': m.qty,
        'Omzet (Rp)': m.revenue,
        'HPP (Rp)': m.hpp,
        'Laba Kotor (Rp)': laba,
        'Margin (%)': m.revenue > 0 ? laba / m.revenue : 0,
      };
    });
    exportRowsToXlsx(
      `rekap-laba-apotek-${period}-${dayKeyID()}.xlsx`,
      'Rekap Laba',
      rows,
      {
        title: `APOTEK LESTARI - REKAP LABA & HPP (${periodLabel.toUpperCase()})`,
        subtitle: `Dicetak: ${new Date().toLocaleString('id-ID')} | Produk Terjual: ${rows.length}`,
        currencyColumns: ['Omzet (Rp)', 'HPP (Rp)', 'Laba Kotor (Rp)'],
        percentColumns: ['Margin (%)'],
        sumColumns: ['Qty Terjual', 'Omzet (Rp)', 'HPP (Rp)', 'Laba Kotor (Rp)'],
        totalRatioColumns: { 'Margin (%)': ['Laba Kotor (Rp)', 'Omzet (Rp)'] },
      }
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Laporan Laba & HPP"
        subtitle="Perhitungan Laba Kotor (Omzet - HPP snapshot) & Laba Bersih"
        action={
          <button
            type="button"
            onClick={exportRekapExcel}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 transition"
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Ekspor Rekap Excel
          </button>
        }
      />

      <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-3.5 sm:p-4 shadow-xs min-w-0">
        <div className="flex flex-wrap gap-2 min-w-0" role="group" aria-label="Filter periode laporan laba">
          {(
            [
              ['today', 'Hari Ini'],
              ['month', 'Bulan Ini'],
              ['last30', '30 Hari Terakhir'],
              ['all', 'Semua Waktu'],
            ] as const
          ).map(([k, lbl]) => {
            const isActive = period === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setPeriod(k)}
                className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-semibold transition whitespace-nowrap ${
                  isActive ? ACTIVE_PILL_CLS : INACTIVE_PILL_CLS
                }`}
              >
                {lbl}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#1C1917]">Total Penjualan (Omzet)</span>
          <p className="text-2xl font-extrabold mt-1 text-[#1C1917]">
            <AnimatedNumber value={report.revenue} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            {report.transactionCount} transaksi • {report.itemsSold} unit
          </span>
        </div>
        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#1C1917]">HPP (Modal Obat Terjual)</span>
          <p className="text-2xl font-extrabold mt-1 text-[#92400E]">
            <AnimatedNumber value={report.hpp} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            Laba Kotor: {formatIDR(report.grossProfit)} (
            {report.grossMarginPct.toFixed(1)}%)
          </span>
        </div>
        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#1C1917]">Biaya Operasional</span>
          <p className="text-2xl font-extrabold mt-1 text-[#BA1A1A]">
            <AnimatedNumber value={report.operationalExpense} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            Kas keluar selain Beli Stok ({formatIDR(report.stockPurchaseExpense)})
          </span>
        </div>
        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 shadow-xs">
          <span className="text-xs font-semibold text-[#1C1917]">Laba Bersih</span>
          <p className="text-2xl font-extrabold mt-1 text-[#166534]">
            <AnimatedNumber value={report.netProfit} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            Margin Bersih: {report.marginPct.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Breakdown per Medicine */}
      <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] shadow-xs overflow-hidden">
        <div className="p-4 font-extrabold text-sm text-[#1C1917] border-b border-[#B7D6C3]">
          Rincian Penjualan &amp; Laba per Obat ({report.byMedicine.length} jenis)
        </div>
        <div
          ref={labaScrollRef}
          className="overflow-auto max-h-[65vh] overscroll-contain"
        >
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-[#DCEBE2] shadow-[inset_0_-1px_0_#B7D6C3] text-xs uppercase text-[#1C1917]">
              <tr>
                <th className="py-3 px-4">Nama Obat</th>
                <th className="py-3 px-3">Kategori</th>
                <th className="py-3 px-3 text-right">Terjual</th>
                <th className="py-3 px-3 text-right">Omzet</th>
                <th className="py-3 px-3 text-right">HPP</th>
                <th className="py-3 px-4 text-right">Laba Kotor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#B7D6C3]">
              {labaPager.visibleItems.map((m, i) => (
                <tr key={i}>
                  <td className="py-3 px-4 font-bold text-[#1C1917]">{m.name}</td>
                  <td className="py-3 px-3 text-xs text-[#57534E]">{m.category}</td>
                  <td className="py-3 px-3 text-right font-bold text-[#1C1917]">{m.qty}</td>
                  <td className="py-3 px-3 text-right text-[#1C1917]">{formatIDR(m.revenue)}</td>
                  <td className="py-3 px-3 text-right text-[#57534E]">
                    {formatIDR(m.hpp)}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-[#166534]">
                    {formatIDR(m.revenue - m.hpp)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ListPaginationFooter
            shown={labaPager.shownCount}
            total={labaPager.total}
            remaining={labaPager.remaining}
            step={labaPager.step}
            itemLabel="obat"
            onLoadMore={labaPager.loadMore}
            sentinelRef={labaPager.sentinelRef}
            className="sticky left-0 border-t border-[#B7D6C3] bg-[#DCEBE2]/55"
          />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. FAKTUR PBF & PEMASOK SCREEN (Matches PbfScreen.kt & PemasokScreen.kt)
// ============================================================================
export const PbfScreen: React.FC = () => {
  const {
    purchases,
    purchaseItems,
    suppliers,
    createPurchase,
    updatePurchase,
    markPurchasePaid,
    deletePurchase,
    saveSupplier,
    deleteSupplier,
  } = useStore();
  const { notify, askConfirm } = useFeedback();

  const [tab, setTab] = useState<'FAKTUR' | 'PEMASOK'>('FAKTUR');
  const [pbfName, setPbfName] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(dayKeyID());
  const [paymentType, setPaymentType] = useState<'CASH' | 'KREDIT'>('CASH');
  const [dueDate, setDueDate] = useState('');
  const [ppn, setPpn] = useState('');

  // Dedicated Edit Modal state (matches StokScreen Edit Modal — instant popup on click)
  const [editTarget, setEditTarget] = useState<Purchase | null>(null);
  const [editPbfName, setEditPbfName] = useState('');
  const [editInvoiceNo, setEditInvoiceNo] = useState('');
  const [editDate, setEditDate] = useState(dayKeyID());
  const [editPaymentType, setEditPaymentType] = useState<'CASH' | 'KREDIT'>('CASH');
  const [editDueDate, setEditDueDate] = useState('');
  const [editPpn, setEditPpn] = useState('');
  const [editItems, setEditItems] = useState<
    Array<{ medicineName: string; qty: string; unit: string; buyPrice: string }>
  >([{ medicineName: '', qty: '1', unit: 'Box', buyPrice: '' }]);

  useEffect(() => {
    if (!editTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editTarget]);

  const purchasesPager = useProgressiveList(purchases, { initial: 30, step: 30, resetKey: tab });
  const suppliersPager = useProgressiveList(suppliers, { initial: 50, step: 50, resetKey: tab });
  const itemsByPurchase = useMemo(() => {
    const map = new Map<number, PurchaseItem[]>();
    for (const it of purchaseItems) {
      const arr = map.get(it.purchaseId);
      if (arr) arr.push(it);
      else map.set(it.purchaseId, [it]);
    }
    return map;
  }, [purchaseItems]);
  const [items, setItems] = useState<
    Array<{ medicineName: string; qty: string; unit: string; buyPrice: string }>
  >([{ medicineName: '', qty: '1', unit: 'Box', buyPrice: '' }]);

  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');

  const normalizeDateInput = (raw?: string | null) => {
    const s = (raw || '').trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : dayKeyID();
  };

  const startEditPurchase = (p: Purchase) => {
    const pItems = itemsByPurchase.get(p.id) || [];
    setEditTarget(p);
    setEditPbfName(p.pbfName || '');
    setEditInvoiceNo(p.invoiceNo || '');
    setEditDate(normalizeDateInput(p.date));
    setEditPaymentType(p.paymentType === 'KREDIT' ? 'KREDIT' : 'CASH');
    setEditDueDate(p.dueDate ? p.dueDate.trim().slice(0, 10) : '');
    setEditPpn((p.ppn || 0) > 0 ? formatThousandID(String(p.ppn)) : '');
    setEditItems(
      pItems.length > 0
        ? pItems.map((it) => ({
            medicineName: it.medicineName || '',
            qty: String(it.qty || 1),
            unit: it.unit || 'Box',
            buyPrice: formatThousandID(String(it.buyPrice || 0)),
          }))
        : [{ medicineName: '', qty: '1', unit: 'Box', buyPrice: '' }]
    );
  };

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      createPurchase({
        pbfName,
        invoiceNo,
        date,
        ppn: parseThousandID(ppn),
        paymentType,
        dueDate,
        items: items.map((it) => ({
          medicineName: it.medicineName,
          qty: parseInt(it.qty, 10) || 0,
          unit: it.unit,
          buyPrice: parseThousandID(it.buyPrice),
        })),
      });
      setPbfName('');
      setInvoiceNo('');
      setDate(dayKeyID());
      setPaymentType('CASH');
      setDueDate('');
      setPpn('');
      setItems([{ medicineName: '', qty: '1', unit: 'Box', buyPrice: '' }]);
      notify('Faktur PBF tersimpan', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleSaveEditPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      updatePurchase(editTarget.id, {
        pbfName: editPbfName,
        invoiceNo: editInvoiceNo,
        date: editDate,
        ppn: parseThousandID(editPpn),
        paymentType: editPaymentType,
        dueDate: editDueDate,
        items: editItems.map((it) => ({
          medicineName: it.medicineName,
          qty: parseInt(it.qty, 10) || 0,
          unit: it.unit,
          buyPrice: parseThousandID(it.buyPrice),
        })),
      });
      setEditTarget(null);
      notify('Faktur PBF diperbarui', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const editPreviewTotal = useMemo(() => {
    const sub = editItems.reduce(
      (sum, it) => sum + (parseInt(it.qty, 10) || 0) * parseThousandID(it.buyPrice),
      0
    );
    return sub + parseThousandID(editPpn);
  }, [editItems, editPpn]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Faktur PBF & Daftar Supplier"
        subtitle="Catatan belanja PBF (Tunai/Kredit), pengingat jatuh tempo, dan kontak supplier"
        action={
          <div className="flex rounded-xl bg-[#DCEBE2] border border-[#B7D6C3] p-1 text-xs font-bold gap-1">
            <button
              type="button"
              onClick={() => setTab('FAKTUR')}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg transition ${
                tab === 'FAKTUR' ? 'bg-[#15803D] text-white' : 'text-[#1C1917] hover:bg-[#D0E3D8]'
              }`}
            >
              Faktur PBF ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('PEMASOK')}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg transition ${
                tab === 'PEMASOK' ? 'bg-[#15803D] text-white' : 'text-[#1C1917] hover:bg-[#D0E3D8]'
              }`}
            >
              Supplier ({suppliers.length})
            </button>
          </div>
        }
      />

      {tab === 'FAKTUR' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <form
            onSubmit={handleSavePurchase}
            className="xl:col-span-5 min-w-0 rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 space-y-3 text-sm h-fit shadow-xs"
          >
            <h3 className="font-extrabold text-base text-[#1C1917]">Catat Faktur PBF Baru</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="pbf-name" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Nama PBF (Supplier) *
                </label>
                <select
                  id="pbf-name"
                  required
                  value={pbfName}
                  onChange={(e) => setPbfName(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                >
                  <option value="">
                    {suppliers.length === 0
                      ? 'Belum ada supplier (isi di menu Supplier)'
                      : 'Pilih nama supplier...'}
                  </option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="pbf-invoice" className="block text-xs font-bold text-[#1C1917] mb-1">
                  No. Faktur
                </label>
                <input
                  id="pbf-invoice"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="Opsional"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="pbf-date" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Tgl Beli *
                </label>
                <input
                  id="pbf-date"
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="pbf-payment" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Pembayaran
                </label>
                <select
                  id="pbf-payment"
                  value={paymentType}
                  onChange={(e) =>
                    setPaymentType(e.target.value as 'CASH' | 'KREDIT')
                  }
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                >
                  <option value="CASH">TUNAI (CASH)</option>
                  <option value="KREDIT">KREDIT (TEMPO)</option>
                </select>
              </div>
              <div className={`min-w-0 ${paymentType !== 'KREDIT' ? 'sm:col-span-2' : ''}`}>
                <label htmlFor="pbf-ppn" className="block text-xs font-bold text-[#1C1917] mb-1">
                  PPN (Rp)
                </label>
                <input
                  id="pbf-ppn"
                  type="text"
                  inputMode="numeric"
                  value={ppn}
                  onChange={(e) => setPpn(formatThousandID(e.target.value))}
                  placeholder="0"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
              {paymentType === 'KREDIT' && (
                <div className="min-w-0">
                  <label htmlFor="pbf-due" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Tgl Jatuh Tempo Kredit
                  </label>
                  <input
                    id="pbf-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1C1917]">Daftar Obat Dibeli</span>
                <button
                  type="button"
                  onClick={() =>
                    setItems([
                      ...items,
                      { medicineName: '', qty: '1', unit: 'Box', buyPrice: '' },
                    ])
                  }
                  className="min-h-[44px] px-2 -mr-2 text-xs font-bold text-[#166534] hover:underline"
                >
                  + Tambah Baris
                </button>
              </div>
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    required
                    aria-label={`Nama obat baris ${idx + 1}`}
                    placeholder="Nama obat"
                    value={it.medicineName}
                    onChange={(e) =>
                      setItems(
                        items.map((x, i) =>
                          i === idx ? { ...x, medicineName: e.target.value } : x
                        )
                      )
                    }
                    className="col-span-12 sm:col-span-5 min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-xs text-[#1C1917] placeholder:text-[#57534E]"
                  />
                  <input
                    required
                    aria-label={`Jumlah baris ${idx + 1}`}
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={it.qty}
                    onChange={(e) =>
                      setItems(
                        items.map((x, i) =>
                          i === idx ? { ...x, qty: e.target.value } : x
                        )
                      )
                    }
                    className="col-span-4 sm:col-span-2 min-h-[44px] px-2 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-xs text-[#1C1917]"
                  />
                  <input
                    required
                    aria-label={`Harga beli baris ${idx + 1}`}
                    type="text"
                    inputMode="numeric"
                    placeholder="Harga"
                    value={it.buyPrice}
                    onChange={(e) =>
                      setItems(
                        items.map((x, i) =>
                          i === idx
                            ? { ...x, buyPrice: formatThousandID(e.target.value) }
                            : x
                        )
                      )
                    }
                    className={`${items.length > 1 ? 'col-span-6 sm:col-span-4' : 'col-span-8 sm:col-span-5'} min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-xs text-[#1C1917] placeholder:text-[#57534E]`}
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setItems(items.filter((_, i) => i !== idx))}
                      aria-label={`Hapus baris obat ${idx + 1}`}
                      className="col-span-2 sm:col-span-1 min-w-[44px] min-h-[44px] text-[#BA1A1A] flex items-center justify-center rounded-xl hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] py-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold transition"
            >
              Simpan Faktur PBF
            </button>
          </form>

          <div className="xl:col-span-7 min-w-0 space-y-3">
            {purchases.length === 0 ? (
              <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-10 text-center text-sm text-[#57534E] shadow-xs">
                Belum ada catatan faktur pembelian PBF.
              </div>
            ) : (
              <>
                {purchasesPager.visibleItems.map((p) => {
                  const pItems = itemsByPurchase.get(p.id) || [];
                  const left = dueDaysLeft(p.dueDate);
                  return (
                    <div
                      key={p.id}
                      className="cv-card rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 space-y-3 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-base text-[#1C1917]">
                              {p.pbfName}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                p.paymentType === 'KREDIT'
                                  ? 'bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]'
                                  : 'bg-[#DCFCE7] text-[#166534]'
                              }`}
                            >
                              {p.paymentType}
                            </span>
                          </div>
                          <p className="text-xs text-[#57534E]">
                            Tgl: {formatDateID(p.date)}
                            {p.invoiceNo && ` • Faktur: ${p.invoiceNo}`}
                            {p.paymentType === 'KREDIT' &&
                              p.dueDate &&
                              ` • Tempo: ${formatDateID(p.dueDate)} (${
                                left !== null ? `${left} hari` : ''
                              })`}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-extrabold text-base text-[#166534]">
                            {formatIDR(p.total)}
                          </p>
                          {p.ppn > 0 && (
                            <p className="text-[11px] text-[#57534E]">
                              Termasuk PPN {formatIDR(p.ppn)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-xs space-y-1 bg-[#DCEBE2] border border-[#B7D6C3] p-3 rounded-xl text-[#1C1917]">
                        {pItems.map((it) => (
                          <div key={it.id} className="flex justify-between gap-2">
                            <span>
                              {it.medicineName} ({it.qty} {it.unit} x{' '}
                              {formatIDR(it.buyPrice)})
                            </span>
                            <span className="font-bold">
                              {formatIDR(it.subtotal)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap justify-end gap-2">
                        {p.paymentType === 'KREDIT' && (
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                markPurchasePaid(p.id);
                                notify(`Faktur ${p.pbfName} ditandai lunas`, 'success');
                              } catch (err: any) {
                                notify(err.message, 'error');
                              }
                            }}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 transition"
                          >
                            <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" /> Tandai Lunas
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditPurchase(p)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#DCEBE2] hover:bg-[#D0E3D8] border border-[#B7D6C3] text-[#1C1917] text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            askConfirm(
                              `Hapus faktur ${p.pbfName}?`,
                              () => {
                                try {
                                  deletePurchase(p.id);
                                  if (editTarget?.id === p.id) setEditTarget(null);
                                  notify(`Faktur ${p.pbfName} dihapus`, 'info');
                                } catch (err: any) {
                                  notify(err.message, 'error');
                                }
                              },
                              { title: 'Hapus Faktur PBF', danger: true, confirmLabel: 'Hapus' }
                            )
                          }
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FEE2E2] hover:bg-[#FECACA] text-[#BA1A1A] text-xs font-bold transition"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
                <ListPaginationFooter
                  shown={purchasesPager.shownCount}
                  total={purchasesPager.total}
                  remaining={purchasesPager.remaining}
                  step={purchasesPager.step}
                  itemLabel="faktur"
                  onLoadMore={purchasesPager.loadMore}
                  sentinelRef={purchasesPager.sentinelRef}
                  className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3]"
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              try {
                saveSupplier(supName, supContact);
                setSupName('');
                setSupContact('');
                notify('Supplier ditambahkan', 'success');
              } catch (err: any) {
                notify(err.message, 'error');
              }
            }}
            className="lg:col-span-4 rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 space-y-3 text-sm h-fit shadow-xs"
          >
            <h3 className="font-extrabold text-base text-[#1C1917]">Tambah Supplier PBF</h3>
            <div>
              <label htmlFor="sup-name" className="block text-xs font-bold text-[#1C1917] mb-1">
                Nama Supplier *
              </label>
              <input
                id="sup-name"
                required
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Contoh: PT Enseval Putera"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917] placeholder:text-[#57534E]"
              />
            </div>
            <div>
              <label htmlFor="sup-contact" className="block text-xs font-bold text-[#1C1917] mb-1">
                Kontak / WhatsApp
              </label>
              <input
                id="sup-contact"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                placeholder="0812..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917] placeholder:text-[#57534E]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold transition"
            >
              Simpan Supplier
            </button>
          </form>

          <div className="lg:col-span-8 rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] divide-y divide-[#B7D6C3] shadow-xs overflow-hidden">
            {suppliers.length === 0 ? (
              <p className="p-10 text-center text-sm text-[#57534E]">
                Belum ada supplier terdaftar.
              </p>
            ) : (
              <>
                {suppliersPager.visibleItems.map((s) => (
                  <div
                    key={s.id}
                    className="cv-card p-4 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-bold text-sm text-[#1C1917]">{s.name}</p>
                      <p className="text-xs text-[#57534E]">
                        {s.contact || 'Tanpa nomor kontak'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteSupplier(s.id)}
                      aria-label={`Hapus supplier ${s.name}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#BA1A1A] hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <ListPaginationFooter
                  shown={suppliersPager.shownCount}
                  total={suppliersPager.total}
                  remaining={suppliersPager.remaining}
                  step={suppliersPager.step}
                  itemLabel="supplier"
                  onLoadMore={suppliersPager.loadMore}
                  sentinelRef={suppliersPager.sentinelRef}
                  className="bg-[#DCEBE2]/45"
                />
              </>
            )}
          </div>
        </div>
      )}

      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pbf-edit-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditTarget(null);
          }}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEditPurchase}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-3xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 sm:p-6 space-y-4 text-sm shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#B7D6C3]">
              <div>
                <h3 id="pbf-edit-modal-title" className="text-lg font-extrabold text-[#1C1917]">
                  Edit Faktur PBF
                </h3>
                <p className="text-xs text-[#57534E]">
                  Tambah obat yang terlewat atau perbaiki jumlah, harga, dan info faktur.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                aria-label="Tutup modal edit faktur"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 text-[#1C1917]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="edit-pbf-name" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Nama PBF (Supplier) *
                </label>
                <select
                  id="edit-pbf-name"
                  required
                  value={editPbfName}
                  onChange={(e) => setEditPbfName(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                >
                  <option value="">Pilih nama supplier...</option>
                  {editPbfName && !suppliers.some((s) => s.name === editPbfName) && (
                    <option value={editPbfName}>{editPbfName}</option>
                  )}
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="edit-pbf-invoice" className="block text-xs font-bold text-[#1C1917] mb-1">
                  No. Faktur
                </label>
                <input
                  id="edit-pbf-invoice"
                  value={editInvoiceNo}
                  onChange={(e) => setEditInvoiceNo(e.target.value)}
                  placeholder="Opsional"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="edit-pbf-date" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Tgl Beli *
                </label>
                <input
                  id="edit-pbf-date"
                  required
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="edit-pbf-payment" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Pembayaran
                </label>
                <select
                  id="edit-pbf-payment"
                  value={editPaymentType}
                  onChange={(e) => setEditPaymentType(e.target.value as 'CASH' | 'KREDIT')}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                >
                  <option value="CASH">TUNAI (CASH)</option>
                  <option value="KREDIT">KREDIT (TEMPO)</option>
                </select>
              </div>
              <div className={`min-w-0 ${editPaymentType !== 'KREDIT' ? 'sm:col-span-2' : ''}`}>
                <label htmlFor="edit-pbf-ppn" className="block text-xs font-bold text-[#1C1917] mb-1">
                  PPN (Rp)
                </label>
                <input
                  id="edit-pbf-ppn"
                  type="text"
                  inputMode="numeric"
                  value={editPpn}
                  onChange={(e) => setEditPpn(formatThousandID(e.target.value))}
                  placeholder="0"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
              {editPaymentType === 'KREDIT' && (
                <div className="min-w-0">
                  <label htmlFor="edit-pbf-due" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Tgl Jatuh Tempo Kredit
                  </label>
                  <input
                    id="edit-pbf-due"
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-[#1C1917]"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#1C1917]">Daftar Obat Dibeli</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditItems([
                      ...editItems,
                      { medicineName: '', qty: '1', unit: 'Box', buyPrice: '' },
                    ])
                  }
                  className="min-h-[44px] px-2 -mr-2 text-xs font-bold text-[#166534] hover:underline"
                >
                  + Tambah Baris
                </button>
              </div>
              {editItems.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    required
                    aria-label={`Edit nama obat baris ${idx + 1}`}
                    placeholder="Nama obat"
                    value={it.medicineName}
                    onChange={(e) =>
                      setEditItems(
                        editItems.map((x, i) =>
                          i === idx ? { ...x, medicineName: e.target.value } : x
                        )
                      )
                    }
                    className="col-span-12 sm:col-span-4 min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-xs text-[#1C1917] placeholder:text-[#57534E]"
                  />
                  <input
                    required
                    aria-label={`Edit jumlah baris ${idx + 1}`}
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={it.qty}
                    onChange={(e) =>
                      setEditItems(
                        editItems.map((x, i) =>
                          i === idx ? { ...x, qty: e.target.value } : x
                        )
                      )
                    }
                    className="col-span-3 sm:col-span-2 min-h-[44px] px-2 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-xs text-[#1C1917]"
                  />
                  <select
                    aria-label={`Edit satuan baris ${idx + 1}`}
                    value={it.unit}
                    onChange={(e) =>
                      setEditItems(
                        editItems.map((x, i) =>
                          i === idx ? { ...x, unit: e.target.value } : x
                        )
                      )
                    }
                    className="col-span-4 sm:col-span-2 min-h-[44px] px-2 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-xs text-[#1C1917]"
                  >
                    {!UNITS.includes(it.unit) && <option value={it.unit}>{it.unit}</option>}
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    aria-label={`Edit harga beli baris ${idx + 1}`}
                    type="text"
                    inputMode="numeric"
                    placeholder="Harga"
                    value={it.buyPrice}
                    onChange={(e) =>
                      setEditItems(
                        editItems.map((x, i) =>
                          i === idx
                            ? { ...x, buyPrice: formatThousandID(e.target.value) }
                            : x
                        )
                      )
                    }
                    className={`${editItems.length > 1 ? 'col-span-3 sm:col-span-3' : 'col-span-5 sm:col-span-4'} min-h-[44px] px-2.5 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-xs text-[#1C1917] placeholder:text-[#57534E]`}
                  />
                  {editItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setEditItems(editItems.filter((_, i) => i !== idx))}
                      aria-label={`Hapus baris obat edit ${idx + 1}`}
                      className="col-span-2 sm:col-span-1 min-w-[44px] min-h-[44px] text-[#BA1A1A] flex items-center justify-center rounded-xl hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#B7D6C3]">
              <span className="text-xs font-bold text-[#57534E]">Total Faktur</span>
              <span className="text-base font-extrabold text-[#166534]">
                {formatIDR(editPreviewTotal)}
              </span>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#DCEBE2] hover:bg-[#D0E3D8] border border-[#B7D6C3] text-[#1C1917] font-bold transition"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold transition"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 7. PENGINGAT STOK, KADALUARSA & JATUH TEMPO PBF (Matches PengingatScreen.kt)
// ============================================================================
export const PengingatScreen: React.FC<{ onNavigate?: (tab: string) => void }> = ({
  onNavigate,
}) => {
  const { medicines, purchases, markPurchasePaid } = useStore();
  const { notify } = useFeedback();
  const [activeCategoryTab, setActiveCategoryTab] = useState<'low' | 'exp' | 'pbf'>('low');
  const [lowFilter, setLowFilter] = useState<'all' | 'zero' | 'thin'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const lowStock = useMemo(
    () =>
      medicines
        .filter((m) => m.stock < 10)
        .sort((a, b) => a.stock - b.stock),
    [medicines]
  );

  const zeroStockCount = useMemo(
    () => lowStock.filter((m) => m.stock <= 0).length,
    [lowStock]
  );
  const thinStockCount = lowStock.length - zeroStockCount;

  const filteredLow = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lowStock.filter((m) => {
      if (lowFilter === 'zero' && m.stock > 0) return false;
      if (lowFilter === 'thin' && m.stock <= 0) return false;
      if (q && !`${m.name} ${m.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [lowStock, lowFilter, searchQuery]);

  const expiring = useMemo(
    () =>
      medicines
        .filter((m) => {
          const d = daysUntilExpiry(m.expiryDate);
          return d !== null && d <= 30;
        })
        .sort(
          (a, b) =>
            (daysUntilExpiry(a.expiryDate) ?? 999) -
            (daysUntilExpiry(b.expiryDate) ?? 999)
        ),
    [medicines]
  );

  const creditPbf = useMemo(
    () =>
      purchases
        .filter((p) => p.paymentType === 'KREDIT')
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')),
    [purchases]
  );

  const lowPager = useProgressiveList(filteredLow, {
    initial: 50,
    step: 50,
    resetKey: `${activeCategoryTab}|${lowFilter}|${searchQuery}`,
  });
  const expPager = useProgressiveList(expiring, {
    initial: 50,
    step: 50,
    resetKey: activeCategoryTab,
  });
  const pbfPager = useProgressiveList(creditPbf, {
    initial: 50,
    step: 50,
    resetKey: activeCategoryTab,
  });

  const categoryTabs = [
    {
      id: 'low' as const,
      title: 'Stok Rendah / Habis',
      count: lowStock.length,
      badgeCls: 'bg-[#BA1A1A] text-white',
      heading: 'Daftar Stok Rendah & Habis',
    },
    {
      id: 'exp' as const,
      title: 'Kadaluarsa <= 30 Hari',
      count: expiring.length,
      badgeCls: 'bg-[#92400E] text-white',
      heading: 'Obat Mendekati Kadaluarsa',
    },
    {
      id: 'pbf' as const,
      title: 'Faktur Kredit PBF',
      count: creditPbf.length,
      badgeCls: 'bg-[#15803D] text-white',
      heading: 'Tagihan Kredit PBF',
    },
  ];

  const activeMeta = categoryTabs.find((t) => t.id === activeCategoryTab) || categoryTabs[0];

  const renderEmptyNotice = (
    title: string,
    reason: string,
    actionLabel?: string,
    onAction?: () => void
  ) => (
    <div className="py-10 px-4 text-center space-y-2.5">
      <p className="text-sm font-bold text-[#1C1917]">{title}</p>
      <p className="text-xs text-[#57534E] max-w-md mx-auto">{reason}</p>
      {actionLabel && onAction && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={onAction}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF8F4] hover:bg-[#DCEBE2] border border-[#B7D6C3] text-xs font-bold text-[#166534] transition"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pengingat & Peringatan"
        subtitle="Pantau obat stok menipis, kadaluarsa <= 30 hari, dan tagihan kredit PBF"
      />

      {/* Category Summary Tabs */}
      <div
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        role="tablist"
        aria-label="Kategori peringatan"
      >
        {categoryTabs.map((t) => {
          const isActive = activeCategoryTab === t.id;
          return (
            <button
              key={t.id}
              id={`pengingat-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="pengingat-panel"
              onClick={() => setActiveCategoryTab(t.id)}
              className={`min-h-[56px] rounded-2xl border p-3.5 flex items-center justify-between gap-2 text-left transition ${
                isActive
                  ? 'bg-[#142E27] text-white border-[#142E27] shadow-xs'
                  : 'bg-[#FAF8F4] text-[#1C1917] border-[#B7D6C3] hover:bg-[#E8F2EC]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">{t.title}</p>
                <p
                  className={`text-[11px] mt-0.5 ${
                    isActive ? 'text-[#B7D6C3]' : 'text-[#57534E]'
                  }`}
                >
                  {isActive ? 'Sedang ditampilkan' : 'Klik untuk lihat'}
                </p>
              </div>
              <span
                className={`inline-flex items-center justify-center shrink-0 min-w-[34px] px-2.5 py-1 rounded-full text-xs font-bold leading-none tabular-nums ${t.badgeCls}`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Full-Width Focused Panel */}
      <div
        id="pengingat-panel"
        role="tabpanel"
        aria-labelledby={`pengingat-tab-${activeCategoryTab}`}
        className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] shadow-xs overflow-hidden"
      >
        <div className="p-3.5 sm:p-4 border-b border-[#B7D6C3] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold text-base text-[#1C1917]">{activeMeta.heading}</h2>

          {activeCategoryTab === 'low' && (
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <div
                className="flex flex-wrap gap-2 min-w-0"
                role="group"
                aria-label="Filter level stok peringatan"
              >
                {(
                  [
                    ['all', `Semua (${lowStock.length})`],
                    ['zero', `Stok 0 · Habis (${zeroStockCount})`],
                    ['thin', `Menipis 1-9 (${thinStockCount})`],
                  ] as const
                ).map(([k, lbl]) => {
                  const isActive = lowFilter === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setLowFilter(k)}
                      className={filterPillClass(isActive)}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <label htmlFor="pengingat-low-search" className="sr-only">
                Cari nama atau kategori obat
              </label>
              <input
                id="pengingat-low-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama / kategori obat..."
                className="min-h-[44px] w-full sm:w-56 px-3.5 py-2 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] text-sm sm:text-xs text-[#1C1917] placeholder:text-[#57534E]"
              />
            </div>
          )}
        </div>

        {activeCategoryTab === 'low' && (
          <div className="divide-y divide-[#B7D6C3]">
            {lowStock.length === 0 ? (
              renderEmptyNotice(
                'Semua stok obat aman (>= 10)',
                'Tidak ada obat dengan stok habis ataupun menipis saat ini.',
                onNavigate ? 'Lihat Semua Stok Obat' : undefined,
                onNavigate ? () => onNavigate('stok') : undefined
              )
            ) : filteredLow.length === 0 ? (
              renderEmptyNotice(
                'Tidak ada obat yang cocok',
                'Ubah kata kunci pencarian atau tampilkan semua level stok.',
                'Reset Filter',
                () => {
                  setLowFilter('all');
                  setSearchQuery('');
                }
              )
            ) : (
              <>
                {lowPager.visibleItems.map((m) => (
                  <div
                    key={m.id}
                    className="cv-card p-3.5 sm:px-4 flex items-center justify-between gap-3 hover:bg-[#DCEBE2]/70 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-[#1C1917] leading-snug break-words">
                        {m.name}
                      </p>
                      <p className="text-xs text-[#57534E] mt-0.5">{m.category}</p>
                    </div>
                    <StockPill stock={m.stock} />
                  </div>
                ))}
                <ListPaginationFooter
                  shown={lowPager.shownCount}
                  total={lowPager.total}
                  remaining={lowPager.remaining}
                  step={lowPager.step}
                  itemLabel="obat"
                  onLoadMore={lowPager.loadMore}
                  sentinelRef={lowPager.sentinelRef}
                  className="bg-[#DCEBE2]/45"
                />
              </>
            )}
          </div>
        )}

        {activeCategoryTab === 'exp' && (
          <div className="divide-y divide-[#B7D6C3]">
            {expiring.length === 0 ? (
              renderEmptyNotice(
                'Belum ada obat mendekati kadaluarsa (<= 30 hari)',
                'Semua obat dengan tanggal kadaluarsa tercatat masih aman di atas 30 hari.',
                onNavigate ? 'Cek Tanggal Exp di Stok Obat' : undefined,
                onNavigate ? () => onNavigate('stok') : undefined
              )
            ) : (
              <>
                {expPager.visibleItems.map((m) => {
                  const d = daysUntilExpiry(m.expiryDate) ?? 0;
                  return (
                    <div
                      key={m.id}
                      className="cv-card p-3.5 sm:px-4 flex items-center justify-between gap-3 hover:bg-[#DCEBE2]/70 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm text-[#1C1917] leading-snug break-words">
                          {m.name}
                        </p>
                        <p className="text-xs text-[#57534E] mt-0.5">
                          Exp: {formatDateID(m.expiryDate)}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center justify-center shrink-0 whitespace-nowrap min-w-[96px] px-2.5 py-1 rounded-full text-xs font-bold leading-none tabular-nums text-white ${
                          d <= 0 ? 'bg-[#BA1A1A]' : 'bg-[#92400E]'
                        }`}
                      >
                        {d <= 0 ? 'Sudah Exp' : `${d} hari lagi`}
                      </span>
                    </div>
                  );
                })}
                <ListPaginationFooter
                  shown={expPager.shownCount}
                  total={expPager.total}
                  remaining={expPager.remaining}
                  step={expPager.step}
                  itemLabel="obat"
                  onLoadMore={expPager.loadMore}
                  sentinelRef={expPager.sentinelRef}
                  className="bg-[#DCEBE2]/45"
                />
              </>
            )}
          </div>
        )}

        {activeCategoryTab === 'pbf' && (
          <div className="divide-y divide-[#B7D6C3]">
            {creditPbf.length === 0 ? (
              renderEmptyNotice(
                'Tidak ada hutang faktur PBF belum lunas',
                'Semua faktur kredit supplier sudah dilunasi atau dibayar tunai.',
                onNavigate ? 'Buka Faktur PBF' : undefined,
                onNavigate ? () => onNavigate('pbf') : undefined
              )
            ) : (
              <>
                {pbfPager.visibleItems.map((p) => {
                  const left = dueDaysLeft(p.dueDate);
                  return (
                    <div
                      key={p.id}
                      className="cv-card p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#DCEBE2]/70 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm text-[#1C1917] leading-snug break-words">
                          {p.pbfName}
                        </p>
                        <p className="text-xs text-[#57534E] mt-0.5">
                          Tempo: {p.dueDate ? formatDateID(p.dueDate) : 'Belum diatur'}
                          {left !== null && (
                            <strong
                              className={`ml-1.5 ${
                                left < 0 ? 'text-[#991B1B]' : 'text-[#1C1917]'
                              }`}
                            >
                              · {left < 0 ? `Lewat ${Math.abs(left)} hari!` : `${left} hari lagi`}
                            </strong>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-extrabold text-sm text-[#92400E] tabular-nums">
                          {formatIDR(p.total)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              markPurchasePaid(p.id);
                              notify(`Faktur ${p.pbfName} ditandai lunas`, 'success');
                            } catch (err: any) {
                              notify(err.message, 'error');
                            }
                          }}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold transition"
                        >
                          Lunasi
                        </button>
                      </div>
                    </div>
                  );
                })}
                <ListPaginationFooter
                  shown={pbfPager.shownCount}
                  total={pbfPager.total}
                  remaining={pbfPager.remaining}
                  step={pbfPager.step}
                  itemLabel="faktur"
                  onLoadMore={pbfPager.loadMore}
                  sentinelRef={pbfPager.sentinelRef}
                  className="bg-[#DCEBE2]/45"
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 8. RIWAYAT PENJUALAN SCREEN (Matches RiwayatScreen.kt)
// ============================================================================
type PaymentFilter = 'ALL' | 'Tunai' | 'QRIS' | 'Transfer';

export const RiwayatScreen: React.FC = () => {
  const { sales, saleItems } = useStore();
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('ALL');
  const [selectedSale, setSelectedSale] = useState<{
    sale: Sale;
    items: SaleItem[];
  } | null>(null);

  const itemsBySale = useMemo(() => {
    const map = new Map<number, SaleItem[]>();
    for (const it of saleItems) {
      const arr = map.get(it.saleId) || [];
      arr.push(it);
      map.set(it.saleId, arr);
    }
    return map;
  }, [saleItems]);

  const monthByMethod = useMemo(() => {
    const startM = jakartaMonthStartMillis();
    const endT = jakartaDayStartMillis(1);
    const res = { Tunai: 0, QRIS: 0, Transfer: 0 };
    for (const s of sales) {
      const t = parseISODate(s.createdAt)?.getTime() ?? -1;
      if (t >= startM && t < endT) {
        res[s.paymentMethod] = (res[s.paymentMethod] || 0) + s.total;
      }
    }
    return res;
  }, [sales]);

  const methodCounts = useMemo(() => {
    const counts = { ALL: sales.length, Tunai: 0, QRIS: 0, Transfer: 0 };
    for (const s of sales) {
      if (s.paymentMethod === 'Tunai') counts.Tunai += 1;
      else if (s.paymentMethod === 'QRIS') counts.QRIS += 1;
      else if (s.paymentMethod === 'Transfer') counts.Transfer += 1;
    }
    return counts;
  }, [sales]);

  const filtered = useMemo(() => {
    return [...sales]
      .sort(
        (a, b) =>
          (parseISODate(b.createdAt)?.getTime() ?? 0) -
          (parseISODate(a.createdAt)?.getTime() ?? 0)
      )
      .filter((s) => paymentFilter === 'ALL' || s.paymentMethod === paymentFilter);
  }, [sales, paymentFilter]);

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, s) => sum + s.total, 0),
    [filtered]
  );

  const salesPager = useProgressiveList(filtered, {
    initial: 50,
    step: 50,
    resetKey: paymentFilter,
  });

  const PILLS: { id: PaymentFilter; label: string }[] = [
    { id: 'ALL', label: 'Semua' },
    { id: 'Tunai', label: 'Cash' },
    { id: 'QRIS', label: 'QRIS' },
    { id: 'Transfer', label: 'Transfer' },
  ];

  const activePillLabel = PILLS.find((p) => p.id === paymentFilter)?.label || 'Semua';

  return (
    <div className="space-y-4 min-w-0">
      <PageHeader
        title="Riwayat Penjualan"
        subtitle={`${sales.length} transaksi tercatat • Klik Cetak Struk untuk mencetak ulang`}
      />

      {/* MB1 Month Summary by Payment Method */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(['Tunai', 'QRIS', 'Transfer'] as const).map((m) => (
          <div
            key={m}
            className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-4 shadow-xs min-w-0"
          >
            <span className="text-xs text-[#57534E]">
              Bulan Ini • {m === 'Tunai' ? 'Cash' : m}
            </span>
            <p className="text-lg font-extrabold mt-0.5 text-[#166534] tabular-nums">
              <AnimatedNumber value={monthByMethod[m]} format={formatIDR} />
            </p>
          </div>
        ))}
      </div>

      {/* Filter Card: Payment Pill Group + Dynamic Summary Bar */}
      <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-3.5 sm:p-4 shadow-xs space-y-3 min-w-0">
        <div className="flex flex-wrap gap-2 min-w-0" role="group" aria-label="Filter metode pembayaran">
          {PILLS.map((p) => {
            const isActive = paymentFilter === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPaymentFilter(p.id)}
                className={`min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-semibold transition whitespace-nowrap ${
                  isActive ? ACTIVE_PILL_CLS : INACTIVE_PILL_CLS
                }`}
              >
                <span>{p.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-[#FAF8F4] text-[#1C1917]'
                  }`}
                >
                  {methodCounts[p.id]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="pt-2.5 border-t border-dashed border-[#B7D6C3] flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
          <span>
            Menampilkan <strong className="text-[#1C1917]">{filtered.length}</strong> transaksi ({activePillLabel})
          </span>
          <span className="font-extrabold text-[#1C1917] tabular-nums">
            {formatIDR(filteredTotal)}
          </span>
        </div>
      </div>

      <div className="space-y-3 min-w-0">
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-10 text-center text-sm text-[#57534E]">
            Belum ada riwayat transaksi penjualan.
          </div>
        ) : (
          <>
            {salesPager.visibleItems.map((s) => {
              const its = itemsBySale.get(s.id) || [];
              const methodTone =
                s.paymentMethod === 'QRIS'
                  ? 'bg-[#E0F2FE] text-[#0369A1]'
                  : s.paymentMethod === 'Transfer'
                  ? 'bg-[#FEF3C7] text-[#92400E]'
                  : 'bg-[#DCFCE7] text-[#166534]';
              return (
                <div
                  key={s.id}
                  className="cv-card rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-4 shadow-xs flex flex-wrap items-center justify-between gap-3 min-w-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-extrabold text-sm text-[#1C1917]">{s.invoiceNo}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${methodTone}`}>
                        {s.paymentMethod === 'Tunai' ? 'Cash' : s.paymentMethod}
                      </span>
                      <span className="text-xs text-[#57534E]">
                        {formatDateTimeID(s.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#57534E] mt-1 break-words">
                      {its.map((i) => `${i.medicineName} (${i.qty})`).join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-auto">
                    <div className="text-right">
                      <p className="font-extrabold text-base text-[#166534] tabular-nums">
                        {formatIDR(s.total)}
                      </p>
                      <p className="text-[11px] text-[#57534E] tabular-nums">
                        Bayar: {formatIDR(s.amountPaid)} • Kembali:{' '}
                        {formatIDR(s.changeAmount)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSale({ sale: s, items: its })}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Struk
                    </button>
                  </div>
                </div>
              );
            })}
            <ListPaginationFooter
              shown={salesPager.shownCount}
              total={salesPager.total}
              remaining={salesPager.remaining}
              step={salesPager.step}
              itemLabel="transaksi"
              onLoadMore={salesPager.loadMore}
              sentinelRef={salesPager.sentinelRef}
              className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3]"
            />
          </>
        )}
      </div>

      {selectedSale && (
        <ReceiptModal
          sale={selectedSale.sale}
          items={selectedSale.items}
          onClose={() => setSelectedSale(null)}
        />
      )}
    </div>
  );
};

// ============================================================================
// 9. TUTUP BUKU & BACKUP JSON SCREEN (Matches TutupBukuScreen.kt & BackupScreen.kt)
// ============================================================================
export const BackupAndTutupBukuScreen: React.FC = () => {
  const {
    currentRole,
    closedMonths,
    tutupBulan,
    bukaBulan,
    exportBackupJson,
    importBackupJson,
    resetAllData,
  } = useStore();
  const isOwner = currentRole === 'owner';
  const { notify, askConfirm } = useFeedback();
  const [msg, setMsg] = useState<string | null>(null);
  const pastMonths = useMemo(() => getPastMonthsList(12), []);

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-apotek-lestari-${dayKeyID()}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg('File backup JSON berhasil diunduh.');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawText = String(reader.result || '');
      askConfirm(
        'Perhatian: Restore akan MENGGANTI seluruh data saat ini dengan isi file backup. Lanjutkan?',
        () => {
          try {
            const summary = importBackupJson(rawText);
            setMsg(summary);
            notify('Restore backup berhasil', 'success');
          } catch (err: any) {
            notify('Restore gagal: ' + err.message, 'error');
          }
        },
        { title: 'Konfirmasi Restore', danger: true, confirmLabel: 'Restore' }
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backup Data & Tutup Buku Bulanan"
        subtitle="Kompatibel penuh dengan file Backup JSON aplikasi Android Apotek Lestari"
      />

      {msg && (
        <div className="p-4 rounded-2xl bg-[#DCFCE7] border border-[#B7D6C3] text-sm font-bold text-[#1C1917]">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Backup & Restore JSON */}
        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 space-y-4 shadow-xs">
          <h3 className="font-extrabold text-base text-[#1C1917]">
            Backup &amp; Restore (.json Android / Web)
          </h3>
          <p className="text-xs text-[#57534E]">
            File JSON dari Web ini bisa di-restore langsung di aplikasi Android, dan file backup dari HP Android juga bisa di-restore di sini.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-2 transition"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Unduh Backup (.json)
            </button>
            {isOwner && (
              <label className="min-h-[44px] cursor-pointer px-4 py-2.5 rounded-xl bg-[#DCEBE2] hover:bg-[#D0E3D8] border border-[#B7D6C3] text-[#1C1917] text-xs font-bold flex items-center gap-2 transition">
                <Upload className="w-4 h-4" aria-hidden="true" /> Restore dari File (.json)
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {isOwner ? (
            <div className="pt-4 border-t border-[#B7D6C3]">
              <button
                type="button"
                onClick={() =>
                  askConfirm(
                    'PERINGATAN: Hapus SEMUA data lokal dan cloud secara permanen?',
                    async () => {
                      try {
                        await resetAllData();
                        setMsg('Semua data telah direset.');
                        notify('Semua data telah direset', 'info');
                      } catch (err: any) {
                        notify(err?.message || 'Gagal mereset data', 'error');
                      }
                    },
                    { title: 'Reset Semua Data', danger: true, confirmLabel: 'Reset Permanen' }
                  )
                }
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FEE2E2] hover:bg-[#FECACA] text-[#BA1A1A] text-xs font-bold transition"
              >
                Reset Semua Data
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-[#57534E] pt-2 border-t border-[#B7D6C3]">
              Restore backup dan Reset Semua Data hanya tersedia untuk akun Owner.
            </p>
          )}
        </div>

        {/* Tutup Buku Bulanan */}
        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-5 space-y-3 shadow-xs">
          <h3 className="font-extrabold text-base text-[#1C1917]">
            Tutup Buku Bulanan (Kunci Periode)
          </h3>
          <p className="text-xs text-[#57534E]">
            Bulan yang sudah ditutup terkunci dari penambahan/penghapusan kas, penjualan, dan faktur PBF.
          </p>
          <div className="space-y-2 max-h-72 overflow-y-auto overscroll-contain">
            {pastMonths.map((b) => {
              const locked = closedMonths.includes(b);
              return (
                <div
                  key={b}
                  className="p-3 rounded-2xl bg-[#DCEBE2] border border-[#B7D6C3] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#57534E]" aria-hidden="true" />
                    <span className="font-bold text-sm text-[#1C1917]">
                      {namaBulanIndonesia(b)}
                    </span>
                  </div>
                  {locked ? (
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          bukaBulan(b);
                          notify(`${namaBulanIndonesia(b)} dibuka kembali`, 'info');
                        } catch (err: any) {
                          notify(err.message, 'error');
                        }
                      }}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] text-[#92400E] text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <Unlock className="w-3.5 h-3.5" aria-hidden="true" /> Terkunci (Buka)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          tutupBulan(b);
                          notify(`${namaBulanIndonesia(b)} ditutup`, 'success');
                        } catch (err: any) {
                          notify(err.message, 'error');
                        }
                      }}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Tutup Bulan
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
