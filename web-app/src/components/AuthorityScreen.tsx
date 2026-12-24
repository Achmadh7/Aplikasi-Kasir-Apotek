import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, Plus, Trash2, Lock, KeyRound, Eye, EyeOff } from 'lucide-react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  PIN_MAX_FAILED_ATTEMPTS,
  readPinLockState,
  recordPinFailure,
  resolvePinAutoSubmitLength,
  writePinLockState,
} from '../types';
import { PageHeader } from './ScreenShared';
import { CapsuleBadge } from './CouiPrimitives';
import { PageSkeleton } from './Skeleton';
import {
  AuthorityPinConfig,
  AuthorityRole,
  fetchAuthorityPin,
  normalizeEmail,
  reauthenticateOwnerWithGoogle,
  saveAuthorityPin,
  verifyAuthorityPin,
} from '../firebase';

const UNLOCK_TTL_MS = 5 * 60 * 1000;
const cleanDigits = (value: string) => value.replace(/\D/g, '').slice(0, 6);

const getPinLockStorages = () =>
  typeof window === 'undefined'
    ? { local: null, session: null }
    : { local: window.localStorage, session: window.sessionStorage };

export const AuthorityScreen: React.FC = () => {
  const {
    user,
    authorityEmails,
    ownerEmails,
    currentRole,
    addAuthorityEmail,
    setAuthorityRole,
    removeAuthorityEmail,
  } = useStore();
  const { notify, askConfirm } = useFeedback();
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AuthorityRole>('kasir');
  const [saving, setSaving] = useState(false);

  const [pinConfig, setPinConfig] = useState<AuthorityPinConfig | null>(null);
  const [loadingPin, setLoadingPin] = useState(true);
  const [pinError, setPinError] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [showResetPin, setShowResetPin] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [inlinePinError, setInlinePinError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [focusedField, setFocusedField] = useState<'pin' | 'confirm' | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(() => {
    const s = getPinLockStorages();
    return readPinLockState(s.local, s.session).failedAttempts;
  });
  const [lockedUntil, setLockedUntil] = useState(() => {
    const s = getPinLockStorages();
    return readPinLockState(s.local, s.session).lockedUntil;
  });
  const [cooldownSec, setCooldownSec] = useState(() => {
    const s = getPinLockStorages();
    const until = readPinLockState(s.local, s.session).lockedUntil;
    const rem = Math.ceil((until - Date.now()) / 1000);
    return rem > 0 ? rem : 0;
  });

  const [showChangePin, setShowChangePin] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');

  const mountedRef = useRef(true);
  const blockingVerifyRef = useRef(false);
  const unlockTimerRef = useRef<number | null>(null);
  const failedAttemptsRef = useRef(failedAttempts);
  failedAttemptsRef.current = failedAttempts;

  const currentEmail = normalizeEmail(user?.email);
  const isOwner = currentRole === 'owner';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (unlockTimerRef.current !== null) {
        window.clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOwner) {
      setLoadingPin(false);
      setPinError(false);
      setPinConfig(null);
      return;
    }
    let active = true;
    fetchAuthorityPin()
      .then((cfg) => {
        if (!active) return;
        setPinConfig(cfg);
        setPinError(false);
      })
      .catch(() => {
        if (!active) return;
        setPinError(true);
        notify('Gagal memuat konfigurasi PIN Authority', 'error');
      })
      .finally(() => {
        if (active) setLoadingPin(false);
      });
    return () => {
      active = false;
    };
  }, [isOwner, notify]);

  useEffect(() => {
    if (!unlocked || !isOwner) return;
    const timer = window.setTimeout(() => {
      setUnlocked(false);
      setShowChangePin(false);
      notify('Menu Authority dikunci otomatis', 'info');
    }, UNLOCK_TTL_MS);
    return () => window.clearTimeout(timer);
  }, [unlocked, isOwner, notify]);

  useEffect(() => {
    if (!lockedUntil) return;
    const update = () => {
      const rem = Math.ceil((lockedUntil - Date.now()) / 1000);
      if (rem <= 0) {
        const s = getPinLockStorages();
        writePinLockState({ failedAttempts: 0, lockedUntil: 0 }, s.local, s.session);
        setLockedUntil(0);
        setCooldownSec(0);
        setFailedAttempts(0);
      } else {
        setCooldownSec(rem);
      }
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const triggerPinFeedback = useCallback(
    (msg: string) => {
      setInlinePinError(msg);
      setShaking(false);
      window.requestAnimationFrame(() => setShaking(true));
      notify(msg, 'error');
    },
    [notify]
  );

  const verifyPinAttempt = useCallback(
    async (candidate: string) => {
      const storages = getPinLockStorages();
      const persisted = readPinLockState(storages.local, storages.session);
      if (persisted.lockedUntil > Date.now()) {
        setLockedUntil(persisted.lockedUntil);
        setFailedAttempts(persisted.failedAttempts);
        return;
      }
      if (
        !pinConfig ||
        cooldownSec > 0 ||
        blockingVerifyRef.current ||
        unlockTimerRef.current !== null
      ) {
        return;
      }

      blockingVerifyRef.current = true;
      setInlinePinError(null);
      setVerifying(true);

      try {
        const ok = await verifyAuthorityPin(candidate, pinConfig);
        if (!mountedRef.current) return;

        if (ok) {
          setShaking(false);
          setInlinePinError(null);
          if (!pinConfig.pinLength && (candidate.length === 4 || candidate.length === 5 || candidate.length === 6)) {
            setPinConfig((prev) => (prev ? { ...prev, pinLength: candidate.length as 4 | 5 | 6 } : prev));
          }
          writePinLockState({ failedAttempts: 0, lockedUntil: 0 }, storages.local, storages.session);
          setFailedAttempts(0);
          const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          if (prefersReduced) {
            setPinInput('');
            setShowPin(false);
            setUnlocked(true);
            notify('Menu Authority terbuka selama 5 menit', 'success');
            return;
          }
          setUnlocking(true);
          unlockTimerRef.current = window.setTimeout(() => {
            unlockTimerRef.current = null;
            if (!mountedRef.current) return;
            setUnlocking(false);
            setPinInput('');
            setShowPin(false);
            setUnlocked(true);
            notify('Menu Authority terbuka selama 5 menit', 'success');
          }, 170);
          return;
        }

        const curStored = readPinLockState(storages.local, storages.session);
        const nextState = recordPinFailure({
          failedAttempts: Math.max(failedAttemptsRef.current, curStored.failedAttempts),
          lockedUntil: 0,
        });
        writePinLockState(nextState, storages.local, storages.session);
        setPinInput('');
        setFailedAttempts(nextState.failedAttempts);
        if (nextState.justLocked) {
          setLockedUntil(nextState.lockedUntil);
          triggerPinFeedback('Terlalu banyak percobaan salah. Tunggu 30 detik.');
        } else {
          triggerPinFeedback(`PIN salah (${nextState.failedAttempts}/${PIN_MAX_FAILED_ATTEMPTS}).`);
        }
      } catch (err: any) {
        if (!mountedRef.current) return;
        triggerPinFeedback(err?.message || 'Verifikasi PIN gagal.');
      } finally {
        blockingVerifyRef.current = false;
        if (mountedRef.current) setVerifying(false);
      }
    },
    [pinConfig, cooldownSec, notify, triggerPinFeedback]
  );

  const handleSetupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const isResetting = Boolean(pinConfig && showResetPin && isOwner);
    if (pinInput.length < 4) {
      triggerPinFeedback('PIN minimal 4 digit angka.');
      return;
    }
    if (pinInput !== confirmPin) {
      triggerPinFeedback('Konfirmasi PIN tidak cocok.');
      return;
    }
    setInlinePinError(null);
    setVerifying(true);
    try {
      if (isResetting) {
        await reauthenticateOwnerWithGoogle();
      }
      const saved = await saveAuthorityPin(pinInput);
      setPinConfig(saved);
      setPinInput('');
      setConfirmPin('');
      setShowPin(false);
      setFailedAttempts(0);
      setLockedUntil(0);
      {
        const s = getPinLockStorages();
        writePinLockState({ failedAttempts: 0, lockedUntil: 0 }, s.local, s.session);
      }
      setCooldownSec(0);
      setShowResetPin(false);
      setUnlocked(true);
      notify(isResetting ? 'PIN Authority berhasil direset' : 'PIN Authority berhasil dibuat', 'success');
    } catch (err: any) {
      triggerPinFeedback(err?.message || 'Gagal menyimpan PIN.');
    } finally {
      setVerifying(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinConfig || cooldownSec > 0 || unlocking || unlockTimerRef.current !== null) return;
    if (pinInput.length < 4) {
      triggerPinFeedback('Masukkan PIN 4 sampai 6 digit angka.');
      return;
    }
    await verifyPinAttempt(pinInput);
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !unlocked) return;
    if (newPin.length < 4) {
      notify('PIN baru minimal 4 digit angka', 'error');
      return;
    }
    if (newPin !== confirmNewPin) {
      notify('Konfirmasi PIN baru tidak cocok', 'error');
      return;
    }
    setSaving(true);
    try {
      await reauthenticateOwnerWithGoogle();
      const saved = await saveAuthorityPin(newPin);
      setPinConfig(saved);
      setNewPin('');
      setConfirmNewPin('');
      setShowChangePin(false);
      notify('PIN Authority berhasil diperbarui', 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal mengubah PIN', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="max-w-sm mx-auto mt-6">
        <div className="coui-card p-7 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F59E0B]/[0.15] text-[#B45309] flex items-center justify-center">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-extrabold text-[#0F172A]">
            Khusus Owner
          </h2>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Menu Authority dan daftar email akses terkunci khusus untuk akun Owner.
          </p>
        </div>
      </div>
    );
  }

  if (loadingPin) {
    return <PageSkeleton tab="authority" />;
  }

  if (pinError) {
    return (
      <div className="max-w-sm mx-auto mt-6">
        <div className="coui-card p-7 text-center space-y-3">
          <p className="font-display text-sm font-bold text-[#0F172A]">
            Tidak dapat memuat kunci Authority
          </p>
          <p className="text-xs text-[#64748B]">
            Periksa koneksi internet lalu coba lagi.
          </p>
          <button
            type="button"
            onClick={() => {
              setLoadingPin(true);
              setPinError(false);
              fetchAuthorityPin()
                .then((cfg) => setPinConfig(cfg))
                .catch(() => setPinError(true))
                .finally(() => setLoadingPin(false));
            }}
            className="btn-press coui-btn-primary min-h-[42px] px-5 py-2 rounded-full text-xs font-bold"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    const isSetup = !pinConfig;
    const isResetting = !isSetup && showResetPin && isOwner;
    const isSettingPin = isSetup || isResetting;
    const blocked = !isSettingPin && cooldownSec > 0;
    const targetPinLength = resolvePinAutoSubmitLength(pinConfig?.pinLength);

    const handlePinInputChange = (next: string) => {
      setPinInput(next);
      if (
        !isSettingPin &&
        pinConfig &&
        !verifying &&
        !blocked &&
        !unlocking &&
        next.length === targetPinLength
      ) {
        void verifyPinAttempt(next);
      }
    };

    const renderPinSlots = (
      id: string,
      value: string,
      onChangeVal: (next: string) => void,
      fieldKey: 'pin' | 'confirm',
      ariaLabel: string,
      disabled: boolean,
      autoFocusField = false
    ) => {
      const isFocused = focusedField === fieldKey;
      const activeIdx = Math.min(value.length, 5);
      return (
        <div
          className={`relative rounded-2xl focus-within:ring-2 focus-within:ring-[#10B981]/50 transition-shadow ${
            isFocused ? 'ring-2 ring-[#10B981]/25' : ''
          }`}
        >
          <div className="grid grid-cols-6 gap-2 pointer-events-none" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => {
              const filled = i < value.length;
              const optional = i >= 4;
              const isCurrent = isFocused && !disabled && i === activeIdx;
              return (
                <div
                  key={i}
                  className={`h-12 rounded-2xl border flex items-center justify-center text-base font-extrabold tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1.25,0.36,1)] ${
                    filled
                      ? unlocking
                        ? 'bg-gradient-to-b from-[#10B981] to-[#059669] border-transparent text-white scale-[1.04] shadow-md'
                        : 'bg-[#10B981]/[0.14] border-[#10B981]/50 text-[#047857]'
                      : isCurrent
                        ? 'bg-white border-[#059669] text-[#0F172A]'
                        : optional
                          ? 'bg-[#F4F6FA] border-dashed border-[#0F172A]/15 text-[#64748B]'
                          : 'bg-white border-[#0F172A]/12 text-[#64748B]'
                  } ${disabled && !unlocking ? 'opacity-60' : ''}`}
                >
                  {filled ? (
                    showPin ? (
                      <span className="pin-dot-pop font-mono">{value[i]}</span>
                    ) : (
                      <span
                        className={`pin-dot-pop w-2.5 h-2.5 rounded-full transition-colors duration-150 ${
                          unlocking ? 'bg-white' : 'bg-[#047857]'
                        }`}
                      />
                    )
                  ) : null}
                </div>
              );
            })}
          </div>
          <input
            id={id}
            type={showPin ? 'text' : 'password'}
            inputMode="numeric"
            autoComplete="off"
            autoFocus={autoFocusField}
            maxLength={6}
            value={value}
            onFocus={() => setFocusedField(fieldKey)}
            onBlur={() => setFocusedField((cur) => (cur === fieldKey ? null : cur))}
            onChange={(e) => {
              setInlinePinError(null);
              onChangeVal(cleanDigits(e.target.value));
            }}
            aria-label={ariaLabel}
            disabled={disabled}
            className="absolute inset-0 w-full h-full opacity-0 cursor-text focus:outline-none disabled:cursor-not-allowed"
          />
        </div>
      );
    };

    return (
      <div className="max-w-md mx-auto mt-4 sm:mt-8">
        <form
          onSubmit={isSettingPin ? handleSetupPin : handleUnlock}
          onAnimationEnd={() => setShaking(false)}
          data-unlocking={unlocking ? 'true' : undefined}
          className={`${
            shaking ? 'pin-shake' : ''
          } pin-lock-card liquid-glass-strong rounded-[30px] overflow-hidden`}
        >
          <div className="px-6 py-5 border-b border-[#0F172A]/[0.07] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                  unlocking
                    ? 'bg-gradient-to-b from-[#10B981] to-[#059669] text-white pin-unlock-icon shadow-md'
                    : 'bg-[#10B981]/[0.13] text-[#047857]'
                }`}
              >
                {unlocking ? (
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Lock className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-base font-extrabold text-[#0F172A] leading-tight truncate">
                  {unlocking
                    ? 'PIN Diterima'
                    : isSetup
                      ? 'Buat PIN Authority'
                      : isResetting
                        ? 'Ubah PIN Authority'
                        : 'Authority Terkunci'}
                </h1>
                <p className="text-xs text-[#64748B] mt-0.5 leading-snug">
                  {isSetup
                    ? 'Atur PIN 4 sampai 6 digit angka.'
                    : isResetting
                      ? 'Masukkan PIN baru 4–6 digit lalu verifikasi Google.'
                      : 'Masukkan PIN Anda, menu otomatis terbuka saat digit penuh.'}
                </p>
              </div>
            </div>
            <CapsuleBadge tone={unlocking ? 'emerald' : blocked ? 'red' : 'neutral'}>
              {unlocking ? 'Terbuka' : blocked ? `Tunggu ${cooldownSec}d` : isSettingPin ? 'Atur PIN' : 'Sesi 5 mnt'}
            </CapsuleBadge>
          </div>

          <div className="p-6 space-y-4">
            <div className="space-y-3 text-left">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="auth-pin-input" className="text-xs font-bold text-[#334155]">
                    {isSettingPin ? 'PIN Baru (4-6 digit)' : 'PIN Authority (4-6 digit)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="btn-press px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857] hover:bg-[#10B981]/[0.10]"
                  >
                    {showPin ? (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{showPin ? 'Sembunyikan' : 'Tampilkan'}</span>
                  </button>
                </div>
                {renderPinSlots(
                  'auth-pin-input',
                  pinInput,
                  handlePinInputChange,
                  'pin',
                  isSettingPin ? 'PIN baru 4 sampai 6 digit' : 'PIN Authority 4 sampai 6 digit',
                  verifying || blocked || unlocking,
                  true
                )}
              </div>

              {isSettingPin && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-pin-confirm" className="block text-xs font-bold text-[#334155]">
                    Ulangi PIN Baru
                  </label>
                  {renderPinSlots(
                    'auth-pin-confirm',
                    confirmPin,
                    setConfirmPin,
                    'confirm',
                    'Ulangi PIN baru 4 sampai 6 digit',
                    verifying,
                    false
                  )}
                </div>
              )}
            </div>

            {(inlinePinError || blocked) && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-2xl bg-[#EF4444]/[0.10] border border-[#EF4444]/25 px-4 py-2.5 text-xs font-semibold text-[#991B1B]"
              >
                {blocked
                  ? `Terlalu banyak percobaan salah. Tunggu ${cooldownSec} detik sebelum mencoba lagi.`
                  : inlinePinError}
              </div>
            )}

            <button
              type="submit"
              disabled={verifying || blocked || unlocking}
              className="btn-press coui-btn-primary w-full min-h-[48px] px-5 py-3 rounded-full text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {unlocking ? (
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              ) : (
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {unlocking
                  ? 'Membuka...'
                  : blocked
                    ? `Tunggu ${cooldownSec} detik...`
                    : verifying
                      ? 'Memproses...'
                      : isResetting
                        ? 'Reset & Buka'
                        : isSetup
                          ? 'Simpan & Buka'
                          : 'Buka Kunci'}
              </span>
            </button>

            {!isSetup && isOwner && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  disabled={unlocking}
                  onClick={() => {
                    setShowResetPin((v) => !v);
                    setPinInput('');
                    setConfirmPin('');
                    setInlinePinError(null);
                  }}
                  className="btn-press min-h-[40px] px-4 rounded-full text-xs font-bold text-[#047857] hover:bg-[#10B981]/[0.10] disabled:opacity-50"
                >
                  {isResetting ? 'Kembali ke Buka Kunci' : 'Ubah / Lupa PIN?'}
                </button>
              </div>
            )}
          </div>
        </form>
      </div>
    );
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setSaving(true);
    try {
      await addAuthorityEmail(newEmail, isOwner ? newRole : 'kasir');
      setNewEmail('');
      setNewRole('kasir');
      notify('Email berhasil ditambahkan ke Authority', 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal menambah email Authority', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (email: string, role: AuthorityRole) => {
    setSaving(true);
    try {
      await setAuthorityRole(email, role);
      notify(`Role ${email} diubah ke ${role === 'owner' ? 'Owner' : 'Kasir'}`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal mengubah role', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (email: string) => {
    setSaving(true);
    try {
      await removeAuthorityEmail(email);
      notify(`Email ${email} dihapus dari Authority`, 'success');
    } catch (err: any) {
      notify(err?.message || 'Gagal menghapus email Authority', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div key="authority-unlocked" className="anim-authority-unlock space-y-5">
      <PageHeader
        title="Authority Login"
        subtitle="Hanya email Google terdaftar di kolom Authority yang dapat masuk. Akun lain otomatis ditolak."
        action={
          <>
            <button
              type="button"
              onClick={() => {
                setShowChangePin((v) => !v);
                setNewPin('');
                setConfirmNewPin('');
              }}
              className="btn-press coui-btn-soft min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              Ubah PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setUnlocked(false);
                setShowChangePin(false);
              }}
              className="btn-press coui-btn-soft min-h-[42px] px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Kunci Halaman
            </button>
          </>
        }
      />

      {showChangePin && (
        <div className="coui-card p-5 space-y-3">
          <p className="font-display text-sm font-extrabold text-[#0F172A]">
            Ubah PIN Authority (4-6 Digit)
          </p>
          <form
            onSubmit={handleChangePin}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <label htmlFor="auth-new-pin" className="sr-only">
              PIN baru (4 sampai 6 digit)
            </label>
            <input
              id="auth-new-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(cleanDigits(e.target.value))}
              placeholder="PIN baru (4-6 digit)"
              className="coui-input flex-1 text-sm"
            />
            <label htmlFor="auth-confirm-new-pin" className="sr-only">
              Ulangi PIN baru
            </label>
            <input
              id="auth-confirm-new-pin"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={6}
              value={confirmNewPin}
              onChange={(e) => setConfirmNewPin(cleanDigits(e.target.value))}
              placeholder="Ulangi PIN baru"
              className="coui-input flex-1 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="btn-press coui-btn-primary min-h-[44px] px-6 py-2 rounded-full text-xs font-bold disabled:opacity-60 shrink-0"
            >
              Simpan PIN
            </button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4 min-w-0">
          <div className="coui-card p-5 space-y-3.5">
            <div>
              <h2 className="font-display font-bold text-base text-[#0F172A]">
                Tambah Email Akses Baru
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Tentukan akun Google dan peran (Owner / Kasir) yang diizinkan membuka aplikasi.
              </p>
            </div>
            <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="auth-new-email" className="sr-only">
                Email Google baru
              </label>
              <input
                id="auth-new-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="Tambah email Google (contoh: kasir@gmail.com)"
                className="coui-input flex-1 text-sm"
              />
              <label htmlFor="auth-new-role" className="sr-only">
                Role akun baru
              </label>
              <select
                id="auth-new-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AuthorityRole)}
                disabled={saving}
                className="coui-input sm:w-28 text-sm font-semibold"
              >
                <option value="kasir">Kasir</option>
                <option value="owner">Owner</option>
              </select>
              <button
                type="submit"
                disabled={saving}
                className="btn-press coui-btn-primary min-h-[44px] px-5 py-2.5 rounded-full text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Tambah
              </button>
            </form>
          </div>

          <div className="coui-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#0F172A]/[0.07] bg-[#F4F6FA] flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Kolom Authority (Email Diizinkan)
              </span>
              <CapsuleBadge tone="neutral" className="tabular-nums">
                {authorityEmails.length} akun
              </CapsuleBadge>
            </div>

            <div className="divide-y divide-[#0F172A]/[0.06]">
              {authorityEmails.map((email) => {
                const isCurrent = email === currentEmail;
                const isEmailOwner = ownerEmails.includes(email);
                const isLastOwner = isEmailOwner && ownerEmails.length <= 1;
                const disableDelete =
                  saving || authorityEmails.length <= 1 || isLastOwner;
                return (
                  <div
                    key={email}
                    className="surface-row-hover px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[#0F172A] break-all">
                        {email}
                      </span>
                      <CapsuleBadge tone={isEmailOwner ? 'amber' : 'neutral'}>
                        {isEmailOwner ? 'Owner' : 'Kasir'}
                      </CapsuleBadge>
                      {isCurrent && (
                        <CapsuleBadge tone="emerald">Sedang Login</CapsuleBadge>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Ubah role untuk ${email}`}
                        value={isEmailOwner ? 'owner' : 'kasir'}
                        onChange={(e) => handleRoleChange(email, e.target.value as AuthorityRole)}
                        disabled={saving || isLastOwner}
                        title={isLastOwner ? 'Minimal harus tersisa 1 Owner' : 'Ubah role akun'}
                        className="min-h-[38px] px-3 py-1 rounded-full border border-[#0F172A]/[0.12] bg-white text-xs font-semibold text-[#0F172A] disabled:opacity-45"
                      >
                        <option value="owner">Owner</option>
                        <option value="kasir">Kasir</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          askConfirm(
                            `Cabut akses email "${email}" dari Apotek Lestari?`,
                            () => void handleRemove(email),
                            { title: 'Cabut Akses Authority', danger: true, confirmLabel: 'Cabut Akses' }
                          )
                        }
                        disabled={disableDelete}
                        aria-label={`Hapus ${email}`}
                        title={
                          authorityEmails.length <= 1
                            ? 'Minimal harus tersisa 1 email'
                            : isLastOwner
                              ? 'Minimal harus tersisa 1 Owner'
                              : 'Hapus dari Authority'
                        }
                        className="btn-press w-9 h-9 flex items-center justify-center rounded-full text-[#DC2626] hover:bg-[#EF4444]/[0.12] disabled:opacity-35 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 coui-card p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#10B981]/[0.13] text-[#047857] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-[#0F172A]">
                Ringkasan Keamanan
              </h2>
              <p className="text-xs text-[#64748B]">Perlindungan akses halaman &amp; peran staf</p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#10B981]/[0.10] border border-[#10B981]/20 space-y-1">
            <p className="text-xs font-bold text-[#047857]">PIN Pengaman Aktif (Auto-Unlock)</p>
            <p className="text-xs text-[#334155] leading-relaxed">
              Sesi Authority otomatis terkunci setelah 5 menit atau segera saat Owner menekan tombol Kunci Halaman.
            </p>
          </div>

          <div className="coui-list p-4 text-xs text-[#64748B] space-y-1.5 leading-relaxed">
            <p className="font-bold text-[#0F172A]">Pembagian Peran:</p>
            <p>
              <strong className="text-[#0F172A]">Owner:</strong> Akses penuh termasuk Laporan Laba, Tutup Buku, dan kelola Authority.
            </p>
            <p>
              <strong className="text-[#0F172A]">Kasir:</strong> Fokus layanan harian di Kasir, Stok Obat, Keuangan, dan Riwayat.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setUnlocked(false);
              setShowChangePin(false);
            }}
            className="btn-press coui-btn-soft w-full min-h-[44px] px-4 py-2 rounded-full text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Kunci Halaman Sekarang
          </button>
        </div>
      </div>
    </div>
  );
};
