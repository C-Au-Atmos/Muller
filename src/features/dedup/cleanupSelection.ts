import type { DuplicateFileEntry, DuplicateGroup } from "./types";

export interface RecyclePromptItem {
  path: string;
  expectedBlake3: string;
  size: number;
  createdUnixMs: number | null;
  modifiedUnixMs: number | null;
  hardLinkCount: number;
}

interface IndexedCandidate {
  file: DuplicateFileEntry;
  hash: string;
  order: number;
}

export function indexCleanupCandidates(groups: readonly DuplicateGroup[], confirmed: ReadonlySet<string>) {
  const index = new Map<string, IndexedCandidate>();
  if (confirmed.size === 0) return index;
  for (const group of groups) {
    if (group.full_hash.length !== 64) continue;
    for (const file of group.files) {
      if (file.hard_link_count !== 1 || !confirmed.has(file.path)) continue;
      index.set(file.path, { file, hash: group.full_hash, order: index.size });
    }
  }
  return index;
}

export function selectedCleanupCandidates(
  index: ReadonlyMap<string, IndexedCandidate>,
  selected: ReadonlySet<string>,
): RecyclePromptItem[] {
  const matches: IndexedCandidate[] = [];
  if (selected.size < index.size) {
    for (const path of selected) {
      const item = index.get(path);
      if (item) matches.push(item);
    }
    matches.sort((left, right) => left.order - right.order);
  } else {
    for (const [path, item] of index) {
      if (selected.has(path)) matches.push(item);
    }
  }
  return matches.map(({ file, hash }) => ({
    path: file.path,
    expectedBlake3: hash,
    size: file.size,
    createdUnixMs: file.created_unix_ms,
    modifiedUnixMs: file.modified_unix_ms,
    hardLinkCount: file.hard_link_count,
  }));
}
