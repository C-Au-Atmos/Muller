import { CheckCheck, FolderPlus, FolderSearch, ListChecks, Play, Search, Square, Trash2, X } from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { displayPath } from "../../core/files/pathDisplay";
import { useAppI18n, type TranslationKey } from "../../i18n/i18n";
import { DirectorySearchBar } from "../../ui/files/DirectorySearchBar";
import { formatBytes } from "../../ui/formatBytes";
import type { WorkspaceTab } from "../../workspace/workspaceModel";
import type { RecyclePromptItem } from "./cleanupSelection";
import { DedupInspector } from "./DedupInspector";
import { DuplicateCleanupDialog } from "./DuplicateCleanupDialog";
import { DuplicateGroupDetail } from "./DuplicateGroupDetail";
import { VirtualDuplicateList } from "./VirtualDuplicateList";
import { createInitialScanState, type ScanStatus } from "./scanState";
import type { ScanPhase } from "./types";
import { useDedupScan } from "./useDedupScan";
import { useDuplicateResults } from "./useDuplicateResults";
import { useScanLocations } from "./useScanLocations";

const EMPTY_SCAN_STATE = createInitialScanState();
const PHASE_LABELS: Record<ScanPhase, TranslationKey> = {
  discovering: "phaseDiscovering",
  fingerprinting: "phaseFingerprinting",
  full_hashing: "phaseFullHashing",
  complete: "statusComplete",
};
const STATUS_LABELS: Record<ScanStatus, TranslationKey> = {
  idle: "statusReady", starting: "statusStarting", scanning: "statusScanning",
  done: "statusComplete", cancelled: "statusCancelled", error: "statusFailed",
};

export interface DedupSummary {
  active: boolean;
  status: TranslationKey;
  locations: string;
  selection: string;
}

export interface DedupWorkspaceHandle {
  cancel: () => void;
  moveSelection: (delta: number, extend: boolean) => void;
  openSearch: () => void;
  selectAll: () => void;
}

interface DedupWorkspaceProps {
  tab: WorkspaceTab;
  tabs: readonly WorkspaceTab[];
  visible: boolean;
  inspectorWidth: number;
  workerError: string | null;
  onResizeInspector: (width: number) => void;
  onScrollVelocity: (velocity: number) => void;
  onSuccess: (message: string) => void;
  onNavigate: () => void;
  onVisualState: (state: "idle" | "scanning" | "success" | "danger") => void;
  onSummary: (summary: DedupSummary) => void;
}

