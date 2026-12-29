import { IconAlert, IconRefresh } from "./Icons";

interface OfflineBannerProps {
  onRetry: () => void;
  checking: boolean;
}

export function OfflineBanner({ onRetry, checking }: OfflineBannerProps) {
  return (
    <div
      role="alert"
      className="border rounded-[4px] p-3 flex flex-col gap-2"
      style={{
        borderColor: "var(--risk-high)",
        backgroundColor: "var(--risk-high-soft)",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <IconAlert className="w-4 h-4 shrink-0 mt-0.5 text-[var(--risk-high)]" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Inspection server is offline
            </p>
            <p className="text-xs mt-0.5 text-[var(--text-secondary)]">
              Glassbox cannot reach the backend API. Confirm the service is running and try again.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          disabled={checking}
          className="shrink-0 h-8 px-3 border rounded-[4px] text-xs font-mono-tech flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          style={{
            borderColor: "var(--border-strong)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--text-primary)",
          }}
        >
          <IconRefresh className="w-3.5 h-3.5" />
          <span>{checking ? "CHECKING" : "RETRY"}</span>
        </button>
      </div>

      {import.meta.env.DEV && (
        <div
          className="border rounded-[2px] px-2.5 py-2 text-xs font-mono-tech overflow-x-auto"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--code-bg)",
            color: "var(--text-secondary)",
          }}
        >
          <div className="text-[10px] uppercase tracking-wider mb-1 text-[var(--text-muted)]">
            Local development server command
          </div>
          <code>
            backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
          </code>
        </div>
      )}
    </div>
  );
}
