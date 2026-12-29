import type { AppTab, ThemeMode } from "../types/scan";
import { IconMoon, IconShield, IconSun } from "./Icons";

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  apiOnline: boolean | null;
}

const TABS: { id: AppTab; label: string; ready: boolean }[] = [
  { id: "check-clean", label: "Check & Clean", ready: true },
  { id: "seal-verify", label: "Seal & Verify", ready: false },
  { id: "ai-hijack", label: "AI Hijack Test", ready: false },
];

export function Header({
  activeTab,
  onTabChange,
  theme,
  onToggleTheme,
  apiOnline,
}: HeaderProps) {
  return (
    <header
      className="border-b"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="max-w-[1340px] mx-auto px-4 h-12 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <IconShield className="w-4 h-4 text-[var(--accent-cyan)]" />
            <span className="font-mono-tech text-sm font-semibold tracking-[0.14em] text-[var(--text-primary)]">
              GLASSBOX
            </span>
          </div>

          <nav
            className="flex items-center h-12 gap-1 overflow-x-auto"
            aria-label="Primary sections"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className="h-12 px-3 text-xs font-medium tracking-wide border-b-2 whitespace-nowrap cursor-pointer"
                  style={{
                    borderBottomColor: active
                      ? "var(--accent-cyan)"
                      : "transparent",
                    color: active
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                    backgroundColor: active
                      ? "var(--accent-cyan-soft)"
                      : "transparent",
                  }}
                >
                  <span>{tab.label}</span>
                  {!tab.ready && (
                    <span className="ml-2 font-mono-tech text-[10px] uppercase text-[var(--text-muted)]">
                      Soon
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className="flex items-center gap-2 px-2.5 py-1 border rounded-[2px] font-mono-tech text-[11px]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color:
                apiOnline === true
                  ? "var(--text-primary)"
                  : apiOnline === false
                    ? "var(--risk-high)"
                    : "var(--text-secondary)",
            }}
          >
            <span
              className="inline-block w-1.5 h-1.5 shrink-0"
              style={{
                backgroundColor:
                  apiOnline === true
                    ? "var(--accent-cyan)"
                    : apiOnline === false
                      ? "var(--risk-high)"
                      : "var(--text-muted)",
              }}
            />
            <span>
              {apiOnline === true
                ? "API ONLINE"
                : apiOnline === false
                  ? "API OFFLINE"
                  : "CHECKING API"}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            className="h-8 px-2.5 flex items-center gap-1.5 border rounded-[2px] text-xs font-mono-tech cursor-pointer"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          >
            {theme === "dark" ? (
              <>
                <IconSun className="w-3.5 h-3.5" />
                <span>LIGHT</span>
              </>
            ) : (
              <>
                <IconMoon className="w-3.5 h-3.5" />
                <span>DARK</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
