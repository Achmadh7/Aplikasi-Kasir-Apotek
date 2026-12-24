import React, { useState, useMemo, useRef, useDeferredValue } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import { useIsMdUp, usePagedList, PagePaginationBar } from './ProgressiveList';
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
import { ModalShell, PageHeader, StockPill } from './ScreenShared';
import { LiquidSegmentedControl } from './CouiPrimitives';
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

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
    const hasCustomFilter =
      catFilter !== 'Semua' || stockFilter === 'LOW' || stockFilter === 'EXP';
    const predicate = hasCustomFilter
      ? (m: Medicine) => {
          if (catFilter !== 'Semua' && m.category !== catFilter) return false;
          if (stockFilter === 'LOW' && m.stock >= 10) return false;
          if (stockFilter === 'EXP') {
            const days = daysUntilExpiry(m.expiryDate);
            if (days === null || days > 30) return false;
          }
          return true;
        }
      : undefined;
    return filterAndRankMedicines(medicines, deferredSearch, { sortAz, predicate });
  }, [medicines, deferredSearch, catFilter, stockFilter, sortAz]);

  const stokPager = usePagedList(filtered, {
    pageSize: 60,
    resetKey: `${deferredSearch.trim().toLowerCase()}|${catFilter}|${stockFilter}|${sortAz}`,
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stok Obat"
        subtitle={`${medicines.length} jenis obat terdaftar • Tersimpan lokal & cloud Web`}
        action={
          <>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="btn-press coui-btn-soft min-h-[42px] px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" /> Template
            </button>
            <label className="btn-press coui-btn-soft min-h-[42px] cursor-pointer px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" /> Impor Excel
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
              className="btn-press coui-btn-soft min-h-[42px] px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" /> Ekspor Excel
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="btn-press coui-btn-primary min-h-[42px] px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Tambah Obat
            </button>
          </>
        }
      />

      {msg && (
        <div className="coui-card px-4 py-3 bg-[#ECFDF5]/95 border-[#10B981]/25 text-xs sm:text-sm text-[#047857] font-semibold flex items-center justify-between gap-2">
          <span>{msg}</span>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="btn-press px-3 py-1.5 rounded-full bg-white text-xs font-bold text-[#047857] shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      <div className="coui-card p-3.5 sm:p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-[220px] rounded-full bg-white border border-[#0F172A]/[0.12] px-3.5 min-h-[44px] focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#10B981]/20">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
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
            placeholder="Cari nama obat, golongan, atau jenis..."
            className="flex-1 min-w-0 bg-transparent text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                searchInputRef.current?.focus();
              }}
              aria-label="Hapus pencarian"
              className="btn-press w-8 h-8 flex items-center justify-center rounded-full text-[#64748B] hover:text-[#0F172A] hover:bg-[#0F172A]/[0.06]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <select
          aria-label="Filter golongan obat"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[42px] px-4 py-2 rounded-full bg-white border border-[#0F172A]/[0.12] text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#059669]"
        >
          <option value="Semua">Semua Golongan</option>
          {categoryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <LiquidSegmentedControl
          compact
          ariaLabel="Filter status stok"
          value={stockFilter}
          onChange={setStockFilter}
          options={[
            { id: 'ALL', label: 'Semua' },
            { id: 'LOW', label: 'Stok < 10' },
            { id: 'EXP', label: 'ED <= 30h' },
          ]}
        />

        <button
          type="button"
          onClick={() => setSortAz(!sortAz)}
          className="btn-press coui-btn-soft min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold"
        >
          Urut: {sortAz ? 'A-Z' : 'Z-A'}
        </button>
      </div>

      {!isMdUp ? (
        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="coui-card py-10 text-center text-[#64748B] text-sm">
              Tidak ada data obat yang cocok.
            </div>
          ) : (
            <>
              {stokPager.visibleItems.map((m) => {
                const expDays = daysUntilExpiry(m.expiryDate);
                return (
                  <div
                    key={m.id}
                    className="cv-card coui-card p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm text-[#0F172A] leading-snug break-words">{m.name}</p>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          {m.category} &bull; {m.unit}
                          {m.medicineType ? ` • ${m.medicineType}` : ''}
                        </p>
                      </div>
                      <StockPill stock={m.stock} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#0F172A]/[0.06] text-xs">
                      <div className="space-y-0.5">
                        <p className="font-display font-extrabold text-sm text-[#047857] tabular-nums">
                          Ecer: {m.sellPrice > 0 ? formatIDR(m.sellPrice) : 'Belum diisi'}
                        </p>
                        <p className="text-[#64748B] tabular-nums">
                          Beli: {m.buyPrice > 0 ? formatIDR(m.buyPrice) : '-'}
                          {m.wholesalePrice > 0 ? ` • Grosir: ${formatIDR(m.wholesalePrice)}` : ''}
                        </p>
                        {m.expiryDate && (
                          <p
                            className={
                              expDays !== null && expDays <= 0
                                ? 'text-[#DC2626] font-bold'
                                : expDays !== null && expDays <= 30
                                ? 'text-[#D97706] font-bold'
                                : 'text-[#64748B]'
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
                          className="btn-press coui-btn-soft w-10 h-10 flex items-center justify-center rounded-full"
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
                          className="btn-press w-10 h-10 flex items-center justify-center rounded-full bg-[#EF4444]/[0.12] text-[#DC2626]"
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
              <PagePaginationBar
                startIndex={stokPager.startIndex}
                endIndex={stokPager.endIndex}
                total={stokPager.total}
                page={stokPager.page}
                totalPages={stokPager.totalPages}
                itemLabel="obat"
                onPrev={stokPager.prevPage}
                onNext={stokPager.nextPage}
                className="coui-card"
              />
            </>
          )}
        </div>
      ) : (
        <div className="coui-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F4F6FA] border-b border-[#0F172A]/[0.07] text-[11px] uppercase tracking-wider font-bold text-[#64748B]">
                <tr>
                  <th className="py-3.5 px-5 whitespace-nowrap">Nama Obat</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">Golongan / Satuan</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">Jenis Obat</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Harga Beli</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Harga Ecer</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">Harga Grosir</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">Status Stok</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">Kadaluarsa</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap w-[110px]">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F172A]/[0.06]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-[#64748B]">
                      Tidak ada data obat yang cocok.
                    </td>
                  </tr>
                ) : (
                  stokPager.visibleItems.map((m) => {
                    const expDays = daysUntilExpiry(m.expiryDate);
                    return (
                      <tr
                        key={m.id}
                        className="group surface-row-hover transition-colors"
                      >
                        <td className="py-3.5 px-5 font-semibold text-[#0F172A]">
                          <div>{m.name}</div>
                          {m.barcode && (
                            <div className="text-xs font-mono font-normal text-[#64748B]">
                              Barcode: {m.barcode}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-[#334155]">
                          <span className="font-semibold text-[#0F172A]">{m.category}</span> &bull; {m.unit}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-[#64748B]">
                          {m.medicineType || '-'}
                        </td>
                        <td className="py-3.5 px-3 text-right text-[#64748B] whitespace-nowrap tabular-nums">
                          {m.buyPrice > 0 ? formatIDR(m.buyPrice) : '-'}
                        </td>
                        <td className="py-3.5 px-3 text-right font-display font-bold text-[#047857] whitespace-nowrap tabular-nums">
                          {m.sellPrice > 0 ? formatIDR(m.sellPrice) : '-'}
                        </td>
                        <td className="py-3.5 px-3 text-right text-[#64748B] whitespace-nowrap tabular-nums">
                          {m.wholesalePrice > 0 ? formatIDR(m.wholesalePrice) : '-'}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <StockPill stock={m.stock} />
                        </td>
                        <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                          {m.expiryDate ? (
                            <span
                              className={
                                expDays !== null && expDays <= 0
                                  ? 'text-[#DC2626] font-bold'
                                  : expDays !== null && expDays <= 30
                                  ? 'text-[#D97706] font-bold'
                                  : 'text-[#334155]'
                              }
                            >
                              {formatDateID(m.expiryDate)}
                              {expDays !== null && expDays <= 30 && ` (${expDays}h)`}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="btn-press w-9 h-9 inline-flex items-center justify-center rounded-full hover:bg-[#0F172A]/[0.06] text-[#334155]"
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
                              className="btn-press w-9 h-9 inline-flex items-center justify-center rounded-full text-[#DC2626] hover:bg-[#EF4444]/[0.12]"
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
          </div>
          <PagePaginationBar
            startIndex={stokPager.startIndex}
            endIndex={stokPager.endIndex}
            total={stokPager.total}
            page={stokPager.page}
            totalPages={stokPager.totalPages}
            itemLabel="obat"
            onPrev={stokPager.prevPage}
            onNext={stokPager.nextPage}
            className="border-t border-[#0F172A]/[0.06] bg-white/50"
          />
        </div>
      )}

      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        ariaLabelledBy="med-modal-title"
        maxWidthClass="max-w-lg"
        panelClassName="p-6 max-h-[90dvh] overflow-y-auto overscroll-contain"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="med-modal-title" className="font-display text-lg font-extrabold text-[#0F172A]">
            {editing ? 'Ubah Data Obat' : 'Tambah Obat Baru'}
          </h2>
          <button
            type="button"
            onClick={() => setShowModal(false)}
            aria-label="Tutup modal obat"
            className="btn-press w-9 h-9 flex items-center justify-center rounded-full bg-[#0F172A]/[0.06] text-[#0F172A]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={handleSave} className="space-y-3.5 text-sm">
          <div>
            <label htmlFor="med-name" className="block text-xs font-bold text-[#334155] mb-1">
              Nama Obat *
            </label>
            <input
              id="med-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="coui-input text-sm"
              placeholder="Contoh: Paracetamol 500mg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="min-w-0">
              <label htmlFor="med-cat" className="block text-xs font-bold text-[#334155] mb-1">
                Golongan
              </label>
              <select
                id="med-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="coui-input text-sm"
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
              <label htmlFor="med-type" className="block text-xs font-bold text-[#334155] mb-1">
                Jenis Obat
              </label>
              <select
                id="med-type"
                value={medicineType}
                onChange={(e) => setMedicineType(e.target.value)}
                className="coui-input text-sm"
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
              <label htmlFor="med-unit" className="block text-xs font-bold text-[#334155] mb-1">
                Satuan
              </label>
              <select
                id="med-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="coui-input text-sm"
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
              <label htmlFor="med-buy" className="block text-xs font-bold text-[#334155] mb-1">
                Harga Beli (HPP)
              </label>
              <input
                id="med-buy"
                type="text"
                inputMode="numeric"
                value={formatThousandID(buyPrice)}
                onChange={(e) => setBuyPrice(cleanNumericDigits(e.target.value))}
                className="coui-input text-sm"
                placeholder="0"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="med-sell" className="block text-xs font-bold text-[#334155] mb-1">
                Harga Jual Ecer
              </label>
              <input
                id="med-sell"
                type="text"
                inputMode="numeric"
                value={formatThousandID(sellPrice)}
                onChange={(e) => setSellPrice(cleanNumericDigits(e.target.value))}
                className="coui-input text-sm"
                placeholder="0"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="med-wholesale" className="block text-xs font-bold text-[#334155] mb-1">
                Harga Grosir
              </label>
              <input
                id="med-wholesale"
                type="text"
                inputMode="numeric"
                value={formatThousandID(wholesalePrice)}
                onChange={(e) => setWholesalePrice(cleanNumericDigits(e.target.value))}
                className="coui-input text-sm"
                placeholder="0"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="med-stock" className="block text-xs font-bold text-[#334155] mb-1">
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
                className="coui-input text-sm"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="med-exp" className="block text-xs font-bold text-[#334155] mb-1">
                Tgl Kadaluarsa
              </label>
              <input
                id="med-exp"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="coui-input text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-3">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="btn-press coui-btn-soft min-h-[44px] px-5 py-2.5 rounded-full font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-press coui-btn-primary min-h-[44px] px-6 py-2.5 rounded-full font-bold"
            >
              Simpan Obat
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};
