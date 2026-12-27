import React from 'react';

const Bone: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`skeleton-shimmer max-w-full rounded-2xl ${className}`} />
);

export const PageSkeleton: React.FC<{ tab?: string }> = ({ tab = 'beranda' }) => {
  const isPos = tab === 'kasir';
  const isLaba = tab === 'laba';
  const isList = ['stok', 'riwayat', 'pbf', 'keuangan', 'pengingat'].includes(tab);
  const isPanel = tab === 'backup' || tab === 'ekspor';
  const isAuthority = tab === 'authority';

  return (
    <div
      className="space-y-4"
      role="status"
      aria-busy="true"
      aria-label="Memuat halaman..."
    >
      <div className="liquid-glass rounded-[24px] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Bone className="h-6 w-48" />
          <Bone className="h-3.5 w-60" />
        </div>
        {tab !== 'beranda' && <Bone className="h-10 w-36 rounded-full" />}
      </div>

      {isPos ? (
        <div className="coui-card p-5 space-y-4">
          <Bone className="h-11 w-full rounded-full" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="rounded-[20px] border border-[#1A1A1A]/[0.06] bg-[#FAFAFA] p-4 space-y-2.5"
              >
                <Bone className="h-4 w-3/4" />
                <Bone className="h-3 w-1/2" />
                <div className="flex items-center justify-between pt-1">
                  <Bone className="h-4 w-20" />
                  <Bone className="h-8 w-20 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : isList ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="coui-card p-4 space-y-2.5">
                <Bone className="h-3 w-20" />
                <Bone className="h-6 w-28" />
              </div>
            ))}
          </div>
          <div className="coui-card p-5 space-y-3">
            <div className="flex flex-wrap gap-2.5">
              <Bone className="h-10 flex-1 min-w-[200px] rounded-full" />
              <Bone className="h-10 w-32 rounded-full" />
            </div>
            <div className="space-y-2.5 pt-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <Bone key={i} className="h-14 w-full" />
              ))}
            </div>
          </div>
        </>
      ) : isLaba ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="coui-card p-5 space-y-2.5">
                <Bone className="h-3 w-24" />
                <Bone className="h-7 w-32" />
              </div>
            ))}
          </div>
          <div className="coui-card p-5 space-y-3">
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Bone key={i} className="h-10 w-24 rounded-full" />
              ))}
            </div>
            <div className="space-y-2.5 pt-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <Bone key={i} className="h-14 w-full" />
              ))}
            </div>
          </div>
        </>
      ) : isAuthority ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="coui-card lg:col-span-7 p-5 space-y-3.5">
            <Bone className="h-5 w-44" />
            <Bone className="h-11 w-full rounded-full" />
            {Array.from({ length: 3 }).map((_, i) => (
              <Bone key={i} className="h-14 w-full" />
            ))}
          </div>
          <div className="coui-card lg:col-span-5 p-5 space-y-3">
            <Bone className="h-5 w-40" />
            <Bone className="h-20 w-full" />
            <Bone className="h-24 w-full" />
          </div>
        </div>
      ) : isPanel ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="coui-card p-5 space-y-3.5">
              <Bone className="h-5 w-40" />
              <Bone className="h-3.5 w-3/4" />
              <Bone className="h-11 w-full" />
              <Bone className="h-10 w-36 rounded-full" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="coui-card min-w-0 overflow-hidden p-4 space-y-3">
                <Bone className="h-3.5 w-24" />
                <Bone className="h-7 w-28" />
                <Bone className="h-5 w-20 rounded-full" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="coui-card lg:col-span-7 p-5 space-y-4">
              <Bone className="h-5 w-40" />
              <Bone className="h-52 w-full" />
            </div>
            <div className="coui-card lg:col-span-5 p-5 space-y-3">
              <Bone className="h-5 w-36" />
              {Array.from({ length: 4 }).map((_, i) => (
                <Bone key={i} className="h-12 w-full" />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export const AppBootSkeleton: React.FC = () => (
  <div
    className="relative min-h-[100dvh] flex flex-col xl:flex-row xl:p-4 xl:gap-4"
    role="status"
    aria-busy="true"
    aria-label="Memuat aplikasi..."
  >
    <div className="coui-backdrop" aria-hidden="true" />
    <header className="relative z-10 xl:hidden sticky top-2 mx-3 mt-2 rounded-[22px] liquid-glass px-4 py-3 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <Bone className="h-9 w-9 rounded-2xl" />
        <div className="space-y-1.5">
          <Bone className="h-3.5 w-28" />
          <Bone className="h-2.5 w-20" />
        </div>
      </div>
      <Bone className="h-9 w-24 rounded-full" />
    </header>

    <aside className="relative z-10 hidden xl:flex xl:sticky xl:top-4 xl:h-[calc(100dvh-2rem)] xl:w-64 rounded-[28px] liquid-glass p-4 flex-col shrink-0">
      <div className="flex items-center gap-3 pb-4 mb-4 border-b border-[#1A1A1A]/[0.07]">
        <Bone className="w-10 h-10 rounded-2xl shrink-0" />
        <div className="space-y-1.5 flex-1">
          <Bone className="h-4 w-28" />
          <Bone className="h-2.5 w-20" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Bone key={i} className="h-10 w-full rounded-2xl" />
        ))}
      </div>
    </aside>

    <main className="relative z-10 flex-1 min-w-0 p-3.5 sm:p-6 xl:py-0 xl:px-1 max-w-7xl w-full mx-auto">
      <div className="hidden xl:flex items-center justify-end mb-3">
        <Bone className="h-10 w-44 rounded-full" />
      </div>
      <PageSkeleton tab="beranda" />
    </main>
  </div>
);
