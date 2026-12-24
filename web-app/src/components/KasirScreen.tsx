import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import {
  Medicine,
  Sale,
  SaleItem,
  CATEGORIES,
  formatIDR,
  formatCompactIDR,
  formatThousandID,
  parseThousandID,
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
import { ModalShell, PageHeader, StockPill, ReceiptModal, filterPillClass, useExitPresence } from './ScreenShared';
import { CapsuleBadge, LiquidSegmentedControl } from './CouiPrimitives';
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
      <div className="shrink-0 px-5 py-4 border-b border-[#0F172A]/[0.07] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2
            id={isModal ? 'kasir-cart-title' : undefined}
            className="font-display font-extrabold text-base text-[#0F172A] leading-tight"
          >
            {isModal ? `Keranjang (${cartItemCount} item)` : 'Keranjang Aktif'}
          </h2>
          <p className="text-xs text-[#64748B] tabular-nums mt-0.5">
            {cart.length > 0
              ? `${cart.length} jenis obat (${cartItemCount} satuan)`
              : 'Belum ada item dipilih'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              className="btn-press min-h-[38px] px-3.5 rounded-full text-xs text-[#DC2626] font-bold bg-[#EF4444]/[0.10] hover:bg-[#EF4444]/[0.16]"
            >
              Kosongkan
            </button>
          )}
          {isModal && onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              aria-label="Tutup keranjang"
              className="btn-press min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-[#0F172A]/[0.06] text-[#0F172A]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
        {cart.length === 0 ? (
          <div className="py-12 px-4 text-center rounded-[22px] border border-dashed border-[#0F172A]/12 bg-[#F4F6FA]/85 space-y-2.5">
            <ShoppingBag className="w-7 h-7 text-[#64748B] mx-auto" aria-hidden="true" />
            <p className="font-display text-sm font-bold text-[#0F172A]">Keranjang masih kosong</p>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Klik <strong>+ Tambah</strong> pada daftar obat di kiri atau scan barcode dengan tombol{' '}
              <kbd className="font-mono px-1.5 py-0.5 rounded-md bg-white border border-[#0F172A]/10 text-[11px] font-bold text-[#0F172A]">
                F2
              </kbd>
              .
            </p>
          </div>
        ) : (
          <div className="coui-list">
            {cart.map((c) => {
              const m = medById.get(c.medicineId);
              if (!m) return null;
              const unitPrice =
                c.useWholesale && m.wholesalePrice > 0 ? m.wholesalePrice : m.sellPrice;
              return (
                <div
                  key={c.medicineId}
                  className="coui-list-row p-3.5 space-y-2.5 bg-white/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm text-[#0F172A] leading-snug">{m.name}</p>
                      <p className="text-xs text-[#64748B] tabular-nums mt-0.5">
                        {formatIDR(unitPrice)} / {m.unit}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <p className="font-display font-extrabold text-sm text-[#0F172A] tabular-nums">
                        {formatIDR(unitPrice * c.qty)}
                      </p>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(m.id)}
                        aria-label={`Hapus ${m.name} dari keranjang`}
                        title={`Hapus ${m.name}`}
                        className="btn-press min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full text-[#DC2626] hover:bg-[#EF4444]/[0.12]"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {m.wholesalePrice > 0 ? (
                      <LiquidSegmentedControl
                        compact
                        ariaLabel={`Tipe harga ${m.name}`}
                        value={c.useWholesale ? 'grosir' : 'ecer'}
                        onChange={(next) => {
                          if ((next === 'grosir') !== c.useWholesale) onToggleWholesale(m.id);
                        }}
                        options={[
                          { id: 'ecer', label: 'Ecer' },
                          { id: 'grosir', label: 'Grosir' },
                        ]}
                      />
                    ) : (
                      <CapsuleBadge tone="neutral">Harga Ecer</CapsuleBadge>
                    )}

                    <div className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] p-1 border border-[#0F172A]/[0.07]">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(m.id, c.qty - 1)}
                        aria-label={`Kurangi jumlah ${m.name}`}
                        className="btn-press w-9 h-9 rounded-full bg-white hover:bg-[#F8FAFC] shadow-sm flex items-center justify-center text-[#0F172A]"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="font-bold text-sm min-w-[2.1rem] text-center text-[#0F172A] tabular-nums">
                        {c.qty}
                      </span>
                      <button
                        type="button"
                        disabled={c.qty >= m.stock}
                        onClick={() => onUpdateQty(m.id, c.qty + 1)}
                        aria-label={`Tambah jumlah ${m.name}`}
                        className="btn-press w-9 h-9 rounded-full bg-white hover:bg-[#F8FAFC] shadow-sm flex items-center justify-center text-[#0F172A] disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-[#0F172A]/[0.07] p-4 sm:p-5 space-y-3.5 bg-white/60">
        <div>
          <p className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
            Metode Pembayaran
          </p>
          <LiquidSegmentedControl
            ariaLabel="Metode pembayaran"
            value={paymentMethod}
            onChange={onChangePaymentMethod}
            className="w-full grid grid-cols-3"
            options={[
              { id: 'Tunai', label: 'Tunai' },
              { id: 'QRIS', label: 'QRIS' },
              { id: 'Transfer', label: 'Transfer' },
            ]}
          />
        </div>

        {paymentMethod === 'Tunai' && (
          <div>
            <label htmlFor={paidInputId} className="block text-xs font-bold text-[#334155] mb-1">
              Uang Diterima (Rp)
            </label>
            <input
              id={paidInputId}
              type="text"
              inputMode="numeric"
              value={formatThousandID(amountPaidStr)}
              onChange={(e) => onChangeAmountPaid(cleanNumericDigits(e.target.value))}
              placeholder={cartTotal > 0 ? formatThousandID(String(cartTotal)) : '0'}
              className="coui-input font-display font-bold text-sm"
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
                      className={`btn-press min-h-[36px] px-3 py-1 rounded-full border text-xs font-bold ${
                        paidNum === nom
                          ? 'bg-[#10B981]/[0.14] border-[#10B981]/40 text-[#047857]'
                          : 'coui-btn-soft'
                      }`}
                    >
                      {nom === cartTotal ? 'Uang Pas' : formatCompactIDR(nom)}
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        <div className="coui-card p-3.5 space-y-1.5">
          <div className="flex justify-between items-center text-xs text-[#64748B]">
            <span>Total Tagihan ({cartItemCount} satuan)</span>
            <span
              className={`font-bold tabular-nums ${
                shortAmount > 0 ? 'text-[#92400E]' : 'text-[#047857]'
              }`}
            >
              {shortAmount > 0
                ? `Kurang ${formatIDR(shortAmount)}`
                : `Kembali ${formatIDR(changeAmount)}`}
            </span>
          </div>
          <p className="font-display text-2xl font-extrabold text-[#0F172A] tabular-nums">
            {formatIDR(cartTotal)}
          </p>
        </div>

        <div className="flex items-stretch gap-2">
          <button
            type="button"
            disabled={checkingOut || cart.length === 0}
            onClick={onHoldCart}
            className="btn-press coui-btn-soft min-h-[48px] px-4 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 shrink-0"
          >
            <PauseCircle className="w-4 h-4" aria-hidden="true" />
            <span>Tunda</span>
          </button>
          <button
            type="button"
            disabled={checkingOut || !hasAllValidItems || cartTotal <= 0 || paidNum < cartTotal}
            onClick={onCheckout}
            className="btn-press coui-btn-primary flex-1 min-h-[48px] px-4 py-3 rounded-full font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-40"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {checkingOut
                ? 'Memproses...'
                : cartTotal > 0
                ? `Bayar ${formatIDR(cartTotal)}`
                : 'Bayar & Cetak Struk'}
            </span>
            <kbd className="font-mono hidden sm:inline-block px-1.5 py-0.5 rounded-md bg-white/20 text-[11px] font-bold shrink-0">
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

  const showCartBar = cart.length > 0 && !cartModalOpen;
  const cartBarPresence = useExitPresence(showCartBar, 145);
  const lastCartBarRef = useRef({ count: 0, summary: '', total: 0 });
  if (showCartBar) {
    lastCartBarRef.current = { count: cartItemCount, summary: cartSummary, total: cartTotal };
  }
  const cartBarSnapshot = showCartBar
    ? { count: cartItemCount, summary: cartSummary, total: cartTotal }
    : lastCartBarRef.current;

  const paidNum =
    paymentMethod !== 'Tunai' ? cartTotal : parseThousandID(amountPaidStr);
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
        <section aria-label="Katalog Obat" className="lg:col-span-7 min-w-0 space-y-3.5">
          <div className="coui-card p-4 space-y-3">
            <div className="flex items-center gap-2.5 rounded-full bg-white border border-[#0F172A]/[0.12] px-3.5 min-h-[46px] focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-[#10B981]/20 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)]">
              <Search className="w-4 h-4 text-[#64748B] shrink-0" aria-hidden="true" />
              <label htmlFor="kasir-search" className="sr-only">
                Cari nama obat atau scan barcode
              </label>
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
                className="flex-1 min-w-0 bg-transparent text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Hapus pencarian"
                  className="btn-press w-8 h-8 flex items-center justify-center rounded-full text-[#64748B] hover:text-[#0F172A] hover:bg-[#0F172A]/[0.06] shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => searchInputRef.current?.focus()}
                  title="Fokuskan pencarian atau scanner barcode (F2)"
                  className="btn-press px-2.5 py-1 rounded-full text-xs font-bold text-[#047857] bg-[#10B981]/[0.12] flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>Scan</span>
                  <kbd className="font-mono text-[11px]">F2</kbd>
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

            <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
              <CapsuleBadge tone="emerald">{filteredMeds.length} Obat</CapsuleBadge>
              <span>Harga per satuan jual</span>
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredMeds.length === 0 ? (
              <div className="coui-card py-12 px-4 text-center space-y-3">
                <p className="text-sm font-semibold text-[#0F172A]">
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
                    className={`cv-card coui-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-shadow ${
                      inCart > 0
                        ? 'ring-2 ring-[#10B981]/50 bg-[#ECFDF5]/85'
                        : ''
                    } ${unavailable ? 'opacity-65' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold text-sm text-[#0F172A] leading-snug">
                          {m.name}
                        </p>
                        {inCart > 0 && (
                          <CapsuleBadge tone="emerald" className="tabular-nums">
                            {inCart}x di keranjang
                          </CapsuleBadge>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        {m.category}
                        {m.medicineType ? ` • ${m.medicineType}` : ''} • {m.unit}
                      </p>
                      {m.wholesalePrice > 0 && (
                        <p className="text-xs text-[#64748B] tabular-nums mt-0.5">
                          Grosir: {formatIDR(m.wholesalePrice)} / {m.unit}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-[#0F172A]/[0.06]">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <StockPill stock={m.stock} />
                        <p
                          className={`font-display font-extrabold text-sm tabular-nums ${
                            m.sellPrice > 0 ? 'text-[#047857]' : 'text-[#DC2626]'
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
                        className={`btn-press min-h-[40px] min-w-[100px] px-4 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 ${
                          unavailable
                            ? 'bg-[#E2E8F0] text-[#64748B]'
                            : inCart > 0
                            ? 'coui-btn-primary'
                            : 'coui-btn-soft'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
              className="coui-card"
            />
          </div>
        </section>

        <aside
          aria-label="Ringkasan Transaksi Aktif"
          className="hidden lg:flex lg:flex-col lg:col-span-5 sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] rounded-[28px] liquid-glass-strong overflow-hidden"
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

      {/* Mobile Floating Cart Pill sitting cleanly ABOVE the Floating Bottom Dock */}
      {cartBarPresence.mounted && (
        <div className="no-print lg:hidden fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] inset-x-3 z-30 pointer-events-none flex justify-center">
          <button
            type="button"
            data-leaving={cartBarPresence.closing ? 'true' : undefined}
            aria-hidden={cartBarPresence.closing || undefined}
            tabIndex={cartBarPresence.closing ? -1 : undefined}
            onClick={() => {
              if (!cartBarPresence.closing) setCartModalOpen(true);
            }}
            aria-label={`Buka keranjang, ${cartBarSnapshot.count} item, total ${formatIDR(cartBarSnapshot.total)}`}
            className={`btn-press toast-motion ${
              cartBarPresence.closing ? 'pointer-events-none' : 'pointer-events-auto'
            } w-full max-w-md rounded-full p-1.5 pl-3 liquid-glass-strong ring-1 ring-[#10B981]/30 shadow-[0_18px_36px_-8px_rgba(15,23,42,0.28)] flex items-center justify-between gap-3`}
          >
            <span className="flex items-center gap-3 min-w-0 text-left py-0.5">
              <span className="w-9 h-9 rounded-full bg-gradient-to-b from-[#10B981] to-[#059669] text-white text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0">
                {cartBarSnapshot.count}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-[#0F172A] truncate leading-tight">
                  {cartBarSnapshot.summary}
                </span>
                <span className="font-display block text-xs font-extrabold text-[#047857] tabular-nums leading-tight mt-0.5">
                  {formatIDR(cartBarSnapshot.total)}
                </span>
              </span>
            </span>
            <span className="coui-btn-primary min-h-[40px] px-5 py-2 rounded-full text-xs font-extrabold flex items-center shrink-0">
              Bayar
            </span>
          </button>
        </div>
      )}

      <ModalShell
        open={cartModalOpen && cart.length > 0}
        onClose={() => setCartModalOpen(false)}
        ariaLabelledBy="kasir-cart-title"
        maxWidthClass="sm:max-w-lg"
        zIndexClass="z-50 lg:hidden"
        panelClassName="max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div id="kasir-cart" className="flex flex-col flex-1 min-h-0">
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
      </ModalShell>

      <ModalShell
        open={heldModalOpen}
        onClose={() => setHeldModalOpen(false)}
        ariaLabelledBy="kasir-held-title"
        maxWidthClass="sm:max-w-lg"
        panelClassName="max-h-[85dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#0F172A]/[0.07] flex items-center justify-between gap-2">
          <div>
            <h2 id="kasir-held-title" className="font-display font-extrabold text-base text-[#0F172A]">
              Transaksi Tertunda ({heldList.length})
            </h2>
            <p className="text-xs text-[#64748B]">
              Antrean tersimpan lokal sementara di perangkat ini
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHeldModalOpen(false)}
            aria-label="Tutup daftar transaksi tertunda"
            className="btn-press min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-[#0F172A]/[0.06] text-[#0F172A]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
          {heldList.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-[22px] border border-dashed border-[#0F172A]/12 bg-[#F4F6FA] space-y-1.5">
              <p className="text-sm font-semibold text-[#0F172A]">
                Belum ada transaksi tertunda
              </p>
              <p className="text-xs text-[#64748B]">
                Gunakan tombol <strong>Tunda</strong> di panel keranjang saat pelanggan perlu menunggu.
              </p>
            </div>
          ) : (
            <div className="coui-list">
              {heldList.map((entry) => {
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
                    className="coui-list-row p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/75"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#0F172A] truncate">
                        {entry.label}
                      </p>
                      <p className="text-xs text-[#64748B] tabular-nums mt-0.5">
                        {entry.items.length} jenis • {totalQty} satuan • {formatIDR(totalEstimate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDeleteHeld(entry.id)}
                        aria-label={`Hapus draft ${entry.label}`}
                        className="btn-press min-h-[38px] px-3.5 rounded-full bg-[#EF4444]/[0.12] text-[#DC2626] text-xs font-bold"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResumeHeld(entry.id)}
                        className="btn-press coui-btn-primary min-h-[38px] px-4 rounded-full text-xs font-bold"
                      >
                        Muat ke Kasir
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ModalShell>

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
