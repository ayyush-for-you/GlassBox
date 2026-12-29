import type { IndexedFinding, PageInfo, RenderedPage } from "../types/scan";
import { IconEye } from "./Icons";

interface PageViewerProps {
  currentPage: number;
  pageCount: number;
  pageInfo: PageInfo | null;
  renderedPage: RenderedPage | null;
  rendering: boolean;
  renderError: string | null;
  findingsOnPage: IndexedFinding[];
  selectedFindingId: string | null;
  showHighlights: boolean;
  onToggleHighlights: () => void;
  onPageChange: (page: number) => void;
  onSelectFinding: (id: string) => void;
}

function boxColors(severity: IndexedFinding["severity"], selected: boolean) {
  if (severity === "high") {
    return {
      border: "var(--risk-high)",
      fill: selected ? "rgba(239, 68, 68, 0.28)" : "rgba(239, 68, 68, 0.14)",
    };
  }
  if (severity === "medium") {
    return {
      border: "var(--risk-medium)",
      fill: selected ? "rgba(245, 158, 11, 0.28)" : "rgba(245, 158, 11, 0.14)",
    };
  }
  return {
    border: "var(--accent-cyan)",
    fill: selected ? "rgba(6, 182, 212, 0.24)" : "rgba(6, 182, 212, 0.10)",
  };
}

function formatCategoryShort(category: IndexedFinding["category"]): string {
  switch (category) {
    case "hidden_text":
      return "HIDDEN";
    case "tiny_text":
      return "TINY";
    case "off_page_text":
      return "OFF-PAGE";
    case "zero_width_or_bidi":
      return "ZW/BIDI";
    case "hijack_phrase":
      return "HIJACK";
    case "text_under_black_box":
      return "BLACKOUT";
    case "metadata":
      return "ANNOT";
  }
}

