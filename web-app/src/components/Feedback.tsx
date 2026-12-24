import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, RefreshCw, X, XCircle } from 'lucide-react';
import { ModalShell, useEscapeLayer, useExitPresence } from './ScreenShared';

export { useEscapeLayer, useExitPresence };

export type ToastType = 'info' | 'success' | 'warning' | 'error' | 'loading';

export interface NotifyOptions {
  key?: string;
  detail?: string;
  duration?: number | null;
}

interface ToastItem {
  id: string;
  message: string;
  detail?: string;
  type: ToastType;
  leaving?: boolean;
}

interface ConfirmState {
  title: string;
  message: string;
  danger?: boolean;
  confirmLabel?: string;
  onConfirm: () => void;
}

interface FeedbackContextValue {
  notify: (message: string, type?: ToastType, options?: NotifyOptions) => void;
  dismissByKey: (key: string) => void;
  askConfirm: (
    message: string,
    onConfirm: () => void,
    options?: { title?: string; danger?: boolean; confirmLabel?: string }
  ) => void;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

const TOAST_TONES: Record<ToastType, string> = {
  success: 'bg-[#10B981]/[0.14] text-[#047857]',
  loading: 'bg-[#007AFF]/[0.12] text-[#0369A1]',
  warning: 'bg-[#F59E0B]/[0.16] text-[#92400E]',
  error: 'bg-[#EF4444]/[0.14] text-[#991B1B]',
  info: 'bg-[#0F172A]/[0.07] text-[#334155]',
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const timersRef = useRef<Map<string, number>>(new Map());
  const leaveTimersRef = useRef<Map<string, number>>(new Map());
  const seqRef = useRef(0);

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
    const leaving = leaveTimersRef.current.get(id);
    if (leaving !== undefined) {
      window.clearTimeout(leaving);
      leaveTimersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearTimer(id);
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
      const rmTimer = window.setTimeout(
        () => {
          leaveTimersRef.current.delete(id);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        },
        prefersReduced ? 110 : 190
      );
      leaveTimersRef.current.set(id, rmTimer);
    },
    [clearTimer]
  );

  const notify = useCallback(
    (message: string, type: ToastType = 'info', options?: NotifyOptions) => {
      const id = options?.key || `toast-${++seqRef.current}`;
      clearTimer(id);
      setToasts((prev) => {
        const nextItem: ToastItem = { id, message, detail: options?.detail, type, leaving: false };
        const filtered = prev.filter((t) => t.id !== id);
        const combined = [...filtered, nextItem];
        if (combined.length > 3) {
          for (const dropped of combined.slice(0, combined.length - 3)) {
            clearTimer(dropped.id);
          }
          return combined.slice(-3);
        }
        return combined;
      });
      const duration = options?.duration === undefined ? 3500 : options.duration;
      if (duration !== null && duration > 0) {
        const timer = window.setTimeout(() => {
          timersRef.current.delete(id);
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }
    },
    [clearTimer, dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    const leaveTimers = leaveTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
      leaveTimers.forEach((t) => window.clearTimeout(t));
      leaveTimers.clear();
    };
  }, []);

  const askConfirm = useCallback(
    (
      message: string,
      onConfirm: () => void,
      options?: { title?: string; danger?: boolean; confirmLabel?: string }
    ) => {
      setConfirmState({
        title: options?.title || 'Konfirmasi',
        message,
        danger: options?.danger,
        confirmLabel: options?.confirmLabel || 'Ya, Lanjutkan',
        onConfirm,
      });
    },
    []
  );

  return (
    <FeedbackContext.Provider value={{ notify, dismissByKey: dismissToast, askConfirm }}>
      {children}

      <div className="no-print fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] xl:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:w-[364px] max-w-full z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => {
          const iconTone = TOAST_TONES[t.type];
          const Icon =
            t.type === 'error'
              ? XCircle
              : t.type === 'warning'
              ? AlertTriangle
              : t.type === 'success'
              ? CheckCircle2
              : t.type === 'loading'
              ? RefreshCw
              : Info;
          return (
            <div
              key={t.id}
              data-leaving={t.leaving ? 'true' : undefined}
              role={t.type === 'error' ? 'alert' : 'status'}
              aria-live={t.type === 'error' ? 'assertive' : 'polite'}
              aria-atomic="true"
              className="toast-motion pointer-events-auto liquid-glass-strong rounded-[22px] px-3.5 py-2.5 flex items-center gap-3"
            >
              <span
                className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${iconTone}`}
                aria-hidden="true"
              >
                <Icon className={`w-4 h-4 ${t.type === 'loading' ? 'animate-spin' : ''}`} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-bold leading-snug text-[#0F172A] break-words">
                  {t.message}
                </p>
                {t.detail && (
                  <p className="text-xs text-[#64748B] leading-snug mt-0.5 break-words">
                    {t.detail}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="btn-press min-w-[40px] min-h-[40px] -mr-1 flex items-center justify-center rounded-full text-[#64748B] hover:text-[#0F172A] hover:bg-[#0F172A]/[0.06] shrink-0"
                aria-label="Tutup notifikasi"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      <ModalShell
        open={Boolean(confirmState)}
        onClose={() => setConfirmState(null)}
        ariaLabelledBy="confirm-modal-title"
        maxWidthClass="max-w-sm"
        zIndexClass="z-[60]"
        panelClassName="p-6 space-y-5"
      >
        {confirmState && (
          <>
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  confirmState.danger
                    ? 'bg-[#EF4444]/[0.13] text-[#DC2626]'
                    : 'bg-[#10B981]/[0.13] text-[#059669]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="confirm-modal-title" className="font-display font-bold text-[#0F172A] text-lg">
                  {confirmState.title}
                </h2>
                <p className="text-sm text-[#475569] mt-1 leading-relaxed">{confirmState.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="btn-press coui-btn-soft min-h-[44px] px-5 py-2 rounded-full text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmState.onConfirm;
                  setConfirmState(null);
                  fn();
                }}
                className={`btn-press min-h-[44px] px-5 py-2 rounded-full text-sm font-bold text-white shadow-md ${
                  confirmState.danger
                    ? 'bg-gradient-to-b from-[#EF4444] to-[#DC2626] hover:from-[#DC2626] hover:to-[#B91C1C]'
                    : 'coui-btn-primary'
                }`}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </>
        )}
      </ModalShell>
    </FeedbackContext.Provider>
  );
};

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used within FeedbackProvider');
  return ctx;
}
