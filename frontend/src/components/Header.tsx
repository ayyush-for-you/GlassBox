import type { AppTab, ThemeMode } from "../types/scan";
import { IconCube, IconMoon, IconSun } from "./Icons";

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  apiOnline: boolean | null;
}

const TABS: { id: AppTab; label: string }[] = [
  { id: "check-clean", label: "Check & Clean" },
  { id: "seal-verify", label: "Seal & Verify" },
  { id: "ai-hijack", label: "AI Hijack Test" },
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
      className="w-full max-w-full border-b shrink-0"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="w-full max-w-[1320px] mx-auto px-3 sm:px-4 h-12 flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <IconCube className="w-5 h-5 text-[var(--accent)]" />
          <span className="font-mono-tech text-xs sm:text-sm font-semibold tracking-[0.14em] text-[var(--text-primary)]">
            GLASSBOX
          </span>
        </div>

        <nav
          className="gb-nav-shell min-w-0 overflow-x-auto"
          aria-label="Primary sections"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-active={active ? "true" : "false"}
                aria-current={active ? "page" : undefined}
                onClick={() => onTabChange(tab.id)}
                className="gb-nav-tab text-[11px] sm:text-xs font-medium tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="flex items-center gap-1.5 px-2 h-8 border rounded-[4px] font-mono-tech text-[10px] sm:text-[11px]"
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
                    ? "var(--status-ok)"
                    : apiOnline === false
                      ? "var(--risk-high)"
                      : "var(--text-muted)",
              }}
            />
            <span className="hidden sm:inline">
              {apiOnline === true
                ? "API ONLINE"
                : apiOnline === false
                  ? "API OFFLINE"
                  : "CHECKING"}
            </span>
            <span className="sm:hidden">
              {apiOnline === true ? "ON" : apiOnline === false ? "OFF" : "..."}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            className="h-8 px-2.5 flex items-center gap-1.5 border rounded-[4px] text-[11px] sm:text-xs font-mono-tech shrink-0 cursor-pointer"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
            }}
          >
            {theme === "dark" ? (
              <>
                <IconSun className="w-3.5 h-3.5 shrink-0" />
                <span>LIGHT</span>
              </>
            ) : (
              <>
                <IconMoon className="w-3.5 h-3.5 shrink-0" />
                <span>DARK</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
