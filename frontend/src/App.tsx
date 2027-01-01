import { useCallback, useEffect, useState } from "react";
import { checkHealth } from "./api/glassbox";
import { AiHijackTest } from "./components/AiHijackTest";
import { CheckAndClean } from "./components/CheckAndClean";
import { Header } from "./components/Header";
import { SealAndVerify } from "./components/SealAndVerify";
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
  return "light";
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
    const nextTheme: ThemeMode = theme === "light" ? "dark" : "light";
    runThemeTransition(event, nextTheme, setTheme);
  }

  function handleBrandClick() {
    setActiveTab("check-clean");
    setResetSignal((n) => n + 1);
  }

  function handleTabChange(tab: AppTab) {
    if (tab === "check-clean" && activeTab === "check-clean" && checkViewActive) {
      setResetSignal((n) => n + 1);
    }
    setActiveTab(tab);
  }

  // Flat solid paper canvas (no grid, no glass, no blur) with stable <main> slot
  // so CheckAndClean is never unmounted mid-scan.
  return (
    <div
      className="min-h-screen w-full max-w-full flex flex-col overflow-x-clip"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onBrandClick={handleBrandClick}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        apiOnline={apiOnline}
      />

      <main className="flex-1 min-w-0 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-3.5">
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
      </main>
    </div>
  );
}

export default App;
