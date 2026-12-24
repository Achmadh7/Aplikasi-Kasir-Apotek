import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../store';
import { AnimatedNumber } from './AnimatedNumber';
import {
  formatIDR,
  formatCompactIDR,
  jakartaDayStartMillis,
  dayKeyID,
  getTimestampMs,
  isExpiryOnOrBeforeKey,
  formatDateTimeID,
  formatFullDateWIB,
  formatTimeWIB,
  getWibGreeting,
  extractGreetingName,
  Sale,
} from '../types';
import { PageHeader, useJakartaDayKey } from './ScreenShared';
import { CapsuleBadge } from './CouiPrimitives';
import { AlertTriangle, TrendingUp, Package, CheckCircle2, ShoppingBag, Receipt } from 'lucide-react';

export const BerandaScreen: React.FC<{ onNavigate: (tab: string) => void }> = ({
  onNavigate,
}) => {
  const { user, currentRole, medicines, sales, saleItems, cashEntries, purchases } = useStore();
  const todayKey = useJakartaDayKey();

  const dash = useMemo(() => {
    const startToday = jakartaDayStartMillis(0);
    const endToday = jakartaDayStartMillis(1);
    const startYesterday = jakartaDayStartMillis(-1);
    const start7Days = jakartaDayStartMillis(-6);
    const in30Key = dayKeyID(new Date(jakartaDayStartMillis(30)));

    const dayLabelFmt = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
    });
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const offset = 6 - i;
      const dStart = jakartaDayStartMillis(-offset);
      return {
        label: dayLabelFmt.format(new Date(dStart)),
        inc: 0,
        isToday: offset === 0,
      };
    });

    let todayIn = 0;
    let yesterdayIn = 0;
    for (let i = 0; i < cashEntries.length; i++) {
      const e = cashEntries[i];
      if (e.type !== 'in' || e.source !== 'sale') continue;
      const t = getTimestampMs(e.createdAt);
      if (!t || t >= endToday) continue;
      if (t >= startToday) {
        todayIn += e.amount;
      } else if (t >= startYesterday) {
        yesterdayIn += e.amount;
      }
      if (t >= start7Days) {
        const idx = Math.floor((t - start7Days) / 86_400_000);
        if (idx >= 0 && idx < 7) {
          last7Days[idx].inc += e.amount;
        }
      }
    }

    let lowStockCount = 0;
    let expiringCount = 0;
    for (let i = 0; i < medicines.length; i++) {
      const m = medicines[i];
      if (m.stock < 10) lowStockCount++;
      if (isExpiryOnOrBeforeKey(m.expiryDate, in30Key)) expiringCount++;
    }
    let creditPbfCount = 0;
    for (let i = 0; i < purchases.length; i++) {
      if (purchases[i].paymentType === 'KREDIT') creditPbfCount++;
    }

    let totalSalesToday = 0;
    const top4: Array<{ s: Sale; ts: number }> = [];
    for (let i = 0; i < sales.length; i++) {
      const s = sales[i];
      const t = getTimestampMs(s.createdAt);
      if (t >= startToday && t < endToday) totalSalesToday++;
      if (top4.length < 4 || t > top4[top4.length - 1].ts) {
        top4.push({ s, ts: t });
        top4.sort((a, b) => b.ts - a.ts);
        if (top4.length > 4) top4.pop();
      }
    }
    const recentSales = top4.map((x) => x.s);

    const itemsCountBySale = new Map<number, number>();
    for (let i = 0; i < saleItems.length; i++) {
      const sId = saleItems[i].saleId;
      itemsCountBySale.set(sId, (itemsCountBySale.get(sId) || 0) + 1);
    }

    const total7Days = last7Days.reduce((sum, d) => sum + d.inc, 0);

    return {
      todayIn,
      yesterdayIn,
      lowStockCount,
      expiringCount,
      creditPbfCount,
      totalSalesToday,
      last7Days,
      total7Days,
      avg7Days: Math.round(total7Days / 7),
      recentSales,
      itemsCountBySale,
    };
  }, [medicines, sales, saleItems, cashEntries, purchases, todayKey]);

  const maxBar = Math.max(1, ...dash.last7Days.map((d) => d.inc));
  const [greetingNow, setGreetingNow] = useState(() => new Date());

  useEffect(() => {
    const syncGreetingTime = () => {
      if (document.visibilityState === 'visible') {
        setGreetingNow(new Date());
      }
    };
    const timer = window.setInterval(syncGreetingTime, 1000);
    const onFocus = () => setGreetingNow(new Date());
    document.addEventListener('visibilitychange', syncGreetingTime);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncGreetingTime);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const diffYesterday = dash.todayIn - dash.yesterdayIn;
  const totalAlerts = dash.lowStockCount + dash.expiringCount + dash.creditPbfCount;
  const avgTicket = dash.totalSalesToday > 0 ? Math.round(dash.todayIn / dash.totalSalesToday) : 0;
  const greetingName = extractGreetingName(user?.displayName, user?.email);
  const greetingHeading = greetingName
    ? `${getWibGreeting(greetingNow)}, ${greetingName}`
    : getWibGreeting(greetingNow);
  const fullDateWib = formatFullDateWIB(greetingNow);
  const clockWib = formatTimeWIB(greetingNow);
  const roleLabel = currentRole === 'owner' ? 'Owner' : 'Kasir';

  return (
    <div className="space-y-4">
      <PageHeader
        title={greetingHeading}
        subtitle={`${fullDateWib} • ${roleLabel}`}
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <div
              aria-label="Waktu operasional WIB"
              className="inline-flex items-center px-3.5 py-2 min-h-[44px] rounded-full bg-white/90 border border-[#0F172A]/[0.08] font-mono text-xs font-bold text-[#047857] tabular-nums"
            >
              {clockWib}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('kasir')}
              className="btn-press coui-btn-primary min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-bold shrink-0 inline-flex items-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
              Buka Kasir
            </button>
          </div>
        }
      />

      {/* COUI Bento KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="coui-card p-4 sm:p-5 space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#64748B] truncate">
              Penjualan Hari Ini
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#10B981]/[0.13] text-[#047857] text-xs font-extrabold flex items-center justify-center shrink-0">
              Rp
            </span>
          </div>
          <p className="font-display text-2xl font-extrabold tabular-nums text-[#0F172A] truncate">
            <AnimatedNumber value={dash.todayIn} format={formatIDR} />
          </p>
          <CapsuleBadge tone={diffYesterday >= 0 ? 'emerald' : 'red'}>
            {diffYesterday >= 0 ? '+' : ''}
            {formatCompactIDR(diffYesterday)} vs kemarin
          </CapsuleBadge>
        </div>

        <div className="coui-card p-4 sm:p-5 space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#64748B] truncate">
              Transaksi Hari Ini
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#007AFF]/[0.12] text-[#0369A1] flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-2xl font-extrabold tabular-nums text-[#0F172A]">
            <AnimatedNumber value={dash.totalSalesToday} /> Struk
          </p>
          <CapsuleBadge tone="neutral">
            Rata-rata {formatCompactIDR(avgTicket)} / struk
          </CapsuleBadge>
        </div>

        <div className="coui-card p-4 sm:p-5 space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#64748B] truncate">
              Omzet 7 Hari
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#10B981]/[0.13] text-[#047857] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <p className="font-display text-2xl font-extrabold tabular-nums text-[#0F172A] truncate">
            <AnimatedNumber value={dash.total7Days} format={formatIDR} />
          </p>
          <CapsuleBadge tone="emerald">
            Rata-rata {formatCompactIDR(dash.avg7Days)} / hari
          </CapsuleBadge>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('pengingat')}
          className="btn-press coui-card p-4 sm:p-5 space-y-2.5 min-w-0 text-left hover:bg-white transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#64748B] truncate">
              Perlu Perhatian
            </span>
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                totalAlerts > 0
                  ? 'bg-[#F59E0B]/[0.15] text-[#B45309]'
                  : 'bg-[#10B981]/[0.13] text-[#047857]'
              }`}
            >
              {totalAlerts > 0 ? (
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </div>
          <p className="font-display text-2xl font-extrabold tabular-nums text-[#0F172A]">
            {totalAlerts} Item
          </p>
          <CapsuleBadge tone={totalAlerts > 0 ? 'amber' : 'emerald'}>
            {totalAlerts > 0
              ? `${dash.lowStockCount} Stok • ${dash.expiringCount + dash.creditPbfCount} ED/Tempo`
              : 'Semua Aman'}
          </CapsuleBadge>
        </button>
      </div>

      {/* Main Bento Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 coui-card p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-display font-bold text-base text-[#0F172A]">
                Penjualan 7 Hari Terakhir
              </h2>
              <p className="text-xs text-[#64748B]">
                Total omzet harian zona waktu WIB
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-[#F4F6FA] border border-[#0F172A]/[0.07] font-mono text-xs font-bold text-[#475569] shrink-0">
              WIB
            </span>
          </div>

          <div className="pt-4">
            <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-48 sm:h-52 pb-2">
              {dash.last7Days.map((d, i) => (
                <div key={i} className="flex flex-col items-center justify-end h-full gap-2 min-w-0">
                  <span
                    className={`text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                      d.isToday ? 'text-[#047857]' : 'text-[#64748B]'
                    }`}
                  >
                    {d.inc > 0 ? formatCompactIDR(d.inc) : '0'}
                  </span>
                  <div
                    title={`${d.label}: ${formatIDR(d.inc)}`}
                    style={{
                      height: `${Math.max(8, (d.inc / maxBar) * 76)}%`,
                    }}
                    className={`w-full max-w-[38px] rounded-full transition-all duration-300 ${
                      d.isToday
                        ? 'bg-gradient-to-b from-[#34D399] to-[#059669] shadow-[0_8px_18px_-4px_rgba(16,185,129,0.45)]'
                        : 'bg-gradient-to-b from-[#10B981]/30 to-[#10B981]/12 border border-[#10B981]/20'
                    }`}
                  />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2 sm:gap-3 mt-1.5 text-center border-t border-[#0F172A]/[0.06] pt-2.5">
              {dash.last7Days.map((d, i) => (
                <span
                  key={i}
                  className={`text-xs ${
                    d.isToday ? 'text-[#047857] font-bold' : 'text-[#64748B] font-medium'
                  }`}
                >
                  {d.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4 min-w-0">
          <div className="coui-card p-5">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-[#0F172A]">
                  Transaksi Terbaru
                </h2>
                <p className="text-xs text-[#64748B]">
                  {dash.recentSales.length} penjualan terakhir
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('riwayat')}
                className="btn-press coui-btn-soft min-h-[38px] px-3.5 rounded-full text-xs font-semibold shrink-0"
              >
                Lihat Semua
              </button>
            </div>

            {dash.recentSales.length === 0 ? (
              <p className="text-xs text-[#64748B] py-6 text-center rounded-2xl bg-[#F4F6FA]">
                Belum ada transaksi.
              </p>
            ) : (
              <div className="coui-list">
                {dash.recentSales.map((s) => {
                  const itemCount = dash.itemsCountBySale.get(s.id) || 0;
                  const payTone =
                    s.paymentMethod === 'QRIS'
                      ? 'blue'
                      : s.paymentMethod === 'Transfer'
                      ? 'amber'
                      : 'emerald';
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => onNavigate('riwayat')}
                      className="coui-list-row surface-row-hover w-full min-h-[52px] text-left px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-xs text-[#0F172A] truncate">
                          {s.invoiceNo}
                        </p>
                        <div className="flex items-center gap-1.5 mt-1 text-[11.5px] text-[#64748B] flex-wrap">
                          <span>{formatDateTimeID(s.createdAt)}</span>
                          <CapsuleBadge tone={payTone} className="!py-0.5 !px-2 !text-[11px]">
                            {s.paymentMethod === 'Tunai' ? 'Cash' : s.paymentMethod}
                          </CapsuleBadge>
                          {itemCount > 0 && <span>&bull; {itemCount} item</span>}
                        </div>
                      </div>
                      <span className="font-display font-extrabold text-sm text-[#047857] tabular-nums shrink-0">
                        {formatIDR(s.total)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="coui-card p-5">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-[#0F172A]">
                  Pengingat Penting
                </h2>
                <p className="text-xs text-[#64748B]">
                  Stok menipis, kadaluarsa &amp; tagihan
                </p>
              </div>
              <CapsuleBadge tone={totalAlerts > 0 ? 'red' : 'emerald'}>
                {totalAlerts} info
              </CapsuleBadge>
            </div>

            {totalAlerts === 0 ? (
              <div className="rounded-2xl bg-[#10B981]/[0.10] px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-[#047857]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Semua stok, ED, dan faktur dalam kondisi aman.</span>
              </div>
            ) : (
              <div className="coui-list">
                {dash.expiringCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('pengingat')}
                    className="coui-list-row surface-row-hover w-full min-h-[48px] text-left px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#991B1B]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
                      <span className="truncate">
                        {dash.expiringCount} obat kadaluarsa / ED &le; 30 hari
                      </span>
                    </span>
                    <CapsuleBadge tone="red">Cek</CapsuleBadge>
                  </button>
                )}
                {dash.lowStockCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('pengingat')}
                    className="coui-list-row surface-row-hover w-full min-h-[48px] text-left px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#92400E]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Package className="w-4 h-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                      <span className="truncate">
                        {dash.lowStockCount} obat stok menipis / habis (&lt; 10)
                      </span>
                    </span>
                    <CapsuleBadge tone="amber">Cek</CapsuleBadge>
                  </button>
                )}
                {dash.creditPbfCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('pbf')}
                    className="coui-list-row surface-row-hover w-full min-h-[48px] text-left px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#0369A1]"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <TrendingUp className="w-4 h-4 shrink-0 text-[#007AFF]" aria-hidden="true" />
                      <span className="truncate">
                        {dash.creditPbfCount} faktur PBF kredit belum lunas
                      </span>
                    </span>
                    <CapsuleBadge tone="blue">Lihat</CapsuleBadge>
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
