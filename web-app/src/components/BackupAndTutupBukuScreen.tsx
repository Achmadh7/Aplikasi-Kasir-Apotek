import React, { useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  dayKeyID,
  monthKeyID,
  namaBulanIndonesia,
  mergeClosedIntoPastMonths,
} from '../types';
import { PageHeader, useJakartaDayKey } from './ScreenShared';
import { CapsuleBadge } from './CouiPrimitives';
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
    <div className="space-y-4">
      <PageHeader
        title="Backup Data & Tutup Buku Bulanan"
        subtitle="Kompatibel penuh dengan file Backup JSON aplikasi Android Apotek Lestari"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="coui-card p-6 space-y-4">
          <div>
            <h2 className="font-display font-extrabold text-base text-[#0F172A]">
              Backup &amp; Restore (.json Android / Web)
            </h2>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
              File JSON dari Web ini bisa di-restore langsung di aplikasi Android, dan file backup dari HP Android juga bisa di-restore di sini.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="btn-press coui-btn-primary min-h-[44px] px-5 py-2.5 rounded-full text-xs font-bold flex items-center gap-2"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Unduh Backup (.json)
            </button>
            {isOwner && (
              <label className="btn-press coui-btn-soft min-h-[44px] cursor-pointer px-5 py-2.5 rounded-full text-xs font-semibold flex items-center gap-2">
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
            <div className="pt-4 border-t border-[#0F172A]/[0.07]">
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
                className="btn-press min-h-[42px] px-5 py-2 rounded-full bg-[#EF4444]/[0.12] hover:bg-[#EF4444]/[0.18] text-[#DC2626] text-xs font-bold"
              >
                Reset Semua Data
              </button>
            </div>
          ) : (
            <p className="text-xs text-[#64748B] pt-3 border-t border-[#0F172A]/[0.07]">
              Restore backup dan Reset Semua Data hanya tersedia untuk akun Owner.
            </p>
          )}
        </div>

        <div className="coui-card p-6 space-y-3.5">
          <div>
            <h2 className="font-display font-extrabold text-base text-[#0F172A]">
              Tutup Buku Bulanan (Kunci Periode)
            </h2>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
              Bulan yang sudah ditutup terkunci dari penambahan/penghapusan kas, penjualan, dan faktur PBF.
            </p>
          </div>
          <div className="coui-list">
            {pastMonths.map((b) => {
              const locked = closedMonths.includes(b);
              return (
                <div
                  key={b}
                  className="coui-list-row surface-row-hover p-3.5 px-4 flex items-center justify-between gap-2 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                    <span className="font-bold text-sm text-[#0F172A]">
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
                        className="btn-press min-h-[38px] px-4 py-1.5 rounded-full bg-[#F59E0B]/[0.15] text-[#92400E] text-xs font-bold flex items-center gap-1.5"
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
                        className="btn-press coui-btn-primary min-h-[38px] px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5"
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Tutup Bulan
                      </button>
                    )
                  ) : (
                    <CapsuleBadge tone={locked ? 'amber' : 'neutral'}>
                      {locked ? (
                        <>
                          <Lock className="w-3 h-3" aria-hidden="true" /> Terkunci
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3 h-3" aria-hidden="true" /> Terbuka
                        </>
                      )}
                    </CapsuleBadge>
                  )}
                </div>
              );
            })}
          </div>
          {!isOwner && (
            <p className="text-xs text-[#64748B] pt-2">
              Tutup dan buka buku bulanan hanya tersedia untuk akun Owner.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
