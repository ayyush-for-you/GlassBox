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
import { IconAlert, IconCheck, IconDownload, IconFile, IconUpload } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";

interface SealAndVerifyProps {
  apiOnline: boolean | null;
  checkingHealth: boolean;
  onRetryHealth: () => void;
  onApiStatusChange: (online: boolean) => void;
}

const APERTURE_TICKS = Array.from({ length: 48 }, (_, i) => i * 7.5);
const HASH_PLACEHOLDER = "································································";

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
  const [sealDragging, setSealDragging] = useState(false);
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
  const [verifyFileDragging, setVerifyFileDragging] = useState(false);
  const [verifyCertDragging, setVerifyCertDragging] = useState(false);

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

  const verdictColor = verifyResult
    ? verifyResult.status === "HASH MATCH"
      ? "var(--tone-sage)"
      : verifyResult.status === "PROOF NOT FOUND"
        ? "var(--tone-amber)"
        : "var(--tone-coral)"
    : "var(--text-muted)";

  return (
    <div className="w-full max-w-[1020px] mx-auto min-w-0 flex-1 flex flex-col gap-7 py-3">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-display font-bold tracking-[-0.02em] leading-[1.04] text-[clamp(2.1rem,3.6vw,3rem)] text-[var(--text-primary)] m-0">
            Seal a file hash. Verify later.
          </h1>
          <p className="text-[14px] text-[var(--text-secondary)] leading-relaxed m-0">
            Files are hashed locally with Web Crypto SHA-256 and never uploaded. Only the hash, filename, size, and optional finding counts are recorded. Limit: 50 MB per file.
          </p>
        </div>

        <button
          type="button"
          disabled={runningSample || apiOnline === false}
          onClick={() => {
            void handleTryWithSample();
          }}
          className="gb-btn-ghost h-9 px-4 text-[12.5px] font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {runningSample ? "Running sample…" : "Try with sample"}
        </button>
      </div>

      {apiOnline === false && (
        <OfflineBanner onRetry={onRetryHealth} checking={checkingHealth} />
      )}

      {/* ONE unified matte smoked-glass instrument stage */}
      <div className="gb-unified-stage p-7 sm:px-10 sm:py-9 grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-12 items-start min-w-0">
        {/* LEFT: Single Glowing Circular Seal Wheel */}
        <section
          aria-label="Seal a file"
          className="flex flex-col items-center min-w-0"
        >
          <div className="w-full flex items-baseline gap-2.5 mb-5">
            <h2 className="font-display text-sm font-bold tracking-[0.14em] uppercase text-[var(--text-primary)] m-0">
              Seal
            </h2>
            <span className="text-[var(--text-muted)]" aria-hidden="true">&middot;</span>
            <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
              Local SHA-256
            </span>
          </div>

          <div
            role="button"
            tabIndex={0}
            data-dragging={sealDragging ? "true" : "false"}
            onClick={() => sealFileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                sealFileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!sealDragging) {
                setSealDragging(true);
              }
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setSealDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setSealDragging(false);
              void handleSelectSealFile(e.dataTransfer.files[0] ?? null);
            }}
            className="gb-aperture relative w-[274px] h-[274px] flex flex-col items-center justify-center text-center cursor-pointer select-none my-1"
          >
            {/* Soft radial halo behind the ring */}
            <div
              aria-hidden="true"
              className="absolute -inset-6 rounded-full pointer-events-none"
              style={{ background: "var(--seal-halo)" }}
            />

            <input
              ref={sealFileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                void handleSelectSealFile(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />

            <svg
              aria-hidden="true"
              viewBox="0 0 280 280"
              className="gb-aperture-ring-outer absolute inset-0 w-full h-full pointer-events-none"
            >
              <defs>
                <linearGradient id="gb-seal-arc" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" style={{ stopColor: "var(--seal-arc-start)", stopOpacity: 0.95 }} />
                  <stop offset="55%" style={{ stopColor: "var(--seal-arc-mid)", stopOpacity: 0.55 }} />
                  <stop offset="100%" style={{ stopColor: "var(--seal-arc-start)", stopOpacity: 0 }} />
                </linearGradient>
                <radialGradient id="gb-seal-light-disc" cx="50%" cy="45%" r="55%">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="100%" stopColor="#F1F5F9" />
                </radialGradient>
              </defs>

              <circle
                cx="140"
                cy="140"
                r="130"
                fill="none"
                style={{ stroke: "var(--seal-outer-ring)" }}
                strokeWidth="1"
              />

              {APERTURE_TICKS.map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const major = deg % 90 === 0;
                const mid = deg % 30 === 0;
                const r1 = major ? 116 : mid ? 120 : 124;
                const r2 = 130;
                return (
                  <line
                    key={deg}
                    x1={140 + Math.cos(rad) * r1}
                    y1={140 + Math.sin(rad) * r1}
                    x2={140 + Math.cos(rad) * r2}
                    y2={140 + Math.sin(rad) * r2}
                    style={{
                      stroke:
                        sealDragging || sealCert
                          ? "var(--seal-tick-active)"
                          : major
                            ? "var(--seal-tick-major)"
                            : mid
                              ? "var(--seal-tick-mid)"
                              : "var(--seal-tick-minor)",
                    }}
                    strokeWidth={major ? "1.6" : "0.85"}
                  />
                );
              })}

              <g className="gb-orbital-spin">
                <circle
                  cx="140"
                  cy="140"
                  r="130"
                  fill="none"
                  stroke="url(#gb-seal-arc)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeDasharray="190 640"
                />
              </g>

              <circle
                cx="140"
                cy="140"
                r="102"
                style={{
                  fill: sealDragging ? "var(--seal-disc-fill-drag)" : "var(--seal-disc-fill)",
                  filter: "var(--seal-disc-shadow)",
                }}
              />

              <g className="gb-orbital-spin-rev">
                <circle
                  cx="140"
                  cy="140"
                  r="102"
                  fill="none"
                  style={{
                    stroke: sealCert ? "var(--seal-inner-stroke-active)" : "var(--seal-inner-stroke)",
                  }}
                  strokeWidth="1"
                  strokeDasharray="6 10"
                />
              </g>
            </svg>

            <div className="relative z-10 px-10 flex flex-col items-center gap-1.5">
              {sealCert ? (
                <IconCheck className="w-5 h-5 mb-0.5" style={{ color: "var(--seal-icon-done)" }} />
              ) : sealFile ? (
                <IconFile className="w-5 h-5 mb-0.5" style={{ color: "var(--seal-icon)" }} />
              ) : (
                <IconUpload className="w-5 h-5 mb-0.5" style={{ color: "var(--seal-icon)" }} />
              )}

              {sealFile ? (
                <p className="text-[12.5px] font-medium text-[var(--text-primary)] leading-snug m-0 break-all max-w-[148px]">
                  {sealFile.name}
                </p>
              ) : (
                <p className="text-[13.5px] font-medium text-[var(--text-primary)] leading-[1.3] m-0">
                  Drop any file
                  <br />
                  to seal
                </p>
              )}

              <span className="font-mono-tech text-[10.5px] text-[var(--text-secondary)] mt-0.5">
                {hashingSeal
                  ? "Hashing…"
                  : sealFile
                    ? formatBytes(sealFile.size)
                    : "Max 50 MB"}
              </span>
            </div>
          </div>

          {sealError && (
            <div
              role="alert"
              className="mt-5 w-full max-w-[440px] rounded-[8px] px-3.5 py-2.5 flex items-start gap-2 text-xs"
              style={{
                backgroundColor: "var(--risk-high-soft)",
                color: "var(--text-primary)",
              }}
            >
              <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
              <span>{sealError}</span>
            </div>
          )}

          {sealHash && (
            <div className="mt-6 w-full max-w-[460px] space-y-4">
              <div className="space-y-1.5 bg-transparent border-0 shadow-none">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">Computed local SHA-256</span>
                  <button
                    type="button"
                    data-copy-hash="seal-local"
                    data-copy-status={hashCopyStates["seal-local"] ?? "idle"}
                    onClick={() => {
                      void handleCopyHash("seal-local", sealHash);
                    }}
                    className="font-mono-tech text-[10.5px] bg-transparent border-0 p-0 cursor-pointer hover:underline"
                    style={{
                      color:
                        hashCopyStates["seal-local"] === "copied"
                          ? "var(--emerald)"
                          : "var(--cyan)",
                    }}
                  >
                    {hashCopyStates["seal-local"] === "copied" ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="font-mono-tech text-[11.5px] leading-relaxed text-[var(--text-primary)] break-all m-0">
                  {sealHash}
                </p>
              </div>

              {!sealCert && (
                <button
                  type="button"
                  onClick={() => {
                    void handleCreateSeal();
                  }}
                  disabled={sealing || apiOnline === false}
                  className="gb-btn-primary w-full h-10 px-5 text-[13px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <IconDownload className="w-3.5 h-3.5" />
                  <span>{sealing ? "Saving proof…" : "Seal & download certificate"}</span>
                </button>
              )}
            </div>
          )}

          {sealCert && (
            <div className="mt-4 w-full max-w-[460px] bg-transparent border-0 shadow-none space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold" style={{ color: "var(--tone-sage)" }}>
                  Seal recorded on ledger
                </span>
                <div className="flex items-center gap-3 text-[11.5px]">
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyProofId(sealCert.proof_id);
                    }}
                    className="bg-transparent border-0 p-0 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {proofIdCopyStatus === "copied" ? "Copied ID" : "Copy ID"}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadCertificateJson(sealCert)}
                    className="bg-transparent border-0 p-0 cursor-pointer text-[var(--cyan)] hover:underline"
                  >
                    Re-download
                  </button>
                </div>
              </div>

              <dl className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-3 gap-y-1.5 font-mono-tech text-[11px] m-0">
                <dt className="text-[var(--text-muted)]">Proof ID</dt>
                <dd className="text-[var(--text-primary)] break-all m-0">{sealCert.proof_id}</dd>
                <dt className="text-[var(--text-muted)]">Sealed</dt>
                <dd className="text-[var(--text-secondary)] m-0">{formatUtcTimestamp(sealCert.sealed_at)}</dd>
                <dt className="text-[var(--text-muted)]">Filename</dt>
                <dd className="text-[var(--text-secondary)] break-all m-0">{sealCert.filename}</dd>
              </dl>
            </div>
          )}
        </section>

        {/* RIGHT: Clean Verify Column */}
        <section
          aria-label="Verify a file against a proof certificate"
          className="flex flex-col gap-5 min-w-0"
        >
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display text-sm font-bold tracking-[0.14em] uppercase text-[var(--text-primary)] m-0">
              Verify
            </h2>
            <span className="text-[var(--text-muted)]" aria-hidden="true">&middot;</span>
            <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
              Server-checked
            </span>
          </div>

          <div className="space-y-4">
            {/* Slot 01 */}
            <div
              data-dragging={verifyFileDragging ? "true" : "false"}
              onClick={() => verifyFileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                if (!verifyFileDragging) {
                  setVerifyFileDragging(true);
                }
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setVerifyFileDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setVerifyFileDragging(false);
                handleSelectVerifyFile(e.dataTransfer.files[0] ?? null);
              }}
              className="group bg-transparent border-0 shadow-none py-1 flex items-center justify-between gap-4 cursor-pointer"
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
              <div className="flex items-baseline gap-3 min-w-0">
                <span className="font-mono-tech text-[11px] text-[var(--text-muted)] shrink-0">
                  01
                </span>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-[var(--text-primary)] m-0">
                    File to verify
                  </p>
                  <p className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate m-0 mt-0.5">
                    {verifyFile
                      ? `${verifyFile.name} · ${formatBytes(verifyFile.size)}`
                      : "Drop or select file (max 50 MB)"}
                  </p>
                  {verifyFileError && (
                    <p className="text-[11.5px] m-0 mt-1" style={{ color: "var(--tone-coral)" }}>
                      {verifyFileError}
                    </p>
                  )}
                </div>
              </div>
              <span className="gb-subtle-chip px-3.5 py-1.5 text-[12px] font-medium shrink-0">
                {verifyFile ? "Change" : "Select"}
              </span>
            </div>

            {/* Slot 02 */}
            <div
              data-dragging={verifyCertDragging ? "true" : "false"}
              onClick={() => verifyCertInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                if (!verifyCertDragging) {
                  setVerifyCertDragging(true);
                }
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setVerifyCertDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setVerifyCertDragging(false);
                void handleSelectCertFile(e.dataTransfer.files[0] ?? null);
              }}
              className="group bg-transparent border-0 shadow-none py-1 flex items-center justify-between gap-4 cursor-pointer"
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
              <div className="flex items-baseline gap-3 min-w-0">
                <span className="font-mono-tech text-[11px] text-[var(--text-muted)] shrink-0">
                  02
                </span>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-[var(--text-primary)] m-0">
                    Proof certificate (.json)
                  </p>
                  <p className="font-mono-tech text-[11px] text-[var(--text-secondary)] truncate m-0 mt-0.5">
                    {verifyCertFile
                      ? verifyCertFile.name
                      : "Drop or select .glassbox-proof.json"}
                  </p>
                  {certError && (
                    <p className="text-[11.5px] m-0 mt-1" style={{ color: "var(--tone-coral)" }}>
                      {certError}
                    </p>
                  )}
                </div>
              </div>
              <span className="gb-subtle-chip px-3.5 py-1.5 text-[12px] font-medium shrink-0">
                {verifyCertFile ? "Change" : "Select"}
              </span>
            </div>
          </div>

          {verifyError && (
            <div
              role="alert"
              className="rounded-[8px] px-3.5 py-2.5 flex items-start gap-2 text-xs"
              style={{
                backgroundColor: "var(--risk-high-soft)",
                color: "var(--text-primary)",
              }}
            >
              <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
              <span>{verifyError}</span>
            </div>
          )}

          {verifyResult && verifyResult.editedFields.length > 0 && (
            <div
              role="alert"
              className="gb-zone-danger rounded-[10px] p-4 space-y-1.5"
            >
              <p className="text-[12.5px] font-semibold m-0" style={{ color: "var(--risk-high)" }}>
                Certificate edited ({verifyResult.editedFields.length}{" "}
                {verifyResult.editedFields.length === 1 ? "difference" : "differences"})
              </p>
              <ul className="list-disc pl-4 space-y-0.5 font-mono-tech text-[11px] text-[var(--text-primary)] m-0">
                {verifyResult.editedFields.map((diff) => (
                  <li key={diff}>{diff}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Hash comparison readout directly beneath */}
          <div className="mt-2 bg-transparent border-0 shadow-none space-y-3.5">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className="font-display text-sm font-bold tracking-wider uppercase"
                style={{ color: verdictColor }}
              >
                {verifying
                  ? "Checking ledger…"
                  : verifyResult
                    ? verifyResult.status
                    : "Awaiting files"}
              </span>
              {verifyResult?.status === "HASH MATCH" && verifyResult.serverRecord && (
                <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  {formatUtcTimestamp(verifyResult.serverRecord.sealed_at)}
                </span>
              )}
              {verifyFile && !verifyFileError && parsedCert && !certError && (
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => {
                    void runVerify(verifyFile, parsedCert);
                  }}
                  className="text-[11.5px] text-[var(--cyan)] hover:underline bg-transparent border-0 p-0 cursor-pointer disabled:opacity-50"
                >
                  Re-verify
                </button>
              )}
            </div>

            {verifyResult && (
              <p className="text-[13px] leading-relaxed text-[var(--text-secondary)] m-0">
                {verifyResult.message}
              </p>
            )}

            {verifyResult?.status === "HASH MATCH" &&
              verifyResult.fileRenamed &&
              verifyResult.serverRecord && (
                <p className="font-mono-tech text-[11px] m-0 text-[var(--cyan)]">
                  Renamed locally (sealed as {verifyResult.serverRecord.filename}). Byte contents match.
                </p>
              )}

            <div className="space-y-3.5 font-mono-tech">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                  <span>Local SHA-256</span>
                  {verifyResult && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopyHash("verify-local", verifyResult.localSha256);
                      }}
                      className="bg-transparent border-0 p-0 cursor-pointer text-[10.5px] text-[var(--cyan)] hover:underline"
                    >
                      {hashCopyStates["verify-local"] === "copied" ? "Copied" : "Copy"}
                    </button>
                  )}
                </div>
                <p
                  className="text-[11.5px] leading-relaxed break-all m-0"
                  style={{
                    color: verifyResult ? "var(--text-primary)" : "var(--text-muted)",
                  }}
                >
                  {verifyResult ? verifyResult.localSha256 : HASH_PLACEHOLDER}
                </p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                  <span>Server Ledger</span>
                  {verifyResult?.serverRecord && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleCopyHash("verify-server", verifyResult.serverRecord!.sha256);
                      }}
                      className="bg-transparent border-0 p-0 cursor-pointer text-[10.5px] text-[var(--cyan)] hover:underline"
                    >
                      {hashCopyStates["verify-server"] === "copied" ? "Copied" : "Copy"}
                    </button>
                  )}
                </div>
                <p
                  className="text-[11.5px] leading-relaxed break-all m-0"
                  style={{
                    color: verifyResult
                      ? verifyResult.status === "HASH MATCH"
                        ? "var(--tone-sage)"
                        : verifyResult.status === "PROOF NOT FOUND"
                          ? "var(--tone-amber)"
                          : "var(--tone-coral)"
                      : "var(--text-muted)",
                  }}
                >
                  {verifyResult?.serverRecord
                    ? verifyResult.serverRecord.sha256
                    : verifyResult
                      ? verifyResult.certificate.sha256
                      : HASH_PLACEHOLDER}
                </p>
              </div>

              {verifyResult?.serverRecord && (
                <div className="pt-1 grid grid-cols-2 sm:grid-cols-3 gap-3 text-[11px]">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Filename</div>
                    <div className="text-[var(--text-primary)] truncate mt-0.5">
                      {verifyResult.serverRecord.filename}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Size</div>
                    <div className="text-[var(--text-primary)] mt-0.5">
                      {formatBytes(verifyResult.serverRecord.size_bytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Findings</div>
                    <div className="text-[var(--text-primary)] mt-0.5">
                      {verifyResult.serverRecord.finding_counts
                        ? `${verifyResult.serverRecord.finding_counts.total} total`
                        : "Not scanned"}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom 3 steps aligned cleanly to the 1020px container width */}
      <div
        aria-label="How Seal and Verify works"
        className="pt-1 grid grid-cols-1 md:grid-cols-3 gap-8 min-w-0"
      >
        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tech text-[12px] font-semibold text-[var(--text-secondary)]">
              01
            </span>
            <p className="font-display text-[13px] font-bold tracking-wide text-[var(--text-primary)] m-0">
              File is hashed on your device
            </p>
          </div>
          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)] m-0 pl-7">
            Web Crypto computes SHA-256 in your browser; raw file bytes stay local.
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tech text-[12px] font-semibold text-[var(--text-secondary)]">
              02
            </span>
            <p className="font-display text-[13px] font-bold tracking-wide text-[var(--text-primary)] m-0">
              Hash is recorded with a Proof ID
            </p>
          </div>
          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)] m-0 pl-7">
            Only the digest, filename, size, and optional scan counts are saved.
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tech text-[12px] font-semibold text-[var(--text-secondary)]">
              03
            </span>
            <p className="font-display text-[13px] font-bold tracking-wide text-[var(--text-primary)] m-0">
              Verify compares the hashes
            </p>
          </div>
          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)] m-0 pl-7">
            Your local file hash is checked against the authoritative server record.
          </p>
        </div>
      </div>
    </div>
  );
}
