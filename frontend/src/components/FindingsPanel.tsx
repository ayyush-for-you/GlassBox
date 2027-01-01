import { useEffect, useRef, useState } from "react";
import type { IndexedFinding, Severity } from "../types/scan";
import {
  type CopyStatus,
  copyTextToClipboard,
  formatFindingEvidence,
} from "../utils/clipboard";
import { IconCheck, IconChevron } from "./Icons";

interface FindingsPanelProps {
  isImage: boolean;
  isDocx?: boolean;
  currentPage: number;
  machineView: boolean;
  summary: string;
  findings: IndexedFinding[];
  disclaimer: string;
  selectedFindingId: string | null;
  onSelectFinding: (finding: IndexedFinding) => void;
  onCloseMachineView: () => void;
  statusContent?: React.ReactNode;
  footerContent?: React.ReactNode;
  statusKey?: string;
}

const SEVERITY_ORDER: { key: Severity; label: string; colorVar: string; softVar: string }[] = [
  {
    key: "high",
    label: "High severity",
    colorVar: "var(--risk-high)",
    softVar: "var(--risk-high-soft)",
  },
  {
    key: "medium",
    label: "Medium severity",
    colorVar: "var(--risk-medium)",
    softVar: "var(--risk-medium-soft)",
  },
  {
    key: "low",
    label: "Low severity",
    colorVar: "var(--risk-low)",
    softVar: "var(--risk-low-soft)",
  },
];

function categoryLabel(category: IndexedFinding["category"]): string {
  switch (category) {
    case "hidden_text":
      return "Hidden text";
    case "tiny_text":
      return "Tiny text";
    case "off_page_text":
      return "Off-page text";
    case "zero_width_or_bidi":
      return "Zero-width / bidi";
    case "hijack_phrase":
      return "Hijack phrase";
    case "text_under_black_box":
      return "Text under black box";
    case "gps_location":
      return "GPS location";
    case "editor_metadata":
      return "Editor metadata";
    case "tracked_change":
      return "Tracked change";
    case "comment":
      return "Comment";
    case "macro":
      return "Macro";
    case "external_link":
      return "External link";
    case "embedded_file":
      return "Embedded file";
    case "field_code":
      return "Risky field code";
    case "needs_review":
      return "Needs review";
    case "metadata":
      return "Metadata";
  }
}

