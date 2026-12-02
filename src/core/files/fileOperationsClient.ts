import { invoke, isTauri } from "@tauri-apps/api/core";

import type {
  ConflictStrategy,
  DirectoryEntry,
  TransferMode,
  TransferReport,
} from "./types";

function requireDesktop(): void {
  if (!isTauri()) throw new Error("File operations require the Muller desktop runtime");
}

let nextTaskId = Date.now();

type TaskListener = (taskId: number | null) => void;

type FileTaskCommand =
  | "transfer_entry"
  | "transfer_directory_entries"
  | "organize_by_keyword"
  | "undo_organize_by_keyword"
  | "create_zip"
  | "extract_zip";

async function runFileTask<T>(
  command: FileTaskCommand,
  payload: Record<string, unknown>,
  onTaskId?: TaskListener,
): Promise<T> {
  requireDesktop();
  nextTaskId = nextTaskId >= Number.MAX_SAFE_INTEGER ? 1 : nextTaskId + 1;
  const taskId = nextTaskId;
  onTaskId?.(taskId);
  try {
    return await invoke<T>(command, { request: { ...payload, taskId } });
  } finally {
    onTaskId?.(null);
  }
}

export async function transferEntry(
  source: string,
  destinationDirectory: string,
  mode: TransferMode,
  conflict: ConflictStrategy,
  onTaskId?: TaskListener,
): Promise<TransferReport> {
  return runFileTask("transfer_entry", { source, destinationDirectory, mode, conflict }, onTaskId);
}

export interface BatchTransferFailure {
  source: string;
  message: string;
}

export interface BatchTransferReport {
  reports: TransferReport[];
  failures: BatchTransferFailure[];
}

export async function transferDirectoryEntries(
  sourceSessionId: number,
  query: string,
  positions: readonly number[],
  destinationDirectory: string,
  mode: TransferMode,
  conflict: ConflictStrategy,
  onTaskId?: TaskListener,
): Promise<BatchTransferReport> {
  return runFileTask(
    "transfer_directory_entries",
    { sourceSessionId, query, positions, destinationDirectory, mode, conflict },
    onTaskId,
  );
}

export async function organizeByKeyword(
  sourceDirectory: string,
  destinationDirectory: string,
  keyword: string,
  onTaskId?: TaskListener,
): Promise<BatchTransferReport> {
  return runFileTask("organize_by_keyword", { sourceDirectory, destinationDirectory, keyword }, onTaskId);
}

export interface OrganizeUndoEntry {
  source: string;
  destination: string;
}

export async function undoOrganizeByKeyword(
  entries: readonly OrganizeUndoEntry[],
  onTaskId?: TaskListener,
): Promise<BatchTransferReport> {
  return runFileTask("undo_organize_by_keyword", { entries }, onTaskId);
}

export async function cancelFileOperation(taskId: number): Promise<boolean> {
  if (!isTauri()) return false;
  return invoke("cancel_file_operation", { taskId });
}

export async function renameEntry(
  source: string,
  newName: string,
  conflict: ConflictStrategy,
): Promise<TransferReport> {
  requireDesktop();
  return invoke("rename_entry", {
    request: { source, newName, conflict },
  });
}

export class RecycleEntryChangedError extends Error {
  constructor(readonly path: string) {
    super(`Item changed since it was displayed. Refresh and try again: ${path}`);
    this.name = "RecycleEntryChangedError";
  }
}

export async function recycleEntry(entry: DirectoryEntry): Promise<string> {
  requireDesktop();
  if (entry.kind !== "file" && entry.kind !== "directory") {
    throw new Error("Symbolic links and special entries cannot be recycled here");
  }
  try {
    return await invoke("recycle_entry", {
      expectation: {
        path: entry.path,
        kind: entry.kind,
        size: entry.kind === "file" ? entry.size : 0,
        modifiedUnixMs: entry.modifiedUnixMs,
        expectedBlake3: null,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith("entry changed since it was displayed; refresh and try again: ")) {
      throw new RecycleEntryChangedError(entry.path);
    }
    throw error;
  }
}

export type OpenPathOutcome = "opened" | "chooser_completed" | "chooser_cancelled";

export async function openNativePath(
  path: string,
  chooseApplication = false,
): Promise<OpenPathOutcome> {
  requireDesktop();
  return invoke<OpenPathOutcome>("open_native_path", { path, chooseApplication });
}

export type CreateEntryKind = "directory" | "text_file" | "empty_file";

export async function createEntry(directory: string, kind: CreateEntryKind, name?: string): Promise<string> {
  requireDesktop();
  return invoke<string>("create_entry", { directory, kind, name });
}

export interface DirectoryStatistics {
  recursiveSize: number;
  childFileCount: number;
  childDirectoryCount: number;
}

export async function loadDirectoryStatistics(path: string): Promise<DirectoryStatistics> {
  requireDesktop();
  return invoke<DirectoryStatistics>("directory_statistics", { path });
}

export async function openTerminal(path: string): Promise<void> {
  requireDesktop();
  await invoke("open_terminal", { path });
}

export function createZip(
  sources: readonly string[],
  destinationDirectory: string,
  onTaskId?: TaskListener,
): Promise<string> {
  return runFileTask("create_zip", { sources, destinationDirectory }, onTaskId);
}

export function extractZip(
  archive: string,
  destinationDirectory: string,
  mode: "current" | "named",
  onTaskId?: TaskListener,
): Promise<string> {
  return runFileTask("extract_zip", { archive, destinationDirectory, mode }, onTaskId);
}
