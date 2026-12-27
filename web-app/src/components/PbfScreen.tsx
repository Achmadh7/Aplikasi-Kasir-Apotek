import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  UNITS,
  Purchase,
  PurchaseItem,
  formatIDR,
  cleanNumericDigits,
  formatThousandID,
  parseThousandID,
  dayKeyID,
  formatDateID,
  formatLocaleDateTimeWIB,
  dueDaysLeft,
} from '../types';
import {
  exportSheetsToXlsx,
  exportRowsToXlsx,
  buildPbfExportData,
  buildSupplierExportRows,
} from '../excel';
import { ModalShell, PageHeader } from './ScreenShared';
import { CapsuleBadge, LiquidSegmentedControl } from './CouiPrimitives';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import { Trash2, Pencil, CheckCircle, X, Download } from 'lucide-react';

interface PbfItemDraft {
  medicineName: string;
  qty: string;
  unit: string;
  buyPrice: string;
}

const createEmptyPbfItem = (): PbfItemDraft => ({
  medicineName: '',
  qty: '1',
  unit: 'Strip',
  buyPrice: '',
});

const PbfItemRowsEditor: React.FC<{
  items: PbfItemDraft[];
  onChange: React.Dispatch<React.SetStateAction<PbfItemDraft[]>>;
  labelPrefix?: string;
}> = ({ items, onChange, labelPrefix = '' }) => {
  const prefix = labelPrefix ? `${labelPrefix} ` : '';
  const updateField = (idx: number, field: keyof PbfItemDraft, value: string) =>
    onChange((prev) => prev.map((x, i) => (i === idx ? { ...x, [field]: value } : x)));
  return (
    <div className="space-y-2 pt-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-[#334155]">Daftar Obat Dibeli</span>
        <button
          type="button"
          onClick={() => onChange((prev) => [...prev, createEmptyPbfItem()])}
          className="px-3 py-1 rounded-full text-xs font-bold text-[#047857] bg-[#10B981]/[0.12] hover:bg-[#10B981]/[0.18]"
        >
          + Tambah Baris
        </button>
      </div>
      {items.map((it, idx) => (
        <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
          <input
            required
            aria-label={`${prefix}nama obat baris ${idx + 1}`}
            placeholder="Nama obat"
            value={it.medicineName}
            onChange={(e) => updateField(idx, 'medicineName', e.target.value)}
            className="col-span-12 sm:col-span-4 min-h-[42px] px-3 py-2 rounded-2xl bg-white border border-[#0F172A]/[0.12] text-xs text-[#0F172A] placeholder:text-[#64748B]"
          />
          <input
            required
            aria-label={`${prefix}jumlah baris ${idx + 1}`}
            type="text"
            inputMode="numeric"
            placeholder="Qty"
            value={it.qty}
            onChange={(e) => updateField(idx, 'qty', cleanNumericDigits(e.target.value))}
            className="col-span-3 sm:col-span-2 min-h-[42px] px-2.5 py-2 rounded-2xl bg-white border border-[#0F172A]/[0.12] text-xs text-[#0F172A]"
          />
          <select
            aria-label={`${prefix}satuan baris ${idx + 1}`}
            value={it.unit}
            onChange={(e) => updateField(idx, 'unit', e.target.value)}
            className="col-span-4 sm:col-span-2 min-h-[42px] px-2 py-2 rounded-2xl bg-white border border-[#0F172A]/[0.12] text-xs text-[#0F172A]"
          >
            {!UNITS.includes(it.unit) && <option value={it.unit}>{it.unit}</option>}
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <input
            required
            aria-label={`${prefix}harga beli baris ${idx + 1}`}
            type="text"
            inputMode="numeric"
            placeholder="Harga"
            value={it.buyPrice}
            onChange={(e) => updateField(idx, 'buyPrice', formatThousandID(e.target.value))}
            className={`${items.length > 1 ? 'col-span-3 sm:col-span-3' : 'col-span-5 sm:col-span-4'} min-h-[42px] px-3 py-2 rounded-2xl bg-white border border-[#0F172A]/[0.12] text-xs text-[#0F172A] placeholder:text-[#64748B]`}
          />
          {items.length > 1 && (
            <button
              type="button"
              onClick={() => onChange((prev) => prev.filter((_, i) => i !== idx))}
              aria-label={`Hapus baris obat ${prefix}${idx + 1}`}
              className="btn-press col-span-2 sm:col-span-1 w-9 h-9 text-[#DC2626] flex items-center justify-center rounded-full hover:bg-[#EF4444]/[0.12]"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
};

export const PbfScreen: React.FC = () => {
  const {
    purchases,
    purchaseItems,
    suppliers,
    createPurchase,
    updatePurchase,
    markPurchasePaid,
    deletePurchase,
    saveSupplier,
    deleteSupplier,
  } = useStore();
  const { notify, askConfirm } = useFeedback();

  const [tab, setTab] = useState<'FAKTUR' | 'PEMASOK'>('FAKTUR');
  const [pbfName, setPbfName] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(dayKeyID());
  const [paymentType, setPaymentType] = useState<'CASH' | 'KREDIT'>('CASH');
  const [dueDate, setDueDate] = useState('');
  const [ppn, setPpn] = useState('');

  const [editTarget, setEditTarget] = useState<Purchase | null>(null);
  const [editPbfName, setEditPbfName] = useState('');
  const [editInvoiceNo, setEditInvoiceNo] = useState('');
  const [editDate, setEditDate] = useState(dayKeyID());
  const [editPaymentType, setEditPaymentType] = useState<'CASH' | 'KREDIT'>('CASH');
  const [editDueDate, setEditDueDate] = useState('');
  const [editPpn, setEditPpn] = useState('');
  const [editItems, setEditItems] = useState<PbfItemDraft[]>([
    createEmptyPbfItem(),
  ]);

  const purchasesPager = useProgressiveList(purchases, { initial: 30, step: 30, resetKey: tab });
  const suppliersPager = useProgressiveList(suppliers, { initial: 50, step: 50, resetKey: tab });
  const itemsByPurchase = useMemo(() => {
    const map = new Map<number, PurchaseItem[]>();
    for (const it of purchaseItems) {
      const arr = map.get(it.purchaseId);
      if (arr) arr.push(it);
      else map.set(it.purchaseId, [it]);
    }
    return map;
  }, [purchaseItems]);
  const [items, setItems] = useState<PbfItemDraft[]>([
    createEmptyPbfItem(),
  ]);

  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');

  const normalizeDateInput = (raw?: string | null) => {
    const s = (raw || '').trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : dayKeyID();
  };

  const startEditPurchase = (p: Purchase) => {
    const pItems = itemsByPurchase.get(p.id) || [];
    setEditTarget(p);
    setEditPbfName(p.pbfName || '');
    setEditInvoiceNo(p.invoiceNo || '');
    setEditDate(normalizeDateInput(p.date));
    setEditPaymentType(p.paymentType === 'KREDIT' ? 'KREDIT' : 'CASH');
    setEditDueDate(p.dueDate ? p.dueDate.trim().slice(0, 10) : '');
    setEditPpn((p.ppn || 0) > 0 ? formatThousandID(String(p.ppn)) : '');
    setEditItems(
      pItems.length > 0
        ? pItems.map((it) => ({
            medicineName: it.medicineName || '',
            qty: String(it.qty || 1),
            unit: it.unit || 'Strip',
            buyPrice: formatThousandID(String(it.buyPrice || 0)),
          }))
        : [createEmptyPbfItem()]
    );
  };

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      createPurchase({
        pbfName,
        invoiceNo,
        date,
        ppn: parseThousandID(ppn),
        paymentType,
        dueDate,
        items: items.map((it) => ({
          medicineName: it.medicineName,
          qty: parseInt(it.qty, 10) || 0,
          unit: it.unit,
          buyPrice: parseThousandID(it.buyPrice),
        })),
      });
      setPbfName('');
      setInvoiceNo('');
      setDate(dayKeyID());
      setPaymentType('CASH');
      setDueDate('');
      setPpn('');
      setItems([createEmptyPbfItem()]);
      notify('Faktur PBF tersimpan', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleSaveEditPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    try {
      updatePurchase(editTarget.id, {
        pbfName: editPbfName,
        invoiceNo: editInvoiceNo,
        date: editDate,
        ppn: parseThousandID(editPpn),
        paymentType: editPaymentType,
        dueDate: editDueDate,
        items: editItems.map((it) => ({
          medicineName: it.medicineName,
          qty: parseInt(it.qty, 10) || 0,
          unit: it.unit,
          buyPrice: parseThousandID(it.buyPrice),
        })),
      });
      setEditTarget(null);
      notify('Faktur PBF diperbarui', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const editPreviewTotal = useMemo(() => {
    const sub = editItems.reduce(
      (sum, it) => sum + (parseInt(it.qty, 10) || 0) * parseThousandID(it.buyPrice),
      0
    );
    return sub + parseThousandID(editPpn);
  }, [editItems, editPpn]);

  const [exporting, setExporting] = useState(false);

  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const today = dayKeyID();
      const printedAt = formatLocaleDateTimeWIB();
      if (tab === 'FAKTUR') {
        if (purchases.length === 0) {
          notify('Belum ada faktur PBF untuk diekspor', 'info');
          return;
        }
        const { invoiceRows, itemRows, supplierRows } = buildPbfExportData(
          purchases,
          purchaseItems
        );
        const creditCount = purchases.filter((p) => p.paymentType === 'KREDIT').length;
        await exportSheetsToXlsx(`rekap-faktur-pbf-${today}.xlsx`, [
          {
            sheetName: 'Rekap Faktur',
            rows: invoiceRows,
            options: {
              title: 'APOTEK LESTARI - REKAP FAKTUR PBF',
              subtitle: `Dicetak: ${printedAt} | Total Faktur: ${invoiceRows.length} | Kredit Aktif: ${creditCount}`,
              currencyColumns: ['Subtotal (Rp)', 'PPN (Rp)', 'Total Faktur (Rp)'],
              sumColumns: ['Jumlah Item', 'Subtotal (Rp)', 'PPN (Rp)', 'Total Faktur (Rp)'],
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
              currencyColumns: ['Total Kredit (Rp)', 'Total PPN (Rp)', 'Total Belanja (Rp)'],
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
      } else {
        if (suppliers.length === 0) {
          notify('Belum ada daftar supplier untuk diekspor', 'info');
          return;
        }
        const rows = buildSupplierExportRows(suppliers, purchases);
        await exportRowsToXlsx(
          `daftar-supplier-pbf-${today}.xlsx`,
          'Daftar Supplier',
          rows,
          {
            title: 'APOTEK LESTARI - DAFTAR SUPPLIER (PBF)',
            subtitle: `Dicetak: ${printedAt} | Total Supplier: ${rows.length}`,
            currencyColumns: ['Total Belanja (Rp)'],
            sumColumns: ['Jumlah Faktur', 'Total Belanja (Rp)'],
          }
        );
        notify('Daftar Supplier diekspor ke Excel', 'success');
      }
    } catch (err: any) {
      notify('Gagal mengekspor Excel: ' + (err?.message || 'Terjadi kesalahan'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Faktur PBF & Daftar Supplier"
        subtitle="Catatan belanja PBF (Tunai/Kredit), pengingat jatuh tempo, dan kontak supplier"
        action={
          <>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting}
              className="btn-press coui-btn-soft min-h-[42px] px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {exporting ? 'Mengekspor...' : 'Ekspor Excel'}
            </button>
            <LiquidSegmentedControl
              compact
              ariaLabel="Kategori halaman PBF"
              value={tab}
              onChange={setTab}
              options={[
                { id: 'FAKTUR', label: 'Faktur PBF', badge: purchases.length },
                { id: 'PEMASOK', label: 'Supplier', badge: suppliers.length },
              ]}
            />
          </>
        }
      />

      {tab === 'FAKTUR' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSavePurchase}
            className="xl:col-span-5 min-w-0 coui-card p-5 space-y-3.5 text-sm"
          >
            <h2 className="font-display font-extrabold text-base text-[#0F172A]">Catat Faktur PBF Baru</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="pbf-name" className="block text-xs font-bold text-[#334155] mb-1">
                  Nama PBF (Supplier) *
                </label>
                <select
                  id="pbf-name"
                  required
                  value={pbfName}
                  onChange={(e) => setPbfName(e.target.value)}
                  className="coui-input text-xs"
                >
                  <option value="">
                    {suppliers.length === 0
                      ? 'Belum ada supplier (isi di menu Supplier)'
                      : 'Pilih nama supplier...'}
                  </option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="pbf-invoice" className="block text-xs font-bold text-[#334155] mb-1">
                  No. Faktur
                </label>
                <input
                  id="pbf-invoice"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="Opsional"
                  className="coui-input text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="pbf-date" className="block text-xs font-bold text-[#334155] mb-1">
                  Tgl Beli *
                </label>
                <input
                  id="pbf-date"
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="coui-input text-xs"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="pbf-payment" className="block text-xs font-bold text-[#334155] mb-1">
                  Pembayaran
                </label>
                <select
                  id="pbf-payment"
                  value={paymentType}
                  onChange={(e) =>
                    setPaymentType(e.target.value as 'CASH' | 'KREDIT')
                  }
                  className="coui-input text-xs"
                >
                  <option value="CASH">TUNAI (CASH)</option>
                  <option value="KREDIT">KREDIT (TEMPO)</option>
                </select>
              </div>
              <div className={`min-w-0 ${paymentType !== 'KREDIT' ? 'sm:col-span-2' : ''}`}>
                <label htmlFor="pbf-ppn" className="block text-xs font-bold text-[#334155] mb-1">
                  PPN (Rp)
                </label>
                <input
                  id="pbf-ppn"
                  type="text"
                  inputMode="numeric"
                  value={ppn}
                  onChange={(e) => setPpn(formatThousandID(e.target.value))}
                  placeholder="0"
                  className="coui-input text-xs"
                />
              </div>
              {paymentType === 'KREDIT' && (
                <div className="min-w-0">
                  <label htmlFor="pbf-due" className="block text-xs font-bold text-[#334155] mb-1">
                    Tgl Jatuh Tempo Kredit
                  </label>
                  <input
                    id="pbf-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="coui-input text-xs"
                  />
                </div>
              )}
            </div>

            <PbfItemRowsEditor items={items} onChange={setItems} />

            <button
              type="submit"
              className="btn-press coui-btn-primary w-full min-h-[46px] py-3 rounded-full font-bold"
            >
              Simpan Faktur PBF
            </button>
          </form>

          <div className="xl:col-span-7 min-w-0 space-y-3">
            {purchases.length === 0 ? (
              <div className="coui-card p-10 text-center text-sm text-[#64748B]">
                Belum ada catatan faktur pembelian PBF.
              </div>
            ) : (
              <>
                {purchasesPager.visibleItems.map((p) => {
                  const pItems = itemsByPurchase.get(p.id) || [];
                  const left = dueDaysLeft(p.dueDate);
                  return (
                    <div
                      key={p.id}
                      className="cv-card coui-card p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display font-extrabold text-base text-[#0F172A]">
                              {p.pbfName}
                            </span>
                            <CapsuleBadge tone={p.paymentType === 'KREDIT' ? 'amber' : 'emerald'}>
                              {p.paymentType}
                            </CapsuleBadge>
                          </div>
                          <p className="text-xs text-[#64748B] mt-0.5">
                            Tgl: {formatDateID(p.date)}
                            {p.invoiceNo && ` • Faktur: ${p.invoiceNo}`}
                            {p.paymentType === 'KREDIT' &&
                              p.dueDate &&
                              ` • Tempo: ${formatDateID(p.dueDate)} (${
                                left !== null ? `${left} hari` : ''
                              })`}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-display font-extrabold text-base text-[#047857] tabular-nums">
                            {formatIDR(p.total)}
                          </p>
                          {p.ppn > 0 && (
                            <p className="text-xs text-[#64748B]">
                              Termasuk PPN {formatIDR(p.ppn)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="coui-list text-xs">
                        {pItems.map((it) => (
                          <div key={it.id} className="coui-list-row px-3.5 py-2 flex justify-between gap-2 text-[#0F172A]">
                            <span>
                              {it.medicineName} ({it.qty} {it.unit} x{' '}
                              {formatIDR(it.buyPrice)})
                            </span>
                            <span className="font-bold tabular-nums">
                              {formatIDR(it.subtotal)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap justify-end gap-2">
                        {p.paymentType === 'KREDIT' && (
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
                            className="btn-press coui-btn-primary min-h-[40px] px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5"
                          >
                            <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" /> Tandai Lunas
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditPurchase(p)}
                          className="btn-press coui-btn-soft min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            askConfirm(
                              `Hapus faktur ${p.pbfName}?`,
                              () => {
                                try {
                                  deletePurchase(p.id);
                                  if (editTarget?.id === p.id) setEditTarget(null);
                                  notify(`Faktur ${p.pbfName} dihapus`, 'info');
                                } catch (err: any) {
                                  notify(err.message, 'error');
                                }
                              },
                              { title: 'Hapus Faktur PBF', danger: true, confirmLabel: 'Hapus' }
                            )
                          }
                          className="btn-press min-h-[40px] px-4 py-2 rounded-full bg-[#EF4444]/[0.12] hover:bg-[#EF4444]/[0.18] text-[#DC2626] text-xs font-bold"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
                <ListPaginationFooter
                  shown={purchasesPager.shownCount}
                  total={purchasesPager.total}
                  remaining={purchasesPager.remaining}
                  step={purchasesPager.step}
                  itemLabel="faktur"
                  onLoadMore={purchasesPager.loadMore}
                  sentinelRef={purchasesPager.sentinelRef}
                  className="coui-card"
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              try {
                saveSupplier(supName, supContact);
                setSupName('');
                setSupContact('');
                notify('Supplier ditambahkan', 'success');
              } catch (err: any) {
                notify(err.message, 'error');
              }
            }}
            className="xl:col-span-4 coui-card p-5 space-y-3.5 text-sm"
          >
            <h2 className="font-display font-extrabold text-base text-[#0F172A]">Tambah Supplier PBF</h2>
            <div>
              <label htmlFor="sup-name" className="block text-xs font-bold text-[#334155] mb-1">
                Nama Supplier *
              </label>
              <input
                id="sup-name"
                required
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Contoh: PT Enseval Putera"
                className="coui-input text-sm"
              />
            </div>
            <div>
              <label htmlFor="sup-contact" className="block text-xs font-bold text-[#334155] mb-1">
                Kontak / WhatsApp
              </label>
              <input
                id="sup-contact"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                placeholder="0812..."
                className="coui-input text-sm"
              />
            </div>
            <button
              type="submit"
              className="btn-press coui-btn-primary w-full min-h-[44px] py-2.5 rounded-full font-bold"
            >
              Simpan Supplier
            </button>
          </form>

          <div className="xl:col-span-8 coui-card overflow-hidden">
            {suppliers.length === 0 ? (
              <p className="p-10 text-center text-sm text-[#64748B]">
                Belum ada supplier terdaftar.
              </p>
            ) : (
              <div className="divide-y divide-[#0F172A]/[0.06]">
                {suppliersPager.visibleItems.map((s) => (
                  <div
                    key={s.id}
                    className="cv-card surface-row-hover p-4 sm:px-5 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div>
                      <p className="font-bold text-sm text-[#0F172A]">{s.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {s.contact || 'Tanpa nomor kontak'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        askConfirm(
                          `Hapus supplier "${s.name}"?`,
                          () => {
                            try {
                              deleteSupplier(s.id);
                              notify(`Supplier "${s.name}" dihapus`, 'info');
                            } catch (err: any) {
                              notify(err.message, 'error');
                            }
                          },
                          { title: 'Hapus Supplier PBF', danger: true, confirmLabel: 'Hapus' }
                        )
                      }
                      aria-label={`Hapus supplier ${s.name}`}
                      className="btn-press w-9 h-9 flex items-center justify-center rounded-full text-[#DC2626] hover:bg-[#EF4444]/[0.12]"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <ListPaginationFooter
                  shown={suppliersPager.shownCount}
                  total={suppliersPager.total}
                  remaining={suppliersPager.remaining}
                  step={suppliersPager.step}
                  itemLabel="supplier"
                  onLoadMore={suppliersPager.loadMore}
                  sentinelRef={suppliersPager.sentinelRef}
                  className="bg-white/50"
                />
              </div>
            )}
          </div>
        </div>
      )}

      <ModalShell
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        ariaLabelledBy="pbf-edit-modal-title"
        maxWidthClass="max-w-2xl"
        panelClassName="p-6 max-h-[90dvh] overflow-y-auto overscroll-contain"
      >
        <form
          onSubmit={handleSaveEditPurchase}
          className="space-y-4 text-sm"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#0F172A]/[0.07]">
            <div>
              <h2 id="pbf-edit-modal-title" className="font-display text-lg font-extrabold text-[#0F172A]">
                Edit Faktur PBF
              </h2>
              <p className="text-xs text-[#64748B]">
                Tambah obat yang terlewat atau perbaiki jumlah, harga, dan info faktur.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              aria-label="Tutup modal edit faktur"
              className="btn-press w-9 h-9 flex items-center justify-center rounded-full bg-[#0F172A]/[0.06] text-[#0F172A]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="edit-pbf-name" className="block text-xs font-bold text-[#334155] mb-1">
                Nama PBF (Supplier) *
              </label>
              <select
                id="edit-pbf-name"
                required
                value={editPbfName}
                onChange={(e) => setEditPbfName(e.target.value)}
                className="coui-input text-xs"
              >
                <option value="">Pilih nama supplier...</option>
                {editPbfName && !suppliers.some((s) => s.name === editPbfName) && (
                  <option value={editPbfName}>{editPbfName}</option>
                )}
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="edit-pbf-invoice" className="block text-xs font-bold text-[#334155] mb-1">
                No. Faktur
              </label>
              <input
                id="edit-pbf-invoice"
                value={editInvoiceNo}
                onChange={(e) => setEditInvoiceNo(e.target.value)}
                placeholder="Opsional"
                className="coui-input text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="edit-pbf-date" className="block text-xs font-bold text-[#334155] mb-1">
                Tgl Beli *
              </label>
              <input
                id="edit-pbf-date"
                required
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="coui-input text-xs"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="edit-pbf-payment" className="block text-xs font-bold text-[#334155] mb-1">
                Pembayaran
              </label>
              <select
                id="edit-pbf-payment"
                value={editPaymentType}
                onChange={(e) => setEditPaymentType(e.target.value as 'CASH' | 'KREDIT')}
                className="coui-input text-xs"
              >
                <option value="CASH">TUNAI (CASH)</option>
                <option value="KREDIT">KREDIT (TEMPO)</option>
              </select>
            </div>
            <div className={`min-w-0 ${editPaymentType !== 'KREDIT' ? 'sm:col-span-2' : ''}`}>
              <label htmlFor="edit-pbf-ppn" className="block text-xs font-bold text-[#334155] mb-1">
                PPN (Rp)
              </label>
              <input
                id="edit-pbf-ppn"
                type="text"
                inputMode="numeric"
                value={editPpn}
                onChange={(e) => setEditPpn(formatThousandID(e.target.value))}
                placeholder="0"
                className="coui-input text-xs"
              />
            </div>
            {editPaymentType === 'KREDIT' && (
              <div className="min-w-0">
                <label htmlFor="edit-pbf-due" className="block text-xs font-bold text-[#334155] mb-1">
                  Tgl Jatuh Tempo Kredit
                </label>
                <input
                  id="edit-pbf-due"
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="coui-input text-xs"
                />
              </div>
            )}
          </div>

          <PbfItemRowsEditor
            items={editItems}
            onChange={setEditItems}
            labelPrefix="Edit"
          />

          <div className="flex items-center justify-between pt-3 border-t border-[#0F172A]/[0.07]">
            <span className="text-xs font-bold text-[#64748B]">Total Faktur</span>
            <span className="font-display text-lg font-extrabold text-[#047857] tabular-nums">
              {formatIDR(editPreviewTotal)}
            </span>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="btn-press coui-btn-soft min-h-[44px] px-5 py-2.5 rounded-full font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-press coui-btn-primary min-h-[44px] px-6 py-2.5 rounded-full font-bold"
            >
              Simpan Perubahan
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};
