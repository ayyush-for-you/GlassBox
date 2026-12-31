import { useEffect, useMemo, useRef, useState } from "react";
import {
  cleanPdf,
  createSeal,
  GlassboxApiError,
  renderContrastView,
  renderPdfPage,
  scanPdf,
} from "../api/glassbox";
import type {
  AppTab,
  IndexedFinding,
  RenderedPage,
  ScanResponse,
  SealCertificate,
} from "../types/scan";
import { loadRealSampleFile, type RealSampleFile } from "../data/samples";
import {
  countFindingsBySeverity,
  downloadCertificateJson,
  hashFileSha256,
} from "../utils/hash";
import { CleanActionFooter, CleanStatusMessages } from "./CleanBar";
import { Dropzone } from "./Dropzone";
import { FindingsPanel } from "./FindingsPanel";
import { IconAlert } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";
import { PageViewer } from "./PageViewer";
import { ScanLoader } from "./ScanLoader";
import { StartScreen } from "./StartScreen";

interface CheckAndCleanProps {
  apiOnline: boolean | null;
  checkingHealth: boolean;
  onRetryHealth: () => void;
  onApiStatusChange: (online: boolean) => void;
  onNavigateTab: (tab: AppTab) => void;
  onViewActiveChange: (active: boolean) => void;
  resetSignal: number;
}

