import { describe, expect, it, vi } from "vitest";
import { indexCleanupCandidates, selectedCleanupCandidates } from "./cleanupSelection";
import type { DuplicateGroup } from "./types";

function group(hash: string, start: number, length: number): DuplicateGroup {
  return {
    size: 20, full_hash: hash, suggested_keep: 0,
    files: Array.from({ length }, (_, i) => ({
      path: `D:\\data\\${start + i}`, size: 20,
      created_unix_ms: start + i, modified_unix_ms: null, head_tail: null,
      full_hash: hash, hard_link_count: 1, locked: false,
    })),
  };
}

describe("duplicate cleanup selection", () => {
  it("uses only verified candidates, preserves scan order and includes selected files outside the result filter", () => {
    const one = group("a".repeat(64), 0, 5);
    const hidden = group("b".repeat(64), 5, 2);
    const missingHash = group("", 7, 2);
    one.files[2]!.hard_link_count = 2;
    const confirmed = new Set(["D:\\data\\1", "D:\\data\\2", "D:\\data\\3", "D:\\data\\4", "D:\\data\\6", "D:\\data\\8"]);
    const index = indexCleanupCandidates([one, hidden, missingHash], confirmed);
    const expected = ["D:\\data\\1", "D:\\data\\6"];
    expect(selectedCleanupCandidates(index, new Set([...expected].reverse())).map((item) => item.path)).toEqual(expected);
    const selected = new Set([...expected, "D:\\data\\0", "D:\\data\\2", "D:\\data\\8", "D:\\absent"]);
    const result = selectedCleanupCandidates(index, selected);
    expect(result.map((item) => item.path)).toEqual(expected);
    expect(result[1]).toMatchObject({ expectedBlake3: hidden.full_hash, hardLinkCount: 1, size: 20, createdUnixMs: 6 });
  });

  it("reuses the current scan index for 2,000 selections over 100,000 paths", () => {
    const groups = Array.from({ length: 100 }, (_, i) => group(i.toString(16).padStart(64, "0"), i * 1000, 1000));
    const confirmed = new Set(groups.flatMap((item) => item.files.slice(1).map((file) => file.path)));
    const index = indexCleanupCandidates(groups, confirmed);
    expect(index.size).toBe(99_900);
    const lookup = vi.spyOn(index, "get");
    const iterate = vi.spyOn(index, Symbol.iterator);
    for (let i = 0; i < 2000; i++) {
      const path = groups[i % 100]!.files[1 + i % 999]!.path;
      expect(selectedCleanupCandidates(index, new Set([path])).map((item) => item.path)).toEqual([path]);
    }
    expect(lookup).toHaveBeenCalledTimes(2000);
    expect(iterate).not.toHaveBeenCalled();
  });
});
