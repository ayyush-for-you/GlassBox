import { useEffect, useMemo, useRef, useState } from "react";
import {
  cleanPdf,
  GlassboxApiError,
  renderPdfPage,
  scanPdf,
} from "../api/glassbox";
import type {
  IndexedFinding,
  RenderedPage,
  ScanResponse,
} from "../types/scan";
import { CleanBar } from "./CleanBar";
import { Dropzone } from "./Dropzone";
import { FindingsPanel } from "./FindingsPanel";
import { IconAlert } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";
import { PageViewer } from "./PageViewer";

interface CheckAndCleanProps {
  apiOnline: boolean | null;
  checkingHealth: boolean;
  onRetryHealth: () => void;
  onApiStatusChange: (online: boolean) => void;
}

export function CheckAndClean({
  apiOnline,
  checkingHealth,
  onRetryHealth,
  onApiStatusChange,
}: CheckAndCleanProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageImages, setPageImages] = useState<Record<number, RenderedPage>>({});
  const [renderingPage, setRenderingPage] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showHighlights, setShowHighlights] = useState(true);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);

  const [cleaning, setCleaning] = useState(false);
  const [cleanWarnings, setCleanWarnings] = useState<string[]>([]);
  const [cleanError, setCleanError] = useState<string | null>(null);
  const [cleanSummary, setCleanSummary] = useState<string | null>(null);

  // Monotonic request ID + AbortControllers guarantee late responses from old files are ignored.
  const requestIdRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const cleanAbortRef = useRef<AbortController | null>(null);
  const pageImagesRef = useRef<Record<number, RenderedPage>>({});

  function revokeAllPageUrls() {
    Object.values(pageImagesRef.current).forEach((entry) => {
      URL.revokeObjectURL(entry.blobUrl);
    });
    pageImagesRef.current = {};
  }

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
      renderAbortRef.current?.abort();
      cleanAbortRef.current?.abort();
      revokeAllPageUrls();
    };
  }, []);

  function resetStateForNewFile() {
    scanAbortRef.current?.abort();
    renderAbortRef.current?.abort();
    cleanAbortRef.current?.abort();
    revokeAllPageUrls();

    setScanResult(null);
    setScanError(null);
    setPageImages({});
    setRenderError(null);
    setRenderingPage(false);
    setCurrentPage(1);
    setSelectedFindingId(null);
    setCleaning(false);
    setCleanWarnings([]);
    setCleanError(null);
    setCleanSummary(null);
  }

  async function fetchAndCachePage(
    file: File,
    page: number,
    reqId: number,
  ): Promise<void> {
    if (pageImagesRef.current[page]) {
      return;
    }

    renderAbortRef.current?.abort();
    const controller = new AbortController();
    renderAbortRef.current = controller;

    setRenderingPage(true);
    setRenderError(null);

    try {
      const rendered = await renderPdfPage(file, page, 130, controller.signal);
      if (reqId !== requestIdRef.current) {
        URL.revokeObjectURL(rendered.blobUrl);
        return;
      }
      onApiStatusChange(true);
      pageImagesRef.current = {
        ...pageImagesRef.current,
        [page]: rendered,
      };
      setPageImages(pageImagesRef.current);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (reqId !== requestIdRef.current) {
        return;
      }
      if (err instanceof GlassboxApiError && err.isOffline) {
        onApiStatusChange(false);
      }
      setRenderError(
        err instanceof Error ? err.message : "Failed to render PDF page.",
      );
    } finally {
      if (reqId === requestIdRef.current) {
        setRenderingPage(false);
      }
    }
  }

  async function handleSelectFile(file: File) {
    const reqId = ++requestIdRef.current;
    resetStateForNewFile();
    setSelectedFile(file);
    setScanning(true);

    const scanController = new AbortController();
    scanAbortRef.current = scanController;

    const renderPromise = fetchAndCachePage(file, 1, reqId);

    try {
      const result = await scanPdf(file, scanController.signal);
      if (reqId !== requestIdRef.current) {
        return;
      }
      onApiStatusChange(true);
      setScanResult(result);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (reqId !== requestIdRef.current) {
        return;
      }
      if (err instanceof GlassboxApiError && err.isOffline) {
        onApiStatusChange(false);
      }
      setScanError(
        err instanceof Error ? err.message : "Failed to scan PDF file.",
      );
    } finally {
      if (reqId === requestIdRef.current) {
        setScanning(false);
      }
    }

    await renderPromise;
  }

  function handlePageChange(nextPage: number) {
    if (!selectedFile || !scanResult) {
      return;
    }
    const clamped = Math.max(1, Math.min(scanResult.page_count, nextPage));
    setCurrentPage(clamped);
    setSelectedFindingId(null);
    void fetchAndCachePage(selectedFile, clamped, requestIdRef.current);
  }

  const indexedFindings: IndexedFinding[] = useMemo(() => {
    if (!scanResult) {
      return [];
    }
    return scanResult.findings.map((finding, idx) => ({
      ...finding,
      id: `finding-${idx}-${finding.category}-${finding.page ?? "doc"}`,
    }));
  }, [scanResult]);

  const findingsOnCurrentPage = useMemo(
    () => indexedFindings.filter((f) => f.page === currentPage),
    [indexedFindings, currentPage],
  );

  const activePageInfo = useMemo(() => {
    if (!scanResult) {
      return null;
    }
    return scanResult.pages.find((p) => p.page === currentPage) ?? null;
  }, [scanResult, currentPage]);

  function handleSelectFindingFromPanel(finding: IndexedFinding) {
    setSelectedFindingId(finding.id);
    if (finding.page !== null && finding.page !== currentPage && selectedFile) {
      setCurrentPage(finding.page);
      void fetchAndCachePage(selectedFile, finding.page, requestIdRef.current);
    }
    if (finding.bbox && !showHighlights) {
      setShowHighlights(true);
    }
  }

  async function handleDownloadClean() {
    if (!selectedFile) {
      return;
    }
    const reqId = requestIdRef.current;
    cleanAbortRef.current?.abort();
    const controller = new AbortController();
    cleanAbortRef.current = controller;

    setCleaning(true);
    setCleanError(null);
    setCleanWarnings([]);
    setCleanSummary(null);

    try {
      const cleaned = await cleanPdf(selectedFile, controller.signal);
      if (reqId !== requestIdRef.current) {
        return;
      }
      onApiStatusChange(true);

      const url = URL.createObjectURL(cleaned.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = cleaned.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setCleanWarnings(cleaned.warnings);
      setCleanSummary(
        `Downloaded ${cleaned.filename}. Removed ${cleaned.removedSpans} flagged span${cleaned.removedSpans === 1 ? "" : "s"}. ${cleaned.note}`,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (reqId !== requestIdRef.current) {
        return;
      }
      if (err instanceof GlassboxApiError && err.isOffline) {
        onApiStatusChange(false);
      }
      setCleanError(
        err instanceof Error ? err.message : "Failed to build Safe Copy.",
      );
    } finally {
      if (reqId === requestIdRef.current) {
        setCleaning(false);
      }
    }
  }

  return (
    <div className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Find what a PDF is hiding.
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Inspects text visibility, font size, page bounds, invisible Unicode controls, blackout overlays, hijack instructions, and metadata.
          </p>
        </div>
        {scanResult && (
          <span className="font-mono-tech text-xs text-[var(--text-secondary)]">
            {scanResult.summary}
          </span>
        )}
      </div>

      {apiOnline === false && (
        <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
      )}

      <Dropzone
        file={selectedFile}
        pageCount={scanResult?.page_count ?? null}
        activePageInfo={activePageInfo}
        disabled={false}
        onSelectFile={(file) => {
          void handleSelectFile(file);
        }}
      />

      {scanError && (
        <div
          role="alert"
          className="border rounded-[2px] px-3 py-2.5 flex items-start gap-2.5 text-sm"
          style={{
            borderColor: "var(--risk-high)",
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
          <span>{scanError}</span>
        </div>
      )}

      {scanning && !scanResult && (
        <div
          role="status"
          aria-live="polite"
          className="border rounded-[2px] px-4 py-8 text-center font-mono-tech text-xs text-[var(--text-secondary)]"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          Scanning PDF structure and rendering page 1...
        </div>
      )}

      {scanResult && (
        <div className="space-y-3 min-w-0">
          <CleanBar
            cleaning={cleaning}
            disabled={apiOnline === false}
            warnings={cleanWarnings}
            cleanError={cleanError}
            cleanSummary={cleanSummary}
            onDownloadClean={() => {
              void handleDownloadClean();
            }}
          />

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] gap-4 items-start min-w-0">
            <PageViewer
              currentPage={currentPage}
              pageCount={scanResult.page_count}
              pageInfo={activePageInfo}
              renderedPage={pageImages[currentPage] ?? null}
              rendering={renderingPage}
              renderError={renderError}
              findingsOnPage={findingsOnCurrentPage}
              selectedFindingId={selectedFindingId}
              showHighlights={showHighlights}
              onToggleHighlights={() => setShowHighlights((v) => !v)}
              onPageChange={handlePageChange}
              onSelectFinding={setSelectedFindingId}
            />

            <FindingsPanel
              findings={indexedFindings}
              disclaimer={scanResult.disclaimer}
              selectedFindingId={selectedFindingId}
              onSelectFinding={handleSelectFindingFromPanel}
            />
          </div>
        </div>
      )}
    </div>
  );
}
