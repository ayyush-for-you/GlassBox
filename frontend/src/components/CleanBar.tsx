import { useState } from "react";
import type { SealCertificate } from "../types/scan";
import { type CopyStatus, copyTextToClipboard } from "../utils/clipboard";
import { downloadCertificateJson, formatUtcTimestamp } from "../utils/hash";
import { IconAlert, IconDownload, IconShield } from "./Icons";

interface CleanStatusProps {
  warnings: string[];
  cleanError: string | null;
  cleanSummary: string | null;
  safeCopyCert: SealCertificate | null;
  safeCopySealError: string | null;
}

export function CleanStatusMessages({
  warnings,
  cleanError,
  cleanSummary,
  safeCopyCert,
  safeCopySealError,
}: CleanStatusProps) {
  const [hashCopyStatus, setHashCopyStatus] = useState<CopyStatus>("idle");

  const hasAny =
    Boolean(cleanError) ||
    Boolean(cleanSummary) ||
    Boolean(safeCopySealError) ||
    Boolean(safeCopyCert) ||
    warnings.length > 0;

  if (!hasAny) {
    return null;
  }

  async function handleCopySafeHash(hash: string) {
    const ok = await copyTextToClipboard(hash);
    setHashCopyStatus(ok ? "copied" : "failed");
    window.setTimeout(() => setHashCopyStatus("idle"), 2000);
  }

  return (
    <div className="space-y-2 min-w-0">
      {cleanError && (
        <div
          role="alert"
          className="border rounded-[4px] px-2.5 py-2 flex items-start gap-2 text-xs"
          style={{
            borderColor: "var(--risk-high)",
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
          <span className="[overflow-wrap:anywhere]">{cleanError}</span>
        </div>
      )}

      {cleanSummary && (
        <div
          className="border rounded-[4px] px-2.5 py-2 font-mono-tech text-[11px] text-[var(--text-primary)] [overflow-wrap:anywhere]"
          style={{
            borderColor: "var(--status-ok)",
            backgroundColor: "var(--status-ok-soft)",
          }}
        >
          {cleanSummary}
        </div>
      )}

      {safeCopySealError && (
        <div
          role="alert"
          className="border rounded-[4px] px-2.5 py-2 flex items-start gap-2 text-xs"
          style={{
            borderColor: "var(--risk-high)",
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
          <span className="[overflow-wrap:anywhere]">{safeCopySealError}</span>
        </div>
      )}

      {safeCopyCert && (
        <div
          className="border rounded-[4px] px-2.5 py-2 space-y-1.5"
          style={{
            borderColor: "var(--status-ok)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-tech text-[11px] font-semibold text-[var(--status-ok)]">
              SAFE COPY SEALED
            </span>
            <button
              type="button"
              onClick={() => downloadCertificateJson(safeCopyCert)}
              className="h-6 px-2 border rounded-[3px] font-mono-tech text-[10px] shrink-0 cursor-pointer"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-primary)",
              }}
            >
              RE-DOWNLOAD JSON
            </button>
          </div>
          <div className="space-y-0.5 font-mono-tech text-[10px] text-[var(--text-secondary)]">
            <div className="text-[var(--text-primary)] break-all">
              ID: {safeCopyCert.proof_id}
            </div>
            <div>{formatUtcTimestamp(safeCopyCert.sealed_at)}</div>
            {safeCopyCert.finding_counts && (
              <div>
                Scan counts: {safeCopyCert.finding_counts.total} (
                {safeCopyCert.finding_counts.high}H /{" "}
                {safeCopyCert.finding_counts.medium}M /{" "}
                {safeCopyCert.finding_counts.low}L)
              </div>
            )}
            <button
              type="button"
              data-copy-hash="safe-copy-sealed"
              data-copy-status={hashCopyStatus}
              title="Click to copy SHA-256 hash"
              onClick={() => {
                void handleCopySafeHash(safeCopyCert.sha256);
              }}
              className="w-full text-left font-mono-tech text-[10px] border rounded-[2px] px-1.5 py-1 flex items-start justify-between gap-2 cursor-pointer hover:border-[var(--accent)]"
              style={{
                borderColor:
                  hashCopyStatus === "failed"
                    ? "var(--risk-high)"
                    : hashCopyStatus === "copied"
                      ? "var(--status-ok)"
                      : "transparent",
                backgroundColor:
                  hashCopyStatus === "failed"
                    ? "var(--risk-high-soft)"
                    : hashCopyStatus === "copied"
                      ? "var(--status-ok-soft)"
                      : "transparent",
                color: "var(--text-muted)",
              }}
            >
              <span className="min-w-0 break-all">
                SHA-256: {safeCopyCert.sha256}
              </span>
              <span
                className="text-[9px] font-semibold shrink-0"
                style={{
                  color:
                    hashCopyStatus === "failed"
                      ? "var(--risk-high)"
                      : hashCopyStatus === "copied"
                        ? "var(--status-ok)"
                        : "var(--text-secondary)",
                }}
              >
                {hashCopyStatus === "copied"
                  ? "COPIED"
                  : hashCopyStatus === "failed"
                    ? "COPY FAILED"
                    : "COPY"}
              </span>
            </button>
          </div>
        </div>
      )}

      {warnings.length > 0 && (
        <div
          role="alert"
          className="border rounded-[4px] p-2.5 space-y-1.5"
          style={{
            borderColor: "var(--risk-medium)",
            backgroundColor: "var(--risk-medium-soft)",
          }}
        >
          <div className="flex items-center gap-2">
            <IconAlert className="w-4 h-4 shrink-0 text-[var(--risk-medium)]" />
            <span className="font-mono-tech text-[11px] font-semibold uppercase text-[var(--text-primary)]">
              Safe Copy warnings ({warnings.length})
            </span>
          </div>
          <ul className="space-y-1 text-[11px] text-[var(--text-primary)] list-disc pl-4">
            {warnings.map((warning, idx) => (
              <li key={idx} className="[overflow-wrap:anywhere]">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

interface CleanActionFooterProps {
  isImage: boolean;
  cleaning: boolean;
  disabled: boolean;
  canSealSafeCopy: boolean;
  sealingSafeCopy: boolean;
  onDownloadClean: () => void;
  onSealSafeCopy: () => void;
}

export function CleanActionFooter({
  isImage,
  cleaning,
  disabled,
  canSealSafeCopy,
  sealingSafeCopy,
  onDownloadClean,
  onSealSafeCopy,
}: CleanActionFooterProps) {
  return (
    <div
      className="px-3 py-2.5 border-t shrink-0 space-y-2"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
        {isImage
          ? "Applies rotation, converts to sRGB, zeroes transparent RGB, and strips metadata."
          : "Removes flagged hidden, tiny, and off-page spans, flattens pages, and drops metadata."}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onDownloadClean}
          disabled={disabled || cleaning}
          className="flex-1 min-w-[138px] h-9 px-2.5 border rounded-[4px] text-xs font-mono-tech font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          style={{
            borderColor: "var(--btn-primary-border)",
            backgroundColor: "var(--btn-primary-bg)",
            color: "var(--btn-primary-fg)",
          }}
        >
          <IconDownload className="w-3.5 h-3.5 shrink-0" />
          <span>{cleaning ? "BUILDING..." : "Download Safe Copy"}</span>
        </button>

        {canSealSafeCopy && (
          <button
            type="button"
            onClick={onSealSafeCopy}
            disabled={disabled || sealingSafeCopy}
            className="flex-1 min-w-[138px] h-9 px-2.5 border rounded-[4px] text-xs font-mono-tech font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          >
            <IconShield className="w-3.5 h-3.5 shrink-0" />
            <span>{sealingSafeCopy ? "SEALING..." : "Seal this Safe Copy"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
