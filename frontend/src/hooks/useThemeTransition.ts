import { flushSync } from "react-dom";
import type { ThemeMode } from "../types/scan";

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

interface Point {
  x: number;
  y: number;
}

interface SplashSpec {
  angle: number;
  leadFactor: number;
  peakRadius: number;
  stretch: number;
  phase: number;
  delay: number;
}

const MAIN_VERTICES = 16;

// Fixed deterministic angles so ink splashes shoot ahead of the main wave smoothly.
const SPLASHES: SplashSpec[] = [
  { angle: 0.24, leadFactor: 1.24, peakRadius: 24, stretch: 1.38, phase: 0.4, delay: 0.04 },
  { angle: 0.78, leadFactor: 1.34, peakRadius: 34, stretch: 1.52, phase: 1.1, delay: 0.02 },
  { angle: 1.32, leadFactor: 1.18, peakRadius: 18, stretch: 1.3, phase: 2.0, delay: 0.06 },
  { angle: 1.88, leadFactor: 1.32, peakRadius: 30, stretch: 1.48, phase: 2.7, delay: 0.03 },
  { angle: 2.42, leadFactor: 1.22, peakRadius: 20, stretch: 1.35, phase: 3.4, delay: 0.05 },
  { angle: 2.95, leadFactor: 1.38, peakRadius: 36, stretch: 1.55, phase: 4.1, delay: 0.01 },
  { angle: 3.55, leadFactor: 1.26, peakRadius: 26, stretch: 1.42, phase: 4.9, delay: 0.04 },
  { angle: 4.12, leadFactor: 1.2, peakRadius: 16, stretch: 1.28, phase: 5.5, delay: 0.07 },
  { angle: 4.78, leadFactor: 1.3, peakRadius: 28, stretch: 1.44, phase: 0.9, delay: 0.02 },
  { angle: 5.55, leadFactor: 1.25, peakRadius: 22, stretch: 1.36, phase: 1.8, delay: 0.05 },
];

let transitionActive = false;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getOrigin(event: React.MouseEvent<HTMLButtonElement>): { cx: number; cy: number } {
  const rect = event.currentTarget.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    return {
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
    };
  }
  if (event.clientX > 0 || event.clientY > 0) {
    return { cx: event.clientX, cy: event.clientY };
  }
  return { cx: window.innerWidth - 40, cy: 24 };
}

function fmt(n: number): string {
  return n.toFixed(1);
}

