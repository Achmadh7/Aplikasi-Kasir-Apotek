import React, { useMemo } from 'react';
import { useStore } from '../store';
import { useFeedback } from './Feedback';
import {
  monthKeyID,
  namaBulanIndonesia,
  mergeClosedIntoPastMonths,
} from '../types';
import { PageHeader, useJakartaDayKey } from './ScreenShared';
import { CapsuleBadge } from './CouiPrimitives';
import { Lock, Unlock, Calendar } from 'lucide-react';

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
  } = useStore();
  const isOwner = currentRole === 'owner';
  const { notify } = useFeedback();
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

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tutup Buku Bulanan"
        subtitle="Kunci periode yang sudah selesai agar kas, penjualan, dan faktur PBF tidak berubah"
      />

      <div className="coui-card p-6 space-y-3.5 max-w-3xl">
        <div>
          <h2 className="font-display font-extrabold text-base text-[#1A1A1A]">
            Daftar Periode (Kunci Bulan)
          </h2>
          <p className="text-xs text-[#757575] mt-1 leading-relaxed">
            Bulan yang sudah ditutup terkunci dari penambahan atau penghapusan
            kas, penjualan, dan faktur PBF. Backup &amp; Restore JSON tersedia
            di tab Ekspor Data.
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
                  <Calendar className="w-4 h-4 text-[#757575]" aria-hidden="true" />
                  <span className="font-bold text-sm text-[#1A1A1A]">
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
                      className="btn-press min-h-[38px] px-4 py-1.5 rounded-full bg-[#FF7700]/[0.15] text-[#8F4100] text-xs font-bold flex items-center gap-1.5"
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
          <p className="text-xs text-[#757575] pt-2">
            Tutup dan buka buku bulanan hanya tersedia untuk akun Owner.
          </p>
        )}
      </div>
    </div>
  );
};
