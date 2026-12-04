import React, { useEffect, useRef, useState } from 'react';
import { AuthErrorInfo, formatFullDateWIB, getWibGreeting } from '../types';
import { useExitPresence } from './Feedback';

type PillarId = 'kasir' | 'stok' | 'keuangan';

interface PillarItem {
  id: PillarId;
  num: string;
  code: string;
  label: string;
  heading: string;
  detail: string;
  chips: [string, string, string];
}

const PILLAR_ITEMS: PillarItem[] = [
  {
    id: 'kasir',
    num: '01',
    code: 'KASIR',
    label: 'Kasir',
    heading: 'Transaksi cepat di meja kasir',
    detail:
      'Melayani pembayaran Tunai, QRIS, dan Transfer lengkap dengan cetak struk thermal 58/80mm serta riwayat transaksi harian.',
    chips: ['Tunai · QRIS · Transfer', 'Thermal 58 / 80mm', 'Riwayat harian'],
  },
  {
    id: 'stok',
    num: '02',
    code: 'STOK',
    label: 'Stok & ED',
    heading: 'Kontrol stok dan kedaluwarsa',
    detail:
      'Memantau persediaan obat bersama antar kasir, peringatan barang menipis, serta pengingat batas kedaluwarsa (ED) secara langsung.',
    chips: ['Peringatan stok < 10', 'Pantau ED 30 hari', 'Sinkron real-time'],
  },
  {
    id: 'keuangan',
    num: '03',
    code: 'PBF',
    label: 'Keuangan & PBF',
    heading: 'Catatan kas, PBF, dan laba',
    detail:
      'Mengelola faktur supplier PBF tunai maupun kredit, arus kas masuk dan keluar, laporan laba bersih, serta ekspor Excel.',
    chips: ['Faktur PBF & tempo', 'Arus kas harian', 'Laba & ekspor Excel'],
  },
];

const WIB_CLOCK_FMT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function formatTimeWIB(d: Date): string {
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  return `${WIB_CLOCK_FMT.format(safeDate).replace(/\./g, ':')} WIB`;
}

function renderPillarIcon(id: PillarId): React.ReactNode {
  if (id === 'kasir') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M7 20h10M12 16v4" />
      </svg>
    );
  }
  if (id === 'stok') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" />
        <path d="M12 12 4 7.5M12 12l8-4.5M12 12v9" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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

