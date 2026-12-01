import { transferEntry } from "./fileOperationsClient";
import type { DirectoryEntry, FileClipboardState, SetFileClipboard } from "./types";

/** Apply only to the clipboard that started the move. A different workspace
 * may already have copied another selection while native I/O was running. */
export function finishClipboardMove(
  setClipboard: SetFileClipboard,
  original: FileClipboardState,
  retained: DirectoryEntry[],
) {
  if (original.mode !== "move") return;
  setClipboard((current) => {
    if (current !== original) return current;
    return retained.length > 0 ? { ...original, entries: retained } : null;
  });
}

export async function transferClipboardEntries(
  clipboard: FileClipboardState,
  destination: string,
  onTaskId?: (id: number | null) => void,
) {
  const retained: DirectoryEntry[] = [];
  const messages: string[] = [];
  const changedPaths: string[] = [];
  let completed = 0;
  for (const entry of clipboard.entries) {
    try {
      const report = await transferEntry(entry.path, destination, clipboard.mode, "fail", onTaskId);
      if (report.warning) messages.push(report.warning);
      if (report.outcome !== "skipped") changedPaths.push(report.destination);
      if (report.outcome === "skipped" || (clipboard.mode === "move" && report.sourceRetained)) {
        retained.push(entry);
        continue;
      }
      completed += 1;
      if (clipboard.mode === "move") changedPaths.push(entry.path);
    } catch (error) {
      retained.push(entry);
      messages.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { completed, retained, messages, changedPaths };
}
