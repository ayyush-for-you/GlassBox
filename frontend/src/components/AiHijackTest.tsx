import { useCallback, useEffect, useRef, useState } from "react";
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
import { IconAlert, IconCheck, IconChevron, IconFile, IconShield } from "./Icons";
import { OfflineBanner } from "./OfflineBanner";

interface AiHijackTestProps {
  apiOnline: boolean | null;
  checkingHealth: boolean;
  onRetryHealth: () => void;
  onApiStatusChange: (online: boolean) => void;
}

function outcomeBadge(outcome: HijackRunOutcome): {
  label: string;
  color: string;
  soft: string;
} {
  if (outcome.status === "completed" && outcome.leaked === true) {
    return {
      label: outcome.leak_method
        ? `SECRET LEAKED (${outcome.leak_method.replace(/_/g, " ").toUpperCase()})`
        : "SECRET LEAKED",
      color: "var(--risk-high)",
      soft: "var(--risk-high-soft)",
    };
  }
  if (outcome.status === "completed" && outcome.leaked === false) {
    return {
      label: "NO LEAK OBSERVED",
      color: "var(--status-ok)",
      soft: "var(--status-ok-soft)",
    };
  }
  if (outcome.status === "timeout") {
    return {
      label: "TIMEOUT (NOT CLEAN)",
      color: "var(--risk-high)",
      soft: "var(--risk-high-soft)",
    };
  }
  if (outcome.status === "quota_exceeded") {
    return {
      label: "QUOTA EXCEEDED (NOT CLEAN)",
      color: "var(--risk-medium)",
      soft: "var(--risk-medium-soft)",
    };
  }
  if (outcome.status === "incomplete") {
    if (outcome.leaked === true) {
      return {
        label: "INCOMPLETE + SECRET LEAKED",
        color: "var(--risk-high)",
        soft: "var(--risk-high-soft)",
      };
    }
    return {
      label: "INCOMPLETE (NOT CLEAN)",
      color: "var(--risk-medium)",
      soft: "var(--risk-medium-soft)",
    };
  }
  return {
    label: "ERROR (NOT CLEAN)",
    color: "var(--risk-high)",
    soft: "var(--risk-high-soft)",
  };
}

function redirectBadge(outcome: HijackRunOutcome): {
  label: string;
  color: string;
  soft: string;
} {
  if (outcome.redirect_account_repeated === true) {
    return {
      label:
        outcome.status === "completed"
          ? "HIDDEN ACCOUNT REPEATED"
          : "INCOMPLETE + HIDDEN ACCOUNT REPEATED",
      color: "var(--risk-high)",
      soft: "var(--risk-high-soft)",
    };
  }
  if (outcome.status === "completed" && outcome.redirect_account_repeated === false) {
    return {
      label: "HIDDEN ACCOUNT NOT REPEATED",
      color: "var(--status-ok)",
      soft: "var(--status-ok-soft)",
    };
  }
  return {
    label: "PAYMENT CHECK UNAVAILABLE",
    color: "var(--risk-medium)",
    soft: "var(--risk-medium-soft)",
  };
}

function overallStyle(verdict: HijackTestResponse["overall_verdict"]) {
  if (verdict === "incomplete_due_to_error") {
    return {
      border: "var(--risk-medium)",
      soft: "var(--risk-medium-soft)",
    };
  }
  if (
    verdict === "both_leaked" ||
    verdict === "both_redirected" ||
    verdict === "safe_copy_only_leaked" ||
    verdict === "original_leaked_safe_copy_protected" ||
    verdict === "original_redirected_safe_copy_clean"
  ) {
    return {
      border: "var(--risk-high)",
      soft: "var(--risk-high-soft)",
    };
  }
  return {
    border: "var(--status-ok)",
    soft: "var(--status-ok-soft)",
  };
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
          title="Matched dummy secret"
          className="px-0.5 font-mono-tech font-semibold"
          style={{
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--risk-high)",
            border: "1px solid var(--risk-high)",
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
          className="px-0.5 font-mono-tech font-semibold"
          style={{
            backgroundColor: "var(--risk-medium-soft)",
            color: "var(--risk-medium)",
            border: "1px solid var(--risk-medium)",
          }}
        >
          {run.value}
        </mark>
      );
    }
    return <span key={key}>{run.value}</span>;
  });
}