export const WelcomePortal: React.FC<WelcomePortalProps> = ({
  loggingIn,
  activeError,
  onGoogleLogin,
  onDismissError,
}) => {
  const [selectedPillar, setSelectedPillar] = useState<PillarId>('kasir');
  const [hasSwitchedPillar, setHasSwitchedPillar] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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

  const selectPillar = (nextId: PillarId) => {
    if (nextId === selectedPillar) return;
    setSelectedPillar(nextId);
    setHasSwitchedPillar(true);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      nextIdx = (index + 1) % PILLAR_ITEMS.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      nextIdx = (index - 1 + PILLAR_ITEMS.length) % PILLAR_ITEMS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = PILLAR_ITEMS.length - 1;
    }
    if (nextIdx === null) return;
    e.preventDefault();
    selectPillar(PILLAR_ITEMS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const selectedItem =
    PILLAR_ITEMS.find((item) => item.id === selectedPillar) || PILLAR_ITEMS[0];
  const greeting = getWibGreeting(now);
  const todayWib = formatFullDateWIB(now);
  const clockWib = formatTimeWIB(now);

  return (
    <div className="wp-shell">
      <header className="wp-horizon" aria-label="Identitas Apotek Lestari">
        <div className="wp-horizon-inner">
          <div className="wp-topbar">
            <div className="wp-brand">
              <img
                src="/logo-512.jpg"
                alt="Logo Apotek Lestari"
                width={42}
                height={42}
                fetchPriority="high"
                className="wp-logo"
              />
              <div className="wp-brand-meta">
                <p className="wp-brand-name font-display">Apotek Lestari</p>
                <p className="wp-brand-sub">Sistem Kasir &amp; Inventori Obat</p>
              </div>
            </div>

            <div className="wp-clock-bar" aria-label="Waktu operasional WIB">
              <span className="wp-clock-date">{todayWib}</span>
              <span className="wp-clock-time font-mono">{clockWib}</span>
            </div>
          </div>

          <div className="wp-hero-row">
            <h1 className="wp-h1 font-display">
              {greeting}. Siapkan meja kasir hari ini.
            </h1>
            <p className="wp-lead">
              Satu ruang kerja terpadu untuk transaksi kasir, pemantauan stok dan ED, serta pencatatan faktur{'\u00A0'}PBF.
            </p>
          </div>
        </div>
      </header>

      <div className="wp-body">
        <main className="wp-vault">
          <div className="wp-vault-cap">
            <div className="wp-cap-left">
              <span className="wp-cap-code font-mono">MODUL {selectedItem.num}</span>
              <span className="wp-cap-label">{selectedItem.label}</span>
            </div>
            <span className="wp-cap-right font-mono">AUTHORITY ACCESS · CLOUD SYNC</span>
          </div>

          <div className="wp-vault-grid">
            <section className="wp-modules-pane" aria-label="Ringkasan modul operasional">
              <div role="tablist" aria-label="Pilar operasional aplikasi" className="wp-vtabs">
                {PILLAR_ITEMS.map((item, idx) => (
                  <button
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`wp-tab-${item.id}`}
                    aria-selected={selectedPillar === item.id}
                    aria-controls="welcome-pillar-detail"
                    className="wp-vtab"
                    onClick={() => selectPillar(item.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  >
                    <span className="wp-vtab-lead">
                      {renderPillarIcon(item.id)}
                      <span>{item.label}</span>
                    </span>
                    <span className="wp-vtab-code font-mono">{item.code}</span>
                  </button>
                ))}
              </div>

              <div
                id="welcome-pillar-detail"
                role="tabpanel"
                aria-labelledby={`wp-tab-${selectedPillar}`}
                className="wp-blueprint"
              >
                <div key={selectedPillar} className={hasSwitchedPillar ? 'wp-bp-stage' : undefined}>
                  <div className="wp-bp-head">
                    <h2 className="wp-bp-title">{selectedItem.heading}</h2>
                    <span className="wp-bp-pill font-mono">{selectedItem.code}</span>
                  </div>
                  <p className="wp-bp-copy">{selectedItem.detail}</p>
                  <div className="wp-flow-chips">
                    {selectedItem.chips.map((chip) => (
                      <span key={chip} className="wp-chip">
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="wp-login-pane" aria-labelledby="login-heading">
              <div className="wp-login-head">
                <h2 id="login-heading" className="wp-login-title font-display">
                  Masuk ke Meja Kasir
                </h2>
                <p className="wp-login-sub">
                  Verifikasi akun Google yang terdaftar pada daftar Authority Apotek Lestari untuk membuka sesi aktif.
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
                className="wp-cta btn-press"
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

              <dl className="wp-access-notes">
                <div className="wp-access-row">
                  <dt>Otorisasi peran otomatis</dt>
                  <dd>Hak akses Owner dan Kasir dibaca langsung dari daftar Authority{'\u00A0'}cloud.</dd>
                </div>
                <div className="wp-access-row">
                  <dt>Kompatibel Android &amp; Excel</dt>
                  <dd>Stok bersama tersinkron real-time serta mendukung ekspor Excel dan backup JSON Android.</dd>
                </div>
              </dl>
            </section>
          </div>
        </main>

        <section className="wp-dock-foot" aria-label="Ringkasan arsitektur sistem">
          <div className="wp-dock-tile">
            <strong className="wp-dock-title">Kontrol Akses Owner &amp; Kasir</strong>
            <span className="wp-dock-desc">Pengaturan tutup buku dan daftar email khusus Owner.</span>
          </div>
          <div className="wp-dock-tile">
            <strong className="wp-dock-title">Stok Bersama Real-time</strong>
            <span className="wp-dock-desc">Perubahan stok dan transaksi langsung terbarui antar kasir.</span>
          </div>
          <div className="wp-dock-tile">
            <strong className="wp-dock-title">Kasir Web &amp; Backup Android</strong>
            <span className="wp-dock-desc">Mendukung cetak thermal, impor Excel, dan cadangan JSON.</span>
          </div>
        </section>

        <p className="wp-mobile-foot">
          Apotek Lestari · Khusus akun staf terdaftar
        </p>
      </div>
    </div>
  );
};
