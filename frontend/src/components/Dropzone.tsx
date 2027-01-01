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
        className="border-b py-2.5 flex flex-wrap items-center justify-between gap-3"
        style={{
          borderColor: dragging ? "var(--accent)" : "var(--border-subtle)",
          backgroundColor: dragging ? "var(--accent-soft)" : "transparent",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <IconFile className="w-4 h-4 shrink-0 text-[var(--accent)]" />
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
              <span className="font-mono-tech text-[10px] font-semibold text-[var(--accent)]">
                Rotated {activePageInfo.rotation} deg
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.docx,application/pdf,image/png,image/jpeg,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={openPicker}
            disabled={disabled}
            className="cf-btn-secondary h-7 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-60"
          >
            Change file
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
      className="border border-dashed rounded-[3px] p-10 flex flex-col items-center justify-center text-center gap-2.5 cursor-pointer"
      style={{
        borderColor: dragging ? "var(--accent)" : "var(--border-strong)",
        backgroundColor: dragging ? "var(--accent-soft)" : "var(--bg-surface)",
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.docx,application/pdf,image/png,image/jpeg,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <IconUpload className="w-5 h-5 text-[var(--accent)]" />
      <div className="space-y-1">
        <p className="text-sm font-medium text-[var(--text-primary)] m-0">
          Drop a PDF, PNG, JPG, or DOCX file here, or click to select one
        </p>
        <p className="font-mono-tech text-xs text-[var(--text-secondary)] m-0">
          Limits: 10 MB max. PDFs: 20 pages. DOCX: 30 MB unzipped. Images: 8000 px per side, 25 MP.
        </p>
      </div>
    </div>
  );
}
