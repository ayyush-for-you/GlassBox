import { useRef, useState } from "react";
import { REAL_SAMPLES, type RealSampleFile } from "../data/samples";
import type { AppTab } from "../types/scan";
import { IconAlert, IconUpload } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";

interface StartScreenProps {
  apiOnline: boolean | null;
  checkingHealth: boolean;
  scanError: string | null;
  loadingSampleId: string | null;
  onRetryHealth: () => void;
  onSelectFile: (file: File) => void;
  onLoadSample: (sample: RealSampleFile) => void;
  onNavigateTab: (tab: AppTab) => void;
}

const CHECK_ITEMS: {
  index: string;
  title: string;
  format: string;
  detail: string;
}[] = [
  {
    index: "01",
    title: "Hidden text",
    format: "PDF",
    detail:
      "White, near-white, tiny, off-page, and invisible zero-width or bidi text spans.",
  },
  {
    index: "02",
    title: "Text under black boxes",
    format: "PDF",
    detail:
      "Readable text left underneath drawn black rectangles instead of true redaction.",
  },
  {
    index: "03",
    title: "AI hijack phrases",
    format: "PDF",
    detail:
      "Instruction-override and secret-request directives in hidden or visible text.",
  },
  {
    index: "04",
    title: "Metadata",
    format: "PDF / IMG",
    detail:
      "Document info, XMP XML, annotations, attachments, EXIF tags, and editor software fields.",
  },
  {
    index: "05",
    title: "GPS in photos",
    format: "PNG / JPG",
    detail:
      "Embedded EXIF location coordinates, plus optional contrast view for visual inspection.",
  },
];

const WORKFLOW_STEPS: {
  index: string;
  tab: AppTab;
  title: string;
  detail: string;
  active: boolean;
}[] = [
  {
    index: "01",
    tab: "check-clean",
    title: "Check & Clean",
    detail:
      "Inspect PDFs and images for hidden clues and download a cleaned Safe Copy.",
    active: true,
  },
  {
    index: "02",
    tab: "seal-verify",
    title: "Seal & Verify",
    detail:
      "Hash files locally with SHA-256, record a server proof ID, and verify integrity later.",
    active: false,
  },
  {
    index: "03",
    tab: "ai-hijack",
    title: "AI Hijack Test",
    detail:
      "Compare the original PDF and its Safe Copy on Gemini with the same prompt.",
    active: false,
  },
];

