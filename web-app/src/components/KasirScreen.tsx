import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { useFeedback, useEscapeLayer } from './Feedback';
import { useProgressiveList, ListPaginationFooter } from './ProgressiveList';
import {
  Medicine,
  Sale,
  SaleItem,
  formatIDR,
  formatCompactIDR,
  formatThousandID,
  cleanNumericDigits,
  filterAndRankMedicines,
} from '../types';
import { PageHeader, StockPill, ReceiptModal } from './ScreenShared';
import { Search, CheckCircle2, X } from 'lucide-react';

export const KasirScreen: React.FC = () => {
  const { medicines, createSale } = useStore();
  const { notify } = useFeedback();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [cart, setCart] = useState<
    Array<{ medicineId: number; qty: number; useWholesale: boolean }>
  >([]);
  const [cartModalOpen, setCartModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'Tunai' | 'QRIS' | 'Transfer'>(
    'Tunai'
  );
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

  const filteredMeds = useMemo(
    () =>
      filterAndRankMedicines(medicines, deferredSearch, {
        prioritizeSellable: true,
      }),
    [medicines, deferredSearch]
  );

  const kasirPager = useProgressiveList(filteredMeds, {
    initial: 60,
    step: 60,
    resetKey: deferredSearch.trim().toLowerCase(),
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

  useEscapeLayer(cartModalOpen, () => setCartModalOpen(false));

  const addToCart = (m: Medicine) => {
    if (m.stock <= 0) return;
    if (m.sellPrice <= 0) {
      notify(`Harga jual ${m.name} belum diatur`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.medicineId === m.id);
      if (existing) {
        if (existing.qty >= m.stock) return prev;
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

  const toggleWholesale = (medId: number) => {
    setCart((prev) =>
      prev.map((c) =>
        c.medicineId === medId ? { ...c, useWholesale: !c.useWholesale } : c
      )
    );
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
      if (e.key === 'F9') {
        e.preventDefault();
        if (checkingOutRef.current || lastReceipt || !hasAllValidItems || cartTotal <= 0) return;
        if (!cartModalOpen) {
          setCartModalOpen(true);
        } else if (paidNum >= cartTotal) {
          void handleCheckout();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart, hasAllValidItems, cartModalOpen, paidNum, cartTotal, paymentMethod, lastReceipt]);

  return (
    <div className={cart.length > 0 ? 'pb-24' : ''}>
      <PageHeader
        title="Kasir"
        subtitle="Klik obat untuk masuk ke keranjang, lalu buka keranjang untuk pembayaran & cetak struk"
      />

      <div className="min-w-0 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-[#57534E]" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Cari obat atau scan barcode"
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
            className="w-full min-h-[44px] pl-10 pr-12 py-2.5 rounded-2xl bg-[#FAF8F4] border border-[#B7D6C3] text-sm text-[#1C1917] placeholder:text-[#57534E] focus:outline-none focus:ring-2 focus:ring-[#15803D]"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                searchInputRef.current?.focus();
              }}
              aria-label="Hapus pencarian"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-[#57534E] hover:text-[#1C1917] hover:bg-[#DCEBE2]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredMeds.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] py-10 px-4 text-center text-sm text-[#57534E]">
              Obat tidak ditemukan.
            </div>
          ) : (
            kasirPager.visibleItems.map((m) => {
              const inCart = cartQtyById.get(m.id) || 0;
              const unavailable = m.stock <= 0 || m.sellPrice <= 0;
              return (
                <button
                  type="button"
                  key={m.id}
                  disabled={unavailable}
                  onClick={() => addToCart(m)}
                  className={`cv-card text-left p-4 rounded-2xl transition flex flex-col justify-between border shadow-xs ${
                    inCart > 0
                      ? 'bg-[#DCFCE7] border-[#15803D]'
                      : 'bg-[#E8F2EC] border-[#B7D6C3] hover:border-[#15803D]'
                  } ${unavailable ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-sm text-[#1C1917]">{m.name}</p>
                      {inCart > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#15803D] text-white text-xs font-bold shrink-0">
                          {inCart}x
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#57534E] mt-0.5">
                      {m.category}
                      {m.medicineType ? ` • ${m.medicineType}` : ''} • {m.unit}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-[#B7D6C3]">
                    <div className="min-w-0 flex-1">
                      <p className={`font-extrabold text-sm ${m.sellPrice > 0 ? 'text-[#166534]' : 'text-[#BA1A1A]'}`}>
                        {m.sellPrice > 0 ? formatIDR(m.sellPrice) : 'Belum ada harga'}
                      </p>
                      {m.wholesalePrice > 0 && (
                        <p className="text-[11px] text-[#57534E]">
                          Grosir: {formatIDR(m.wholesalePrice)}
                        </p>
                      )}
                    </div>
                    <StockPill stock={m.stock} />
                  </div>
                </button>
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
            className="sm:col-span-2 lg:col-span-3 rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3]"
          />
        </div>
      </div>

      {cart.length > 0 && !cartModalOpen && (
        <div className="no-print fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 xl:left-[17.5rem] xl:right-4 z-20 pointer-events-none flex justify-center">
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
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-bold">
                F9
              </kbd>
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
          className="no-print fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#E8F2EC] border border-[#B7D6C3] shadow-2xl p-4 sm:p-5 max-h-[92dvh] overflow-y-auto overscroll-contain space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 id="kasir-cart-title" className="font-extrabold text-base text-[#1C1917]">
                Keranjang ({cartItemCount} item)
              </h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="min-h-[44px] px-2.5 text-xs text-[#BA1A1A] font-bold hover:underline"
                >
                  Kosongkan
                </button>
                <button
                  type="button"
                  onClick={() => setCartModalOpen(false)}
                  aria-label="Tutup keranjang"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#1C1917] hover:bg-[#DCEBE2]"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-72 overflow-y-auto overscroll-contain pr-1">
              {cart.map((c) => {
                const m = medById.get(c.medicineId);
                if (!m) return null;
                const unitPrice =
                  c.useWholesale && m.wholesalePrice > 0
                    ? m.wholesalePrice
                    : m.sellPrice;
                return (
                  <div
                    key={c.medicineId}
                    className="p-3 rounded-2xl bg-[#DCEBE2] border border-[#B7D6C3] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-[#1C1917]">{m.name}</p>
                        <p className="text-xs text-[#57534E]">
                          {formatIDR(unitPrice)} / {m.unit}
                        </p>
                      </div>
                      <p className="font-extrabold text-sm text-[#1C1917]">
                        {formatIDR(unitPrice * c.qty)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      {m.wholesalePrice > 0 ? (
                        <div className="flex gap-1.5 text-xs font-bold">
                          <button
                            type="button"
                            onClick={() => c.useWholesale && toggleWholesale(m.id)}
                            className={`min-h-[44px] px-3 rounded-xl border ${
                              !c.useWholesale
                                ? 'bg-[#15803D] border-[#15803D] text-white'
                                : 'bg-[#FAF8F4] border-[#B7D6C3] text-[#1C1917]'
                            }`}
                          >
                            Ecer
                          </button>
                          <button
                            type="button"
                            onClick={() => !c.useWholesale && toggleWholesale(m.id)}
                            className={`min-h-[44px] px-3 rounded-xl border ${
                              c.useWholesale
                                ? 'bg-[#15803D] border-[#15803D] text-white'
                                : 'bg-[#FAF8F4] border-[#B7D6C3] text-[#1C1917]'
                            }`}
                          >
                            Grosir
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#57534E]">Harga Ecer</span>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateQty(m.id, c.qty - 1)}
                          aria-label={`Kurangi jumlah ${m.name}`}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#FAF8F4] hover:bg-white border border-[#B7D6C3] font-bold text-[#1C1917]"
                        >
                          -
                        </button>
                        <span className="font-bold text-sm w-6 text-center text-[#1C1917]">
                          {c.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(m.id, c.qty + 1)}
                          aria-label={`Tambah jumlah ${m.name}`}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-[#FAF8F4] hover:bg-white border border-[#B7D6C3] font-bold text-[#1C1917]"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-[#B7D6C3] pt-4 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-sm font-bold text-[#57534E]">Total Tagihan</span>
                <span className="text-2xl font-extrabold text-[#166534]">
                  {formatIDR(cartTotal)}
                </span>
              </div>

              <div>
                <p className="block text-xs font-bold text-[#57534E] mb-1.5">
                  Metode Pembayaran
                </p>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="Metode pembayaran">
                  {(['Tunai', 'QRIS', 'Transfer'] as const).map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      onClick={() => setPaymentMethod(pm)}
                      className={`min-h-[44px] py-2 rounded-xl border text-xs font-bold transition ${
                        paymentMethod === pm
                          ? 'bg-[#15803D] border-[#15803D] text-white'
                          : 'bg-[#DCEBE2] border-[#B7D6C3] text-[#1C1917] hover:bg-[#D0E3D8]'
                      }`}
                    >
                      {pm}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod === 'Tunai' && (
                <div>
                  <label htmlFor="kasir-paid" className="block text-xs font-bold text-[#57534E] mb-1">
                    Uang Diterima (Rp)
                  </label>
                  <input
                    id="kasir-paid"
                    type="text"
                    inputMode="numeric"
                    value={formatThousandID(amountPaidStr)}
                    onChange={(e) => setAmountPaidStr(cleanNumericDigits(e.target.value))}
                    placeholder={formatThousandID(String(cartTotal))}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F4] border border-[#B7D6C3] font-bold text-sm text-[#1C1917] placeholder:text-[#57534E]"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[cartTotal, 20000, 50000, 100000]
                      .filter((v, i, a) => v > 0 && a.indexOf(v) === i)
                      .map((nom) => (
                        <button
                          key={nom}
                          type="button"
                          onClick={() => setAmountPaidStr(String(nom))}
                          className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#DCEBE2] border border-[#B7D6C3] text-xs font-bold text-[#1C1917] hover:bg-[#15803D] hover:text-white transition"
                        >
                          {nom === cartTotal ? 'Uang Pas' : formatCompactIDR(nom)}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="flex justify-between text-sm font-bold pt-1">
                <span className="text-[#1C1917]">Kembalian</span>
                <span className="text-[#166534]">
                  {formatIDR(changeAmount)}
                </span>
              </div>

              <button
                type="button"
                disabled={checkingOut || !hasAllValidItems || cartTotal <= 0 || paidNum < cartTotal}
                onClick={() => void handleCheckout()}
                className="w-full min-h-[48px] py-3.5 rounded-2xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white font-extrabold text-sm flex items-center justify-center gap-2 transition"
              >
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />{' '}
                {checkingOut ? 'Memproses...' : 'Bayar & Cetak Struk'}
                <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-bold">
                  F9
                </kbd>
              </button>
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
