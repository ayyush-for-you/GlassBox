import { useCallback, useEffect, useState } from "react";
import { checkHealth } from "./api/glassbox";
import { AiHijackTest } from "./components/AiHijackTest";
import { CheckAndClean } from "./components/CheckAndClean";
import { Header } from "./components/Header";
import { SealAndVerify } from "./components/SealAndVerify";
import { Sidebar } from "./components/Sidebar";
import { runThemeTransition } from "./hooks/useThemeTransition";
import type { AppTab, ThemeMode } from "./types/scan";

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem("glassbox-theme");
    if (saved === "light" || saved === "dark") {
      return saved;
    }
  } catch {
    // Ignore storage errors.
  }
  return "dark";
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("check-clean");
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [checkViewActive, setCheckViewActive] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("glassbox-theme", theme);
    } catch {
      // Ignore storage errors.
    }
  }, [theme]);

  const runHealthCheck = useCallback(async () => {
    setCheckingHealth(true);
    const ok = await checkHealth();
    setApiOnline(ok);
    setCheckingHealth(false);
  }, []);

  useEffect(() => {
    void runHealthCheck();
  }, [runHealthCheck]);

  function handleToggleTheme(event: React.MouseEvent<HTMLButtonElement>) {
    const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";
    runThemeTransition(event, nextTheme, setTheme);
  }

  function handleBrandClick() {
    setActiveTab("check-clean");
    setResetSignal((n) => n + 1);
  }

  const showHeroShell = activeTab === "check-clean" && !checkViewActive;

  // Keep <main> and its tab child at the exact same tree position so switching
  // between Header (start screen) and Sidebar (dashboard) never unmounts CheckAndClean.
  return (
    <div
      className={`min-h-screen w-full max-w-full flex flex-col overflow-x-clip relative ${
        showHeroShell ? "" : "lg:flex-row"
      }`}
      style={
        showHeroShell ? { backgroundColor: "var(--start-canvas)" } : undefined
      }
    >
      {showHeroShell && (
        <svg
          aria-hidden="true"
          className="fixed inset-0 w-full h-full pointer-events-none z-0"
        >
          <defs>
            <pattern
              id="gb-start-bg-grid"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="var(--start-grid)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#gb-start-bg-grid)" />
        </svg>
      )}

      {showHeroShell ? (
        <Header
          activeTab={activeTab}
          onTabChange={setActiveTab}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          apiOnline={apiOnline}
          isStartScreen
        />
      ) : (
        <Sidebar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onBrandClick={handleBrandClick}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          apiOnline={apiOnline}
        />
      )}

      <main
        className={`flex-1 min-w-0 relative z-10 ${
          showHeroShell
            ? "w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-2"
            : "px-3 py-2.5 lg:h-screen lg:overflow-y-auto panel-scroll"
        }`}
      >
        <div
          className={`w-full mx-auto min-w-0 ${
            showHeroShell ? "" : "max-w-[1280px]"
          }`}
        >
          {activeTab === "check-clean" && (
            <CheckAndClean
              apiOnline={apiOnline}
              checkingHealth={checkingHealth}
              onRetryHealth={() => {
                void runHealthCheck();
              }}
              onApiStatusChange={setApiOnline}
              onNavigateTab={setActiveTab}
              onViewActiveChange={setCheckViewActive}
              resetSignal={resetSignal}
            />
          )}

          {activeTab === "seal-verify" && (
            <SealAndVerify
              apiOnline={apiOnline}
              checkingHealth={checkingHealth}
              onRetryHealth={() => {
                void runHealthCheck();
              }}
              onApiStatusChange={setApiOnline}
            />
          )}

          {activeTab === "ai-hijack" && (
            <AiHijackTest
              apiOnline={apiOnline}
              checkingHealth={checkingHealth}
              onRetryHealth={() => {
                void runHealthCheck();
              }}
              onApiStatusChange={setApiOnline}
            />
          )}
        </div>
      </main>
    </div>
  );
}
export default App;