export function FindingsPanel({
  isImage,
  isDocx = false,
  currentPage,
  machineView,
  summary,
  findings,
  disclaimer,
  selectedFindingId,
  onSelectFinding,
  onCloseMachineView,
  statusContent,
  footerContent,
  statusKey,
}: FindingsPanelProps) {
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [copyStates, setCopyStates] = useState<Record<string, CopyStatus>>({});
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const statusRef = useRef<HTMLDivElement | null>(null);
  const copyTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const timers = copyTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  async function handleCopyEvidence(
    e: React.MouseEvent<HTMLButtonElement>,
    finding: IndexedFinding,
  ) {
    e.stopPropagation();
    const ok = await copyTextToClipboard(
      formatFindingEvidence(finding, categoryLabel(finding.category)),
    );
    const nextState: CopyStatus = ok ? "copied" : "failed";
    setCopyStates((prev) => ({ ...prev, [finding.id]: nextState }));

    if (copyTimersRef.current[finding.id]) {
      window.clearTimeout(copyTimersRef.current[finding.id]);
    }
    copyTimersRef.current[finding.id] = window.setTimeout(() => {
      setCopyStates((prev) => {
        const copy = { ...prev };
        delete copy[finding.id];
        return copy;
      });
    }, 2000);
  }

  function renderCopyButton(finding: IndexedFinding) {
    const status = copyStates[finding.id] ?? "idle";
    const label =
      status === "copied"
        ? "Copied"
        : status === "failed"
          ? "Copy failed"
          : "Copy evidence";
    return (
      <button
        type="button"
        data-copy-evidence="true"
        data-copy-status={status}
        onClick={(e) => {
          void handleCopyEvidence(e, finding);
        }}
        className="px-2 py-0.5 border rounded-[3px] text-[11px] font-medium shrink-0 cursor-pointer"
        style={{
          borderColor:
            status === "failed"
              ? "var(--risk-high)"
              : status === "copied"
                ? "var(--status-ok)"
                : "var(--border-strong)",
          backgroundColor:
            status === "failed"
              ? "var(--risk-high-soft)"
              : status === "copied"
                ? "var(--status-ok-soft)"
                : "var(--bg-surface)",
          color:
            status === "failed"
              ? "var(--risk-high)"
              : status === "copied"
                ? "var(--status-ok)"
                : "var(--text-primary)",
        }}
      >
        {label}
      </button>
    );
  }

  useEffect(() => {
    if (!selectedFindingId) {
      return;
    }
    const target = findings.find((f) => f.id === selectedFindingId);
    if (target && target.category === "metadata" && !metadataOpen) {
      setMetadataOpen(true);
    }
    const node = itemRefs.current[selectedFindingId];
    if (node) {
      node.scrollIntoView({ block: "nearest" });
    }
  }, [selectedFindingId, findings, metadataOpen]);

  const hasVisibleStatus = Boolean(
    statusKey && statusKey.replace(/\|0\|/g, "").replace(/\|/g, "").trim().length > 0,
  );
  useEffect(() => {
    if (hasVisibleStatus && statusRef.current) {
      statusRef.current.scrollIntoView({ block: "end" });
    }
  }, [statusKey, hasVisibleStatus]);

  const contentFindings = findings.filter((f) => f.category !== "metadata");
  const metadataFindings = findings.filter((f) => f.category === "metadata");
  const flaggedOnPage = findings.filter((f) => f.page === currentPage);
  const showMachinePane = !isImage && !isDocx && machineView;

  const severityRank: Record<Severity, number> = { low: 0, medium: 1, high: 2 };
  const orderedContentFindings = SEVERITY_ORDER.flatMap((group) =>
    contentFindings.filter((f) => f.severity === group.key),
  );

  const categoryStats = Array.from(
    findings
      .reduce<Map<IndexedFinding["category"], { count: number; maxSeverity: Severity }>>(
        (acc, f) => {
          const prev = acc.get(f.category);
          if (!prev) {
            acc.set(f.category, { count: 1, maxSeverity: f.severity });
          } else {
            prev.count += 1;
            if (severityRank[f.severity] > severityRank[prev.maxSeverity]) {
              prev.maxSeverity = f.severity;
            }
          }
          return acc;
        },
        new Map(),
      )
      .entries(),
  ).sort(
    (a, b) =>
      b[1].count - a[1].count ||
      severityRank[b[1].maxSeverity] - severityRank[a[1].maxSeverity],
  );
  const maxCategoryCount = categoryStats.reduce(
    (max, [, stat]) => Math.max(max, stat.count),
    1,
  );

  return (
    <aside
      aria-label="Inspection report"
      className="flex flex-col min-w-0 lg:h-full max-h-[680px] lg:max-h-none overflow-hidden lg:border-l lg:border-[var(--border-subtle)] lg:pl-5"
    >
      {/* Flat report heading — no card box */}
      <div className="pb-2.5 border-b border-[var(--border-subtle)] shrink-0 space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            {showMachinePane ? `Page ${currentPage} flagged text` : "Findings report"}
          </span>
          {showMachinePane ? (
            <button
              type="button"
              onClick={onCloseMachineView}
              className="text-xs font-medium underline underline-offset-4 text-[var(--accent)] cursor-pointer"
            >
              Back to findings
            </button>
          ) : (
            <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
              {findings.length} total
            </span>
          )}
        </div>

        <h2 className="font-display text-lg font-semibold tracking-tight text-[var(--text-primary)] leading-snug m-0">
          {showMachinePane
            ? "Machine view: flagged text"
            : findings.length === 0
              ? "No known indicators found"
              : summary}
        </h2>
        {showMachinePane && (
          <p className="text-[11px] text-[var(--text-secondary)] leading-snug m-0">
            Shows only extracted text flagged by the scan on page {currentPage}. Click an entry to highlight and dim other boxes.
          </p>
        )}
      </div>

      {/* Scrollable numbered findings list (no stacked boxes) */}
      <div className="py-2 space-y-3 overflow-y-auto panel-scroll min-w-0 flex-1 min-h-0 pr-1">
        {showMachinePane ? (
          <div aria-label="Machine view: flagged text">
            {flaggedOnPage.length === 0 ? (
              <p className="py-4 text-xs text-[var(--text-secondary)] m-0">
                No flagged text on page {currentPage}.
              </p>
            ) : (
              <ol className="list-none p-0 m-0 divide-y divide-[var(--border-subtle)]">
                {flaggedOnPage.map((finding, idx) => {
                  const selected = selectedFindingId === finding.id;
                  const dimmed = selectedFindingId !== null && !selected;
                  const sevColor =
                    finding.severity === "high"
                      ? "var(--risk-high)"
                      : finding.severity === "medium"
                        ? "var(--risk-medium)"
                        : "var(--risk-low)";
                  const sevSoft =
                    finding.severity === "high"
                      ? "var(--risk-high-soft)"
                      : finding.severity === "medium"
                        ? "var(--risk-medium-soft)"
                        : "var(--risk-low-soft)";
                  return (
                    <li key={finding.id}>
                      <div
                        ref={(el) => {
                          itemRefs.current[finding.id] = el;
                        }}
                        role="button"
                        tabIndex={0}
                        data-machine-item="true"
                        data-selected={selected ? "true" : "false"}
                        onClick={() => onSelectFinding(finding)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectFinding(finding);
                          }
                        }}
                        className="py-3 px-2 cursor-pointer min-w-0 flex items-start gap-3"
                        style={{
                          backgroundColor: selected ? sevSoft : "transparent",
                          borderLeft: selected ? `3px solid ${sevColor}` : "3px solid transparent",
                          opacity: dimmed ? 0.55 : 1,
                        }}
                      >
                        <span
                          className="font-mono-tech text-xs font-semibold shrink-0 pt-0.5 w-6"
                          style={{ color: sevColor }}
                        >
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-baseline justify-between gap-2 min-w-0">
                            <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                              {categoryLabel(finding.category)}
                            </span>
                            <span
                              className="font-mono-tech text-[10px] font-semibold uppercase shrink-0"
                              style={{ color: sevColor }}
                            >
                              {finding.severity}
                            </span>
                          </div>

                          <div
                            className="font-mono-tech text-[11px] leading-snug px-2.5 py-1.5 border-l-2 break-words whitespace-pre-wrap"
                            style={{
                              borderColor: sevColor,
                              backgroundColor: "var(--code-bg)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {finding.text}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                              {finding.bbox ? `bbox [${finding.bbox.join(", ")}] pt` : `Page ${currentPage}`}
                            </span>
                            {renderCopyButton(finding)}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {metadataFindings.some((f) => f.page === null) && (
              <p className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)] m-0">
                Document-level metadata ({metadataFindings.filter((f) => f.page === null).length}) is available in the findings list.
              </p>
            )}

            <div ref={statusRef}>{statusContent}</div>
          </div>
        ) : (
          <>
            {isImage && (
              <div
                role="note"
                className="border-l-2 pl-3 py-1.5 space-y-0.5 text-[11px]"
                style={{
                  borderColor: "var(--risk-medium)",
                  backgroundColor: "var(--risk-medium-soft)",
                  color: "var(--text-primary)",
                }}
              >
                <div className="font-mono-tech text-[10px] font-semibold uppercase text-[var(--risk-medium)]">
                  Image scan scope (no OCR)
                </div>
                <p className="leading-snug m-0">
                  Hidden text or AI commands visible inside an image are not checked yet. Missing metadata is never evidence that an image is unedited.
                </p>
              </div>
            )}

            {isDocx && (
              <div
                role="note"
                className="border-l-2 pl-3 py-1.5 space-y-0.5 text-[11px]"
                style={{
                  borderColor: "var(--risk-medium)",
                  backgroundColor: "var(--risk-medium-soft)",
                  color: "var(--text-primary)",
                }}
              >
                <div className="font-mono-tech text-[10px] font-semibold uppercase text-[var(--risk-medium)]">
                  DOCX scan scope (not checked)
                </div>
                <p className="leading-snug m-0">
                  Not checked: text or AI commands inside embedded image pixels (no OCR), vector/metafile graphics (EMF, WMF, SVG), chart data and SmartArt internals, visual layout or overlapping shapes (no page preview), and password-protected files. Light text on unclear backgrounds is marked Needs review and kept in the Safe Copy.
                </p>
              </div>
            )}

            {findings.length === 0 && (
              <div
                className="border-l-2 pl-3 py-2 space-y-1.5"
                style={{
                  borderColor: "var(--status-ok)",
                  backgroundColor: "var(--status-ok-soft)",
                }}
              >
                <div className="flex items-center gap-2 text-[var(--status-ok)]">
                  <IconCheck className="w-4 h-4 shrink-0" />
                  <p className="text-sm font-semibold text-[var(--text-primary)] m-0">
                    No known indicators found
                  </p>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)] m-0">
                  {disclaimer}
                </p>
              </div>
            )}

            {findings.length > 0 && contentFindings.length === 0 && (
              <p className="py-2 text-xs text-[var(--text-secondary)] m-0">
                No {isImage ? "GPS or editor metadata" : isDocx ? "hidden text, tracked changes, comments, macros, links, fields, or hijack clues" : "hidden, tiny, off-page, blackout, or hijack text"} clues found. Expand Metadata below to inspect {isImage ? "image" : "document"} fields.
              </p>
            )}

            {orderedContentFindings.length > 0 && (
              <ol className="list-none p-0 m-0 divide-y divide-[var(--border-subtle)]">
                {orderedContentFindings.map((finding, idx) => {
                  const selected = selectedFindingId === finding.id;
                  const sevColor =
                    finding.severity === "high"
                      ? "var(--risk-high)"
                      : finding.severity === "medium"
                        ? "var(--risk-medium)"
                        : "var(--risk-low)";
                  const sevSoft =
                    finding.severity === "high"
                      ? "var(--risk-high-soft)"
                      : finding.severity === "medium"
                        ? "var(--risk-medium-soft)"
                        : "var(--risk-low-soft)";
                  return (
                    <li key={finding.id}>
                      <div
                        ref={(el) => {
                          itemRefs.current[finding.id] = el;
                        }}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectFinding(finding)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectFinding(finding);
                          }
                        }}
                        className="py-3 px-2 cursor-pointer min-w-0 flex items-start gap-3"
                        style={{
                          backgroundColor: selected ? sevSoft : "transparent",
                          borderLeft: selected ? `3px solid ${sevColor}` : "3px solid transparent",
                        }}
                      >
                        <span
                          className="font-mono-tech text-xs font-semibold shrink-0 pt-0.5 w-6"
                          style={{ color: sevColor }}
                        >
                          {String(idx + 1).padStart(2, "0")}
                        </span>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2 min-w-0">
                            <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                              {categoryLabel(finding.category)}
                            </span>
                            <div className="flex items-baseline gap-2 shrink-0">
                              <span
                                className="font-mono-tech text-[10px] font-semibold uppercase"
                                style={{ color: sevColor }}
                              >
                                {finding.severity}
                              </span>
                              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                                {finding.page !== null ? `P${finding.page}` : "DOC"}
                              </span>
                            </div>
                          </div>

                          <div
                            className="font-mono-tech text-[11px] leading-snug px-2.5 py-1.5 border-l-2 break-words whitespace-pre-wrap"
                            style={{
                              borderColor: sevColor,
                              backgroundColor: "var(--code-bg)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {finding.text}
                          </div>

                          <p className="text-xs leading-relaxed text-[var(--text-secondary)] m-0">
                            {finding.reason}
                          </p>

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate">
                              {finding.bbox ? `bbox [${finding.bbox.join(", ")}] pt` : ""}
                            </span>
                            {renderCopyButton(finding)}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {metadataFindings.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-1">
                <button
                  type="button"
                  onClick={() => setMetadataOpen((open) => !open)}
                  aria-expanded={metadataOpen}
                  className="w-full py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Metadata ({metadataFindings.length})
                  </span>
                  <IconChevron
                    className={`w-4 h-4 text-[var(--text-secondary)] ${metadataOpen ? "rotate-180" : ""}`}
                  />
                </button>

                {metadataOpen && (
                  <ol className="list-none p-0 m-0 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                    {metadataFindings.map((finding, idx) => {
                      const selected = selectedFindingId === finding.id;
                      return (
                        <li key={finding.id}>
                          <div
                            ref={(el) => {
                              itemRefs.current[finding.id] = el;
                            }}
                            role="button"
                            tabIndex={0}
                            onClick={() => onSelectFinding(finding)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onSelectFinding(finding);
                              }
                            }}
                            className="py-2.5 px-2 cursor-pointer min-w-0 flex items-start gap-2.5"
                            style={{
                              backgroundColor: selected ? "var(--bg-elevated)" : "transparent",
                            }}
                          >
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)] shrink-0 pt-0.5 w-5">
                              {String(orderedContentFindings.length + idx + 1).padStart(2, "0")}
                            </span>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="font-mono-tech text-[11px] text-[var(--text-primary)] break-all">
                                  {finding.text}
                                </span>
                                {finding.page !== null && (
                                  <span className="font-mono-tech text-[10px] shrink-0 text-[var(--text-muted)]">
                                    P{finding.page}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] text-[var(--text-secondary)] min-w-0 m-0">
                                  {finding.reason}
                                </p>
                                {renderCopyButton(finding)}
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}

            {categoryStats.length > 0 && (
              <div
                aria-label="Findings by category"
                className="border-t border-[var(--border-subtle)] pt-3 space-y-2"
              >
                <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  By category
                </div>
                <div className="space-y-1.5">
                  {categoryStats.map(([category, stat]) => {
                    const barColor =
                      stat.maxSeverity === "high"
                        ? "var(--risk-high)"
                        : stat.maxSeverity === "medium"
                          ? "var(--risk-medium)"
                          : "var(--risk-low)";
                    return (
                      <div
                        key={category}
                        className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_24px] items-center gap-2.5"
                      >
                        <span className="text-xs text-[var(--text-primary)] truncate">
                          {categoryLabel(category)}
                        </span>
                        <div
                          className="h-1.5 w-full overflow-hidden"
                          style={{ backgroundColor: "var(--bg-elevated)" }}
                        >
                          <div
                            className="h-full"
                            style={{
                              width: `${(stat.count / maxCategoryCount) * 100}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                        <span className="font-mono-tech text-[11px] font-semibold text-right text-[var(--text-primary)]">
                          {stat.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {findings.length > 0 && (
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)] m-0">
                {disclaimer}
              </p>
            )}

            <div ref={statusRef}>{statusContent}</div>
          </>
        )}
      </div>

      {/* Pinned footer actions: always visible at 1366x650 and 125% zoom */}
      {footerContent}
    </aside>
  );
}
