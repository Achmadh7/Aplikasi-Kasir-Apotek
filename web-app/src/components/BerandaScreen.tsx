import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../store';
import { AnimatedNumber } from './AnimatedNumber';
import {
  formatIDR,
  formatCompactIDR,
  jakartaDayStartMillis,
  parseISODate,
  formatDateTimeID,
  daysUntilExpiry,
} from '../types';
import { useJakartaDayKey } from './ScreenShared';
import { AlertTriangle, TrendingUp, Package, CheckCircle2 } from 'lucide-react';

export const BerandaScreen: React.FC<{ onNavigate: (tab: string) => void }> = ({
  onNavigate,
}) => {
  const { medicines, sales, saleItems, cashEntries, purchases } = useStore();
  const todayKey = useJakartaDayKey();

  const dash = useMemo(() => {
    const startToday = jakartaDayStartMillis(0);
    const endToday = jakartaDayStartMillis(1);
    const startYesterday = jakartaDayStartMillis(-1);

    let todayIn = 0,
      yesterdayIn = 0;

    for (const e of cashEntries) {
      const t = parseISODate(e.createdAt)?.getTime();
      if (!t) continue;
      if (t >= startToday && t < endToday) {
        if (e.type === 'in' && e.source === 'sale') todayIn += e.amount;
      }
      if (t >= startYesterday && t < startToday) {
        if (e.type === 'in' && e.source === 'sale') yesterdayIn += e.amount;
      }
    }

    const lowStockCount = medicines.filter((m) => m.stock < 10).length;
    const expiringCount = medicines.filter((m) => {
      const d = daysUntilExpiry(m.expiryDate);
      return d !== null && d <= 30;
    }).length;
    const creditPbfCount = purchases.filter((p) => p.paymentType === 'KREDIT').length;

    const todaySales = sales.filter((s) => {
      const t = parseISODate(s.createdAt)?.getTime() ?? -1;
      return t >= startToday && t < endToday;
    });

    const recentSales = [...sales]
      .sort(
        (a, b) =>
          (parseISODate(b.createdAt)?.getTime() ?? 0) -
          (parseISODate(a.createdAt)?.getTime() ?? 0)
      )
      .slice(0, 4);

    const itemsCountBySale = new Map<number, number>();
    for (const it of saleItems) {
      itemsCountBySale.set(it.saleId, (itemsCountBySale.get(it.saleId) || 0) + 1);
    }

    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const offset = 6 - i;
      const dStart = jakartaDayStartMillis(-offset);
      const dEnd = dStart + 86_400_000;
      let inc = 0;
      for (const e of cashEntries) {
        const t = parseISODate(e.createdAt)?.getTime();
        if (!t || t < dStart || t >= dEnd) continue;
        if (e.type === 'in' && e.source === 'sale') inc += e.amount;
      }
      const d = new Date(dStart);
      const label = new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        weekday: 'short',
      }).format(d);
      return { label, inc, isToday: offset === 0 };
    });

    const total7Days = last7Days.reduce((sum, d) => sum + d.inc, 0);

    return {
      todayIn,
      yesterdayIn,
      lowStockCount,
      expiringCount,
      creditPbfCount,
      totalSalesToday: todaySales.length,
      last7Days,
      total7Days,
      avg7Days: Math.round(total7Days / 7),
      recentSales,
      itemsCountBySale,
    };
  }, [medicines, sales, saleItems, cashEntries, purchases, todayKey]);

  const maxBar = Math.max(1, ...dash.last7Days.map((d) => d.inc));

  const [chartReady, setChartReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setChartReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const diffYesterday = dash.todayIn - dash.yesterdayIn;
  const totalAlerts = dash.lowStockCount + dash.expiringCount + dash.creditPbfCount;
  const avgTicket = dash.totalSalesToday > 0 ? Math.round(dash.todayIn / dash.totalSalesToday) : 0;

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Beranda Apotek Lestari</h1>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-3.5 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#1C1917] truncate">
              Penjualan Hari Ini
            </p>
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#166534]">
              {diffYesterday >= 0 ? 'Naik' : 'Turun'}
            </span>
          </div>
          <p className="text-lg sm:text-2xl font-extrabold mt-1.5 tabular-nums text-[#1C1917] truncate">
            <AnimatedNumber value={dash.todayIn} format={formatIDR} />
          </p>
          <p className="text-[11px] mt-1 text-[#57534E] truncate">
            {diffYesterday >= 0 ? '+' : ''}
            {formatCompactIDR(diffYesterday)} vs kemarin
          </p>
        </div>

        <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-3.5 sm:p-4 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#1C1917] truncate">
              Transaksi Hari Ini
            </p>
            <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#E0F2FE] text-[#0369A1]">
              Struk
            </span>
          </div>
          <p className="text-lg sm:text-2xl font-extrabold mt-1.5 tabular-nums text-[#1C1917]">
            <AnimatedNumber value={dash.totalSalesToday} /> Struk
          </p>
          <p className="text-[11px] mt-1 text-[#57534E] truncate">
            Rata-rata {formatCompactIDR(avgTicket)} / struk
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-4 sm:p-5 shadow-xs min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-[#1C1917]">
                Penjualan 7 Hari Terakhir
              </h3>
              <p className="text-[11px] text-[#57534E]">
                Total omzet harian beserta angka nominal
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#166534] shrink-0">
              7 Hari
            </span>
          </div>

          <div className="pt-4">
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 items-end h-44 sm:h-52 border-b border-[#B7D6C3] pb-2">
              {dash.last7Days.map((d, i) => (
                <div key={i} className="flex flex-col items-center justify-end h-full gap-1.5 min-w-0">
                  <span className="text-[9.5px] sm:text-[11px] font-bold text-[#1C1917] tabular-nums whitespace-nowrap">
                    {d.inc > 0 ? formatCompactIDR(d.inc) : '0'}
                  </span>
                  <div
                    title={`${d.label}: ${formatIDR(d.inc)}`}
                    style={{
                      height: chartReady ? `${Math.max(4, (d.inc / maxBar) * 78)}%` : '0%',
                      transition: 'height 620ms cubic-bezier(0.22, 1, 0.36, 1)',
                      transitionDelay: `${i * 55}ms`,
                    }}
                    className={`w-full max-w-[40px] rounded-t-lg ${
                      d.isToday ? 'bg-[#15803D]' : 'bg-[#86EFAC]'
                    }`}
                  />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 mt-2 text-center">
              {dash.last7Days.map((d, i) => (
                <span
                  key={i}
                  className={`text-[10px] sm:text-[11.5px] font-semibold ${
                    d.isToday ? 'text-[#166534] font-bold' : 'text-[#57534E]'
                  }`}
                >
                  {d.label}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-3.5 pt-3 border-t border-dashed border-[#B7D6C3] flex flex-wrap justify-between gap-2 text-xs text-[#57534E]">
            <span>
              Total 7 Hari:{' '}
              <strong className="text-[#1C1917] tabular-nums">
                {formatIDR(dash.total7Days)}
              </strong>
            </span>
            <span>
              Rata-rata / Hari:{' '}
              <strong className="text-[#1C1917] tabular-nums">
                {formatIDR(dash.avg7Days)}
              </strong>
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4 min-w-0">
          <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div>
                <h3 className="font-bold text-sm text-[#1C1917]">
                  Transaksi Terbaru
                </h3>
                <p className="text-[11px] text-[#57534E]">
                  {dash.recentSales.length} penjualan terakhir
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('riwayat')}
                className="min-h-[44px] px-2 -mr-2 text-xs font-bold text-[#166534] hover:underline shrink-0"
              >
                Lihat Semua
              </button>
            </div>
            {dash.recentSales.length === 0 ? (
              <p className="text-xs text-[#57534E] py-4 text-center">
                Belum ada transaksi.
              </p>
            ) : (
              <div className="space-y-2">
                {dash.recentSales.map((s) => {
                  const itemCount = dash.itemsCountBySale.get(s.id) || 0;
                  const payTone =
                    s.paymentMethod === 'QRIS'
                      ? 'bg-[#E0F2FE] text-[#0369A1]'
                      : s.paymentMethod === 'Transfer'
                      ? 'bg-[#FEF3C7] text-[#92400E]'
                      : 'bg-[#DCFCE7] text-[#166534]';
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => onNavigate('riwayat')}
                      className="w-full text-left cursor-pointer rounded-xl bg-[#DCEBE2] border border-[#B7D6C3] px-3 py-2.5 flex items-center justify-between gap-2.5 hover:border-[#15803D] transition"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-xs text-[#1C1917] truncate">
                          {s.invoiceNo}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#57534E] flex-wrap">
                          <span>{formatDateTimeID(s.createdAt)}</span>
                          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${payTone}`}>
                            {s.paymentMethod === 'Tunai' ? 'Cash' : s.paymentMethod}
                          </span>
                          {itemCount > 0 && <span>• {itemCount} item</span>}
                        </div>
                      </div>
                      <span className="font-extrabold text-xs sm:text-sm text-[#1C1917] tabular-nums shrink-0">
                        {formatIDR(s.total)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] p-4 sm:p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div>
                <h3 className="font-bold text-sm text-[#1C1917]">
                  Pengingat Penting
                </h3>
                <p className="text-[11px] text-[#57534E]">
                  Stok menipis, kadaluarsa &amp; tagihan
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  totalAlerts > 0
                    ? 'bg-[#FEE2E2] text-[#BA1A1A]'
                    : 'bg-[#DCFCE7] text-[#166534]'
                }`}
              >
                {totalAlerts} info
              </span>
            </div>

            {totalAlerts === 0 ? (
              <div className="alert-row-info rounded-xl px-3 py-2.5 flex items-center gap-2 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Semua stok, ED, dan faktur dalam kondisi aman.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {dash.expiringCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('pengingat')}
                    className="w-full min-h-[44px] text-left alert-row-danger rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold transition hover:opacity-90"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {dash.expiringCount} obat kadaluarsa / ED &le; 30 hari
                      </span>
                    </span>
                    <span className="font-extrabold shrink-0">Cek</span>
                  </button>
                )}
                {dash.lowStockCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('pengingat')}
                    className="w-full min-h-[44px] text-left alert-row-warn rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold transition hover:opacity-90"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Package className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {dash.lowStockCount} obat stok menipis / habis (&lt; 10)
                      </span>
                    </span>
                    <span className="font-extrabold shrink-0">Cek</span>
                  </button>
                )}
                {dash.creditPbfCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('pbf')}
                    className="w-full min-h-[44px] text-left alert-row-info rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold transition hover:opacity-90"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <TrendingUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {dash.creditPbfCount} faktur PBF kredit belum lunas
                      </span>
                    </span>
                    <span className="font-extrabold shrink-0">Lihat</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
