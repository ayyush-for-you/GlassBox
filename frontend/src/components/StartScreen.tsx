import { useRef, useState } from "react";
import { REAL_SAMPLES, type RealSampleFile } from "../data/samples";
import type { AppTab } from "../types/scan";
import { IconAlert, IconUpload } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";
import { SampleExhibit } from "./SampleExhibit";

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

const TOOL_ROWS: Array<{
  num: string;
  tab: AppTab;
  title: string;
  summary: string;
  limit: string;
}> = [
  {
    num: "01",
    tab: "check-clean",
    title: "Check & Clean",
    summary:
      "Scans PDF, DOCX, PNG, and JPG for hidden or tiny text, text under black boxes, tracked changes, comments, macros, risky field codes, EXIF/GPS, and metadata, then builds a Safe Copy.",
    limit:
      "Limit: 10 MB upload (PDF 20 pages, DOCX 30 MB unzipped, images 8000 px / 25 MP). No OCR inside images.",
  },
  {
    num: "02",
    tab: "seal-verify",
    title: "Seal & Verify",
    summary:
      "Computes SHA-256 locally in your browser without uploading the file, records a Proof ID on the server, and verifies files later against the stored hash.",
    limit:
      "Limit: 50 MB max. A matching hash confirms byte identity only, not origin or safety.",
  },
  {
    num: "03",
    tab: "ai-hijack",
    title: "AI Hijack Test",
    summary:
      "Sends an original PDF and its cleaned Safe Copy to Gemini with identical prompts and settings to test dummy secret leaks and hidden payment-account repeats.",
    limit:
      "Limit: PDF only, 10 MB / 20 pages. Files are sent to Google's Gemini API for live runs.",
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
  const dragDepthRef = useRef(0);
  const [dragging, setDragging] = useState(false);

  const isBusy = loadingSampleId !== null;
  const poisonedSample = REAL_SAMPLES.find((s) => s.id === "poisoned-invoice");
  const secondarySamples = REAL_SAMPLES.filter(
    (s) =>
      s.id === "clean-invoice" ||
      s.id === "upi-demo" ||
      s.id === "poisoned-docx",
  );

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

  function handleDragEnter(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (!dragging) {
      setDragging(true);
    }
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragging(false);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    if (!isBusy) {
      handleFiles(e.dataTransfer.files);
    }
  }

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative min-w-0 cf-fade-in"
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.docx,application/pdf,image/png,image/jpeg,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {/* Full-screen drag-and-drop overlay */}
      {dragging && (
        <div
          aria-hidden="true"
          className="fixed inset-4 z-50 border-2 border-dashed rounded-[3px] flex flex-col items-center justify-center gap-2 pointer-events-none"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconUpload className="w-7 h-7 text-[var(--accent)]" />
          <span className="font-display text-lg font-semibold">
            Drop a PDF, DOCX, PNG, or JPG file anywhere to scan
          </span>
        </div>
      )}

      {(apiOnline === false || scanError) && (
        <div className="space-y-2.5 mb-4">
          {apiOnline === false && (
            <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
          )}
          {scanError && (
            <div
              role="alert"
              className="border-l-2 px-3 py-2 flex items-start gap-2 text-xs"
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
        </div>
      )}

      {/* Front page hero: concise left column, large real poisoned invoice exhibit right */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,370px)_minmax(0,1fr)] xl:grid-cols-[minmax(0,410px)_minmax(0,1fr)] gap-8 xl:gap-10 items-start pt-2 pb-8 min-w-0">
        <div className="flex flex-col items-start min-w-0 lg:pt-6">
          <h1
            data-hero-headline="true"
            className="font-display font-bold tracking-[-0.02em] leading-[1.06] text-[clamp(2.35rem,4vw,3.35rem)] text-[var(--text-primary)] m-0"
          >
            Find what your files are hiding.
          </h1>

          <p className="text-[15px] leading-relaxed text-[var(--text-secondary)] mt-4 max-w-[380px] mb-0">
            Inspect PDFs, DOCX files, and photos for hidden text, overlays, and metadata, then export a Safe Copy.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={openPicker}
              className="cf-btn-primary h-10 px-4 text-sm font-medium flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <IconUpload className="w-4 h-4 shrink-0" />
              <span>Select a file</span>
            </button>

            {poisonedSample && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample(poisonedSample)}
                className="cf-btn-secondary h-10 px-4 text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loadingSampleId === poisonedSample.id
                  ? "Loading..."
                  : "Try poisoned invoice"}
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="text-[var(--text-muted)]">Samples:</span>
            {secondarySamples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample(sample)}
                className="underline underline-offset-4 text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer disabled:opacity-50"
              >
                {loadingSampleId === sample.id ? "Loading..." : sample.label}
              </button>
            ))}
          </div>

          <p className="mt-6 pt-3 border-t border-[var(--border-subtle)] w-full font-mono-tech text-[11px] text-[var(--text-muted)] mb-0">
            PDF · DOCX · PNG · JPG · SHA-256 · Drop anywhere to scan
          </p>
        </div>

        <div className="min-w-0 w-full">
          <SampleExhibit
            disabled={isBusy}
            onRunSampleScan={() => {
              if (poisonedSample) {
                onLoadSample(poisonedSample);
              }
            }}
          />
        </div>
      </section>

      {/* Three short rule-separated rows explaining each tool and its real limit */}
      <section
        aria-label="Tools and limits"
        className="border-t border-[var(--border-strong)] divide-y divide-[var(--border-subtle)]"
      >
        {TOOL_ROWS.map((row) => (
          <div
            key={row.num}
            className="py-4 grid grid-cols-1 md:grid-cols-[44px_180px_minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 items-baseline"
          >
            <span className="font-mono-tech text-xs font-semibold text-[var(--accent)]">
              {row.num}
            </span>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)] m-0">
              {row.title}
            </h2>
            <div className="min-w-0 space-y-1">
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] m-0">
                {row.summary}
              </p>
              <p className="font-mono-tech text-[11px] leading-snug text-[var(--text-muted)] m-0">
                {row.limit}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (row.tab === "check-clean") {
                  openPicker();
                } else {
                  onNavigateTab(row.tab);
                }
              }}
              className="justify-self-start md:justify-self-end text-xs font-medium underline underline-offset-4 text-[var(--text-primary)] hover:text-[var(--accent)] cursor-pointer whitespace-nowrap"
            >
              {row.tab === "check-clean" ? "Select file" : "Open tab"}
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
