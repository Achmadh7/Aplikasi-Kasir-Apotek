import React, { useCallback, useEffect, useRef, useState } from 'react';
import { nextProgressiveLimit, paginateSlice } from '../types';

export function useIsMdUp(): boolean {
  const [isMd, setIsMd] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsMd(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMd;
}

interface ProgressiveOptions {
  initial?: number;
  step?: number;
  resetKey?: string;
  scrollContainerRef?: React.RefObject<HTMLElement>;
}

/**
 * Incrementally slices large arrays so initial render, filtering, and scrolling
 * stay responsive, automatically expanding when the user scrolls near the end.
 */
export function useProgressiveList<T>(
  items: readonly T[],
  { initial = 60, step = 60, resetKey = '', scrollContainerRef }: ProgressiveOptions = {}
) {
  const [limit, setLimit] = useState(initial);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const total = items.length;
  const shownCount = Math.min(limit, total);
  const hasMore = shownCount < total;

  useEffect(() => {
    setLimit(initial);
    const el = scrollContainerRef?.current;
    if (el) el.scrollTop = 0;
  }, [resetKey, initial, scrollContainerRef]);

  const loadMore = useCallback(() => {
    setLimit((cur) => {
      const next = nextProgressiveLimit(cur, step, total);
      return next === cur ? cur : next;
    });
  }, [step, total]);

  useEffect(() => {
    if (!hasMore) return;
    const container = scrollContainerRef?.current;
    const sentinel = sentinelRef.current;

    const maybeFillContainer = () => {
      if (!container || container.scrollHeight <= container.clientHeight + 4) return;
      if (container.scrollHeight - container.scrollTop - container.clientHeight <= 280) {
        loadMore();
      }
    };

    if (container) {
      container.addEventListener('scroll', maybeFillContainer, { passive: true });
      maybeFillContainer();
    }

    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) loadMore();
        },
        { rootMargin: '320px' }
      );
      observer.observe(sentinel);
      return () => {
        observer.disconnect();
        container?.removeEventListener('scroll', maybeFillContainer);
      };
    }

    return () => {
      container?.removeEventListener('scroll', maybeFillContainer);
    };
  }, [hasMore, limit, loadMore, scrollContainerRef]);

  return {
    visibleItems: items.slice(0, shownCount),
    shownCount,
    total,
    remaining: Math.max(0, total - shownCount),
    hasMore,
    loadMore,
    sentinelRef,
    step,
  };
}

export const ListPaginationFooter: React.FC<{
  shown: number;
  total: number;
  remaining: number;
  step: number;
  itemLabel?: string;
  onLoadMore: () => void;
  sentinelRef: React.RefObject<HTMLDivElement>;
  className?: string;
}> = ({
  shown,
  total,
  remaining,
  step,
  itemLabel = 'data',
  onLoadMore,
  sentinelRef,
  className = '',
}) => {
  if (total === 0) return null;
  if (remaining <= 0 && total <= step) return null;
  const nextCount = Math.min(step, remaining);

  return (
    <div
      ref={sentinelRef}
      className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E] ${className}`}
    >
      <span>
        Menampilkan <strong className="text-[#1C1917]">{shown.toLocaleString('id-ID')}</strong> dari{' '}
        <strong className="text-[#1C1917]">{total.toLocaleString('id-ID')}</strong> {itemLabel}
      </span>
      {remaining > 0 && (
        <button
          type="button"
          onClick={onLoadMore}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-xs font-semibold text-[#1C1917] transition-colors"
        >
          Muat {nextCount} lagi (sisa {remaining.toLocaleString('id-ID')})
        </button>
      )}
    </div>
  );
};

function scrollWindowToTop(): void {
  if (typeof window === 'undefined') return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}

/**
 * Slices large arrays into fixed-size pages so the DOM remains bounded at
 * pageSize rows regardless of total dataset size.
 */
export function usePagedList<T>(
  items: readonly T[],
  { pageSize = 60, resetKey = '' }: { pageSize?: number; resetKey?: string } = {}
) {
  const [rawPage, setRawPage] = useState(1);

  useEffect(() => {
    setRawPage(1);
  }, [resetKey]);

  const { page, totalPages, start, end } = paginateSlice(items.length, rawPage, pageSize);

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.min(Math.max(1, nextPage), totalPages);
      setRawPage(clamped);
      scrollWindowToTop();
    },
    [totalPages]
  );

  return {
    visibleItems: items.slice(start, end),
    page,
    totalPages,
    startIndex: start,
    endIndex: end,
    total: items.length,
    prevPage: () => goToPage(page - 1),
    nextPage: () => goToPage(page + 1),
  };
}

export const PagePaginationBar: React.FC<{
  startIndex: number;
  endIndex: number;
  total: number;
  page: number;
  totalPages: number;
  itemLabel?: string;
  onPrev: () => void;
  onNext: () => void;
  className?: string;
}> = ({
  startIndex,
  endIndex,
  total,
  page,
  totalPages,
  itemLabel = 'data',
  onPrev,
  onNext,
  className = '',
}) => {
  if (total === 0 || totalPages <= 1) return null;

  return (
    <div
      className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#57534E] ${className}`}
    >
      <span className="tabular-nums">
        Menampilkan{' '}
        <strong className="text-[#1C1917]">
          {(startIndex + 1).toLocaleString('id-ID')}-{endIndex.toLocaleString('id-ID')}
        </strong>{' '}
        dari <strong className="text-[#1C1917]">{total.toLocaleString('id-ID')}</strong>{' '}
        {itemLabel}
      </span>
      <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
        <button
          type="button"
          disabled={page <= 1}
          onClick={onPrev}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-xs font-semibold text-[#1C1917] disabled:opacity-40 transition-colors"
        >
          Sebelumnya
        </button>
        <span
          aria-live="polite"
          className="px-2 font-bold text-[#142E27] tabular-nums whitespace-nowrap"
        >
          Hal. {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={onNext}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#EEF3EF] border border-[#758E80] text-xs font-semibold text-[#1C1917] disabled:opacity-40 transition-colors"
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
};
