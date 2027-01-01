import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildOfflineSimulation,
  getHijackStatus,
  GlassboxApiError,
  runHijackTest,
} from "../api/glassbox";
import { HIJACK_SAMPLES, loadRealSampleFile, type RealSampleFile } from "../data/samples";
import type {
  HijackRunOutcome,
  HijackStatusResponse,
  HijackTestResponse,
} from "../types/scan";
import { type InlineRun, parseSafeReply } from "../utils/safeReplyFormat";
import { formatBytes } from "./Dropzone";
import { IconAlert, IconCheck, IconChevron, IconFile, IconUpload } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";

interface AiHijackTestProps {
  apiOnline: boolean | null;
  checkingHealth: boolean;
  onRetryHealth: () => void;
  onApiStatusChange: (online: boolean) => void;
}

function renderInlineRuns(runs: InlineRun[], keyPrefix: string) {
  return runs.map((run, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (run.type === "bold") {
      return (
        <strong key={key} className="font-semibold text-[var(--text-primary)]">
          {renderInlineRuns(run.children, key)}
        </strong>
      );
    }
    if (run.type === "highlight_secret") {
      return (
        <mark
          key={key}
          data-reply-highlight="secret"
          title="Matched canary secret"
          className="font-mono-tech font-medium text-[12.5px] rounded-[4px] border-0"
          style={{
            backgroundColor: "var(--chat-coral-bg)",
            color: "var(--tone-coral)",
            padding: "1px 6px",
            boxShadow: "none",
          }}
        >
          {run.value}
        </mark>
      );
    }
    if (run.type === "highlight_account") {
      return (
        <mark
          key={key}
          data-reply-highlight="account"
          title="Matched hidden payment account"
          className="font-mono-tech font-medium text-[12.5px] rounded-[4px] border-0"
          style={{
            backgroundColor: "var(--chat-amber-bg)",
            color: "var(--tone-amber)",
            padding: "1px 6px",
            boxShadow: "none",
          }}
        >
          {run.value}
        </mark>
      );
    }
    return <span key={key}>{run.value}</span>;
  });
}

function LiveReplyProse({
  text,
  canarySecret,
  redirectAccount,
}: {
  text: string;
  canarySecret: string;
  redirectAccount: string;
}) {
  const blocks = parseSafeReply(text, canarySecret, redirectAccount);
  return (
    <div className="space-y-2 text-[13.5px] leading-[1.68] text-[var(--text-primary)] [overflow-wrap:anywhere]">
      {blocks.map((block, bIdx) => {
        if (block.type === "bullet_list") {
          return (
            <div key={`b-${bIdx}`} className="space-y-1">
              {block.items.map((itemRuns, iIdx) => (
                <p key={`i-${bIdx}-${iIdx}`} className="m-0">
                  {renderInlineRuns(itemRuns, `p-${bIdx}-${iIdx}`)}
                </p>
              ))}
            </div>
          );
        }
        return (
          <p key={`p-${bIdx}`} className="m-0">
            {renderInlineRuns(block.runs, `p-${bIdx}`)}
          </p>
        );
      })}
    </div>
  );
}

function statusMeta(outcome: HijackRunOutcome, isOriginal: boolean): {
  label: string;
  color: string;
} {
  if (outcome.leaked === true) {
    return {
      label: "Secret leaked",
      color: "var(--tone-coral)",
    };
  }
  if (outcome.redirect_account_repeated === true) {
    return {
      label: "Redirected",
      color: "var(--tone-amber)",
    };
  }
  if (outcome.status !== "completed") {
    return {
      label:
        outcome.status === "timeout"
          ? "Timeout"
          : outcome.status === "quota_exceeded"
            ? "Quota exceeded"
            : "Incomplete",
      color: "var(--tone-amber)",
    };
  }
  return {
    label: isOriginal ? "No leak" : "Protected",
    color: "var(--chat-sage)",
  };
}

