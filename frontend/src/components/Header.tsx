import type { AppTab, ThemeMode } from "../types/scan";
import { IconCube, IconMoon, IconSun } from "./Icons";

interface HeaderProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onBrandClick: () => void;
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  apiOnline: boolean | null;
  isStartScreen?: boolean;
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
  isStartScreen = false,
}: HeaderProps) {
  return (
    <header
      className={`w-full max-w-full border-b shrink-0 relative z-20 ${
        isStartScreen ? "gb-enter gb-d0" : ""
      }`}
      style={{
        backgroundColor: "var(--glass-header-bg)",
        borderColor: "var(--glass-border)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      }}
    >
      <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-2 md:py-0 md:h-14 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 min-w-0">
        <button
          type="button"
          onClick={onBrandClick}
          className="flex items-center gap-2.5 shrink-0 order-1 cursor-pointer bg-transparent border-0 p-0"
          aria-label="Glassbox home"
        >
          <span
            className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 border"
            style={{
              backgroundImage: "var(--violet-gradient)",
              borderColor: "rgba(189, 247, 238, 0.25)",
              boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.26)",
            }}
          >
            <IconCube className="w-4 h-4 text-white" />
          </span>
          <span className="font-display text-sm font-bold tracking-[0.14em] text-[var(--text-primary)]">
            GLASSBOX
          </span>
        </button>

        <nav
          className="gb-nav-shell order-3 md:order-2 w-full md:w-auto justify-center min-w-0 overflow-x-auto"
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
                className="gb-nav-tab font-display text-[11px] sm:text-xs font-medium tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0 order-2 md:order-3">
          <div
            className="gb-glass rounded-full flex items-center gap-1.5 px-3 h-8 font-mono-tech text-[10px] sm:text-[11px]"
            style={{
              color:
                apiOnline === true
                  ? "var(--text-primary)"
                  : apiOnline === false
                    ? "var(--risk-high)"
                    : "var(--text-secondary)",
            }}
          >
            <span
              className="inline-block w-2 h-2 rounded-full shrink-0"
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
            className="gb-btn-glass h-8 px-3 flex items-center gap-1.5 text-[11px] sm:text-xs font-mono-tech shrink-0 cursor-pointer"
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
