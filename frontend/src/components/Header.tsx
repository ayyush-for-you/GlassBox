import type { AppTab, ThemeMode } from "../types/scan";
import { IconCube, IconMoon, IconSun } from "./Icons";

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onBrandClick: () => void;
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
  onBrandClick,
  theme,
  onToggleTheme,
  apiOnline,
}: HeaderProps) {
  return (
    <header
      className="w-full max-w-full border-b shrink-0"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--border-subtle)",
      }}
    >
      <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-6 gap-y-1 min-w-0">
        <button
          type="button"
          onClick={onBrandClick}
          className="h-12 flex items-center gap-2 shrink-0 order-1 cursor-pointer bg-transparent border-0 p-0"
          aria-label="Glassbox home"
        >
          <IconCube className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <span className="font-display text-base font-semibold tracking-[0.06em] text-[var(--text-primary)]">
            GLASSBOX
          </span>
        </button>

        <nav
          className="order-3 md:order-2 w-full md:w-auto flex items-center gap-6 min-w-0 overflow-x-auto border-t md:border-t-0 border-[var(--border-subtle)]"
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
                className="cf-nav-tab text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-4 shrink-0 order-2 md:order-3 h-12">
          <div
            className="flex items-center gap-1.5 font-mono-tech text-[11px] whitespace-nowrap"
            style={{
              color:
                apiOnline === false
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
                ? "API online"
                : apiOnline === false
                  ? "API offline"
                  : "Checking"}
            </span>
            <span className="sm:hidden">
              {apiOnline === true ? "Online" : apiOnline === false ? "Offline" : "..."}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === "light" ? "Switch to dark theme" : "Switch to light theme"
            }
            className="cf-btn-secondary h-8 px-2.5 flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer"
          >
            {theme === "light" ? (
              <>
                <IconMoon className="w-3.5 h-3.5 shrink-0" />
                <span>Dark</span>
              </>
            ) : (
              <>
                <IconSun className="w-3.5 h-3.5 shrink-0" />
                <span>Light</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
