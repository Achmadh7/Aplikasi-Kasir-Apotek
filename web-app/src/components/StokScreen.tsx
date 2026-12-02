import React, { useState, useMemo, useRef, useDeferredValue } from 'react';
import { useStore } from '../store';
import { useFeedback, useEscapeLayer } from './Feedback';
import { useIsMdUp, useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import {
  exportRowsToXlsx,
  exportMedicineTemplateXlsx,
  readSpreadsheetMatrix,
  parseMedicineSpreadsheet,
} from '../excel';
import {
  CATEGORIES,
  MEDICINE_TYPES,
  UNITS,
  Medicine,
  formatIDR,
  formatThousandID,
  cleanNumericDigits,
  filterAndRankMedicines,
  dayKeyID,
  formatDateID,
  formatLocaleDateTimeWIB,
  daysUntilExpiry,
} from '../types';
import { PageHeader, StockPill } from './ScreenShared';
import { Search, Plus, Trash2, Edit2, Upload, Download, X } from 'lucide-react';

export const StokScreen: React.FC = () => {
  const { medicines, saveMedicine, deleteMedicine, bulkImportMedicines } = useStore();
  const { notify, askConfirm } = useFeedback();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('Semua');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'EXP'>('ALL');
  const [sortAz, setSortAz] = useState(true);
  const deferredSearch = useDeferredValue(search);
  const isMdUp = useIsMdUp();
  const desktopScrollRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEscapeLayer(showModal, () => setShowModal(false));

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Obat Bebas');
  const [medicineType, setMedicineType] = useState('');
  const [unit, setUnit] = useState('Strip');
  const [buyPrice, setBuyPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [stock, setStock] = useState('');
  const [expiryDate, setExpiryDate] = useState('');

  const openAdd = () => {
    setEditing(null);
    setName('');
    setCategory('Obat Bebas');
    setMedicineType('');
    setUnit('Strip');
    setBuyPrice('');
    setSellPrice('');
    setWholesalePrice('');
    setStock('0');
    setExpiryDate('');
    setShowModal(true);
  };

  const openEdit = (m: Medicine) => {
    setEditing(m);
    setName(m.name);
    setCategory(m.category);
    setMedicineType(m.medicineType || '');
    setUnit(m.unit);
    setBuyPrice(String(m.buyPrice || ''));
    setSellPrice(String(m.sellPrice || ''));
    setWholesalePrice(String(m.wholesalePrice || ''));
    setStock(String(m.stock));
    setExpiryDate(m.expiryDate || '');
    setShowModal(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      saveMedicine(
        {
          name,
          category,
          medicineType: medicineType.trim(),
          unit,
          buyPrice: parseInt(buyPrice, 10) || 0,
          sellPrice: parseInt(sellPrice, 10) || 0,
          wholesalePrice: parseInt(wholesalePrice, 10) || 0,
          stock: parseInt(stock, 10) || 0,
          expiryDate: expiryDate.trim() || null,
          barcode: editing?.barcode ?? null,
        },
        editing?.id
      );
      setShowModal(false);
      setMsg(editing ? 'Obat berhasil diperbarui' : 'Obat baru berhasil ditambahkan');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const exportMedicineSheet = (
    filename: string,
    title: string,
    subtitle: string,
    rows: Record<string, string | number>[]
  ) => {
    exportRowsToXlsx(filename, 'Stok Obat', rows, {
      title,
      subtitle,
      currencyColumns: ['Harga Beli', 'Harga Jual Ecer', 'Harga Grosir', 'Nilai Stok (Rp)'],
      sumColumns: ['Stok', 'Nilai Stok (Rp)'],
    });
  };

  const handleExportExcel = () => {
    const rows = medicines.map((m) => ({
      'Nama Obat': m.name,
      Golongan: m.category,
      'Jenis Obat': m.medicineType || '',
      Satuan: m.unit,
      'Harga Beli': m.buyPrice,
      'Harga Jual Ecer': m.sellPrice,
      'Harga Grosir': m.wholesalePrice,
      Stok: m.stock,
      'Kadaluarsa (YYYY-MM-DD)': m.expiryDate || '',
      Barcode: m.barcode || '',
      'Nilai Stok (Rp)': m.buyPrice * m.stock,
    }));
    exportMedicineSheet(
      `stok-apotek-lestari-${dayKeyID()}.xlsx`,
      'APOTEK LESTARI - LAPORAN STOK OBAT',
      `Dicetak: ${formatLocaleDateTimeWIB()} | Total SKU: ${rows.length}`,
      rows
    );
  };

  const handleDownloadTemplate = () => {
    exportMedicineTemplateXlsx(
      'template-stok-obat-apotek-lestari.xlsx',
      CATEGORIES,
      UNITS,
      MEDICINE_TYPES
    );
  };

  const handleImportSpreadsheet = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const matrix = await readSpreadsheetMatrix(file);
      const { rows, skippedInvalid } = parseMedicineSpreadsheet(matrix);
      const res = bulkImportMedicines(rows);
      setMsg(
        `Impor selesai: ${res.inserted} baru, ${res.updated} diperbarui, ${res.skipped + skippedInvalid} dilewati.`
      );
    } catch (err: any) {
      notify('Gagal membaca Excel/CSV: ' + err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const categoryOptions = useMemo(
    () => [...new Set([...CATEGORIES, ...medicines.map((m) => m.category).filter(Boolean)])],
    [medicines]
  );

  const filtered = useMemo(() => {
    const preFiltered = medicines.filter((m) => {
      if (catFilter !== 'Semua' && m.category !== catFilter) return false;
      if (stockFilter === 'LOW' && m.stock >= 10) return false;
      if (stockFilter === 'EXP') {
        const days = daysUntilExpiry(m.expiryDate);
        if (days === null || days > 30) return false;
      }
      return true;
    });
    return filterAndRankMedicines(preFiltered, deferredSearch, { sortAz });
  }, [medicines, deferredSearch, catFilter, stockFilter, sortAz]);

  const stokPager = useProgressiveList(filtered, {
    initial: 60,
    step: 60,
    resetKey: `${deferredSearch.trim().toLowerCase()}|${catFilter}|${stockFilter}|${sortAz}|${isMdUp ? 'd' : 'm'}`,
    scrollContainerRef: isMdUp ? desktopScrollRef : undefined,
  });

  return (
    <div>
      <PageHeader
        title="Stok Obat"
        subtitle={`${medicines.length} jenis obat terdaftar • Tersimpan lokal & cloud Web (tukar ke Android lewat JSON/Excel)`}
        action={
          <>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-[#1C1917] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Template Excel
            </button>
            <label className="min-h-[44px] cursor-pointer px-3 py-2 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-[#1C1917] text-xs font-semibold flex items-center gap-1.5 transition-colors">
              <Upload className="w-4 h-4" aria-hidden="true" /> Impor Excel/CSV
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportSpreadsheet}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-[#1C1917] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Ekspor Excel
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Tambah Obat
            </button>
          </>
        }
      />

      {msg && (
        <div className="mb-4 p-3 rounded-2xl bg-[#ECFDF3] border border-[#B7D6C3] text-sm text-[#1C1917] flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="min-h-[44px] px-3 text-xs font-bold text-[#166534] hover:underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative w-full min-w-0 sm:flex-1 sm:min-w-[220px]">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#57534E]" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Cari nama obat, golongan, atau jenis obat"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && search) {
                e.preventDefault();
                e.stopPropagation();
                setSearch('');
              }
            }}
            placeholder="Cari nama obat (mis. para 500), golongan, atau jenis..."
            className="w-full min-h-[44px] pl-10 pr-12 py-2.5 rounded-xl bg-white border border-[#758E80] text-sm text-[#1C1917] placeholder:text-[#57534E] focus:outline-none focus:ring-2 focus:ring-[#15803D]"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                searchInputRef.current?.focus();
              }}
              aria-label="Hapus pencarian"
              className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#57534E] hover:text-[#1C1917] hover:bg-[#EEF3EF]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <select
          aria-label="Filter golongan obat"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-sm font-medium text-[#1C1917]"
        >
          <option value="Semua">Semua Golongan</option>
          {categoryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <div
          className="flex flex-wrap rounded-xl bg-[#E9EFEA] border border-[#CBD7D0] p-1 text-xs font-semibold gap-1"
          role="group"
          aria-label="Filter status stok"
        >
          {(
            [
              ['ALL', 'Semua'],
              ['LOW', 'Stok < 10'],
              ['EXP', 'ED <= 30h'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              type="button"
              key={k}
              onClick={() => setStockFilter(k)}
              className={`min-h-[44px] px-3 py-2 rounded-lg transition-colors ${
                stockFilter === k ? 'bg-[#15803D] text-white' : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setSortAz(!sortAz)}
          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-xs font-semibold text-[#1C1917] transition-colors"
        >
          Urut: {sortAz ? 'A-Z' : 'Z-A'}
        </button>
      </div>

      {!isMdUp ? (
        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] py-10 text-center text-[#57534E] text-sm">
              Tidak ada data obat yang cocok.
            </div>
          ) : (
            <>
              {stokPager.visibleItems.map((m) => {
                const expDays = daysUntilExpiry(m.expiryDate);
                return (
                  <div
                    key={m.id}
                    className="cv-card rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-3.5 space-y-2.5 shadow-[0_1px_2px_rgba(20,46,39,0.04)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm text-[#1C1917] leading-snug break-words">{m.name}</p>
                        <p className="text-xs text-[#57534E] mt-0.5">
                          {m.category} • {m.unit}
                          {m.medicineType ? ` • Jenis: ${m.medicineType}` : ''}
                        </p>
                      </div>
                      <StockPill stock={m.stock} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#DCE5DF] text-xs">
                      <div className="space-y-0.5">
                        <p className="font-bold text-sm text-[#166534] tabular-nums">
                          Ecer: {m.sellPrice > 0 ? formatIDR(m.sellPrice) : 'Belum diisi'}
                        </p>
                        <p className="text-[#57534E] tabular-nums">
                          Beli: {m.buyPrice > 0 ? formatIDR(m.buyPrice) : '-'}
                          {m.wholesalePrice > 0 ? ` • Grosir: ${formatIDR(m.wholesalePrice)}` : ''}
                        </p>
                        {m.expiryDate && (
                          <p
                            className={
                              expDays !== null && expDays <= 0
                                ? 'text-[#991B1B] font-bold'
                                : expDays !== null && expDays <= 30
                                ? 'text-[#92400E] font-bold'
                                : 'text-[#57534E]'
                            }
                          >
                            ED: {formatDateID(m.expiryDate)}
                            {expDays !== null && expDays <= 30 && ` (${expDays}h)`}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(m)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white border border-[#758E80] hover:bg-[#EEF3EF] text-[#1C1917]"
                          title="Edit Obat"
                          aria-label={`Edit ${m.name}`}
                        >
                          <Edit2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            askConfirm(
                              `Hapus obat "${m.name}"?`,
                              () => {
                                deleteMedicine(m.id);
                                notify(`Obat "${m.name}" dihapus`, 'info');
                              },
                              { title: 'Hapus Obat', danger: true, confirmLabel: 'Hapus' }
                            )
                          }
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]"
                          title="Hapus Obat"
                          aria-label={`Hapus ${m.name}`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              <ListPaginationFooter
                shown={stokPager.shownCount}
                total={stokPager.total}
                remaining={stokPager.remaining}
                step={stokPager.step}
                itemLabel="obat"
                onLoadMore={stokPager.loadMore}
                sentinelRef={stokPager.sentinelRef}
                className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0]"
              />
            </>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-[0_1px_2px_rgba(20,46,39,0.04)] overflow-hidden">
          <div
            ref={desktopScrollRef}
            className="overflow-auto max-h-[max(260px,calc(100dvh-14.5rem))] overscroll-contain"
          >
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-[#EEF3EF] shadow-[inset_0_-1px_0_#CBD7D0] text-xs font-semibold text-[#1C1917]">
                <tr>
                  <th className="py-3.5 px-4">Nama Obat</th>
                  <th className="py-3.5 px-3">Golongan / Satuan</th>
                  <th className="py-3.5 px-3">Jenis Obat</th>
                  <th className="py-3.5 px-3 text-right">Harga Beli</th>
                  <th className="py-3.5 px-3 text-right">Harga Ecer</th>
                  <th className="py-3.5 px-3 text-right">Harga Grosir</th>
                  <th className="py-3.5 px-3">Status Stok</th>
                  <th className="py-3.5 px-3">Kadaluarsa</th>
                  <th className="py-3.5 px-4 text-right sticky right-0 z-20 bg-[#EEF3EF] shadow-[-1px_0_0_#CBD7D0]">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5DF]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-[#57534E]">
                      Tidak ada data obat yang cocok.
                    </td>
                  </tr>
                ) : (
                  stokPager.visibleItems.map((m) => {
                    const expDays = daysUntilExpiry(m.expiryDate);
                    return (
                      <tr
                        key={m.id}
                        className="group hover:bg-[#EEF3EF]/60 transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-[#1C1917]">
                          <div>{m.name}</div>
                          {m.barcode && (
                            <div className="text-xs font-normal text-[#57534E]">
                              Barcode: {m.barcode}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#1C1917]">
                          <span className="font-semibold">{m.category}</span> • {m.unit}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#1C1917]">
                          {m.medicineType || '-'}
                        </td>
                        <td className="py-3 px-3 text-right text-[#57534E] whitespace-nowrap">
                          {m.buyPrice > 0 ? formatIDR(m.buyPrice) : '-'}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-[#166534] whitespace-nowrap">
                          {m.sellPrice > 0 ? formatIDR(m.sellPrice) : '-'}
                        </td>
                        <td className="py-3 px-3 text-right text-[#57534E] whitespace-nowrap">
                          {m.wholesalePrice > 0 ? formatIDR(m.wholesalePrice) : '-'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <StockPill stock={m.stock} />
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">
                          {m.expiryDate ? (
                            <span
                              className={
                                expDays !== null && expDays <= 0
                                  ? 'text-[#BA1A1A] font-bold'
                                  : expDays !== null && expDays <= 30
                                  ? 'text-[#92400E] font-bold'
                                  : 'text-[#1C1917]'
                              }
                            >
                              {formatDateID(m.expiryDate)}
                              {expDays !== null && expDays <= 30 && ` (${expDays}h)`}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-3 px-4 text-right sticky right-0 z-[5] bg-[#FAF8F4] group-hover:bg-[#EEF3EF] shadow-[-1px_0_0_#CBD7D0] transition-colors">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl hover:bg-white border border-transparent hover:border-[#758E80] text-[#1C1917]"
                              title="Edit Obat"
                              aria-label={`Edit ${m.name}`}
                            >
                              <Edit2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                askConfirm(
                                  `Hapus obat "${m.name}"?`,
                                  () => {
                                    deleteMedicine(m.id);
                                    notify(`Obat "${m.name}" dihapus`, 'info');
                                  },
                                  { title: 'Hapus Obat', danger: true, confirmLabel: 'Hapus' }
                                )
                              }
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#991B1B] hover:bg-[#FEE2E2]"
                              title="Hapus Obat"
                              aria-label={`Hapus ${m.name}`}
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            <ListPaginationFooter
              shown={stokPager.shownCount}
              total={stokPager.total}
              remaining={stokPager.remaining}
              step={stokPager.step}
              itemLabel="obat"
              onLoadMore={stokPager.loadMore}
              sentinelRef={stokPager.sentinelRef}
              className="sticky left-0 border-t border-[#CBD7D0] bg-[#FAF8F4]"
            />
          </div>
        </div>
      )}

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="med-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[#FAF8F4] border border-[#CBD7D0] rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 id="med-modal-title" className="text-lg font-bold text-[#142E27]">
                {editing ? 'Ubah Data Obat' : 'Tambah Obat Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Tutup modal obat"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EEF3EF]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5 text-sm">
              <div>
                <label htmlFor="med-name" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Nama Obat *
                </label>
                <input
                  id="med-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                  placeholder="Contoh: Paracetamol 500mg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label htmlFor="med-cat" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Golongan
                  </label>
                  <select
                    id="med-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                  >
                    {category && !CATEGORIES.includes(category) && (
                      <option value={category}>{category}</option>
                    )}
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="med-type" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Jenis Obat
                  </label>
                  <select
                    id="med-type"
                    value={medicineType}
                    onChange={(e) => setMedicineType(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                  >
                    <option value="">Pilih Jenis Obat</option>
                    {medicineType && !MEDICINE_TYPES.includes(medicineType) && (
                      <option value={medicineType}>{medicineType}</option>
                    )}
                    {MEDICINE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label htmlFor="med-unit" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Satuan
                  </label>
                  <select
                    id="med-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <label htmlFor="med-buy" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Harga Beli (HPP)
                  </label>
                  <input
                    id="med-buy"
                    type="text"
                    inputMode="numeric"
                    value={formatThousandID(buyPrice)}
                    onChange={(e) => setBuyPrice(cleanNumericDigits(e.target.value))}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                    placeholder="0"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="med-sell" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Harga Jual Ecer
                  </label>
                  <input
                    id="med-sell"
                    type="text"
                    inputMode="numeric"
                    value={formatThousandID(sellPrice)}
                    onChange={(e) => setSellPrice(cleanNumericDigits(e.target.value))}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                    placeholder="0"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="med-wholesale" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Harga Grosir
                  </label>
                  <input
                    id="med-wholesale"
                    type="text"
                    inputMode="numeric"
                    value={formatThousandID(wholesalePrice)}
                    onChange={(e) => setWholesalePrice(cleanNumericDigits(e.target.value))}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                    placeholder="0"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="med-stock" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Stok *
                  </label>
                  <input
                    id="med-stock"
                    required
                    type="text"
                    inputMode="numeric"
                    value={formatThousandID(stock)}
                    onChange={(e) => setStock(cleanNumericDigits(e.target.value))}
                    placeholder="0"
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="med-exp" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Tgl Kadaluarsa
                  </label>
                  <input
                    id="med-exp"
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-[#1C1917] font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold"
                >
                  Simpan Obat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
