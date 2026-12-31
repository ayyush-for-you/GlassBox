import { useEffect, useRef, useState } from "react";
import type { IndexedFinding, PageInfo, RenderedPage } from "../types/scan";
import { formatBytes } from "./Dropzone";
import { IconEye, IconFile } from "./Icons";

interface PageViewerProps {
  file: File;
  isImage: boolean;
  currentPage: number;
  pageCount: number;
  pageInfo: PageInfo | null;
  renderedPage: RenderedPage | null;
  rendering: boolean;
  renderError: string | null;
  findingsOnPage: IndexedFinding[];
  selectedFindingId: string | null;
  showHighlights: boolean;
  machineView: boolean;
  contrastMode: boolean;
  imageViewMode: "original" | "compare" | "contrast";
  contrastUrl: string | null;
  loadingContrast: boolean;
  contrastError: string | null;
  visualAidNote: string | null;
  onSelectFile: (file: File) => void;
  onSetShowHighlights: (show: boolean) => void;
  onToggleMachineView: () => void;
  onSetImageViewMode: (mode: "original" | "compare" | "contrast") => void;
  onPageChange: (page: number) => void;
  onSelectFinding: (id: string | null) => void;
}

interface HighlightArea {
  key: string;
  bbox: [number, number, number, number];
  severity: IndexedFinding["severity"];
  findings: IndexedFinding[];
  isOffPage: boolean;
}

const SEVERITY_RANK: Record<IndexedFinding["severity"], number> = {
  low: 0,
  medium: 1,
  high: 2,
};

