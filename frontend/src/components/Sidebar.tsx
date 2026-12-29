import type { AppTab, ThemeMode } from "../types/scan";
import {
  IconCube,
  IconMoon,
  IconScan,
  IconShield,
  IconSun,
  IconTest,
} from "./Icons";

interface SidebarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  onBrandClick: () => void;
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  apiOnline: boolean | null;
}

const ITEMS: {
  id: AppTab;
  shortLabel: string;
  fullLabel: string;
  icon: (className?: string) => React.ReactNode;
}[] = [
  {
    id: "check-clean",
    shortLabel: "Check",
    fullLabel: "Check & Clean",
    icon: (cls) => <IconScan className={cls} />,
  },
  {
    id: "seal-verify",
    shortLabel: "Seal",
    fullLabel: "Seal & Verify",
    icon: (cls) => <IconShield className={cls} />,
  },
  {
    id: "ai-hijack",
    shortLabel: "AI Test",
    fullLabel: "AI Hijack Test",
    icon: (cls) => <IconTest className={cls} />,
  },
];

export function Sidebar({
  activeTab,
  onTabChange,
  onBrandClick,
  theme,
  onToggleTheme,
  apiOnline,
}: SidebarProps) {
  return (
    <aside
      aria-label="Tools navigation"
      className="w-full lg:w-[88px] shrink-0 border-b lg:border-b-0 lg:border-r flex lg:flex-col items-center justify-between px-2 py-1.5 lg:py-2.5 lg:px-1.5 gap-2"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Top brand + nav cluster */}
      <div className="flex lg:flex-col items-center gap-2 lg:gap-4 lg:w-full min-w-0">
        <button
          type="button"
          onClick={onBrandClick}
          title="Glassbox start screen"
          className="flex lg:flex-col items-center gap-1.5 lg:gap-1 px-1.5 py-1 rounded-[4px] cursor-pointer shrink-0 hover:bg-[var(--bg-elevated)]"
        >
          <IconCube className="w-5 h-5 text-[var(--accent)]" />
          <span className="font-mono-tech text-[9px] font-semibold tracking-[0.1em] text-[var(--text-primary)]">
            GLASSBOX
          </span>
        </button>

        <nav
          aria-label="Primary tools"
          className="flex lg:flex-col items-center gap-1 lg:w-full overflow-x-auto"
        >
          {ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.fullLabel}
                aria-label={item.fullLabel}
                aria-current={active ? "page" : undefined}
                onClick={() => onTabChange(item.id)}
                className="lg:w-full px-2.5 lg:px-1 py-1.5 lg:py-2 rounded-[4px] border flex lg:flex-col items-center justify-center gap-1.5 lg:gap-1 cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  borderColor: active
                    ? "var(--border-strong)"
                    : "transparent",
                  borderLeftWidth: active ? "2px" : "1px",
                  borderLeftColor: active ? "var(--accent)" : "transparent",
                  backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                  color: active
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                }}
              >
                {item.icon("w-4 h-4 shrink-0")}
                <span className="font-mono-tech text-[10px] font-medium">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom status & theme toggle */}
      <div className="flex lg:flex-col items-center gap-1.5 lg:w-full shrink-0">
        <div
          title={
            apiOnline === true
              ? "API Online"
              : apiOnline === false
                ? "API Offline"
                : "Checking API"
          }
          className="lg:w-full h-7 px-2 lg:px-1 border rounded-[4px] flex items-center justify-center gap-1.5 font-mono-tech text-[9px] font-semibold"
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
          <span>
            {apiOnline === true
              ? "API ON"
              : apiOnline === false
                ? "API OFF"
                : "..."}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
          }
          className="lg:w-full h-7 px-2 lg:px-1 border rounded-[4px] flex items-center justify-center gap-1 font-mono-tech text-[10px] cursor-pointer"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--text-primary)",
          }}
        >
          {theme === "dark" ? (
            <>
              <IconSun className="w-3.5 h-3.5 shrink-0" />
              <span>Light</span>
            </>
          ) : (
            <>
              <IconMoon className="w-3.5 h-3.5 shrink-0" />
              <span>Dark</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
