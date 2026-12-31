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
  { value: "3 file types", label: "PDF, PNG, JPG" },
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
  onNavigateTab,
}: StartScreenProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [dragging, setDragging] = useState(false);

  const isBusy = loadingSampleId !== null;
  const hasBanner = apiOnline === false || Boolean(scanError);

  const poisonedSample = REAL_SAMPLES.find((s) => s.id === "poisoned-invoice");
  const secondarySamples = REAL_SAMPLES.filter(
    (s) => s.id === "clean-invoice" || s.id === "upi-demo",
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
      className={`relative flex flex-col justify-between min-w-0 ${
        hasBanner ? "gap-3" : "lg:h-[calc(100vh-66px)] lg:min-h-[540px]"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {/* Full-screen drag-and-drop overlay */}
      {dragging && (
        <div
          aria-hidden="true"
          className="fixed inset-4 z-50 border-2 border-dashed rounded-[4px] flex flex-col items-center justify-center gap-2 pointer-events-none"
          style={{
            borderColor: "#ea4b24",
            backgroundColor: "rgba(234, 75, 36, 0.12)",
            color: "var(--text-primary)",
          }}
        >
          <IconUpload className="w-8 h-8 text-[#ea4b24]" />
          <span className="font-display text-base font-semibold tracking-tight">
            Drop a PDF, PNG, or JPG file anywhere to scan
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
              className="border rounded-[4px] px-3 py-2 flex items-start gap-2.5 text-xs"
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

      {/* Main two-column hero on desktop, one centred column on small screens */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,50%)_minmax(0,50%)] gap-8 lg:gap-6 items-center min-w-0 py-4 lg:py-0">
        {/* LEFT COLUMN */}
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left justify-center min-w-0 max-w-[580px] mx-auto lg:mx-0">
          <h1
            data-hero-headline="true"
            className="font-display font-bold tracking-[-0.03em] leading-[1.02] text-[clamp(2.65rem,5.2vw,4.35rem)]"
          >
            <span className="block gb-headline-fade gb-enter gb-d1">
              Find what
            </span>
            <span className="block gb-headline-fade gb-enter gb-d2">
              your files
            </span>
            <span className="block gb-headline-fade gb-enter gb-d3">
              are hiding.
            </span>
          </h1>

          <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-secondary)] mt-4 max-w-[460px] gb-enter gb-d3">
            Find hidden text in PDFs, location data in photos, and remove metadata with a Safe Copy.
          </p>

          {/* Primary + glass outline action row */}
          <div className="mt-5 flex flex-wrap items-center justify-center lg:justify-start gap-2.5 gb-enter gb-d4">
            <button
              type="button"
              disabled={isBusy}
              onClick={openPicker}
              className="h-10 px-5 border rounded-[4px] font-display text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: "var(--start-primary-bg)",
                borderColor: "var(--start-primary-border)",
                color: "var(--start-primary-fg)",
              }}
            >
              <IconUpload className="w-4 h-4 shrink-0" />
              <span>Select a file</span>
            </button>

            {poisonedSample && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample(poisonedSample)}
                className="h-10 px-4 border rounded-[4px] font-display text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:border-[#ea4b24]"
                style={{
                  backgroundColor: "var(--start-glass-bg)",
                  borderColor: "var(--start-glass-border)",
                  color: "var(--text-primary)",
                  backdropFilter: "blur(8px)",
                  WebkitBackdropFilter: "blur(8px)",
                }}
              >
                {loadingSampleId === poisonedSample.id
                  ? "Loading..."
                  : "Try poisoned invoice"}
              </button>
            )}
          </div>

          {/* Small links for the other two samples */}
          <div className="mt-2.5 flex flex-wrap items-center justify-center lg:justify-start gap-x-3 gap-y-1 text-xs gb-enter gb-d4">
            <span className="text-[var(--text-muted)]">Other samples:</span>
            {secondarySamples.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample(sample)}
                className="underline underline-offset-4 text-[var(--text-secondary)] hover:text-[var(--start-teal)] cursor-pointer disabled:opacity-50"
              >
                {loadingSampleId === sample.id ? "Loading..." : sample.label}
              </button>
            ))}
          </div>

          {/* Three real facts split by hairlines */}
          <div
            className="mt-6 pt-4 border-t grid grid-cols-3 w-full max-w-[440px] gb-enter gb-d5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {FACTS.map((fact, idx) => (
              <div
                key={fact.value}
                className={`${idx > 0 ? "border-l pl-3 sm:pl-4" : ""} ${
                  idx < 2 ? "pr-3 sm:pr-4" : ""
                } flex flex-col items-center lg:items-start`}
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-[var(--text-primary)] leading-tight whitespace-nowrap">
                  {fact.value}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] mt-0.5 whitespace-nowrap">
                  {fact.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT HALF: 4 translucent CSS 3D slabs + 2 clickable glass cards */}
        <div className="w-full h-full min-h-0 flex items-center justify-center min-w-0">
          <HeroLayerScene
            onSelectFileClick={openPicker}
            onNavigateTab={onNavigateTab}
          />
        </div>
      </div>

      {/* Centred bottom text */}
      <footer className="shrink-0 pt-1 pb-1 text-center gb-enter gb-d6">
        <span className="font-mono-tech text-[11px] tracking-[0.14em] text-[var(--text-muted)]">
          PDF, PNG, JPG, SHA-256
        </span>
      </footer>
    </div>
  );
}
