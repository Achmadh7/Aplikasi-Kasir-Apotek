import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Sale,
  SaleItem,
  formatIDR,
  stockLabel,
  jakartaDayStartMillis,
  dayKeyID,
  formatDateTimeID,
} from '../types';
import { Printer } from 'lucide-react';

interface EscapeEntry {
  id: number;
  handler: () => void;
}
const escapeStack: EscapeEntry[] = [];
let nextEscapeId = 1;
let escapeListenerCount = 0;

function onGlobalEscapeKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented || escapeStack.length === 0) return;
  const top = escapeStack[escapeStack.length - 1];
  e.preventDefault();
  top.handler();
}

export function useEscapeLayer(active: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const id = nextEscapeId++;
    escapeStack.push({ id, handler: () => onCloseRef.current() });
    if (escapeListenerCount === 0) {
      window.addEventListener('keydown', onGlobalEscapeKeyDown);
    }
    escapeListenerCount++;
    return () => {
      const idx = escapeStack.findIndex((x) => x.id === id);
      if (idx >= 0) escapeStack.splice(idx, 1);
      escapeListenerCount--;
      if (escapeListenerCount === 0) {
        window.removeEventListener('keydown', onGlobalEscapeKeyDown);
      }
    };
  }, [active]);
}

const ACTIVE_PILL_CLS =
  'bg-gradient-to-b from-[#10B981] to-[#059669] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34),0_6px_16px_-5px_rgba(5,150,105,0.45)] border-transparent';
const INACTIVE_PILL_CLS =
  'coui-btn-soft text-[#334155] hover:text-[#0F172A]';

export function filterPillClass(isActive: boolean): string {
  return `btn-press min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-semibold whitespace-nowrap ${
    isActive ? ACTIVE_PILL_CLS : INACTIVE_PILL_CLS
  }`;
}

/** Tracks delayed unmount state so CSS exit transitions can play without delaying re-entry. */
export function useExitPresence(open: boolean, exitMs = 150) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }

    if (!mounted) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(
      () => {
        closeTimerRef.current = null;
        setClosing(false);
        setMounted(false);
      },
      prefersReduced ? 110 : exitMs
    );

    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, mounted, exitMs]);

  return { mounted, closing };
}

export const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
  panelClassName?: string;
  children: React.ReactNode;
}> = ({
  open,
  onClose,
  ariaLabelledBy,
  ariaLabel,
  maxWidthClass = 'max-w-lg',
  zIndexClass = 'z-50',
  panelClassName = '',
  children,
}) => {
  const { mounted, closing } = useExitPresence(open, 200);
  const lastChildrenRef = useRef<React.ReactNode>(children);

  if (open) {
    lastChildrenRef.current = children;
  }

  useEscapeLayer(open && !closing, onClose);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabel}
      aria-hidden={closing || undefined}
      data-closing={closing ? 'true' : undefined}
      onClick={(e) => {
        if (!closing && e.target === e.currentTarget) onClose();
      }}
      className={`no-print modal-backdrop fixed inset-0 ${zIndexClass} bg-[#0F172A]/35 backdrop-blur-sm flex items-center justify-center p-4 ${
        closing ? 'pointer-events-none' : ''
      }`}
    >
      <div
        className={`modal-panel ${maxWidthClass} w-full liquid-glass-strong rounded-[28px] shadow-[0_28px_60px_-14px_rgba(15,23,42,0.28)] ${panelClassName}`}
      >
        {open ? children : lastChildrenRef.current}
      </div>
    </div>,
    document.body
  );
};

export function useJakartaDayKey(): string {
  const [dayKey, setDayKey] = useState(() => dayKeyID());
  useEffect(() => {
    const sync = () => {
      const next = dayKeyID();
      setDayKey((prev) => (prev === next ? prev : next));
    };
    const msUntilNextWibMidnight = Math.max(
      1000,
      jakartaDayStartMillis(1) - Date.now() + 250
    );
    const timer = window.setTimeout(sync, msUntilNextWibMidnight);
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', sync);
    };
  }, [dayKey]);
  return dayKey;
}

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="liquid-glass rounded-[24px] p-4 sm:px-5 sm:py-4 mb-5 flex flex-wrap items-center justify-between gap-3">
    <div className="min-w-0">
      <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A]">
        {title}
      </h1>
      {subtitle && (
        <p className="text-xs sm:text-[13px] text-[#64748B] mt-0.5">{subtitle}</p>
      )}
    </div>
    {action && <div className="flex items-center gap-2 flex-wrap">{action}</div>}
  </div>
);

