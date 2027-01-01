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
      className={`w-full max-w-full sticky top-0 shrink-0 z-30 ${
        isStartScreen ? "gb-enter gb-d0" : ""
      }`}
      style={{
        backgroundColor: "transparent",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
      }}
    >
      <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-6 min-w-0 py-3 md:py-0 md:h-[68px]">
        {/* Left: minimal luminous mark + bold wordmark */}
        <button
          type="button"
          onClick={onBrandClick}
          className="flex items-center gap-2.5 shrink-0 order-1 cursor-pointer bg-transparent border-0 p-0"
          aria-label="Glassbox home"
        >
          <span
            className="w-7 h-7 rounded-[7px] flex items-center justify-center shrink-0"
            style={{
              backgroundColor:
                theme === "dark" ? "rgba(18, 36, 54, 0.72)" : "rgba(7, 25, 41, 0.08)",
              border:
                theme === "dark"
                  ? "1px solid rgba(220, 238, 255, 0.14)"
                  : "1px solid rgba(7, 25, 41, 0.16)",
              boxShadow: "none",
              color: "var(--text-primary)",
            }}
          >
            <IconCube className="w-3.5 h-3.5" />
          </span>
          <span className="font-display text-[15px] font-bold tracking-[0.14em] text-[var(--text-primary)] uppercase">
            Glassbox
          </span>
        </button>

        {/* Center: floating open tab text with glowing cyan active underline */}
        <nav
          className="order-3 md:order-2 w-full md:w-auto flex flex-wrap items-center justify-start md:justify-center gap-x-7 sm:gap-x-9 gap-y-1 overflow-visible min-w-0 pt-1 md:pt-0"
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
                className="gb-nav-tab font-display text-[13px] tracking-[0.04em] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right: glowing emerald Online dot + minimal theme toggle icon */}
        <div className="flex items-center gap-4 shrink-0 order-2 md:order-3">
          <div
            className="flex items-center gap-2 text-[12px] font-medium"
            style={{
              color:
                apiOnline === false
                  ? "var(--risk-high)"
                  : "var(--text-secondary)",
            }}
            aria-live="polite"
          >
            <span
              className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  apiOnline === true
                    ? "var(--tone-sage)"
                    : apiOnline === false
                      ? "var(--tone-coral)"
                      : "var(--text-muted)",
                boxShadow: "none",
              }}
            />
            <span>
              {apiOnline === true
                ? "Online"
                : apiOnline === false
                  ? "Offline"
                  : "Checking"}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
            }
            title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="w-7 h-7 flex items-center justify-center shrink-0 cursor-pointer bg-transparent border-0 p-0 text-[var(--text-secondary)] hover:text-[var(--cyan)] transition-colors"
          >
            {theme === "dark" ? (
              <IconSun className="w-4 h-4 shrink-0" />
            ) : (
              <IconMoon className="w-4 h-4 shrink-0" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
