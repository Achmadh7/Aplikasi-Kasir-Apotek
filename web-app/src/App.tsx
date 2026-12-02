import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { StoreProvider, useStore } from './store';
import { loginWithGoogle } from './firebase';
import { daysUntilExpiry, formatAuthError, AuthErrorInfo } from './types';
import { FeedbackProvider, useFeedback, useEscapeLayer } from './components/Feedback';
import { AppBootSkeleton, PageSkeleton } from './components/Skeleton';

const BerandaScreen = lazy(() =>
  import('./components/BerandaScreen').then((m) => ({ default: m.BerandaScreen }))
);
const StokScreen = lazy(() =>
  import('./components/StokScreen').then((m) => ({ default: m.StokScreen }))
);
const KasirScreen = lazy(() =>
  import('./components/KasirScreen').then((m) => ({ default: m.KasirScreen }))
);
const KeuanganScreen = lazy(() =>
  import('./components/KeuanganScreen').then((m) => ({ default: m.KeuanganScreen }))
);
const LabaScreen = lazy(() =>
  import('./components/LabaScreen').then((m) => ({ default: m.LabaScreen }))
);
const PbfScreen = lazy(() =>
  import('./components/PbfScreen').then((m) => ({ default: m.PbfScreen }))
);
const PengingatScreen = lazy(() =>
  import('./components/PengingatScreen').then((m) => ({ default: m.PengingatScreen }))
);
const RiwayatScreen = lazy(() =>
  import('./components/RiwayatScreen').then((m) => ({ default: m.RiwayatScreen }))
);
const BackupAndTutupBukuScreen = lazy(() =>
  import('./components/BackupAndTutupBukuScreen').then((m) => ({
    default: m.BackupAndTutupBukuScreen,
  }))
);
const AuthorityScreen = lazy(() =>
  import('./components/AuthorityScreen').then((m) => ({ default: m.AuthorityScreen }))
);
import {
  Home,
  Pill,
  ShoppingCart,
  Wallet,
  TrendingUp,
  Truck,
  Bell,
  History,
  Database,
  ShieldCheck,
  ChevronDown,
  ArrowUp,
  LogIn,
  LogOut,
  Menu,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'beranda', label: 'Beranda', icon: Home, group: 'Harian' },
  { id: 'kasir', label: 'Kasir', icon: ShoppingCart, group: 'Harian' },
  { id: 'stok', label: 'Stok Obat', icon: Pill, group: 'Stok & Keuangan' },
  { id: 'keuangan', label: 'Keuangan', icon: Wallet, group: 'Stok & Keuangan' },
  { id: 'laba', label: 'Laporan Laba', icon: TrendingUp, group: 'Stok & Keuangan' },
  { id: 'pbf', label: 'Faktur PBF', icon: Truck, group: 'Stok & Keuangan' },
  { id: 'pengingat', label: 'Pengingat', icon: Bell, group: 'Stok & Keuangan' },
  { id: 'riwayat', label: 'Riwayat', icon: History, group: 'Stok & Keuangan' },
  { id: 'backup', label: 'Backup & Tutup Buku', icon: Database, group: 'Pengaturan' },
  { id: 'authority', label: 'Authority', icon: ShieldCheck, group: 'Pengaturan' },
];

const NAV_GROUPS = ['Harian', 'Stok & Keuangan', 'Pengaturan'] as const;

