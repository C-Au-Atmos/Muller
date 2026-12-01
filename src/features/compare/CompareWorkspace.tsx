import type { SetFileClipboard } from "../../core/files/types";
import {
  ArrowLeft,
  ArrowRight,
  Binary,
  Columns2,
  FileDiff,
  FolderGit2,
  ListTree,
  Pencil,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import {
  forwardRef,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import { formatBytes } from "../../ui/formatBytes";
import { useAppI18n, type TranslationKey } from "../../i18n/i18n";
import {
  BrowseWorkspace,
  type BrowseComparisonRequest,
  type BrowseNavigationState,
  type BrowseWorkspaceHandle,
} from "../explorer/BrowseWorkspace";
import type { FileClipboardState } from "../../core/files/types";
import { sameWindowsPath } from "../../core/files/pathDisplay";
import {
  VirtualFolderDiffList,
  type VirtualFolderDiffListHandle,
} from "./VirtualFolderDiffList";
import {
  VirtualTextDiff,
  type VirtualTextDiffHandle,
} from "./VirtualTextDiff";
import type { BinaryDiffRange, FolderDiffEntry, FolderDiffFilter } from "./types";
import { useFileDiff, BINARY_PAGE_SIZE } from "./useFileDiff";
import { useEditSession } from "./useEditSession";
import { useFolderDiff } from "./useFolderDiff";

type PaneId = "left" | "right";
type CompareView = "browse" | "folder" | "file";

const EditableMergeView = lazy(() => import("./EditableMergeView"));
const FOLDER_FILTERS: readonly { value: FolderDiffFilter; label: TranslationKey }[] = [
  { value: "all", label: "comparisonFilterAll" },
  { value: "differences", label: "comparisonFilterDifferences" },
  { value: "different", label: "comparisonFilterDifferent" },
  { value: "added", label: "comparisonFilterAdded" },
  { value: "deleted", label: "comparisonFilterDeleted" },
  { value: "time", label: "comparisonFilterTime" },
  { value: "same", label: "comparisonFilterSame" },
  { value: "error", label: "comparisonFilterErrors" },
];

export interface CompareNavigationState {
  activePane: PaneId;
  path: string;
  split: boolean;
  canBack: boolean;
  canForward: boolean;
  canUp: boolean;
  searchQuery: string;
  searchMode: BrowseNavigationState["searchMode"];
  searchResultCount: number;
  totalEntries: number;
  searchBoth: boolean;
  canSearchBoth: boolean;
  editing: boolean;
}

export interface CompareWorkspaceHandle {
  navigateActive: (path: string) => void;
  back: () => void;
  forward: () => void;
  up: () => void;
  moveSelection: (delta: number) => void;
  openSelection: () => void;
  nextDifference: () => void;
  previousDifference: () => void;
  toggleSplit: () => void;
  activatePane: (pane: PaneId) => void;
  findInDirectory: () => void;
  setSearchQuery: (query: string) => void;
  setSearchMode: (mode: BrowseNavigationState["searchMode"]) => void;
  setSearchBoth: (enabled: boolean) => void;
  commitSearch: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  paste: () => void;
  renameSelection: () => void;
  recycleSelection: () => void;
  refresh: () => void;
  togglePreview: () => void;
}

interface CompareWorkspaceProps {
  initialRoot: string;
  routeVisible?: boolean;
  onNavigationChange: (state: CompareNavigationState) => void;
  onScrollVelocity: (velocity: number) => void;
  onSuccess: (message: string) => void;
  clipboard?: FileClipboardState | null;
  onClipboardChange?: SetFileClipboard;
  previewPinned: boolean;
  onPreviewPinnedChange: (pinned: boolean) => void;
  mediaAutoplay?: boolean;
  onMediaAutoplayChange?: (enabled: boolean) => void;
  paneRatio?: number;
  previewWidth?: number;
  globalSearchRoots?: readonly string[];
  hoverDelayMs?: number;
  onPaneRatioChange?: (ratio: number) => void;
  onPreviewWidthChange?: (width: number) => void;
  launchRequest?: {
    token: number;
    leftPath: string;
    rightPath: string;
    kind: "file" | "directory";
  } | null;
  onLaunchConsumed?: (token: number) => void;
}

function parentDirectory(path: string): string {
  const normalized = path.replace(/[\\/]+$/, "");
  const separator = Math.max(normalized.lastIndexOf("\\"), normalized.lastIndexOf("/"));
  return separator > 2 ? normalized.slice(0, separator) : normalized.slice(0, separator + 1);
}

function fileName(path: string): string {
  return path.split(/[\\/]/).at(-1) || path;
}

function HexSide({ bytes, start, different }: { bytes: readonly number[]; start: number; different: ReadonlySet<number> }) {
  return (
    <code className="hex-byte-line">
      {bytes.map((byte, index) => (
        <span className={different.has(start + index) ? "is-different" : undefined} key={index}>
          {byte.toString(16).padStart(2, "0")}
        </span>
      ))}
    </code>
  );
}

function BinaryDiffView({
  range,
  onPrevious,
  onNext,
}: {
  range: BinaryDiffRange | null;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { t } = useAppI18n();
  if (!range) return <div className="empty-result">{t("loadingBinaryRange")}</div>;
  const rows = Math.ceil(Math.max(range.left.length, range.right.length) / 16);
  const different = new Set(range.different_indices);
  return (
    <div className="binary-diff-view">
      <div className="binary-range-toolbar">
        <button className="icon-button" type="button" title={t("previousByteRange")} aria-label={t("previousByteRange")} onClick={onPrevious}>
          <ArrowLeft size={15} />
        </button>
        <code>0x{range.offset.toString(16).padStart(8, "0")}</code>
        <button className="icon-button" type="button" title={t("nextByteRange")} aria-label={t("nextByteRange")} onClick={onNext}>
          <ArrowRight size={15} />
        </button>
        <span>{formatBytes(range.left_size)} / {formatBytes(range.right_size)}</span>
      </div>
      <div className="hex-column-headings">
        <span>{t("offset")}</span><span>{t("left")}</span><span>{t("right")}</span>
      </div>
      <div className="hex-rows">
        {Array.from({ length: rows }, (_, row) => {
          const start = row * 16;
          const left = range.left.slice(start, start + 16);
          const right = range.right.slice(start, start + 16);
          return (
            <div className="hex-row" key={start}>
              <code>{(range.offset + start).toString(16).padStart(8, "0")}</code>
              <HexSide bytes={left} start={start} different={different} />
              <HexSide bytes={right} start={start} different={different} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const CompareWorkspace = forwardRef<CompareWorkspaceHandle, CompareWorkspaceProps>(
  function CompareWorkspace(
    {
      initialRoot,
      routeVisible = true,
      onNavigationChange,
      onScrollVelocity,
      onSuccess,
      clipboard = null,
      onClipboardChange,
      previewPinned,
      onPreviewPinnedChange,
      mediaAutoplay = false,
      onMediaAutoplayChange,
      paneRatio = 50,
      previewWidth = 320,
      globalSearchRoots = [],
      hoverDelayMs = 40,
      onPaneRatioChange,
      onPreviewWidthChange,
      launchRequest,
      onLaunchConsumed,
    },
    ref,
  ) {
    const { t, formatNumber } = useAppI18n();
    const browserRef = useRef<BrowseWorkspaceHandle>(null);
    const folderDiff = useFolderDiff();
    const fileDiff = useFileDiff();
    const folderListRef = useRef<VirtualFolderDiffListHandle>(null);
    const textListRef = useRef<VirtualTextDiffHandle>(null);
    const [selectedFolderRow, setSelectedFolderRow] = useState(0);
    const [selectedTextRow, setSelectedTextRow] = useState(0);
    const [view, setView] = useState<CompareView>("browse");
    const [strictMtime, setStrictMtime] = useState(false);
    const [browserNavigation, setBrowserNavigation] = useState<BrowseNavigationState>({
      activePane: "left",
      path: initialRoot,
      leftPath: initialRoot,
      rightPath: initialRoot,
      split: true,
      canBack: false,
      canForward: false,
      canUp: false,
      selectedName: null,
      searchQuery: "",
      searchMode: "current",
      searchResultCount: 0,
      totalEntries: 0,
      searchBoth: false,
      canSearchBoth: true,
      canUndo: false,
    });
    const [browserComparisonSelection, setBrowserComparisonSelection] = useState<BrowseComparisonRequest | null>(null);
    const previousFolderStatus = useRef(folderDiff.state.status);
    const consumedLaunchToken = useRef<number | null>(null);
    const {
      state: editState,
      open: openEdit,
      close: closeEdit,
      updateText: updateEditText,
      save: saveEdit,
      rollback: rollbackEdit,
    } = useEditSession();

    const comparingSameFolder = sameWindowsPath(browserNavigation.leftPath, browserNavigation.rightPath);

    useEffect(() => {
      if (!routeVisible) return;
      onNavigationChange({
        activePane: browserNavigation.activePane,
        path: browserNavigation.path,
        split: browserNavigation.split,
        canBack: browserNavigation.canBack,
        canForward: browserNavigation.canForward,
        canUp: browserNavigation.canUp,
        searchQuery: browserNavigation.searchQuery,
        searchMode: browserNavigation.searchMode,
        searchResultCount: browserNavigation.searchResultCount,
        totalEntries: browserNavigation.totalEntries,
        searchBoth: browserNavigation.searchBoth,
        canSearchBoth: browserNavigation.canSearchBoth,
        editing: editState.phase === "ready",
      });
    }, [
      browserNavigation,
      editState.phase,
      onNavigationChange,
      routeVisible,
    ]);

    const startBrowseComparison = useCallback((request: BrowseComparisonRequest) => {
      closeEdit();
      if (request.kind === "file") {
        setView("file");
        setSelectedTextRow(0);
        void fileDiff.start(request.leftPath, request.rightPath);
        return;
      }
      setView("folder");
      fileDiff.reset();
      setSelectedFolderRow(0);
      void folderDiff.start(request.leftPath, request.rightPath, strictMtime);
    }, [closeEdit, fileDiff, folderDiff, strictMtime]);

    useEffect(() => {
      if (!launchRequest || consumedLaunchToken.current === launchRequest.token) return;
      consumedLaunchToken.current = launchRequest.token;
      const fileLaunch = launchRequest.kind === "file";
      if (fileLaunch) setSelectedFolderRow(0);
      else setSelectedTextRow(0);
      browserRef.current?.navigatePane("left", fileLaunch ? parentDirectory(launchRequest.leftPath) : launchRequest.leftPath);
      browserRef.current?.navigatePane("right", fileLaunch ? parentDirectory(launchRequest.rightPath) : launchRequest.rightPath);
      startBrowseComparison(launchRequest);
      onLaunchConsumed?.(launchRequest.token);
    }, [launchRequest, onLaunchConsumed, startBrowseComparison]);

    const openFolderDiffEntry = useCallback(
      (entry: FolderDiffEntry) => {
        if (entry.kind !== "file" || !entry.left || !entry.right) return;
        startBrowseComparison({ kind: "file", leftPath: entry.left.path, rightPath: entry.right.path });
      },
      [startBrowseComparison],
    );

    const startEditing = useCallback(() => {
      const inspection = fileDiff.state.inspection;
      if (inspection?.kind !== "text") return;
      void openEdit(inspection.left_path, inspection.right_path);
    }, [fileDiff.state.inspection, openEdit]);

    const closeEditing = useCallback(() => {
      const inspection = fileDiff.state.inspection;
      closeEdit();
      if (inspection?.kind === "text") {
        setSelectedTextRow(0);
        void fileDiff.start(inspection.left_path, inspection.right_path);
      }
    }, [closeEdit, fileDiff]);

    const moveSelection = useCallback(
      (delta: number) => {
        if (view === "folder") {
          setSelectedFolderRow((current) =>
            Math.min(Math.max(current + delta, 0), Math.max(folderDiff.state.totalEntries - 1, 0)),
          );
        } else if (view === "file" && fileDiff.state.inspection?.kind === "text") {
          setSelectedTextRow((current) =>
            Math.min(Math.max(current + delta, 0), Math.max(fileDiff.state.totalRows - 1, 0)),
          );
        }
      },
      [fileDiff.state.inspection?.kind, fileDiff.state.totalRows, folderDiff.state.totalEntries, view],
    );

    const jumpDifference = useCallback(
      async (direction: 1 | -1) => {
        if (view === "folder") {
          const position = await folderDiff.findDifference(selectedFolderRow, direction);
          if (position !== null) {
            folderDiff.ensureRange(position, position + 1);
            setSelectedFolderRow(position);
          }
        } else if (view === "file" && fileDiff.state.inspection?.kind === "text") {
          const position = await fileDiff.findDifference(selectedTextRow, direction);
          if (position !== null) {
            fileDiff.ensureTextRange(position, position + 1);
            setSelectedTextRow(position);
          }
        }
      },
      [fileDiff, folderDiff, selectedFolderRow, selectedTextRow, view],
    );

    useEffect(() => {
      if (view === "folder") folderListRef.current?.scrollToPosition(selectedFolderRow);
    }, [selectedFolderRow, view]);
    useEffect(() => {
      if (view === "file") textListRef.current?.scrollToPosition(selectedTextRow);
    }, [selectedTextRow, view]);
    useEffect(() => {
      if (
        previousFolderStatus.current === "loading" &&
        folderDiff.state.status === "ready"
      ) {
        onSuccess(t("folderComparisonComplete"));
      }
      previousFolderStatus.current = folderDiff.state.status;
    }, [folderDiff.state.status, onSuccess, t]);

    useImperativeHandle(ref, () => ({
      navigateActive(path) {
        closeEdit();
        setView("browse");
        browserRef.current?.navigateActive(path);
      },
      back() {
        closeEdit();
        setView("browse");
        browserRef.current?.back();
      },
      forward() {
        closeEdit();
        setView("browse");
        browserRef.current?.forward();
      },
      up() {
        closeEdit();
        setView("browse");
        browserRef.current?.up();
      },
      moveSelection(delta) {
        if (view === "browse") {
          browserRef.current?.moveSelection(delta < 0 ? "up" : "down");
          return;
        }
        moveSelection(delta);
      },
      openSelection() {
        if (view === "browse") browserRef.current?.openSelection();
        else if (view === "folder") {
          const entry = folderDiff.entryAt(selectedFolderRow);
          if (entry) openFolderDiffEntry(entry);
        }
      },
      nextDifference() {
        void jumpDifference(1);
      },
      previousDifference() {
        void jumpDifference(-1);
      },
      toggleSplit() {
        setView("browse");
        browserRef.current?.toggleSplit();
      },
      activatePane(pane) {
        browserRef.current?.activatePane(pane);
      },
      findInDirectory() {
        setView("browse");
        window.requestAnimationFrame(() => browserRef.current?.findInDirectory());
      },
      setSearchQuery(query) {
        browserRef.current?.setSearchQuery(query);
      },
      setSearchMode(mode) {
        browserRef.current?.setSearchMode(mode);
      },
      setSearchBoth(enabled) {
        browserRef.current?.setSearchBoth(enabled);
      },
      commitSearch() {
        browserRef.current?.commitSearch();
      },
      copySelection() {
        if (view === "browse") browserRef.current?.copySelection();
      },
      cutSelection() {
        if (view === "browse") browserRef.current?.cutSelection();
      },
      paste() {
        if (view === "browse") browserRef.current?.paste();
      },
      renameSelection() {
        if (view === "browse") browserRef.current?.renameSelection();
      },
      recycleSelection() {
        if (view === "browse") browserRef.current?.recycleSelection();
      },
      refresh() {
        if (view === "browse") browserRef.current?.refresh();
      },
      togglePreview() {
        if (view === "browse") browserRef.current?.togglePreview();
      },
    }));

    const folderBusy = folderDiff.state.status === "loading";
    const binaryOffset = fileDiff.state.binary?.offset ?? 0;
    return (
      <section className="compare-workspace" aria-label={t("compareWorkspace")} hidden={!routeVisible} inert={!routeVisible}>
        <div className="compare-toolbar">
          <div className="compare-view-tabs" role="tablist" aria-label={t("compareViews")}>
            <button
              className={view === "browse" ? "is-active" : undefined}
              type="button"
              role="tab"
              aria-selected={view === "browse"}
              onClick={() => setView("browse")}
            >
              <Columns2 size={15} /> {t("browse")}
            </button>
            <button
              className={view === "folder" ? "is-active" : undefined}
              type="button"
              role="tab"
              aria-selected={view === "folder"}
              onClick={() => setView("folder")}
            >
              <ListTree size={15} /> {t("folderDiff")}
            </button>
            {fileDiff.state.status !== "idle" ? (
              <button
                className={view === "file" ? "is-active" : undefined}
                type="button"
                role="tab"
                aria-selected={view === "file"}
                onClick={() => setView("file")}
              >
                {fileDiff.state.inspection?.kind === "binary" ? <Binary size={15} /> : <FileDiff size={15} />}
                {t("fileDiff")}
              </button>
            ) : null}
          </div>

          <div className="compare-actions">
            <label className="mtime-toggle">
              <input
                type="checkbox"
                checked={strictMtime}
                onChange={(event) => setStrictMtime(event.target.checked)}
              />
              <span>{t("strictTime")}</span>
            </label>
            <button
              className="command-button"
              type="button"
              disabled={browserComparisonSelection?.kind !== "file"}
              onClick={() => { if (browserComparisonSelection?.kind === "file") startBrowseComparison(browserComparisonSelection); }}
            >
              <FileDiff size={15} /> {t("files")}
            </button>
            <button
              className="command-button is-primary"
              type="button"
              disabled={
                !browserNavigation.split ||
                !browserNavigation.leftPath ||
                !browserNavigation.rightPath ||
                comparingSameFolder
              }
              onClick={() => startBrowseComparison({
                kind: "directory", leftPath: browserNavigation.leftPath, rightPath: browserNavigation.rightPath,
              })}
              title={
                comparingSameFolder
                  ? t("sameFoldersHint")
                  : t("compareFolders")
              }
            >
              <Play size={14} fill="currentColor" /> {t("compare")}
            </button>
            <button
              className="icon-button cancel-button"
              type="button"
              title={t("cancelFolderComparison")}
              aria-label={t("cancelFolderComparison")}
              disabled={!folderBusy}
              onClick={folderDiff.cancel}
            >
              <Square size={13} fill="currentColor" />
            </button>
          </div>
        </div>

        <div className={`compare-browser-surface${view === "browse" ? "" : " is-hidden"}`}>
          {comparingSameFolder ? <div className="compare-root-notice" role="status">{t("sameFoldersHint")}</div> : null}
          <BrowseWorkspace
            previewPinned={previewPinned}
            onPreviewPinnedChange={onPreviewPinnedChange}
            ref={browserRef}
            initialRoot={initialRoot}
            routeVisible={routeVisible && view === "browse"}
            presentation="list"
            paneRatio={paneRatio}
            previewWidth={previewWidth}
            globalSearchRoots={globalSearchRoots}
            onPaneRatioChange={onPaneRatioChange}
            onPreviewWidthChange={onPreviewWidthChange}
            onNavigationChange={setBrowserNavigation}
            onScrollVelocity={onScrollVelocity}
            onSuccess={onSuccess}
            hoverDelayMs={hoverDelayMs}
            onCompareSelection={startBrowseComparison}
            onComparisonSelectionChange={setBrowserComparisonSelection}
            mediaAutoplay={mediaAutoplay}
            onMediaAutoplayChange={onMediaAutoplayChange}
            clipboard={clipboard}
            onClipboardChange={onClipboardChange}
          />
        </div>

        {view === "folder" ? (
          <div className="folder-diff-pane">
            <div className="folder-diff-summary">
              <FolderGit2 size={15} />
              <span>{folderDiff.state.status === "loading" ? t("statusComparing") : folderDiff.state.status === "ready" ? t("statusReady") : folderDiff.state.status === "error" ? t("statusFailed") : folderDiff.state.status === "cancelled" ? t("statusCancelled") : t("statusReady")}</span>
              <span>{t("comparisonVisibleCount", { visible: formatNumber(folderDiff.state.totalEntries), total: formatNumber(folderDiff.state.stats?.total_entries ?? 0) })}</span>
              <span>{t("changedCount", { count: formatNumber(folderDiff.state.stats?.different ?? 0) })}</span>
              <span
                title={t("verificationReadHint")}
              >
                {t("readForVerification", { size: formatBytes(
                  folderDiff.state.progress?.bytes_hashed ??
                    folderDiff.state.stats?.bytes_hashed ??
                    0,
                ) })}
              </span>
              {folderDiff.state.stats ? (
                <span>{t("filesVerified", { count: formatNumber(folderDiff.state.stats.hashed_files) })}</span>
              ) : null}
              {folderDiff.state.error ? <strong>{folderDiff.state.error}</strong> : null}
            </div>
            <div className="folder-diff-filters" role="group" aria-label={t("comparisonFilters")}>
              {FOLDER_FILTERS.map(({ value, label }) => (
                <button key={value} type="button" className={folderDiff.state.filter === value ? "command-button is-active" : "command-button"}
                  aria-pressed={folderDiff.state.filter === value}
                  onClick={() => { folderDiff.setFilter(value); setSelectedFolderRow(0); }}>
                  {t(label)}
                </button>
              ))}
            </div>
            <div className="folder-diff-headings"><span>{t("left")}</span><span>{t("status")}</span><span>{t("right")}</span></div>
            <VirtualFolderDiffList
              key={`${folderDiff.state.sessionId}/${folderDiff.state.filter}`}
              ref={folderListRef}
              totalEntries={folderDiff.state.totalEntries}
              status={folderDiff.state.pageLoading ? "loading" : folderDiff.state.status}
              error={folderDiff.state.error}
              selectedPosition={selectedFolderRow}
              entryAt={folderDiff.entryAt}
              onNeedRange={folderDiff.ensureRange}
              onSelect={setSelectedFolderRow}
              onOpen={openFolderDiffEntry}
              onScrollVelocity={onScrollVelocity}
            />
          </div>
        ) : view === "file" ? (
          <div className={editState.phase === "ready" ? "file-diff-pane is-editing" : "file-diff-pane"}>
            <div className="file-diff-summary">
              <button
                className="icon-button"
                type="button"
                title={t("returnFolderComparison")}
                aria-label={t("returnFolderComparison")}
                onClick={() => {
                  closeEdit();
                  setView("folder");
                }}
              >
                <RotateCcw size={15} />
              </button>
              <strong>{fileDiff.state.inspection ? t(fileDiff.state.inspection.kind === "binary" ? "binary" : "text") : t("loading")}</strong>
              <span>{fileName(fileDiff.state.inspection?.left_path ?? "")}</span>
              <span>{fileName(fileDiff.state.inspection?.right_path ?? "")}</span>
              {fileDiff.state.inspection?.kind === "text" ? (
                <small>
                  {fileDiff.state.inspection.left_encoding}/{fileDiff.state.inspection.left_line_ending}
                  {" ↔ "}
                  {fileDiff.state.inspection.right_encoding}/{fileDiff.state.inspection.right_line_ending}
                </small>
              ) : null}
              {fileDiff.state.inspection?.kind === "text" && editState.phase !== "ready" ? (
                <button
                  className="command-button"
                  type="button"
                  disabled={editState.phase === "loading"}
                  onClick={startEditing}
                >
                  <Pencil size={14} /> {editState.phase === "loading" ? t("opening") : t("editMerge")}
                </button>
              ) : null}
              {fileDiff.state.error || editState.error ? (
                <b>{fileDiff.state.error ?? editState.error}</b>
              ) : null}
            </div>
            {fileDiff.state.inspection?.kind === "binary" ? (
              <BinaryDiffView
                range={fileDiff.state.binary}
                onPrevious={() => fileDiff.readBinaryOffset(binaryOffset - BINARY_PAGE_SIZE)}
                onNext={() => fileDiff.readBinaryOffset(binaryOffset + BINARY_PAGE_SIZE)}
              />
            ) : editState.phase === "ready" && editState.left && editState.right ? (
              <Suspense fallback={<div className="empty-result">{t("loadingEditor")}</div>}>
                <EditableMergeView
                  left={editState.left}
                  right={editState.right}
                  busySide={editState.busySide}
                  error={editState.error}
                  conflict={editState.conflict}
                  onChange={updateEditText}
                  onSave={(side) => void saveEdit(side)}
                  onRollback={(side) => void rollbackEdit(side)}
                  onClose={closeEditing}
                />
              </Suspense>
            ) : editState.phase === "loading" ? (
              <div className="empty-result">{t("openingProtectedEdit")}</div>
            ) : (
              <>
                <div className="text-diff-headings"><span>{t("left")}</span><span>{t("right")}</span></div>
                <VirtualTextDiff
                  ref={textListRef}
                  totalRows={fileDiff.state.totalRows}
                  selectedPosition={selectedTextRow}
                  rowAt={fileDiff.rowAt}
                  onNeedRange={fileDiff.ensureTextRange}
                  onSelect={setSelectedTextRow}
                  onScrollVelocity={onScrollVelocity}
                />
              </>
            )}
          </div>
        ) : null}

      </section>
    );
  },
);
