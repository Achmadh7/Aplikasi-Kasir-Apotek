import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback, useEscapeLayer } from './Feedback';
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
  dueDaysLeft,
} from '../types';
import { PageHeader } from './ScreenShared';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import { Trash2, Pencil, CheckCircle, X } from 'lucide-react';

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
        <span className="text-xs font-bold text-[#1C1917]">Daftar Obat Dibeli</span>
        <button
          type="button"
          onClick={() => onChange((prev) => [...prev, createEmptyPbfItem()])}
          className="min-h-[44px] px-2 -mr-2 text-xs font-bold text-[#166534] hover:underline"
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
            className="col-span-12 sm:col-span-4 min-h-[44px] px-2.5 py-2 rounded-xl bg-white border border-[#758E80] text-xs text-[#1C1917] placeholder:text-[#57534E]"
          />
          <input
            required
            aria-label={`${prefix}jumlah baris ${idx + 1}`}
            type="text"
            inputMode="numeric"
            placeholder="Qty"
            value={it.qty}
            onChange={(e) => updateField(idx, 'qty', cleanNumericDigits(e.target.value))}
            className="col-span-3 sm:col-span-2 min-h-[44px] px-2 py-2 rounded-xl bg-white border border-[#758E80] text-xs text-[#1C1917]"
          />
          <select
            aria-label={`${prefix}satuan baris ${idx + 1}`}
            value={it.unit}
            onChange={(e) => updateField(idx, 'unit', e.target.value)}
            className="col-span-4 sm:col-span-2 min-h-[44px] px-2 py-2 rounded-xl bg-white border border-[#758E80] text-xs text-[#1C1917]"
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
            className={`${items.length > 1 ? 'col-span-3 sm:col-span-3' : 'col-span-5 sm:col-span-4'} min-h-[44px] px-2.5 py-2 rounded-xl bg-white border border-[#758E80] text-xs text-[#1C1917] placeholder:text-[#57534E]`}
          />
          {items.length > 1 && (
            <button
              type="button"
              onClick={() => onChange((prev) => prev.filter((_, i) => i !== idx))}
              aria-label={`Hapus baris obat ${prefix}${idx + 1}`}
              className="col-span-2 sm:col-span-1 min-w-[44px] min-h-[44px] text-[#BA1A1A] flex items-center justify-center rounded-xl hover:bg-red-500/10"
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

  useEscapeLayer(Boolean(editTarget), () => setEditTarget(null));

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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Faktur PBF & Daftar Supplier"
        subtitle="Catatan belanja PBF (Tunai/Kredit), pengingat jatuh tempo, dan kontak supplier"
        action={
          <div className="flex rounded-xl bg-[#E9EFEA] border border-[#CBD7D0] p-1 text-xs font-semibold gap-1">
            <button
              type="button"
              onClick={() => setTab('FAKTUR')}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg transition-colors ${
                tab === 'FAKTUR' ? 'bg-[#15803D] text-white' : 'text-[#1C1917] hover:bg-white'
              }`}
            >
              Faktur PBF ({purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('PEMASOK')}
              className={`min-h-[44px] px-3.5 py-2 rounded-lg transition-colors ${
                tab === 'PEMASOK' ? 'bg-[#15803D] text-white' : 'text-[#1C1917] hover:bg-white'
              }`}
            >
              Supplier ({suppliers.length})
            </button>
          </div>
        }
      />

      {tab === 'FAKTUR' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <form
            onSubmit={handleSavePurchase}
            className="xl:col-span-5 min-w-0 rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-5 space-y-3 text-sm h-fit shadow-[0_1px_2px_rgba(20,46,39,0.04)]"
          >
            <h3 className="font-bold text-base text-[#142E27]">Catat Faktur PBF Baru</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="pbf-name" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Nama PBF (Supplier) *
                </label>
                <select
                  id="pbf-name"
                  required
                  value={pbfName}
                  onChange={(e) => setPbfName(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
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
                <label htmlFor="pbf-invoice" className="block text-xs font-bold text-[#1C1917] mb-1">
                  No. Faktur
                </label>
                <input
                  id="pbf-invoice"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value)}
                  placeholder="Opsional"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="pbf-date" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Tgl Beli *
                </label>
                <input
                  id="pbf-date"
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="pbf-payment" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Pembayaran
                </label>
                <select
                  id="pbf-payment"
                  value={paymentType}
                  onChange={(e) =>
                    setPaymentType(e.target.value as 'CASH' | 'KREDIT')
                  }
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                >
                  <option value="CASH">TUNAI (CASH)</option>
                  <option value="KREDIT">KREDIT (TEMPO)</option>
                </select>
              </div>
              <div className={`min-w-0 ${paymentType !== 'KREDIT' ? 'sm:col-span-2' : ''}`}>
                <label htmlFor="pbf-ppn" className="block text-xs font-bold text-[#1C1917] mb-1">
                  PPN (Rp)
                </label>
                <input
                  id="pbf-ppn"
                  type="text"
                  inputMode="numeric"
                  value={ppn}
                  onChange={(e) => setPpn(formatThousandID(e.target.value))}
                  placeholder="0"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
              {paymentType === 'KREDIT' && (
                <div className="min-w-0">
                  <label htmlFor="pbf-due" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Tgl Jatuh Tempo Kredit
                  </label>
                  <input
                    id="pbf-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                  />
                </div>
              )}
            </div>

            <PbfItemRowsEditor items={items} onChange={setItems} />

            <button
              type="submit"
              className="w-full min-h-[44px] py-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold transition-colors"
            >
              Simpan Faktur PBF
            </button>
          </form>

          <div className="xl:col-span-7 min-w-0 space-y-3">
            {purchases.length === 0 ? (
              <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-10 text-center text-sm text-[#57534E] shadow-[0_1px_2px_rgba(20,46,39,0.04)]">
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
                      className="cv-card rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-5 space-y-3 shadow-[0_1px_2px_rgba(20,46,39,0.04)]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-base text-[#142E27]">
                              {p.pbfName}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                                p.paymentType === 'KREDIT'
                                  ? 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]'
                                  : 'bg-[#DCFCE7] text-[#166534] border-[#B7D6C3]'
                              }`}
                            >
                              {p.paymentType}
                            </span>
                          </div>
                          <p className="text-xs text-[#57534E]">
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
                          <p className="font-bold text-base text-[#166534] tabular-nums">
                            {formatIDR(p.total)}
                          </p>
                          {p.ppn > 0 && (
                            <p className="text-xs text-[#57534E]">
                              Termasuk PPN {formatIDR(p.ppn)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-xs space-y-1 bg-[#F3F5F2] border border-[#D4DFD9] p-3 rounded-xl text-[#1C1917]">
                        {pItems.map((it) => (
                          <div key={it.id} className="flex justify-between gap-2">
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
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                          >
                            <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" /> Tandai Lunas
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEditPurchase(p)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-[#1C1917] text-xs font-semibold flex items-center gap-1.5 transition-colors"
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
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FEE2E2] hover:bg-[#FECACA] text-[#991B1B] text-xs font-bold transition-colors"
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
                  className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0]"
                />
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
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
            className="lg:col-span-4 rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-5 space-y-3 text-sm h-fit shadow-[0_1px_2px_rgba(20,46,39,0.04)]"
          >
            <h3 className="font-bold text-base text-[#142E27]">Tambah Supplier PBF</h3>
            <div>
              <label htmlFor="sup-name" className="block text-xs font-bold text-[#1C1917] mb-1">
                Nama Supplier *
              </label>
              <input
                id="sup-name"
                required
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Contoh: PT Enseval Putera"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
              />
            </div>
            <div>
              <label htmlFor="sup-contact" className="block text-xs font-bold text-[#1C1917] mb-1">
                Kontak / WhatsApp
              </label>
              <input
                id="sup-contact"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                placeholder="0812..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold transition-colors"
            >
              Simpan Supplier
            </button>
          </form>

          <div className="lg:col-span-8 rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] divide-y divide-[#DCE5DF] shadow-[0_1px_2px_rgba(20,46,39,0.04)] overflow-hidden">
            {suppliers.length === 0 ? (
              <p className="p-10 text-center text-sm text-[#57534E]">
                Belum ada supplier terdaftar.
              </p>
            ) : (
              <>
                {suppliersPager.visibleItems.map((s) => (
                  <div
                    key={s.id}
                    className="cv-card p-4 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-bold text-sm text-[#1C1917]">{s.name}</p>
                      <p className="text-xs text-[#57534E]">
                        {s.contact || 'Tanpa nomor kontak'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteSupplier(s.id)}
                      aria-label={`Hapus supplier ${s.name}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#BA1A1A] hover:bg-red-500/10"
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
                  className="bg-[#FAF8F4]"
                />
              </>
            )}
          </div>
        </div>
      )}

      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pbf-edit-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditTarget(null);
          }}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveEditPurchase}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-3xl bg-[#FAF8F4] border border-[#CBD7D0] p-5 sm:p-6 space-y-4 text-sm shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#CBD7D0]">
              <div>
                <h3 id="pbf-edit-modal-title" className="text-lg font-bold text-[#142E27]">
                  Edit Faktur PBF
                </h3>
                <p className="text-xs text-[#57534E]">
                  Tambah obat yang terlewat atau perbaiki jumlah, harga, dan info faktur.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                aria-label="Tutup modal edit faktur"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[#EEF3EF] text-[#1C1917]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="edit-pbf-name" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Nama PBF (Supplier) *
                </label>
                <select
                  id="edit-pbf-name"
                  required
                  value={editPbfName}
                  onChange={(e) => setEditPbfName(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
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
                <label htmlFor="edit-pbf-invoice" className="block text-xs font-bold text-[#1C1917] mb-1">
                  No. Faktur
                </label>
                <input
                  id="edit-pbf-invoice"
                  value={editInvoiceNo}
                  onChange={(e) => setEditInvoiceNo(e.target.value)}
                  placeholder="Opsional"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label htmlFor="edit-pbf-date" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Tgl Beli *
                </label>
                <input
                  id="edit-pbf-date"
                  required
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="edit-pbf-payment" className="block text-xs font-bold text-[#1C1917] mb-1">
                  Pembayaran
                </label>
                <select
                  id="edit-pbf-payment"
                  value={editPaymentType}
                  onChange={(e) => setEditPaymentType(e.target.value as 'CASH' | 'KREDIT')}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                >
                  <option value="CASH">TUNAI (CASH)</option>
                  <option value="KREDIT">KREDIT (TEMPO)</option>
                </select>
              </div>
              <div className={`min-w-0 ${editPaymentType !== 'KREDIT' ? 'sm:col-span-2' : ''}`}>
                <label htmlFor="edit-pbf-ppn" className="block text-xs font-bold text-[#1C1917] mb-1">
                  PPN (Rp)
                </label>
                <input
                  id="edit-pbf-ppn"
                  type="text"
                  inputMode="numeric"
                  value={editPpn}
                  onChange={(e) => setEditPpn(formatThousandID(e.target.value))}
                  placeholder="0"
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917] placeholder:text-[#57534E]"
                />
              </div>
              {editPaymentType === 'KREDIT' && (
                <div className="min-w-0">
                  <label htmlFor="edit-pbf-due" className="block text-xs font-bold text-[#1C1917] mb-1">
                    Tgl Jatuh Tempo Kredit
                  </label>
                  <input
                    id="edit-pbf-due"
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#758E80] text-[#1C1917]"
                  />
                </div>
              )}
            </div>

            <PbfItemRowsEditor
              items={editItems}
              onChange={setEditItems}
              labelPrefix="Edit"
            />

            <div className="flex items-center justify-between pt-2 border-t border-[#CBD7D0]">
              <span className="text-xs font-bold text-[#57534E]">Total Faktur</span>
              <span className="text-base font-bold text-[#166534] tabular-nums">
                {formatIDR(editPreviewTotal)}
              </span>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-[#1C1917] font-semibold transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold transition"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