export function CheckAndClean({
  apiOnline,
  checkingHealth,
  onRetryHealth,
  onApiStatusChange,
  onNavigateTab,
  onViewActiveChange,
  resetSignal,
}: CheckAndCleanProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageImages, setPageImages] = useState<Record<number, RenderedPage>>({});
  const [renderingPage, setRenderingPage] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showHighlights, setShowHighlights] = useState(true);
  const [machineView, setMachineView] = useState(false);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);

  const [cleaning, setCleaning] = useState(false);
  const [cleanWarnings, setCleanWarnings] = useState<string[]>([]);
  const [cleanError, setCleanError] = useState<string | null>(null);
  const [cleanSummary, setCleanSummary] = useState<string | null>(null);

  const [contrastMode, setContrastMode] = useState(false);
  const [imageViewMode, setImageViewMode] = useState<"original" | "compare" | "contrast">("original");
  const [contrastUrl, setContrastUrl] = useState<string | null>(null);
  const [loadingContrast, setLoadingContrast] = useState(false);
  const [contrastError, setContrastError] = useState<string | null>(null);
  const [visualAidNote, setVisualAidNote] = useState<string | null>(null);

  const [cleanedFile, setCleanedFile] = useState<File | null>(null);
  const [sealingSafeCopy, setSealingSafeCopy] = useState(false);
  const [safeCopyCert, setSafeCopyCert] = useState<SealCertificate | null>(null);
  const [safeCopySealError, setSafeCopySealError] = useState<string | null>(null);

  // Monotonic request ID + AbortControllers guarantee late responses from old files are ignored.
  const requestIdRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const cleanAbortRef = useRef<AbortController | null>(null);
  const sealAbortRef = useRef<AbortController | null>(null);
  const contrastAbortRef = useRef<AbortController | null>(null);
  const contrastUrlRef = useRef<string | null>(null);
  const pageImagesRef = useRef<Record<number, RenderedPage>>({});

  function revokeAllPageUrls() {
    Object.values(pageImagesRef.current).forEach((entry) => {
      URL.revokeObjectURL(entry.blobUrl);
    });
    pageImagesRef.current = {};
    if (contrastUrlRef.current) {
      URL.revokeObjectURL(contrastUrlRef.current);
      contrastUrlRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
      renderAbortRef.current?.abort();
      cleanAbortRef.current?.abort();
      sealAbortRef.current?.abort();
      contrastAbortRef.current?.abort();
      revokeAllPageUrls();
    };
  }, []);

  function resetStateForNewFile() {
    scanAbortRef.current?.abort();
    renderAbortRef.current?.abort();
    cleanAbortRef.current?.abort();
    sealAbortRef.current?.abort();
    contrastAbortRef.current?.abort();
    revokeAllPageUrls();

    setScanResult(null);
    setScanError(null);
    setPageImages({});
    setRenderError(null);
    setRenderingPage(false);
    setCurrentPage(1);
    setSelectedFindingId(null);
    setMachineView(false);
    setCleaning(false);
    setCleanWarnings([]);
    setCleanError(null);
    setCleanSummary(null);
    setContrastMode(false);
    setImageViewMode("original");
    setContrastUrl(null);
    setLoadingContrast(false);
    setContrastError(null);
    setVisualAidNote(null);
    setCleanedFile(null);
    setSealingSafeCopy(false);
    setSafeCopyCert(null);
    setSafeCopySealError(null);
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

    const isDocxUpload =
      file.name.toLowerCase().endsWith(".docx") ||
      file.type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const renderPromise = isDocxUpload
      ? Promise.resolve()
      : fetchAndCachePage(file, 1, reqId);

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
        err instanceof Error ? err.message : "Failed to scan file.",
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
    if (selectedFindingId === finding.id) {
      setSelectedFindingId(null);
      return;
    }
    setSelectedFindingId(finding.id);
    if (finding.page !== null && finding.page !== currentPage && selectedFile) {
      setCurrentPage(finding.page);
      void fetchAndCachePage(selectedFile, finding.page, requestIdRef.current);
    }
    if (finding.bbox && !showHighlights) {
      setShowHighlights(true);
    }
  }

  useEffect(() => {
    if (!selectedFindingId) {
      return;
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedFindingId(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedFindingId]);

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
    sealAbortRef.current?.abort();
    setCleanedFile(null);
    setSealingSafeCopy(false);
    setSafeCopyCert(null);
    setSafeCopySealError(null);

    try {
      const cleaned = await cleanPdf(selectedFile, controller.signal);
      if (reqId !== requestIdRef.current) {
        return;
      }
      onApiStatusChange(true);

      const safeFile = new File([cleaned.blob], cleaned.filename, {
        type: cleaned.blob.type || "application/octet-stream",
      });
      setCleanedFile(safeFile);

      const url = URL.createObjectURL(cleaned.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = cleaned.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setCleanWarnings(cleaned.warnings);
      const isImgClean =
        scanResult?.file_type === "png" || scanResult?.file_type === "jpg";
      const isDocxClean = scanResult?.file_type === "docx";
      setCleanSummary(
        isImgClean
          ? `Downloaded ${cleaned.filename}. ${cleaned.note}`
          : isDocxClean
            ? `Downloaded ${cleaned.filename}. Cleaned ${cleaned.removedSpans} flagged item${cleaned.removedSpans === 1 ? "" : "s"}. ${cleaned.note}`
            : `Downloaded ${cleaned.filename}. Removed ${cleaned.removedSpans} flagged span${cleaned.removedSpans === 1 ? "" : "s"}. ${cleaned.note}`,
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

  async function handleSealSafeCopy() {
    if (!cleanedFile) {
      return;
    }
    const reqId = requestIdRef.current;
    sealAbortRef.current?.abort();
    const controller = new AbortController();
    sealAbortRef.current = controller;

    setSealingSafeCopy(true);
    setSafeCopySealError(null);
    setSafeCopyCert(null);

    try {
      // Scan the Safe Copy to record its actual finding counts, then hash locally in browser.
      const safeScan = await scanPdf(cleanedFile, controller.signal);
      if (reqId !== requestIdRef.current) {
        return;
      }
      const counts = countFindingsBySeverity(safeScan.findings);
      const sha256 = await hashFileSha256(cleanedFile);
      if (reqId !== requestIdRef.current) {
        return;
      }
      const cert = await createSeal(
        {
          sha256,
          filename: cleanedFile.name,
          size_bytes: cleanedFile.size,
          finding_counts: counts,
        },
        controller.signal,
      );
      if (reqId !== requestIdRef.current) {
        return;
      }
      onApiStatusChange(true);
      setSafeCopyCert(cert);
      downloadCertificateJson(cert);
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
      setSafeCopySealError(
        err instanceof Error ? err.message : "Failed to seal Safe Copy.",
      );
    } finally {
      if (reqId === requestIdRef.current) {
        setSealingSafeCopy(false);
      }
    }
  }

  async function handleSetImageViewMode(mode: "original" | "compare" | "contrast") {
    if (!selectedFile || !scanResult) {
      return;
    }
    if (mode === "original") {
      setContrastMode(false);
      setImageViewMode("original");
      return;
    }
    if (contrastUrlRef.current) {
      setContrastMode(true);
      setImageViewMode(mode);
      return;
    }

    const reqId = requestIdRef.current;
    contrastAbortRef.current?.abort();
    const controller = new AbortController();
    contrastAbortRef.current = controller;

    setLoadingContrast(true);
    setContrastError(null);
    try {
      const rendered = await renderContrastView(selectedFile, controller.signal);
      if (reqId !== requestIdRef.current) {
        URL.revokeObjectURL(rendered.blobUrl);
        return;
      }
      onApiStatusChange(true);
      contrastUrlRef.current = rendered.blobUrl;
      setContrastUrl(rendered.blobUrl);
      setVisualAidNote(rendered.visualAidNote);
      setContrastMode(true);
      setImageViewMode(mode);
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
      setContrastError(
        err instanceof Error ? err.message : "Failed to build contrast view.",
      );
    } finally {
      if (reqId === requestIdRef.current) {
        setLoadingContrast(false);
      }
    }
  }

  async function handleLoadSample(sample: RealSampleFile) {
    setLoadingSampleId(sample.id);
    setScanError(null);
    try {
      const file = await loadRealSampleFile(sample);
      setLoadingSampleId(null);
      await handleSelectFile(file);
    } catch (err) {
      setLoadingSampleId(null);
      setScanError(
        err instanceof Error ? err.message : "Failed to load sample file.",
      );
    }
  }

  const isImage = scanResult?.file_type === "png" || scanResult?.file_type === "jpg";
  const isDocx = scanResult?.file_type === "docx";
  const statusKey = `${cleanSummary ?? ""}|${cleanError ?? ""}|${cleanWarnings.length}|${safeCopyCert?.proof_id ?? ""}|${safeCopySealError ?? ""}`;

  const viewActive = Boolean(scanResult || scanning);
  useEffect(() => {
    onViewActiveChange(viewActive);
  }, [viewActive, onViewActiveChange]);

  const initialResetRef = useRef(resetSignal);
  useEffect(() => {
    if (resetSignal !== initialResetRef.current) {
      initialResetRef.current = resetSignal;
      requestIdRef.current += 1;
      resetStateForNewFile();
      setSelectedFile(null);
      setScanning(false);
    }
  }, [resetSignal]);

  const highCount = useMemo(
    () => (scanResult ? scanResult.findings.filter((f) => f.severity === "high").length : 0),
    [scanResult],
  );
  const mediumCount = useMemo(
    () => (scanResult ? scanResult.findings.filter((f) => f.severity === "medium").length : 0),
    [scanResult],
  );
  const lowCount = useMemo(
    () => (scanResult ? scanResult.findings.filter((f) => f.severity === "low").length : 0),
    [scanResult],
  );

  if (!scanResult && !scanning) {
    return (
      <StartScreen
        apiOnline={apiOnline}
        checkingHealth={checkingHealth}
        scanError={scanError}
        loadingSampleId={loadingSampleId}
        onRetryHealth={onRetryHealth}
        onSelectFile={(file) => {
          void handleSelectFile(file);
        }}
        onLoadSample={(sample) => {
          void handleLoadSample(sample);
        }}
        onNavigateTab={onNavigateTab}
      />
    );
  }

  return (
    <div className="space-y-2.5 min-w-0">
      {apiOnline === false && (
        <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
      )}

      {!scanResult && (
        <Dropzone
          file={selectedFile}
          fileType={null}
          pageCount={null}
          activePageInfo={null}
          disabled={false}
          onSelectFile={(file) => {
            void handleSelectFile(file);
          }}
        />
      )}

      {scanError && (
        <div
          role="alert"
          className="border rounded-[14px] px-3.5 py-2.5 flex items-start gap-2.5 text-sm"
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
        <ScanLoader filename={selectedFile?.name ?? null} />
      )}

      {scanResult && selectedFile && (
        <>
          {/* One slim row of real KPI tiles only */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            <div className="gb-glass rounded-[18px] px-3.5 py-2 flex items-baseline justify-between gap-2 min-w-0">
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                Total Findings
              </span>
              <span className="font-display text-lg font-bold leading-none text-[var(--text-primary)]">
                {scanResult.findings.length}
              </span>
            </div>

            <div
              className="gb-glass rounded-[18px] px-3.5 py-2 flex items-baseline justify-between gap-2 min-w-0"
              style={{
                borderColor: highCount > 0 ? "var(--risk-high)" : "var(--glass-border)",
                borderLeftWidth: highCount > 0 ? "3px" : "1px",
              }}
            >
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                High
              </span>
              <span
                className="font-display text-lg font-bold leading-none"
                style={{
                  color: highCount > 0 ? "var(--risk-high)" : "var(--text-primary)",
                }}
              >
                {highCount}
              </span>
            </div>

            <div className="gb-glass rounded-[18px] px-3.5 py-2 flex items-baseline justify-between gap-2 min-w-0">
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                Low
              </span>
              <span className="font-display text-lg font-bold leading-none text-[var(--text-primary)] flex items-baseline gap-1.5">
                <span>{lowCount}</span>
                {mediumCount > 0 && (
                  <span className="font-mono-tech text-[10px] font-medium text-[var(--risk-medium)]">
                    +{mediumCount} med
                  </span>
                )}
              </span>
            </div>

            <div className="gb-glass rounded-[18px] px-3.5 py-2 flex items-baseline justify-between gap-2 min-w-0">
              <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                {isImage ? "Pixel Size" : isDocx ? "Format" : "Pages"}
              </span>
              <span className="font-display text-base font-bold leading-none text-[var(--text-primary)] truncate">
                {isImage && activePageInfo
                  ? `${activePageInfo.width} x ${activePageInfo.height}`
                  : isDocx
                    ? "DOCX"
                    : scanResult.page_count}
              </span>
            </div>
          </div>

          {isDocx ? (
            <div className="space-y-2.5 min-w-0">
              <Dropzone
                file={selectedFile}
                fileType="docx"
                pageCount={null}
                activePageInfo={null}
                disabled={false}
                onSelectFile={(file) => {
                  void handleSelectFile(file);
                }}
              />
              <div
                className="gb-glass rounded-[14px] px-3.5 py-2 text-xs text-[var(--text-secondary)]"
                role="note"
              >
                No page preview is available for DOCX files. All extracted findings and their text are listed below.
              </div>
              <div
                className={`min-w-0 ${
                  apiOnline === false
                    ? "lg:h-[calc(100vh-304px)]"
                    : "lg:h-[calc(100vh-226px)]"
                } lg:min-h-[300px]`}
              >
                <FindingsPanel
                  isImage={false}
                  isDocx
                  currentPage={1}
                  machineView={false}
                  summary={scanResult.summary}
                  findings={indexedFindings}
                  disclaimer={scanResult.disclaimer}
                  selectedFindingId={selectedFindingId}
                  onSelectFinding={handleSelectFindingFromPanel}
                  onCloseMachineView={() => setMachineView(false)}
                  statusKey={statusKey}
                  statusContent={
                    <CleanStatusMessages
                      warnings={cleanWarnings}
                      cleanError={cleanError}
                      cleanSummary={cleanSummary}
                      safeCopyCert={safeCopyCert}
                      safeCopySealError={safeCopySealError}
                    />
                  }
                  footerContent={
                    <CleanActionFooter
                      isImage={false}
                      isDocx
                      cleaning={cleaning}
                      disabled={apiOnline === false}
                      canSealSafeCopy={cleanedFile !== null}
                      sealingSafeCopy={sealingSafeCopy}
                      onDownloadClean={() => {
                        void handleDownloadClean();
                      }}
                      onSealSafeCopy={() => {
                        void handleSealSafeCopy();
                      }}
                    />
                  }
                />
              </div>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 lg:grid-cols-[minmax(0,62fr)_minmax(320px,38fr)] gap-3 items-stretch min-w-0 ${
                apiOnline === false
                  ? "lg:h-[calc(100vh-220px)]"
                  : "lg:h-[calc(100vh-134px)]"
              } lg:min-h-[340px]`}
            >
              <PageViewer
                file={selectedFile}
                isImage={isImage}
                currentPage={currentPage}
                pageCount={scanResult.page_count}
                pageInfo={activePageInfo}
                renderedPage={pageImages[currentPage] ?? null}
                rendering={renderingPage}
                renderError={renderError}
                findingsOnPage={findingsOnCurrentPage}
                selectedFindingId={selectedFindingId}
                showHighlights={showHighlights}
                machineView={machineView}
                contrastMode={contrastMode}
                imageViewMode={imageViewMode}
                contrastUrl={contrastUrl}
                loadingContrast={loadingContrast}
                contrastError={contrastError}
                visualAidNote={visualAidNote}
                onSelectFile={(file) => {
                  void handleSelectFile(file);
                }}
                onSetShowHighlights={setShowHighlights}
                onToggleMachineView={() => setMachineView((v) => !v)}
                onSetImageViewMode={(mode) => {
                  void handleSetImageViewMode(mode);
                }}
                onPageChange={handlePageChange}
                onSelectFinding={setSelectedFindingId}
              />

              <FindingsPanel
                isImage={isImage}
                isDocx={false}
                currentPage={currentPage}
                machineView={machineView}
                summary={scanResult.summary}
                findings={indexedFindings}
                disclaimer={scanResult.disclaimer}
                selectedFindingId={selectedFindingId}
                onSelectFinding={handleSelectFindingFromPanel}
                onCloseMachineView={() => setMachineView(false)}
                statusKey={statusKey}
                statusContent={
                  <CleanStatusMessages
                    warnings={cleanWarnings}
                    cleanError={cleanError}
                    cleanSummary={cleanSummary}
                    safeCopyCert={safeCopyCert}
                    safeCopySealError={safeCopySealError}
                  />
                }
                footerContent={
                  <CleanActionFooter
                    isImage={isImage}
                    isDocx={false}
                    cleaning={cleaning}
                    disabled={apiOnline === false}
                    canSealSafeCopy={cleanedFile !== null}
                    sealingSafeCopy={sealingSafeCopy}
                    onDownloadClean={() => {
                      void handleDownloadClean();
                    }}
                    onSealSafeCopy={() => {
                      void handleSealSafeCopy();
                    }}
                  />
                }
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
