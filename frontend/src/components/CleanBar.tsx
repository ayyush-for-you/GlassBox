import type { SealCertificate } from "../types/scan";
import { downloadCertificateJson, formatUtcTimestamp } from "../utils/hash";
import { IconAlert, IconDownload, IconShield } from "./Icons";

interface CleanBarProps {
  isImage: boolean;
  cleaning: boolean;
  disabled: boolean;
  warnings: string[];
  cleanError: string | null;
  cleanSummary: string | null;
  canSealSafeCopy: boolean;
  sealingSafeCopy: boolean;
  safeCopyCert: SealCertificate | null;
  safeCopySealError: string | null;
  onDownloadClean: () => void;
  onSealSafeCopy: () => void;
}

export function CleanBar({
  isImage,
  cleaning,
  disabled,
  warnings,
  cleanError,
  cleanSummary,
  canSealSafeCopy,
  sealingSafeCopy,
  safeCopyCert,
  safeCopySealError,
  onDownloadClean,
  onSealSafeCopy,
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
            {isImage
              ? "Applies photo rotation, converts colour profile to sRGB, zeroes RGB under transparent pixels, and saves only pixels with no metadata."
              : "Strips flagged hidden, tiny, and off-page spans, flattens pages to images, and drops metadata, annotations, and attachments."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canSealSafeCopy && (
            <button
              type="button"
              onClick={onSealSafeCopy}
              disabled={disabled || sealingSafeCopy}
              className="h-9 px-3 border rounded-[2px] text-xs font-mono-tech font-semibold flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                borderColor: "var(--accent-cyan)",
                backgroundColor: "var(--accent-cyan-soft)",
                color: "var(--accent-cyan-strong)",
              }}
            >
              <IconShield className="w-3.5 h-3.5" />
              <span>
                {sealingSafeCopy ? "SEALING SAFE COPY..." : "SEAL THIS SAFE COPY"}
              </span>
            </button>
          )}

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

      {safeCopySealError && (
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
          <span>{safeCopySealError}</span>
        </div>
      )}

      {safeCopyCert && (
        <div
          className="border rounded-[2px] px-3 py-2.5 flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: "var(--accent-cyan)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <div className="min-w-0 space-y-1 font-mono-tech text-[11px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="font-semibold text-[var(--accent-cyan-strong)]">
                SAFE COPY SEALED
              </span>
              <span className="text-[var(--text-primary)]">
                {safeCopyCert.proof_id}
              </span>
              <span className="text-[var(--text-secondary)]">
                {formatUtcTimestamp(safeCopyCert.sealed_at)}
              </span>
              {safeCopyCert.finding_counts && (
                <span className="text-[var(--text-secondary)]">
                  Scan counts: {safeCopyCert.finding_counts.total} ({safeCopyCert.finding_counts.high}H / {safeCopyCert.finding_counts.medium}M / {safeCopyCert.finding_counts.low}L)
                </span>
              )}
            </div>
            <div className="text-[10px] text-[var(--text-muted)] break-all">
              SHA-256: {safeCopyCert.sha256}
            </div>
          </div>
          <button
            type="button"
            onClick={() => downloadCertificateJson(safeCopyCert)}
            className="h-7 px-2.5 border rounded-[2px] font-mono-tech text-[11px] shrink-0 cursor-pointer"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-primary)",
            }}
          >
            RE-DOWNLOAD JSON
          </button>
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
