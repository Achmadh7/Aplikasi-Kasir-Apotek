import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  formatIDR,
  formatDateID,
  daysUntilExpiry,
  dueDaysLeft,
} from '../types';
import { PageHeader, StockPill, filterPillClass } from './ScreenShared';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';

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
              className={`min-h-[56px] rounded-2xl border p-3.5 flex items-center justify-between gap-2 text-left transition-colors ${
                isActive
                  ? 'bg-[#142E27] text-white border-[#142E27]'
                  : 'bg-[#FAF8F4] text-[#1C1917] border-[#CBD7D0] hover:bg-[#EEF3EF]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{t.title}</p>
                <p
                  className={`text-xs mt-0.5 ${
                    isActive ? 'text-[#B7D6C3]' : 'text-[#57534E]'
                  }`}
                >
                  {isActive ? 'Sedang ditampilkan' : 'Klik untuk lihat'}
                </p>
              </div>
              <span
                className={`inline-flex items-center justify-center shrink-0 min-w-[34px] px-2.5 py-1 rounded-lg text-xs font-bold leading-none tabular-nums ${t.badgeCls}`}
              >
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id="pengingat-panel"
        role="tabpanel"
        aria-labelledby={`pengingat-tab-${activeCategoryTab}`}
        className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-[0_1px_2px_rgba(20,46,39,0.04)] overflow-hidden"
      >
        <div className="p-3.5 sm:p-4 border-b border-[#CBD7D0] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-base text-[#142E27]">{activeMeta.heading}</h2>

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
                className="min-h-[44px] w-full sm:w-56 px-3.5 py-2 rounded-xl bg-white border border-[#758E80] text-sm sm:text-xs text-[#1C1917] placeholder:text-[#57534E]"
              />
            </div>
          )}
        </div>

        {activeCategoryTab === 'low' && (
          <div className="divide-y divide-[#DCE5DF]">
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
                    className="cv-card p-3.5 sm:px-4 flex items-center justify-between gap-3 hover:bg-[#EEF3EF]/70 transition-colors"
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
                  className="bg-[#FAF8F4]"
                />
              </>
            )}
          </div>
        )}

        {activeCategoryTab === 'exp' && (
          <div className="divide-y divide-[#DCE5DF]">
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
                      className="cv-card p-3.5 sm:px-4 flex items-center justify-between gap-3 hover:bg-[#EEF3EF]/70 transition-colors"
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
                        className={`inline-flex items-center justify-center shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg border text-xs font-semibold leading-none tabular-nums ${
                          d <= 0
                            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                            : 'bg-[#FEF3C7] border-[#FCD34D] text-[#92400E]'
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
                  className="bg-[#FAF8F4]"
                />
              </>
            )}
          </div>
        )}

        {activeCategoryTab === 'pbf' && (
          <div className="divide-y divide-[#DCE5DF]">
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
                      className="cv-card p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#EEF3EF]/70 transition-colors"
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
                              · {left < 0 ? `Lewat ${Math.abs(left)} hari` : `${left} hari lagi`}
                            </strong>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-sm text-[#92400E] tabular-nums">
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
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold transition-colors"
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
                  className="bg-[#FAF8F4]"
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
