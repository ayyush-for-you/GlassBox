interface IsoPoint {
  x: number;
  y: number;
}

const OX = 195;
const OY_TOP = 18;
const OY_MID = 134;
const OY_BOT = 250;

const LABEL_X = 568;
const LABEL_W = 304;
const LABEL_H = 68;

function iso(ox: number, oy: number, u: number, v: number): IsoPoint {
  return {
    x: ox + u * 290 - v * 150,
    y: oy + u * 42 + v * 48,
  };
}

function quad(
  ox: number,
  oy: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): string {
  const p0 = iso(ox, oy, u0, v0);
  const p1 = iso(ox, oy, u1, v0);
  const p2 = iso(ox, oy, u1, v1);
  const p3 = iso(ox, oy, u0, v1);
  return `${p0.x.toFixed(1)},${p0.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)} ${p3.x.toFixed(1)},${p3.y.toFixed(1)}`;
}

const TOP_ANCHOR = iso(OX, OY_TOP, 1, 0.5);
const MID_ANCHOR = iso(OX, OY_MID, 1, 0.5);
const BOT_ANCHOR = iso(OX, OY_BOT, 1, 0.5);

const SCAN_P0 = iso(OX, OY_MID, 0.02, 0.06);
const SCAN_P1 = iso(OX, OY_MID, 0.98, 0.06);

const META_ROWS: Array<{ v0: number; v1: number; valEnd: number }> = [
  { v0: 0.14, v1: 0.23, valEnd: 0.84 },
  { v0: 0.35, v1: 0.44, valEnd: 0.72 },
  { v0: 0.56, v1: 0.65, valEnd: 0.88 },
  { v0: 0.77, v1: 0.86, valEnd: 0.66 },
];

