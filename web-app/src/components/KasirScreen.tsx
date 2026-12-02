import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { useFeedback, useEscapeLayer } from './Feedback';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import {
  Medicine,
  Sale,
  SaleItem,
  CATEGORIES,
  formatIDR,
  formatCompactIDR,
  formatThousandID,
  cleanNumericDigits,
  filterAndRankMedicines,
} from '../types';
import {
  CartEntry,
  HeldTransaction,
  PaymentMethod,
  createHeldTransaction,
  loadHeldTransactions,
  sanitizeHeldCart,
  saveHeldTransactions,
} from '../kasirDrafts';
import { PageHeader, StockPill, ReceiptModal, filterPillClass } from './ScreenShared';
import {
  Search,
  CheckCircle2,
  X,
  Plus,
  Minus,
  Trash2,
  PauseCircle,
  ShoppingBag,
  Clock,
} from 'lucide-react';

interface CartPanelContentProps {
  cart: readonly CartEntry[];
  medById: ReadonlyMap<number, Medicine>;
  cartItemCount: number;
  cartTotal: number;
  paymentMethod: PaymentMethod;
  amountPaidStr: string;
  paidNum: number;
  changeAmount: number;
  checkingOut: boolean;
  hasAllValidItems: boolean;
  paidInputId: string;
  isModal: boolean;
  onCloseModal?: () => void;
  onClearCart: () => void;
  onHoldCart: () => void;
  onUpdateQty: (medId: number, qty: number) => void;
  onRemoveItem: (medId: number) => void;
  onToggleWholesale: (medId: number) => void;
  onChangePaymentMethod: (pm: PaymentMethod) => void;
  onChangeAmountPaid: (val: string) => void;
  onCheckout: () => void;
}