const MainLayout: React.FC = () => {
  const { user, authLoading, authError: storeAuthError, clearAuthError, currentRole, syncStatus, syncSilent, syncMessage, autoSync, setAutoSync, medicines, purchases, logoutAndClear } = useStore();
  const { notify, dismissByKey } = useFeedback();
  const [activeTab, setActiveTab] = useState('beranda');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorInfo | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const prevSyncStatus = useRef(syncStatus);
  const authReadyRef = useRef(false);
  const prevUserKeyRef = useRef<string | null>(null);
  const swipeTouchRef = useRef<{ x: number; y: number; blocked: boolean } | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    if (mobileMenuOpen && window.innerWidth < 1280) {
      html.style.overflow = 'hidden';
    } else {
      html.style.overflow = '';
    }
    return () => {
      html.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 360;
      setShowScrollTop((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isSwipeOpenBlocked = (target: EventTarget | null): boolean => {
    let el = target as HTMLElement | null;
    while (el && el !== document.body) {
      const tag = el.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        el.isContentEditable ||
        el.getAttribute('role') === 'dialog'
      ) {
        return true;
      }
      if (el.scrollWidth > el.clientWidth + 2 && el.scrollLeft > 0) {
        const ox = window.getComputedStyle(el).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
      el = el.parentElement;
    }
    return false;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.innerWidth >= 1280 || e.touches.length !== 1) return;
    const t = e.touches[0];
    swipeTouchRef.current = {
      x: t.clientX,
      y: t.clientY,
      blocked: !mobileMenuOpen && (accountMenuOpen || isSwipeOpenBlocked(e.target)),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeTouchRef.current;
    swipeTouchRef.current = null;
    if (!start || window.innerWidth >= 1280 || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) <= Math.abs(dy) * 1.25) return;
    if (!mobileMenuOpen && !start.blocked && dx > 55) {
      setMobileMenuOpen(true);
    } else if (mobileMenuOpen && dx < -45) {
      setMobileMenuOpen(false);
    }
  };

  const handleTouchCancel = () => {
    swipeTouchRef.current = null;
  };

  useEffect(() => {
    if (syncStatus === 'PROSES') {
      if (!syncSilent) {
        notify('Menyinkronkan Cloud...', 'loading', {
          key: 'cloud-sync',
          detail: 'Menyelaraskan perubahan data terbaru',
          duration: null,
        });
      }
    } else if (prevSyncStatus.current === 'PROSES' && syncStatus === 'BERHASIL') {
      if (!syncSilent) {
        notify(syncMessage || 'Tersinkron ke Cloud', 'success', {
          key: 'cloud-sync',
          duration: 2800,
        });
      } else {
        dismissByKey('cloud-sync');
      }
    } else if (syncStatus === 'GAGAL' && prevSyncStatus.current !== 'GAGAL') {
      notify(syncMessage || 'Sinkronisasi gagal', 'error', {
        key: 'cloud-sync',
        duration: 4200,
      });
    } else if (prevSyncStatus.current === 'PROSES') {
      dismissByKey('cloud-sync');
    }
    prevSyncStatus.current = syncStatus;
  }, [syncStatus, syncMessage, syncSilent, notify, dismissByKey]);

  useEffect(() => {
    if (authLoading) return;
    const currentKey = user ? user.email || user.uid : null;
    if (!authReadyRef.current) {
      authReadyRef.current = true;
      prevUserKeyRef.current = currentKey;
      return;
    }

    const prevKey = prevUserKeyRef.current;
    if (!prevKey && currentKey) {
      notify(`Masuk: ${user?.email || 'Akun Google'}`, 'success', {
        key: 'auth-status',
        detail: 'Sesi Cloud aktif',
        duration: 3200,
      });
    } else if (prevKey && !currentKey) {
      const isKicked = Boolean(
        storeAuthError &&
        (storeAuthError.includes('Akses dicabut') || storeAuthError.includes('Akses ditolak'))
      );
      if (isKicked) {
        notify('Logout otomatis: akses dicabut', 'error', {
          key: 'auth-status',
          duration: 4200,
        });
      } else {
        notify('Anda telah logout', 'warning', {
          key: 'auth-status',
          duration: 3200,
        });
      }
    }
    prevUserKeyRef.current = currentKey;
  }, [authLoading, user, storeAuthError, notify]);

  const alertCount = useMemo(() => {
    let count = 0;
    for (const m of medicines) {
      if (m.stock < 10) count++;
      const d = daysUntilExpiry(m.expiryDate);
      if (d !== null && d <= 30) count++;
    }
    for (const p of purchases) {
      if (p.paymentType === 'KREDIT') count++;
    }
    return count;
  }, [medicines, purchases]);

  const visibleNavItems = useMemo(
    () =>
      currentRole === 'owner'
        ? NAV_ITEMS
        : NAV_ITEMS.filter((item) => item.id !== 'authority'),
    [currentRole]
  );
  const activeNav = visibleNavItems.find((n) => n.id === activeTab) || visibleNavItems[0];

  useEffect(() => {
    if (currentRole !== 'owner' && activeTab === 'authority') {
      setActiveTab('beranda');
    }
  }, [currentRole, activeTab]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    clearAuthError();
    setLoggingIn(true);
    try {
      await loginWithGoogle();
    } catch (e: unknown) {
      const info = formatAuthError(e);
      setAuthError(info);
      notify(info.message, info.tone);
    } finally {
      setLoggingIn(false);
    }
  };

  useEscapeLayer(mobileMenuOpen, () => setMobileMenuOpen(false));
  useEscapeLayer(accountMenuOpen, () => setAccountMenuOpen(false));

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-account-menu]')) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [accountMenuOpen]);

  const selectTab = (id: string) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const userInitials = (() => {
    const raw = (user?.displayName || user?.email || 'AL').trim();
    const parts = raw.split(/[\s.@_-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  })();

  const statusDotClass =
    syncStatus === 'PROSES'
      ? 'bg-sky-500 animate-pulse'
      : syncStatus === 'GAGAL'
        ? 'bg-[#DC2626]'
        : 'bg-[#15803D]';

  const statusLabel =
    syncStatus === 'PROSES'
      ? 'Menyinkronkan...'
      : syncStatus === 'GAGAL'
        ? 'Sync Gagal'
        : 'Online';

  const renderAccountPill = (isMobile = false) => (
    <div className="relative" data-account-menu>
      <button
        type="button"
        onClick={() => setAccountMenuOpen((prev) => !prev)}
        aria-expanded={accountMenuOpen}
        aria-haspopup="menu"
        className={`btn-press min-h-[44px] flex items-center gap-2 rounded-full border cursor-pointer ${
          isMobile
            ? 'bg-white/10 hover:bg-white/20 border-white/15 text-white pl-2.5 pr-2 py-1'
            : 'bg-[#FCFBF8] hover:bg-[#EEF3EF] border-[#6E8779] text-[#1A1816] pl-3 pr-2 py-1.5 shadow-[0_1px_2px_rgba(17,40,34,0.04)]'
        }`}
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
        <span className="text-xs font-semibold whitespace-nowrap">{statusLabel}</span>
        <span className="w-6 h-6 rounded-full bg-[#112822] text-white text-xs font-bold flex items-center justify-center shrink-0">
          {userInitials}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-70 transition-transform duration-150 ${accountMenuOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {accountMenuOpen && (
        <div
          role="menu"
          className="toast-motion origin-top-right absolute right-0 mt-2 w-64 rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] shadow-[0_16px_36px_rgba(17,40,34,0.16)] p-3 z-50 text-left text-[#1A1816]"
        >
          <div className="px-2 py-1.5 border-b border-[#CBD7D0]">
            <p className="text-xs font-semibold text-[#57534E]">
              Akun Terhubung ({currentRole === 'owner' ? 'Owner' : 'Kasir'})
            </p>
            <p className="text-xs font-semibold truncate mt-0.5" title={user?.email || ''}>
              {user?.email || 'Akun Google'}
            </p>
          </div>

          <div className="py-2.5 px-2 flex items-center justify-between gap-3 border-b border-[#CBD7D0]">
            <div className="min-w-0">
              <p className="text-xs font-semibold">Auto-Sync</p>
              <p className="text-xs text-[#57534E] truncate">
                {autoSync ? 'Sinkron otomatis aktif' : 'Sinkronisasi manual'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoSync}
              aria-label="Toggle Auto-Sync"
              onClick={() => setAutoSync(!autoSync)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 cursor-pointer ${
                autoSync ? 'bg-[#15803D]' : 'bg-[#CBD7D0]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-150 ${
                  autoSync ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              void logoutAndClear();
            }}
            className="btn-press mt-2 w-full min-h-[44px] flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      )}
    </div>
  );

  if (authLoading) {
    return <AppBootSkeleton />;
  }

  if (!user) {
    const scopeItems = [
      { label: 'Kasir POS', detail: 'Tunai, QRIS, Transfer, dan struk thermal 58/80mm' },
      { label: 'Stok & ED', detail: 'Pantau stok menipis dan batas kedaluwarsa obat' },
      { label: 'Keuangan & PBF', detail: 'Arus kas, faktur supplier, dan ekspor Excel' },
    ];
    const activeError: AuthErrorInfo | null = storeAuthError
      ? { title: 'Akses ditolak', message: storeAuthError, tone: 'error' }
      : authError;

    return (
      <main className="min-h-[100dvh] flex flex-col lg:grid lg:grid-cols-12 bg-[#F5F3EE]">
        <section
          aria-label="Identitas Apotek Lestari"
          className="lg:col-span-5 bg-[#112822] text-white px-5 py-6 sm:px-8 lg:px-10 lg:py-12 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-[#1F443A]"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-white p-1 shrink-0 overflow-hidden">
              <img
                src="/logo-512.jpg"
                alt="Logo Apotek Lestari"
                width={56}
                height={56}
                fetchPriority="high"
                className="w-full h-full object-cover rounded-lg"
              />
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-extrabold tracking-tight text-white leading-tight truncate">
                Apotek Lestari
              </p>
              <p className="text-xs sm:text-sm font-medium text-[#86EFAC] mt-0.5">
                Sistem Kasir &amp; Stok Obat
              </p>
            </div>
          </div>

          <div className="space-y-5 max-w-md">
            <h1 className="text-2xl sm:text-3xl font-extrabold leading-[1.2] tracking-[-0.025em] text-white [text-wrap:balance]">
              Kasir harian, stok obat, dan pembukuan dalam satu ruang kerja.
            </h1>

            <dl className="hidden lg:block border-t border-white/15 divide-y divide-white/10">
              {scopeItems.map((item) => (
                <div key={item.label} className="py-3 grid grid-cols-12 gap-3 text-[13px] leading-snug">
                  <dt className="col-span-4 font-bold text-[#86EFAC]">{item.label}</dt>
                  <dd className="col-span-8 text-[#D6E6DF]">{item.detail}</dd>
                </div>
              ))}
            </dl>
          </div>

          <p className="hidden lg:block text-xs text-[#98B9AD]">
            Portal internal staf &amp; pemilik Apotek Lestari
          </p>
        </section>

        <section
          aria-labelledby="login-heading"
          className="flex-1 lg:col-span-7 bg-[#F5F3EE] flex items-center justify-center px-4 py-8 sm:p-10"
        >
          <div className="w-full max-w-[400px] bg-[#FCFBF8] border border-[#CBD7D0] rounded-2xl p-6 sm:p-8 shadow-[0_12px_32px_rgba(17,40,34,0.08)]">
            <h2
              id="login-heading"
              className="text-xl sm:text-2xl font-extrabold tracking-[-0.02em] text-[#112822]"
            >
              Masuk ke Aplikasi
            </h2>
            <p className="text-[13.5px] leading-[1.55] text-[#57534E] mt-1.5 mb-6">
              Gunakan akun Google yang terdaftar pada daftar Authority untuk membuka kasir dan data stok.
            </p>

            {activeError && (
              <div
                role="alert"
                aria-live="assertive"
                className={`mb-5 rounded-xl border px-3.5 py-3 flex items-start justify-between gap-2 text-left ${
                  activeError.tone === 'warning'
                    ? 'bg-[#FEF3C7] border-[#FCD34D] text-[#92400E]'
                    : 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <svg
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      activeError.tone === 'warning' ? 'text-[#B45309]' : 'text-[#BA1A1A]'
                    }`}
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-xs font-bold leading-tight">
                      {activeError.title}
                    </span>
                    <span className="text-xs leading-[1.5] break-words">
                      {activeError.message}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    clearAuthError();
                  }}
                  aria-label="Tutup pesan"
                  className="btn-press -mr-1.5 -mt-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-black/5 shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loggingIn}
              aria-busy={loggingIn}
              className="btn-press w-full min-h-[48px] py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FCFBF8] text-white font-bold text-sm flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              {loggingIn ? (
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full border-2 border-white/35 border-t-white animate-spin"
                />
              ) : (
                <svg className="w-[18px] h-[18px] shrink-0" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
                </svg>
              )}
              <span>{loggingIn ? 'Membuka Google...' : 'Masuk dengan Google'}</span>
            </button>

            <div className="mt-6 pt-4 border-t border-[#DCE5DF] text-xs text-[#57534E] leading-[1.5]">
              Akses dibatasi untuk akun <strong className="font-semibold text-[#1A1816]">Owner</strong> dan{' '}
              <strong className="font-semibold text-[#1A1816]">Kasir</strong> terdaftar. Jika email belum terdaftar, hubungi pemilik apotek.
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
      <div
        className="min-h-[100dvh] flex flex-col xl:flex-row xl:p-3 xl:gap-3"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        <header className="no-print xl:hidden sticky top-0 z-30 bg-[#112822] text-white px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] flex items-center justify-between border-b border-[#1F443A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="btn-press min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold shrink-0"
              aria-label="Buka Menu"
            >
              <Menu className="w-4 h-4" />
              <span>Menu</span>
            </button>
            <img
              src="/logo-512.jpg"
              alt="Logo Apotek Lestari"
              width={32}
              height={32}
              className="w-8 h-8 rounded-full object-cover shrink-0 bg-white"
            />
            <div className="truncate">
              <p
                key={activeTab}
                className="hdr-slideup font-bold text-sm leading-tight truncate"
              >
                {activeNav.label}
              </p>
              <p className="text-xs text-[#98B9AD] truncate">
                Apotek Lestari &bull; {syncStatus === 'PROSES' ? 'Menyinkronkan...' : syncStatus}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {renderAccountPill(true)}
          </div>
        </header>

        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className={`no-print xl:hidden fixed inset-0 z-40 bg-[#112822]/45 transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:duration-100 ${
            mobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
        />

        <aside
          aria-label="Navigasi Utama"
          className={`no-print fixed top-3 bottom-3 left-3 z-50 w-72 rounded-[26px] xl:sticky xl:top-3 xl:h-[calc(100dvh-1.5rem)] xl:w-64 bg-[#112822] text-[#E7EFEA] flex flex-col justify-between p-4 shrink-0 border border-[#1F443A] shadow-2xl xl:shadow-[0_14px_30px_rgba(17,40,34,0.22)] transition-[transform,opacity] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-opacity motion-reduce:duration-100 overflow-y-auto ${
            mobileMenuOpen
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : '-translate-x-[115%] opacity-0 pointer-events-none xl:translate-x-0 xl:opacity-100 xl:pointer-events-auto'
          }`}
        >
          <div>
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-[#1F443A]">
              <div className="flex items-center gap-3">
                <img
                  src="/logo-512.jpg"
                  alt="Logo Apotek Lestari"
                  width={40}
                  height={40}
                  className="w-10 h-10 rounded-full object-cover shrink-0 bg-white"
                />
                <div>
                  <h1 className="font-bold text-base leading-tight text-white">
                    Apotek Lestari
                  </h1>
                  <p className="text-xs text-[#98B9AD]">
                    Web POS &bull; {currentRole === 'owner' ? 'Owner' : 'Kasir'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="btn-press xl:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
                  aria-label="Tutup Menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <nav className="flex flex-col gap-3">
              {NAV_GROUPS.map((group) => {
                const items = visibleNavItems.filter((item) => item.group === group);
                if (items.length === 0) return null;
                return (
                  <div key={group} className="flex flex-col gap-1">
                    <p className="px-3 text-xs font-semibold text-[#98B9AD]">
                      {group}
                    </p>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      return (
                        <button
                          type="button"
                          key={item.id}
                          onClick={() => selectTab(item.id)}
                          aria-current={active ? 'page' : undefined}
                          className={`btn-press min-h-[44px] flex items-center justify-between px-3 py-2 rounded-xl text-[13px] whitespace-nowrap ${
                            active
                              ? 'bg-[#15803D] text-white font-semibold shadow-xs'
                              : 'text-[#B4CDC3] font-medium hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.id === 'pengingat' && alertCount > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-[#BA1A1A] text-white text-xs font-bold tabular-nums">
                              {alertCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          </div>
        </aside>

        <main className="flex-1 min-w-0 p-3.5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] xl:py-3 xl:px-4 max-w-7xl w-full mx-auto">
          <div className="no-print hidden xl:flex items-center justify-end mb-3">
            {renderAccountPill(false)}
          </div>
          <Suspense fallback={<PageSkeleton tab={activeTab} />}>
            <div key={activeTab} className="anim-opsi7">
              {activeTab === 'beranda' && <BerandaScreen onNavigate={selectTab} />}
              {activeTab === 'kasir' && <KasirScreen />}
              {activeTab === 'stok' && <StokScreen />}
              {activeTab === 'keuangan' && <KeuanganScreen />}
              {activeTab === 'laba' && <LabaScreen />}
              {activeTab === 'pbf' && <PbfScreen />}
              {activeTab === 'pengingat' && <PengingatScreen onNavigate={selectTab} />}
              {activeTab === 'riwayat' && <RiwayatScreen />}
              {activeTab === 'backup' && <BackupAndTutupBukuScreen />}
              {activeTab === 'authority' && <AuthorityScreen />}
            </div>
          </Suspense>
        </main>

        {showScrollTop && (
          <button
            type="button"
            onClick={() => {
              const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
              window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
            }}
            aria-label="Kembali ke atas"
            title="Kembali ke atas"
            className="btn-press no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5 right-4 z-20 min-w-[44px] min-h-[44px] rounded-full bg-[#112822] hover:bg-[#1F443A] text-white border border-[#1F443A] shadow-lg flex items-center justify-center"
          >
            <ArrowUp className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
  );
};

export default function App() {
  return (
    <FeedbackProvider>
      <StoreProvider>
        <MainLayout />
      </StoreProvider>
    </FeedbackProvider>
  );
}
