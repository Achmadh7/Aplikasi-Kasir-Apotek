import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeLayer } from './Feedback';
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

export const ACTIVE_PILL_CLS = 'bg-[#15803D] text-white border-[#15803D]';
export const INACTIVE_PILL_CLS =
  'bg-white text-[#1C1917] border-[#758E80] hover:border-[#15803D] hover:bg-[#EEF3EF]';

export function filterPillClass(isActive: boolean): string {
  return `min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
    isActive ? ACTIVE_PILL_CLS : INACTIVE_PILL_CLS
  }`;
}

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
  <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] shadow-[0_1px_2px_rgba(20,46,39,0.04)] p-4 mb-5 flex flex-wrap items-center justify-between gap-3">
    <div className="min-w-0">
      <h1 className="hdr-slideup text-lg sm:text-xl font-bold tracking-tight text-[#142E27]">{title}</h1>
      {subtitle && (
        <p className="text-xs text-[#57534E] mt-0.5">{subtitle}</p>
      )}
    </div>
    {action && <div className="flex items-center gap-2 flex-wrap">{action}</div>}
  </div>
);

export const StockPill: React.FC<{ stock: number }> = ({ stock }) => {
  const label = stockLabel(stock);
  const tone =
    label === 'Aman'
      ? { wrap: 'bg-[#ECFDF3] border-[#B7D6C3] text-[#166534]', dot: 'bg-[#15803D]' }
      : label === 'Sedang'
      ? { wrap: 'bg-[#EFF6FF] border-[#BAE6FD] text-[#075985]', dot: 'bg-[#0369A1]' }
      : label === 'Rendah'
      ? { wrap: 'bg-[#FEF3C7] border-[#FCD34D] text-[#92400E]', dot: 'bg-[#B45309]' }
      : { wrap: 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]', dot: 'bg-[#BA1A1A]' };
  return (
    <span
      className={`inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg border text-xs font-semibold leading-none tabular-nums ${tone.wrap}`}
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

  useEscapeLayer(true, onClose);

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
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="receipt-backdrop fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
    >
      <style>{`@media print { @page { size: ${paperWidth}mm auto; margin: 0; } }`}</style>
      <div className="max-w-sm w-full">
        {justPaid && (
          <div
            aria-hidden="true"
            className="no-print mx-6 h-2.5 rounded-full bg-[#142E27] border border-white/10 shadow-inner"
          />
        )}
        <div
          className={`bg-white text-black rounded-3xl w-full shadow-2xl max-h-[90dvh] overflow-y-auto ${
            justPaid ? 'receipt-unroll -mt-1.5 border border-[#B7D6C3]' : 'receipt-modal-in'
          }`}
        >
          {justPaid && (
            <div
              role="status"
              aria-live="polite"
              className="no-print receipt-banner-in bg-[#DCFCE7] border-b border-[#B7D6C3] px-5 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="receipt-check-pop w-8 h-8 rounded-xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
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
                  <p className="text-[11px] font-bold text-[#166534] leading-tight">
                    Transaksi Lunas
                  </p>
                  <p className="text-base font-extrabold text-[#142E27] tabular-nums leading-tight truncate">
                    {paidHighlight}
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-white/85 text-xs font-bold text-[#166534] shrink-0">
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

            <div className="no-print mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-gray-600">Ukuran Kertas:</span>
                <div className="flex rounded-lg bg-gray-100 p-0.5 font-bold">
                  <button
                    type="button"
                    onClick={() => selectPaper('58')}
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-md ${
                      paperWidth === '58'
                        ? 'bg-[#15803D] text-white'
                        : 'text-gray-700'
                    }`}
                  >
                    58mm
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPaper('80')}
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-md ${
                      paperWidth === '80'
                        ? 'bg-[#15803D] text-white'
                        : 'text-gray-700'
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
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] active:scale-[0.97] text-white font-bold text-sm flex items-center justify-center gap-2 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" /> Cetak Struk
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 active:scale-[0.97] text-gray-800 font-bold text-sm transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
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
