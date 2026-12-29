interface ScanLoaderProps {
  filename: string | null;
}

const LAYERS = [
  {
    index: "01",
    label: "VISIBLE PAGE",
    detail: "Rendered ink, layout, and header graphics",
    accent: "var(--text-primary)",
  },
  {
    index: "02",
    label: "HIDDEN TEXT",
    detail: "Low-contrast, tiny, off-page, and overlay text",
    accent: "var(--accent-cyan)",
  },
  {
    index: "03",
    label: "METADATA",
    detail: "Info fields, XMP XML, annotations, attachments",
    accent: "var(--text-secondary)",
  },
];

export function ScanLoader({ filename }: ScanLoaderProps) {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Scanning PDF layers"
      className="border rounded-[2px] px-6 py-7 min-h-[248px] flex flex-col md:flex-row items-center justify-center gap-8 md:gap-12 overflow-hidden"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div className="gb-stage shrink-0" aria-hidden="true">
        <div className="gb-stack">
          {/* Bottom plane: Metadata */}
          <div className="gb-layer gb-layer-meta">
            <div className="flex items-center justify-between px-2.5 pt-2">
              <span className="font-mono-tech text-[8px] tracking-wider text-[var(--text-muted)]">
                03 METADATA
              </span>
              <span className="w-1.5 h-1.5 bg-[var(--text-muted)]" />
            </div>
            <div className="px-2.5 pt-3 space-y-2">
              <div className="flex items-center gap-1.5">
                <div className="h-1.5 w-8 bg-[var(--border-strong)]" />
                <div className="h-1.5 w-14 bg-[var(--border-subtle)]" />
              </div>
              <div className="flex items-center gap-1.5">
                <div className="h-1.5 w-10 bg-[var(--border-strong)]" />
                <div className="h-1.5 w-11 bg-[var(--border-subtle)]" />
              </div>
              <div className="flex items-center gap-1.5">
                <div className="h-1.5 w-7 bg-[var(--border-strong)]" />
                <div className="h-1.5 w-16 bg-[var(--border-subtle)]" />
              </div>
            </div>
          </div>

          {/* Middle plane: Hidden text layer */}
          <div className="gb-layer gb-layer-hidden">
            <div className="flex items-center justify-between px-2.5 pt-2">
              <span className="font-mono-tech text-[8px] tracking-wider text-[var(--accent-cyan-strong)]">
                02 HIDDEN TEXT
              </span>
              <span className="w-1.5 h-1.5 bg-[var(--accent-cyan)]" />
            </div>
            <div className="px-2.5 pt-3 space-y-2.5">
              <div
                className="h-2.5 w-full border border-dashed"
                style={{
                  borderColor: "var(--risk-high)",
                  backgroundColor: "var(--risk-high-soft)",
                }}
              />
              <div className="space-y-1.5">
                <div
                  className="h-1.5 w-4/5 border border-dashed"
                  style={{ borderColor: "var(--accent-cyan)" }}
                />
                <div
                  className="h-1.5 w-3/5 border border-dashed"
                  style={{
                    borderColor: "var(--risk-medium)",
                    backgroundColor: "var(--risk-medium-soft)",
                  }}
                />
              </div>
              <div
                className="h-3.5 w-2/3 border border-dashed"
                style={{
                  borderColor: "var(--risk-high)",
                  backgroundColor: "var(--risk-high-soft)",
                }}
              />
            </div>
            <div className="gb-scanline" />
          </div>

          {/* Top plane: Visible page */}
          <div className="gb-layer gb-layer-visible">
            <div className="flex items-center justify-between px-2.5 pt-2">
              <span className="font-mono-tech text-[8px] tracking-wider text-[var(--text-primary)]">
                01 VISIBLE PAGE
              </span>
              <span className="w-1.5 h-1.5 bg-[var(--text-secondary)]" />
            </div>
            <div className="px-2.5 pt-2.5 space-y-2">
              <div className="h-4 w-full bg-[var(--border-strong)]" />
              <div className="space-y-1.5 pt-0.5">
                <div className="h-1.5 w-5/6 bg-[var(--border-subtle)]" />
                <div className="h-1.5 w-full bg-[var(--border-subtle)]" />
                <div className="h-1.5 w-2/3 bg-[var(--border-subtle)]" />
              </div>
              <div className="pt-1 border-t border-[var(--border-subtle)] space-y-1.5">
                <div className="h-1.5 w-3/4 bg-[var(--border-subtle)]" />
                <div className="h-1.5 w-1/2 bg-[var(--border-strong)]" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="min-w-0 max-w-sm space-y-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 bg-[var(--accent-cyan)]" />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Scanning PDF layers...
            </p>
          </div>
          {filename && (
            <p className="font-mono-tech text-xs text-[var(--text-secondary)] truncate">
              {filename}
            </p>
          )}
          <p className="text-[11px] text-[var(--text-muted)]">
            Waiting for server response. Results display as soon as the scan completes.
          </p>
        </div>

        <ul
          className="border-t pt-2.5 space-y-1.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {LAYERS.map((layer) => (
            <li key={layer.index} className="flex items-baseline gap-2.5 text-[11px]">
              <span
                className="font-mono-tech font-semibold shrink-0"
                style={{ color: layer.accent }}
              >
                {layer.index} {layer.label}
              </span>
              <span className="text-[var(--text-secondary)]">{layer.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
