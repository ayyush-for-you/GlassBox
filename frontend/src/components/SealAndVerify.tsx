import { useEffect, useRef, useState } from "react";
import { createSeal, GlassboxApiError, lookupSeal } from "../api/glassbox";
import { loadRealSampleFile, REAL_SAMPLES } from "../data/samples";
import type { SealCertificate, VerificationResult } from "../types/scan";
import {
  type CopyStatus,
  copyTextToClipboard,
} from "../utils/clipboard";
import {
  downloadCertificateJson,
  formatUtcTimestamp,
  hashFileSha256,
  validateSealFileSize,
} from "../utils/hash";
import {
  evaluateVerification,
  parseCertificateFileText,
  type ServerLookupOutcome,
} from "../utils/verifyProof";
import { formatBytes } from "./Dropzone";
import { IconAlert, IconCheck, IconDownload, IconFile, IconShield, IconUpload } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";

interface SealAndVerifyProps {
  apiOnline: boolean | null;
  checkingHealth: boolean;
  onRetryHealth: () => void;
  onApiStatusChange: (online: boolean) => void;
}

function verdictStyle(status: VerificationResult["status"]) {
  if (status === "HASH MATCH") {
    return {
      border: "var(--status-ok)",
      soft: "var(--status-ok-soft)",
      text: "var(--status-ok)",
    };
  }
  if (status === "PROOF NOT FOUND") {
    return {
      border: "var(--risk-medium)",
      soft: "var(--risk-medium-soft)",
      text: "var(--risk-medium)",
    };
  }
  return {
    border: "var(--risk-high)",
    soft: "var(--risk-high-soft)",
    text: "var(--risk-high)",
  };
}

