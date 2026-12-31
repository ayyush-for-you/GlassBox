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
    <div className="w-full h-full min-h-[380px] lg:min-h-0 relative flex flex-col items-center justify-center gap-3 lg:gap-0">
      {/* Top-left clickable glass card overlapping the upper-left edge of the 3D stack */}
      <button
        type="button"
        data-glass-card="check"
        onClick={onSelectFileClick}
        className="gb-glass rounded-[18px] w-full max-w-[260px] lg:max-w-[228px] lg:absolute lg:top-[74px] lg:left-[64px] z-20 px-4 py-3 text-left cursor-pointer gb-enter gb-d5 hover:border-[var(--teal)] transition-colors"
      >
        <div className="flex items-center gap-2">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundImage: "var(--violet-gradient)" }}
          />
          <span className="font-display text-xs font-semibold text-[var(--text-primary)]">
            Check &amp; Clean
          </span>
        </div>
        <p className="text-[11px] leading-snug text-[var(--text-secondary)] mt-1">
          find hidden text and metadata
        </p>
      </button>

      {/* Larger 4-slab teal-to-violet CSS 3D stack */}
      <div
        className="gb-slab-viewport gb-enter gb-d4 min-h-[280px] lg:min-h-0"
        aria-label="Isometric stack of four layers: Visible page, Hidden text, Metadata, and Safe Copy"
      >
        <div className="gb-slab-stack">
          {/* Slab 4 (bottom): Safe Copy — NO verified tick or corner */}
          <div className="gb-slab gb-slab-safe flex flex-col justify-between p-3">
            <div className="space-y-1.5">
              <div
                className="h-3 w-3/4 rounded-[3px]"
                style={{ backgroundColor: "var(--glass-border-strong)" }}
              />
              <div
                className="h-1.5 w-full rounded-[3px]"
                style={{ backgroundColor: "var(--glass-border)" }}
              />
              <div
                className="h-1.5 w-2/3 rounded-[3px]"
                style={{ backgroundColor: "var(--glass-border)" }}
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--teal)" }}
              />
              <span
                data-slab-label="safe"
                className="font-mono-tech text-[10px] font-semibold tracking-wider text-[var(--text-primary)]"
              >
                Safe Copy
              </span>
            </div>
          </div>

          {/* Slab 3: Metadata (violet/teal key/value rows) */}
          <div className="gb-slab gb-slab-meta flex flex-col justify-between p-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div
                  className="h-1.5 w-10 rounded-[3px]"
                  style={{ backgroundColor: "var(--teal)" }}
                />
                <div
                  className="h-1.5 w-16 rounded-[3px]"
                  style={{ backgroundColor: "var(--glass-border-strong)" }}
                />
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="h-1.5 w-12 rounded-[3px]"
                  style={{ backgroundColor: "var(--teal)" }}
                />
                <div
                  className="h-1.5 w-14 rounded-[3px]"
                  style={{ backgroundColor: "var(--glass-border-strong)" }}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--accent)" }}
              />
              <span
                data-slab-label="metadata"
                className="font-mono-tech text-[10px] font-semibold tracking-wider"
                style={{ color: "var(--teal-bright)" }}
              >
                Metadata
              </span>
            </div>
          </div>

          {/* Slab 2: Hidden text (teal-violet dashed lines + scan line) */}
          <div className="gb-slab gb-slab-hidden flex flex-col justify-between p-3">
            <div className="space-y-2">
              <div
                className="h-3 w-4/5 rounded-[4px] border border-dashed"
                style={{
                  borderColor: "var(--teal)",
                  backgroundColor: "rgba(159, 240, 236, 0.16)",
                }}
              />
              <div
                className="h-3.5 w-3/4 rounded-[4px] border border-dashed"
                style={{
                  borderColor: "var(--accent)",
                  backgroundColor: "rgba(111, 90, 220, 0.24)",
                }}
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--teal)" }}
              />
              <span
                data-slab-label="hidden"
                className="font-mono-tech text-[10px] font-semibold tracking-wider"
                style={{ color: "var(--teal)" }}
              >
                Hidden text
              </span>
            </div>
            <div className="gb-slab-scanline" />
          </div>

          {/* Slab 1 (top): Visible page with dark redaction bar */}
          <div className="gb-slab gb-slab-visible flex flex-col justify-between p-3">
            <div className="space-y-1.5">
              <div
                className="h-3.5 w-full rounded-[3px]"
                style={{ backgroundColor: "var(--glass-border-strong)" }}
              />
              <div
                className="h-1.5 w-5/6 rounded-[3px]"
                style={{ backgroundColor: "var(--glass-border)" }}
              />
              <div
                className="h-3 w-3/4 rounded-[3px] border"
                style={{
                  backgroundColor: "#09090b",
                  borderColor: "var(--glass-border-strong)",
                }}
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--teal-bright)" }}
              />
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

      {/* Bottom-right clickable glass card overlapping the lower-right outer edge of the 3D stack */}
      <button
        type="button"
        data-glass-card="ai"
        onClick={() => onNavigateTab("ai-hijack")}
        className="gb-glass rounded-[18px] w-full max-w-[260px] lg:max-w-[244px] lg:absolute lg:bottom-[72px] lg:right-[36px] z-20 px-4 py-3 text-left cursor-pointer gb-enter gb-d6 hover:border-[var(--teal)] transition-colors"
      >
        <div className="flex items-center gap-2">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: "var(--teal)" }}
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
