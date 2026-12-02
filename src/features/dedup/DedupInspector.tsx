import { CircleAlert, Cpu } from "lucide-react";
import { useAppI18n } from "../../i18n/i18n";
import { formatBytes } from "../../ui/formatBytes";
import type { DedupScanState } from "./scanState";

interface DedupInspectorProps {
  state: DedupScanState;
  phase: string;
  selection: string;
  hasSelectedFile: boolean;
  workerError: string | null;
  width: number;
  onResize: (value: number) => void;
}

export function DedupInspector({ state, phase, selection, hasSelectedFile, workerError, width, onResize }: DedupInspectorProps) {
  const { t, formatNumber } = useAppI18n();
  return (
    <>
      <button
        className="inspector-resizer"
        type="button"
        role="separator"
        aria-label={t("resizeScanInspector")}
        aria-orientation="vertical"
        aria-valuemin={220}
        aria-valuemax={420}
        aria-valuenow={Math.round(width)}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const bounds = event.currentTarget.parentElement?.getBoundingClientRect();
          if (bounds) onResize(bounds.right - event.clientX);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            onResize(width + (event.key === "ArrowLeft" ? 8 : -8));
          }
        }}
      />
      <aside className="inspector" aria-label={t("signalInspector")}>
        <div className="inspector-heading">
          <span>{t("signalInspector")}</span>
          <Cpu size={16} />
        </div>

        <dl className="signal-grid">
          <div><dt>{t("task")}</dt><dd>{state.taskId ?? t("notAssigned")}</dd></div>
          <div><dt>{t("phase")}</dt><dd>{phase}</dd></div>
          <div><dt>{t("processed")}</dt><dd>{formatNumber(state.progress?.processed ?? state.stats?.files_seen ?? 0)}</dd></div>
          <div><dt>{t("candidates")}</dt><dd>{formatNumber(state.progress?.candidate_files ?? state.stats?.head_tail_candidate_files ?? 0)}</dd></div>
          <div><dt>{t("bytesRead")}</dt><dd>{formatBytes(state.progress?.bytes_read ?? state.stats?.bytes_read ?? 0)}</dd></div>
          <div><dt>{t("skipped")}</dt><dd>{formatNumber(state.skipped.length)}</dd></div>
        </dl>

        <div className="selected-file">
          <span>{t("selected")}</span>
          <strong>{hasSelectedFile ? t("duplicateFile") : t("noFileSelected")}</strong>
          <p>{selection}</p>
        </div>

        {state.error ? (
          <div className="worker-warning scan-warning" role="alert">
            <CircleAlert size={17} />
            <span>{state.error}</span>
          </div>
        ) : null}

        {workerError ? (
          <div className="worker-warning" role="status">
            <CircleAlert size={17} />
            <span>{workerError}</span>
          </div>
        ) : null}
      </aside>
    </>
  );
}
