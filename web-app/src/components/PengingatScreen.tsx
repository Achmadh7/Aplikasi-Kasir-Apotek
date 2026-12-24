import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  formatIDR,
  formatDateID,
  daysUntilExpiry,
  dueDaysLeft,
} from '../types';
import { PageHeader, StockPill } from './ScreenShared';
import { CapsuleBadge, LiquidSegmentedControl } from './CouiPrimitives';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import { Search } from 'lucide-react';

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
      tone: 'red' as const,
      heading: 'Daftar Stok Rendah & Habis',
    },
    {
      id: 'exp' as const,
      title: 'Kadaluarsa <= 30 Hari',
      count: expiring.length,
      tone: 'amber' as const,
      heading: 'Obat Mendekati Kadaluarsa',
    },
    {
      id: 'pbf' as const,
      title: 'Faktur Kredit PBF',
      count: creditPbf.length,
      tone: 'emerald' as const,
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
    <div className="py-12 px-4 text-center space-y-2.5">
      <p className="font-display text-sm font-bold text-[#0F172A]">{title}</p>
      <p className="text-xs text-[#64748B] max-w-md mx-auto">{reason}</p>
      {actionLabel && onAction && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={onAction}
            className="btn-press coui-btn-soft min-h-[42px] px-5 py-2 rounded-full text-xs font-bold text-[#047857]"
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
        className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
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
              className={`btn-press coui-card min-h-[64px] p-4 flex items-center justify-between gap-2 text-left transition-all ${
                isActive
                  ? 'bg-white ring-2 ring-[#10B981]/50 shadow-[0_10px_24px_-8px_rgba(16,185,129,0.28)]'
                  : 'hover:bg-white/95'
              }`}
            >
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[#0F172A] truncate">{t.title}</p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {isActive ? 'Sedang ditampilkan' : 'Klik untuk lihat'}
                </p>
              </div>
              <CapsuleBadge tone={t.tone} className="tabular-nums">
                {t.count}
              </CapsuleBadge>
            </button>
          );
        })}
      </div>

      <div
        id="pengingat-panel"
        role="tabpanel"
        aria-labelledby={`pengingat-tab-${activeCategoryTab}`}
        className="coui-card overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-[#0F172A]/[0.07] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display font-bold text-base text-[#0F172A]">{activeMeta.heading}</h2>

          {activeCategoryTab === 'low' && (
            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              <div className="flex items-center gap-2 flex-1 sm:w-56 rounded-full bg-white border border-[#0F172A]/[0.12] px-3.5 min-h-[42px] focus-within:border-[#059669]">
                <Search className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
                <label htmlFor="pengingat-low-search" className="sr-only">
                  Cari nama atau kategori obat
                </label>
                <input
                  id="pengingat-low-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama / kategori..."
                  className="flex-1 min-w-0 bg-transparent text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
                />
              </div>

              <LiquidSegmentedControl
                compact
                ariaLabel="Filter level stok peringatan"
                value={lowFilter}
                onChange={setLowFilter}
                options={[
                  { id: 'all', label: 'Semua', badge: lowStock.length },
                  { id: 'zero', label: 'Habis', badge: zeroStockCount },
                  { id: 'thin', label: 'Menipis', badge: thinStockCount },
                ]}
              />
            </div>
          )}
        </div>

        {activeCategoryTab === 'low' && (
          <div className="divide-y divide-[#0F172A]/[0.06]">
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
                    className="cv-card surface-row-hover p-4 sm:px-5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-[#0F172A] leading-snug break-words">
                        {m.name}
                      </p>
                      <p className="text-xs text-[#64748B] mt-0.5">{m.category}</p>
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
                  className="bg-white/50"
                />
              </>
            )}
          </div>
        )}

        {activeCategoryTab === 'exp' && (
          <div className="divide-y divide-[#0F172A]/[0.06]">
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
                      className="cv-card surface-row-hover p-4 sm:px-5 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm text-[#0F172A] leading-snug break-words">
                          {m.name}
                        </p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          Exp: {formatDateID(m.expiryDate)}
                        </p>
                      </div>
                      <CapsuleBadge tone={d <= 0 ? 'red' : 'amber'} className="tabular-nums">
                        {d <= 0 ? 'Sudah Exp' : `${d} hari lagi`}
                      </CapsuleBadge>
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
                  className="bg-white/50"
                />
              </>
            )}
          </div>
        )}

        {activeCategoryTab === 'pbf' && (
          <div className="divide-y divide-[#0F172A]/[0.06]">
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
                      className="cv-card surface-row-hover p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm text-[#0F172A] leading-snug break-words">
                          {p.pbfName}
                        </p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          Tempo: {p.dueDate ? formatDateID(p.dueDate) : 'Belum diatur'}
                          {left !== null && (
                            <strong
                              className={`ml-1.5 ${
                                left < 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
                              }`}
                            >
                              &middot; {left < 0 ? `Lewat ${Math.abs(left)} hari` : `${left} hari lagi`}
                            </strong>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-display font-bold text-sm text-[#D97706] tabular-nums">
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
                          className="btn-press coui-btn-primary min-h-[40px] px-4 py-2 rounded-full text-xs font-bold"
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
                  className="bg-white/50"
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
