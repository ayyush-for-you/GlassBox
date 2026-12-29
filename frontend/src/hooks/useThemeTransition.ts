import { flushSync } from "react-dom";
import type { ThemeMode } from "../types/scan";

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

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

function buildLiquidInkPolygon(
  cx: number,
  cy: number,
  radius: number,
  phase: number,
  wobbleStrength: number,
  vertices = 32,
): string {
  const points: string[] = [];
  for (let i = 0; i < vertices; i += 1) {
    const theta = (i / vertices) * Math.PI * 2;
    const wave =
      0.08 * Math.sin(5 * theta + phase) +
      0.045 * Math.cos(9 * theta - phase * 1.3) +
      0.025 * Math.sin(13 * theta + phase * 0.7);
    const r = radius * (1 + wave * wobbleStrength);
    const x = cx + Math.cos(theta) * r;
    const y = cy + Math.sin(theta) * r;
    points.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
  }
  return `polygon(${points.join(", ")})`;
}

function buildLiquidInkKeyframes(
  cx: number,
  cy: number,
  maxRadius: number,
): string[] {
  const stops: Array<{ scale: number; phase: number; wobble: number }> = [
    { scale: 0.0, phase: 0.0, wobble: 0.8 },
    { scale: 0.14, phase: 0.45, wobble: 1.0 },
    { scale: 0.34, phase: 0.9, wobble: 1.0 },
    { scale: 0.56, phase: 1.35, wobble: 0.85 },
    { scale: 0.78, phase: 1.8, wobble: 0.55 },
    { scale: 0.95, phase: 2.1, wobble: 0.2 },
    { scale: 1.0, phase: 2.3, wobble: 0.0 },
  ];

  return stops.map((stop) =>
    buildLiquidInkPolygon(cx, cy, maxRadius * stop.scale, stop.phase, stop.wobble),
  );
}

/**
 * Spreads the new theme outward from the toggle button with an organic liquid-ink
 * clip-path edge via the View Transitions API. Falls back cleanly to an expanding
 * circle if polygon animation fails, and switches immediately under reduced motion
 * or when View Transitions are unavailable.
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
    ) * 1.15;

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
        duration: 480,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        pseudoElement: "::view-transition-new(root)",
      };

      try {
        document.documentElement.animate(
          { clipPath: buildLiquidInkKeyframes(cx, cy, maxRadius) },
          timing,
        );
      } catch {
        // Fallback to a simple expanding circle if polygon interpolation fails.
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`,
              `circle(${maxRadius.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`,
            ],
          },
          timing,
        );
      }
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