export const DedupWorkspace = forwardRef<DedupWorkspaceHandle, DedupWorkspaceProps>(function DedupWorkspace({
  tab, tabs, visible, inspectorWidth, workerError, onResizeInspector, onScrollVelocity,
  onSuccess, onNavigate, onVisualState, onSummary,
}, ref) {
  const { t, formatNumber } = useAppI18n();
  const { state, start, cancel, reset, removePaths } = useDedupScan();
  const [owner, setOwner] = useState<string | null>(null);
  const [minSize, setMinSize] = useState("1024");
  const [review, setReview] = useState<readonly RecyclePromptItem[] | null>(null);
  const generation = useRef(0);
  const previousStatus = useRef(state.status);
  const ownsScan = owner === tab.id;
  const scanState = ownsScan ? state : EMPTY_SCAN_STATE;
  const scanActive = scanState.status === "starting" || scanState.status === "scanning";
  const { scanRoot, scanRoots, effectiveScanRoots, editRoot, completeRoot, chooseRoots, removeRoot } =
    useScanLocations(tab.id, tab.virtualLocation === "this-pc" ? null : tab.path, visible);
  const {
    duplicateListRef, duplicateSearchRef, duplicateQuery, setDuplicateQuery, duplicateSearchOpen,
    openDuplicateSearch, closeDuplicateSearch, filteredDuplicateGroups, duplicateRows,
    openDuplicateGroup, openDuplicateGroupOrdinal, showDuplicateGroup, closeDuplicateGroup,
    selectedDuplicatePaths, selectedDuplicatePosition, selectedDuplicateOrdinal, selectedDuplicateFile,
    fileCount, selectDuplicatePosition, moveDuplicateSelection, selectAllDuplicateFiles, selectConfirmedDuplicates,
    adoptSuggestions, confirmedDuplicates, duplicateDecisions, duplicateDecisionError, markDuplicatePath,
    cleanupCandidates, resetSelection,
  } = useDuplicateResults(scanState.groups, ownsScan);
  const parsedMinSize = Number(minSize);
  const scanInputValid = effectiveScanRoots.length > 0 && Number.isInteger(parsedMinSize) && parsedMinSize >= 0;
  const canRecycleSelected = cleanupCandidates.length > 0 && scanState.status === "done";
  const progress = scanState.progress;
  const statusKey = STATUS_LABELS[scanState.status];
  const phase = t(progress ? PHASE_LABELS[progress.phase] : statusKey);
  const progressPercent = progress?.total != null
    ? Math.min(100, Math.round(progress.processed / Math.max(progress.total, 1) * 100)) : null;
  const progressDetail = scanState.error ?? (progress ? t("progressFiles", {
    processed: formatNumber(progress.processed), total: progress.total === null ? t("unknown") : formatNumber(progress.total),
  }) : t(statusKey));
  const locations = effectiveScanRoots.map(displayPath).join("; ");
  const selection = `${selectedDuplicateOrdinal + 1} / ${fileCount}`;
  useLayoutEffect(() => {
    onSummary({ active: scanActive, status: statusKey, locations, selection });
  }, [locations, onSummary, scanActive, selection, statusKey]);
  useImperativeHandle(ref, () => ({
    cancel, moveSelection: moveDuplicateSelection, openSearch: openDuplicateSearch, selectAll: selectAllDuplicateFiles,
  }), [cancel, moveDuplicateSelection, openDuplicateSearch, selectAllDuplicateFiles]);

  useEffect(() => {
    if (owner === null || tabs.some((item) => item.id === owner)) return;
    generation.current += 1;
    reset();
    resetSelection();
    setOwner(null);
  }, [owner, reset, resetSelection, tabs]);
  useEffect(() => {
    if (!visible || !ownsScan) setReview(null);
  }, [visible, ownsScan]);
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = state.status;
    const finished = (previous === "scanning" || previous === "starting") && state.status === "done";
    const failed = (previous === "scanning" || previous === "starting") && state.status === "error";
    if (finished) onSuccess(t("duplicateScanComplete"));
    if (ownsScan && visible && (finished || failed)) {
      onVisualState(finished ? "success" : "danger");
      const timer = window.setTimeout(() => onVisualState("idle"), finished ? 1400 : 1800);
      return () => window.clearTimeout(timer);
    }
    onVisualState(ownsScan && visible && scanActive ? "scanning" : "idle");
  }, [onSuccess, onVisualState, ownsScan, scanActive, state.status, t, visible]);

  const handleStartScan = (event: FormEvent) => {
    event.preventDefault();
    if (!scanInputValid) return;
    generation.current += 1;
    setReview(null);
    resetSelection();
    setOwner(tab.id);
    void start({ roots: effectiveScanRoots, minSize: parsedMinSize });
  };
  const closeReview = useCallback(() => setReview(null), []);
  if (!visible) return null;
  const reviewGeneration = generation.current;

  return (
    <>
      <section
        className={
          openDuplicateGroup
            ? "result-pane duplicate-result-pane has-group-detail"
            : duplicateSearchOpen
            ? "result-pane duplicate-result-pane has-search"
            : "result-pane duplicate-result-pane"
        }
        aria-label={t("duplicateResults")}
      >
        <div className="result-toolbar scan-toolbar">
          <form className="scan-actions" onSubmit={handleStartScan}>
            <label className="scan-root-field">
              <FolderSearch size={16} />
              <input
                aria-label={t("scanLocation")}
                value={scanRoot}
                spellCheck={false}
                onChange={(event) => editRoot(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Tab") return;
                  event.preventDefault();
                  void completeRoot(event.shiftKey);
                }}
              />
            </label>
            <button className="icon-button" type="button" aria-label={t("chooseScanFolders")} title={t("chooseScanFolders")} onClick={() => void chooseRoots(t("chooseFoldersToScan"))}>
              <FolderPlus size={16} />
            </button>
            <label className="scan-min-size">
              <span>{t("minimumBytes")}</span>
              <input
                aria-label={t("minimumBytes")}
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={minSize}
                onChange={(event) => setMinSize(event.target.value)}
              />
            </label>
            <button
              className="command-button is-primary"
              type="submit"
              aria-label={t("startDuplicateScan")}
              title={scanActive ? t("restartScan") : t("startScan")}
              disabled={!scanInputValid}
            >
              <Play size={15} fill="currentColor" />
              <span>{scanActive ? t("restart") : t("scan")}</span>
            </button>
            <button
              className="icon-button cancel-button"
              type="button"
              aria-label={t("cancelScan")}
              title={t("cancelScan")}
              disabled={!scanActive}
              onClick={cancel}
            >
              <Square size={14} fill="currentColor" />
            </button>
            <button
              className={duplicateSearchOpen ? "icon-button is-active" : "icon-button"}
              type="button"
              aria-label={t("searchDuplicateResults")}
              title={t("searchDuplicateShortcut")}
              aria-pressed={duplicateSearchOpen}
              onClick={openDuplicateSearch}
            >
              <Search size={15} />
            </button>
          </form>
          {scanRoots.length > 0 ? (
            <div className="scan-root-list" aria-label={t("scanRoots")}>
              {scanRoots.map((root) => (
                <span key={root} title={displayPath(root)}>
                  {displayPath(root)}
                  <button type="button" aria-label={t("removePath", { path: displayPath(root) })} onClick={() => removeRoot(root)}><X size={14} /></button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="scan-summary" aria-live="polite">
            <span className={`scan-status is-${scanState.status}`}>
              {t(statusKey)}
            </span>
            <strong>
              {duplicateQuery.trim()
                ? t("groupCount", { count: `${formatNumber(filteredDuplicateGroups.length)}/${formatNumber(scanState.groups.length)}` })
                : t("groupCount", { count: formatNumber(scanState.groups.length) })}
            </strong>
            <span>{t("reclaimable", { size: formatBytes(scanState.reclaimableBytes) })}</span>
          </div>
        </div>

        {openDuplicateGroup ? (
          <DuplicateGroupDetail
            group={openDuplicateGroup}
            ordinal={openDuplicateGroupOrdinal}
            decisions={duplicateDecisions}
            error={duplicateDecisionError}
            onDecision={markDuplicatePath}
            onBack={() => {
              closeDuplicateGroup();
              onNavigate();
            }}
          />
        ) : (
          <>
            {duplicateSearchOpen ? (
              <DirectorySearchBar
                ref={duplicateSearchRef}
                label={t("searchDuplicateResults")}
                placeholder={t("filterDuplicatePaths")}
                query={duplicateQuery}
                status="ready"
                resultCount={filteredDuplicateGroups.length}
                totalCount={scanState.groups.length}
                onQueryChange={setDuplicateQuery}
                onCommit={() => duplicateListRef.current?.focus()}
                onClose={closeDuplicateSearch}
              />
            ) : null}

            <div className="duplicate-decision-toolbar">
              <button className="command-button" type="button" disabled={scanState.groups.length === 0} onClick={adoptSuggestions}>
                <CheckCheck size={15} /><span>{t("adoptSuggestions")}</span>
              </button>
              <button className="command-button" type="button" disabled={confirmedDuplicates.size === 0} onClick={selectConfirmedDuplicates}>
                <ListChecks size={15} /><span>{t("selectConfirmedDup")}</span>
              </button>
              <button className="command-button" type="button" disabled={fileCount === 0} onClick={selectAllDuplicateFiles}>
                <ListChecks size={15} /><span>{t("selectAll")}</span>
              </button>
              <button className="command-button is-danger" type="button" disabled={!canRecycleSelected} onClick={() => setReview(cleanupCandidates)}>
                <Trash2 size={15} /><span>{t("reviewCleanupCount", { count: formatNumber(cleanupCandidates.length) })}</span>
              </button>
              {duplicateDecisionError ? <span className="duplicate-decision-error" role="alert">{duplicateDecisionError}</span> : null}
            </div>

            <div className="scan-progress-row">
              <div
                className="scan-progress-track"
                role="progressbar"
                aria-label={t("scanProgress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent ?? undefined}
              >
                <span
                  className={progressPercent === null && scanActive ? "is-indeterminate" : ""}
                  style={{ width: progressPercent === null ? undefined : `${progressPercent}%` }}
                />
              </div>
              <span className="scan-phase">
                {phase}
              </span>
              <span
                className={scanState.error ? "scan-detail is-error" : "scan-detail"}
                title={progressDetail}
              >
                {progressDetail}
              </span>
            </div>

            <div className="column-headings duplicate-column-headings" aria-hidden="true">
              <span>{t("file")}</span>
              <span>{t("created")}</span>
              <span>{t("modified")}</span>
              <span>{t("size")}</span>
              <span>{t("decision")}</span>
            </div>
            <VirtualDuplicateList
              ref={duplicateListRef}
              rows={duplicateRows}
              focusPosition={selectedDuplicatePosition}
              selectedPaths={selectedDuplicatePaths}
              decisions={duplicateDecisions}
              status={scanState.status}
              onSelect={selectDuplicatePosition}
              onDecision={markDuplicatePath}
              onOpenGroup={(group) => { showDuplicateGroup(group); onNavigate(); }}
              onScrollVelocity={onScrollVelocity}
            />
          </>
        )}
      </section>
      <DedupInspector state={scanState} phase={phase} hasSelectedFile={!!selectedDuplicateFile}
        selection={selectedDuplicateFile ? displayPath(selectedDuplicateFile.path) : locations}
        workerError={workerError} width={inspectorWidth} onResize={onResizeInspector} />
      {review && ownsScan ? (
        <DuplicateCleanupDialog candidates={review} onClose={closeReview} onSuccess={onSuccess}
          onRecycled={(paths) => { if (generation.current === reviewGeneration) removePaths(paths); }} />
      ) : null}
    </>
  );
});
