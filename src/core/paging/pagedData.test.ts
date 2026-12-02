import { describe, expect, it } from "vitest";

import { MAX_CACHED_PAGES, pageEntryAt, pagesForRange, retainPage, type PageCache } from "./pagedData";

describe("paged data model", () => {
  it("shares unchanged page arrays and handles empty and partial final pages", () => {
    const first = ["first", "second"];
    const original = new Map([[0, first]]);
    const partial = retainPage(original, 1, ["third"]);
    const empty = retainPage(partial, 2, []);
    expect(original.size).toBe(1);
    expect(empty.get(0)).toBe(first);
    expect(pageEntryAt(empty, 2, 2)).toBe("third");
    expect(pageEntryAt(empty, 3, 2)).toBeUndefined();
    expect(empty.has(2)).toBe(true);
  });

  it("calculates inclusive visible pages at exact boundaries", () => {
    expect(pagesForRange(0, 128, 128)).toEqual([0]);
    expect(pagesForRange(127, 129, 128)).toEqual([0, 1]);
    expect(pagesForRange(-10, 0, 128)).toEqual([0]);
  });

  it("keeps the focus and viewport when late pages arrive across a 100,000-entry session", () => {
    let cache: PageCache<number> = new Map();
    const pageSize = 128;
    const visibleAndFocused = new Set([0, 313, 314]);
    const read = (page: number) => {
      const offset = page * pageSize;
      const items = Array.from({ length: Math.min(pageSize, 100_000 - offset) }, (_, i) => offset + i);
      cache = retainPage(cache, page, items, visibleAndFocused);
    };
    for (const page of visibleAndFocused) read(page);
    for (let page = 0; page * pageSize < 100_000; page++) {
      read(page);
      expect(cache.size).toBeLessThanOrEqual(MAX_CACHED_PAGES);
    }
    expect(pageEntryAt(cache, 0, pageSize)).toBe(0);
    expect(pageEntryAt(cache, 40_123, pageSize)).toBe(40_123);
    expect(pageEntryAt(cache, 99_999, pageSize)).toBe(99_999);
    expect(cache.has(78)).toBe(false);
    read(78);
    expect(pageEntryAt(cache, 10_000, pageSize)).toBe(10_000);
  });

  it("retains oversized visible regions without a fetch/eviction loop", () => {
    const visible = new Set(Array.from({ length: MAX_CACHED_PAGES + 2 }, (_, i) => i));
    let cache: PageCache<number> = new Map();
    for (const page of visible) cache = retainPage(cache, page, [page], visible);
    cache = retainPage(cache, 999, [999], visible);
    expect([...cache.keys()]).toEqual([...visible]);
    cache = retainPage(cache, 20, [20], new Set([20]));
    expect(cache.size).toBe(MAX_CACHED_PAGES);
  });
});
