import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  formatIDR,
  formatThousandID,
  parseThousandID,
  jakartaDayStartMillis,
  jakartaMonthStartMillis,
  getTimestampMs,
  formatDateTimeID,
} from '../types';
import { ModalShell, PageHeader, useJakartaDayKey } from './ScreenShared';
import { CapsuleBadge, LiquidSegmentedControl } from './CouiPrimitives';
import { AnimatedNumber } from './AnimatedNumber';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import { Plus, Trash2, ArrowDownLeft, ArrowUpRight, Search, X } from 'lucide-react';

export const KeuanganScreen: React.FC = () => {
  const { cashEntries, createCashEntry, deleteCashEntry } = useStore();
  const { notify, askConfirm } = useFeedback();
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
    return () => cancelAnimationFrame(raf);
  }, [showKasModal]);

  const todayKey = useJakartaDayKey();
  const [startToday, endToday, startMonth] = useMemo(
    () => [
      jakartaDayStartMillis(0),
      jakartaDayStartMillis(1),
      jakartaMonthStartMillis(),
    ],
    [todayKey]
  );

  const filtered = useMemo(() => {
    const matched =
      period === 'all'
        ? [...cashEntries]
        : cashEntries.filter((e) => {
            const t = getTimestampMs(e.createdAt);
            if (!t) return false;
            if (period === 'today') return t >= startToday && t < endToday;
            return t >= startMonth && t < endToday;
          });
    return matched.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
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
      <PageHeader
        title="Keuangan & Arus Kas"
        subtitle="Pantau saldo kas harian/bulanan serta catatan pemasukan & pengeluaran apotek"
        action={
          <button
            ref={openBtnRef}
            type="button"
            onClick={openKasModal}
            className="btn-press coui-btn-primary min-h-[42px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Catat Kas Manual
          </button>
        }
      />

      <div>
        <LiquidSegmentedControl
          ariaLabel="Filter periode keuangan"
          value={period}
          onChange={setPeriod}
          options={[
            { id: 'today', label: 'Hari Ini' },
            { id: 'month', label: 'Bulan Ini' },
            { id: 'all', label: 'Semua' },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="coui-card p-5 space-y-1.5 min-w-0">
          <span className="text-xs font-semibold text-[#64748B]">Saldo Kas Keseluruhan</span>
          <p
            className={`font-display text-2xl font-extrabold tabular-nums ${
              totals.allBalance >= 0 ? 'text-[#047857]' : 'text-[#DC2626]'
            }`}
          >
            {totals.allBalance < 0 ? '- ' : ''}
            <AnimatedNumber value={Math.abs(totals.allBalance)} format={formatIDR} />
          </p>
          <span className="text-xs text-[#64748B]">
            Bersih ({periodLabel}):{' '}
            <strong className={totals.netFlow >= 0 ? 'text-[#047857]' : 'text-[#DC2626]'}>
              {totals.netFlow >= 0 ? '+ ' : '- '}
              {formatIDR(Math.abs(totals.netFlow))}
            </strong>
          </span>
        </div>

        <div className="coui-card p-5 space-y-1.5 min-w-0">
          <span className="text-xs font-semibold text-[#64748B]">Kas Masuk ({periodLabel})</span>
          <p className="font-display text-2xl font-extrabold text-[#047857] tabular-nums">
            + <AnimatedNumber value={totals.totalIn} format={formatIDR} />
          </p>
          <CapsuleBadge tone="emerald">{totals.inCount} catatan masuk</CapsuleBadge>
        </div>

        <div className="coui-card p-5 space-y-1.5 min-w-0">
          <span className="text-xs font-semibold text-[#64748B]">Kas Keluar ({periodLabel})</span>
          <p className="font-display text-2xl font-extrabold text-[#DC2626] tabular-nums">
            - <AnimatedNumber value={totals.totalOut} format={formatIDR} />
          </p>
          <CapsuleBadge tone="red">{totals.outCount} catatan keluar</CapsuleBadge>
        </div>
      </div>

      <div className="coui-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#0F172A]/[0.07] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display font-bold text-base text-[#0F172A]">Riwayat Kas</h2>
          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="flex items-center gap-2 flex-1 sm:w-56 rounded-full bg-white border border-[#0F172A]/[0.12] px-3.5 min-h-[42px] focus-within:border-[#059669]">
              <Search className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
              <label htmlFor="kas-search" className="sr-only">
                Cari riwayat kas
              </label>
              <input
                id="kas-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari keterangan / kategori..."
                className="flex-1 min-w-0 bg-transparent text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
              />
            </div>

            <LiquidSegmentedControl
              compact
              ariaLabel="Filter tipe kas"
              value={typeFilter}
              onChange={setTypeFilter}
              options={[
                { id: 'all', label: 'Semua', badge: filtered.length },
                { id: 'in', label: 'Masuk', badge: totals.inCount },
                { id: 'out', label: 'Keluar', badge: totals.outCount },
              ]}
            />
          </div>
        </div>

        <div className="divide-y divide-[#0F172A]/[0.06]">
          {visibleEntries.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3">
              <p className="font-display text-sm font-bold text-[#0F172A]">Belum ada riwayat kas</p>
              <p className="text-xs text-[#64748B] max-w-sm mx-auto">{emptyState.reason}</p>
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={emptyState.onAction}
                  className="btn-press coui-btn-primary min-h-[42px] px-5 py-2 rounded-full text-xs font-bold"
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
                  className="cv-card surface-row-hover p-4 sm:px-5 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-2xl shrink-0 flex items-center justify-center ${
                        e.type === 'in'
                          ? 'bg-[#10B981]/[0.13] text-[#047857]'
                          : 'bg-[#EF4444]/[0.13] text-[#DC2626]'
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
                        <CapsuleBadge tone={e.type === 'in' ? 'emerald' : 'red'}>
                          {e.category}
                        </CapsuleBadge>
                        <span className="text-xs text-[#64748B]">
                          {formatDateTimeID(e.createdAt)}
                        </span>
                      </div>
                      <p className="font-bold text-sm text-[#0F172A] mt-1 truncate">
                        {e.description || e.category}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-display font-extrabold text-sm tabular-nums ${
                        e.type === 'in' ? 'text-[#047857]' : 'text-[#DC2626]'
                      }`}
                    >
                      {e.type === 'in' ? '+' : '-'} {formatIDR(e.amount)}
                    </span>
                    {e.source !== 'sale' && (
                      <button
                        type="button"
                        onClick={() =>
                          askConfirm(
                            `Hapus catatan kas "${e.description || e.category}" senilai ${formatIDR(e.amount)}?`,
                            () => {
                              try {
                                deleteCashEntry(e.id);
                                notify('Catatan kas dihapus', 'info');
                              } catch (err: any) {
                                notify(err.message, 'error');
                              }
                            },
                            { title: 'Hapus Catatan Kas', danger: true, confirmLabel: 'Hapus' }
                          )
                        }
                        aria-label={`Hapus catatan kas ${e.description || e.category}`}
                        className="btn-press w-9 h-9 flex items-center justify-center rounded-full text-[#DC2626] hover:bg-[#EF4444]/[0.12]"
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
                className="bg-white/50"
              />
            </>
          )}
        </div>
      </div>

      <ModalShell
        open={showKasModal}
        onClose={closeKasModal}
        ariaLabelledBy="kas-modal-title"
        maxWidthClass="max-w-md"
        panelClassName="p-6 space-y-4 max-h-[90dvh] overflow-y-auto overscroll-contain"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#0F172A]/[0.07]">
          <h2 id="kas-modal-title" className="font-display text-lg font-extrabold text-[#0F172A]">
            Catat Kas Manual
          </h2>
          <button
            type="button"
            onClick={closeKasModal}
            aria-label="Tutup form catatan kas"
            className="btn-press w-9 h-9 flex items-center justify-center rounded-full bg-[#0F172A]/[0.06] text-[#0F172A]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-[#F1F5F9] border border-[#0F172A]/[0.08]">
            <button
              type="button"
              aria-pressed={type === 'in'}
              onClick={() => {
                setType('in');
                setCategory('Tambah Modal');
                setCustomCategory('');
              }}
              className={`btn-press min-h-[40px] py-2 rounded-full font-bold text-xs ${
                type === 'in'
                  ? 'bg-gradient-to-b from-[#10B981] to-[#059669] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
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
              className={`btn-press min-h-[40px] py-2 rounded-full font-bold text-xs ${
                type === 'out'
                  ? 'bg-gradient-to-b from-[#EF4444] to-[#DC2626] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              - Uang Keluar
            </button>
          </div>

          <div>
            <label htmlFor="kas-category" className="block text-xs font-bold text-[#334155] mb-1">
              Kategori
            </label>
            <select
              id="kas-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="coui-input text-sm"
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
                className="block text-xs font-bold text-[#334155] mb-1"
              >
                Kategori Lainnya *
              </label>
              <input
                id="kas-custom-cat"
                required
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Tulis nama kategori..."
                className="coui-input text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="kas-amount" className="block text-xs font-bold text-[#334155] mb-1">
              Nominal *
            </label>
            <div className="flex items-center rounded-2xl bg-white border border-[#0F172A]/[0.13] focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#10B981]/20 overflow-hidden">
              <span className="px-3.5 text-xs font-bold text-[#64748B] bg-[#F4F6FA] self-stretch flex items-center border-r border-[#0F172A]/[0.08]">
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
                className="w-full min-h-[44px] px-3 py-2 bg-transparent font-display font-bold text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="kas-desc" className="block text-xs font-bold text-[#334155] mb-1">
              Keterangan
            </label>
            <input
              id="kas-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Token listrik apotek"
              className="coui-input text-sm"
            />
          </div>

          <button
            type="submit"
            className="btn-press coui-btn-primary w-full min-h-[48px] py-3 rounded-full font-bold"
          >
            Simpan Catatan Kas
          </button>
        </form>
      </ModalShell>
    </div>
  );
};