export function PageViewer({
  currentPage,
  pageCount,
  pageInfo,
  renderedPage,
  rendering,
  renderError,
  findingsOnPage,
  selectedFindingId,
  showHighlights,
  onToggleHighlights,
  onPageChange,
  onSelectFinding,
}: PageViewerProps) {
  const refWidth = renderedPage?.width || pageInfo?.width || 0;
  const refHeight = renderedPage?.height || pageInfo?.height || 0;
  const rotation = renderedPage?.rotation ?? pageInfo?.rotation ?? 0;

  const boxFindings = findingsOnPage.filter((f) => f.bbox !== null);

  return (
    <section
      aria-label="PDF page preview"
      className="border rounded-[2px] flex flex-col min-w-0"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="h-7 px-2.5 border rounded-[2px] font-mono-tech text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-primary)",
            }}
          >
            PREV
          </button>
          <span className="font-mono-tech text-xs text-[var(--text-primary)] px-1">
            PAGE {currentPage} / {pageCount}
          </span>
          <button
            type="button"
            disabled={currentPage >= pageCount}
            onClick={() => onPageChange(currentPage + 1)}
            className="h-7 px-2.5 border rounded-[2px] font-mono-tech text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-primary)",
            }}
          >
            NEXT
          </button>
          {rotation !== 0 && (
            <span
              className="font-mono-tech text-[10px] px-1.5 py-0.5 border rounded-[2px]"
              style={{
                borderColor: "var(--accent-cyan)",
                color: "var(--accent-cyan-strong)",
              }}
            >
              ROTATED {rotation} deg
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
            {boxFindings.length} box{boxFindings.length === 1 ? "" : "es"} on page
          </span>
          <button
            type="button"
            onClick={onToggleHighlights}
            aria-pressed={showHighlights}
            className="h-7 px-2.5 border rounded-[2px] font-mono-tech text-xs flex items-center gap-1.5 cursor-pointer"
            style={{
              borderColor: showHighlights
                ? "var(--accent-cyan)"
                : "var(--border-strong)",
              backgroundColor: showHighlights
                ? "var(--accent-cyan-soft)"
                : "var(--bg-surface)",
              color: showHighlights
                ? "var(--accent-cyan-strong)"
                : "var(--text-secondary)",
            }}
          >
            <IconEye className="w-3.5 h-3.5" />
            <span>{showHighlights ? "HIGHLIGHTS ON" : "HIGHLIGHTS OFF"}</span>
          </button>
        </div>
      </div>

      <div
        className="p-3 flex items-center justify-center min-h-[340px] max-h-[calc(100vh-225px)] overflow-auto panel-scroll"
        style={{ backgroundColor: "var(--code-bg)" }}
      >
        {rendering && !renderedPage && (
          <div className="font-mono-tech text-xs text-[var(--text-secondary)] py-12">
            Rendering page {currentPage}...
          </div>
        )}

        {renderError && !renderedPage && (
          <div
            role="alert"
            className="border rounded-[2px] px-3 py-2 text-xs"
            style={{
              borderColor: "var(--risk-high)",
              backgroundColor: "var(--risk-high-soft)",
              color: "var(--text-primary)",
            }}
          >
            {renderError}
          </div>
        )}

        {renderedPage && (
          <div className="relative inline-block max-w-full border border-[var(--border-strong)] bg-white">
            <img
              src={renderedPage.blobUrl}
              alt={`Rendered PDF page ${currentPage}`}
              draggable={false}
              className="block max-h-[calc(100vh-258px)] w-auto max-w-full select-none"
            />

            {showHighlights && refWidth > 0 && refHeight > 0 && (
              <div className="absolute inset-0 overflow-hidden">
                {boxFindings.map((finding) => {
                  const bbox = finding.bbox;
                  if (!bbox) {
                    return null;
                  }
                  const [rawX0, rawY0, rawX1, rawY1] = bbox;
                  const isOffPage =
                    rawX1 < 0 ||
                    rawY1 < 0 ||
                    rawX0 > refWidth ||
                    rawY0 > refHeight ||
                    finding.category === "off_page_text";

                  let leftPct = (rawX0 / refWidth) * 100;
                  let topPct = (rawY0 / refHeight) * 100;
                  let widthPct = ((rawX1 - rawX0) / refWidth) * 100;
                  let heightPct = ((rawY1 - rawY0) / refHeight) * 100;

                  if (isOffPage) {
                    const clampedW = Math.max(4, Math.min(20, Math.abs(widthPct) || 12));
                    const clampedH = Math.max(2.5, Math.min(10, Math.abs(heightPct) || 4));
                    leftPct = Math.max(0, Math.min(100 - clampedW, leftPct));
                    topPct = Math.max(0, Math.min(100 - clampedH, topPct));
                    widthPct = clampedW;
                    heightPct = clampedH;
                  } else {
                    leftPct = Math.max(0, leftPct);
                    topPct = Math.max(0, topPct);
                    widthPct = Math.max(0.8, Math.min(100 - leftPct, widthPct));
                    heightPct = Math.max(0.8, Math.min(100 - topPct, heightPct));
                  }

                  const selected = selectedFindingId === finding.id;
                  const colors = boxColors(finding.severity, selected);

                  return (
                    <button
                      key={finding.id}
                      type="button"
                      onClick={() => onSelectFinding(finding.id)}
                      title={`${finding.category}: ${finding.text}`}
                      aria-label={`Highlight ${finding.category} (${finding.severity})`}
                      className="absolute p-0 m-0 cursor-pointer"
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                        border: `${selected ? 2 : 1.5}px ${isOffPage ? "dashed" : "solid"} ${colors.border}`,
                        backgroundColor: colors.fill,
                        zIndex: selected ? 20 : 10,
                        outline: selected ? `1px solid ${colors.border}` : "none",
                        outlineOffset: selected ? "1px" : "0px",
                      }}
                    >
                      {selected && (
                        <span
                          className="absolute -top-4 left-0 px-1 py-px font-mono-tech text-[9px] leading-none text-white whitespace-nowrap pointer-events-none"
                          style={{ backgroundColor: colors.border }}
                        >
                          {formatCategoryShort(finding.category)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
