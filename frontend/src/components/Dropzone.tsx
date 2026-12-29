import { useRef, useState } from "react";
import type { PageInfo } from "../types/scan";
import { IconFile, IconUpload } from "./Icons";

interface DropzoneProps {
  file: File | null;
  fileType: string | null;
  pageCount: number | null;
  activePageInfo: PageInfo | null;
  disabled: boolean;
  onSelectFile: (file: File) => void;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function Dropzone({
  file,
  fileType,
  pageCount,
  activePageInfo,
  disabled,
  onSelectFile,
}: DropzoneProps) {
  const isImage = fileType === "png" || fileType === "jpg";
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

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
    if (disabled) {
      return;
    }
    inputRef.current?.click();
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!dragging) {
      setDragging(true);
    }
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (disabled) {
      return;
    }
    handleFiles(e.dataTransfer.files);
  }

  if (file) {
    return (
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="border rounded-[2px] px-3 py-2 flex flex-wrap items-center justify-between gap-3"
        style={{
          borderColor: dragging ? "var(--accent-cyan)" : "var(--border-subtle)",
          backgroundColor: dragging
            ? "var(--accent-cyan-soft)"
            : "var(--bg-surface)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <IconFile className="w-4 h-4 shrink-0 text-[var(--accent-cyan)]" />
          <div className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="font-mono-tech text-xs font-medium text-[var(--text-primary)] truncate max-w-[360px]">
              {file.name}
            </span>
            <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
              {formatBytes(file.size)}
            </span>
            {pageCount !== null && !isImage && (
              <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                {pageCount} {pageCount === 1 ? "page" : "pages"}
              </span>
            )}
            {activePageInfo && (
              <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                {activePageInfo.width} x {activePageInfo.height} {isImage ? "px" : "pt"}
              </span>
            )}
            {activePageInfo && activePageInfo.rotation !== 0 && (
              <span
                className="font-mono-tech text-[10px] px-1.5 py-0.5 border rounded-[2px]"
                style={{
                  borderColor: "var(--accent-cyan)",
                  color: "var(--accent-cyan-strong)",
                  backgroundColor: "var(--accent-cyan-soft)",
                }}
              >
                ROT {activePageInfo.rotation} deg
              </span>
            )}
          </div>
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
            onClick={openPicker}
            disabled={disabled}
            className="h-7 px-2.5 border rounded-[2px] text-xs font-mono-tech cursor-pointer disabled:opacity-60"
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
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openPicker();
        }
      }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="border border-dashed rounded-[2px] p-10 flex flex-col items-center justify-center text-center gap-3 cursor-pointer"
      style={{
        borderColor: dragging ? "var(--accent-cyan)" : "var(--border-strong)",
        backgroundColor: dragging
          ? "var(--accent-cyan-soft)"
          : "var(--bg-surface)",
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <div
        className="w-10 h-10 border rounded-[2px] flex items-center justify-center"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
          color: "var(--accent-cyan)",
        }}
      >
        <IconUpload className="w-5 h-5" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-[var(--text-primary)]">
          Drop a PDF, PNG, or JPG file here, or click to select one
        </p>
        <p className="font-mono-tech text-xs text-[var(--text-secondary)]">
          Limits: 10 MB max. PDFs: 20 pages. Images: 8000 px per side, 25 MP.
        </p>
      </div>
    </div>
  );
}
