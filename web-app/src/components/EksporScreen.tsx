import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import { dayKeyID, formatLocaleDateTimeWIB } from '../types';
import {
  LabaPeriod,
  getLabaPeriodBounds,
  buildStockExportRows,
  buildLabaExportRows,
  buildPbfExportData,
  buildSupplierExportRows,
  exportRowsToXlsx,
  exportSheetsToXlsx,
} from '../excel';
import { PageHeader, useJakartaDayKey } from './ScreenShared';
import { CapsuleBadge, LiquidSegmentedControl } from './CouiPrimitives';
import {
  Download,
  Upload,
  Pill,
  TrendingUp,
  Truck,
  Building2,
  Database,
} from 'lucide-react';

type ExportKey = 'stok' | 'laba' | 'pbf' | 'supplier' | 'backup';

export const EksporScreen: React.FC = () => {
  const {
    currentRole,
    medicines,
    sales,
    saleItems,
    purchases,
    purchaseItems,
    suppliers,
    exportBackupJson,
    importBackupJson,
  } = useStore();
  const isOwner = currentRole === 'owner';
  const { notify, askConfirm } = useFeedback();
  const todayKey = useJakartaDayKey();

  const [labaPeriod, setLabaPeriod] = useState<LabaPeriod>('month');
  const [pbfMode, setPbfMode] = useState<'FAKTUR' | 'PEMASOK'>('FAKTUR');
  const [exportingKey, setExportingKey] = useState<ExportKey | null>(null);

  const activeMedicines = useMemo(
    () => medicines.filter((m) => !m.terhapus),
    [medicines]
  );
  const activePurchases = useMemo(
    () => purchases.filter((p) => !p.terhapus),
    [purchases]
  );
  const creditPurchaseCount = useMemo(
    () => activePurchases.filter((p) => p.paymentType === 'KREDIT').length,
    [activePurchases]
  );
  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => !s.terhapus),
    [suppliers]
  );
  const labaPreviewRows = useMemo(() => {
    const { start, end } = getLabaPeriodBounds(labaPeriod);
    return buildLabaExportRows(medicines, sales, saleItems, start, end);
  }, [medicines, sales, saleItems, labaPeriod, todayKey]);

  const runExport = async (key: ExportKey, task: () => Promise<void>) => {
    if (exportingKey) return;
    setExportingKey(key);
    try {
      await task();
    } catch (err: any) {
      notify(
        'Gagal mengekspor data: ' + (err?.message || 'Terjadi kesalahan'),
        'error'
      );
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportStok = () =>
    runExport('stok', async () => {
      const rows = buildStockExportRows(medicines);
      if (rows.length === 0) {
        notify('Belum ada data stok obat untuk diekspor', 'info');
        return;
      }
      await exportRowsToXlsx(
        `stok-apotek-lestari-${dayKeyID()}.xlsx`,
        'Stok Obat',
        rows,
        {
          title: 'APOTEK LESTARI - LAPORAN STOK OBAT',
          subtitle: `Dicetak: ${formatLocaleDateTimeWIB()} | Total SKU: ${rows.length}`,
          currencyColumns: [
            'Harga Beli',
            'Harga Jual Ecer',
            'Harga Grosir',
            'Nilai Stok (Rp)',
          ],
          sumColumns: ['Stok', 'Nilai Stok (Rp)'],
        }
      );
      notify('Laporan Stok Obat diekspor ke Excel', 'success');
    });

  const handleExportLaba = () =>
    runExport('laba', async () => {
      const { start, end, label } = getLabaPeriodBounds(labaPeriod);
      const rows = buildLabaExportRows(medicines, sales, saleItems, start, end);
      if (rows.length === 0) {
        notify(`Belum ada data penjualan pada periode ${label}`, 'info');
        return;
      }
      await exportRowsToXlsx(
        `rekap-laba-apotek-${labaPeriod}-${dayKeyID()}.xlsx`,
        'Rekap Laba',
        rows,
        {
          title: `APOTEK LESTARI - REKAP LABA & HPP (${label.toUpperCase()})`,
          subtitle: `Dicetak: ${formatLocaleDateTimeWIB()} | Produk Terjual: ${rows.length}`,
          currencyColumns: ['Omzet (Rp)', 'HPP (Rp)', 'Laba Kotor (Rp)'],
          percentColumns: ['Margin (%)'],
          sumColumns: ['Qty Terjual', 'Omzet (Rp)', 'HPP (Rp)', 'Laba Kotor (Rp)'],
          totalRatioColumns: { 'Margin (%)': ['Laba Kotor (Rp)', 'Omzet (Rp)'] },
        }
      );
      notify(`Rekap Laba (${label}) diekspor ke Excel`, 'success');
    });

  const handleExportPbf = () =>
    runExport('pbf', async () => {
      if (activePurchases.length === 0) {
        notify('Belum ada faktur PBF untuk diekspor', 'info');
        return;
      }
      const printedAt = formatLocaleDateTimeWIB();
      const { invoiceRows, itemRows, supplierRows } = buildPbfExportData(
        purchases,
        purchaseItems
      );
      await exportSheetsToXlsx(`rekap-faktur-pbf-${dayKeyID()}.xlsx`, [
        {
          sheetName: 'Rekap Faktur',
          rows: invoiceRows,
          options: {
            title: 'APOTEK LESTARI - REKAP FAKTUR PBF',
            subtitle: `Dicetak: ${printedAt} | Total Faktur: ${invoiceRows.length} | Kredit Aktif: ${creditPurchaseCount}`,
            currencyColumns: ['Subtotal (Rp)', 'PPN (Rp)', 'Total Faktur (Rp)'],
            sumColumns: [
              'Jumlah Item',
              'Subtotal (Rp)',
              'PPN (Rp)',
              'Total Faktur (Rp)',
            ],
          },
        },
        {
          sheetName: 'Detail Item PBF',
          rows: itemRows,
          options: {
            title: 'APOTEK LESTARI - DETAIL ITEM PEMBELIAN PBF',
            subtitle: `Dicetak: ${printedAt} | Total Baris Item: ${itemRows.length}`,
            currencyColumns: ['Harga Beli (Rp)', 'Subtotal (Rp)'],
            sumColumns: ['Qty', 'Subtotal (Rp)'],
          },
        },
        {
          sheetName: 'Rekap per Supplier',
          rows: supplierRows,
          options: {
            title: 'APOTEK LESTARI - REKAP BELANJA PER SUPPLIER (PBF)',
            subtitle: `Dicetak: ${printedAt} | Total Supplier Bertransaksi: ${supplierRows.length}`,
            currencyColumns: [
              'Total Kredit (Rp)',
              'Total PPN (Rp)',
              'Total Belanja (Rp)',
            ],
            sumColumns: [
              'Jumlah Faktur',
              'Faktur Tunai',
              'Faktur Kredit',
              'Total Kredit (Rp)',
              'Total PPN (Rp)',
              'Total Belanja (Rp)',
            ],
          },
        },
      ]);
      notify('Rekap Faktur PBF diekspor ke Excel', 'success');
    });

  const handleExportSupplier = () =>
    runExport('supplier', async () => {
      if (activeSuppliers.length === 0) {
        notify('Belum ada daftar supplier untuk diekspor', 'info');
        return;
      }
      const rows = buildSupplierExportRows(suppliers, purchases);
      await exportRowsToXlsx(
        `daftar-supplier-pbf-${dayKeyID()}.xlsx`,
        'Daftar Supplier',
        rows,
        {
          title: 'APOTEK LESTARI - DAFTAR SUPPLIER (PBF)',
          subtitle: `Dicetak: ${formatLocaleDateTimeWIB()} | Total Supplier: ${rows.length}`,
          currencyColumns: ['Total Belanja (Rp)'],
          sumColumns: ['Jumlah Faktur', 'Total Belanja (Rp)'],
        }
      );
      notify('Daftar Supplier diekspor ke Excel', 'success');
    });

  const handleDownloadBackup = () => {
    if (exportingKey) return;
    try {
      const json = exportBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-apotek-lestari-${dayKeyID()}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('File backup JSON berhasil diunduh', 'success');
    } catch (err: any) {
      notify(
        'Gagal mengunduh backup: ' + (err?.message || 'Terjadi kesalahan'),
        'error'
      );
    }
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawText = String(reader.result || '');
      askConfirm(
        'Perhatian: Restore akan MENGGANTI seluruh data saat ini dengan isi file backup. Lanjutkan?',
        () => {
          try {
            const summary = importBackupJson(rawText);
            notify('Restore backup berhasil', 'success', { detail: summary });
          } catch (err: any) {
            notify('Restore gagal: ' + err.message, 'error');
          }
        },
        { title: 'Konfirmasi Restore', danger: true, confirmLabel: 'Restore' }
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const isBusy = exportingKey !== null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ekspor Data"
        subtitle="Pusat unduh laporan Excel (.xlsx) serta backup & restore data (.json) Apotek Lestari"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {/* 1. Stok Obat */}
        <div className="coui-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <span className="w-10 h-10 rounded-2xl bg-[#16A34A]/[0.13] text-[#15803D] flex items-center justify-center shrink-0">
                <Pill className="w-5 h-5" aria-hidden="true" />
              </span>
              <CapsuleBadge tone="emerald" className="tabular-nums">
                {activeMedicines.length} SKU
              </CapsuleBadge>
            </div>
            <div>
              <h2 className="font-display font-extrabold text-base text-[#1A1A1A]">
                Laporan Stok Obat
              </h2>
              <p className="text-xs text-[#757575] mt-1 leading-relaxed">
                Daftar lengkap obat, golongan, satuan, harga beli/ecer/grosir,
                stok, kadaluarsa, barcode, dan total nilai stok.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#1A1A1A]/[0.06]">
            <span className="text-xs font-semibold text-[#757575]">Format .xlsx</span>
            <button
              type="button"
              onClick={handleExportStok}
              disabled={isBusy}
              className="btn-press coui-btn-primary min-h-[42px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              {exportingKey === 'stok' ? 'Mengekspor...' : 'Ekspor Excel'}
            </button>
          </div>
        </div>

        {/* 2. Rekap Laba & HPP */}
        <div className="coui-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <span className="w-10 h-10 rounded-2xl bg-[#0080FF]/[0.12] text-[#0062CC] flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5" aria-hidden="true" />
              </span>
              <CapsuleBadge tone="blue" className="tabular-nums">
                {labaPreviewRows.length} produk
              </CapsuleBadge>
            </div>
            <div>
              <h2 className="font-display font-extrabold text-base text-[#1A1A1A]">
                Rekap Laba &amp; HPP
              </h2>
              <p className="text-xs text-[#757575] mt-1 leading-relaxed">
                Rincian penjualan per obat, omzet, HPP, laba kotor, dan margin
                otomatis sesuai periode terpilih.
              </p>
            </div>
            <LiquidSegmentedControl
              compact
              ariaLabel="Filter periode ekspor laba"
              value={labaPeriod}
              onChange={setLabaPeriod}
              options={[
                { id: 'today', label: 'Hari Ini' },
                { id: 'month', label: 'Bulan Ini' },
                { id: 'last30', label: '30 Hari' },
                { id: 'all', label: 'Semua' },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#1A1A1A]/[0.06]">
            <span className="text-xs font-semibold text-[#757575]">Format .xlsx</span>
            <button
              type="button"
              onClick={handleExportLaba}
              disabled={isBusy}
              className="btn-press coui-btn-primary min-h-[42px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              {exportingKey === 'laba' ? 'Mengekspor...' : 'Ekspor Excel'}
            </button>
          </div>
        </div>

        {/* 3. Faktur PBF & Daftar Supplier */}
        <div className="coui-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <span
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  pbfMode === 'FAKTUR'
                    ? 'bg-[#FF7700]/[0.15] text-[#B85200]'
                    : 'bg-[#16A34A]/[0.13] text-[#15803D]'
                }`}
              >
                {pbfMode === 'FAKTUR' ? (
                  <Truck className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Building2 className="w-5 h-5" aria-hidden="true" />
                )}
              </span>
              {pbfMode === 'FAKTUR' ? (
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <CapsuleBadge tone="amber" className="tabular-nums">
                    {activePurchases.length} faktur
                  </CapsuleBadge>
                  {creditPurchaseCount > 0 && (
                    <CapsuleBadge tone="red" className="tabular-nums">
                      {creditPurchaseCount} kredit
                    </CapsuleBadge>
                  )}
                </div>
              ) : (
                <CapsuleBadge tone="emerald" className="tabular-nums">
                  {activeSuppliers.length} supplier
                </CapsuleBadge>
              )}
            </div>
            <div>
              <h2 className="font-display font-extrabold text-base text-[#1A1A1A]">
                {pbfMode === 'FAKTUR' ? 'Rekap Faktur PBF' : 'Daftar Supplier PBF'}
              </h2>
              <p className="text-xs text-[#757575] mt-1 leading-relaxed">
                {pbfMode === 'FAKTUR'
                  ? 'Workbook Excel 3 sheet berisi Rekap Faktur, Detail Item PBF, dan Rekap Belanja per Supplier.'
                  : 'Direktori nama dan kontak/WhatsApp supplier lengkap dengan jumlah faktur dan total nilai belanja.'}
              </p>
            </div>
            <LiquidSegmentedControl
              compact
              ariaLabel="Pilih jenis ekspor PBF"
              value={pbfMode}
              onChange={setPbfMode}
              options={[
                { id: 'FAKTUR', label: 'Faktur PBF', badge: activePurchases.length },
                { id: 'PEMASOK', label: 'Supplier', badge: activeSuppliers.length },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#1A1A1A]/[0.06]">
            <span className="text-xs font-semibold text-[#757575]">
              {pbfMode === 'FAKTUR' ? 'Format .xlsx • 3 sheet' : 'Format .xlsx'}
            </span>
            <button
              type="button"
              onClick={pbfMode === 'FAKTUR' ? handleExportPbf : handleExportSupplier}
              disabled={isBusy}
              className="btn-press coui-btn-primary min-h-[42px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              {exportingKey === 'pbf' || exportingKey === 'supplier'
                ? 'Mengekspor...'
                : 'Ekspor Excel'}
            </button>
          </div>
        </div>

        {/* 4. Backup & Restore Data (.json) */}
        <div className="coui-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <span className="w-10 h-10 rounded-2xl bg-[#1A1A1A]/[0.06] text-[#474747] flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" aria-hidden="true" />
              </span>
              <CapsuleBadge tone="neutral">7 tabel</CapsuleBadge>
            </div>
            <div>
              <h2 className="font-display font-extrabold text-base text-[#1A1A1A]">
                Backup &amp; Restore Data
              </h2>
              <p className="text-xs text-[#757575] mt-1 leading-relaxed">
                Unduh atau pulihkan seluruh 7 tabel data dalam format JSON yang
                kompatibel antara Web dan aplikasi Android.
                {!isOwner && ' Restore hanya tersedia untuk akun Owner.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#1A1A1A]/[0.06]">
            {isOwner ? (
              <label
                className={`btn-press coui-btn-soft min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${
                  isBusy ? 'pointer-events-none opacity-60' : 'cursor-pointer'
                }`}
              >
                <Upload className="w-4 h-4" aria-hidden="true" /> Restore (.json)
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreFile}
                  disabled={isBusy}
                  className="hidden"
                />
              </label>
            ) : (
              <span className="text-xs font-semibold text-[#757575]">Format .json</span>
            )}
            <button
              type="button"
              onClick={handleDownloadBackup}
              disabled={isBusy}
              className="btn-press coui-btn-primary min-h-[42px] px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 ml-auto"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Unduh Backup (.json)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
