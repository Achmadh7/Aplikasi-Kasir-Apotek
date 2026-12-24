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
import { PageHeader, useJakartaDayKey } from './ScreenShared';
import { LiquidSegmentedControl } from './CouiPrimitives';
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
    <div className="space-y-4">
      <PageHeader
        title="Laporan Laba & HPP"
        subtitle="Perhitungan Laba Kotor (Omzet - HPP snapshot) & Laba Bersih"
        action={
          <button
            type="button"
            onClick={exportRekapExcel}
            className="btn-press coui-btn-primary min-h-[42px] px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Ekspor Rekap Excel
          </button>
        }
      />

      <div>
        <LiquidSegmentedControl
          ariaLabel="Filter periode laporan laba"
          value={period}
          onChange={setPeriod}
          options={[
            { id: 'today', label: 'Hari Ini' },
            { id: 'month', label: 'Bulan Ini' },
            { id: 'last30', label: '30 Hari Terakhir' },
            { id: 'all', label: 'Semua Waktu' },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="coui-card p-5 space-y-1">
          <span className="text-xs font-semibold text-[#64748B]">Total Penjualan (Omzet)</span>
          <p className="font-display text-2xl font-extrabold text-[#0F172A] tabular-nums">
            <AnimatedNumber value={report.revenue} format={formatIDR} />
          </p>
          <span className="text-xs text-[#64748B]">
            {report.transactionCount} transaksi &bull; {report.itemsSold} unit
          </span>
        </div>
        <div className="coui-card p-5 space-y-1">
          <span className="text-xs font-semibold text-[#64748B]">HPP (Modal Obat Terjual)</span>
          <p className="font-display text-2xl font-extrabold text-[#D97706] tabular-nums">
            <AnimatedNumber value={report.hpp} format={formatIDR} />
          </p>
          <span className="text-xs text-[#64748B]">
            Laba Kotor: {formatIDR(report.grossProfit)} ({report.grossMarginPct.toFixed(1)}%)
          </span>
        </div>
        <div className="coui-card p-5 space-y-1">
          <span className="text-xs font-semibold text-[#64748B]">Biaya Operasional</span>
          <p className="font-display text-2xl font-extrabold text-[#DC2626] tabular-nums">
            <AnimatedNumber value={report.operationalExpense} format={formatIDR} />
          </p>
          <span className="text-xs text-[#64748B]">
            Kas keluar selain Beli Stok ({formatIDR(report.stockPurchaseExpense)})
          </span>
        </div>
        <div className="coui-card p-5 space-y-1">
          <span className="text-xs font-semibold text-[#64748B]">Laba Bersih</span>
          <p className="font-display text-2xl font-extrabold text-[#047857] tabular-nums">
            <AnimatedNumber value={report.netProfit} format={formatIDR} />
          </p>
          <span className="text-xs text-[#64748B]">
            Margin Bersih: {report.marginPct.toFixed(1)}%
          </span>
        </div>
      </div>

      <div className="coui-card overflow-hidden">
        <div className="px-5 py-4 font-display font-bold text-base text-[#0F172A] border-b border-[#0F172A]/[0.07]">
          Rincian Penjualan &amp; Laba per Obat ({report.byMedicine.length} jenis)
        </div>
        {report.byMedicine.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <p className="font-display text-sm font-bold text-[#0F172A]">Belum ada data penjualan di periode ini</p>
            <p className="text-xs text-[#64748B]">Pilih periode lain atau selesaikan transaksi di Kasir.</p>
          </div>
        ) : !isMdUp ? (
          <div className="divide-y divide-[#0F172A]/[0.06]">
            {labaPager.visibleItems.map((m, i) => (
              <div key={i} className="cv-card p-4 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#0F172A] break-words">{m.name}</p>
                    <p className="text-xs text-[#64748B]">{m.category} &bull; Terjual {m.qty}</p>
                  </div>
                  <p className="font-display font-extrabold text-sm text-[#047857] tabular-nums shrink-0">
                    {formatIDR(m.revenue - m.hpp)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] tabular-nums">
                  <span>Omzet: <strong className="text-[#0F172A]">{formatIDR(m.revenue)}</strong></span>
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
              className="border-t border-[#0F172A]/[0.06] bg-white/50"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F4F6FA] border-b border-[#0F172A]/[0.07] text-[11px] uppercase tracking-wider font-bold text-[#64748B]">
                <tr>
                  <th className="py-3.5 px-5 whitespace-nowrap">Nama Obat</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">Kategori</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Terjual</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Omzet</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">HPP</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Laba Kotor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F172A]/[0.06]">
                {labaPager.visibleItems.map((m, i) => (
                  <tr key={i} className="surface-row-hover transition-colors">
                    <td className="py-3.5 px-5 font-semibold text-[#0F172A]">{m.name}</td>
                    <td className="py-3.5 px-3 text-xs text-[#64748B]">{m.category}</td>
                    <td className="py-3.5 px-3 text-right font-bold text-[#0F172A] tabular-nums">{m.qty}</td>
                    <td className="py-3.5 px-3 text-right text-[#0F172A] tabular-nums">{formatIDR(m.revenue)}</td>
                    <td className="py-3.5 px-3 text-right text-[#64748B] tabular-nums">
                      {formatIDR(m.hpp)}
                    </td>
                    <td className="py-3.5 px-5 text-right font-display font-bold text-[#047857] tabular-nums">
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
              className="border-t border-[#0F172A]/[0.06] bg-white/50"
            />
          </div>
        )}
      </div>
    </div>
  );
};