function bboxIoU(
  a: [number, number, number, number],
  b: [number, number, number, number],
): number {
  const ix0 = Math.max(a[0], b[0]);
  const iy0 = Math.max(a[1], b[1]);
  const ix1 = Math.min(a[2], b[2]);
  const iy1 = Math.min(a[3], b[3]);
  const iw = Math.max(0, ix1 - ix0);
  const ih = Math.max(0, iy1 - iy0);
  const inter = iw * ih;
  if (inter <= 0) {
    return 0;
  }
  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

function roundedAreaKey(bbox: [number, number, number, number]): string {
  return bbox.map((v) => Math.round(v)).join(",");
}

function groupIntoUniqueAreas(
  findings: IndexedFinding[],
  refWidth: number,
  refHeight: number,
): HighlightArea[] {
  const areas: HighlightArea[] = [];

  for (const finding of findings) {
    const bbox = finding.bbox;
    if (!bbox) {
      continue;
    }
    const isOffPage =
      bbox[2] < 0 ||
      bbox[3] < 0 ||
      (refWidth > 0 && bbox[0] > refWidth) ||
      (refHeight > 0 && bbox[1] > refHeight) ||
      finding.category === "off_page_text";

    const key = roundedAreaKey(bbox);
    const existing = areas.find(
      (area) => area.key === key || bboxIoU(area.bbox, bbox) >= 0.85,
    );

    if (existing) {
      existing.findings.push(finding);
      if (SEVERITY_RANK[finding.severity] > SEVERITY_RANK[existing.severity]) {
        existing.severity = finding.severity;
      }
      existing.isOffPage = existing.isOffPage || isOffPage;
    } else {
      areas.push({
        key,
        bbox,
        severity: finding.severity,
        findings: [finding],
        isOffPage,
      });
    }
  }

  return areas;
}

function boxColors(severity: IndexedFinding["severity"], selected: boolean) {
  if (severity === "high") {
    return {
      border: "#ea4b24",
      fill: selected ? "rgba(234, 75, 36, 0.36)" : "rgba(234, 75, 36, 0.22)",
    };
  }
  if (severity === "medium") {
    return {
      border: "#d97706",
      fill: selected ? "rgba(217, 119, 6, 0.38)" : "rgba(217, 119, 6, 0.24)",
    };
  }
  return {
    border: "#475569",
    fill: selected ? "rgba(71, 85, 105, 0.34)" : "rgba(71, 85, 105, 0.20)",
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
    case "gps_location":
      return "GPS";
    case "editor_metadata":
      return "EDITOR";
    case "metadata":
      return "ANNOT";
  }
}

export function PageViewer({
  file,
  isImage,
  currentPage,
  pageCount,
  pageInfo,
  renderedPage,
  rendering,
  renderError,
  findingsOnPage,
  selectedFindingId,
  showHighlights,
  machineView,
  contrastMode,
  imageViewMode,
  contrastUrl,
  loadingContrast,
  contrastError,
  visualAidNote,
  onSelectFile,
  onSetShowHighlights,
  onToggleMachineView,
  onSetImageViewMode,
  onPageChange,
  onSelectFinding,
}: PageViewerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const compareContainerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  useEffect(() => {
    setSplitPct(50);
  }, [file]);

  function updateSplitFromClientX(clientX: number) {
    const el = compareContainerRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(0, Math.min(100, raw)));
  }

  function handleSplitKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 1 : 5;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      setSplitPct((prev) => Math.max(0, prev - step));
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      setSplitPct((prev) => Math.min(100, prev + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSplitPct(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setSplitPct(100);
    }
  }

  const refWidth = renderedPage?.width || pageInfo?.width || 0;
  const refHeight = renderedPage?.height || pageInfo?.height || 0;
  const rotation = renderedPage?.rotation ?? pageInfo?.rotation ?? 0;

  const uniqueAreas = groupIntoUniqueAreas(findingsOnPage, refWidth, refHeight);

  const cleanedVisualAidNote = (visualAidNote || "")
    .replace(/^visual aid only[.:,\s-]*/i, "")
    .trim();

  function handleAreaClick(area: HighlightArea) {
    if (area.findings.length === 1) {
      onSelectFinding(area.findings[0].id);
      return;
    }
    const currentIdx = area.findings.findIndex((f) => f.id === selectedFindingId);
    const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % area.findings.length;
    onSelectFinding(area.findings[nextIdx].id);
  }

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) {
      return;
    }
    const nextFile = fileList[0];
    if (nextFile) {
      onSelectFile(nextFile);
    }
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  return (
    <section
      aria-label="File preview"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) {
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className="border rounded-[4px] flex flex-col min-w-0 lg:h-full overflow-hidden"
      style={{
        borderColor: dragging ? "var(--accent)" : "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      {/* Top file metadata bar */}
      <div
        className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <IconFile className="w-4 h-4 shrink-0 text-[var(--accent)]" />
          <span className="font-mono-tech text-xs font-medium text-[var(--text-primary)] truncate max-w-[260px] sm:max-w-[340px]">
            {file.name}
          </span>
          <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] shrink-0">
            {formatBytes(file.size)}
          </span>
          {!isImage && (
            <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] shrink-0">
              {pageCount} {pageCount === 1 ? "page" : "pages"}
            </span>
          )}
          {pageInfo && (
            <span className="hidden sm:inline font-mono-tech text-[11px] text-[var(--text-muted)] shrink-0">
              {pageInfo.width} x {pageInfo.height} {isImage ? "px" : "pt"}
            </span>
          )}
          {rotation !== 0 && (
            <span
              className="font-mono-tech text-[10px] px-1.5 py-0.5 border rounded-[2px] shrink-0"
              style={{
                borderColor: "var(--accent)",
                color: "var(--accent-strong)",
                backgroundColor: "var(--accent-soft)",
              }}
            >
              ROTATED {rotation} deg
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="h-7 px-2.5 border rounded-[4px] font-mono-tech text-[11px] cursor-pointer"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          >
            CHANGE FILE
          </button>
        </div>
      </div>

      {/* View toolbar: page navigation + projector-clear segmented view switch */}
      <div
        className="px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {!isImage ? (
            <>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => onPageChange(currentPage - 1)}
                className="h-7 px-2 border rounded-[3px] font-mono-tech text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              >
                PREV
              </button>
              <span className="font-mono-tech text-[11px] text-[var(--text-primary)] px-0.5">
                PAGE {currentPage} / {pageCount}
              </span>
              <button
                type="button"
                disabled={currentPage >= pageCount}
                onClick={() => onPageChange(currentPage + 1)}
                className="h-7 px-2 border rounded-[3px] font-mono-tech text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              >
                NEXT
              </button>
              <span className="font-mono-tech text-[11px] text-[var(--text-secondary)] pl-1">
                {uniqueAreas.length} box{uniqueAreas.length === 1 ? "" : "es"} on page
              </span>
            </>
          ) : (
            <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
              {imageViewMode === "compare"
                ? `Compare: ${Math.round(splitPct)}% original`
                : imageViewMode === "contrast"
                  ? "Showing: Contrast view"
                  : "Showing: Original"}
            </span>
          )}
        </div>

        {/* High-contrast projector-clear segmented view switch */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label={isImage ? "Image view mode" : "Page overlay mode"}
            className="inline-flex items-center p-0.5 border rounded-[4px] gap-0.5"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {!isImage ? (
              <>
                <button
                  type="button"
                  onClick={() => onSetShowHighlights(false)}
                  aria-pressed={!showHighlights}
                  className="h-7 px-2.5 rounded-[3px] border font-mono-tech text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                  style={
                    !showHighlights
                      ? {
                          backgroundColor: "var(--view-active-bg)",
                          color: "var(--view-active-fg)",
                          borderColor: "var(--view-active-border)",
                        }
                      : {
                          backgroundColor: "transparent",
                          color: "var(--text-secondary)",
                          borderColor: "transparent",
                        }
                  }
                >
                  Original
                </button>
                <button
                  type="button"
                  onClick={() => onSetShowHighlights(true)}
                  aria-pressed={showHighlights}
                  className="h-7 px-2.5 rounded-[3px] border font-mono-tech text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  style={
                    showHighlights
                      ? {
                          backgroundColor: "var(--view-active-bg)",
                          color: "var(--view-active-fg)",
                          borderColor: "var(--view-active-border)",
                        }
                      : {
                          backgroundColor: "transparent",
                          color: "var(--text-secondary)",
                          borderColor: "transparent",
                        }
                  }
                >
                  <IconEye className="w-3.5 h-3.5 shrink-0" />
                  <span>Highlights</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSetImageViewMode("original")}
                  aria-pressed={imageViewMode === "original"}
                  disabled={loadingContrast}
                  className="h-7 px-2.5 rounded-[3px] border font-mono-tech text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                  style={
                    imageViewMode === "original"
                      ? {
                          backgroundColor: "var(--view-active-bg)",
                          color: "var(--view-active-fg)",
                          borderColor: "var(--view-active-border)",
                        }
                      : {
                          backgroundColor: "transparent",
                          color: "var(--text-secondary)",
                          borderColor: "transparent",
                        }
                  }
                >
                  Original
                </button>
                <button
                  type="button"
                  onClick={() => onSetImageViewMode("compare")}
                  aria-pressed={imageViewMode === "compare"}
                  disabled={loadingContrast}
                  className="h-7 px-2.5 rounded-[3px] border font-mono-tech text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                  style={
                    imageViewMode === "compare"
                      ? {
                          backgroundColor: "var(--view-active-bg)",
                          color: "var(--view-active-fg)",
                          borderColor: "var(--view-active-border)",
                        }
                      : {
                          backgroundColor: "transparent",
                          color: "var(--text-secondary)",
                          borderColor: "transparent",
                        }
                  }
                >
                  {loadingContrast && imageViewMode !== "contrast" ? "Building..." : "Compare"}
                </button>
                <button
                  type="button"
                  onClick={() => onSetImageViewMode("contrast")}
                  aria-pressed={imageViewMode === "contrast"}
                  disabled={loadingContrast}
                  className="h-7 px-2.5 rounded-[3px] border font-mono-tech text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                  style={
                    imageViewMode === "contrast"
                      ? {
                          backgroundColor: "var(--view-active-bg)",
                          color: "var(--view-active-fg)",
                          borderColor: "var(--view-active-border)",
                        }
                      : {
                          backgroundColor: "transparent",
                          color: "var(--text-secondary)",
                          borderColor: "transparent",
                        }
                  }
                >
                  <IconEye className="w-3.5 h-3.5 shrink-0" />
                  <span>{loadingContrast ? "Building..." : "Contrast view"}</span>
                </button>
              </>
            )}
          </div>

          {!isImage && (
            <button
              type="button"
              onClick={onToggleMachineView}
              aria-pressed={machineView}
              className="h-[34px] px-2.5 rounded-[4px] border font-mono-tech text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              style={
                machineView
                  ? {
                      backgroundColor: "var(--view-active-bg)",
                      color: "var(--view-active-fg)",
                      borderColor: "var(--view-active-border)",
                    }
                  : {
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--text-primary)",
                      borderColor: "var(--border-strong)",
                    }
              }
            >
              Machine view
            </button>
          )}
        </div>
      </div>

      {isImage && (imageViewMode === "contrast" || imageViewMode === "compare") && contrastMode && (
        <div
          role="note"
          className="px-3 py-1.5 border-b text-[11px] shrink-0"
          style={{
            borderColor: "var(--risk-medium)",
            backgroundColor: "var(--risk-medium-soft)",
            color: "var(--text-primary)",
          }}
        >
          <span className="font-mono-tech font-semibold uppercase text-[var(--risk-medium)] mr-1.5">
            Visual aid only:
          </span>
          <span>
            {cleanedVisualAidNote ||
              "Highlights contrast or compression differences to help inspect possible pasted patches; not proof of editing."}
          </span>
        </div>
      )}

      {isImage && contrastError && (
        <div
          role="alert"
          className="px-3 py-1.5 border-b text-[11px] shrink-0"
          style={{
            borderColor: "var(--risk-high)",
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--text-primary)",
          }}
        >
          {contrastError}
        </div>
      )}

      {/* Document/image preview canvas */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget && selectedFindingId !== null) {
            onSelectFinding(null);
          }
        }}
        className="flex-1 min-h-[280px] overflow-auto p-3 flex items-center justify-center panel-scroll"
        style={{ backgroundColor: "var(--bg-viewer)" }}
      >
        {rendering && !renderedPage && (
          <div className="font-mono-tech text-xs text-[var(--text-secondary)] py-12">
            Rendering page {currentPage}...
          </div>
        )}

        {renderError && !renderedPage && (
          <div
            role="alert"
            className="border rounded-[4px] px-3 py-2 text-xs"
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
          <div
            ref={compareContainerRef}
            className="relative inline-block max-w-full border border-[var(--border-strong)] bg-white select-none"
          >
            <img
              src={
                isImage && imageViewMode === "contrast" && contrastUrl
                  ? contrastUrl
                  : renderedPage.blobUrl
              }
              alt={
                isImage && imageViewMode === "contrast"
                  ? "Contrast view visual aid"
                  : isImage
                    ? "Rendered upright image preview"
                    : `Rendered PDF page ${currentPage}`
              }
              draggable={false}
              className="block max-h-[520px] lg:max-h-[calc(100vh-192px)] w-auto max-w-full select-none"
            />

            {isImage && imageViewMode === "compare" && contrastUrl && (
              <>
                <img
                  src={contrastUrl}
                  alt="Contrast view visual aid overlay"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
                  style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
                />

                {/* Corner labels */}
                <span
                  aria-hidden="true"
                  className="absolute top-2 left-2 px-1.5 py-0.5 border rounded-[2px] font-mono-tech text-[10px] font-semibold pointer-events-none"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                >
                  ORIGINAL
                </span>
                <span
                  aria-hidden="true"
                  className="absolute top-2 right-2 px-1.5 py-0.5 border rounded-[2px] font-mono-tech text-[10px] font-semibold pointer-events-none"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--accent)",
                    color: "var(--text-primary)",
                  }}
                >
                  CONTRAST
                </span>

                {/* Pointer drag track (mouse & touch) */}
                <div
                  className="absolute inset-0 cursor-ew-resize"
                  style={{ touchAction: "none" }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setIsDraggingSplit(true);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateSplitFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (!isDraggingSplit && e.buttons === 0) {
                      return;
                    }
                    updateSplitFromClientX(e.clientX);
                  }}
                  onPointerUp={(e) => {
                    setIsDraggingSplit(false);
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  onPointerCancel={() => setIsDraggingSplit(false)}
                />

                {/* Flat vertical divider line */}
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 pointer-events-none"
                  style={{
                    left: `${splitPct}%`,
                    transform: "translateX(-50%)",
                    backgroundColor: "var(--accent)",
                  }}
                />

                {/* Focusable keyboard & mouse slider handle */}
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Compare original and contrast view"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(splitPct)}
                  aria-valuetext={`${Math.round(splitPct)}% original, ${100 - Math.round(splitPct)}% contrast view`}
                  onKeyDown={handleSplitKeyDown}
                  className="absolute top-1/2 w-7 h-7 border rounded-[2px] flex items-center justify-center cursor-ew-resize"
                  style={{
                    left: `${splitPct}%`,
                    transform: "translate(-50%, -50%)",
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--accent)",
                    color: "var(--text-primary)",
                    touchAction: "none",
                  }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingSplit(true);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateSplitFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (!isDraggingSplit && e.buttons === 0) {
                      return;
                    }
                    updateSplitFromClientX(e.clientX);
                  }}
                  onPointerUp={(e) => {
                    setIsDraggingSplit(false);
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  onPointerCancel={() => setIsDraggingSplit(false)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    aria-hidden="true"
                  >
                    <path d="M6 4l-3 4 3 4M10 4l3 4-3 4" strokeLinecap="square" />
                  </svg>
                </div>
              </>
            )}

            {!isImage && showHighlights && refWidth > 0 && refHeight > 0 && (
              <div className="absolute inset-0 overflow-hidden">
                {uniqueAreas.map((area) => {
                  const [rawX0, rawY0, rawX1, rawY1] = area.bbox;
                  let leftPct = (rawX0 / refWidth) * 100;
                  let topPct = (rawY0 / refHeight) * 100;
                  let widthPct = ((rawX1 - rawX0) / refWidth) * 100;
                  let heightPct = ((rawY1 - rawY0) / refHeight) * 100;

                  if (area.isOffPage) {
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

                  const selectedFinding = area.findings.find(
                    (f) => f.id === selectedFindingId,
                  );
                  const selected = selectedFinding !== undefined;
                  const dimmed = selectedFindingId !== null && !selected;
                  const colors = boxColors(area.severity, selected);
                  const tooltip = area.findings
                    .map((f) => `${f.category}: ${f.text}`)
                    .join(" | ");
                  const badgeText = selectedFinding
                    ? formatCategoryShort(selectedFinding.category)
                    : area.findings.length > 1
                      ? `${area.findings.length} FINDINGS`
                      : formatCategoryShort(area.findings[0].category);

                  return (
                    <button
                      key={area.key}
                      type="button"
                      data-highlight-box="true"
                      data-selected={selected ? "true" : "false"}
                      data-dimmed={dimmed ? "true" : "false"}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAreaClick(area);
                      }}
                      title={tooltip}
                      aria-label={
                        area.findings.length > 1
                          ? `Highlight area with ${area.findings.length} findings (${area.severity}). Click to cycle.`
                          : `Highlight ${area.findings[0].category} (${area.severity})`
                      }
                      className="absolute p-0 m-0 cursor-pointer"
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                        border: `${selected ? 3 : 2}px ${area.isOffPage ? "dashed" : "solid"} ${colors.border}`,
                        backgroundColor: colors.fill,
                        outline: "1px solid rgba(255, 255, 255, 0.9)",
                        opacity: dimmed ? 0.22 : 1,
                        zIndex: selected ? 20 : 10,
                      }}
                    >
                      {selected && (
                        <span
                          className="absolute -top-4 left-0 px-1 py-px font-mono-tech text-[9px] leading-none text-white whitespace-nowrap pointer-events-none"
                          style={{ backgroundColor: colors.border }}
                        >
                          {badgeText}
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