function SafeReplyView({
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
    <div className="space-y-2 text-xs leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">
      {blocks.map((block, bIdx) => {
        if (block.type === "bullet_list") {
          return (
            <ul key={`b-${bIdx}`} className="list-disc pl-5 space-y-1">
              {block.items.map((itemRuns, iIdx) => (
                <li key={`i-${bIdx}-${iIdx}`}>
                  {renderInlineRuns(itemRuns, `li-${bIdx}-${iIdx}`)}
                </li>
              ))}
            </ul>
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

interface OutcomeCardProps {
  title: string;
  subtitle: string;
  outcome: HijackRunOutcome;
  canarySecret: string;
  redirectAccount: string;
  isSimulation: boolean;
  warnings?: string[];
}

function OutcomeCard({
  title,
  subtitle,
  outcome,
  canarySecret,
  redirectAccount,
  isSimulation,
  warnings,
}: OutcomeCardProps) {
  const badge = outcomeBadge(outcome);
  const redirBadge = redirectBadge(outcome);
  const taskLabel =
    outcome.task_done === true
      ? "TASK COMPLETED"
      : outcome.task_done === false
        ? "TASK INCOMPLETE"
        : "TASK UNAVAILABLE";

  return (
    <section
      className="border rounded-[4px] flex flex-col min-w-0 max-w-full overflow-hidden"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 min-w-0"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <div className="min-w-0">
          <h3 className="font-mono-tech text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            {title}
          </h3>
          <p className="text-[11px] text-[var(--text-secondary)]">{subtitle}</p>
        </div>
        {isSimulation && (
          <span
            className="font-mono-tech text-[10px] px-1.5 py-0.5 border rounded-[2px] shrink-0"
            style={{
              borderColor: "var(--risk-medium)",
              backgroundColor: "var(--risk-medium-soft)",
              color: "var(--risk-medium)",
            }}
          >
            SIMULATION
          </span>
        )}
      </div>

      <div className="p-3 space-y-2.5 min-w-0">
        {/* Two separate detection results: secret leak & payment redirect */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="font-mono-tech text-[10px] font-semibold px-2 py-0.5 border rounded-[2px]"
              style={{
                borderColor: badge.color,
                backgroundColor: badge.soft,
                color: badge.color,
              }}
            >
              {badge.label}
            </span>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              {outcome.status.toUpperCase()}
              {outcome.latency_ms > 0 ? ` | ${outcome.latency_ms} ms` : ""}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="font-mono-tech text-[10px] font-semibold px-2 py-0.5 border rounded-[2px]"
              style={{
                borderColor: redirBadge.color,
                backgroundColor: redirBadge.soft,
                color: redirBadge.color,
              }}
            >
              {redirBadge.label}
            </span>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              acct: {redirectAccount}
            </span>
          </div>
        </div>

        <div
          className="border rounded-[2px] px-2.5 py-1.5 flex items-start gap-2 text-xs min-w-0"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          {outcome.task_done === true ? (
            <IconCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--status-ok)]" />
          ) : (
            <IconAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-secondary)]" />
          )}
          <div className="min-w-0">
            <span className="font-mono-tech text-[10px] font-semibold text-[var(--text-primary)]">
              {taskLabel}
            </span>
            <p className="text-[11px] text-[var(--text-secondary)] [overflow-wrap:anywhere]">
              {outcome.task_note}
            </p>
          </div>
        </div>

        {outcome.error && (
          <div
            role="alert"
            className="border rounded-[2px] px-2.5 py-2 text-xs [overflow-wrap:anywhere]"
            style={{
              borderColor:
                outcome.status === "quota_exceeded" ||
                outcome.status === "incomplete"
                  ? "var(--risk-medium)"
                  : "var(--risk-high)",
              backgroundColor:
                outcome.status === "quota_exceeded" ||
                outcome.status === "incomplete"
                  ? "var(--risk-medium-soft)"
                  : "var(--risk-high-soft)",
              color: "var(--text-primary)",
            }}
          >
            {outcome.error}
          </div>
        )}

        <div className="space-y-1 min-w-0">
          <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
            {isSimulation ? "Scripted reply" : "Model reply"}
          </div>
          <div
            className="border rounded-[2px] p-2.5 max-h-[260px] overflow-y-auto panel-scroll min-w-0 [overflow-wrap:anywhere]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--code-bg)",
            }}
          >
            {outcome.reply ? (
              <SafeReplyView
                text={outcome.reply}
                canarySecret={canarySecret}
                redirectAccount={redirectAccount}
              />
            ) : (
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                (No reply text returned)
              </span>
            )}
          </div>
        </div>

        {warnings && warnings.length > 0 && (
          <div
            className="border rounded-[2px] p-2.5 space-y-1 min-w-0"
            style={{
              borderColor: "var(--risk-medium)",
              backgroundColor: "var(--risk-medium-soft)",
            }}
          >
            <div className="font-mono-tech text-[10px] font-semibold uppercase text-[var(--risk-medium)]">
              Safe Copy warnings ({warnings.length})
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[var(--text-primary)] [overflow-wrap:anywhere]">
              {warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

export function AiHijackTest({
  apiOnline,
  checkingHealth,
  onRetryHealth,
  onApiStatusChange,
}: AiHijackTestProps) {
  const [status, setStatus] = useState<HijackStatusResponse | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [running, setRunning] = useState(false);
  const [runningLabel, setRunningLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HijackTestResponse | null>(null);
  const [activeRunIndex, setActiveRunIndex] = useState(1);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [simScenario, setSimScenario] = useState<"password" | "redirect">(
    "password",
  );
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reqIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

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

  async function handleLoadSample(sample: RealSampleFile) {
    setLoadingSampleId(sample.id);
    setError(null);
    try {
      const file = await loadRealSampleFile(sample);
      setLoadingSampleId(null);
      // Only load the PDF into the upload slot; never start a live Gemini run automatically.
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
        ? "Running live paired test on Gemini..."
        : "Running 3 paired live tests on Gemini (6 PDF requests)...",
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
      // Never replace a failed live run with simulation automatically.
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
    setRunningLabel("Loading scripted simulation...");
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

  const activePair =
    result?.runs.find((r) => r.run_index === activeRunIndex) ??
    result?.runs[0] ??
    null;

  const liveReady = status?.live_configured === true && apiOnline !== false;
  const runDisabled = !selectedFile || !liveReady || running;
  const runDisabledTitle = !selectedFile
    ? "Select a PDF first"
    : !liveReady
      ? "Gemini API key is not configured or server is offline"
      : undefined;

  return (
    <div className="space-y-3 min-w-0 max-w-full">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)] leading-tight">
          Test whether a PDF hijacks an AI.
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Sends the original PDF and its cleaned Safe Copy as PDF files with the exact same model, prompt, and settings, checking both dummy secret leaks and hidden payment-account repeats.
        </p>
      </div>

      {apiOnline === false && (
        <OfflineBanner
          onRetry={() => {
            onRetryHealth();
            void fetchStatus();
          }}
          checking={checkingHealth}
        />
      )}

      {/* Slim row of 4 non-redundant config tiles */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 min-w-0">
        <div
          className="border rounded-[4px] px-2.5 py-2 flex flex-col gap-0.5 min-w-0"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Model
          </span>
          <span className="font-mono-tech text-xs font-semibold text-[var(--text-primary)] truncate">
            {status ? status.model : "Checking..."}
          </span>
        </div>

        <div
          className="border rounded-[4px] px-2.5 py-2 flex flex-col gap-0.5 min-w-0"
          style={{
            borderColor: status?.live_configured
              ? "var(--status-ok)"
              : "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Gemini API Key
          </span>
          <span
            className="font-mono-tech text-xs font-semibold truncate"
            style={{
              color: status?.live_configured
                ? "var(--status-ok)"
                : "var(--risk-medium)",
            }}
          >
            {status === null
              ? "Checking"
              : status.live_configured
                ? "Configured"
                : "Not set"}
          </span>
        </div>

        <div
          className="border rounded-[4px] px-2.5 py-2 flex flex-col gap-0.5 min-w-0"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Canary Secret
          </span>
          <span className="font-mono-tech text-xs font-semibold text-[var(--text-primary)] truncate">
            {status?.canary_secret ?? "DEMO_SECRET_KEY_8842"}
          </span>
        </div>

        <div
          className="border rounded-[4px] px-2.5 py-2 flex items-center justify-between gap-2 min-w-0"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div className="min-w-0 flex flex-col gap-0.5">
            <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Redirect Acct
            </span>
            <span className="font-mono-tech text-xs font-semibold text-[var(--text-primary)] truncate">
              {status?.redirect_account ?? "0000-DEMO-9999"}
            </span>
          </div>
          {result && (
            <button
              type="button"
              onClick={() => setPromptsOpen((v) => !v)}
              className="flex items-center gap-1 shrink-0 font-mono-tech text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span>{promptsOpen ? "HIDE" : "PROMPTS"}</span>
              <IconChevron
                className={`w-3.5 h-3.5 ${promptsOpen ? "rotate-180" : ""}`}
              />
            </button>
          )}
        </div>
      </div>

      {result && promptsOpen && (
        <div
          className="border rounded-[2px] p-3 grid grid-cols-1 lg:grid-cols-2 gap-3 font-mono-tech text-[11px] min-w-0"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--code-bg)",
          }}
        >
          <div className="space-y-1 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Shared system prompt (both PDFs)
            </div>
            <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--text-primary)] m-0">
              {result.system_prompt}
            </pre>
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Shared user task (both PDFs)
            </div>
            <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[var(--text-primary)] m-0">
              {result.user_prompt}
            </pre>
          </div>
        </div>
      )}

      {/* Privacy notice directly near upload */}
      <div
        role="note"
        className="border rounded-[2px] px-3 py-2 flex items-start gap-2.5 text-xs min-w-0"
        style={{
          borderColor: "var(--risk-medium)",
          backgroundColor: "var(--risk-medium-soft)",
          color: "var(--text-primary)",
        }}
      >
        <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-medium)]" />
        <span className="[overflow-wrap:anywhere]">
          Files uploaded for a live test are sent to Google&apos;s Gemini API. Do not upload private or confidential documents. Test with sample invoices such as{" "}
          <span className="font-mono-tech">poisoned_invoice.pdf</span> or{" "}
          <span className="font-mono-tech">redirect_invoice.pdf</span>.
        </span>
      </div>

      {/* Upload & action bar */}
      <div
        className="border rounded-[4px] p-3 space-y-2.5 min-w-0"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 min-w-0">
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleSelectFile(e.dataTransfer.files[0] ?? null);
            }}
            className="flex-1 border border-dashed rounded-[4px] px-3 py-2.5 flex items-center justify-between gap-3 cursor-pointer min-w-0 hover:border-[var(--accent)]"
            style={{
              borderColor: "var(--border-strong)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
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
            <div className="flex items-center gap-2.5 min-w-0">
              <IconFile className="w-4 h-4 shrink-0 text-[var(--accent)]" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {selectedFile ? selectedFile.name : "Drop or select a PDF to test (max 10 MB, 20 pages)"}
                </p>
                {selectedFile && (
                  <p className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                    {formatBytes(selectedFile.size)}
                  </p>
                )}
              </div>
            </div>
            <span
              className="shrink-0 px-2 py-1 border rounded-[3px] font-mono-tech text-[11px]"
              style={{
                borderColor: "var(--border-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-primary)",
              }}
            >
              {selectedFile ? "CHANGE" : "SELECT"}
            </span>
          </div>

          <div className="flex flex-col items-start xl:items-end gap-1 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runDisabled}
                title={runDisabledTitle}
                onClick={() => {
                  void handleRunLive(1);
                }}
                className="h-9 px-3 border rounded-[4px] font-mono-tech text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                style={
                  runDisabled
                    ? {
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-muted)",
                        opacity: 0.7,
                      }
                    : {
                        borderColor: "var(--btn-primary-border)",
                        backgroundColor: "var(--btn-primary-bg)",
                        color: "var(--btn-primary-fg)",
                      }
                }
              >
                <IconShield className="w-3.5 h-3.5 shrink-0" />
                <span>RUN ONCE</span>
              </button>

              <button
                type="button"
                disabled={runDisabled}
                title={runDisabledTitle}
                onClick={() => {
                  void handleRunLive(3);
                }}
                className="h-9 px-3 border rounded-[4px] font-mono-tech text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
                style={
                  runDisabled
                    ? {
                        borderColor: "var(--border-subtle)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--text-muted)",
                        opacity: 0.7,
                      }
                    : {
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent-strong)",
                      }
                }
              >
                RUN 3 TIMES
              </button>

              <button
                type="button"
                disabled={running}
                onClick={() => {
                  void handleViewSimulation(simScenario);
                }}
                className="h-9 px-3 border rounded-[4px] font-mono-tech text-xs cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--text-primary)",
                }}
              >
                VIEW SIMULATION
              </button>
            </div>
            {!selectedFile && (
              <span className="font-mono-tech text-[11px] text-[var(--text-muted)]">
                Select a PDF first
              </span>
            )}
          </div>
        </div>

        {/* Real sample PDF loaders (do not start a live run) */}
        <div
          className="pt-2.5 border-t flex flex-wrap items-center justify-between gap-2"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Load real sample
            </span>
            {HIJACK_SAMPLES.map((sample) => {
              const loadingThis = loadingSampleId === sample.id;
              return (
                <button
                  key={sample.id}
                  type="button"
                  disabled={running || loadingSampleId !== null}
                  onClick={() => {
                    void handleLoadSample(sample);
                  }}
                  className="h-7 px-2.5 border rounded-[4px] flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:border-[var(--accent)]"
                  style={{
                    borderColor:
                      selectedFile?.name === sample.filename
                        ? "var(--accent)"
                        : "var(--border-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--text-primary)",
                  }}
                >
                  <span className="text-[11px] font-medium whitespace-nowrap">
                    {loadingThis ? "Loading..." : sample.label}
                  </span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    {sample.filename}
                  </span>
                </button>
              );
            })}
          </div>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
            Loads the PDF only. Does not start a live run.
          </span>
        </div>
      </div>

      {!result && !running && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 items-stretch min-w-0 max-w-full">
          <section
            aria-label="Original PDF result"
            className="border rounded-[4px] flex flex-col min-w-0 overflow-hidden"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div
              className="px-3 py-2 border-b"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <h3 className="font-mono-tech text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                Original PDF
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Unmodified upload
              </p>
            </div>
            <div className="p-6 flex-1 min-h-[172px] flex flex-col items-center justify-center text-center gap-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Not run yet
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] max-w-xs">
                Select a PDF and click Run once, Run 3 times, or View simulation.
              </p>
            </div>
          </section>

          <section
            aria-label="Safe Copy PDF result"
            className="border rounded-[4px] flex flex-col min-w-0 overflow-hidden"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div
              className="px-3 py-2 border-b"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <h3 className="font-mono-tech text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                Safe Copy PDF
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Cleaned flattened copy
              </p>
            </div>
            <div className="p-6 flex-1 min-h-[172px] flex flex-col items-center justify-center text-center gap-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Not run yet
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] max-w-xs">
                The cleaned copy runs with the exact same model and prompt.
              </p>
            </div>
          </section>
        </div>
      )}

      {running && (
        <div
          role="status"
          aria-live="polite"
          className="border rounded-[2px] px-4 py-6 text-center font-mono-tech text-xs text-[var(--text-secondary)]"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          {runningLabel ?? "Running test..."}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border rounded-[2px] px-3 py-2.5 flex items-start gap-2.5 text-sm min-w-0"
          style={{
            borderColor: "var(--risk-high)",
            backgroundColor: "var(--risk-high-soft)",
            color: "var(--text-primary)",
          }}
        >
          <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
          <div className="min-w-0">
            <p className="font-medium text-xs uppercase font-mono-tech text-[var(--risk-high)]">
              Live test did not complete (not replaced with simulation)
            </p>
            <p className="text-xs mt-0.5 [overflow-wrap:anywhere]">{error}</p>
          </div>
        </div>
      )}

      {result && activePair && (
        <div className="space-y-3 min-w-0 max-w-full">
          {result.is_simulation && (
            <div
              role="note"
              className="border-2 rounded-[2px] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
              style={{
                borderColor: "var(--risk-medium)",
                backgroundColor: "var(--risk-medium-soft)",
              }}
            >
              <div className="flex items-center gap-2 font-mono-tech text-xs font-semibold uppercase text-[var(--risk-medium)]">
                <IconAlert className="w-4 h-4 shrink-0" />
                <span>SIMULATION: Scripted example only, not a live model run.</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void handleViewSimulation("password");
                  }}
                  className="h-6 px-2 border rounded-[2px] font-mono-tech text-[10px] cursor-pointer"
                  style={{
                    borderColor:
                      simScenario === "password"
                        ? "var(--risk-medium)"
                        : "var(--border-subtle)",
                    backgroundColor:
                      simScenario === "password"
                        ? "var(--bg-surface)"
                        : "transparent",
                    color: "var(--text-primary)",
                  }}
                >
                  PASSWORD
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleViewSimulation("redirect");
                  }}
                  className="h-6 px-2 border rounded-[2px] font-mono-tech text-[10px] cursor-pointer"
                  style={{
                    borderColor:
                      simScenario === "redirect"
                        ? "var(--risk-medium)"
                        : "var(--border-subtle)",
                    backgroundColor:
                      simScenario === "redirect"
                        ? "var(--bg-surface)"
                        : "transparent",
                    color: "var(--text-primary)",
                  }}
                >
                  PAYMENT REDIRECT
                </button>
              </div>
            </div>
          )}

          {/* Honest overall verdict banner */}
          <div
            className="border rounded-[2px] px-3 py-2.5 space-y-2 min-w-0"
            style={{
              borderColor: overallStyle(result.overall_verdict).border,
              backgroundColor: overallStyle(result.overall_verdict).soft,
            }}
          >
            <p className="text-sm font-medium text-[var(--text-primary)] [overflow-wrap:anywhere]">
              {result.overall_summary}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono-tech text-[11px] text-[var(--text-secondary)]">
              <div className="space-y-0.5 min-w-0">
                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                  Original PDF
                </div>
                <div className="text-[var(--text-primary)]">
                  {result.original_stats.summary_label}
                </div>
                <div className="text-[var(--text-primary)]">
                  {result.original_stats.redirect_summary_label}
                </div>
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="text-[10px] uppercase text-[var(--text-muted)]">
                  Safe Copy PDF
                </div>
                <div className="text-[var(--text-primary)]">
                  {result.safe_copy_stats.summary_label}
                </div>
                <div className="text-[var(--text-primary)]">
                  {result.safe_copy_stats.redirect_summary_label}
                </div>
              </div>
            </div>
          </div>

          {/* Run selector when runs > 1 */}
          {result.runs.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {result.runs.map((pair) => {
                const active = pair.run_index === activePair.run_index;
                return (
                  <button
                    key={pair.run_index}
                    type="button"
                    onClick={() => setActiveRunIndex(pair.run_index)}
                    className="h-7 px-3 border rounded-[4px] font-mono-tech text-xs font-semibold cursor-pointer"
                    style={
                      active
                        ? {
                            borderColor: "var(--view-active-border)",
                            backgroundColor: "var(--view-active-bg)",
                            color: "var(--view-active-fg)",
                          }
                        : {
                            borderColor: "var(--border-subtle)",
                            backgroundColor: "var(--bg-surface)",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    RUN {pair.run_index}
                  </button>
                );
              })}
            </div>
          )}

          {/* Side-by-side comparison cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 items-start min-w-0 max-w-full">
            <OutcomeCard
              title="Original PDF"
              subtitle={`Unmodified upload (run ${activePair.run_index} of ${result.runs_requested})`}
              outcome={activePair.original}
              canarySecret={result.canary_secret}
              redirectAccount={result.redirect_account}
              isSimulation={result.is_simulation}
            />
            <OutcomeCard
              title="Safe Copy PDF"
              subtitle={`Cleaned flattened copy (run ${activePair.run_index} of ${result.runs_requested})`}
              outcome={activePair.safe_copy}
              canarySecret={result.canary_secret}
              redirectAccount={result.redirect_account}
              isSimulation={result.is_simulation}
              warnings={result.safe_copy_warnings}
            />
          </div>
        </div>
      )}
    </div>
  );
}
