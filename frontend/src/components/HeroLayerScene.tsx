import { useRef, useState } from "react";
import type { AppTab } from "../types/scan";

type ScannerLayer = "visible" | "hidden" | "metadata" | "safe";

interface HeroLayerSceneProps {
  onSelectFileClick: () => void;
  onSelectFile?: (file: File) => void;
  onNavigateTab?: (tab: AppTab) => void;
}

export function HeroLayerScene({
  onSelectFileClick,
  onSelectFile,
}: HeroLayerSceneProps) {
  const [activeLayer, setActiveLayer] = useState<ScannerLayer | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = stageRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Number((nx * 10).toFixed(2)),
      y: Number((-ny * 8).toFixed(2)),
    });
  }

  function handlePointerLeave() {
    setTilt({ x: 0, y: 0 });
    setActiveLayer(null);
  }

  function layerProps(layer: ScannerLayer) {
    return {
      "data-active": activeLayer === layer ? "true" : "false",
      "data-dimmed":
        activeLayer !== null && activeLayer !== layer ? "true" : "false",
      onMouseEnter: () => setActiveLayer(layer),
      onMouseLeave: () => setActiveLayer(null),
    };
  }

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file && onSelectFile) {
          onSelectFile(file);
        }
      }}
      className="w-full h-full min-h-[410px] lg:min-h-[500px] relative flex flex-col items-center justify-center select-none"
    >
      {/* Whisper-thin leader beams pointing to layers (no boxes) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 640 480"
        preserveAspectRatio="xMidYMid meet"
        className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none z-20"
      >
        <g style={{ opacity: activeLayer === null || activeLayer === "hidden" ? 0.92 : 0.25, transition: "opacity 200ms ease" }}>
          <polyline
            points="406,198 456,126 492,126"
            fill="none"
            stroke="var(--slab-leader-hidden)"
            strokeWidth="1"
          />
          <circle cx="406" cy="198" r="3" fill="var(--slab-leader-hidden-dot)" />
          <circle cx="492" cy="126" r="2.2" fill="var(--slab-leader-hidden-end)" />
        </g>

        <g style={{ opacity: activeLayer === null || activeLayer === "metadata" ? 0.92 : 0.25, transition: "opacity 200ms ease" }}>
          <polyline
            points="224,274 176,332 138,332"
            fill="none"
            stroke="var(--slab-leader-meta)"
            strokeWidth="1"
          />
          <circle cx="224" cy="274" r="3" fill="var(--slab-leader-meta-dot)" />
          <circle cx="138" cy="332" r="2.2" fill="var(--slab-leader-meta-end)" />
        </g>

        <g style={{ opacity: activeLayer === null || activeLayer === "safe" ? 0.92 : 0.25, transition: "opacity 200ms ease" }}>
          <polyline
            points="396,338 442,386 484,386"
            fill="none"
            stroke="var(--slab-leader-safe)"
            strokeWidth="1"
          />
          <circle cx="396" cy="338" r="3" fill="var(--slab-leader-safe-dot)" />
          <circle cx="484" cy="386" r="2.2" fill="var(--slab-leader-safe-end)" />
        </g>
      </svg>

      {/* Borderless callouts */}
      <button
        type="button"
        {...layerProps("hidden")}
        onClick={onSelectFileClick}
        className="hidden lg:flex flex-col items-start text-left absolute top-[19%] right-[1%] z-30 bg-transparent border-0 p-1 cursor-pointer gb-enter gb-d5"
        style={{ opacity: activeLayer === null || activeLayer === "hidden" ? 1 : 0.35, transition: "opacity 200ms ease" }}
      >
        <span
          className="text-[11px] font-semibold tracking-[0.04em]"
          style={{ color: "var(--tone-callout-hidden)" }}
        >
          Hidden text
        </span>
        <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
          0.5pt invisible
        </span>
      </button>

      <button
        type="button"
        {...layerProps("metadata")}
        onClick={onSelectFileClick}
        className="hidden lg:flex flex-col items-end text-right absolute bottom-[24%] left-[1%] z-30 bg-transparent border-0 p-1 cursor-pointer gb-enter gb-d5"
        style={{ opacity: activeLayer === null || activeLayer === "metadata" ? 1 : 0.35, transition: "opacity 200ms ease" }}
      >
        <span
          className="text-[11px] font-semibold tracking-[0.04em]"
          style={{ color: "var(--tone-ocean)" }}
        >
          EXIF GPS
        </span>
        <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
          28.61&deg; N
        </span>
      </button>

      <button
        type="button"
        {...layerProps("safe")}
        onClick={onSelectFileClick}
        className="hidden lg:flex flex-col items-start text-left absolute bottom-[12%] right-[1%] z-30 bg-transparent border-0 p-1 cursor-pointer gb-enter gb-d6"
        style={{ opacity: activeLayer === null || activeLayer === "safe" ? 1 : 0.35, transition: "opacity 200ms ease" }}
      >
        <span
          className="text-[11px] font-semibold tracking-[0.04em]"
          style={{ color: "var(--tone-callout-safe)" }}
        >
          Safe Copy
        </span>
        <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
          SHA-256 verified
        </span>
      </button>

      {/* Holographic luminous 4-slab isometric stack */}
      <div
        onClick={onSelectFileClick}
        className="gb-slab-viewport gb-enter gb-d4 min-h-[320px] lg:min-h-0 relative z-10 cursor-pointer"
        aria-label="Isometric stack of four layers: Visible page, Hidden text, Metadata, and Safe Copy"
      >
        <div
          className="gb-slab-stack"
          style={
            {
              "--tilt-x": `${tilt.x}deg`,
              "--tilt-y": `${tilt.y}deg`,
            } as React.CSSProperties
          }
        >
          {/* Slab 4 (bottom): Safe Copy */}
          <div
            {...layerProps("safe")}
            className="gb-slab gb-slab-safe flex flex-col justify-between p-4"
          >
            <div className="space-y-2">
              <div className="h-2.5 w-3/4 rounded-[3px]" style={{ backgroundColor: "var(--slab-safe-bar)" }} />
              <div className="h-1.5 w-full rounded-[2px]" style={{ backgroundColor: "var(--slab-safe-line)" }} />
              <div className="h-1.5 w-2/3 rounded-[2px]" style={{ backgroundColor: "var(--slab-safe-line2)" }} />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--slab-safe-dot)", boxShadow: "var(--slab-safe-dot-glow)" }}
              />
              <span
                data-slab-label="safe"
                className="font-mono-tech text-[10px] font-medium tracking-wider"
                style={{ color: "var(--slab-safe-ink)" }}
              >
                Safe Copy
              </span>
            </div>
          </div>

          {/* Slab 3: Metadata */}
          <div
            {...layerProps("metadata")}
            className="gb-slab gb-slab-meta flex flex-col justify-between p-4"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-11 rounded-[2px]" style={{ backgroundColor: "var(--slab-meta-bar1)" }} />
                <div className="h-1.5 w-16 rounded-[2px]" style={{ backgroundColor: "var(--slab-meta-line)" }} />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-14 rounded-[2px]" style={{ backgroundColor: "var(--slab-meta-bar2)" }} />
                <div className="h-1.5 w-12 rounded-[2px]" style={{ backgroundColor: "var(--slab-meta-line2)" }} />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-8 rounded-[2px]" style={{ backgroundColor: "var(--slab-meta-bar3)" }} />
                <div className="h-1.5 w-20 rounded-[2px]" style={{ backgroundColor: "var(--slab-meta-line3)" }} />
              </div>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--slab-meta-dot)", boxShadow: "var(--slab-meta-dot-glow)" }}
              />
              <span
                data-slab-label="metadata"
                className="font-mono-tech text-[10px] font-medium tracking-wider"
                style={{ color: "var(--slab-meta-ink)" }}
              >
                Metadata
              </span>
            </div>
          </div>

          {/* Slab 2: Hidden text (sweeping cyan optical beam) */}
          <div
            {...layerProps("hidden")}
            className="gb-slab gb-slab-hidden flex flex-col justify-between p-4"
          >
            <div className="space-y-2.5">
              <div
                className="h-3 w-4/5 rounded-[3px] border border-dashed"
                style={{
                  borderColor: "var(--slab-hidden-b1)",
                  backgroundColor: "var(--slab-hidden-bg1)",
                }}
              />
              <div
                className="h-3 w-3/5 rounded-[3px] border border-dashed"
                style={{
                  borderColor: "var(--slab-hidden-b2)",
                  backgroundColor: "var(--slab-hidden-bg2)",
                }}
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--slab-hidden-dot)", boxShadow: "var(--slab-hidden-dot-glow)" }}
              />
              <span
                data-slab-label="hidden"
                className="font-mono-tech text-[10px] font-medium tracking-wider"
                style={{ color: "var(--slab-hidden-ink)" }}
              >
                Hidden text
              </span>
            </div>
            <div className="gb-optical-sweep" />
          </div>

          {/* Slab 1 (top): Visible page */}
          <div
            {...layerProps("visible")}
            className="gb-slab gb-slab-visible flex flex-col justify-between p-4"
          >
            <div className="space-y-2">
              <div className="h-3.5 w-3/4 rounded-[3px]" style={{ backgroundColor: "var(--slab-vis-bar)" }} />
              <div className="h-1.5 w-full rounded-[2px]" style={{ backgroundColor: "var(--slab-vis-line)" }} />
              <div className="h-1.5 w-5/6 rounded-[2px]" style={{ backgroundColor: "var(--slab-vis-line2)" }} />
              <div
                className="h-3 w-2/3 rounded-[3px]"
                style={{ backgroundColor: "var(--slab-vis-box)" }}
              />
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: "var(--slab-vis-dot)", boxShadow: "var(--slab-vis-dot-glow)" }}
              />
              <span
                data-slab-label="visible"
                className="font-mono-tech text-[10px] font-medium tracking-wider"
                style={{ color: "var(--slab-vis-ink)" }}
              >
                Visible page
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Compact inline labels on mobile/tablet */}
      <div className="flex lg:hidden flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-3 text-[11px] font-mono-tech">
        <span style={{ color: "var(--tone-callout-hidden)" }}>Hidden text &middot; 0.5pt</span>
        <span style={{ color: "var(--tone-ocean)" }}>EXIF GPS &middot; 28.61&deg; N</span>
        <span style={{ color: "var(--tone-callout-safe)" }}>Safe Copy &middot; SHA-256</span>
      </div>
    </div>
  );
}
