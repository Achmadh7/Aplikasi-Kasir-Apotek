import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { StoreProvider, useStore } from './store';
import { loginWithGoogle } from './firebase';
import { daysUntilExpiry, formatAuthError, AuthErrorInfo } from './types';
import { FeedbackProvider, useFeedback, useEscapeLayer, useExitPresence } from './components/Feedback';
import { AppBootSkeleton, PageSkeleton } from './components/Skeleton';
import { WelcomePortal } from './components/WelcomePortal';
import { CouiSwitch } from './components/CouiPrimitives';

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
  LogOut,
  LayoutGrid,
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
const DOCK_PRIMARY_IDS = new Set(['beranda', 'kasir', 'stok']);

const MainLayout: React.FC = () => {
  const {
    user,
    authLoading,
    authError: storeAuthError,
    clearAuthError,
    currentRole,
    syncStatus,
    syncSilent,
    syncMessage,
    autoSync,
    setAutoSync,
    medicines,
    purchases,
    logoutAndClear,
  } = useStore();
  const { notify, dismissByKey } = useFeedback();
  const [activeTab, setActiveTab] = useState('beranda');
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorInfo | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const prevSyncStatus = useRef(syncStatus);
  const authReadyRef = useRef(false);
  const prevUserKeyRef = useRef<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    if (moreSheetOpen && window.innerWidth < 1280) {
      html.style.overflow = 'hidden';
    } else {
      html.style.overflow = '';
    }
    return () => {
      html.style.overflow = '';
    };
  }, [moreSheetOpen]);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 360;
      setShowScrollTop((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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

  const accountMenuPresence = useExitPresence(accountMenuOpen, 125);
  const moreSheetPresence = useExitPresence(moreSheetOpen, 190);

  useEscapeLayer(moreSheetOpen && !moreSheetPresence.closing, () => setMoreSheetOpen(false));
  useEscapeLayer(accountMenuOpen && !accountMenuPresence.closing, () => setAccountMenuOpen(false));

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
    setMoreSheetOpen(false);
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
      ? 'bg-[#007AFF] shadow-[0_0_0_3px_rgba(0,122,255,0.16)] animate-pulse'
      : syncStatus === 'GAGAL'
        ? 'bg-[#DC2626] shadow-[0_0_0_3px_rgba(220,38,38,0.16)]'
        : 'bg-[#10B981] shadow-[0_0_0_3px_rgba(16,185,129,0.18)]';

  const statusLabel =
    syncStatus === 'PROSES'
      ? 'Menyinkronkan...'
      : syncStatus === 'GAGAL'
        ? 'Sync Gagal'
        : 'Online';

  const renderAccountPill = () => (
    <div className="relative" data-account-menu>
      <button
        type="button"
        onClick={() => setAccountMenuOpen((prev) => !prev)}
        aria-expanded={accountMenuOpen}
        aria-haspopup="menu"
        className="btn-press min-h-[42px] flex items-center gap-2 rounded-full bg-white/90 hover:bg-white border border-[#0F172A]/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_4px_12px_-4px_rgba(15,23,42,0.1)] text-[#0F172A] pl-3 pr-2 py-1.5"
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
        <span className="text-xs font-semibold whitespace-nowrap hidden sm:inline">{statusLabel}</span>
        <span className="w-6 h-6 rounded-full bg-gradient-to-b from-[#10B981] to-[#059669] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
          {userInitials}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#64748B] transition-transform duration-200 ease-[cubic-bezier(0.22,1.25,0.36,1)] ${accountMenuOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {accountMenuPresence.mounted && (
        <div
          role="menu"
          data-closing={accountMenuPresence.closing ? 'true' : undefined}
          aria-hidden={accountMenuPresence.closing || undefined}
          className="menu-popover absolute right-0 mt-2 w-72 rounded-[24px] liquid-glass-strong p-3 z-50 text-left text-[#0F172A]"
        >
          <div className="coui-list">
            <div className="coui-list-row px-3.5 py-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                Akun Terhubung ({currentRole === 'owner' ? 'Owner' : 'Kasir'})
              </p>
              <p className="text-xs font-semibold text-[#0F172A] truncate mt-0.5" title={user?.email || ''}>
                {user?.email || 'Akun Google'}
              </p>
            </div>

            <div className="coui-list-row px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0F172A]">Auto-Sync</p>
                <p className="text-[11px] text-[#64748B] truncate">
                  {autoSync ? 'Sinkron otomatis aktif' : 'Sinkronisasi manual'}
                </p>
              </div>
              <CouiSwitch
                checked={autoSync}
                onToggle={() => setAutoSync(!autoSync)}
                ariaLabel="Toggle Auto-Sync"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setAccountMenuOpen(false);
              void logoutAndClear();
            }}
            className="btn-press mt-2.5 w-full min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 rounded-full text-xs font-bold text-[#991B1B] bg-[#EF4444]/[0.10] hover:bg-[#EF4444]/[0.16]"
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
    const activeError: AuthErrorInfo | null = storeAuthError
      ? { title: 'Akses ditolak', message: storeAuthError, tone: 'error' }
      : authError;

    return (
      <WelcomePortal
        loggingIn={loggingIn}
        activeError={activeError}
        onGoogleLogin={handleGoogleLogin}
        onDismissError={() => {
          setAuthError(null);
          clearAuthError();
        }}
      />
    );
  }

  const isMoreActive = !DOCK_PRIMARY_IDS.has(activeTab);

  return (
    <div className="relative min-h-[100dvh] flex flex-col xl:flex-row xl:p-4 xl:gap-4">
      <div className="coui-backdrop" aria-hidden="true" />

      {/* Mobile Sticky Liquid Glass Header */}
      <header className="no-print relative z-30 xl:hidden sticky top-2 mx-3 mt-2 rounded-[22px] liquid-glass px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo-512.jpg"
            alt="Logo Apotek Lestari"
            width={36}
            height={36}
            className="w-9 h-9 rounded-2xl object-cover shrink-0 shadow-sm ring-1 ring-[#0F172A]/10"
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-sm leading-tight text-[#0F172A] truncate">
              {activeNav.label}
            </p>
            <p className="text-[11px] text-[#64748B] truncate">
              Apotek Lestari &bull; {currentRole === 'owner' ? 'Owner' : 'Kasir'}
            </p>
          </div>
        </div>
        <div className="shrink-0">{renderAccountPill()}</div>
      </header>

      {/* Desktop Floating Liquid Glass Sidebar */}
      <aside
        aria-label="Navigasi Utama"
        className="no-print relative z-20 hidden xl:flex xl:sticky xl:top-4 xl:h-[calc(100dvh-2rem)] xl:w-64 rounded-[28px] liquid-glass flex-col justify-between p-4 shrink-0 overflow-y-auto"
      >
        <div>
          <div className="flex items-center gap-3 pb-4 mb-4 border-b border-[#0F172A]/[0.07]">
            <img
              src="/logo-512.jpg"
              alt="Logo Apotek Lestari"
              width={40}
              height={40}
              className="w-10 h-10 rounded-2xl object-cover shrink-0 shadow-sm ring-1 ring-[#0F172A]/10"
            />
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-[15px] leading-tight text-[#0F172A] truncate">
                Apotek Lestari
              </h1>
              <p className="text-xs text-[#64748B] truncate">
                Web POS &bull; {currentRole === 'owner' ? 'Owner' : 'Kasir'}
              </p>
            </div>
          </div>

          <nav className="flex flex-col gap-4">
            {NAV_GROUPS.map((group) => {
              const items = visibleNavItems.filter((item) => item.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="flex flex-col gap-1">
                  <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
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
                        className={`btn-press min-h-[42px] flex items-center justify-between px-2.5 py-2 rounded-2xl text-[13px] whitespace-nowrap ${
                          active
                            ? 'bg-white text-[#047857] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_6px_16px_-4px_rgba(15,23,42,0.12)] ring-1 ring-[#0F172A]/[0.06]'
                            : 'text-[#475569] font-semibold hover:bg-white/60 hover:text-[#0F172A]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-[10px] flex items-center justify-center shrink-0 transition-colors ${
                              active
                                ? 'bg-gradient-to-b from-[#10B981] to-[#059669] text-white shadow-[0_4px_10px_-2px_rgba(16,185,129,0.45)]'
                                : 'bg-[#0F172A]/[0.05] text-[#475569]'
                            }`}
                          >
                            <Icon className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'pengingat' && alertCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[#EF4444]/[0.13] text-[#DC2626] text-[11px] font-bold tabular-nums">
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

        <div className="mt-4 pt-3 border-t border-[#0F172A]/[0.07] px-2">
          <p className="text-[11px] font-semibold text-[#64748B]">
            COUI × UiUi Workspace
          </p>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <main className="relative z-10 flex-1 min-w-0 p-3 sm:p-5 pb-[calc(6.25rem+env(safe-area-inset-bottom))] xl:py-0 xl:px-1 max-w-7xl w-full mx-auto">
        <div className="no-print hidden xl:flex items-center justify-end gap-2.5 mb-3">
          {renderAccountPill()}
        </div>

        <Suspense fallback={<PageSkeleton tab={activeTab} />}>
          <div key={activeTab} className="anim-view-in">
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

      {/* Mobile Floating Liquid Glass Bottom Dock */}
      <nav
        aria-label="Navigasi cepat bawah"
        className="no-print xl:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-40 mx-auto max-w-md rounded-full liquid-glass-strong p-1.5 grid grid-cols-4 gap-1 shadow-[0_20px_44px_-12px_rgba(15,23,42,0.28)]"
      >
        {[
          { id: 'beranda', label: 'Beranda', icon: Home },
          { id: 'kasir', label: 'Kasir', icon: ShoppingCart },
          { id: 'stok', label: 'Stok', icon: Pill },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id && !moreSheetOpen;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`btn-press min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                active
                  ? 'bg-white text-[#047857] font-bold shadow-[0_4px_12px_-3px_rgba(15,23,42,0.14)] ring-1 ring-[#0F172A]/[0.06]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreSheetOpen((v) => !v)}
          aria-expanded={moreSheetOpen}
          className={`btn-press relative min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
            isMoreActive || moreSheetOpen
              ? 'bg-white text-[#047857] font-bold shadow-[0_4px_12px_-3px_rgba(15,23,42,0.14)] ring-1 ring-[#0F172A]/[0.06]'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <LayoutGrid className="w-4 h-4" aria-hidden="true" />
          <span>Lainnya</span>
          {alertCount > 0 && (
            <span className="absolute top-1.5 right-4 min-w-[16px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
              {alertCount > 99 ? '99+' : alertCount}
            </span>
          )}
        </button>
      </nav>

      {/* Mobile "Lainnya" Frosted Glass Sheet */}
      {moreSheetPresence.mounted && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu lainnya"
          data-closing={moreSheetPresence.closing ? 'true' : undefined}
          onClick={(e) => {
            if (!moreSheetPresence.closing && e.target === e.currentTarget) {
              setMoreSheetOpen(false);
            }
          }}
          className={`no-print modal-backdrop xl:hidden fixed inset-0 z-50 bg-[#0F172A]/35 backdrop-blur-sm flex items-end justify-center p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))] ${
            moreSheetPresence.closing ? 'pointer-events-none' : ''
          }`}
        >
          <div className="modal-panel w-full max-w-md liquid-glass-strong rounded-[28px] p-4 space-y-3 max-h-[75dvh] overflow-y-auto">
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="font-display font-extrabold text-base text-[#0F172A]">
                  Menu Lainnya
                </h2>
                <p className="text-xs text-[#64748B]">
                  Keuangan, PBF, Pengingat &amp; Pengaturan
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label="Tutup menu lainnya"
                className="btn-press min-w-[40px] min-h-[40px] rounded-full bg-[#0F172A]/[0.06] flex items-center justify-center text-[#0F172A]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="coui-list">
              {visibleNavItems
                .filter((item) => !DOCK_PRIMARY_IDS.has(item.id))
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`coui-list-row btn-press w-full min-h-[50px] px-4 py-2.5 flex items-center justify-between text-left ${
                        active ? 'bg-white text-[#047857]' : 'text-[#0F172A] hover:bg-white/70'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <span
                          className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                            active
                              ? 'bg-gradient-to-b from-[#10B981] to-[#059669] text-white'
                              : 'bg-[#0F172A]/[0.06] text-[#475569]'
                          }`}
                        >
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <span className="text-sm font-semibold">{item.label}</span>
                      </span>
                      {item.id === 'pengingat' && alertCount > 0 ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#EF4444]/[0.13] text-[#DC2626] text-xs font-bold tabular-nums">
                          {alertCount}
                        </span>
                      ) : active ? (
                        <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                      ) : null}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Scroll To Top Floating Glass Pill (Desktop / Above Dock on Mobile) */}
      <div
        data-visible={showScrollTop ? 'true' : 'false'}
        aria-hidden={!showScrollTop || undefined}
        className="scroll-top-wrap no-print fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] xl:bottom-5 right-4 z-20"
      >
        <button
          type="button"
          tabIndex={showScrollTop ? 0 : -1}
          onClick={() => {
            if (!showScrollTop) return;
            const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
          }}
          aria-label="Kembali ke atas"
          title="Kembali ke atas"
          className="btn-press min-w-[44px] min-h-[44px] rounded-full liquid-glass-strong hover:bg-white text-[#0F172A] flex items-center justify-center shadow-lg"
        >
          <ArrowUp className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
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