export function SealAndVerify({
  apiOnline,
  checkingHealth,
  onRetryHealth,
  onApiStatusChange,
}: SealAndVerifyProps) {
  // SEAL state
  const [sealFile, setSealFile] = useState<File | null>(null);
  const [sealHash, setSealHash] = useState<string | null>(null);
  const [hashingSeal, setHashingSeal] = useState(false);
  const [sealing, setSealing] = useState(false);
  const [sealError, setSealError] = useState<string | null>(null);
  const [sealCert, setSealCert] = useState<SealCertificate | null>(null);
  const [proofIdCopyStatus, setProofIdCopyStatus] = useState<CopyStatus>("idle");
  const [hashCopyStates, setHashCopyStates] = useState<Record<string, CopyStatus>>({});
  const [runningSample, setRunningSample] = useState(false);

  const sealFileInputRef = useRef<HTMLInputElement | null>(null);
  const sealReqIdRef = useRef(0);
  const sealAbortRef = useRef<AbortController | null>(null);

  // VERIFY state
  const [verifyFile, setVerifyFile] = useState<File | null>(null);
  const [verifyFileError, setVerifyFileError] = useState<string | null>(null);
  const [verifyCertFile, setVerifyCertFile] = useState<File | null>(null);
  const [parsedCert, setParsedCert] = useState<SealCertificate | null>(null);
  const [certError, setCertError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<VerificationResult | null>(null);

  const verifyFileInputRef = useRef<HTMLInputElement | null>(null);
  const verifyCertInputRef = useRef<HTMLInputElement | null>(null);
  const verifyReqIdRef = useRef(0);
  const certReqIdRef = useRef(0);
  const verifyAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      sealAbortRef.current?.abort();
      verifyAbortRef.current?.abort();
    };
  }, []);

  async function handleSelectSealFile(file: File | null) {
    if (!file) {
      return;
    }
    const reqId = ++sealReqIdRef.current;
    sealAbortRef.current?.abort();
    setSealFile(file);
    setSealHash(null);
    setSealCert(null);
    setSealError(null);
    setSealing(false);
    setProofIdCopyStatus("idle");

    const sizeErr = validateSealFileSize(file.size);
    if (sizeErr) {
      setHashingSeal(false);
      setSealError(sizeErr);
      return;
    }

    setHashingSeal(true);
    try {
      const digest = await hashFileSha256(file);
      if (reqId !== sealReqIdRef.current) {
        return;
      }
      setSealHash(digest);
    } catch (err) {
      if (reqId !== sealReqIdRef.current) {
        return;
      }
      setSealError(
        err instanceof Error ? err.message : "Could not hash file locally.",
      );
    } finally {
      if (reqId === sealReqIdRef.current) {
        setHashingSeal(false);
      }
    }
  }

  async function handleCreateSeal() {
    if (!sealFile || !sealHash) {
      return;
    }
    const reqId = sealReqIdRef.current;
    sealAbortRef.current?.abort();
    const controller = new AbortController();
    sealAbortRef.current = controller;

    setSealing(true);
    setSealError(null);
    setSealCert(null);
    setProofIdCopyStatus("idle");

    try {
      const cert = await createSeal(
        {
          sha256: sealHash,
          filename: sealFile.name,
          size_bytes: sealFile.size,
          finding_counts: null,
        },
        controller.signal,
      );
      if (reqId !== sealReqIdRef.current) {
        return;
      }
      onApiStatusChange(true);
      setSealCert(cert);
      downloadCertificateJson(cert);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (reqId !== sealReqIdRef.current) {
        return;
      }
      if (err instanceof GlassboxApiError && err.isOffline) {
        onApiStatusChange(false);
      }
      setSealError(
        err instanceof Error ? err.message : "Failed to save seal on server.",
      );
    } finally {
      if (reqId === sealReqIdRef.current) {
        setSealing(false);
      }
    }
  }

  async function handleCopyProofId(proofId: string) {
    const ok = await copyTextToClipboard(proofId);
    setProofIdCopyStatus(ok ? "copied" : "failed");
    window.setTimeout(() => setProofIdCopyStatus("idle"), 2000);
  }

  async function handleCopyHash(key: string, hash: string) {
    const ok = await copyTextToClipboard(hash);
    setHashCopyStates((prev) => ({
      ...prev,
      [key]: ok ? "copied" : "failed",
    }));
    window.setTimeout(() => {
      setHashCopyStates((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 2000);
  }

  function renderHashButton(key: string, hash: string, extraClass = "") {
    const status = hashCopyStates[key] ?? "idle";
    const badge =
      status === "copied"
        ? "COPIED"
        : status === "failed"
          ? "COPY FAILED"
          : "COPY";
    return (
      <button
        type="button"
        data-copy-hash={key}
        data-copy-status={status}
        title="Click to copy SHA-256 hash"
        onClick={() => {
          void handleCopyHash(key, hash);
        }}
        className={`w-full text-left font-mono-tech text-[11px] break-all border rounded-[2px] px-1.5 py-1 flex items-start justify-between gap-2 cursor-pointer hover:border-[var(--accent)] ${extraClass}`}
        style={{
          borderColor:
            status === "failed"
              ? "var(--risk-high)"
              : status === "copied"
                ? "var(--status-ok)"
                : "transparent",
          backgroundColor:
            status === "failed"
              ? "var(--risk-high-soft)"
              : status === "copied"
                ? "var(--status-ok-soft)"
                : "transparent",
          color: "var(--text-primary)",
        }}
      >
        <span className="min-w-0 break-all">{hash}</span>
        <span
          className="text-[9px] font-semibold shrink-0 pt-0.5"
          style={{
            color:
              status === "failed"
                ? "var(--risk-high)"
                : status === "copied"
                  ? "var(--status-ok)"
                  : "var(--text-muted)",
          }}
        >
          {badge}
        </span>
      </button>
    );
  }

  async function runVerify(file: File, cert: SealCertificate) {
    const reqId = ++verifyReqIdRef.current;
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    verifyAbortRef.current = controller;

    setVerifying(true);
    setVerifyError(null);
    setVerifyResult(null);

    try {
      const localSha256 = await hashFileSha256(file);
      if (reqId !== verifyReqIdRef.current) {
        return;
      }

      let lookup: ServerLookupOutcome;
      try {
        const record = await lookupSeal(cert.proof_id, controller.signal);
        if (reqId !== verifyReqIdRef.current) {
          return;
        }
        onApiStatusChange(true);
        lookup =
          record === null
            ? { kind: "not_found" }
            : { kind: "found", record };
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (reqId !== verifyReqIdRef.current) {
          return;
        }
        if (err instanceof GlassboxApiError && err.isOffline) {
          onApiStatusChange(false);
        }
        lookup = { kind: "unavailable" };
      }

      const result = evaluateVerification({
        localSha256,
        localFilename: file.name,
        localSizeBytes: file.size,
        certificate: cert,
        lookup,
      });
      setVerifyResult(result);
    } catch (err) {
      if (reqId !== verifyReqIdRef.current) {
        return;
      }
      setVerifyError(
        err instanceof Error ? err.message : "Could not hash file locally.",
      );
    } finally {
      if (reqId === verifyReqIdRef.current) {
        setVerifying(false);
      }
    }
  }

  function handleSelectVerifyFile(file: File | null) {
    if (!file) {
      return;
    }
    ++verifyReqIdRef.current;
    verifyAbortRef.current?.abort();
    setVerifyResult(null);
    setVerifyError(null);
    setVerifying(false);

    const sizeErr = validateSealFileSize(file.size);
    if (sizeErr) {
      setVerifyFile(file);
      setVerifyFileError(sizeErr);
      return;
    }

    setVerifyFile(file);
    setVerifyFileError(null);

    if (parsedCert && !certError) {
      void runVerify(file, parsedCert);
    }
  }

  async function handleSelectCertFile(file: File | null) {
    if (!file) {
      return;
    }
    const cReqId = ++certReqIdRef.current;
    ++verifyReqIdRef.current;
    verifyAbortRef.current?.abort();
    setVerifyResult(null);
    setVerifyError(null);
    setVerifying(false);
    setVerifyCertFile(file);
    setParsedCert(null);
    setCertError(null);

    // Reject oversized certificates before reading text into memory.
    const preCheck = parseCertificateFileText("", file.size);
    if (!preCheck.ok && preCheck.error.includes("100 KB")) {
      setCertError(preCheck.error);
      return;
    }

    let rawText = "";
    try {
      rawText = await file.text();
    } catch {
      if (cReqId !== certReqIdRef.current) {
        return;
      }
      setCertError("Could not read certificate file.");
      return;
    }

    if (cReqId !== certReqIdRef.current) {
      return;
    }

    const parsed = parseCertificateFileText(rawText, file.size);
    if (!parsed.ok) {
      setCertError(parsed.error);
      return;
    }

    setParsedCert(parsed.certificate);
    if (verifyFile && !verifyFileError) {
      void runVerify(verifyFile, parsed.certificate);
    }
  }

  async function handleTryWithSample() {
    const cleanSample = REAL_SAMPLES.find((s) => s.id === "clean-invoice");
    if (!cleanSample) {
      return;
    }

    const sReqId = ++sealReqIdRef.current;
    sealAbortRef.current?.abort();
    verifyAbortRef.current?.abort();
    const controller = new AbortController();
    sealAbortRef.current = controller;

    setRunningSample(true);
    setSealError(null);
    setSealCert(null);
    setSealHash(null);
    setProofIdCopyStatus("idle");
    setVerifyFileError(null);
    setCertError(null);
    setVerifyError(null);
    setVerifyResult(null);

    try {
      const sampleFile = await loadRealSampleFile(cleanSample);
      if (sReqId !== sealReqIdRef.current) {
        return;
      }
      setSealFile(sampleFile);
      setHashingSeal(true);
      const sha256 = await hashFileSha256(sampleFile);
      if (sReqId !== sealReqIdRef.current) {
        return;
      }
      setHashingSeal(false);
      setSealHash(sha256);

      setSealing(true);
      const cert = await createSeal(
        {
          sha256,
          filename: sampleFile.name,
          size_bytes: sampleFile.size,
          finding_counts: null,
        },
        controller.signal,
      );
      if (sReqId !== sealReqIdRef.current) {
        return;
      }
      setSealing(false);
      onApiStatusChange(true);
      setSealCert(cert);

      const certFile = new File(
        [JSON.stringify(cert, null, 2)],
        `${cert.proof_id}.glassbox-proof.json`,
        { type: "application/json" },
      );
      setVerifyFile(sampleFile);
      setVerifyFileError(null);
      setVerifyCertFile(certFile);
      setCertError(null);
      setParsedCert(cert);

      await runVerify(sampleFile, cert);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (sReqId !== sealReqIdRef.current) {
        return;
      }
      if (err instanceof GlassboxApiError && err.isOffline) {
        onApiStatusChange(false);
      }
      setSealError(
        err instanceof Error
          ? err.message
          : "Could not complete sample seal and verify flow.",
      );
    } finally {
      if (sReqId === sealReqIdRef.current) {
        setHashingSeal(false);
        setSealing(false);
        setRunningSample(false);
      }
    }
  }

  const activeVerdictStyle = verifyResult
    ? verdictStyle(verifyResult.status)
    : null;

  return (
    <div className="max-w-[1060px] mx-auto space-y-3.5 py-1 min-w-0">
      <div className="text-center space-y-1.5">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)] leading-tight">
          Seal a file hash. Verify later.
        </h1>
        <p className="text-xs text-[var(--text-secondary)] max-w-2xl mx-auto">
          Files are hashed locally with Web Crypto SHA-256 and never uploaded. Only the hash, filename, size, and optional finding counts are stored on the server. Limit: 50 MB per file.
        </p>
        <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={runningSample || apiOnline === false}
            onClick={() => {
              void handleTryWithSample();
            }}
            className="h-8 px-3.5 border rounded-[4px] font-mono-tech text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:border-[var(--accent)]"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-primary)",
            }}
          >
            {runningSample ? "Running sample..." : "Try with sample"}
          </button>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
            Seals clean_invoice.pdf and verifies it using the real flow
          </span>
        </div>
      </div>

      {apiOnline === false && (
        <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch min-w-0">
        {/* LEFT COLUMN: SEAL */}
        <section
          aria-label="Seal a file"
          className="border rounded-[4px] min-w-0 flex flex-col overflow-hidden"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <div className="flex items-center gap-2">
              <IconShield className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="font-mono-tech text-xs font-semibold tracking-wider uppercase text-[var(--text-primary)]">
                Seal
              </h2>
            </div>
            <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
              LOCAL SHA-256
            </span>
          </div>

          <div className="p-3.5 space-y-3 min-w-0 flex-1 flex flex-col">
            <div
              role="button"
              tabIndex={0}
              onClick={() => sealFileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  sealFileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleSelectSealFile(e.dataTransfer.files[0] ?? null);
              }}
              className="border border-dashed rounded-[4px] min-h-[168px] p-6 flex flex-col items-center justify-center text-center gap-2.5 cursor-pointer hover:border-[var(--accent)] flex-1"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <input
                ref={sealFileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  void handleSelectSealFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <div
                className="w-10 h-10 border rounded-[4px] flex items-center justify-center shrink-0"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--accent)",
                }}
              >
                {sealFile ? (
                  <IconFile className="w-5 h-5" />
                ) : (
                  <IconUpload className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 max-w-full space-y-0.5">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {sealFile ? sealFile.name : "Drop or choose any file to seal"}
                </p>
                <p className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  {sealFile
                    ? `${formatBytes(sealFile.size)} (hashed in browser only)`
                    : "Max 50 MB. File bytes stay on this device."}
                </p>
              </div>
              <span
                className="shrink-0 px-3 py-1 border rounded-[4px] font-mono-tech text-[11px] font-semibold"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              >
                {sealFile ? "CHANGE FILE" : "SELECT FILE"}
              </span>
            </div>

            {hashingSeal && (
              <div className="font-mono-tech text-xs text-[var(--text-secondary)]">
                Computing SHA-256 locally in browser...
              </div>
            )}

            {sealError && (
              <div
                role="alert"
                className="border rounded-[2px] px-3 py-2 flex items-start gap-2 text-xs"
                style={{
                  borderColor: "var(--risk-high)",
                  backgroundColor: "var(--risk-high-soft)",
                  color: "var(--text-primary)",
                }}
              >
                <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
                <span>{sealError}</span>
              </div>
            )}

            {sealHash && (
              <div className="space-y-2.5">
                <div
                  className="border rounded-[2px] p-2.5 space-y-1"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--code-bg)",
                  }}
                >
                  <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    Computed local SHA-256 (click to copy)
                  </div>
                  {renderHashButton("seal-local", sealHash)}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void handleCreateSeal();
                  }}
                  disabled={sealing || apiOnline === false}
                  className="w-full h-9 px-4 border rounded-[4px] font-mono-tech text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    borderColor: "var(--btn-primary-border)",
                    backgroundColor: "var(--btn-primary-bg)",
                    color: "var(--btn-primary-fg)",
                  }}
                >
                  <IconDownload className="w-3.5 h-3.5" />
                  <span>
                    {sealing ? "SAVING PROOF..." : "SEAL & DOWNLOAD CERTIFICATE"}
                  </span>
                </button>
              </div>
            )}

            {sealCert && (
              <div
                className="border rounded-[4px] p-3 space-y-2"
                style={{
                  borderColor: "var(--status-ok)",
                  backgroundColor: "var(--status-ok-soft)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <IconCheck className="w-4 h-4 text-[var(--status-ok)]" />
                    <span className="font-mono-tech text-xs font-semibold text-[var(--text-primary)]">
                      SEAL RECORDED
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopyProofId(sealCert.proof_id);
                      }}
                      className="h-7 px-2 border rounded-[3px] font-mono-tech text-[10px] cursor-pointer"
                      style={{
                        borderColor:
                          proofIdCopyStatus === "failed"
                            ? "var(--risk-high)"
                            : proofIdCopyStatus === "copied"
                              ? "var(--status-ok)"
                              : "var(--border-strong)",
                        backgroundColor: "var(--bg-surface)",
                        color:
                          proofIdCopyStatus === "failed"
                            ? "var(--risk-high)"
                            : proofIdCopyStatus === "copied"
                              ? "var(--status-ok)"
                              : "var(--text-primary)",
                      }}
                    >
                      {proofIdCopyStatus === "copied"
                        ? "COPIED"
                        : proofIdCopyStatus === "failed"
                          ? "COPY FAILED"
                          : "COPY ID"}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadCertificateJson(sealCert)}
                      className="h-7 px-2 border rounded-[3px] font-mono-tech text-[10px] cursor-pointer"
                      style={{
                        borderColor: "var(--border-strong)",
                        backgroundColor: "var(--bg-surface)",
                        color: "var(--text-primary)",
                      }}
                    >
                      RE-DOWNLOAD
                    </button>
                  </div>
                </div>

                <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-2 gap-y-1 font-mono-tech text-[11px]">
                  <dt className="text-[var(--text-secondary)]">Proof ID</dt>
                  <dd className="text-[var(--text-primary)] break-all">{sealCert.proof_id}</dd>
                  <dt className="text-[var(--text-secondary)]">Sealed at</dt>
                  <dd className="text-[var(--text-primary)]">{formatUtcTimestamp(sealCert.sealed_at)}</dd>
                  <dt className="text-[var(--text-secondary)]">Filename</dt>
                  <dd className="text-[var(--text-primary)] break-all">{sealCert.filename}</dd>
                  <dt className="text-[var(--text-secondary)]">Size</dt>
                  <dd className="text-[var(--text-primary)]">{formatBytes(sealCert.size_bytes)}</dd>
                  <dt className="text-[var(--text-secondary)]">SHA-256</dt>
                  <dd className="min-w-0">
                    {renderHashButton("seal-recorded", sealCert.sha256)}
                  </dd>
                </dl>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: VERIFY */}
        <section
          aria-label="Verify a file against a proof certificate"
          className="border rounded-[4px] min-w-0 flex flex-col overflow-hidden"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between gap-2"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <div className="flex items-center gap-2">
              <IconCheck className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="font-mono-tech text-xs font-semibold tracking-wider uppercase text-[var(--text-primary)]">
                Verify
              </h2>
            </div>
            <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
              SERVER-CHECKED
            </span>
          </div>

          <div className="p-3.5 space-y-3 min-w-0 flex-1 flex flex-col">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Verify input 1: File */}
              <div className="space-y-1.5 min-w-0">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => verifyFileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      verifyFileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleSelectVerifyFile(e.dataTransfer.files[0] ?? null);
                  }}
                  className="border border-dashed rounded-[4px] min-h-[124px] p-4 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer hover:border-[var(--accent)]"
                  style={{
                    borderColor: verifyFileError
                      ? "var(--risk-high)"
                      : "var(--border-strong)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <input
                    ref={verifyFileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      handleSelectVerifyFile(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                  <IconFile className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <p className="text-[10px] font-mono-tech font-semibold uppercase text-[var(--text-muted)]">
                    1. File to verify
                  </p>
                  <p className="text-xs font-medium text-[var(--text-primary)] truncate max-w-full">
                    {verifyFile ? verifyFile.name : "Drop or choose file (max 50 MB)"}
                  </p>
                  <span
                    className="mt-0.5 px-2.5 py-0.5 border rounded-[3px] font-mono-tech text-[10px] font-semibold"
                    style={{
                      borderColor: "var(--border-strong)",
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {verifyFile ? "CHANGE" : "SELECT"}
                  </span>
                </div>

                {verifyFileError && (
                  <div
                    role="alert"
                    className="border rounded-[4px] px-2.5 py-1.5 flex items-start gap-2 text-xs"
                    style={{
                      borderColor: "var(--risk-high)",
                      backgroundColor: "var(--risk-high-soft)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <IconAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--risk-high)]" />
                    <span>{verifyFileError}</span>
                  </div>
                )}
              </div>

              {/* Verify input 2: Certificate JSON */}
              <div className="space-y-1.5 min-w-0">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => verifyCertInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      verifyCertInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleSelectCertFile(e.dataTransfer.files[0] ?? null);
                  }}
                  className="border border-dashed rounded-[4px] min-h-[124px] p-4 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer hover:border-[var(--accent)]"
                  style={{
                    borderColor: certError
                      ? "var(--risk-high)"
                      : "var(--border-strong)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <input
                    ref={verifyCertInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      void handleSelectCertFile(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                  <IconShield className="w-5 h-5 text-[var(--accent)] shrink-0" />
                  <p className="text-[10px] font-mono-tech font-semibold uppercase text-[var(--text-muted)]">
                    2. Proof certificate (.json)
                  </p>
                  <p className="text-xs font-medium text-[var(--text-primary)] truncate max-w-full">
                    {verifyCertFile
                      ? verifyCertFile.name
                      : "Drop or choose .glassbox-proof.json"}
                  </p>
                  <span
                    className="mt-0.5 px-2.5 py-0.5 border rounded-[3px] font-mono-tech text-[10px] font-semibold"
                    style={{
                      borderColor: "var(--border-strong)",
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {verifyCertFile ? "CHANGE" : "SELECT"}
                  </span>
                </div>

                {certError && (
                  <div
                    role="alert"
                    className="border rounded-[4px] px-2.5 py-1.5 flex items-start gap-2 text-xs"
                    style={{
                      borderColor: "var(--risk-high)",
                      backgroundColor: "var(--risk-high-soft)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <IconAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--risk-high)]" />
                    <span>{certError}</span>
                  </div>
                )}
              </div>
            </div>

            {!verifyResult &&
              !verifying &&
              !verifyError &&
              !verifyFileError &&
              !certError && (
                <div
                  className="border rounded-[4px] px-3.5 py-4 flex flex-col items-center justify-center text-center gap-1 flex-1 min-h-[96px]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Verification result
                  </span>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    No verification run yet
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Add a file and its proof certificate above, or click Try with sample.
                  </p>
                </div>
              )}

            {verifying && !verifyResult && (
              <div
                role="status"
                className="border rounded-[4px] px-3.5 py-4 text-center font-mono-tech text-xs text-[var(--text-secondary)]"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                }}
              >
                Checking local SHA-256 against server proof record...
              </div>
            )}

            {verifyFile && !verifyFileError && parsedCert && !certError && (
              <button
                type="button"
                onClick={() => {
                  void runVerify(verifyFile, parsedCert);
                }}
                disabled={verifying}
                className="w-full h-8 px-3 border rounded-[4px] font-mono-tech text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-primary)",
                }}
              >
                {verifying ? "VERIFYING AGAINST SERVER..." : "RE-VERIFY NOW"}
              </button>
            )}

            {verifyError && (
              <div
                role="alert"
                className="border rounded-[2px] px-3 py-2 flex items-start gap-2 text-xs"
                style={{
                  borderColor: "var(--risk-high)",
                  backgroundColor: "var(--risk-high-soft)",
                  color: "var(--text-primary)",
                }}
              >
                <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
                <span>{verifyError}</span>
              </div>
            )}

            {/* Addition #3: Edited certificate warning MUST appear ABOVE the verdict card */}
            {verifyResult && verifyResult.editedFields.length > 0 && (
              <div
                role="alert"
                className="border-2 rounded-[2px] p-3 space-y-1.5"
                style={{
                  borderColor: "var(--risk-high)",
                  backgroundColor: "var(--risk-high-soft)",
                }}
              >
                <div className="flex items-center gap-2">
                  <IconAlert className="w-4 h-4 shrink-0 text-[var(--risk-high)]" />
                  <span className="font-mono-tech text-xs font-semibold uppercase text-[var(--risk-high)]">
                    Certificate edited ({verifyResult.editedFields.length} difference{verifyResult.editedFields.length === 1 ? "" : "s"})
                  </span>
                </div>
                <p className="text-xs text-[var(--text-primary)]">
                  The uploaded certificate JSON does not match the authoritative record stored on the server.
                </p>
                <ul className="list-disc pl-5 space-y-0.5 font-mono-tech text-[11px] text-[var(--text-primary)]">
                  {verifyResult.editedFields.map((diff) => (
                    <li key={diff}>{diff}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Verdict card */}
            {verifyResult && activeVerdictStyle && (
              <div
                className="border rounded-[2px] p-3 space-y-2.5"
                style={{
                  borderColor: activeVerdictStyle.border,
                  backgroundColor: activeVerdictStyle.soft,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="font-mono-tech text-sm font-semibold tracking-wide"
                    style={{ color: activeVerdictStyle.text }}
                  >
                    {verifyResult.status}
                  </span>
                  {verifyResult.status === "HASH MATCH" &&
                    verifyResult.serverRecord && (
                      <span className="font-mono-tech text-[11px] text-[var(--text-primary)]">
                        Sealed: {formatUtcTimestamp(verifyResult.serverRecord.sealed_at)}
                      </span>
                    )}
                </div>

                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  {verifyResult.message}
                </p>

                {verifyResult.status === "HASH MATCH" &&
                  verifyResult.fileRenamed &&
                  verifyResult.serverRecord && (
                    <div
                      className="border rounded-[2px] px-2.5 py-1.5 font-mono-tech text-[11px] text-[var(--text-primary)]"
                      style={{
                        borderColor: "var(--border-strong)",
                        backgroundColor: "var(--bg-surface)",
                      }}
                    >
                      File renamed locally (sealed as {verifyResult.serverRecord.filename}). Byte contents match.
                    </div>
                  )}

                <dl
                  className="border-t pt-2 grid grid-cols-[118px_minmax(0,1fr)] gap-x-2 gap-y-1 font-mono-tech text-[11px]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <dt className="text-[var(--text-secondary)]">Proof ID</dt>
                  <dd className="text-[var(--text-primary)] break-all">
                    {verifyResult.certificate.proof_id}
                  </dd>
                  <dt className="text-[var(--text-secondary)]">Local SHA-256</dt>
                  <dd className="min-w-0">
                    {renderHashButton("verify-local", verifyResult.localSha256)}
                  </dd>
                  {verifyResult.serverRecord && (
                    <>
                      <dt className="text-[var(--text-secondary)]">Server SHA-256</dt>
                      <dd className="min-w-0">
                        {renderHashButton("verify-server", verifyResult.serverRecord.sha256)}
                      </dd>
                    </>
                  )}
                  <dt className="text-[var(--text-secondary)]">Cert SHA-256</dt>
                  <dd className="min-w-0">
                    {renderHashButton("verify-cert", verifyResult.certificate.sha256)}
                  </dd>
                  {verifyResult.serverRecord && (
                    <>
                      <dt className="text-[var(--text-secondary)]">Server filename</dt>
                      <dd className="text-[var(--text-primary)] break-all">
                        {verifyResult.serverRecord.filename}
                      </dd>
                      <dt className="text-[var(--text-secondary)]">Server size</dt>
                      <dd className="text-[var(--text-primary)]">
                        {formatBytes(verifyResult.serverRecord.size_bytes)}
                      </dd>
                      <dt className="text-[var(--text-secondary)]">Sealed findings</dt>
                      <dd className="text-[var(--text-primary)]">
                        {verifyResult.serverRecord.finding_counts
                          ? `${verifyResult.serverRecord.finding_counts.total} (${verifyResult.serverRecord.finding_counts.high}H / ${verifyResult.serverRecord.finding_counts.medium}M / ${verifyResult.serverRecord.finding_counts.low}L)`
                          : "Not scanned"}
                      </dd>
                    </>
                  )}
                </dl>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Three-step strip */}
      <div
        aria-label="How Seal and Verify works"
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
      >
        <div
          className="border rounded-[4px] px-3.5 py-2.5 space-y-0.5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            1. File is hashed on your device
          </p>
          <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
            Web Crypto computes SHA-256 in your browser; file bytes stay local.
          </p>
        </div>

        <div
          className="border rounded-[4px] px-3.5 py-2.5 space-y-0.5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            2. Hash is recorded with a Proof ID
          </p>
          <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
            Only the hash, filename, size, and optional scan counts are saved on the server.
          </p>
        </div>

        <div
          className="border rounded-[4px] px-3.5 py-2.5 space-y-0.5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            3. Verify compares the hashes
          </p>
          <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
            Your local file hash is checked against the authoritative server record.
          </p>
        </div>
      </div>
    </div>
  );
}
