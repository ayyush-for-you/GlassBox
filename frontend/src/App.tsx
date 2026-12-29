import { useCallback, useEffect, useState } from "react";
import { checkHealth } from "./api/glassbox";
import { CheckAndClean } from "./components/CheckAndClean";
import { Header } from "./components/Header";
import { PlaceholderTab } from "./components/PlaceholderTab";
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
    <div className="min-h-screen flex flex-col overflow-x-hidden">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        apiOnline={apiOnline}
      />

      <main className="flex-1 w-full max-w-[1340px] mx-auto px-4 py-3 min-w-0">
        {activeTab === "check-clean" && (
          <CheckAndClean
            apiOnline={apiOnline}
            checkingHealth={checkingHealth}
            onRetryHealth={() => {
              void runHealthCheck();
            }}
            onApiStatusChange={setApiOnline}
          />
        )}

        {activeTab === "seal-verify" && (
          <PlaceholderTab
            title="Seal & Verify"
            description="Client-side SHA-256 file fingerprinting and verification certificates are planned for the next phase."
            plannedItems={[
              "Compute SHA-256 digests locally with the browser Web Crypto API.",
              "Export a small JSON proof certificate alongside the file hash.",
              "Verify any later copy to detect single-byte modifications.",
            ]}
          />
        )}

        {activeTab === "ai-hijack" && (
          <PlaceholderTab
            title="AI Hijack Test"
            description="Side-by-side canary secret testing comparing original PDFs against Safe Copies is planned for the next phase."
            plannedItems={[
              "Send the original PDF and the Safe Copy to a sandboxed test prompt with a dummy secret.",
              "Record whether the dummy secret leaks before cleaning versus after cleaning.",
              "Provide deterministic offline verification when no LLM key is configured.",
            ]}
          />
        )}
      </main>
    </div>
  );
}
export default App;
