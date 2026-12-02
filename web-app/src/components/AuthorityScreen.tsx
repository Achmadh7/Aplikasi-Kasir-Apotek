import React, { useEffect, useState } from 'react';
import { ShieldCheck, Plus, Trash2, Lock, KeyRound, Eye, EyeOff } from 'lucide-react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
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
const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_MS = 30 * 1000;
const PIN_LOCK_STORAGE_KEY = 'apotek_lestari_pin_lock_until';
const cleanDigits = (value: string) => value.replace(/\D/g, '').slice(0, 6);

function readPersistedLockUntil(): number {
  try {
    const raw = Number(sessionStorage.getItem(PIN_LOCK_STORAGE_KEY) || 0);
    return Number.isFinite(raw) && raw > Date.now() ? raw : 0;
  } catch {
    return 0;
  }
}

function writePersistedLockUntil(until: number) {
  try {
    if (until > Date.now()) {
      sessionStorage.setItem(PIN_LOCK_STORAGE_KEY, String(until));
    } else {
      sessionStorage.removeItem(PIN_LOCK_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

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
  const { notify } = useFeedback();
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AuthorityRole>('kasir');
  const [saving, setSaving] = useState(false);

  const [pinConfig, setPinConfig] = useState<AuthorityPinConfig | null>(null);
  const [loadingPin, setLoadingPin] = useState(true);
  const [pinError, setPinError] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [showResetPin, setShowResetPin] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [inlinePinError, setInlinePinError] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [focusedField, setFocusedField] = useState<'pin' | 'confirm' | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(() => readPersistedLockUntil());
  const [cooldownSec, setCooldownSec] = useState(() => {
    const rem = Math.ceil((readPersistedLockUntil() - Date.now()) / 1000);
    return rem > 0 ? rem : 0;
  });

  const [showChangePin, setShowChangePin] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');

  const currentEmail = normalizeEmail(user?.email);
  const isOwner = currentRole === 'owner';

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
        setLockedUntil(0);
        writePersistedLockUntil(0);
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

  const triggerPinFeedback = (msg: string) => {
    setInlinePinError(msg);
    setShaking(false);
    window.requestAnimationFrame(() => setShaking(true));
    notify(msg, 'error');
  };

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
      writePersistedLockUntil(0);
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
    if (!pinConfig || cooldownSec > 0) return;
    if (pinInput.length < 4) {
      triggerPinFeedback('Masukkan PIN 4 sampai 6 digit angka.');
      return;
    }
    setInlinePinError(null);
    setVerifying(true);
    try {
      const ok = await verifyAuthorityPin(pinInput, pinConfig);
      if (ok) {
        setPinInput('');
        setShowPin(false);
        setInlinePinError(null);
        setFailedAttempts(0);
        setUnlocked(true);
        notify('Menu Authority terbuka selama 5 menit', 'success');
      } else {
        const nextFails = failedAttempts + 1;
        setPinInput('');
        if (nextFails >= MAX_FAILED_ATTEMPTS) {
          const until = Date.now() + COOLDOWN_MS;
          setLockedUntil(until);
          writePersistedLockUntil(until);
          setFailedAttempts(nextFails);
          triggerPinFeedback('Terlalu banyak percobaan salah. Tunggu 30 detik.');
        } else {
          setFailedAttempts(nextFails);
          triggerPinFeedback(`PIN salah (${nextFails}/${MAX_FAILED_ATTEMPTS}).`);
        }
      }
    } catch (err: any) {
      triggerPinFeedback(err?.message || 'Verifikasi PIN gagal.');
    } finally {
      setVerifying(false);
    }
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
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-6 shadow-[0_1px_2px_rgba(20,46,39,0.04)] text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FEF3C7] text-[#92400E] flex items-center justify-center">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold text-[#142E27]">
            Khusus Owner
          </h2>
          <p className="text-xs text-[#57534E]">
            Menu Authority dan daftar email akses terkunci khusus untuk akun Owner.
          </p>
        </div>
      </div>
    );
  }

  if (loadingPin) {
    return (
      <div className="max-w-sm mx-auto mt-6">
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-6 text-center text-xs font-semibold text-[#57534E]">
          Memuat kunci Authority...
        </div>
      </div>
    );
  }

  if (pinError) {
    return (
      <div className="max-w-sm mx-auto mt-6">
        <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[#1C1917]">
            Tidak dapat memuat kunci Authority
          </p>
          <p className="text-xs text-[#57534E]">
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
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold transition"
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
          className={`relative rounded-xl focus-within:ring-2 focus-within:ring-[#15803D] focus-within:ring-offset-2 focus-within:ring-offset-[#FAF8F4] transition-shadow ${
            isFocused ? 'ring-2 ring-[#15803D]/25' : ''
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
                  className={`h-11 rounded-xl border flex items-center justify-center text-base font-extrabold tabular-nums transition-colors duration-150 ${
                    filled
                      ? 'bg-[#DCFCE7] border-[#15803D] text-[#142E27]'
                      : isCurrent
                        ? 'bg-white border-[#15803D] text-[#1C1917]'
                        : optional
                          ? 'bg-[#F6F4EF] border-dashed border-[#B7D6C3] text-[#57534E]'
                          : 'bg-white border-[#B7D6C3] text-[#57534E]'
                  } ${disabled ? 'opacity-60' : ''}`}
                >
                  {filled ? (
                    showPin ? (
                      <span>{value[i]}</span>
                    ) : (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#142E27]" />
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
      <div className="max-w-md mx-auto mt-2 sm:mt-6">
        <form
          onSubmit={isSettingPin ? handleSetupPin : handleUnlock}
          onAnimationEnd={() => setShaking(false)}
          className={`${
            shaking ? 'pin-shake' : ''
          } rounded-2xl border border-[#B7D6C3] bg-[#FAF8F4] overflow-hidden shadow-sm`}
        >
          <div className="bg-[#142E27] text-white px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/10 text-[#86EFAC] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-extrabold leading-tight truncate">
                  {isSetup
                    ? 'Buat PIN Authority'
                    : isResetting
                      ? 'Ubah PIN Authority'
                      : 'Authority Terkunci'}
                </h1>
                <p className="text-xs text-[#B7D6C3] mt-0.5 leading-snug">
                  {isSetup
                    ? 'Atur PIN 4 sampai 6 digit angka.'
                    : isResetting
                      ? 'Masukkan PIN baru 4 sampai 6 digit lalu verifikasi Google.'
                      : 'Masukkan PIN 4 sampai 6 digit untuk mengelola akses email.'}
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                blocked
                  ? 'bg-[#FEE2E2] text-[#991B1B]'
                  : 'bg-white/10 text-[#DCFCE7]'
              }`}
            >
              {blocked ? `Tunggu ${cooldownSec}d` : isSettingPin ? 'Atur PIN' : 'Sesi 5 mnt'}
            </span>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <div className="space-y-3 text-left">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="auth-pin-input" className="text-xs font-bold text-[#1C1917]">
                    {isSettingPin ? 'PIN Baru (4-6 digit)' : 'PIN Authority (4-6 digit)'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    className="min-h-[44px] px-2.5 -mr-2 inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold text-[#166534] hover:bg-[#EEF3EF] transition-colors"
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
                  setPinInput,
                  'pin',
                  isSettingPin ? 'PIN baru 4 sampai 6 digit' : 'PIN Authority 4 sampai 6 digit',
                  verifying || blocked,
                  true
                )}
              </div>

              {isSettingPin && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-pin-confirm" className="block text-xs font-bold text-[#1C1917]">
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
                className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]"
              >
                {blocked
                  ? `Terlalu banyak percobaan salah. Tunggu ${cooldownSec} detik sebelum mencoba lagi.`
                  : inlinePinError}
              </div>
            )}

            <button
              type="submit"
              disabled={verifying || blocked}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#15803D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F4] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" />
              <span>
                {blocked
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
                  onClick={() => {
                    setShowResetPin((v) => !v);
                    setPinInput('');
                    setConfirmPin('');
                    setInlinePinError(null);
                  }}
                  className="min-h-[44px] px-4 rounded-xl text-xs font-bold text-[#166534] hover:bg-[#EEF3EF] transition-colors"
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
    <div className="space-y-5 max-w-2xl">
      <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] p-5 shadow-[0_1px_2px_rgba(20,46,39,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-[#DCFCE7] text-[#166534] shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#142E27]">
                Authority Login
              </h2>
              <p className="text-xs text-[#57534E]">
                Hanya email Google di kolom Authority di bawah ini yang bisa masuk. Akun lain otomatis terpental keluar.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowChangePin((v) => !v);
                setNewPin('');
                setConfirmNewPin('');
              }}
              className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-xs font-semibold text-[#1C1917] flex items-center gap-1.5 transition-colors"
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
              className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-xs font-semibold text-[#1C1917] flex items-center gap-1.5 transition-colors"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Kunci
            </button>
          </div>
        </div>

        {showChangePin && (
          <form
            onSubmit={handleChangePin}
            className="mt-3 p-3 rounded-xl bg-[#EEF3EF] border border-[#CBD7D0] flex flex-col sm:flex-row gap-2"
          >
            <label htmlFor="auth-new-pin" className="sr-only">
              PIN baru (4 sampai 6 digit)
            </label>
            <input
              id="auth-new-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(cleanDigits(e.target.value))}
              placeholder="PIN baru (4-6 digit)"
              className="flex-1 min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl border border-[#758E80] bg-white text-sm text-[#1C1917] placeholder:text-[#57534E] focus:ring-2 focus:ring-[#15803D]"
            />
            <label htmlFor="auth-confirm-new-pin" className="sr-only">
              Ulangi PIN baru
            </label>
            <input
              id="auth-confirm-new-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={confirmNewPin}
              onChange={(e) => setConfirmNewPin(cleanDigits(e.target.value))}
              placeholder="Ulangi PIN baru"
              className="flex-1 min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl border border-[#758E80] bg-white text-sm text-[#1C1917] placeholder:text-[#57534E] focus:ring-2 focus:ring-[#15803D]"
            />
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold disabled:opacity-60 transition-colors shrink-0"
            >
              Simpan PIN
            </button>
          </form>
        )}

        <form onSubmit={handleAdd} className="mt-4 flex flex-col sm:flex-row gap-2">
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
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#758E80] bg-white text-sm text-[#1C1917] placeholder:text-[#57534E] focus:ring-2 focus:ring-[#15803D]"
          />
          <label htmlFor="auth-new-role" className="sr-only">
            Role akun baru
          </label>
          <select
            id="auth-new-role"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as AuthorityRole)}
            disabled={saving}
            className="min-h-[44px] px-3 py-2.5 rounded-xl border border-[#758E80] bg-white text-sm font-semibold text-[#1C1917] focus:ring-2 focus:ring-[#15803D]"
          >
            <option value="kasir">Kasir</option>
            <option value="owner">Owner</option>
          </select>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Tambah
          </button>
        </form>
      </div>

      <div className="rounded-2xl bg-[#FAF8F4] border border-[#CBD7D0] overflow-hidden shadow-[0_1px_2px_rgba(20,46,39,0.04)]">
        <div className="px-5 py-3 border-b border-[#CBD7D0] bg-[#EEF3EF] flex items-center justify-between">
          <span className="text-xs font-semibold text-[#1C1917]">
            Kolom Authority (Email Diizinkan)
          </span>
          <span className="text-xs font-bold text-[#1C1917] tabular-nums">
            {authorityEmails.length} akun
          </span>
        </div>

        <div className="divide-y divide-[#DCE5DF]">
          {authorityEmails.map((email) => {
            const isCurrent = email === currentEmail;
            const isEmailOwner = ownerEmails.includes(email);
            const isLastOwner = isEmailOwner && ownerEmails.length <= 1;
            const disableDelete =
              saving || authorityEmails.length <= 1 || isLastOwner;
            return (
              <div
                key={email}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-[#1C1917] truncate">
                    {email}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-semibold shrink-0 border ${
                      isEmailOwner
                        ? 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]'
                        : 'bg-[#EEF3EF] text-[#1C1917] border-[#CBD7D0]'
                    }`}
                  >
                    {isEmailOwner ? 'Owner' : 'Kasir'}
                  </span>
                  {isCurrent && (
                    <span className="px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] text-xs font-semibold shrink-0">
                      Sedang Login
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    aria-label={`Ubah role untuk ${email}`}
                    value={isEmailOwner ? 'owner' : 'kasir'}
                    onChange={(e) => handleRoleChange(email, e.target.value as AuthorityRole)}
                    disabled={saving || isLastOwner}
                    title={isLastOwner ? 'Minimal harus tersisa 1 Owner' : 'Ubah role akun'}
                    className="min-h-[44px] px-2.5 py-1.5 rounded-xl border border-[#758E80] bg-white text-xs font-semibold text-[#1C1917] disabled:opacity-45"
                  >
                    <option value="owner">Owner</option>
                    <option value="kasir">Kasir</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleRemove(email)}
                    disabled={disableDelete}
                    aria-label={`Hapus ${email}`}
                    title={
                      authorityEmails.length <= 1
                        ? 'Minimal harus tersisa 1 email'
                        : isLastOwner
                          ? 'Minimal harus tersisa 1 Owner'
                          : 'Hapus dari Authority'
                    }
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#BA1A1A] hover:bg-red-500/10 disabled:opacity-35 transition shrink-0"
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
  );
};