export const StockPill: React.FC<{ stock: number }> = ({ stock }) => {
  const label = stockLabel(stock);
  const tone =
    label === 'Aman'
      ? { wrap: 'bg-[#10B981]/[0.13] text-[#047857]', dot: 'bg-[#10B981]' }
      : label === 'Sedang'
      ? { wrap: 'bg-[#007AFF]/[0.12] text-[#0369A1]', dot: 'bg-[#007AFF]' }
      : label === 'Rendah'
      ? { wrap: 'bg-[#F59E0B]/[0.15] text-[#92400E]', dot: 'bg-[#F59E0B]' }
      : { wrap: 'bg-[#EF4444]/[0.13] text-[#991B1B]', dot: 'bg-[#EF4444]' };
  return (
    <span
      className={`inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-bold leading-none tabular-nums ${tone.wrap}`}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`} aria-hidden="true" />
      Stok {stock} • {label}
    </span>
  );
};

export const ReceiptModal: React.FC<{
  sale: Sale;
  items: SaleItem[];
  onClose: () => void;
  justPaid?: boolean;
}> = ({ sale, items, onClose, justPaid = false }) => {
  const [paperWidth, setPaperWidth] = useState<'58' | '80'>(() => {
    try {
      return localStorage.getItem('apotek_receipt_paper') === '58' ? '58' : '80';
    } catch {
      return '80';
    }
  });

  const selectPaper = (w: '58' | '80') => {
    setPaperWidth(w);
    try {
      localStorage.setItem('apotek_receipt_paper', w);
    } catch {
      // ignore storage access/quota errors
    }
  };

  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    if (closeTimerRef.current !== null) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(
      () => {
        closeTimerRef.current = null;
        onCloseRef.current();
      },
      prefersReduced ? 105 : 135
    );
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  useEscapeLayer(!closing, requestClose);

  const paidHighlight =
    sale.paymentMethod === 'Tunai'
      ? sale.changeAmount > 0
        ? `Kembali ${formatIDR(sale.changeAmount)}`
        : 'Uang Pas'
      : `Lunas · ${formatIDR(sale.total)}`;

  return createPortal(
    <div
      id="receipt-print-portal"
      role="dialog"
      aria-modal="true"
      aria-label="Struk Pembayaran"
      aria-hidden={closing || undefined}
      data-closing={closing ? 'true' : undefined}
      onClick={(e) => {
        if (!closing && e.target === e.currentTarget) requestClose();
      }}
      className={`receipt-backdrop fixed inset-0 z-50 bg-[#0F172A]/45 backdrop-blur-sm flex items-center justify-center p-4 ${
        closing ? 'pointer-events-none' : ''
      }`}
    >
      <style>{`@media print { @page { size: ${paperWidth}mm auto; margin: 0; } }`}</style>
      <div className="receipt-shell max-w-sm w-full">
        {justPaid && (
          <div
            aria-hidden="true"
            className="no-print mx-6 h-2.5 rounded-full bg-[#0F172A]/75 border border-white/20 shadow-inner"
          />
        )}
        <div
          className={`bg-white text-black rounded-[28px] w-full shadow-[0_28px_60px_-14px_rgba(15,23,42,0.34)] max-h-[90dvh] overflow-y-auto ${
            justPaid ? 'receipt-unroll -mt-1.5 border border-[#0F172A]/10' : 'receipt-modal-in'
          }`}
        >
          {justPaid && (
            <div
              role="status"
              aria-live="polite"
              className="no-print receipt-banner-in bg-[#ECFDF5] border-b border-[#10B981]/20 px-5 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="receipt-check-pop w-9 h-9 rounded-2xl bg-gradient-to-b from-[#10B981] to-[#059669] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path className="receipt-check-stroke" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#047857] leading-tight">
                    Transaksi Lunas
                  </p>
                  <p className="font-display text-base font-extrabold text-[#0F172A] tabular-nums leading-tight truncate">
                    {paidHighlight}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white text-xs font-bold text-[#047857] shadow-sm shrink-0">
                {sale.paymentMethod}
              </span>
            </div>
          )}

          <div className="p-6">
            <div
              id="printable-receipt"
              data-paper={paperWidth}
              className={`font-mono space-y-2 ${
                paperWidth === '58' ? 'max-w-[220px] mx-auto text-[10px]' : 'text-xs'
              }`}
            >
              <div className="text-center border-b border-dashed border-gray-400 pb-2">
                <img
                  src="/logo-512.jpg"
                  alt="Logo Apotek Lestari"
                  width={paperWidth === '58' ? 40 : 48}
                  height={paperWidth === '58' ? 40 : 48}
                  className={`mx-auto mb-1 object-contain grayscale contrast-125 ${
                    paperWidth === '58' ? 'w-10 h-10' : 'w-12 h-12'
                  }`}
                />
                <h2
                  className={`font-extrabold tracking-wide ${
                    paperWidth === '58' ? 'text-sm' : 'text-base'
                  }`}
                >
                  APOTEK LESTARI
                </h2>
                <p className="text-[11px]">Struk Pembayaran Resmi</p>
                <p className="text-[11px]">{formatDateTimeID(sale.createdAt)} WIB</p>
                <p className="text-[11px] font-bold">{sale.invoiceNo}</p>
              </div>
              <div className="space-y-1.5 border-b border-dashed border-gray-400 pb-2">
                {items.map((it, idx) => (
                  <div key={idx}>
                    <div className="font-bold">
                      {it.medicineName}{' '}
                      {it.priceType === 'GROSIR' && (
                        <span className="text-[10px] font-normal">(GROSIR)</span>
                      )}
                    </div>
                    <div className="flex justify-between">
                      <span>
                        {it.qty} {it.unit} x {formatIDR(it.price)}
                      </span>
                      <span className="font-bold">{formatIDR(it.subtotal)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-1">
                <div
                  className={`flex justify-between font-bold ${
                    paperWidth === '58' ? 'text-xs' : 'text-sm'
                  }`}
                >
                  <span>TOTAL</span>
                  <span>{formatIDR(sale.total)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Metode Bayar</span>
                  <span>{sale.paymentMethod}</span>
                </div>
                <div className="flex justify-between">
                  <span>Dibayar</span>
                  <span>{formatIDR(sale.amountPaid)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Kembalian</span>
                  <span>{formatIDR(sale.changeAmount)}</span>
                </div>
              </div>
              <div className="text-center border-t border-dashed border-gray-400 pt-2 text-[11px]">
                Terima kasih, semoga lekas sembuh!
              </div>
            </div>

            <div className="no-print mt-5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#64748B]">Ukuran Kertas:</span>
                <div className="inline-flex rounded-full bg-[#F1F5F9] border border-[#0F172A]/[0.08] p-1 font-bold">
                  <button
                    type="button"
                    onClick={() => selectPaper('58')}
                    className={`btn-press min-h-[38px] px-4 py-1.5 rounded-full text-xs ${
                      paperWidth === '58'
                        ? 'bg-white text-[#047857] shadow-sm'
                        : 'text-[#64748B]'
                    }`}
                  >
                    58mm
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPaper('80')}
                    className={`btn-press min-h-[38px] px-4 py-1.5 rounded-full text-xs ${
                      paperWidth === '80'
                        ? 'bg-white text-[#047857] shadow-sm'
                        : 'text-[#64748B]'
                    }`}
                  >
                    80mm
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-press coui-btn-primary flex-1 min-h-[44px] py-2.5 rounded-full font-bold text-sm flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" /> Cetak Struk
                </button>
                <button
                  type="button"
                  onClick={requestClose}
                  className="btn-press coui-btn-soft min-h-[44px] px-5 py-2.5 rounded-full font-bold text-sm"
                >
                  Selesai
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
