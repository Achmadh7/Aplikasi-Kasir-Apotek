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
import { CapsuleBadge, LiquidSegmentedControl } from './CouiPrimitives';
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

  const activePillLabel =
    paymentFilter === 'ALL' ? 'Semua' : paymentFilter === 'Tunai' ? 'Cash' : paymentFilter;

  return (
    <div className="space-y-4 min-w-0">
      <PageHeader
        title="Riwayat Penjualan"
        subtitle={`${sales.length} transaksi tercatat • Klik Struk untuk mencetak ulang`}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {(['Tunai', 'QRIS', 'Transfer'] as const).map((m) => (
          <div
            key={m}
            className="coui-card p-5 space-y-1 min-w-0"
          >
            <span className="text-xs font-semibold text-[#64748B]">
              Bulan Ini &bull; {m === 'Tunai' ? 'Cash' : m}
            </span>
            <p className="font-display text-xl font-extrabold text-[#0F172A] tabular-nums">
              <AnimatedNumber value={monthByMethod[m]} format={formatIDR} />
            </p>
          </div>
        ))}
      </div>

      <div className="coui-card p-4 space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 w-full sm:flex-1 sm:min-w-[220px] sm:max-w-xs rounded-full bg-white border border-[#0F172A]/[0.12] px-3.5 min-h-[42px] focus-within:border-[#059669]">
            <Search className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
            <input
              id="riwayat-search"
              type="text"
              aria-label="Cari no. struk atau nama obat"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari no. struk atau nama obat..."
              className="flex-1 min-w-0 bg-transparent text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian struk"
                className="btn-press w-7 h-7 flex items-center justify-center rounded-full text-[#64748B] hover:text-[#0F172A] hover:bg-[#0F172A]/[0.06]"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <LiquidSegmentedControl
            compact
            ariaLabel="Filter metode pembayaran"
            value={paymentFilter}
            onChange={setPaymentFilter}
            options={[
              { id: 'ALL', label: 'Semua', badge: methodCounts.ALL },
              { id: 'Tunai', label: 'Cash', badge: methodCounts.Tunai },
              { id: 'QRIS', label: 'QRIS', badge: methodCounts.QRIS },
              { id: 'Transfer', label: 'Transfer', badge: methodCounts.Transfer },
            ]}
          />
        </div>

        <div className="pt-2.5 border-t border-[#0F172A]/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>
            Menampilkan <strong className="text-[#0F172A]">{filtered.length}</strong> transaksi ({activePillLabel})
          </span>
          <span className="font-display font-extrabold text-sm text-[#047857] tabular-nums">
            {formatIDR(filteredTotal)}
          </span>
        </div>
      </div>

      <div className="space-y-3 min-w-0">
        {filtered.length === 0 ? (
          <div className="coui-card p-12 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0F172A]">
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
                  ? 'blue'
                  : s.paymentMethod === 'Transfer'
                  ? 'amber'
                  : 'emerald';
              return (
                <div
                  key={s.id}
                  className="cv-card coui-card p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 min-w-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-sm text-[#0F172A]">{s.invoiceNo}</span>
                      <CapsuleBadge tone={methodTone}>
                        {s.paymentMethod === 'Tunai' ? 'Cash' : s.paymentMethod}
                      </CapsuleBadge>
                      <span className="text-xs text-[#64748B]">
                        {formatDateTimeID(s.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] mt-1 break-words">
                      {its.map((i) => `${i.medicineName} (${i.qty})`).join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-auto">
                    <div className="text-right">
                      <p className="font-display font-extrabold text-base text-[#047857] tabular-nums">
                        {formatIDR(s.total)}
                      </p>
                      <p className="text-xs text-[#64748B] tabular-nums">
                        Bayar: {formatIDR(s.amountPaid)} &bull; Kembali:{' '}
                        {formatIDR(s.changeAmount)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSale({ sale: s, items: its })}
                      className="btn-press coui-btn-primary min-h-[40px] px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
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
              className="coui-card"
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
