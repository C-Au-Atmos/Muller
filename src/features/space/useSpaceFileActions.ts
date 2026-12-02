import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useRef, useState } from "react";
import { createEntry, createZip, extractZip, openNativePath, openTerminal, recycleEntry, RecycleEntryChangedError, renameEntry } from "../../core/files/fileOperationsClient";
import { displayPath } from "../../core/files/pathDisplay";
import { transferClipboardEntries, finishClipboardMove } from "../../core/files/transferClipboardEntries";
import type { DirectoryEntry, FileClipboardState, SetFileClipboard } from "../../core/files/types";
import type { I18nValue } from "../../i18n/i18n";
import { spaceParentPath } from "./spaceNavigation";
import type { SpaceContextAction, SpaceNode } from "./types";

interface SpaceFileActionOptions {
  path: string;
  fileClipboard: FileClipboardState | null;
  setFileClipboard: SetFileClipboard;
  refreshChangedPaths: (paths: readonly string[]) => void;
  onLocate: (path: string) => void;
  t: I18nValue["t"];
}

export function useSpaceFileActions({
  path, fileClipboard, setFileClipboard, refreshChangedPaths, onLocate, t,
}: SpaceFileActionOptions) {
  const [spaceOperationError, setSpaceOperationError] = useState<string | null>(null);
  const spaceOperationBusy = useRef(false);
  const [spacePropertiesTarget, setSpacePropertiesTarget] = useState<DirectoryEntry | null>(null);
  const handleSpaceContextAction = useCallback((action: SpaceContextAction, node: SpaceNode | null, selection: readonly SpaceNode[] = []) => {
    const items: DirectoryEntry[] = (selection.length > 0 ? selection : node ? [node] : []).map((entry) => ({
      path: entry.path,
      name: entry.name,
      kind: entry.kind === "folder" ? "directory" : "file",
      extension: entry.extension ?? null,
      size: entry.kind === "folder" ? 0 : entry.bytes ?? entry.size ?? 0,
      modifiedUnixMs: entry.modifiedAt ?? null,
      hidden: false,
    }));
    const parentOf = (path: string) => spaceParentPath(path) ?? path;
    const target = node?.path ?? path;
    const destination = node ? node.kind === "folder" ? node.path : parentOf(target) : path;
    const failed = (error: unknown) => setSpaceOperationError(error instanceof Error ? error.message : String(error));
    const perform = (operation: () => Promise<unknown>) => {
      setSpaceOperationError(null);
      void Promise.resolve().then(operation).catch(failed);
    };
    const mutate = (operation: () => Promise<readonly string[]>) => {
      if (spaceOperationBusy.current) return;
      spaceOperationBusy.current = true;
      setSpaceOperationError(null);
      void operation().then(refreshChangedPaths).catch(failed).finally(() => { spaceOperationBusy.current = false; });
    };
    if (action === "refresh") { setSpaceOperationError(null); refreshChangedPaths([path]); return; }
    if (action === "copy-path" || action === "copy-name") {
      if (node) perform(async () => {
        if (!navigator.clipboard) throw new Error(t("unableClipboard"));
        await navigator.clipboard.writeText(action === "copy-path" ? node.path : node.name);
      });
      return;
    }
    if (action === "open") { if (node) perform(() => openNativePath(node.path)); return; }
    if (action === "open-with") { if (node) perform(() => openNativePath(node.path, true)); return; }
    if (action === "locate") {
      onLocate(parentOf(target));
      return;
    }
    if (action === "copy" || action === "cut") {
      if (items.length > 0) setFileClipboard({ mode: action === "copy" ? "copy" : "move", entries: items });
      return;
    }
    if (action === "paste") {
      const clipboard = fileClipboard;
      if (!clipboard) return;
      mutate(async () => {
        const report = await transferClipboardEntries(clipboard, destination);
        finishClipboardMove(setFileClipboard, clipboard, report.retained);
        if (report.messages.length > 0) {
          refreshChangedPaths(report.changedPaths);
          throw new Error(report.messages.join("\n"));
        }
        return report.changedPaths;
      });
      return;
    }
    if (action === "open-terminal") { perform(() => openTerminal(destination)); return; }
    if (action === "rename") {
      if (!node || spaceOperationBusy.current) return;
      const nextName = window.prompt(t("newName"), node.name)?.trim();
      if (nextName && nextName !== node.name) mutate(async () => {
        const report = await renameEntry(node.path, nextName, "fail");
        return report.outcome === "skipped" ? [] : [node.path, report.destination];
      });
      return;
    }
    if (action === "recycle") {
      if (spaceOperationBusy.current || items.length === 0 || !window.confirm(`${t("recycleSelected")} (${items.length})`)) return;
      mutate(async () => {
        const results = await Promise.allSettled(items.map((entry) => recycleEntry(entry)));
        const errors = results.flatMap((result) => result.status === "rejected" ? [result.reason instanceof RecycleEntryChangedError
          ? t("recycleEntryChanged", { path: displayPath(result.reason.path) })
          : result.reason instanceof Error ? result.reason.message : String(result.reason)] : []);
        const changedPaths = items.flatMap((entry, index) => results[index]?.status === "fulfilled" ? [entry.path] : []);
        if (errors.length) {
          refreshChangedPaths(changedPaths);
          throw new Error(errors.join("\n"));
        }
        return changedPaths;
      });
      return;
    }
    if (action === "new-folder" || action === "new-text-document" || action === "new-empty-file") {
      const kind = action === "new-folder" ? "directory" : action === "new-text-document" ? "text_file" : "empty_file";
      mutate(async () => [await createEntry(destination, kind)]);
      return;
    }
    if (action === "compress-zip") {
      if (items.length > 0) mutate(async () => [await createZip(items.map((entry) => entry.path), path)]);
      return;
    }
    if (action === "extract-current" || action === "extract-named") {
      if (node?.kind === "file") mutate(async () => [await extractZip(node.path, destination, action === "extract-current" ? "current" : "named")]);
      return;
    }
    if (action === "extract-choose") {
      if (node?.kind === "file" && !spaceOperationBusy.current) perform(async () => {
        const chosenDestination = await open({ directory: true, multiple: false, defaultPath: path, title: t("chooseExtractionDestination") });
        if (typeof chosenDestination === "string") mutate(async () => [await extractZip(node.path, chosenDestination, "current")]);
      });
      return;
    }
    if (action === "properties") {
      if (node) setSpacePropertiesTarget(items.find((entry) => entry.path === node.path) ?? null);
    }
  }, [path, onLocate, refreshChangedPaths, fileClipboard, setFileClipboard, t]);
  return { handleSpaceContextAction, spaceOperationError, spacePropertiesTarget, setSpacePropertiesTarget };
}
