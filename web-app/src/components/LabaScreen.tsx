import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { exportRowsToXlsx } from '../excel';
import {
  formatIDR,
  jakartaDayStartMillis,
  jakartaMonthStartMillis,
  parseISODate,
  dayKeyID,
  formatLocaleDateTimeWIB,
} from '../types';
import {
  PageHeader,
  useJakartaDayKey,
  filterPillClass,
} from './ScreenShared';
import { AnimatedNumber } from './AnimatedNumber';
import { useIsMdUp, useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import { Download } from 'lucide-react';

export const LabaScreen: React.FC = () => {
  const { medicines, sales, saleItems, cashEntries } = useStore();
  const todayKey = useJakartaDayKey();
  const isMdUp = useIsMdUp();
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
  }, [medicines, sales, saleItems, cashEntries, period, todayKey]);

  const labaPager = useProgressiveList(report.byMedicine, {
    initial: 60,
    step: 60,
    resetKey: period,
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
        subtitle: `Dicetak: ${formatLocaleDateTimeWIB()} | Produk Terjual: ${rows.length}`,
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
            className="btn-press min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Ekspor Rekap Excel
          </button>
        }
      />

      <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(17,40,34,0.04)] min-w-0">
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
                aria-pressed={isActive}
                onClick={() => setPeriod(k)}
                className={filterPillClass(isActive)}
              >
                {lbl}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-5 shadow-[0_1px_2px_rgba(17,40,34,0.04)]">
          <span className="text-xs font-semibold text-[#57534E]">Total Penjualan (Omzet)</span>
          <p className="text-2xl font-extrabold mt-1 text-[#112822] tabular-nums">
            <AnimatedNumber value={report.revenue} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            {report.transactionCount} transaksi • {report.itemsSold} unit
          </span>
        </div>
        <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-5 shadow-[0_1px_2px_rgba(17,40,34,0.04)]">
          <span className="text-xs font-semibold text-[#57534E]">HPP (Modal Obat Terjual)</span>
          <p className="text-2xl font-extrabold mt-1 text-[#92400E] tabular-nums">
            <AnimatedNumber value={report.hpp} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            Laba Kotor: {formatIDR(report.grossProfit)} (
            {report.grossMarginPct.toFixed(1)}%)
          </span>
        </div>
        <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-5 shadow-[0_1px_2px_rgba(17,40,34,0.04)]">
          <span className="text-xs font-semibold text-[#57534E]">Biaya Operasional</span>
          <p className="text-2xl font-extrabold mt-1 text-[#991B1B] tabular-nums">
            <AnimatedNumber value={report.operationalExpense} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            Kas keluar selain Beli Stok ({formatIDR(report.stockPurchaseExpense)})
          </span>
        </div>
        <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-5 shadow-[0_1px_2px_rgba(17,40,34,0.04)]">
          <span className="text-xs font-semibold text-[#57534E]">Laba Bersih</span>
          <p className="text-2xl font-extrabold mt-1 text-[#166534] tabular-nums">
            <AnimatedNumber value={report.netProfit} format={formatIDR} />
          </p>
          <span className="text-xs text-[#57534E]">
            Margin Bersih: {report.marginPct.toFixed(1)}%
          </span>
        </div>
      </div>

      <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] shadow-[0_1px_2px_rgba(17,40,34,0.04)] overflow-x-clip">
        <div className="p-4 font-extrabold text-sm text-[#112822] border-b border-[#CBD7D0]">
          Rincian Penjualan &amp; Laba per Obat ({report.byMedicine.length} jenis)
        </div>
        {report.byMedicine.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2">
            <p className="text-sm font-bold text-[#1A1816]">Belum ada data penjualan di periode ini</p>
            <p className="text-xs text-[#57534E]">Pilih periode lain atau selesaikan transaksi di Kasir.</p>
          </div>
        ) : !isMdUp ? (
          <div className="divide-y divide-[#DCE5DF]">
            {labaPager.visibleItems.map((m, i) => (
              <div key={i} className="cv-card p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#1A1816] break-words">{m.name}</p>
                    <p className="text-xs text-[#57534E]">{m.category} • Terjual {m.qty}</p>
                  </div>
                  <p className="font-extrabold text-sm text-[#166534] tabular-nums shrink-0">
                    {formatIDR(m.revenue - m.hpp)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E] tabular-nums">
                  <span>Omzet: <strong className="text-[#1A1816]">{formatIDR(m.revenue)}</strong></span>
                  <span>HPP: {formatIDR(m.hpp)}</span>
                </div>
              </div>
            ))}
            <ListPaginationFooter
              shown={labaPager.shownCount}
              total={labaPager.total}
              remaining={labaPager.remaining}
              step={labaPager.step}
              itemLabel="obat"
              onLoadMore={labaPager.loadMore}
              sentinelRef={labaPager.sentinelRef}
              className="border-t border-[#CBD7D0] bg-[#FCFBF8]"
            />
          </div>
        ) : (
          <div className="overflow-x-auto xl:overflow-visible">
            <table className="w-full text-left text-sm">
              <thead className="xl:sticky xl:top-0 z-10 bg-[#EEF3EF] shadow-[inset_0_-1px_0_#CBD7D0] text-xs font-semibold text-[#112822]">
                <tr>
                  <th className="py-3 px-4 whitespace-nowrap">Nama Obat</th>
                  <th className="py-3 px-3 whitespace-nowrap">Kategori</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Terjual</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Omzet</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">HPP</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Laba Kotor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5DF]">
                {labaPager.visibleItems.map((m, i) => (
                  <tr key={i} className="surface-row-hover transition-colors">
                    <td className="py-3 px-4 font-semibold text-[#1A1816]">{m.name}</td>
                    <td className="py-3 px-3 text-xs text-[#57534E]">{m.category}</td>
                    <td className="py-3 px-3 text-right font-bold text-[#1A1816] tabular-nums">{m.qty}</td>
                    <td className="py-3 px-3 text-right text-[#1A1816] tabular-nums">{formatIDR(m.revenue)}</td>
                    <td className="py-3 px-3 text-right text-[#57534E] tabular-nums">
                      {formatIDR(m.hpp)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-[#166534] tabular-nums">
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
              className="border-t border-[#CBD7D0] bg-[#FCFBF8]"
            />
          </div>
        )}
      </div>
    </div>
  );
};
