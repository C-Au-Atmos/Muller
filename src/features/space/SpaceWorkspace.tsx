import { useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { FileClipboardState, SetFileClipboard } from "../../core/files/types";
import { useAppI18n } from "../../i18n/i18n";
import { EntryPropertiesDialog } from "../../ui/files/FileDialogs";
import { spacePathAffected } from "./spaceHistory";
import { SpaceSniffer } from "./SpaceSniffer";
import { spaceSnifferClient } from "./spaceSnifferClient";
import type { SpaceNavigationState, SpaceNode, SpaceScanProgress, SpaceSnifferHandle, SpaceSnifferProps } from "./types";
import { useSpaceFileActions } from "./useSpaceFileActions";

interface SpaceWorkspaceProps extends Pick<SpaceSnifferProps,
  "mediaAutoplay" | "onMediaAutoplayChange" | "previewCount" | "onPreviewCountChange" | "onSoundEvent"
> {
  ref: RefObject<SpaceSnifferHandle | null>;
  path: string;
  clipboard: FileClipboardState | null;
  onClipboardChange: SetFileClipboard;
  onLocate: (parent: string) => void;
  onNavigationChange: (navigation: SpaceNavigationState) => void;
  onScanError: (error: string | null) => void;
}

function pendingFolder(path: string): SpaceNode {
  return { id: path, path, name: path.split(/[\\/]/).filter(Boolean).at(-1) ?? path, kind: "folder", scanning: true };
}

export function SpaceWorkspace({
  ref, path, clipboard, onClipboardChange, onLocate, onNavigationChange, onScanError, ...presentation
}: SpaceWorkspaceProps) {
  const { t } = useAppI18n();
  const map = useRef<SpaceSnifferHandle>(null);
  const controller = useRef<AbortController | null>(null);
  const mapPath = useRef<string | null>(null);
  const [root, setRoot] = useState<SpaceNode | null>(null);
  const [requestId, setRequestId] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [progress, setProgress] = useState<SpaceScanProgress>({ scanned: 0, total: null, phase: "scanning" });

  const cancel = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setProgress((current) => current.phase === "scanning" ? { ...current, phase: "idle" } : current);
  }, []);

  // Drilling into a map starts its own scan. Reflect that path in the shell
  // without starting the same scan a second time or discarding its history.
  const onMapNavigation = useCallback((navigation: SpaceNavigationState) => {
    mapPath.current = navigation.path;
    setRoot((previous) => previous && previous.path !== navigation.path && previous.children ? pendingFolder(previous.path) : previous);
    onNavigationChange(navigation);
  }, [onNavigationChange]);

  const lastRefresh = useRef(0);
  useEffect(() => {
    if (map.current && lastRefresh.current === refresh && mapPath.current === path) return;
    lastRefresh.current = refresh;
    const request = new AbortController();
    controller.current = request;
    setRequestId((id) => id + 1);
    setRoot(pendingFolder(path));
    setProgress({ scanned: 0, total: null, phase: "scanning" });
    onScanError(null);
    // A superseded mount or navigation should never open a native task.
    queueMicrotask(() => {
      if (request.signal.aborted) return;
      void spaceSnifferClient.scan(path, request.signal, (next, nextProgress) => {
        if (request.signal.aborted) return;
        setRoot(next);
        setProgress(nextProgress);
      }).then((next) => {
        if (!request.signal.aborted) setRoot(next);
      }).catch((error: unknown) => {
        if (request.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setProgress((previous) => ({ ...previous, phase: "error", message }));
        onScanError(message);
      });
    });
    return () => {
      request.abort();
      if (controller.current === request) controller.current = null;
    };
  }, [onScanError, path, refresh]);

  useImperativeHandle(ref, () => ({
    focus: () => map.current?.focus(),
    up: () => map.current?.up(),
    back: () => map.current?.back(),
    forward: () => map.current?.forward(),
    navigateActive: (nextPath) => map.current?.navigateActive(nextPath),
    togglePreview: () => map.current?.togglePreview(),
    invalidatePaths: (paths) => {
      if (paths.length === 0) return;
      map.current?.invalidatePaths(paths);
      if (spacePathAffected(mapPath.current ?? path, paths)) setRefresh((value) => value + 1);
    },
  }), [path, ref]);

  // A native write may finish after switching tabs. Notify the map that is
  // currently mounted so any matching history is invalidated there.
  const refreshChangedPaths = useCallback((paths: readonly string[]) => ref.current?.invalidatePaths(paths), [ref]);
  const { handleSpaceContextAction, spaceOperationError, spacePropertiesTarget, setSpacePropertiesTarget } = useSpaceFileActions({
    path, fileClipboard: clipboard, setFileClipboard: onClipboardChange, onLocate, refreshChangedPaths, t,
  });

  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (spacePropertiesTarget) dialog.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [spacePropertiesTarget]);
  const closeProperties = () => {
    setSpacePropertiesTarget(null);
    map.current?.focus();
  };

  return <>
    {root ? <SpaceSniffer {...presentation} ref={map} root={root} rootRequestId={requestId} progress={progress}
      onNavigationChange={onMapNavigation} showBreadcrumbs={false} operationError={spaceOperationError}
      canPaste={Boolean(clipboard)} onCancelScan={cancel} onContextAction={handleSpaceContextAction} /> : (
      <section className="result-pane" aria-live="polite"><span className="scan-status is-scanning">{t("statusScanning")}</span></section>
    )}
    {spacePropertiesTarget && createPortal(
      <div ref={dialog} onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeProperties(); }
      }}>
        <EntryPropertiesDialog entry={spacePropertiesTarget} onClose={closeProperties} />
      </div>, document.body,
    )}
  </>;
}
