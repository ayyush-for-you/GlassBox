const SCENE_LABELS = [
  {
    index: "01",
    title: "VISIBLE PAGE",
    detail: "Rendered ink, layout, and blackout boxes",
    accent: "var(--text-primary)",
    borderAccent: "var(--border-subtle)",
    highlight: false,
  },
  {
    index: "02",
    title: "HIDDEN TEXT",
    detail: "White, tiny, off-page, and hijack spans",
    accent: "#ea4b24",
    borderAccent: "#ea4b24",
    highlight: true,
  },
  {
    index: "03",
    title: "METADATA",
    detail: "Document info, XMP XML, annotations",
    accent: "var(--text-secondary)",
    borderAccent: "var(--border-subtle)",
    highlight: false,
  },
];

export function HeroLayerScene() {
  return (
    <section
      aria-label="How a PDF can hide content"
      className="w-full max-w-[960px] flex-1 min-h-0 border rounded-[4px] flex flex-col overflow-hidden"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      {/* Panel header with required illustration label */}
      <div
        className="shrink-0 px-3.5 py-1.5 border-b flex items-center justify-between gap-2"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)]">
          How a PDF can hide content
        </span>
        <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
          PDF LAYER DIAGRAM
        </span>
      </div>

      {/* Isometric 3D PDF layer stack + square labels beside each layer */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_288px] items-center px-4 sm:px-8 py-2 gap-4 overflow-hidden">
        <div className="gb-hero-stage" aria-hidden="true">
          <div className="gb-hero-stack">
            {/* Layer 03 (bottom): Metadata */}
            <div className="gb-hero-layer gb-hero-meta">
              <div className="flex items-center justify-between px-3 pt-2.5">
                <span className="font-mono-tech text-[8px] font-semibold tracking-wider text-[var(--text-muted)]">
                  03 METADATA
                </span>
                <span className="w-1.5 h-1.5 bg-[var(--text-muted)]" />
              </div>
              <div className="px-3 pt-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-10 bg-[var(--border-strong)]" />
                  <div className="h-1.5 w-16 bg-[var(--border-subtle)]" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-12 bg-[var(--border-strong)]" />
                  <div className="h-1.5 w-14 bg-[var(--border-subtle)]" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-9 bg-[var(--border-strong)]" />
                  <div className="h-1.5 w-20 bg-[var(--border-subtle)]" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-11 bg-[var(--border-strong)]" />
                  <div className="h-1.5 w-12 bg-[var(--border-subtle)]" />
                </div>
              </div>
            </div>

            {/* Layer 02 (middle): Hidden text + flat vermilion scan line */}
            <div className="gb-hero-layer gb-hero-hidden">
              <div className="flex items-center justify-between px-3 pt-2.5">
                <span className="font-mono-tech text-[8px] font-semibold tracking-wider text-[#ea4b24]">
                  02 HIDDEN TEXT
                </span>
                <span className="w-1.5 h-1.5 bg-[#ea4b24]" />
              </div>
              <div className="px-3 pt-4 space-y-3">
                <div
                  className="h-4 w-4/5 border border-dashed"
                  style={{
                    borderColor: "#ea4b24",
                    backgroundColor: "rgba(234, 75, 36, 0.14)",
                  }}
                />
                <div className="space-y-1.5">
                  <div
                    className="h-1.5 w-full border border-dashed"
                    style={{ borderColor: "#ea4b24" }}
                  />
                  <div
                    className="h-1.5 w-3/4 border border-dashed"
                    style={{
                      borderColor: "#d97706",
                      backgroundColor: "rgba(217, 119, 6, 0.12)",
                    }}
                  />
                </div>
                <div
                  className="h-5 w-full border border-dashed"
                  style={{
                    borderColor: "#ea4b24",
                    backgroundColor: "rgba(234, 75, 36, 0.14)",
                  }}
                />
              </div>
              <div className="gb-hero-scanline" />
            </div>

            {/* Layer 01 (top): Visible page with opaque blackout rectangle */}
            <div className="gb-hero-layer gb-hero-visible">
              <div className="flex items-center justify-between px-3 pt-2.5">
                <span className="font-mono-tech text-[8px] font-semibold tracking-wider text-[var(--text-primary)]">
                  01 VISIBLE PAGE
                </span>
                <span className="w-1.5 h-1.5 bg-[var(--text-secondary)]" />
              </div>
              <div className="px-3 pt-3 space-y-2.5">
                <div className="h-5 w-full bg-[var(--border-strong)]" />
                <div className="space-y-1.5">
                  <div className="h-1.5 w-5/6 bg-[var(--border-subtle)]" />
                  <div className="h-1.5 w-full bg-[var(--border-subtle)]" />
                  <div className="h-1.5 w-2/3 bg-[var(--border-subtle)]" />
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <div className="h-1.5 w-3/5 bg-[var(--border-subtle)]" />
                  <div className="h-4 w-4/5 bg-[#18181b] border border-[var(--border-strong)]" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Square callout labels beside the separated layers */}
        <ul className="m-0 p-0 list-none flex flex-col justify-center gap-2.5 min-w-0">
          {SCENE_LABELS.map((item) => (
            <li
              key={item.index}
              className="relative flex items-start gap-2.5 border rounded-[2px] px-3 py-2"
              style={{
                borderColor: item.borderAccent,
                borderLeftWidth: item.highlight ? "3px" : "1px",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <span
                aria-hidden="true"
                className="hidden md:block absolute -left-6 top-1/2 w-6 h-px"
                style={{
                  backgroundColor: item.highlight
                    ? "#ea4b24"
                    : "var(--border-strong)",
                }}
              />
              <span
                className="mt-1 inline-block w-2 h-2 shrink-0"
                style={{ backgroundColor: item.accent }}
              />
              <div className="min-w-0">
                <div className="font-mono-tech text-[11px] font-semibold tracking-wider text-[var(--text-primary)]">
                  {item.index} {item.title}
                </div>
                <p className="text-[11px] leading-snug text-[var(--text-secondary)] mt-0.5">
                  {item.detail}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
