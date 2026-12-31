import type { AppTab } from "../types/scan";

interface HeroLayerSceneProps {
  onSelectFileClick: () => void;
  onNavigateTab: (tab: AppTab) => void;
}

export function HeroLayerScene({
  onSelectFileClick,
  onNavigateTab,
}: HeroLayerSceneProps) {
  return (
    <div className="w-full h-full min-h-[360px] lg:min-h-0 relative flex flex-col items-center justify-center gap-3 lg:gap-0">
      {/* Top-left clickable glass card (outside edge-fade mask so always crisp) */}
      <button
        type="button"
        data-glass-card="check"
        onClick={onSelectFileClick}
        className="w-full max-w-[260px] lg:max-w-[228px] lg:absolute lg:top-8 lg:left-2 z-20 border rounded-[4px] px-3 py-2.5 text-left cursor-pointer gb-enter gb-d5 hover:border-[#ea4b24]"
        style={{
          backgroundColor: "var(--start-glass-bg)",
          borderColor: "var(--start-glass-border)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
        }}
      >
        <div className="flex items-center gap-2">
          <span className="inline-block w-2 h-2 bg-[#ea4b24] shrink-0" />
          <span className="font-display text-xs font-semibold text-[var(--text-primary)]">
            Check &amp; Clean
          </span>
        </div>
        <p className="text-[11px] leading-snug text-[var(--text-secondary)] mt-1">
          find hidden text and metadata
        </p>
      </button>

      {/* 4 translucent CSS 3D slabs with soft edge fade into the background */}
      <div
        className="gb-slab-viewport gb-enter gb-d4 min-h-[260px] lg:min-h-0"
        aria-label="Isometric stack of four layers: Visible page, Hidden text, Metadata, and Safe Copy"
      >
        <div className="gb-slab-stack">
          {/* Slab 4 (bottom): Safe Copy — NO verified tick or corner */}
          <div className="gb-slab gb-slab-safe flex flex-col justify-between p-2.5">
            <div className="space-y-1.5">
              <div
                className="h-3 w-3/4"
                style={{ backgroundColor: "var(--border-strong)" }}
              />
              <div
                className="h-1.5 w-full"
                style={{ backgroundColor: "var(--border-subtle)" }}
              />
              <div
                className="h-1.5 w-2/3"
                style={{ backgroundColor: "var(--border-subtle)" }}
              />
            </div>
            <div className="flex items-center justify-end">
              <span
                data-slab-label="safe"
                className="font-mono-tech text-[10px] font-semibold tracking-wider text-[var(--text-primary)]"
              >
                Safe Copy
              </span>
            </div>
          </div>

          {/* Slab 3: Metadata (teal accent key/value rows) */}
          <div className="gb-slab gb-slab-meta flex flex-col justify-between p-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div
                  className="h-1.5 w-9"
                  style={{ backgroundColor: "var(--start-teal)" }}
                />
                <div
                  className="h-1.5 w-16"
                  style={{ backgroundColor: "var(--border-strong)" }}
                />
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="h-1.5 w-11"
                  style={{ backgroundColor: "var(--start-teal)" }}
                />
                <div
                  className="h-1.5 w-14"
                  style={{ backgroundColor: "var(--border-strong)" }}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5"
                style={{ backgroundColor: "var(--start-teal)" }}
              />
              <span
                data-slab-label="metadata"
                className="font-mono-tech text-[10px] font-semibold tracking-wider"
                style={{ color: "var(--start-teal)" }}
              >
                Metadata
              </span>
            </div>
          </div>

          {/* Slab 2: Hidden text (vermilion dashed lines + flat scan line) */}
          <div className="gb-slab gb-slab-hidden flex flex-col justify-between p-2.5">
            <div className="space-y-2">
              <div
                className="h-3 w-4/5 border border-dashed"
                style={{
                  borderColor: "#ea4b24",
                  backgroundColor: "rgba(234, 75, 36, 0.16)",
                }}
              />
              <div
                className="h-3.5 w-3/4 border border-dashed"
                style={{
                  borderColor: "#ea4b24",
                  backgroundColor: "rgba(234, 75, 36, 0.2)",
                }}
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span className="w-1.5 h-1.5 bg-[#ea4b24]" />
              <span
                data-slab-label="hidden"
                className="font-mono-tech text-[10px] font-semibold tracking-wider text-[#ea4b24]"
              >
                Hidden text
              </span>
            </div>
            <div className="gb-slab-scanline" />
          </div>

          {/* Slab 1 (top): Visible page with dark redaction bar */}
          <div className="gb-slab gb-slab-visible flex flex-col justify-between p-2.5">
            <div className="space-y-1.5">
              <div
                className="h-3.5 w-full"
                style={{ backgroundColor: "var(--border-strong)" }}
              />
              <div
                className="h-1.5 w-5/6"
                style={{ backgroundColor: "var(--border-subtle)" }}
              />
              <div className="h-3 w-3/4 bg-[#09090b] border border-[var(--border-strong)]" />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span className="w-1.5 h-1.5 bg-[var(--text-secondary)]" />
              <span
                data-slab-label="visible"
                className="font-mono-tech text-[10px] font-semibold tracking-wider text-[var(--text-primary)]"
              >
                Visible page
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-right clickable glass card (outside edge-fade mask so always crisp) */}
      <button
        type="button"
        data-glass-card="ai"
        onClick={() => onNavigateTab("ai-hijack")}
        className="w-full max-w-[260px] lg:max-w-[244px] lg:absolute lg:bottom-8 lg:right-2 z-20 border rounded-[4px] px-3 py-2.5 text-left cursor-pointer gb-enter gb-d6 hover:border-[var(--start-teal)]"
        style={{
          backgroundColor: "var(--start-glass-bg)",
          borderColor: "var(--start-glass-border)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="inline-block w-2 h-2 shrink-0"
            style={{ backgroundColor: "var(--start-teal)" }}
          />
          <span className="font-display text-xs font-semibold text-[var(--text-primary)]">
            AI Hijack Test
          </span>
        </div>
        <p className="text-[11px] leading-snug text-[var(--text-secondary)] mt-1">
          compare the original with the Safe Copy
        </p>
      </button>
    </div>
  );
}
