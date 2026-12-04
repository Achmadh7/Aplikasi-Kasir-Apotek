import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  dayKeyID,
  monthKeyID,
  namaBulanIndonesia,
  mergeClosedIntoPastMonths,
} from '../types';
import { PageHeader, useJakartaDayKey } from './ScreenShared';
import { Upload, Download, Lock, Unlock, Calendar } from 'lucide-react';

function getPastMonthsList(count = 12): string[] {
  const list: string[] = [];
  const nowM = monthKeyID(new Date());
  let [y, m] = nowM.split('-').map(Number);
  for (let i = 0; i < count; i++) {
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    list.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return list;
}

export const BackupAndTutupBukuScreen: React.FC = () => {
  const {
    currentRole,
    closedMonths,
    tutupBulan,
    bukaBulan,
    exportBackupJson,
    importBackupJson,
    resetAllData,
  } = useStore();
  const isOwner = currentRole === 'owner';
  const { notify, askConfirm } = useFeedback();
  const todayKey = useJakartaDayKey();
  const pastMonths = useMemo(
    () =>
      mergeClosedIntoPastMonths(
        getPastMonthsList(12),
        closedMonths,
        todayKey.slice(0, 7)
      ),
    [closedMonths, todayKey]
  );

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-apotek-lestari-${dayKeyID()}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('File backup JSON berhasil diunduh', 'success');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawText = String(reader.result || '');
      askConfirm(
        'Perhatian: Restore akan MENGGANTI seluruh data saat ini dengan isi file backup. Lanjutkan?',
        () => {
          try {
            const summary = importBackupJson(rawText);
            notify('Restore backup berhasil', 'success', { detail: summary });
          } catch (err: any) {
            notify('Restore gagal: ' + err.message, 'error');
          }
        },
        { title: 'Konfirmasi Restore', danger: true, confirmLabel: 'Restore' }
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backup Data & Tutup Buku Bulanan"
        subtitle="Kompatibel penuh dengan file Backup JSON aplikasi Android Apotek Lestari"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-5 space-y-4 shadow-[0_1px_2px_rgba(17,40,34,0.04)]">
          <h2 className="font-extrabold text-base text-[#112822]">
            Backup &amp; Restore (.json Android / Web)
          </h2>
          <p className="text-xs text-[#57534E]">
            File JSON dari Web ini bisa di-restore langsung di aplikasi Android, dan file backup dari HP Android juga bisa di-restore di sini.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="btn-press min-h-[44px] px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-2"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Unduh Backup (.json)
            </button>
            {isOwner && (
              <label className="btn-press min-h-[44px] cursor-pointer px-4 py-2.5 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#6E8779] text-[#1A1816] text-xs font-semibold flex items-center gap-2">
                <Upload className="w-4 h-4" aria-hidden="true" /> Restore dari File (.json)
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {isOwner ? (
            <div className="pt-4 border-t border-[#DCE5DF]">
              <button
                type="button"
                onClick={() =>
                  askConfirm(
                    'PERINGATAN: Hapus SEMUA data lokal dan cloud secara permanen?',
                    async () => {
                      try {
                        await resetAllData();
                        notify('Semua data telah direset', 'info');
                      } catch (err: any) {
                        notify(err?.message || 'Gagal mereset data', 'error');
                      }
                    },
                    { title: 'Reset Semua Data', danger: true, confirmLabel: 'Reset Permanen' }
                  )
                }
                className="btn-press min-h-[44px] px-4 py-2 rounded-xl bg-[#FEF2F2] border border-[#FCA5A5] hover:bg-[#FEE2E2] text-[#991B1B] text-xs font-bold"
              >
                Reset Semua Data
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#57534E] pt-2 border-t border-[#DCE5DF]">
              Restore backup dan Reset Semua Data hanya tersedia untuk akun Owner.
            </p>
          )}
        </div>

        <div className="rounded-2xl bg-[#FCFBF8] border border-[#CBD7D0] p-5 space-y-3 shadow-[0_1px_2px_rgba(17,40,34,0.04)]">
          <h2 className="font-extrabold text-base text-[#112822]">
            Tutup Buku Bulanan (Kunci Periode)
          </h2>
          <p className="text-xs text-[#57534E]">
            Bulan yang sudah ditutup terkunci dari penambahan/penghapusan kas, penjualan, dan faktur PBF.
          </p>
          <div className="space-y-2">
            {pastMonths.map((b) => {
              const locked = closedMonths.includes(b);
              return (
                <div
                  key={b}
                  className="surface-row-hover p-3 rounded-xl bg-[#F4F6F3] border border-[#DCE5DF] flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#57534E]" aria-hidden="true" />
                    <span className="font-bold text-sm text-[#1A1816]">
                      {namaBulanIndonesia(b)}
                    </span>
                  </div>
                  {isOwner ? (
                    locked ? (
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            bukaBulan(b);
                            notify(`${namaBulanIndonesia(b)} dibuka kembali`, 'info');
                          } catch (err: any) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="btn-press min-h-[44px] px-3 py-1.5 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] text-[#92400E] text-xs font-bold flex items-center gap-1.5"
                      >
                        <Unlock className="w-3.5 h-3.5" aria-hidden="true" /> Terkunci (Buka)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            tutupBulan(b);
                            notify(`${namaBulanIndonesia(b)} ditutup`, 'success');
                          } catch (err: any) {
                            notify(err.message, 'error');
                          }
                        }}
                        className="btn-press min-h-[44px] px-3 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Tutup Bulan
                      </button>
                    )
                  ) : (
                    <span
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
                        locked
                          ? 'bg-[#FEF3C7] border-[#FCD34D] text-[#92400E]'
                          : 'bg-white border-[#CBD7D0] text-[#57534E]'
                      }`}
                    >
                      {locked ? (
                        <>
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Terkunci
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" /> Terbuka
                        </>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {!isOwner && (
            <p className="text-xs text-[#57534E] pt-2 border-t border-[#DCE5DF]">
              Tutup dan buka buku bulanan hanya tersedia untuk akun Owner.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
