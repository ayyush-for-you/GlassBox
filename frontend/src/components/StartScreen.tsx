import { useRef, useState } from "react";
import { REAL_SAMPLES, type RealSampleFile } from "../data/samples";
import type { AppTab } from "../types/scan";
import { HeroLayerScene } from "./HeroLayerScene";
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

const FACTS: Array<{ value: string; label: string }> = [
  { value: "4 file types", label: "PDF, PNG, JPG, DOCX" },
  { value: "SHA-256", label: "file fingerprint" },
  { value: "10 MB", label: "scan limit" },
];

export function StartScreen({
  apiOnline,
  checkingHealth,
  scanError,
  loadingSampleId,
  onRetryHealth,
  onSelectFile,
  onLoadSample,
}: StartScreenProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [dragging, setDragging] = useState(false);

  const isBusy = loadingSampleId !== null;
  const hasBanner = apiOnline === false || Boolean(scanError);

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
      className={`relative flex-1 flex flex-col justify-between min-w-0 ${
        hasBanner ? "gap-4" : "lg:min-h-[calc(100vh-110px)]"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.docx,application/pdf,image/png,image/jpeg,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {dragging && (
        <div
          aria-hidden="true"
          className="fixed inset-6 z-50 rounded-[14px] flex flex-col items-center justify-center gap-2 pointer-events-none"
          style={{
            backgroundColor: "rgba(3, 14, 26, 0.78)",
            backdropFilter: "blur(10px)",
            boxShadow: "inset 0 0 80px rgba(34, 211, 238, 0.18)",
            color: "var(--text-primary)",
          }}
        >
          <IconUpload className="w-7 h-7" style={{ color: "var(--cyan)" }} />
          <span className="font-display text-sm font-semibold tracking-wider uppercase">
            Drop a PDF, PNG, JPG, or DOCX file anywhere to scan
          </span>
        </div>
      )}

      {(apiOnline === false || scanError) && (
        <div className="space-y-2 shrink-0">
          {apiOnline === false && (
            <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
          )}
          {scanError && (
            <div
              role="alert"
              className="rounded-[8px] px-3.5 py-2.5 flex items-start gap-2 text-xs"
              style={{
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

      {/* Open split layout — zero divider lines */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,44%)_minmax(0,56%)] gap-8 lg:gap-4 items-center min-w-0 py-6 lg:py-0">
        {/* LEFT COLUMN */}
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left justify-center min-w-0 max-w-[540px] mx-auto lg:mx-0">
          <h1
            data-hero-headline="true"
            className="font-display font-bold tracking-[-0.02em] leading-[1.01] text-[clamp(2.65rem,5.2vw,4.45rem)] text-[var(--text-primary)]"
          >
            <span className="block gb-enter gb-d1">Find what</span>
            <span className="block gb-enter gb-d2">your files</span>
            <span className="block gb-enter gb-d3">are hiding.</span>
          </h1>

          <p className="text-[14.5px] sm:text-[15.5px] leading-[1.65] text-[var(--text-secondary)] mt-5 max-w-[440px] gb-enter gb-d3">
            Find hidden text in PDFs and DOCX, location data in photos, and remove metadata with a Safe Copy.
          </p>

          {/* Forge-inspired luminous cyber-teal/emerald primary CTA + borderless smoked-glass secondary */}
          <div className="mt-7 flex flex-wrap items-center justify-center lg:justify-start gap-3.5 gb-enter gb-d4">
            <button
              type="button"
              disabled={isBusy}
              onClick={openPicker}
              className="gb-btn-primary h-10 px-6 text-[13.5px] flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <IconUpload className="w-4 h-4 shrink-0" />
              <span>Select a file</span>
            </button>

            {poisonedSample && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample(poisonedSample)}
                className="gb-btn-ghost h-10 px-5 text-[13.5px] font-medium cursor-pointer disabled:opacity-50"
              >
                {loadingSampleId === poisonedSample.id
                  ? "Loading..."
                  : "Try poisoned invoice"}
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center lg:justify-start gap-x-4 gap-y-1 text-xs gb-enter gb-d4">
            <span className="text-[var(--text-muted)]">Other samples:</span>
            {secondarySamples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample(sample)}
                className="text-[var(--text-secondary)] hover:text-[var(--cyan)] bg-transparent border-0 p-0 cursor-pointer transition-colors disabled:opacity-50"
              >
                {loadingSampleId === sample.id ? "Loading..." : sample.label}
              </button>
            ))}
          </div>

          {/* Floating stats — zero divider lines */}
          <div className="mt-9 flex flex-wrap items-start justify-center lg:justify-start gap-x-9 gap-y-4 gb-enter gb-d5">
            {FACTS.map((fact) => (
              <div
                key={fact.value}
                className="flex flex-col items-center lg:items-start"
              >
                <span className="font-display text-lg sm:text-[19px] font-bold tracking-wide text-[var(--text-primary)] leading-tight whitespace-nowrap">
                  {fact.value}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] mt-1 whitespace-nowrap">
                  {fact.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT COLUMN: Holographic orbital 3D scanner */}
        <div className="w-full h-full min-h-0 flex items-center justify-center min-w-0">
          <HeroLayerScene
            onSelectFileClick={openPicker}
            onSelectFile={onSelectFile}
          />
        </div>
      </div>

      {/* Floating bottom caption — zero divider line */}
      <footer className="shrink-0 pt-2 pb-1 flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[11px] text-[var(--text-muted)] gb-enter gb-d6">
        <span className="tracking-[0.06em]">PDF &middot; PNG &middot; JPG &middot; DOCX</span>
        <span>Local SHA-256 &middot; 10 MB limit</span>
      </footer>
    </div>
  );
}
