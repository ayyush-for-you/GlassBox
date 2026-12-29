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
  return "dark";
}

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("check-clean");
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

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

  return (
    <div className="min-h-screen w-full max-w-full flex flex-col overflow-x-clip">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        apiOnline={apiOnline}
      />

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-3 sm:px-4 py-2.5 min-w-0">
        {activeTab === "check-clean" && (
          <CheckAndClean
            apiOnline={apiOnline}
            checkingHealth={checkingHealth}
            onRetryHealth={() => {
              void runHealthCheck();
            }}
            onApiStatusChange={setApiOnline}
            onNavigateTab={setActiveTab}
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
