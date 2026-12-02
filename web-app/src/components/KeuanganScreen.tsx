import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { useFeedback, useEscapeLayer } from './Feedback';
import {
  formatIDR,
  formatThousandID,
  parseThousandID,
  jakartaDayStartMillis,
  jakartaMonthStartMillis,
  parseISODate,
  formatDateTimeID,
} from '../types';
import { useJakartaDayKey, filterPillClass } from './ScreenShared';
import { AnimatedNumber } from './AnimatedNumber';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import { Plus, Trash2, ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';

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

  useEscapeLayer(showKasModal, closeKasModal);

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
      <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,46,39,0.04)] flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="hdr-slideup text-lg sm:text-xl font-bold tracking-tight text-[#142E27]">
            Keuangan &amp; Arus Kas
          </h1>
          <p className="text-sm font-bold text-[#1C1917] mt-1">
            Saldo Kas Keseluruhan:{' '}
            <span
              className={`tabular-nums ${
                totals.allBalance >= 0 ? 'text-[#166534]' : 'text-[#991B1B]'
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
            <strong className="text-[#991B1B] tabular-nums">
              - <AnimatedNumber value={totals.totalOut} format={formatIDR} />
            </strong>{' '}
            · Bersih{' '}
            <strong
              className={`tabular-nums ${
                totals.netFlow >= 0 ? 'text-[#166534]' : 'text-[#991B1B]'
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
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Catat Kas Manual
        </button>
      </div>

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

      <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-[0_1px_2px_rgba(20,46,39,0.04)] overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-[#CBD7D0] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-base text-[#142E27]">Riwayat Kas</h2>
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
              className="min-h-[44px] w-full sm:w-56 px-3.5 py-2 rounded-xl bg-white border border-[#758E80] text-sm sm:text-xs text-[#1C1917] placeholder:text-[#57534E]"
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

        <div className="divide-y divide-[#DCE5DF]">
          {visibleEntries.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-3">
              <p className="text-sm font-bold text-[#1C1917]">Belum ada riwayat kas</p>
              <p className="text-xs text-[#57534E] max-w-sm mx-auto">{emptyState.reason}</p>
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={emptyState.onAction}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold transition-colors"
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
                  className="cv-card p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:bg-[#EEF3EF]/70 transition-colors"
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
                className="bg-[#FAF8F4]"
              />
            </>
          )}
        </div>
      </div>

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
            <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#CBD7D0]">
                <h2 id="kas-modal-title" className="text-base font-bold text-[#142E27]">
                  Catat Kas Manual
                </h2>
                <button
                  type="button"
                  onClick={closeKasModal}
                  aria-label="Tutup form catatan kas"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EEF3EF] text-[#1C1917] transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={handleAdd} className="space-y-3.5 text-sm">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#E9EFEA] border border-[#CBD7D0]">
                  <button
                    type="button"
                    aria-pressed={type === 'in'}
                    onClick={() => {
                      setType('in');
                      setCategory('Tambah Modal');
                      setCustomCategory('');
                    }}
                    className={`min-h-[44px] py-2 rounded-lg font-semibold text-xs transition-colors ${
                      type === 'in'
                        ? 'bg-[#15803D] text-white'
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
                    className={`min-h-[44px] py-2 rounded-lg font-semibold text-xs transition-colors ${
                      type === 'out'
                        ? 'bg-[#BA1A1A] text-white'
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
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-sm text-[#1C1917]"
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
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-sm text-[#1C1917] placeholder:text-[#57534E]"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="kas-amount" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Nominal *
                  </label>
                  <div className="flex items-center rounded-xl bg-white border border-[#758E80] focus-within:ring-2 focus-within:ring-[#15803D] overflow-hidden">
                    <span className="px-3 text-xs font-bold text-[#57534E] bg-[#EEF3EF] self-stretch flex items-center border-r border-[#758E80]">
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
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-sm text-[#1C1917] placeholder:text-[#57534E]"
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
