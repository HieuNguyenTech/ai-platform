'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';

export type ListState = {
  page: number;
  limit: number;
  search: string;
  sort: string | null;
  filters: Record<string, string>;
};

/**
 * Trạng thái của một bảng (trang, số dòng, tìm kiếm, sắp xếp, bộ lọc) lưu trên URL,
 * để tải lại trang hoặc gửi link vẫn giữ nguyên. `prefix` khi một trang có nhiều bảng.
 */
export function useListParams({
  filterKeys = [],
  defaultLimit = 10,
  prefix = '',
  defaultSort
}: {
  filterKeys?: string[];
  defaultLimit?: number;
  prefix?: string;
  /** Thứ tự khi URL chưa có `sort`, dạng `cột.desc`; có thể phụ thuộc bộ lọc (vd. tab trạng thái). Để mũi tên sắp xếp trên tiêu đề cột hiện đúng. */
  defaultSort?: string | ((filters: Record<string, string>) => string);
} = {}) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const k = (name: string) => prefix + name;

  const state: ListState = useMemo(() => {
    const filters: Record<string, string> = {};
    for (const f of filterKeys) {
      const v = sp.get(k(f));
      if (v) filters[f] = v;
    }
    return {
      page: Math.max(1, Number(sp.get(k('page'))) || 1),
      limit: Number(sp.get(k('limit'))) || defaultLimit,
      search: sp.get(k('search')) ?? '',
      sort:
        sp.get(k('sort')) ??
        (typeof defaultSort === 'function' ? defaultSort(filters) : (defaultSort ?? null)),
      filters
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, filterKeys.join(','), defaultLimit, prefix]);

  const set = useCallback(
    (patch: Partial<Record<string, string | number | null>>, resetPage = true) => {
      const next = new URLSearchParams(sp.toString());
      if (resetPage && !('page' in patch)) next.delete(k('page'));
      for (const [key, v] of Object.entries(patch)) {
        if (
          v === null ||
          v === undefined ||
          v === '' ||
          (key === 'page' && v === 1) ||
          (key === 'limit' && v === defaultLimit)
        )
          next.delete(k(key));
        else next.set(k(key), String(v));
      }
      const q = next.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sp, pathname, router, defaultLimit, prefix]
  );

  /** Chuỗi query gửi lên API: page, limit, search, sort và các bộ lọc. */
  const query = useMemo(() => {
    const q = new URLSearchParams({ page: String(state.page), limit: String(state.limit) });
    if (state.search) q.set('search', state.search);
    if (state.sort) q.set('sort', state.sort);
    for (const [key, v] of Object.entries(state.filters)) q.set(key, v);
    return q.toString();
  }, [state]);

  const reset = useCallback(() => {
    const patch: Record<string, null> = { search: null, page: null };
    for (const f of filterKeys) patch[f] = null;
    set(patch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set, filterKeys.join(',')]);

  return {
    ...state,
    query,
    set,
    reset,
    isFiltered: !!state.search || Object.keys(state.filters).length > 0
  };
}
