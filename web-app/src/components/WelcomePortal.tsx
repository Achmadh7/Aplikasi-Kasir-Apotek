import React, { useEffect, useRef, useState } from 'react';
import { AuthErrorInfo } from '../types';
import { useExitPresence } from './Feedback';

type PillarId = 'pos' | 'stok' | 'keuangan';

interface PillarItem {
  id: PillarId;
  label: string;
  detail: string;
}

const PILLAR_ITEMS: PillarItem[] = [
  {
    id: 'pos',
    label: 'Kasir POS',
    detail:
      'Melayani transaksi Tunai, QRIS, dan Transfer lengkap dengan cetak struk thermal 58/80mm serta riwayat transaksi.',
  },
  {
    id: 'stok',
    label: 'Stok & ED',
    detail:
      'Memantau jumlah stok obat, daftar barang menipis, serta pengingat batas kedaluwarsa (ED) secara langsung.',
  },
  {
    id: 'keuangan',
    label: 'Keuangan & PBF',
    detail:
      'Mengelola faktur supplier PBF, arus kas masuk dan keluar, laporan laba bersih, serta ekspor ke Excel.',
  },
];

function renderPillarIcon(id: PillarId): React.ReactNode {
  if (id === 'pos') {
    return (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M7 20h10M12 16v4" />
      </svg>
    );
  }
  if (id === 'stok') {
    return (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" />
        <path d="M12 12 4 7.5M12 12l8-4.5M12 12v9" />
      </svg>
    );
  }
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 19h16M7 15v-4M12 15V7M17 15v-2" />
    </svg>
  );
}

interface WelcomePortalProps {
  loggingIn: boolean;
  activeError: AuthErrorInfo | null;
  onGoogleLogin: () => void;
  onDismissError: () => void;
}

/** Welcome portal shown when signed out, presenting Varian L horizon layout and Card C interactive overview. */
export const WelcomePortal: React.FC<WelcomePortalProps> = ({
  loggingIn,
  activeError,
  onGoogleLogin,
  onDismissError,
}) => {
  const [selectedPillar, setSelectedPillar] = useState<PillarId>('pos');
  const [displayedPillar, setDisplayedPillar] = useState<PillarId>('pos');
  const [detailSwapping, setDetailSwapping] = useState(false);
  const swapTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [displayError, setDisplayError] = useState<AuthErrorInfo | null>(activeError);
  const [errOpen, setErrOpen] = useState(false);
  const [alertShake, setAlertShake] = useState(false);
  const errPresence = useExitPresence(Boolean(activeError), 210);

  useEffect(() => {
    return () => {
      if (swapTimerRef.current !== null) {
        window.clearTimeout(swapTimerRef.current);
      }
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

  const selectPillar = (nextId: PillarId) => {
    if (nextId === selectedPillar) return;
    setSelectedPillar(nextId);
    if (swapTimerRef.current !== null) {
      window.clearTimeout(swapTimerRef.current);
    }
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayedPillar(nextId);
      setDetailSwapping(false);
      return;
    }
    setDetailSwapping(true);
    swapTimerRef.current = window.setTimeout(() => {
      setDisplayedPillar(nextId);
      setDetailSwapping(false);
      swapTimerRef.current = null;
    }, 80);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft') {
      return;
    }
    e.preventDefault();
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (index + step + PILLAR_ITEMS.length) % PILLAR_ITEMS.length;
    selectPillar(PILLAR_ITEMS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const selectedIndex = Math.max(
    0,
    PILLAR_ITEMS.findIndex((item) => item.id === selectedPillar)
  );
  const activeDetail =
    PILLAR_ITEMS.find((item) => item.id === displayedPillar)?.detail || PILLAR_ITEMS[0].detail;

  return (
    <main className="vl-wrap">
      <div className="vl-horizon-band">
        <div className="vl-band-inner">
          <header className="vl-brand-center" aria-label="Identitas Apotek Lestari">
            <img
              src="/logo-512.jpg"
              alt="Logo Apotek Lestari"
              width={72}
              height={72}
              fetchPriority="high"
              className="vl-brand-logo"
            />
            <p className="vl-brand-name font-display">Apotek Lestari</p>
          </header>

          <h1 className="vl-h1 font-display">
            Selamat bertugas. Siapkan kasir dan cek stok hari ini.
          </h1>
        </div>
      </div>

      <div className="vl-bridge">
        <section className="vl-card" aria-labelledby="login-heading">
          <div className="cc-head">
            <h2 id="login-heading" className="cc-heading font-display">
              Masuk ke Aplikasi
            </h2>
            <span className="cc-badge">Authority Google</span>
          </div>

          <div className="cc-ledger">
            <div role="tablist" aria-label="Pilar operasional aplikasi" className="cc-tablist">
              {PILLAR_ITEMS.map((item, idx) => (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selectedPillar === item.id}
                  aria-controls="welcome-pillar-detail"
                  className="cc-item"
                  onClick={() => selectPillar(item.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                >
                  {renderPillarIcon(item.id)}
                  <span>{item.label}</span>
                </button>
              ))}
              <span
                aria-hidden="true"
                className="cc-tab-indicator"
                style={{ transform: `translateX(${selectedIndex * 100}%)` }}
              />
            </div>
            <div
              id="welcome-pillar-detail"
              role="tabpanel"
              className="cc-detail"
              data-swapping={detailSwapping ? 'true' : 'false'}
            >
              {activeDetail}
            </div>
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
                  className="vl-error-banner"
                  data-tone={displayError.tone}
                  data-shake={alertShake ? 'true' : 'false'}
                  onAnimationEnd={() => setAlertShake(false)}
                >
                  <div className="vl-err-body">
                    {displayError.tone === 'warning' ? (
                      <svg
                        className="vl-err-icon"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                        <path d="M12 9v4" />
                        <path d="M12 17h.01" />
                      </svg>
                    ) : (
                      <svg
                        className="vl-err-icon"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="8" x2="12" y2="12" />
                        <line x1="12" y1="16" x2="12.01" y2="16" />
                      </svg>
                    )}
                    <div className="vl-err-copy">
                      <strong className="block text-xs leading-tight">{displayError.title}</strong>
                      <span className="block text-xs leading-[1.45] mt-0.5 break-words">
                        {displayError.message}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onDismissError}
                    aria-label="Tutup pesan"
                    tabIndex={errPresence.closing ? -1 : 0}
                    className="vl-error-close btn-press"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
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
            className="vl-cta-main btn-press"
          >
            {loggingIn ? (
              <span aria-hidden="true" className="vl-spinner" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
              </svg>
            )}
            <span>{loggingIn ? 'Membuka Google...' : 'Masuk dengan Google'}</span>
          </button>
        </section>
      </div>
    </main>
  );
};
