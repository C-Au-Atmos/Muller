import { Channel, invoke, isTauri } from "@tauri-apps/api/core";

import type {
  DirectoryEntry,
  DirectoryEvent,
  DirectoryPageResponse,
  DirectoryQueryFilter,
  DirectorySearchMode,
  DirectorySearchPageResponse,
} from "./types";

export interface DirectorySessionStart {
  taskId: number;
  channel: Channel<DirectoryEvent>;
}

export async function startDirectoryQuery(
  path: string,
  onEvent: (event: DirectoryEvent) => void,
  filter?: DirectoryQueryFilter,
): Promise<DirectorySessionStart> {
  if (!isTauri()) {
    throw new Error("Directory browsing requires the Muller desktop runtime");
  }
  const channel = new Channel<DirectoryEvent>(onEvent);
  const response = await invoke<{ taskId: number }>("start_directory_query", {
    request: { path, filter },
    onEvent: channel,
  });
  return { taskId: response.taskId, channel };
}

export async function startDirectorySearch(
  roots: readonly string[],
  query: string,
  mode: Exclude<DirectorySearchMode, "current">,
  onEvent: (event: DirectoryEvent) => void,
  filter?: DirectoryQueryFilter,
): Promise<DirectorySessionStart> {
  if (!isTauri()) {
    throw new Error("Directory search requires the Muller desktop runtime");
  }
  const channel = new Channel<DirectoryEvent>(onEvent);
  const response = await invoke<{ taskId: number }>("start_directory_search", {
    request: {
      roots,
      query,
      recursive: mode === "recursive" || mode === "global",
      indexed: mode === "global",
      filter,
    },
    onEvent: channel,
  });
  return { taskId: response.taskId, channel };
}

export async function warmGlobalSearchIndex(roots: readonly string[]): Promise<void> {
  if (!isTauri() || roots.length === 0) return;
  // Build the persistent snapshot once. Global search consumes it when
  // available and falls back to the in-memory walker while it is warming or
  // unavailable; starting both walkers here would duplicate full-disk I/O.
  const channel = new Channel<unknown>(() => undefined);
  await invoke("start_global_indexer", {
    request: { roots },
    onEvent: channel,
  });
}

export async function cancelDirectoryQuery(taskId: number): Promise<void> {
  if (!isTauri()) return;
  await invoke("cancel_directory_query", { taskId });
}

export async function readDirectoryPage(
  sessionId: number,
  offset: number,
  limit: number,
): Promise<DirectoryPageResponse> {
  return invoke<DirectoryPageResponse>("read_directory_page", {
    sessionId,
    offset,
    limit,
  });
}

export async function closeDirectorySession(sessionId: number): Promise<void> {
  if (!isTauri()) return;
  await invoke("close_directory_session", { sessionId });
}

export async function searchDirectoryPage(
  sessionId: number,
  query: string,
  offset: number,
  limit: number,
): Promise<DirectorySearchPageResponse> {
  return invoke<DirectorySearchPageResponse>("search_directory_page", {
    sessionId,
    query,
    offset,
    limit,
  });
}

export async function resolveDirectoryEntries(
  sessionId: number,
  query: string,
  positions: readonly number[],
): Promise<DirectoryEntry[]> {
  return invoke<DirectoryEntry[]>("resolve_directory_entries", {
    request: { sessionId, query, positions },
  });
}

export interface LocatedDirectoryEntry {
  position: number;
  path: string;
}

export async function locateDirectoryEntry(
  sessionId: number,
  prefix: string,
  startAfter: number | null,
  query = "",
): Promise<LocatedDirectoryEntry | null> {
  return invoke<LocatedDirectoryEntry | null>("locate_directory_entry", {
    sessionId,
    prefix,
    startAfter,
    query,
  });
}

export interface DirectoryExtensionCount {
  extension: string;
  count: number;
}

export async function listDirectoryExtensions(path: string): Promise<DirectoryExtensionCount[]> {
  if (!isTauri()) return [];
  const response = await invoke<unknown>("list_directory_extensions", { path });
  return Array.isArray(response) ? response as DirectoryExtensionCount[] : [];
}

export function shouldCompleteDirectoryPath(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return !/^\\\\[^\\/]+$/.test(trimmed);
}

export async function completeDirectoryPath(input: string): Promise<string[]> {
  if (!isTauri() || !shouldCompleteDirectoryPath(input)) return [];
  const response = await invoke<unknown>("complete_directory_path", { input });
  return Array.isArray(response) ? response.filter((value): value is string => typeof value === "string") : [];
}