const CartPanelContent: React.FC<CartPanelContentProps> = ({
  cart,
  medById,
  cartItemCount,
  cartTotal,
  paymentMethod,
  amountPaidStr,
  paidNum,
  changeAmount,
  checkingOut,
  hasAllValidItems,
  paidInputId,
  isModal,
  onCloseModal,
  onClearCart,
  onHoldCart,
  onUpdateQty,
  onRemoveItem,
  onToggleWholesale,
  onChangePaymentMethod,
  onChangeAmountPaid,
  onCheckout,
}) => {
  const shortAmount = paymentMethod === 'Tunai' && cartTotal > 0 ? Math.max(0, cartTotal - paidNum) : 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="shrink-0 px-4 py-3.5 border-b border-[#CBD7D0] flex items-center justify-between gap-2 bg-[#FAF8F4]">
        <div className="min-w-0">
          <h2
            id={isModal ? 'kasir-cart-title' : undefined}
            className="font-bold text-base text-[#142E27] leading-tight"
          >
            {isModal ? `Keranjang (${cartItemCount} item)` : 'Transaksi Aktif'}
          </h2>
          <p className="text-xs text-[#57534E] tabular-nums mt-0.5">
            {cart.length > 0
              ? `${cart.length} jenis obat (${cartItemCount} satuan)`
              : 'Belum ada item dipilih'}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              className="min-h-[44px] px-3 rounded-xl text-xs text-[#991B1B] font-bold hover:bg-[#FEE2E2] transition-colors"
            >
              Kosongkan
            </button>
          )}
          {isModal && onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              aria-label="Tutup keranjang"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#1C1917] hover:bg-[#EEF3EF] transition-colors"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
        {cart.length === 0 ? (
          <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-[#CBD7D0] bg-[#F3F5F2]/70 space-y-2">
            <ShoppingBag className="w-6 h-6 text-[#57534E] mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#1C1917]">Keranjang masih kosong</p>
            <p className="text-xs text-[#57534E] leading-relaxed">
              Klik <strong>+ Tambah</strong> pada daftar obat di kiri atau scan barcode dengan tombol <kbd className="px-1.5 py-0.5 rounded bg-white border border-[#CBD7D0] text-[11px] font-bold">F2</kbd>.
            </p>
          </div>
        ) : (
          cart.map((c) => {
            const m = medById.get(c.medicineId);
            if (!m) return null;
            const unitPrice =
              c.useWholesale && m.wholesalePrice > 0 ? m.wholesalePrice : m.sellPrice;
            return (
              <div
                key={c.medicineId}
                className="p-3 rounded-xl bg-[#F3F5F2] border border-[#D4DFD9] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-sm text-[#1C1917] leading-snug">{m.name}</p>
                    <p className="text-xs text-[#57534E] tabular-nums mt-0.5">
                      {formatIDR(unitPrice)} / {m.unit}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <p className="font-bold text-sm text-[#142E27] tabular-nums">
                      {formatIDR(unitPrice * c.qty)}
                    </p>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(m.id)}
                      aria-label={`Hapus ${m.name} dari keranjang`}
                      title={`Hapus ${m.name}`}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#991B1B] hover:bg-[#FEE2E2] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {m.wholesalePrice > 0 ? (
                    <div className="flex gap-1.5 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => c.useWholesale && onToggleWholesale(m.id)}
                        className={`min-h-[44px] px-3 rounded-xl border transition-colors ${
                          !c.useWholesale
                            ? 'bg-[#15803D] border-[#15803D] text-white'
                            : 'bg-white border-[#758E80] text-[#1C1917] hover:bg-[#EEF3EF]'
                        }`}
                      >
                        Ecer
                      </button>
                      <button
                        type="button"
                        onClick={() => !c.useWholesale && onToggleWholesale(m.id)}
                        className={`min-h-[44px] px-3 rounded-xl border transition-colors ${
                          c.useWholesale
                            ? 'bg-[#15803D] border-[#15803D] text-white'
                            : 'bg-white border-[#758E80] text-[#1C1917] hover:bg-[#EEF3EF]'
                        }`}
                      >
                        Grosir
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-[#57534E]">Harga Ecer</span>
                  )}

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(m.id, c.qty - 1)}
                      aria-label={`Kurangi jumlah ${m.name}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] flex items-center justify-center text-[#1C1917] transition-colors"
                    >
                      <Minus className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="font-bold text-sm min-w-[2.25rem] text-center text-[#1C1917] tabular-nums">
                      {c.qty}
                    </span>
                    <button
                      type="button"
                      disabled={c.qty >= m.stock}
                      onClick={() => onUpdateQty(m.id, c.qty + 1)}
                      aria-label={`Tambah jumlah ${m.name}`}
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] flex items-center justify-center text-[#1C1917] disabled:opacity-40 transition-colors"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="shrink-0 border-t border-[#CBD7D0] bg-[#FAF8F4] p-4 space-y-3">
        <div className="flex justify-between items-baseline gap-2">
          <span className="text-xs font-semibold text-[#57534E]">
            Total Tagihan ({cartItemCount} satuan)
          </span>
          <span className="text-2xl font-extrabold text-[#142E27] tabular-nums">
            {formatIDR(cartTotal)}
          </span>
        </div>

        <div>
          <p className="block text-xs font-semibold text-[#57534E] mb-1.5">
            Metode Pembayaran
          </p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Metode pembayaran">
            {(['Tunai', 'QRIS', 'Transfer'] as const).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => onChangePaymentMethod(pm)}
                className={`min-h-[44px] py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  paymentMethod === pm
                    ? 'bg-[#15803D] border-[#15803D] text-white'
                    : 'bg-white border-[#758E80] text-[#1C1917] hover:bg-[#EEF3EF]'
                }`}
              >
                {pm}
              </button>
            ))}
          </div>
        </div>

        {paymentMethod === 'Tunai' && (
          <div>
            <label htmlFor={paidInputId} className="block text-xs font-semibold text-[#57534E] mb-1">
              Uang Diterima (Rp)
            </label>
            <input
              id={paidInputId}
              type="text"
              inputMode="numeric"
              value={formatThousandID(amountPaidStr)}
              onChange={(e) => onChangeAmountPaid(cleanNumericDigits(e.target.value))}
              placeholder={cartTotal > 0 ? formatThousandID(String(cartTotal)) : '0'}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#758E80] font-bold text-sm text-[#1C1917] placeholder:text-[#57534E] focus:outline-none focus:ring-2 focus:ring-[#15803D]"
            />
            {cartTotal > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[cartTotal, 20000, 50000, 100000]
                  .filter((v, i, a) => v > 0 && a.indexOf(v) === i)
                  .map((nom) => (
                    <button
                      key={nom}
                      type="button"
                      onClick={() => onChangeAmountPaid(String(nom))}
                      className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        paidNum === nom
                          ? 'bg-[#DCFCE7] border-[#15803D] text-[#166534]'
                          : 'bg-white border-[#758E80] text-[#1C1917] hover:bg-[#EEF3EF]'
                      }`}
                    >
                      {nom === cartTotal ? 'Uang Pas' : formatCompactIDR(nom)}
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-between items-center text-sm font-bold pt-0.5">
          <span className="text-[#1C1917]">
            {shortAmount > 0 ? 'Kekurangan' : 'Kembalian'}
          </span>
          <span
            className={`tabular-nums ${
              shortAmount > 0 ? 'text-[#92400E]' : 'text-[#166534]'
            }`}
          >
            {shortAmount > 0 ? `Kurang ${formatIDR(shortAmount)}` : formatIDR(changeAmount)}
          </span>
        </div>

        <div className="flex items-stretch gap-2">
          <button
            type="button"
            disabled={checkingOut || cart.length === 0}
            onClick={onHoldCart}
            className="min-h-[48px] px-4 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-[#1C1917] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors shrink-0"
          >
            <PauseCircle className="w-4 h-4" aria-hidden="true" />
            <span>Tunda</span>
          </button>
          <button
            type="button"
            disabled={checkingOut || !hasAllValidItems || cartTotal <= 0 || paidNum < cartTotal}
            onClick={onCheckout}
            className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {checkingOut
                ? 'Memproses...'
                : cartTotal > 0
                ? `Bayar ${formatIDR(cartTotal)}`
                : 'Bayar & Cetak Struk'}
            </span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/20 text-xs font-bold shrink-0">
              F9
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
};

export const KasirScreen: React.FC = () => {
  const { medicines, createSale } = useStore();
  const { notify } = useFeedback();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartModalOpen, setCartModalOpen] = useState(false);
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [heldList, setHeldList] = useState<HeldTransaction[]>(() =>
    loadHeldTransactions()
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [amountPaidStr, setAmountPaidStr] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);
  const checkingOutRef = useRef(false);
  const [lastReceipt, setLastReceipt] = useState<{
    sale: Sale;
    items: SaleItem[];
  } | null>(null);

  const medById = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  const availableCategories = useMemo(() => {
    const present = new Set(medicines.map((m) => m.category).filter(Boolean));
    const ordered = CATEGORIES.filter((c) => present.has(c));
    const extras = Array.from(present).filter((c) => !CATEGORIES.includes(c)).sort();
    return ['Semua', ...ordered, ...extras];
  }, [medicines]);

  useEffect(() => {
    if (selectedCategory !== 'Semua' && !availableCategories.includes(selectedCategory)) {
      setSelectedCategory('Semua');
    }
  }, [availableCategories, selectedCategory]);

  const filteredMeds = useMemo(() => {
    const base = filterAndRankMedicines(medicines, deferredSearch, {
      prioritizeSellable: true,
    });
    if (selectedCategory === 'Semua') return base;
    return base.filter((m) => m.category === selectedCategory);
  }, [medicines, deferredSearch, selectedCategory]);

  const kasirPager = useProgressiveList(filteredMeds, {
    initial: 60,
    step: 60,
    resetKey: `${selectedCategory}::${deferredSearch.trim().toLowerCase()}`,
  });

  useEffect(() => {
    if (cart.length === 0) setCartModalOpen(false);
  }, [cart.length]);

  useEffect(() => {
    if (cart.length === 0) return;
    const valid = cart.filter((c) => medById.has(c.medicineId));
    if (valid.length === cart.length) return;
    setCart(valid);
    notify('Obat yang dihapus telah dikeluarkan dari keranjang', 'info');
  }, [cart, medById, notify]);

  useEscapeLayer(heldModalOpen, () => setHeldModalOpen(false));
  useEscapeLayer(cartModalOpen && !heldModalOpen, () => setCartModalOpen(false));

  const persistHeld = (next: HeldTransaction[]) => {
    setHeldList(next);
    saveHeldTransactions(next);
  };

  const addToCart = (m: Medicine) => {
    if (m.stock <= 0) return;
    if (m.sellPrice <= 0) {
      notify(`Harga jual ${m.name} belum diatur`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.medicineId === m.id);
      if (existing) {
        if (existing.qty >= m.stock) {
          notify(`Stok ${m.name} hanya tersisa ${m.stock}`, 'info');
          return prev;
        }
        return prev.map((c) =>
          c.medicineId === m.id ? { ...c, qty: c.qty + 1 } : c
        );
      }
      return [...prev, { medicineId: m.id, qty: 1, useWholesale: false }];
    });
  };

  const updateQty = (medId: number, qty: number) => {
    const med = medById.get(medId);
    if (!med) return;
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.medicineId !== medId));
    } else if (qty <= med.stock) {
      setCart((prev) =>
        prev.map((c) => (c.medicineId === medId ? { ...c, qty } : c))
      );
    }
  };

  const removeFromCart = (medId: number) => {
    setCart((prev) => prev.filter((c) => c.medicineId !== medId));
  };

  const toggleWholesale = (medId: number) => {
    setCart((prev) =>
      prev.map((c) =>
        c.medicineId === medId ? { ...c, useWholesale: !c.useWholesale } : c
      )
    );
  };

  const handleHoldCart = () => {
    if (cart.length === 0) return;
    const entry = createHeldTransaction(cart, paymentMethod, amountPaidStr, medById);
    persistHeld([entry, ...heldList]);
    setCart([]);
    setAmountPaidStr('');
    setCartModalOpen(false);
    notify(`Transaksi ditunda (${entry.label})`, 'info');
  };

  const handleResumeHeld = (heldId: string) => {
    const target = heldList.find((h) => h.id === heldId);
    if (!target) return;
    const { validItems, droppedCount, clampedCount } = sanitizeHeldCart(target.items, medById);
    const remainingHeld = heldList.filter((h) => h.id !== heldId);

    if (validItems.length === 0) {
      persistHeld(remainingHeld);
      notify('Semua obat pada transaksi tertunda sudah habis atau tidak tersedia', 'error');
      return;
    }

    const updatedHeld =
      cart.length > 0
        ? [createHeldTransaction(cart, paymentMethod, amountPaidStr, medById), ...remainingHeld]
        : remainingHeld;

    persistHeld(updatedHeld);
    setCart(validItems);
    setPaymentMethod(target.paymentMethod);
    setAmountPaidStr(target.amountPaidStr);
    setHeldModalOpen(false);

    if (droppedCount > 0 || clampedCount > 0) {
      notify('Keranjang dimuat dan disesuaikan dengan stok terbaru', 'info');
    } else if (cart.length > 0) {
      notify('Transaksi aktif disimpan ke Tertunda dan antrean dipilih dimuat', 'success');
    } else {
      notify('Transaksi tertunda dimuat ke kasir', 'success');
    }
  };

  const handleDeleteHeld = (heldId: string) => {
    persistHeld(heldList.filter((h) => h.id !== heldId));
    notify('Draft transaksi tertunda dihapus', 'info');
  };

  const cartQtyById = useMemo(
    () => new Map(cart.map((c) => [c.medicineId, c.qty])),
    [cart]
  );

  const cartItemCount = useMemo(
    () => cart.reduce((a, c) => a + c.qty, 0),
    [cart]
  );

  const cartTotal = useMemo(() => {
    return cart.reduce((acc, c) => {
      const m = medById.get(c.medicineId);
      if (!m) return acc;
      const price =
        c.useWholesale && m.wholesalePrice > 0 ? m.wholesalePrice : m.sellPrice;
      return acc + price * c.qty;
    }, 0);
  }, [cart, medById]);

  const cartSummary = useMemo(() => {
    if (cart.length === 0) return '';
    const latest = cart[cart.length - 1];
    const medName = medById.get(latest.medicineId)?.name || 'Obat';
    return cart.length === 1
      ? `${medName} (${latest.qty}x)`
      : `${medName} +${cart.length - 1} obat lain`;
  }, [cart, medById]);

  const hasAllValidItems =
    cart.length > 0 && cart.every((c) => medById.has(c.medicineId));

  const paidNum =
    paymentMethod !== 'Tunai'
      ? cartTotal
      : parseInt(amountPaidStr.replace(/\D/g, ''), 10) || 0;
  const changeAmount = Math.max(0, paidNum - cartTotal);

  const handleCheckout = async () => {
    if (checkingOutRef.current) return;
    if (!hasAllValidItems || cartTotal <= 0) {
      notify('Keranjang tidak memiliki obat aktif yang valid', 'error');
      return;
    }
    checkingOutRef.current = true;
    setCheckingOut(true);
    try {
      const finalPaid = paymentMethod !== 'Tunai' ? cartTotal : paidNum;
      const res = await createSale(cart, paymentMethod, finalPaid);
      setCart([]);
      setAmountPaidStr('');
      setCartModalOpen(false);
      setLastReceipt(res);
      notify('Transaksi berhasil disimpan', 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal memproses transaksi', 'error');
    } finally {
      checkingOutRef.current = false;
      setCheckingOut(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (
          checkingOutRef.current ||
          lastReceipt ||
          heldModalOpen ||
          !hasAllValidItems ||
          cartTotal <= 0
        ) {
          return;
        }
        const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
        if (!isDesktop && !cartModalOpen) {
          setCartModalOpen(true);
        } else if (paidNum < cartTotal) {
          notify('Masukkan uang diterima minimal sebesar total tagihan', 'error');
        } else {
          void handleCheckout();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cart,
    hasAllValidItems,
    cartModalOpen,
    heldModalOpen,
    paidNum,
    cartTotal,
    paymentMethod,
    lastReceipt,
    notify,
  ]);

  return (
    <div className={cart.length > 0 ? 'pb-24 lg:pb-0' : ''}>
      <PageHeader
        title="Kasir"
        subtitle="Pilih obat atau scan barcode, atur jumlah, lalu selesaikan pembayaran di panel transaksi."
        action={
          <button
            type="button"
            onClick={() => setHeldModalOpen(true)}
            className={filterPillClass(heldModalOpen || heldList.length > 0)}
          >
            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Tertunda ({heldList.length})</span>
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section aria-label="Katalog Obat" className="lg:col-span-7 min-w-0 space-y-3">
          <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-[0_1px_2px_rgba(20,46,39,0.04)] p-3.5 sm:p-4 space-y-3">
            <div className="relative">
              <label htmlFor="kasir-search" className="sr-only">
                Cari nama obat atau scan barcode
              </label>
              <Search
                className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#57534E]"
                aria-hidden="true"
              />
              <input
                id="kasir-search"
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && search) {
                    e.preventDefault();
                    e.stopPropagation();
                    setSearch('');
                    return;
                  }
                  if (e.key === 'Enter' && search.trim()) {
                    const q = search.trim().toLowerCase();
                    const exact = medicines.find(
                      (m) => m.barcode?.toLowerCase() === q
                    );
                    if (exact) {
                      addToCart(exact);
                      setSearch('');
                      return;
                    }
                    const liveMatches = filterAndRankMedicines(medicines, search, {
                      prioritizeSellable: true,
                    });
                    if (
                      liveMatches.length === 1 &&
                      liveMatches[0].stock > 0 &&
                      liveMatches[0].sellPrice > 0
                    ) {
                      addToCart(liveMatches[0]);
                      setSearch('');
                    }
                  }
                }}
                placeholder="Cari obat (mis. para 500) atau scan barcode lalu Enter..."
                className="w-full min-h-[44px] pl-10 pr-24 py-2.5 rounded-xl bg-white border border-[#758E80] text-sm text-[#1C1917] placeholder:text-[#57534E] focus:outline-none focus:ring-2 focus:ring-[#15803D]"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#57534E] hover:text-[#1C1917] hover:bg-[#EEF3EF] transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => searchInputRef.current?.focus()}
                  title="Fokuskan pencarian atau scanner barcode (F2)"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-[#166534] hover:bg-[#EEF3EF] transition-colors flex items-center gap-1"
                >
                  <span>Scan</span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[#EEF3EF] border border-[#CBD7D0] text-[11px] font-bold text-[#142E27]">
                    F2
                  </kbd>
                </button>
              )}
            </div>

            {availableCategories.length > 2 && (
              <div
                className="flex items-center gap-2 overflow-x-auto pb-0.5"
                role="group"
                aria-label="Filter kategori obat"
              >
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selectedCategory === cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={filterPillClass(selectedCategory === cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-xs text-[#57534E]">
              <span className="font-medium tabular-nums">
                {filteredMeds.length} produk ditampilkan
              </span>
              <span>Harga per satuan jual</span>
            </div>
          </div>

          <div className="space-y-2">
            {filteredMeds.length === 0 ? (
              <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] py-10 px-4 text-center space-y-3">
                <p className="text-sm font-semibold text-[#1C1917]">
                  {medicines.length === 0
                    ? 'Belum ada data obat tersimpan.'
                    : 'Tidak ada obat yang cocok dengan pencarian atau kategori ini.'}
                </p>
                {(search || selectedCategory !== 'Semua') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setSelectedCategory('Semua');
                      searchInputRef.current?.focus();
                    }}
                    className={filterPillClass(false)}
                  >
                    Reset Pencarian &amp; Filter
                  </button>
                )}
              </div>
            ) : (
              kasirPager.visibleItems.map((m) => {
                const inCart = cartQtyById.get(m.id) || 0;
                const unavailable = m.stock <= 0 || m.sellPrice <= 0;
                return (
                  <div
                    key={m.id}
                    className={`cv-card rounded-2xl border p-3.5 sm:px-4 shadow-[0_1px_2px_rgba(20,46,39,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      inCart > 0
                        ? 'bg-[#ECFDF3] border-[#15803D]'
                        : 'bg-[#FAF8F4] border-[#CBD7D0]'
                    } ${unavailable ? 'opacity-70' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-sm text-[#1C1917] leading-snug">
                          {m.name}
                        </p>
                        {inCart > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-[#15803D] text-white text-xs font-bold tabular-nums shrink-0">
                            {inCart}x di keranjang
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#57534E] mt-0.5">
                        {m.category}
                        {m.medicineType ? ` • ${m.medicineType}` : ''} • {m.unit}
                      </p>
                      {m.wholesalePrice > 0 && (
                        <p className="text-xs text-[#57534E] tabular-nums mt-0.5">
                          Grosir: {formatIDR(m.wholesalePrice)} / {m.unit}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#DCE5DF]">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <StockPill stock={m.stock} />
                        <p
                          className={`font-bold text-sm tabular-nums ${
                            m.sellPrice > 0 ? 'text-[#166534]' : 'text-[#991B1B]'
                          }`}
                        >
                          {m.sellPrice > 0 ? formatIDR(m.sellPrice) : 'Belum ada harga'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={unavailable}
                        onClick={() => addToCart(m)}
                        aria-label={`Tambah ${m.name} ke keranjang`}
                        className={`min-h-[44px] min-w-[104px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 ${
                          unavailable
                            ? 'bg-[#EEF3EF] border-[#CBD7D0] text-[#57534E]'
                            : inCart > 0
                            ? 'bg-[#15803D] hover:bg-[#166534] border-[#15803D] text-white'
                            : 'bg-white hover:bg-[#EEF3EF] border-[#758E80] text-[#1C1917]'
                        }`}
                      >
                        <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{unavailable ? 'Habis' : 'Tambah'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}

            <ListPaginationFooter
              shown={kasirPager.shownCount}
              total={kasirPager.total}
              remaining={kasirPager.remaining}
              step={kasirPager.step}
              itemLabel="obat"
              onLoadMore={kasirPager.loadMore}
              sentinelRef={kasirPager.sentinelRef}
              className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0]"
            />
          </div>
        </section>

        <aside
          aria-label="Ringkasan Transaksi Aktif"
          className="hidden lg:flex lg:flex-col lg:col-span-5 sticky lg:top-20 xl:top-3 lg:max-h-[calc(100dvh-6.25rem)] xl:max-h-[calc(100dvh-1.5rem)] rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-[0_1px_3px_rgba(20,46,39,0.06)] overflow-hidden"
        >
          <CartPanelContent
            cart={cart}
            medById={medById}
            cartItemCount={cartItemCount}
            cartTotal={cartTotal}
            paymentMethod={paymentMethod}
            amountPaidStr={amountPaidStr}
            paidNum={paidNum}
            changeAmount={changeAmount}
            checkingOut={checkingOut}
            hasAllValidItems={hasAllValidItems}
            paidInputId="kasir-paid-desktop"
            isModal={false}
            onClearCart={() => setCart([])}
            onHoldCart={handleHoldCart}
            onUpdateQty={updateQty}
            onRemoveItem={removeFromCart}
            onToggleWholesale={toggleWholesale}
            onChangePaymentMethod={setPaymentMethod}
            onChangeAmountPaid={setAmountPaidStr}
            onCheckout={() => void handleCheckout()}
          />
        </aside>
      </div>

      {cart.length > 0 && !cartModalOpen && (
        <div className="no-print lg:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-20 pointer-events-none flex justify-center">
          <button
            type="button"
            onClick={() => setCartModalOpen(true)}
            aria-label={`Buka keranjang, ${cartItemCount} item, total ${formatIDR(cartTotal)}`}
            className="pointer-events-auto pill-pop group w-full max-w-[460px] rounded-[18px] p-1.5 pl-3 bg-[#142E27] hover:bg-[#1A3B32] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08),0_14px_30px_-6px_rgba(20,46,39,0.45)] flex items-center justify-between gap-3 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F4EF]"
          >
            <span className="flex items-center gap-3 min-w-0 text-left py-0.5">
              <span className="w-8 h-8 rounded-[11px] bg-[#86EFAC] text-[#142E27] text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0">
                {cartItemCount}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-white truncate leading-tight">
                  {cartSummary}
                </span>
                <span className="block text-xs font-extrabold text-[#86EFAC] tabular-nums leading-tight mt-0.5">
                  {formatIDR(cartTotal)}
                </span>
              </span>
            </span>
            <span className="min-h-[44px] px-4 py-2 rounded-[12px] bg-[#15803D] group-hover:bg-[#166534] text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition-colors duration-150">
              <span>Bayar</span>
            </span>
          </button>
        </div>
      )}

      {cartModalOpen && cart.length > 0 && createPortal(
        <div
          id="kasir-cart"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kasir-cart-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartModalOpen(false);
          }}
          className="no-print lg:hidden fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
            <CartPanelContent
              cart={cart}
              medById={medById}
              cartItemCount={cartItemCount}
              cartTotal={cartTotal}
              paymentMethod={paymentMethod}
              amountPaidStr={amountPaidStr}
              paidNum={paidNum}
              changeAmount={changeAmount}
              checkingOut={checkingOut}
              hasAllValidItems={hasAllValidItems}
              paidInputId="kasir-paid-mobile"
              isModal
              onCloseModal={() => setCartModalOpen(false)}
              onClearCart={() => setCart([])}
              onHoldCart={handleHoldCart}
              onUpdateQty={updateQty}
              onRemoveItem={removeFromCart}
              onToggleWholesale={toggleWholesale}
              onChangePaymentMethod={setPaymentMethod}
              onChangeAmountPaid={setAmountPaidStr}
              onCheckout={() => void handleCheckout()}
            />
          </div>
        </div>,
        document.body
      )}

      {heldModalOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="kasir-held-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHeldModalOpen(false);
          }}
          className="no-print fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#CBD7D0] flex items-center justify-between gap-2">
              <div>
                <h3 id="kasir-held-title" className="font-bold text-base text-[#142E27]">
                  Transaksi Tertunda ({heldList.length})
                </h3>
                <p className="text-xs text-[#57534E]">
                  Antrean tersimpan lokal sementara di perangkat ini
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHeldModalOpen(false)}
                aria-label="Tutup daftar transaksi tertunda"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#1C1917] hover:bg-[#EEF3EF]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
              {heldList.length === 0 ? (
                <div className="py-8 px-4 text-center rounded-2xl border border-dashed border-[#CBD7D0] bg-[#F3F5F2]/70 space-y-1.5">
                  <p className="text-sm font-semibold text-[#1C1917]">
                    Belum ada transaksi tertunda
                  </p>
                  <p className="text-xs text-[#57534E]">
                    Gunakan tombol <strong>Tunda</strong> di panel keranjang saat pelanggan perlu menunggu.
                  </p>
                </div>
              ) : (
                heldList.map((entry) => {
                  const totalEstimate = entry.items.reduce((acc, item) => {
                    const med = medById.get(item.medicineId);
                    if (!med) return acc;
                    const price =
                      item.useWholesale && med.wholesalePrice > 0
                        ? med.wholesalePrice
                        : med.sellPrice;
                    return acc + price * item.qty;
                  }, 0);
                  const totalQty = entry.items.reduce((acc, item) => acc + item.qty, 0);

                  return (
                    <div
                      key={entry.id}
                      className="p-3.5 rounded-xl bg-[#F3F5F2] border border-[#D4DFD9] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#1C1917] truncate">
                          {entry.label}
                        </p>
                        <p className="text-xs text-[#57534E] tabular-nums mt-0.5">
                          {entry.items.length} jenis • {totalQty} satuan • {formatIDR(totalEstimate)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteHeld(entry.id)}
                          aria-label={`Hapus draft ${entry.label}`}
                          className="min-w-[44px] min-h-[44px] px-3 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] text-xs font-bold hover:bg-[#FEE2E2] transition-colors"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResumeHeld(entry.id)}
                          className="min-h-[44px] px-3.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold transition-colors"
                        >
                          Muat ke Kasir
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {lastReceipt && (
        <ReceiptModal
          sale={lastReceipt.sale}
          items={lastReceipt.items}
          justPaid
          onClose={() => setLastReceipt(null)}
        />
      )}
    </div>
  );
};
