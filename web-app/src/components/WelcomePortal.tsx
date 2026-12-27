import React, { useEffect, useState } from 'react';
import { AuthErrorInfo, formatFullDateWIB, formatTimeWIB, getWibGreeting } from '../types';
import { useExitPresence } from './Feedback';

interface WelcomePortalProps {
  loggingIn: boolean;
  activeError: AuthErrorInfo | null;
  onGoogleLogin: () => void;
  onDismissError: () => void;
}

export const WelcomePortal: React.FC<WelcomePortalProps> = ({
  loggingIn,
  activeError,
  onGoogleLogin,
  onDismissError,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [displayError, setDisplayError] = useState<AuthErrorInfo | null>(activeError);
  const [errOpen, setErrOpen] = useState(false);
  const [alertShake, setAlertShake] = useState(false);
  const errPresence = useExitPresence(Boolean(activeError), 210);

  useEffect(() => {
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
      }
    }, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(new Date());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!activeError) {
      setErrOpen(false);
      setAlertShake(false);
      return;
    }
    setDisplayError(activeError);
    setAlertShake(false);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafInner = 0;
    const rafOuter = window.requestAnimationFrame(() => {
      rafInner = window.requestAnimationFrame(() => {
        setErrOpen(true);
        if (activeError.tone === 'error' && !prefersReduced) {
          setAlertShake(true);
        }
      });
    });

    return () => {
      window.cancelAnimationFrame(rafOuter);
      if (rafInner) window.cancelAnimationFrame(rafInner);
    };
  }, [activeError]);

  useEffect(() => {
    if (!errPresence.mounted && !activeError) {
      setDisplayError(null);
    }
  }, [errPresence.mounted, activeError]);

  const greeting = getWibGreeting(now);
  const todayWib = formatFullDateWIB(now);
  const clockWib = formatTimeWIB(now);

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-center p-4 sm:p-6 bg-[#F0F1F2]">
      <div className="relative z-10 max-w-6xl w-full mx-auto">
        <div className="bg-white border border-[#1A1A1A]/[0.07] rounded-[30px] shadow-[0_12px_32px_-10px_rgba(0,0,0,0.09)] overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Kiri: Panggung 3D Stack Hijau */}
            <section
              aria-label="Identitas dan pratinjau 3D Apotek Lestari"
              className="lg:col-span-6 bg-[#15803D] bg-[linear-gradient(135deg,#16A34A_0%,#14532D_100%)] p-7 sm:p-9 lg:p-10 flex flex-col items-center justify-between gap-7 min-h-[340px] lg:min-h-[560px]"
            >
              <div className="w-full flex items-center gap-3.5">
                <img
                  src="/logo-512.jpg"
                  alt="Logo Apotek Lestari"
                  width={46}
                  height={46}
                  {...({ fetchpriority: 'high' } as Record<string, string>)}
                  className="w-[46px] h-[46px] rounded-2xl object-cover shadow-sm ring-1 ring-white/25 shrink-0"
                />
                <div className="min-w-0 leading-tight">
                  <p className="font-display font-extrabold text-base text-white truncate">
                    Apotek Lestari
                  </p>
                  <p className="text-xs sm:text-[13px] text-white/80 truncate">
                    Sistem Kasir &amp; Inventori Obat
                  </p>
                </div>
              </div>

              <div className="login-stack-scene py-6" aria-hidden="true">
                <div className="login-stack-scale">
                  <div className="login-stack-3d">
                    <div className="login-iso-layer login-iso-back">
                      <span className="text-[13px] font-bold">EKSPOR &amp; BACKUP</span>
                      <span className="text-xs opacity-85">Excel .xlsx &amp; Backup .json</span>
                    </div>
                    <div className="login-iso-layer login-iso-mid">
                      <span className="text-[13px] font-bold">STOK &amp; FAKTUR PBF</span>
                      <span className="text-xs opacity-90">Pantau stok tipis, ED &amp; tempo</span>
                    </div>
                    <div className="login-iso-layer login-iso-front">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-extrabold text-[#15803D]">MEJA KASIR</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#EAF6EE] text-[#15803D] text-xs font-bold">
                          WIB
                        </span>
                      </div>
                      <div className="space-y-2">
                        <div className="h-3 w-3/4 rounded-full bg-[#1A1A1A]/10" />
                        <div className="h-3 w-1/2 rounded-full bg-[#16A34A]/25" />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[13px] font-bold text-[#1A1A1A]">
                        <span className="truncate">Tunai &middot; QRIS &middot; Transfer</span>
                        <span className="text-[#15803D] shrink-0">Siap</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-[13px] font-medium text-white/85 text-center max-w-sm leading-relaxed">
                Satu akun Google terdaftar untuk akses Owner atau Kasir.
              </p>
            </section>

            {/* Kanan: Panel Login Putih COUI */}
            <section
              aria-labelledby="login-heading"
              className="lg:col-span-6 bg-white p-7 sm:p-9 lg:p-10 flex flex-col justify-between gap-7"
            >
              <div
                aria-label="Tanggal dan jam operasional WIB"
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="inline-flex items-center px-4 py-2 rounded-full bg-[#F5F5F5] border border-[#1A1A1A]/[0.08] text-xs sm:text-[13px] font-semibold text-[#5E5E5E] whitespace-nowrap">
                  {todayWib}
                </span>
                <span className="inline-flex items-center px-4 py-2 rounded-full bg-[#EAF6EE] border border-[#16A34A]/25 font-mono text-xs sm:text-[13px] font-bold text-[#15803D] tabular-nums whitespace-nowrap">
                  {clockWib}
                </span>
              </div>

              <div className="space-y-5">
                <div>
                  <h1
                    id="login-heading"
                    className="font-display text-3xl sm:text-[34px] font-extrabold tracking-tight text-[#1A1A1A] leading-[1.15]"
                  >
                    {greeting}. Siap melayani transaksi.
                  </h1>
                  <p className="text-sm sm:text-[15px] text-[#5E5E5E] leading-relaxed mt-3">
                    Catat penjualan kasir, pantau sisa stok dan ED, hingga kelola faktur PBF dalam satu layar.
                  </p>
                </div>

                {errPresence.mounted && displayError && (
                  <div
                    className="vl-err-slot"
                    data-open={errOpen && !errPresence.closing ? 'true' : 'false'}
                    aria-hidden={errPresence.closing || undefined}
                  >
                    <div className="vl-err-slot-inner">
                      <div
                        role="alert"
                        aria-live="assertive"
                        className={`vl-error-banner rounded-2xl border px-3.5 py-2.5 flex items-start justify-between gap-2.5 ${
                          displayError.tone === 'warning'
                            ? 'border-[#FFCC80] bg-[#FAE7D6] text-[#8F4100]'
                            : 'border-[#F2B8B3] bg-[#FBEAE8] text-[#B7271D]'
                        }`}
                        data-tone={displayError.tone}
                        data-shake={alertShake ? 'true' : 'false'}
                        onAnimationEnd={() => setAlertShake(false)}
                      >
                        <div className="min-w-0">
                          <strong className="block text-xs font-bold leading-tight">
                            {displayError.title}
                          </strong>
                          <span className="block text-xs leading-relaxed mt-0.5 break-words">
                            {displayError.message}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={onDismissError}
                          aria-label="Tutup pesan"
                          tabIndex={errPresence.closing ? -1 : 0}
                          className="btn-press min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-full flex items-center justify-center hover:bg-black/5 shrink-0"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onGoogleLogin}
                  disabled={loggingIn}
                  aria-busy={loggingIn}
                  className="btn-press coui-btn-primary w-full min-h-[54px] px-6 py-3.5 rounded-full text-[15px] font-bold flex items-center justify-center gap-2.5 disabled:opacity-65"
                >
                  {loggingIn ? (
                    <span aria-hidden="true" className="vl-spinner" />
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
                    </svg>
                  )}
                  <span>{loggingIn ? 'Membuka Google...' : 'Masuk dengan Google'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[13px] text-[#757575] pt-4 border-t border-[#1A1A1A]/[0.08]">
                <span>Struk 58/80mm</span>
                <span>Stok Real-Time</span>
                <span>Ekspor Excel &amp; JSON</span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