export function HeroLayerScene() {
  return (
    <section
      aria-label="How a PDF can hide content"
      className="w-full max-w-[940px] border rounded-[4px] flex flex-col overflow-hidden"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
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

      <div className="px-3 py-2 flex items-center justify-center">
        <svg
          viewBox="0 0 900 364"
          className="w-full h-auto max-h-[372px] block overflow-visible"
          role="img"
          aria-label="Three separated PDF layers: visible page with a black redaction bar, hidden text with dashed lines including one under the redaction bar, and metadata key value rows."
        >
          {/* LAYER 03 (bottom): Metadata key/value rows */}
          <g className="gb-iso-bot">
            <polygon
              points={quad(OX, OY_BOT, 0, 0, 1, 1)}
              style={{
                fill: "var(--iso-meta-fill)",
                stroke: "var(--iso-meta-stroke)",
              }}
              strokeWidth="2"
            />
            {META_ROWS.map((row) => (
              <g key={row.v0}>
                <polygon
                  points={quad(OX, OY_BOT, 0.08, row.v0, 0.27, row.v1)}
                  style={{ fill: "var(--iso-meta-key)" }}
                />
                <polygon
                  points={quad(OX, OY_BOT, 0.3, row.v0 + 0.02, 0.32, row.v1 - 0.02)}
                  style={{ fill: "var(--iso-meta-stroke)" }}
                />
                <polygon
                  points={quad(OX, OY_BOT, 0.35, row.v0, row.valEnd, row.v1)}
                  style={{ fill: "var(--iso-meta-val)" }}
                />
              </g>
            ))}

            {/* Connector touching both layer right edge and label left edge */}
            <line
              x1={BOT_ANCHOR.x}
              y1={BOT_ANCHOR.y}
              x2={LABEL_X}
              y2={BOT_ANCHOR.y}
              style={{ stroke: "var(--iso-connector)" }}
              strokeWidth="1.75"
            />
            <rect
              x={BOT_ANCHOR.x - 3}
              y={BOT_ANCHOR.y - 3}
              width="6"
              height="6"
              style={{ fill: "var(--iso-meta-key)" }}
            />

            {/* Label 03 */}
            <g>
              <rect
                x={LABEL_X}
                y={BOT_ANCHOR.y - LABEL_H / 2}
                width={LABEL_W}
                height={LABEL_H}
                rx="2"
                style={{
                  fill: "var(--bg-elevated)",
                  stroke: "var(--border-strong)",
                }}
                strokeWidth="1.5"
              />
              <rect
                x={LABEL_X + 14}
                y={BOT_ANCHOR.y - 16}
                width="8"
                height="8"
                style={{ fill: "var(--iso-meta-key)" }}
              />
              <text
                x={LABEL_X + 30}
                y={BOT_ANCHOR.y - 8}
                fontSize="12"
                fontWeight="600"
                letterSpacing="0.8"
                style={{
                  fill: "var(--text-primary)",
                  fontFamily:
                    '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
                }}
              >
                03 METADATA
              </text>
              <text
                x={LABEL_X + 30}
                y={BOT_ANCHOR.y + 14}
                fontSize="11.5"
                style={{
                  fill: "var(--text-secondary)",
                  fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
                }}
              >
                Document info &amp; key/value fields
              </text>
            </g>
          </g>

          {/* LAYER 02 (middle): Dashed hidden lines + text under redaction bar + flat vermilion scan line */}
          <g className="gb-iso-mid">
            <polygon
              points={quad(OX, OY_MID, 0, 0, 1, 1)}
              style={{
                fill: "var(--iso-hidden-fill)",
                stroke: "var(--iso-hidden-stroke)",
              }}
              strokeWidth="2"
            />
            {/* Dashed hidden lines */}
            <polygon
              points={quad(OX, OY_MID, 0.08, 0.16, 0.88, 0.25)}
              style={{
                fill: "var(--iso-hidden-bar)",
                stroke: "var(--iso-hidden-stroke)",
              }}
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
            <polygon
              points={quad(OX, OY_MID, 0.08, 0.35, 0.66, 0.44)}
              style={{
                fill: "none",
                stroke: "var(--iso-hidden-stroke)",
              }}
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
            {/* Dashed hidden-text box aligned directly under the top black redaction bar */}
            <polygon
              points={quad(OX, OY_MID, 0.08, 0.7, 0.78, 0.86)}
              style={{
                fill: "var(--iso-hidden-bar)",
                stroke: "#ea4b24",
              }}
              strokeWidth="2"
              strokeDasharray="6 4"
            />

            {/* Flat vermilion scan line (no glow) */}
            <line
              className="gb-iso-scanline"
              x1={SCAN_P0.x}
              y1={SCAN_P0.y}
              x2={SCAN_P1.x}
              y2={SCAN_P1.y}
              stroke="#ea4b24"
              strokeWidth="2.5"
            />

            {/* Connector touching both layer right edge and label left edge */}
            <line
              x1={MID_ANCHOR.x}
              y1={MID_ANCHOR.y}
              x2={LABEL_X}
              y2={MID_ANCHOR.y}
              stroke="#ea4b24"
              strokeWidth="1.75"
            />
            <rect
              x={MID_ANCHOR.x - 3}
              y={MID_ANCHOR.y - 3}
              width="6"
              height="6"
              fill="#ea4b24"
            />

            {/* Label 02 */}
            <g>
              <rect
                x={LABEL_X}
                y={MID_ANCHOR.y - LABEL_H / 2}
                width={LABEL_W}
                height={LABEL_H}
                rx="2"
                style={{ fill: "var(--bg-elevated)" }}
                stroke="#ea4b24"
                strokeWidth="1.5"
              />
              <rect
                x={LABEL_X}
                y={MID_ANCHOR.y - LABEL_H / 2}
                width="3.5"
                height={LABEL_H}
                fill="#ea4b24"
              />
              <rect
                x={LABEL_X + 14}
                y={MID_ANCHOR.y - 16}
                width="8"
                height="8"
                fill="#ea4b24"
              />
              <text
                x={LABEL_X + 30}
                y={MID_ANCHOR.y - 8}
                fontSize="12"
                fontWeight="600"
                letterSpacing="0.8"
                style={{
                  fill: "var(--text-primary)",
                  fontFamily:
                    '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
                }}
              >
                02 HIDDEN TEXT
              </text>
              <text
                x={LABEL_X + 30}
                y={MID_ANCHOR.y + 14}
                fontSize="11.5"
                style={{
                  fill: "var(--text-secondary)",
                  fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
                }}
              >
                Dashed hidden lines &amp; text under bar
              </text>
            </g>
          </g>

          {/* LAYER 01 (top): Visible page with black redaction bar */}
          <g className="gb-iso-top">
            <polygon
              points={quad(OX, OY_TOP, 0, 0, 1, 1)}
              style={{
                fill: "var(--iso-page-fill)",
                stroke: "var(--iso-page-stroke)",
              }}
              strokeWidth="2"
            />
            <polygon
              points={quad(OX, OY_TOP, 0.08, 0.1, 0.92, 0.24)}
              style={{ fill: "var(--iso-header-fill)" }}
            />
            <polygon
              points={quad(OX, OY_TOP, 0.08, 0.34, 0.72, 0.39)}
              style={{ fill: "var(--iso-line-fill)" }}
            />
            <polygon
              points={quad(OX, OY_TOP, 0.08, 0.45, 0.86, 0.5)}
              style={{ fill: "var(--iso-line-fill)" }}
            />
            <polygon
              points={quad(OX, OY_TOP, 0.08, 0.56, 0.56, 0.61)}
              style={{ fill: "var(--iso-line-fill)" }}
            />
            {/* Black redaction bar */}
            <polygon
              points={quad(OX, OY_TOP, 0.08, 0.7, 0.78, 0.86)}
              style={{
                fill: "var(--iso-redaction-fill)",
                stroke: "var(--iso-redaction-stroke)",
              }}
              strokeWidth="1.5"
            />

            {/* Connector touching both layer right edge and label left edge */}
            <line
              x1={TOP_ANCHOR.x}
              y1={TOP_ANCHOR.y}
              x2={LABEL_X}
              y2={TOP_ANCHOR.y}
              style={{ stroke: "var(--iso-connector)" }}
              strokeWidth="1.75"
            />
            <rect
              x={TOP_ANCHOR.x - 3}
              y={TOP_ANCHOR.y - 3}
              width="6"
              height="6"
              style={{ fill: "var(--iso-page-stroke)" }}
            />

            {/* Label 01 */}
            <g>
              <rect
                x={LABEL_X}
                y={TOP_ANCHOR.y - LABEL_H / 2}
                width={LABEL_W}
                height={LABEL_H}
                rx="2"
                style={{
                  fill: "var(--bg-elevated)",
                  stroke: "var(--border-strong)",
                }}
                strokeWidth="1.5"
              />
              <rect
                x={LABEL_X + 14}
                y={TOP_ANCHOR.y - 16}
                width="8"
                height="8"
                style={{ fill: "var(--text-primary)" }}
              />
              <text
                x={LABEL_X + 30}
                y={TOP_ANCHOR.y - 8}
                fontSize="12"
                fontWeight="600"
                letterSpacing="0.8"
                style={{
                  fill: "var(--text-primary)",
                  fontFamily:
                    '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
                }}
              >
                01 VISIBLE PAGE
              </text>
              <text
                x={LABEL_X + 30}
                y={TOP_ANCHOR.y + 14}
                fontSize="11.5"
                style={{
                  fill: "var(--text-secondary)",
                  fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
                }}
              >
                Page content with black redaction bar
              </text>
            </g>
          </g>
        </svg>
      </div>
    </section>
  );
}
