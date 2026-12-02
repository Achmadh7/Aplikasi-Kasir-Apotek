import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import {
  Sale,
  SaleItem,
  formatIDR,
  jakartaDayStartMillis,
  jakartaMonthStartMillis,
  parseISODate,
  formatDateTimeID,
} from '../types';
import {
  PageHeader,
  ReceiptModal,
  useJakartaDayKey,
  filterPillClass,
} from './ScreenShared';
import { AnimatedNumber } from './AnimatedNumber';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import { Printer, Search, X } from 'lucide-react';

type PaymentFilter = 'ALL' | 'Tunai' | 'QRIS' | 'Transfer';

export const RiwayatScreen: React.FC = () => {
  const { sales, saleItems } = useStore();
  const todayKey = useJakartaDayKey();
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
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
  }, [sales, todayKey]);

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
    const q = searchQuery.trim().toLowerCase();
    return [...sales]
      .sort(
        (a, b) =>
          (parseISODate(b.createdAt)?.getTime() ?? 0) -
          (parseISODate(a.createdAt)?.getTime() ?? 0)
      )
      .filter((s) => {
        if (paymentFilter !== 'ALL' && s.paymentMethod !== paymentFilter) return false;
        if (!q) return true;
        if (s.invoiceNo.toLowerCase().includes(q)) return true;
        const its = itemsBySale.get(s.id) || [];
        return its.some((i) => i.medicineName.toLowerCase().includes(q));
      });
  }, [sales, paymentFilter, searchQuery, itemsBySale]);

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, s) => sum + s.total, 0),
    [filtered]
  );

  const salesPager = useProgressiveList(filtered, {
    initial: 50,
    step: 50,
    resetKey: `${paymentFilter}|${searchQuery.trim().toLowerCase()}`,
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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(['Tunai', 'QRIS', 'Transfer'] as const).map((m) => (
          <div
            key={m}
            className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-4 shadow-[0_1px_2px_rgba(17,40,34,0.04)] min-w-0"
          >
            <span className="text-xs font-medium text-[#57534E]">
              Bulan Ini • {m === 'Tunai' ? 'Cash' : m}
            </span>
            <p className="text-lg font-extrabold mt-0.5 text-[#112822] tabular-nums">
              <AnimatedNumber value={monthByMethod[m]} format={formatIDR} />
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(17,40,34,0.04)] space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-xs">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#57534E]"
              aria-hidden="true"
            />
            <input
              id="riwayat-search"
              type="text"
              aria-label="Cari no. struk atau nama obat"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari no. struk atau nama obat..."
              className="w-full min-h-[44px] pl-10 pr-11 py-2 rounded-xl bg-white border border-[#6E8779] text-sm sm:text-xs text-[#1A1816] placeholder:text-[#57534E] focus:outline-none focus:ring-2 focus:ring-[#15803D]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian struk"
                className="btn-press absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#57534E] hover:text-[#1A1816] hover:bg-[#EEF3EF]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 min-w-0" role="group" aria-label="Filter metode pembayaran">
            {PILLS.map((p) => {
              const isActive = paymentFilter === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setPaymentFilter(p.id)}
                  className={filterPillClass(isActive)}
                >
                  <span>{p.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[#EEF3EF] text-[#1A1816]'
                    }`}
                  >
                    {methodCounts[p.id]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2.5 border-t border-dashed border-[#CBD7D0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
          <span>
            Menampilkan <strong className="text-[#1A1816]">{filtered.length}</strong> transaksi ({activePillLabel})
          </span>
          <span className="font-bold text-[#1A1816] tabular-nums">
            {formatIDR(filteredTotal)}
          </span>
        </div>
      </div>

      <div className="space-y-3 min-w-0">
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#1A1816]">
              {sales.length === 0
                ? 'Belum ada riwayat transaksi penjualan.'
                : 'Tidak ada struk yang cocok dengan filter atau pencarian.'}
            </p>
            {(searchQuery || paymentFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPaymentFilter('ALL');
                }}
                className={filterPillClass(false)}
              >
                Reset Pencarian &amp; Filter
              </button>
            )}
          </div>
        ) : (
          <>
            {salesPager.visibleItems.map((s) => {
              const its = itemsBySale.get(s.id) || [];
              const methodTone =
                s.paymentMethod === 'QRIS'
                  ? 'bg-[#EFF6FF] text-[#075985]'
                  : s.paymentMethod === 'Transfer'
                  ? 'bg-[#FEF3C7] text-[#92400E]'
                  : 'bg-[#DCFCE7] text-[#166534]';
              return (
                <div
                  key={s.id}
                  className="cv-card surface-row-hover rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-4 shadow-[0_1px_2px_rgba(17,40,34,0.04)] flex flex-wrap items-center justify-between gap-3 min-w-0 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-sm text-[#112822]">{s.invoiceNo}</span>
                      <span className={`px-2 py-0.5 rounded-md text-xs font-semibold ${methodTone}`}>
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
                      <p className="text-xs text-[#57534E] tabular-nums">
                        Bayar: {formatIDR(s.amountPaid)} • Kembali:{' '}
                        {formatIDR(s.changeAmount)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSale({ sale: s, items: its })}
                      className="btn-press min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5"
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
              className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0]"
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
