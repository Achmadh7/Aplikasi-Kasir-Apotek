import React, { useEffect, useRef, useState } from 'react';
import { AuthErrorInfo, formatFullDateWIB, getWibGreeting } from '../types';
import { useExitPresence } from './Feedback';

type PillarId = 'kasir' | 'stok' | 'keuangan';

interface PillarItem {
  id: PillarId;
  num: string;
  code: string;
  label: string;
  shortLabel: string;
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
    shortLabel: 'Kasir',
    heading: 'Transaksi cepat di meja kasir',
    detail:
      'Melayani pembayaran Tunai, QRIS, dan Transfer lengkap dengan cetak struk thermal 58/80mm serta riwayat transaksi harian.',
    chips: ['Tunai, QRIS, Transfer', 'Thermal 58 / 80mm', 'F2 Cari & F9 Bayar'],
  },
  {
    id: 'stok',
    num: '02',
    code: 'STOK',
    label: 'Stok & ED',
    shortLabel: 'Stok',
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
    shortLabel: 'PBF',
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
    setSelectedPillar(PILLAR_ITEMS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const selectedItem =
    PILLAR_ITEMS.find((item) => item.id === selectedPillar) || PILLAR_ITEMS[0];
  const greeting = getWibGreeting(now);
  const todayWib = formatFullDateWIB(now);
  const clockWib = formatTimeWIB(now);

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-center p-4 sm:p-6 lg:p-8 bg-[#EFF2F7]">
      <div className="relative z-10 max-w-6xl w-full mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Hero Stage with 3D Palang Apotek Berdimensi & Kemasan Obat (Konsep 3) */}
          <section
            aria-label="Identitas dan diorama palang apotek Apotek Lestari"
            className="lg:col-span-7 bg-[#F8FAFC] border border-[#0F172A]/[0.08] rounded-[28px] p-6 sm:p-8 flex flex-col justify-between gap-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/logo-512.jpg"
                  alt="Logo Apotek Lestari"
                  width={44}
                  height={44}
                  fetchPriority="high"
                  className="w-11 h-11 rounded-2xl object-cover shadow-sm ring-1 ring-[#0F172A]/10"
                />
                <div>
                  <p className="font-display font-extrabold text-base text-[#0F172A] leading-tight">
                    Apotek Lestari
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Sistem Kasir &amp; Inventori Obat
                  </p>
                </div>
              </div>

              <div
                aria-label="Waktu operasional WIB"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white border border-[#0F172A]/[0.08] text-xs font-semibold text-[#0F172A]"
              >
                <span className="hidden sm:inline text-[#64748B]">{todayWib}</span>
                <span className="font-mono font-bold text-[#047857]">{clockWib}</span>
              </div>
            </div>

            {/* 3D Palang Apotek Berdimensi & Kemasan Obat (Konsep 3) */}
            <div className="apotek-cross-viewport py-6 sm:py-8 min-h-[250px] sm:min-h-[280px]" aria-hidden="true">
              <div className="apotek-cross-scale">
                <div className="apotek-cross-stage">
                  <div className="apotek-cross-shadow" />
                  <div className="apotek-cross-extrude">
                    <div className="apotek-cross-layer apotek-cross-back">
                      <div className="apotek-cross-bar-h" />
                      <div className="apotek-cross-bar-v" />
                    </div>
                    <div className="apotek-cross-layer apotek-cross-mid-a">
                      <div className="apotek-cross-bar-h" />
                      <div className="apotek-cross-bar-v" />
                    </div>
                    <div className="apotek-cross-layer apotek-cross-mid-b">
                      <div className="apotek-cross-bar-h" />
                      <div className="apotek-cross-bar-v" />
                    </div>
                    <div className="apotek-cross-layer apotek-cross-front">
                      <div className="apotek-cross-bar-h" />
                      <div className="apotek-cross-bar-v" />
                    </div>
                  </div>

                  <div className="apotek-med-box apotek-med-top">
                    <div className="font-mono text-[9.5px] font-bold text-[#047857]">
                      STOK AMAN
                    </div>
                    <div className="font-display text-[13px] font-bold text-[#0F172A] mt-0.5 leading-tight">
                      Paracetamol
                    </div>
                    <div className="text-[10px] font-medium text-[#475569] mt-0.5">
                      Batch &middot; ED Terpantau
                    </div>
                  </div>

                  <div className="apotek-med-box apotek-med-bot">
                    <div className="font-mono text-[9.5px] font-bold text-[#0369A1]">
                      PBF FAKTUR
                    </div>
                    <div className="font-display text-[13px] font-bold text-[#0F172A] mt-0.5 leading-tight">
                      Amoxicillin
                    </div>
                    <div className="text-[10px] font-medium text-[#475569] mt-0.5">
                      Faktur &amp; Tempo
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A] leading-[1.15]">
                  {greeting}. Siapkan meja kasir hari ini.
                </h1>
                <p className="text-sm text-[#475569] leading-relaxed mt-2 max-w-xl">
                  Satu ruang kerja terpadu untuk transaksi kasir, pemantauan stok dan ED, serta pencatatan faktur{'\u00A0'}PBF.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Pilar operasional aplikasi"
                className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#EFF2F7] border border-[#0F172A]/[0.08]"
              >
                {PILLAR_ITEMS.map((item, idx) => {
                  const active = selectedPillar === item.id;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        tabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`wp-tab-${item.id}`}
                      aria-selected={active}
                      aria-controls="welcome-pillar-detail"
                      onClick={() => setSelectedPillar(item.id)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className={`btn-press min-h-[44px] px-2 sm:px-3 py-2 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        active
                          ? 'bg-white text-[#047857] font-bold shadow-[0_4px_12px_-3px_rgba(15,23,42,0.12)] ring-1 ring-[#0F172A]/[0.06]'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {renderPillarIcon(item.id)}
                      <span className="sm:hidden truncate">{item.shortLabel}</span>
                      <span className="hidden sm:inline truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div
                id="welcome-pillar-detail"
                role="tabpanel"
                aria-labelledby={`wp-tab-${selectedPillar}`}
                className="bg-white border border-[#0F172A]/[0.08] rounded-[20px] p-4 sm:p-5"
              >
                <div key={selectedPillar} className="anim-view-in">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display font-bold text-sm sm:text-base text-[#0F172A]">
                      {selectedItem.heading}
                    </h2>
                    <span className="font-mono text-[11px] font-bold text-[#047857] shrink-0">
                      MODUL {selectedItem.num}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-[#475569] leading-relaxed mt-1.5">
                    {selectedItem.detail}
                  </p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {selectedItem.chips.map((chip) => (
                      <span
                        key={chip}
                        className="px-2.5 py-1 rounded-lg bg-[#F4F6FA] border border-[#0F172A]/[0.07] text-xs font-semibold text-[#334155]"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Right Login Card (Solid Elevated COUI Surface) */}
          <section
            aria-labelledby="login-heading"
            className="lg:col-span-5 bg-white border border-[#0F172A]/[0.08] rounded-[28px] p-6 sm:p-8 shadow-[0_18px_42px_-18px_rgba(15,23,42,0.14)] flex flex-col justify-between gap-6"
          >
            <div>
              <p className="font-mono text-[11px] font-bold text-[#64748B]">
                AUTHORITY ACCESS &middot; CLOUD SYNC
              </p>
              <h2
                id="login-heading"
                className="font-display text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#0F172A] mt-2.5"
              >
                Masuk ke Meja Kasir
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed mt-2">
                Verifikasi akun Google yang terdaftar pada daftar Authority Apotek Lestari untuk membuka sesi aktif.
              </p>
            </div>

            <div className="space-y-4">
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
                          ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]'
                          : 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]'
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

              <dl className="coui-list">
                <div className="coui-list-row px-4 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <dt className="text-xs font-bold text-[#0F172A]">
                      Otorisasi Peran Otomatis
                    </dt>
                    <dd className="text-xs text-[#64748B] mt-0.5">
                      Hak akses Owner &amp; Kasir dibaca langsung dari Authority{'\u00A0'}cloud.
                    </dd>
                  </div>
                  <span className="text-xs font-bold text-[#047857] shrink-0">
                    Verified
                  </span>
                </div>
                <div className="coui-list-row px-4 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <dt className="text-xs font-bold text-[#0F172A]">
                      Kompatibel Android &amp; Excel
                    </dt>
                    <dd className="text-xs text-[#64748B] mt-0.5">
                      Stok tersinkron real-time serta mendukung ekspor Excel dan backup JSON.
                    </dd>
                  </div>
                  <span className="text-xs font-bold text-[#0369A1] shrink-0">
                    Sync
                  </span>
                </div>
              </dl>

              <button
                type="button"
                onClick={onGoogleLogin}
                disabled={loggingIn}
                aria-busy={loggingIn}
                className="btn-press coui-btn-primary w-full min-h-[50px] px-5 py-3 rounded-full text-sm font-bold flex items-center justify-center gap-2.5 disabled:opacity-65"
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
            </div>

            <p className="text-center text-xs text-[#64748B]">
              {todayWib} &middot; apoteklestari.web.id
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