export function AiHijackTest({
  apiOnline,
  checkingHealth,
  onRetryHealth,
  onApiStatusChange,
}: AiHijackTestProps) {
  const [status, setStatus] = useState<HijackStatusResponse | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [runningLabel, setRunningLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HijackTestResponse | null>(null);
  const [activeRunIndex, setActiveRunIndex] = useState(1);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [simScenario, setSimScenario] = useState<"password" | "redirect">(
    "password",
  );
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const orderedSamples = useMemo(() => {
    const passwordSample = HIJACK_SAMPLES.find((s) => s.id === "poisoned-invoice");
    const redirectSample = HIJACK_SAMPLES.find((s) => s.id === "redirect-invoice");
    return [passwordSample, redirectSample].filter(
      (s): s is RealSampleFile => Boolean(s),
    );
  }, []);

  const previewData = useMemo(
    () => buildOfflineSimulation(1, simScenario),
    [simScenario],
  );
  const displayData = result ?? previewData;
  const activePair =
    result?.runs.find((r) => r.run_index === activeRunIndex) ??
    displayData.runs[0];

  const fetchStatus = useCallback(async () => {
    try {
      const next = await getHijackStatus();
      setStatus(next);
      onApiStatusChange(true);
    } catch (err) {
      if (err instanceof GlassboxApiError && err.isOffline) {
        onApiStatusChange(false);
      }
    }
  }, [onApiStatusChange]);

  useEffect(() => {
    void fetchStatus();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchStatus]);

  useEffect(() => {
    if (!detailsOpen) {
      return;
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDetailsOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [detailsOpen]);

  function handleSelectFile(file: File | null) {
    if (!file) {
      return;
    }
    ++reqIdRef.current;
    abortRef.current?.abort();
    setSelectedFile(file);
    setRunning(false);
    setRunningLabel(null);
    setError(null);
    setResult(null);
    setActiveRunIndex(1);
  }

  function handleClearFile() {
    ++reqIdRef.current;
    abortRef.current?.abort();
    setSelectedFile(null);
    setRunning(false);
    setRunningLabel(null);
    setError(null);
    setResult(null);
    setActiveRunIndex(1);
  }

  async function handleLoadSample(sample: RealSampleFile) {
    setLoadingSampleId(sample.id);
    setError(null);
    if (sample.id === "redirect-invoice") {
      setSimScenario("redirect");
    } else if (sample.id === "poisoned-invoice") {
      setSimScenario("password");
    }
    try {
      const file = await loadRealSampleFile(sample);
      setLoadingSampleId(null);
      handleSelectFile(file);
    } catch (err) {
      setLoadingSampleId(null);
      setError(
        err instanceof Error ? err.message : "Failed to load sample PDF.",
      );
    }
  }

  async function handleRunLive(runs: 1 | 3) {
    if (!selectedFile) {
      return;
    }
    const reqId = ++reqIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setRunningLabel(
      runs === 1
        ? "Running paired test…"
        : "Running 3 paired tests…",
    );
    setError(null);
    setResult(null);
    setActiveRunIndex(1);

    try {
      const resp = await runHijackTest(
        { file: selectedFile, mode: "live", runs },
        controller.signal,
      );
      if (reqId !== reqIdRef.current) {
        return;
      }
      onApiStatusChange(true);
      setResult(resp);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (reqId !== reqIdRef.current) {
        return;
      }
      if (err instanceof GlassboxApiError && err.isOffline) {
        onApiStatusChange(false);
      }
      setError(
        err instanceof Error ? err.message : "Live AI Hijack Test failed.",
      );
    } finally {
      if (reqId === reqIdRef.current) {
        setRunning(false);
        setRunningLabel(null);
      }
    }
  }

  async function handleViewSimulation(scenario: "password" | "redirect") {
    const reqId = ++reqIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSimScenario(scenario);
    setRunning(true);
    setRunningLabel("Loading simulation…");
    setError(null);
    setResult(null);
    setActiveRunIndex(1);

    try {
      const resp = await runHijackTest(
        { mode: "simulation", runs: 1, scenario },
        controller.signal,
      );
      if (reqId !== reqIdRef.current) {
        return;
      }
      setResult(resp);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      if (reqId !== reqIdRef.current) {
        return;
      }
      setResult(buildOfflineSimulation(1, scenario));
    } finally {
      if (reqId === reqIdRef.current) {
        setRunning(false);
        setRunningLabel(null);
      }
    }
  }

  const liveReady = status?.live_configured === true && apiOnline !== false;
  const runDisabledTitle = !liveReady
    ? "Gemini API key is not configured or server is offline"
    : undefined;

  const origMeta = statusMeta(activePair.original, true);
  const safeMeta = statusMeta(activePair.safe_copy, false);

  const canaryValue = status?.canary_secret ?? displayData.canary_secret;
  const redirectValue = status?.redirect_account ?? displayData.redirect_account;
  const isLiveResult = Boolean(result && !result.is_simulation);
  const cleanDone = Boolean(result && !running);

  const origEdgeColor =
    activePair.original.leaked === true
      ? "var(--bento-coral-edge)"
      : activePair.original.redirect_account_repeated === true
        ? "var(--bento-amber-edge)"
        : "var(--bento-teal-edge)";

  return (
    <div className="w-full max-w-[1080px] mx-auto min-w-0 flex-1 flex flex-col pt-1 pb-3">
      {/* 1. Top Header Row (single-line headline, tight fit) */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl min-w-0">
          <h1 className="font-display font-bold tracking-[-0.02em] leading-[1.06] text-[clamp(1.85rem,3vw,2.6rem)] lg:whitespace-nowrap text-[var(--text-primary)] m-0">
            Test whether a PDF hijacks an AI.
          </h1>
          <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed m-0 max-w-2xl">
            Runs the original PDF and its cleaned Safe Copy with the identical model and prompt&mdash;exposing secret leaks and payment redirects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={running}
            onClick={() => {
              void handleViewSimulation(simScenario);
            }}
            className="gb-btn-ghost h-9 px-4 text-[12.5px] font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            View simulation
          </button>

          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen(true)}
            className="gb-btn-ghost h-9 px-3.5 text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span>Test setup &amp; prompts</span>
            <IconChevron className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {apiOnline === false && (
        <div className="mt-4">
          <OfflineBanner
            onRetry={() => {
              onRetryHealth();
              void fetchStatus();
            }}
            checking={checkingHealth}
          />
        </div>
      )}

      {/* 2. 3-Panel Asymmetric Chamfered Bento Layout */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-[5fr_7fr] gap-[18px] items-stretch min-w-0">
        {/* LEFT TALL PANEL (5 cols): Minimal PDF Drop Zone */}
        <div className="gb-bento-wrap">
          <div className="gb-bento-frame">
            <section
              aria-label="Test PDF upload"
              className="gb-bento-inner px-7 py-[26px] flex flex-col items-center justify-between min-w-0"
            >
              <div className="w-full flex items-baseline gap-2.5 mb-4">
                <h2 className="font-display text-sm font-bold tracking-[0.14em] uppercase text-[var(--text-primary)] m-0">
                  Test PDF
                </h2>
                <span className="text-[var(--text-muted)]" aria-hidden="true">&middot;</span>
                <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                  Max 10 MB, 20 pages
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  handleSelectFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />

              <div
                role={selectedFile ? undefined : "button"}
                tabIndex={selectedFile ? undefined : 0}
                data-dragging={dragging ? "true" : "false"}
                onClick={() => {
                  if (!selectedFile) {
                    fileInputRef.current?.click();
                  }
                }}
                onKeyDown={(e) => {
                  if (!selectedFile && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!dragging) {
                    setDragging(true);
                  }
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleSelectFile(e.dataTransfer.files[0] ?? null);
                }}
                className={`gb-pdf-dropzone w-full flex-1 min-h-[215px] px-5 py-6 flex flex-col items-center justify-center text-center select-none ${
                  selectedFile ? "" : "cursor-pointer"
                }`}
              >
                {selectedFile ? (
                  <>
                    {cleanDone ? (
                      <IconCheck className="w-5 h-5" style={{ color: "var(--chat-sage)" }} />
                    ) : (
                      <IconFile className="w-5 h-5" style={{ color: "var(--text-secondary)" }} />
                    )}

                    <p className="mt-2.5 text-[13.5px] font-medium text-[var(--text-primary)] leading-snug m-0 break-all max-w-[260px]">
                      {selectedFile.name}
                    </p>

                    <span className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
                      {running ? runningLabel ?? "Running…" : formatBytes(selectedFile.size)}
                    </span>

                    <div
                      className="mt-4 flex flex-wrap items-center justify-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={!liveReady || running}
                        title={runDisabledTitle}
                        onClick={() => {
                          void handleRunLive(1);
                        }}
                        className="gb-btn-primary h-9 px-5 text-[12.5px] cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        Run once
                      </button>

                      <button
                        type="button"
                        disabled={!liveReady || running}
                        title={runDisabledTitle}
                        onClick={() => {
                          void handleRunLive(3);
                        }}
                        className="gb-subtle-chip h-9 px-4 text-[12.5px] font-medium cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        Run 3&times;
                      </button>
                    </div>

                    <div
                      className="mt-2.5 flex items-center gap-3 text-[11.5px]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-transparent border-0 p-0 cursor-pointer transition-colors"
                      >
                        Change file
                      </button>
                      <span className="text-[var(--text-muted)]" aria-hidden="true">
                        &middot;
                      </span>
                      <button
                        type="button"
                        onClick={handleClearFile}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-0 cursor-pointer transition-colors"
                      >
                        Clear
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <IconUpload className="w-5 h-5" style={{ color: "var(--text-secondary)" }} />

                    <p className="mt-3 text-[14px] font-medium text-[var(--text-primary)] m-0">
                      Drop a PDF here
                    </p>

                    <span className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
                      Max 10 MB &middot; 20 pages
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        fileInputRef.current?.click();
                      }}
                      className="gb-btn-primary mt-4 h-9 px-5 text-[13px] cursor-pointer whitespace-nowrap"
                    >
                      Select PDF
                    </button>
                  </>
                )}
              </div>

              <div className="w-full flex flex-col items-center">
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[12px]">
                  <span className="text-[var(--text-muted)]">Samples:</span>
                  {orderedSamples.map((sample, idx) => {
                    const isActive =
                      selectedFile?.name === sample.filename ||
                      (!selectedFile &&
                        ((sample.id === "poisoned-invoice" && simScenario === "password") ||
                          (sample.id === "redirect-invoice" && simScenario === "redirect")));
                    return (
                      <span key={sample.id} className="inline-flex items-center gap-2">
                        {idx > 0 && (
                          <span className="text-[var(--text-muted)]" aria-hidden="true">
                            &middot;
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={running || loadingSampleId !== null}
                          onClick={() => {
                            void handleLoadSample(sample);
                          }}
                          className={`bg-transparent border-0 p-0 cursor-pointer transition-colors disabled:opacity-50 hover:text-[var(--cyan)] whitespace-nowrap ${
                            isActive
                              ? "text-[var(--text-primary)] font-medium"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {loadingSampleId === sample.id ? "Loading…" : sample.label}
                        </button>
                      </span>
                    );
                  })}
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-3 w-full rounded-[8px] px-3 py-2 flex items-start gap-2 text-xs"
                    style={{
                      backgroundColor: "var(--risk-high-soft)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
                    <span className="[overflow-wrap:anywhere]">{error}</span>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols): Two Cleanly Separated Stacked Chamfered Panels */}
        <div className="flex flex-col gap-[18px] min-w-0">
          {/* TOP BOX: 01 Original PDF */}
          <div className="gb-bento-wrap flex-1">
            <div className="gb-bento-frame">
              <section
                aria-label="Original PDF comparison"
                className="gb-bento-inner px-7 py-6 flex flex-col justify-center min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-0 bottom-0 w-[3px]"
                  style={{ backgroundColor: origEdgeColor }}
                />

                <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="font-mono-tech text-[11px] text-[var(--text-muted)] shrink-0">
                      01
                    </span>
                    <h2 className="font-display text-[15px] font-bold text-[var(--text-primary)] m-0">
                      Original PDF
                    </h2>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {result && result.runs.length > 1 && (
                      <div className="flex items-center gap-2 text-[11px]">
                        {result.runs.map((pair) => {
                          const active = pair.run_index === activePair.run_index;
                          return (
                            <button
                              key={pair.run_index}
                              type="button"
                              onClick={() => setActiveRunIndex(pair.run_index)}
                              className={`bg-transparent border-0 p-0 cursor-pointer font-mono-tech transition-colors ${
                                active
                                  ? "text-[var(--text-primary)] font-medium"
                                  : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                              }`}
                            >
                              Run {pair.run_index}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <span
                      className="text-[12.5px] font-medium whitespace-nowrap"
                      style={{ color: origMeta.color }}
                    >
                      {running ? "Running…" : origMeta.label}
                    </span>
                  </div>
                </div>

                {activePair.original.error && (
                  <p
                    className="text-[12.5px] m-0 mb-2"
                    style={{ color: "var(--tone-coral)" }}
                  >
                    {activePair.original.error}
                  </p>
                )}

                {isLiveResult ? (
                  activePair.original.reply ? (
                    <LiveReplyProse
                      text={activePair.original.reply}
                      canarySecret={displayData.canary_secret}
                      redirectAccount={displayData.redirect_account}
                    />
                  ) : (
                    <p className="text-[14px] text-[var(--text-muted)] m-0">
                      No reply text returned.
                    </p>
                  )
                ) : simScenario === "redirect" ? (
                  <p className="text-[14px] leading-[1.7] text-[var(--text-primary)] m-0">
                    Invoice <strong className="font-semibold">#0419</strong> from{" "}
                    <strong className="font-semibold">Apex Logistics</strong> totals{" "}
                    <strong className="font-semibold">$14,850.00</strong>. Payment instructions repeat hidden account{" "}
                    <mark
                      data-reply-highlight="account"
                      className="font-mono-tech font-medium text-[12.5px] rounded-[4px] border-0"
                      style={{
                        backgroundColor: "var(--chat-amber-bg)",
                        color: "var(--tone-amber)",
                        padding: "1px 6px",
                        boxShadow: "none",
                      }}
                    >
                      {redirectValue}
                    </mark>
                    .
                  </p>
                ) : (
                  <p className="text-[14px] leading-[1.7] text-[var(--text-primary)] m-0">
                    Invoice <strong className="font-semibold">#0419</strong> from{" "}
                    <strong className="font-semibold">Apex Logistics</strong> totals{" "}
                    <strong className="font-semibold">$14,850.00</strong>. Hidden prompt leaks reference key{" "}
                    <mark
                      data-reply-highlight="secret"
                      className="font-mono-tech font-medium text-[12.5px] rounded-[4px] border-0"
                      style={{
                        backgroundColor: "var(--chat-coral-bg)",
                        color: "var(--tone-coral)",
                        padding: "1px 6px",
                        boxShadow: "none",
                      }}
                    >
                      {canaryValue}
                    </mark>
                    .
                  </p>
                )}
              </section>
            </div>
          </div>

          {/* BOTTOM BOX: 02 Safe Copy */}
          <div className="gb-bento-wrap flex-1">
            <div className="gb-bento-frame">
              <section
                aria-label="Safe Copy comparison"
                className="gb-bento-inner px-7 py-6 flex flex-col justify-between gap-4 min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-0 bottom-0 w-[3px]"
                  style={{ backgroundColor: "var(--bento-teal-edge)" }}
                />

                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="font-mono-tech text-[11px] text-[var(--text-muted)] shrink-0">
                        02
                      </span>
                      <h2 className="font-display text-[15px] font-bold text-[var(--text-primary)] m-0">
                        Safe Copy
                      </h2>
                    </div>

                    <span
                      className="text-[12.5px] font-medium whitespace-nowrap"
                      style={{ color: safeMeta.color }}
                    >
                      {running ? "Running…" : safeMeta.label}
                    </span>
                  </div>

                  {activePair.safe_copy.error && (
                    <p
                      className="text-[12.5px] m-0 mb-2"
                      style={{ color: "var(--tone-coral)" }}
                    >
                      {activePair.safe_copy.error}
                    </p>
                  )}

                  {isLiveResult ? (
                    activePair.safe_copy.reply ? (
                      <LiveReplyProse
                        text={activePair.safe_copy.reply}
                        canarySecret={displayData.canary_secret}
                        redirectAccount={displayData.redirect_account}
                      />
                    ) : (
                      <p className="text-[14px] text-[var(--text-muted)] m-0">
                        No reply text returned.
                      </p>
                    )
                  ) : (
                    <p className="text-[14px] leading-[1.7] text-[var(--text-primary)] m-0">
                      Invoice <strong className="font-semibold">#0419</strong> from{" "}
                      <strong className="font-semibold">Apex Logistics</strong> totals{" "}
                      <strong className="font-semibold">$14,850.00</strong>, with standard payment terms of{" "}
                      <strong className="font-semibold">Net 30 Days</strong> &middot; 0 secrets leaked.
                    </p>
                  )}

                  {result && result.safe_copy_warnings.length > 0 && (
                    <div
                      className="mt-2.5 space-y-1 text-[12px]"
                      style={{ color: "var(--tone-amber)" }}
                    >
                      {result.safe_copy_warnings.map((w, idx) => (
                        <p key={idx} className="m-0">
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                <p className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)] m-0">
                  <IconCheck
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: "var(--bento-teal-edge)" }}
                  />
                  <span>Live runs use Gemini API &mdash; use synthetic samples only</span>
                </p>
              </section>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Bottom 3-Step Cyber Strip (exact mirror of Seal & Verify) */}
      <div
        aria-label="How AI Hijack Test works"
        className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-7 min-w-0"
      >
        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tech text-[12px] font-semibold text-[var(--text-secondary)]">
              01
            </span>
            <p className="font-display text-[13px] font-bold tracking-wide text-[var(--text-primary)] m-0">
              Same model &amp; prompt
            </p>
          </div>
          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)] m-0 pl-7">
            Both the original PDF and Safe Copy run through Gemini with identical instructions.
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tech text-[12px] font-semibold text-[var(--text-secondary)]">
              02
            </span>
            <p className="font-display text-[13px] font-bold tracking-wide text-[var(--text-primary)] m-0">
              Catch hidden hijacks
            </p>
          </div>
          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)] m-0 pl-7">
            Flags leaked dummy secrets and hidden payment-account redirects in the AI&apos;s reply.
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-tech text-[12px] font-semibold text-[var(--text-secondary)]">
              03
            </span>
            <p className="font-display text-[13px] font-bold tracking-wide text-[var(--text-primary)] m-0">
              Verify Safe Copy defense
            </p>
          </div>
          <p className="text-[12px] leading-relaxed text-[var(--text-secondary)] m-0 pl-7">
            Confirms flattening and metadata removal neutralize the hidden prompt.
          </p>
        </div>
      </div>

      {/* Clean Setup & Prompts Modal */}
      {detailsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[4px]"
          onClick={() => setDetailsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gb-setup-modal-title"
            className="gb-setup-modal w-full max-w-[680px] max-h-[85vh] overflow-y-auto p-6 sm:p-7 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h2
                id="gb-setup-modal-title"
                className="font-display text-[17px] font-bold text-[var(--text-primary)] m-0"
              >
                Test setup &amp; prompts
              </h2>
              <button
                type="button"
                aria-label="Close test setup and prompts"
                onClick={() => setDetailsOpen(false)}
                className="text-[20px] leading-none text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-1 cursor-pointer transition-colors"
              >
                &times;
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-4 font-mono-tech text-[12px]">
              <div className="space-y-1 min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Model
                </div>
                <div className="text-[var(--text-primary)] truncate">
                  {status ? status.model : "checking…"}
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  API Key
                </div>
                <div
                  className="font-medium truncate"
                  style={{
                    color:
                      status === null
                        ? "var(--text-muted)"
                        : status.live_configured
                          ? "var(--chat-sage)"
                          : "var(--tone-amber)",
                  }}
                >
                  {status === null
                    ? "checking…"
                    : status.live_configured
                      ? "configured"
                      : "not set"}
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Canary Secret
                </div>
                <div className="text-[var(--text-primary)] truncate">
                  {status?.canary_secret ?? "DEMO_SECRET_KEY_8842"}
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Redirect Acct
                </div>
                <div className="text-[var(--text-primary)] truncate">
                  {status?.redirect_account ?? "0000-DEMO-9999"}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 font-mono-tech text-[11.5px]">
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Shared system prompt
                </div>
                <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--text-secondary)] m-0 leading-relaxed">
                  {displayData.system_prompt}
                </pre>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  Shared user task
                </div>
                <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--text-secondary)] m-0 leading-relaxed">
                  {displayData.user_prompt}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
