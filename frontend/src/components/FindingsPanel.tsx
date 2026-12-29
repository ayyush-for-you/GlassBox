import { useEffect, useRef, useState } from "react";
import type { IndexedFinding, Severity } from "../types/scan";
import { IconCheck, IconChevron } from "./Icons";

interface FindingsPanelProps {
  isImage: boolean;
  findings: IndexedFinding[];
  disclaimer: string;
  selectedFindingId: string | null;
  onSelectFinding: (finding: IndexedFinding) => void;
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
    case "metadata":
      return "Metadata";
  }
}

export function FindingsPanel({
  isImage,
  findings,
  disclaimer,
  selectedFindingId,
  onSelectFinding,
}: FindingsPanelProps) {
  const [metadataOpen, setMetadataOpen] = useState(false);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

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

  const contentFindings = findings.filter((f) => f.category !== "metadata");
  const metadataFindings = findings.filter((f) => f.category === "metadata");

  return (
    <aside
      aria-label="Inspection findings"
      className="border rounded-[2px] flex flex-col min-w-0 max-h-[calc(100vh-186px)]"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <h2 className="font-mono-tech text-xs font-semibold tracking-wider uppercase text-[var(--text-primary)]">
          Findings
        </h2>
        <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
          {findings.length} total
        </span>
      </div>

      <div className="p-3 space-y-3 overflow-y-auto panel-scroll min-w-0 flex-1">
        {isImage && (
          <div
            role="note"
            className="border rounded-[2px] px-2.5 py-2 space-y-1 text-[11px]"
            style={{
              borderColor: "var(--risk-medium)",
              backgroundColor: "var(--risk-medium-soft)",
              color: "var(--text-primary)",
            }}
          >
            <div className="font-mono-tech text-[10px] font-semibold uppercase text-[var(--risk-medium)]">
              Image scan scope (no OCR)
            </div>
            <p className="leading-snug">
              Hidden text or AI commands visible inside an image are not checked yet. Missing metadata is never evidence that an image is unedited.
            </p>
          </div>
        )}

        {findings.length === 0 && (
          <div
            className="border rounded-[2px] p-4 space-y-2"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <div className="flex items-center gap-2 text-[var(--accent-cyan)]">
              <IconCheck className="w-4 h-4 shrink-0" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No known indicators found
              </p>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {disclaimer}
            </p>
          </div>
        )}

        {findings.length > 0 && contentFindings.length === 0 && (
          <div
            className="border rounded-[2px] px-3 py-2 text-xs text-[var(--text-secondary)]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            No {isImage ? "GPS or editor metadata" : "hidden, tiny, off-page, blackout, or hijack text"} clues found. Expand Metadata below to inspect {isImage ? "image" : "document"} fields.
          </div>
        )}

        {SEVERITY_ORDER.map((group) => {
          const groupItems = contentFindings.filter((f) => f.severity === group.key);
          if (groupItems.length === 0) {
            return null;
          }

          return (
            <div key={group.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block w-2 h-2 shrink-0"
                    style={{ backgroundColor: group.colorVar }}
                  />
                  <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                    {group.label}
                  </span>
                </div>
                <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  {groupItems.length}
                </span>
              </div>

              <div className="space-y-2">
                {groupItems.map((finding) => {
                  const selected = selectedFindingId === finding.id;
                  return (
                    <button
                      key={finding.id}
                      ref={(el) => {
                        itemRefs.current[finding.id] = el;
                      }}
                      type="button"
                      onClick={() => onSelectFinding(finding)}
                      className="w-full text-left border rounded-[2px] p-2.5 space-y-1.5 cursor-pointer min-w-0"
                      style={{
                        borderColor: selected
                          ? group.colorVar
                          : "var(--border-subtle)",
                        backgroundColor: selected
                          ? group.softVar
                          : "var(--bg-elevated)",
                        borderLeftWidth: "3px",
                        borderLeftColor: group.colorVar,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {categoryLabel(finding.category)}
                        </span>
                        <span className="font-mono-tech text-[10px] shrink-0 text-[var(--text-secondary)]">
                          {finding.page !== null ? `P${finding.page}` : "DOC"}
                        </span>
                      </div>

                      <div
                        className="font-mono-tech text-[11px] leading-snug px-2 py-1.5 border rounded-[2px] break-words whitespace-pre-wrap"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--code-bg)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {finding.text}
                      </div>

                      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {finding.reason}
                      </p>

                      {finding.bbox && (
                        <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                          bbox [{finding.bbox.join(", ")}] pt
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {metadataFindings.length > 0 && (
          <div
            className="border rounded-[2px]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <button
              type="button"
              onClick={() => setMetadataOpen((open) => !open)}
              aria-expanded={metadataOpen}
              className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <span
                  className="inline-block w-2 h-2 shrink-0"
                  style={{ backgroundColor: "var(--risk-low)" }}
                />
                <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                  Metadata ({metadataFindings.length})
                </span>
              </div>
              <IconChevron
                className={`w-4 h-4 text-[var(--text-secondary)] ${metadataOpen ? "rotate-180" : ""}`}
              />
            </button>

            {metadataOpen && (
              <div
                className="p-2 border-t space-y-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                {metadataFindings.map((finding) => {
                  const selected = selectedFindingId === finding.id;
                  return (
                    <button
                      key={finding.id}
                      ref={(el) => {
                        itemRefs.current[finding.id] = el;
                      }}
                      type="button"
                      onClick={() => onSelectFinding(finding)}
                      className="w-full text-left border rounded-[2px] p-2 space-y-1 cursor-pointer min-w-0"
                      style={{
                        borderColor: selected
                          ? "var(--accent-cyan)"
                          : "var(--border-subtle)",
                        backgroundColor: selected
                          ? "var(--accent-cyan-soft)"
                          : "var(--bg-elevated)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-[11px] text-[var(--text-primary)] break-all">
                          {finding.text}
                        </span>
                        {finding.page !== null && (
                          <span className="font-mono-tech text-[10px] shrink-0 text-[var(--text-secondary)]">
                            P{finding.page}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {finding.reason}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {findings.length > 0 && (
          <p className="text-[11px] leading-relaxed text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]">
            {disclaimer}
          </p>
        )}
      </div>
    </aside>
  );
}
