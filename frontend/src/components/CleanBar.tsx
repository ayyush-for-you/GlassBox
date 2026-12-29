import { IconAlert, IconDownload } from "./Icons";

interface CleanBarProps {
  cleaning: boolean;
  disabled: boolean;
  warnings: string[];
  cleanError: string | null;
  cleanSummary: string | null;
  onDownloadClean: () => void;
}

export function CleanBar({
  cleaning,
  disabled,
  warnings,
  cleanError,
  cleanSummary,
  onDownloadClean,
}: CleanBarProps) {
  return (
    <div className="space-y-2">
      <div
        className="border rounded-[2px] px-3 py-2 flex flex-wrap items-center justify-between gap-3"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--text-primary)]">
            Sanitize document
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Strips flagged hidden, tiny, and off-page spans, flattens pages to images, and drops metadata, annotations, and attachments.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadClean}
          disabled={disabled || cleaning}
          className="h-9 px-4 border rounded-[2px] text-xs font-mono-tech font-semibold flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            borderColor: "var(--accent-cyan)",
            backgroundColor: "var(--accent-cyan)",
            color: "#041219",
          }}
        >
          <IconDownload className="w-3.5 h-3.5" />
          <span>{cleaning ? "BUILDING SAFE COPY..." : "DOWNLOAD SAFE COPY"}</span>
        </button>
      </div>

      {cleanError && (
        <div
          role="alert"
          className="border rounded-[2px] px-3 py-2 flex items-start gap-2 text-xs"
          style={{
            borderColor: "var(--risk-high)",
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
          <span>{cleanError}</span>
        </div>
      )}

      {cleanSummary && (
        <div
          className="border rounded-[2px] px-3 py-2 font-mono-tech text-xs text-[var(--text-primary)]"
          style={{
            borderColor: "var(--accent-cyan)",
            backgroundColor: "var(--accent-cyan-soft)",
          }}
        >
          {cleanSummary}
        </div>
      )}

      {warnings.length > 0 && (
        <div
          role="alert"
          className="border rounded-[2px] p-3 space-y-1.5"
          style={{
            borderColor: "var(--risk-medium)",
            backgroundColor: "var(--risk-medium-soft)",
          }}
        >
          <div className="flex items-center gap-2">
            <IconAlert className="w-4 h-4 shrink-0 text-[var(--risk-medium)]" />
            <span className="font-mono-tech text-xs font-semibold uppercase text-[var(--text-primary)]">
              Safe Copy warnings ({warnings.length})
            </span>
          </div>
          <ul className="space-y-1 text-xs text-[var(--text-primary)] list-disc pl-5">
            {warnings.map((warning, idx) => (
              <li key={idx} className="break-words">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
