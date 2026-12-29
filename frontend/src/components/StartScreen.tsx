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
      className={`relative flex flex-col items-center gap-2.5 min-w-0 ${
        hasBanner ? "" : "lg:h-[calc(100vh-70px)] lg:min-h-[480px]"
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
            borderColor: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconUpload className="w-8 h-8 text-[var(--accent)]" />
          <span className="text-base font-semibold tracking-tight">
            Drop a PDF, PNG, or JPG file anywhere to scan
          </span>
        </div>
      )}

      {apiOnline === false && (
        <div className="w-full shrink-0">
          <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
        </div>
      )}

      {scanError && (
        <div
          role="alert"
          className="w-full shrink-0 border rounded-[4px] px-3 py-2 flex items-start gap-2.5 text-xs"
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

      {/* Centred hero headline, subline, primary action & real sample buttons */}
      <div className="shrink-0 flex flex-col items-center text-center max-w-3xl mx-auto pt-1 sm:pt-2">
        <h1 className="text-3xl sm:text-[38px] font-semibold tracking-tight leading-[1.1] text-[var(--text-primary)]">
          Find what a file is hiding.
        </h1>

        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1.5 max-w-2xl">
          Find hidden text in PDFs, location data in photos, and remove metadata with a Safe Copy.
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={openPicker}
            className="h-9 px-4 border rounded-[4px] font-mono-tech text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--btn-primary-border)",
              backgroundColor: "var(--btn-primary-bg)",
              color: "var(--btn-primary-fg)",
            }}
          >
            <IconUpload className="w-3.5 h-3.5 shrink-0" />
            <span>Select a file</span>
          </button>

          <span
            aria-hidden="true"
            className="hidden sm:block h-5 w-px mx-0.5"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          {REAL_SAMPLES.map((sample) => {
            const loadingThis = loadingSampleId === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample(sample)}
                className="h-9 px-3 border rounded-[4px] flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:border-[var(--accent)]"
                style={{
                  borderColor: loadingThis
                    ? "var(--accent)"
                    : "var(--border-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              >
                <span className="text-xs font-medium whitespace-nowrap">
                  {loadingThis ? "Loading..." : sample.label}
                </span>
                <span
                  className="font-mono-tech text-[9px] font-semibold px-1 py-0.5 border rounded-[2px]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-secondary)",
                  }}
                >
                  {sample.tag}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-1.5 font-mono-tech text-[10px] sm:text-[11px] text-[var(--text-muted)]">
          Drop a file anywhere on screen | Max 10 MB | PDFs up to 20 pages | PNG/JPG up to 8000 px, 25 MP
        </p>
      </div>

      {/* Original CSS 3D PDF layer illustration */}
      <HeroLayerScene />
    </div>
  );
}