export function StartScreen({
  apiOnline,
  checkingHealth,
  scanError,
  loadingSampleId,
  onRetryHealth,
  onSelectFile,
  onLoadSample,
  onNavigateTab,
}: StartScreenProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const hasBanner = apiOnline === false || Boolean(scanError);
  const isBusy = loadingSampleId !== null;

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

  function openPicker() {
    if (isBusy) {
      return;
    }
    inputRef.current?.click();
  }

  return (
    <div
      className={`flex flex-col gap-3 min-w-0 ${
        hasBanner ? "" : "lg:h-[calc(100vh-72px)] lg:min-h-[560px]"
      }`}
    >
      {/* Top headline row */}
      <div className="shrink-0">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight text-[var(--text-primary)]">
          Find what a file is hiding.
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
          Inspect PDF, PNG, and JPG files for hidden text, unapplied redactions, and embedded metadata, then build a cleaned Safe Copy.
        </p>
      </div>

      {apiOnline === false && (
        <div className="shrink-0">
          <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
        </div>
      )}

      {scanError && (
        <div
          role="alert"
          className="shrink-0 border rounded-[4px] px-3 py-2 flex items-start gap-2.5 text-xs"
          style={{
            borderColor: "var(--risk-high)",
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
          <span className="[overflow-wrap:anywhere]">{scanError}</span>
        </div>
      )}

      {/* Middle two-column layout */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,62fr)_minmax(340px,38fr)] gap-3 items-stretch min-w-0">
        {/* Left column: Upload area + real sample loaders */}
        <section
          aria-label="Upload a file to scan"
          className="border rounded-[4px] flex flex-col min-w-0 overflow-hidden"
          style={{
            borderColor: dragging ? "var(--accent)" : "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          {/* Upper drop zone with faint flat grid inside upload area only */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Drop a PDF, PNG, or JPG file here, or press Enter to select a file"
            onClick={openPicker}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openPicker();
              }
            }}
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
              if (!isBusy) {
                handleFiles(e.dataTransfer.files);
              }
            }}
            className="flex-1 relative flex flex-col items-center justify-center text-center p-6 cursor-pointer min-h-[260px]"
            style={{
              backgroundColor: dragging
                ? "var(--accent-soft)"
                : "var(--bg-surface)",
            }}
          >
            <svg
              aria-hidden="true"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <defs>
                <pattern
                  id="gb-upload-grid"
                  width="28"
                  height="28"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 28 0 L 0 0 0 28"
                    fill="none"
                    stroke="var(--grid-line)"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#gb-upload-grid)" />
            </svg>

            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />

            <div className="relative z-10 flex flex-col items-center gap-3 max-w-xl">
              <div
                className="w-12 h-12 border rounded-[4px] flex items-center justify-center"
                style={{
                  borderColor: dragging
                    ? "var(--accent)"
                    : "var(--border-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--accent)",
                }}
              >
                <IconUpload className="w-6 h-6" />
              </div>

              <div className="space-y-1">
                <p className="text-base sm:text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                  Drop a PDF, PNG, or JPG file to inspect
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Or select a file from your computer to run a local server scan.
                </p>
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  openPicker();
                }}
                className="h-9 px-5 border rounded-[4px] font-mono-tech text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  borderColor: "var(--btn-primary-border)",
                  backgroundColor: "var(--btn-primary-bg)",
                  color: "var(--btn-primary-fg)",
                }}
              >
                Select a file
              </button>

              <p className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                Max 10 MB | PDFs up to 20 pages | PNG/JPG up to 8000 px per side, 25 MP
              </p>
            </div>
          </div>

          {/* Bottom real sample loaders (no grid background) */}
          <div
            className="shrink-0 border-t px-4 py-3 space-y-2"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Try a real sample
              </span>
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                Loads real sample bytes and runs a live scan
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {REAL_SAMPLES.map((sample) => {
                const loadingThis = loadingSampleId === sample.id;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => onLoadSample(sample)}
                    className="border rounded-[4px] px-2.5 py-2 text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:border-[var(--accent)] min-w-0"
                    style={{
                      borderColor: loadingThis
                        ? "var(--accent)"
                        : "var(--border-strong)",
                      backgroundColor: "var(--bg-surface)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {loadingThis ? "Loading..." : sample.label}
                      </span>
                      <span
                        className="font-mono-tech text-[9px] font-semibold px-1.5 py-0.5 border rounded-[2px] shrink-0"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-elevated)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {sample.tag}
                      </span>
                    </div>
                    <div className="font-mono-tech text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                      {sample.filename}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right column: What gets checked */}
        <section
          aria-label="What gets checked"
          className="border rounded-[4px] flex flex-col min-w-0 overflow-hidden"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="px-3.5 py-2.5 border-b shrink-0"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <div className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Real checks
            </div>
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)] mt-0.5">
              What gets checked
            </h2>
          </div>

          <ul className="flex-1 flex flex-col m-0 p-0 list-none">
            {CHECK_ITEMS.map((item, idx) => (
              <li
                key={item.index}
                className={`flex-1 px-3.5 py-2.5 flex items-start justify-between gap-3 ${
                  idx > 0 ? "border-t" : ""
                }`}
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="font-mono-tech text-[11px] font-semibold text-[var(--accent)] pt-0.5 shrink-0">
                    {item.index}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {item.title}
                    </div>
                    <p className="text-[11px] leading-snug text-[var(--text-secondary)] mt-0.5">
                      {item.detail}
                    </p>
                  </div>
                </div>
                <span
                  className="font-mono-tech text-[10px] px-1.5 py-0.5 border rounded-[2px] shrink-0"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-muted)",
                  }}
                >
                  {item.format}
                </span>
              </li>
            ))}
          </ul>

          <div
            className="shrink-0 px-3.5 py-2 border-t text-[11px] text-[var(--text-muted)]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            Observable structural clues only. Text drawn inside image pixels is not OCR-scanned.
          </div>
        </section>
      </div>

      {/* Bottom three numbered workflow steps */}
      <nav
        aria-label="Glassbox workflow steps"
        className="shrink-0 grid grid-cols-1 md:grid-cols-3 gap-3"
      >
        {WORKFLOW_STEPS.map((step) => {
          if (step.active) {
            return (
              <div
                key={step.index}
                className="border rounded-[4px] px-3.5 py-2.5 flex items-start gap-3 min-w-0"
                style={{
                  borderColor: "var(--border-subtle)",
                  borderTopWidth: "2px",
                  borderTopColor: "var(--accent)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <span className="font-mono-tech text-xs font-semibold text-[var(--accent)] pt-0.5 shrink-0">
                  {step.index}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    {step.title}
                  </div>
                  <p className="text-[11px] leading-snug text-[var(--text-secondary)] mt-0.5">
                    {step.detail}
                  </p>
                </div>
              </div>
            );
          }

          return (
            <button
              key={step.index}
              type="button"
              onClick={() => onNavigateTab(step.tab)}
              className="border rounded-[4px] px-3.5 py-2.5 flex items-start gap-3 text-left cursor-pointer hover:border-[var(--accent)] min-w-0"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-surface)",
              }}
            >
              <span className="font-mono-tech text-xs font-semibold text-[var(--text-muted)] pt-0.5 shrink-0">
                {step.index}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {step.title}
                </div>
                <p className="text-[11px] leading-snug text-[var(--text-secondary)] mt-0.5">
                  {step.detail}
                </p>
              </div>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
