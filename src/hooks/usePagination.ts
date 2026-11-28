import { useMemo, useState } from 'react';

export interface PaginationResult<T> {
  page: number;
  setPage: (page: number) => void;
  pageItems: T[];
  pageCount: number;
  total: number;
  range: [number, number];
}

export function usePagination<T>(items: T[], pageSize = 20): PaginationResult<T> {
  const [page, setPage] = useState(1);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * pageSize;
  const pageItems = useMemo(() => items.slice(start, start + pageSize), [items, start, pageSize]);
  const range: [number, number] = total === 0 ? [0, 0] : [start + 1, Math.min(start + pageSize, total)];
  return { page: safePage, setPage, pageItems, pageCount, total, range };
}