/** Convert a closed ring of points into smooth cubic-Bezier path commands. */
function closedSmoothPath(pts: Point[]): string {
  const n = pts.length;
  const parts: string[] = [`M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    parts.push(`C ${fmt(cp1x)} ${fmt(cp1y)} ${fmt(cp2x)} ${fmt(cp2y)} ${fmt(p2.x)} ${fmt(p2.y)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

function buildMainBlobPoints(
  cx: number,
  cy: number,
  radius: number,
  phase: number,
  wobble: number,
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < MAIN_VERTICES; i += 1) {
    const theta = (i / MAIN_VERTICES) * Math.PI * 2;
    const wave =
      0.22 * Math.sin(3 * theta + phase) +
      0.14 * Math.cos(5 * theta - phase * 1.4) +
      0.09 * Math.sin(7 * theta + phase * 0.85);
    const scale = Math.max(0.62, 1 + wave * wobble);
    const r = radius * scale;
    pts.push({
      x: cx + Math.cos(theta) * r,
      y: cy + Math.sin(theta) * r,
    });
  }
  return pts;
}

function buildSplashDropletPath(
  cx: number,
  cy: number,
  mainRadius: number,
  progress: number,
  splash: SplashSpec,
): string {
  // Smooth bell curve so droplets shoot ahead mid-sweep and merge cleanly back into the wave.
  const t = Math.max(0, Math.min(1, (progress - splash.delay) / (1 - splash.delay)));
  const leadWindow = Math.sin(t * Math.PI);
  const dropletRadius =
    progress <= 0.01 || progress >= 0.99
      ? 0.6
      : Math.max(0.6, splash.peakRadius * leadWindow * (0.45 + 0.55 * progress));
  const dist =
    progress <= 0.01
      ? 0.6
      : progress >= 0.9
        ? mainRadius * 0.45
        : mainRadius * (1 + (splash.leadFactor - 1) * leadWindow) + dropletRadius * 0.35;

  const dx = Math.cos(splash.angle);
  const dy = Math.sin(splash.angle);
  const sx = cx + dx * dist;
  const sy = cy + dy * dist;

  // 4-point teardrop/ink-drop oriented along the radial travel vector.
  const px = -dy;
  const py = dx;
  const pts: Point[] = [];
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2;
    const localR = dropletRadius * (1 + 0.14 * Math.sin(2 * a + splash.phase));
    const along = Math.cos(a) * localR * splash.stretch;
    const across = Math.sin(a) * localR * 0.88;
    pts.push({
      x: sx + dx * along + px * across,
      y: sy + dy * along + py * across,
    });
  }
  return closedSmoothPath(pts);
}

function buildLiquidSplashKeyframes(
  cx: number,
  cy: number,
  maxRadius: number,
): string[] {
  const stops: Array<{ progress: number; scale: number; phase: number; wobble: number }> = [
    { progress: 0.0, scale: 0.002, phase: 0.0, wobble: 0.5 },
    { progress: 0.18, scale: 0.19, phase: 0.55, wobble: 1.0 },
    { progress: 0.38, scale: 0.42, phase: 1.15, wobble: 1.12 },
    { progress: 0.58, scale: 0.64, phase: 1.75, wobble: 1.0 },
    { progress: 0.78, scale: 0.84, phase: 2.2, wobble: 0.55 },
    { progress: 0.92, scale: 0.98, phase: 2.55, wobble: 0.18 },
    { progress: 1.0, scale: 1.18, phase: 2.8, wobble: 0.0 },
  ];

  return stops.map((stop) => {
    const mainR = maxRadius * stop.scale;
    const mainPath = closedSmoothPath(
      buildMainBlobPoints(cx, cy, mainR, stop.phase, stop.wobble),
    );
    const dropletPaths = SPLASHES.map((splash) =>
      buildSplashDropletPath(cx, cy, mainR, stop.progress, splash),
    );
    return `path("${mainPath} ${dropletPaths.join(" ")}")`;
  });
}

function buildFallbackLiquidPolygon(
  cx: number,
  cy: number,
  radius: number,
  phase: number,
  wobble: number,
  vertices = 72,
): string {
  const points: string[] = [];
  for (let i = 0; i < vertices; i += 1) {
    const theta = (i / vertices) * Math.PI * 2;
    const wave =
      0.2 * Math.sin(4 * theta + phase) +
      0.12 * Math.cos(7 * theta - phase * 1.4) +
      0.08 * Math.sin(13 * theta + phase * 0.8);
    const r = radius * Math.max(0.65, 1 + wave * wobble);
    points.push(`${fmt(cx + Math.cos(theta) * r)}px ${fmt(cy + Math.sin(theta) * r)}px`);
  }
  return `polygon(${points.join(", ")})`;
}

/**
 * Spreads the new theme outward from the toggle button with an irregular liquid-ink
 * edge and detached splash droplets via the View Transitions API.
 * Falls back to a high-amplitude liquid polygon, then a simple circle, and
 * switches immediately under prefers-reduced-motion.
 */
export function runThemeTransition(
  event: React.MouseEvent<HTMLButtonElement>,
  nextTheme: ThemeMode,
  applyTheme: (theme: ThemeMode) => void,
): void {
  const doc = document as DocumentWithViewTransition;

  if (
    prefersReducedMotion() ||
    typeof doc.startViewTransition !== "function" ||
    transitionActive
  ) {
    applyTheme(nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    return;
  }

  const { cx, cy } = getOrigin(event);
  const maxRadius =
    Math.hypot(
      Math.max(cx, window.innerWidth - cx),
      Math.max(cy, window.innerHeight - cy),
    ) * 1.25;

  transitionActive = true;

  let transition: ViewTransitionLike;
  try {
    transition = doc.startViewTransition(() => {
      flushSync(() => {
        applyTheme(nextTheme);
      });
      document.documentElement.setAttribute("data-theme", nextTheme);
    });
  } catch {
    transitionActive = false;
    applyTheme(nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    return;
  }

  transition.ready
    .then(() => {
      const timing: KeyframeAnimationOptions = {
        duration: 620,
        easing: "cubic-bezier(0.18, 0.9, 0.28, 1)",
        pseudoElement: "::view-transition-new(root)",
      };

      try {
        document.documentElement.animate(
          { clipPath: buildLiquidSplashKeyframes(cx, cy, maxRadius) },
          timing,
        );
        return;
      } catch {
        // Fallback 1: high-amplitude irregular polygon.
      }

      try {
        document.documentElement.animate(
          {
            clipPath: [
              buildFallbackLiquidPolygon(cx, cy, 0, 0.0, 0.6),
              buildFallbackLiquidPolygon(cx, cy, maxRadius * 0.28, 0.8, 1.0),
              buildFallbackLiquidPolygon(cx, cy, maxRadius * 0.62, 1.6, 0.95),
              buildFallbackLiquidPolygon(cx, cy, maxRadius * 0.92, 2.2, 0.35),
              buildFallbackLiquidPolygon(cx, cy, maxRadius * 1.15, 2.6, 0.0),
            ],
          },
          timing,
        );
        return;
      } catch {
        // Fallback 2: expanding circle.
      }

      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${fmt(cx)}px ${fmt(cy)}px)`,
            `circle(${fmt(maxRadius)}px at ${fmt(cx)}px ${fmt(cy)}px)`,
          ],
        },
        timing,
      );
    })
    .catch(() => {
      // Transition aborted or unsupported pseudo-element animation; theme is already applied.
    });

  transition.finished
    .catch(() => {
      // Ignore abort rejections on rapid toggles.
    })
    .finally(() => {
      transitionActive = false;
    });
}
