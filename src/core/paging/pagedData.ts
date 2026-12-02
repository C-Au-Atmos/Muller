export type PageCache<T> = ReadonlyMap<number, readonly T[]>;
export const MAX_CACHED_PAGES = 8;

export function pageEntryAt<T>(pages: PageCache<T>, position: number, pageSize: number): T | undefined {
  return pages.get(Math.floor(position / pageSize))?.[position % pageSize];
}

export function retainPage<T>(
  current: PageCache<T>,
  pageIndex: number,
  items: readonly T[],
  protectedPages?: ReadonlySet<number>,
): PageCache<T> {
  const pages = new Map(current);
  pages.delete(pageIndex);
  pages.set(pageIndex, items);
  for (const candidate of pages.keys()) {
    if (pages.size <= MAX_CACHED_PAGES) break;
    if (!protectedPages?.has(candidate)) pages.delete(candidate);
  }
  return pages;
}

export function pagesForRange(start: number, end: number, pageSize: number): number[] {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const first = Math.floor(Math.max(0, start) / safePageSize);
  const last = Math.floor(Math.max(0, end - 1) / safePageSize);
  return Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
}
