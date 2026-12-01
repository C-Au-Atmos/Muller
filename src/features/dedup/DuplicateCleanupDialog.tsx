import { Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { displayPath } from "../../core/files/pathDisplay";
import { useAppI18n } from "../../i18n/i18n";
import { formatBytes } from "../../ui/formatBytes";
import { recycleDuplicates } from "./recycleClient";
import type { RecyclePromptItem } from "./cleanupSelection";

interface DuplicateCleanupDialogProps {
  candidates: readonly RecyclePromptItem[];
  onRecycled: (paths: readonly string[]) => void;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function DuplicateCleanupDialog({ candidates, onRecycled, onClose, onSuccess }: DuplicateCleanupDialogProps) {
  const { t, formatDate, formatNumber } = useAppI18n();
  const [items, setItems] = useState(candidates);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancelRef.current?.focus(); }, [items]);
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || busy) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [busy, onClose]);

  const confirm = async () => {
    if (items.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const report = await recycleDuplicates(items.map(({ path, size, expectedBlake3 }) => ({
        path, expectedSize: size, expectedBlake3,
      })));
      if (report.recycled.length) onRecycled(report.recycled);
      if (report.failures.length) {
        const failed = new Set(report.failures.map(({ path }) => displayPath(path).toLowerCase()));
        setItems(items.filter(({ path }) => failed.has(displayPath(path).toLowerCase())));
        setError(report.failures.map(({ path, message }) => `${displayPath(path)}: ${message}`).join("\n"));
      } else {
        onClose();
        onSuccess(t("recycledDuplicates", { count: formatNumber(report.recycled.length) }));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : typeof cause === "string" ? cause : t("unableRecycle"));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="dialog-backdrop" role="presentation">
      <section
        className="confirmation-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recycle-dialog-title"
      >
        <div className="confirmation-dialog-heading">
          <Trash2 size={17} />
          <h2 id="recycle-dialog-title">{t("reviewDuplicateCleanup")}</h2>
        </div>
        <dl>
          <div><dt>{t("files")}</dt><dd>{formatNumber(items.length)}</dd></div>
          <div><dt>{t("estimatedRelease")}</dt><dd>{formatBytes(items.reduce((total, item) => total + item.size, 0))}</dd></div>
        </dl>
        <div className="duplicate-cleanup-review">
          {items.map((item) => (
            <div key={item.path}>
              <span title={displayPath(item.path)}>{displayPath(item.path)}</span>
              <small>{t("cleanupFileDetail", {
                created: item.createdUnixMs === null ? t("unknown") : formatDate(item.createdUnixMs, { dateStyle: "short", timeStyle: "medium" }),
                modified: item.modifiedUnixMs === null ? t("unknown") : formatDate(item.modifiedUnixMs, { dateStyle: "short", timeStyle: "medium" }),
                size: formatBytes(item.size),
                count: formatNumber(item.hardLinkCount),
              })}</small>
              <button
                type="button"
                aria-label={t("removeFromCleanup", { path: displayPath(item.path) })}
                title={t("removeCleanup")}
                disabled={busy}
                onClick={() => setItems((current) => current.filter((candidate) => candidate.path !== item.path))}
              ><X size={14} /></button>
            </div>
          ))}
        </div>
        {error ? <div className="dialog-error" role="alert">{error}</div> : null}
        <div className="confirmation-dialog-actions">
          <button
            ref={cancelRef}
            className="command-button"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            {t("cancel")}
          </button>
          <button
            className="command-button is-danger"
            type="button"
            disabled={busy || items.length === 0}
            onClick={() => void confirm()}
          >
            <Trash2 size={14} /> {busy ? t("moving") : t("moveToRecycleBin", { count: formatNumber(items.length) })}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
