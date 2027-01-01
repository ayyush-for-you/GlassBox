interface ScanLoaderProps {
  filename: string | null;
}

const LAYERS = [
  {
    index: "01",
    label: "Visible page",
    detail: "Rendered ink, layout, and header graphics",
  },
  {
    index: "02",
    label: "Hidden text",
    detail: "Low-contrast, tiny, off-page, and overlay text",
  },
  {
    index: "03",
    label: "Metadata",
    detail: "Info fields, XMP XML, annotations, attachments",
  },
];

export function ScanLoader({ filename }: ScanLoaderProps) {
  return (
    <section
      role="status"
      aria-live="polite"
      aria-label="Scanning file layers"
      className="py-10 border-t border-b border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-center gap-8 sm:gap-12 cf-fade-in"
    >
      {/* Flat 2D stacked sheets with thin lines — no glow, no heavy 3D */}
      <div className="cf-sheets shrink-0" aria-hidden="true">
        <div className="cf-sheet cf-sheet-back p-2.5 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className="h-1 w-10 bg-[var(--border-strong)]" />
            <div className="h-1 w-14 bg-[var(--border-subtle)]" />
          </div>
          <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">03</span>
        </div>

        <div className="cf-sheet cf-sheet-mid p-2.5 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className="h-2 w-full border border-dashed border-[var(--accent)]" />
            <div className="h-1 w-3/4 bg-[var(--border-strong)]" />
          </div>
          <span className="font-mono-tech text-[9px] text-[var(--text-muted)]">02</span>
        </div>

        <div className="cf-sheet cf-sheet-front p-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="h-2.5 w-full bg-[var(--border-strong)]" />
            <div className="space-y-1">
              <div className="h-1 w-5/6 bg-[var(--border-subtle)]" />
              <div className="h-1 w-full bg-[var(--border-subtle)]" />
              <div className="h-1 w-2/3 bg-[var(--border-subtle)]" />
            </div>
            <div className="pt-1 border-t border-[var(--border-subtle)] space-y-1">
              <div className="h-1 w-4/5 bg-[var(--border-subtle)]" />
              <div className="h-1 w-1/2 bg-[var(--border-strong)]" />
            </div>
          </div>
          <span className="font-mono-tech text-[9px] text-[var(--text-primary)]">01</span>
          <div className="cf-sheet-scanline" />
        </div>
      </div>

      <div className="min-w-0 max-w-sm space-y-3">
        <div className="space-y-1">
          <p className="font-display text-xl font-semibold text-[var(--text-primary)] m-0">
            Scanning file layers
          </p>
          {filename && (
            <p className="font-mono-tech text-xs text-[var(--text-secondary)] truncate m-0">
              {filename}
            </p>
          )}
          <p className="text-xs text-[var(--text-muted)] m-0">
            Waiting for the server response. Results appear as soon as the scan completes.
          </p>
        </div>

        <ul className="border-t border-[var(--border-subtle)] pt-2.5 space-y-1.5 list-none p-0 m-0">
          {LAYERS.map((layer) => (
            <li key={layer.index} className="flex items-baseline gap-2.5 text-xs">
              <span className="font-mono-tech font-semibold text-[var(--accent)] shrink-0">
                {layer.index}
              </span>
              <span className="font-medium text-[var(--text-primary)] shrink-0">
                {layer.label}
              </span>
              <span className="text-[var(--text-muted)]">{layer.detail}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
