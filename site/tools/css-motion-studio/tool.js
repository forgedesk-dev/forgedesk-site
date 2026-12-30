// Pure ES module for ForgeDesk CSS Motion & Easing Studio.
// Zero DOM access: every function runs identically in browsers and Node.js.
//
// Contents:
//   1. Constants, limits, presets and default state
//   2. Cubic-bezier math (Newton-Raphson + bisection fallback) & validation
//   3. Spring physics (analytic solution + RK4 numerical integration)
//   4. linear() easing generator + cubic-bezier fallback fitter
//   5. Keyframe validation, timeline helpers, selector sanitization
//   6. CSS / Tailwind v4 / WAAPI / reduced-motion generators
//   7. Easing-string validation, escaping and state normalization

/* ================================================================== */
/* 1. Constants, limits, presets and defaults                          */
/* ================================================================== */

export const BEZIER_LIMITS = {
  x: { min: 0, max: 1 },
  y: { min: -2, max: 3 },
  chart: { xMin: 0, xMax: 1, yMin: -0.5, yMax: 1.5 },
};

export const SPRING_LIMITS = {
  stiffness: { min: 1, max: 2000, step: 1 },
  damping: { min: 0, max: 200, step: 0.5 },
  mass: { min: 0.1, max: 20, step: 0.1 },
  initialVelocity: { min: -20, max: 20, step: 0.1 },
};

export const TIMING_LIMITS = {
  durationMs: { min: 50, max: 20000, step: 50 },
  delayMs: { min: 0, max: 10000, step: 25 },
  speeds: [0.25, 0.5, 1],
  iterations: ["1", "3", "infinite"],
  directions: ["normal", "reverse", "alternate", "alternate-reverse"],
  fillModes: ["none", "forwards", "backwards", "both"],
};

export const KEYFRAME_LIMITS = {
  translateX: { min: -2000, max: 2000, step: 1, unit: "px", label: "X" },
  translateY: { min: -2000, max: 2000, step: 1, unit: "px", label: "Y" },
  scale: { min: 0, max: 5, step: 0.01, unit: "", label: "Scale" },
  rotate: { min: -1440, max: 1440, step: 1, unit: "deg", label: "Rotate" },
  opacity: { min: 0, max: 1, step: 0.01, unit: "", label: "Opacity" },
  blur: { min: 0, max: 40, step: 0.5, unit: "px", label: "Blur" },
};

export const KEYFRAME_FIELDS = ["translateX", "translateY", "scale", "rotate", "opacity", "blur"];
export const MIN_KEYFRAMES = 2;
export const MAX_KEYFRAMES = 4;
export const SPRING_POINT_LIMITS = { min: 24, max: 48 };
export const DEFAULT_SETTLE_THRESHOLD = 0.001;

export const EASING_KEYWORDS = ["linear", "ease", "ease-in", "ease-out", "ease-in-out", "step-start", "step-end"];

export const DEFAULT_BEZIER = { x1: 0.22, y1: 1, x2: 0.36, y2: 1 };
export const DEFAULT_GHOST_BEZIER = { x1: 0.4, y1: 0, x2: 0.2, y2: 1 };
export const DEFAULT_SPRING = { stiffness: 180, damping: 20, mass: 1, initialVelocity: 0 };
export const DEFAULT_TIMING = { durationMs: 600, delayMs: 0, iterations: "1", direction: "normal", fillMode: "both", speed: 1, loop: false };
export const DEFAULT_SELECTOR = "motion-card";

export const DEFAULT_KEYFRAMES = [
  { offset: 0, translateX: 0, translateY: 28, scale: 0.96, rotate: 0, opacity: 0, blur: 6, bgColor: "" },
  { offset: 60, translateX: 0, translateY: -4, scale: 1.01, rotate: 0, opacity: 1, blur: 0, bgColor: "" },
  { offset: 100, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0, bgColor: "" },
];

export const DEFAULT_STATE = {
  tab: "bezier",
  exportTab: "timing",
  easingSource: "bezier",
  bezier: { ...DEFAULT_BEZIER },
  ghostBezier: { ...DEFAULT_GHOST_BEZIER },
  spring: { ...DEFAULT_SPRING },
  springPoints: 32,
  keyframes: DEFAULT_KEYFRAMES.map((kf) => ({ ...kf })),
  selector: DEFAULT_SELECTOR,
  timing: { ...DEFAULT_TIMING },
  compareLinear: true,
};

export const BEZIER_PRESETS = [
  {
    id: "linear",
    label: "Linear",
    group: "Basics",
    p1: [0, 0],
    p2: [1, 1],
    description: "Constant velocity from the first millisecond to the last. Best for indeterminate spinners, marquees, and scrubbed timelines where mechanical predictability matters more than character.",
  },
  {
    id: "ease",
    label: "Ease",
    group: "Basics",
    p1: [0.25, 0.1],
    p2: [0.25, 1],
    description: "The CSS default: a gentle launch, brisk middle, and soft landing. Safe for simple hover and color fades, but slightly sluggish for large surfaces.",
  },
  {
    id: "ease-in",
    label: "Ease In",
    group: "Basics",
    p1: [0.42, 0],
    p2: [1, 1],
    description: "Slow start, fast finish. Use for elements leaving the screen or collapsing away, where acceleration feels like being pulled out of view.",
  },
  {
    id: "ease-out",
    label: "Ease Out",
    group: "Basics",
    p1: [0, 0],
    p2: [0.58, 1],
    description: "Fast start, soft landing. The workhorse for elements entering the screen or responding to a tap, because immediate feedback feels instant.",
  },
  {
    id: "ease-in-out",
    label: "Ease In Out",
    group: "Basics",
    p1: [0.42, 0],
    p2: [0.58, 1],
    description: "Symmetric acceleration and deceleration. Ideal for elements that move from one on-screen position to another and must start and stop calmly.",
  },
  {
    id: "material-standard",
    label: "Material Standard",
    group: "Material",
    p1: [0.4, 0],
    p2: [0.2, 1],
    description: "Material Design's standard curve for elements that begin and end on screen. A measured acceleration with a confident, quick settle.",
  },
  {
    id: "material-emphasized",
    label: "Material Emphasized",
    group: "Material",
    p1: [0.2, 0],
    p2: [0, 1],
    description: "Material 3's emphasized decelerate: an instant, energetic launch with a long, graceful arrival. Use for hero enters and attention-drawing transitions.",
  },
  {
    id: "expo-out",
    label: "Expo Out",
    group: "Power",
    p1: [0.16, 1],
    p2: [0.3, 1],
    description: "Extremely fast start that spends most of its time settling. Feels weighty and premium for drawers, sheets, and large surfaces.",
  },
  {
    id: "quart-out",
    label: "Quart Out",
    group: "Power",
    p1: [0.25, 1],
    p2: [0.5, 1],
    description: "Strong deceleration with a little more glide than Expo. A dependable choice for cards, popovers, and list reordering.",
  },
  {
    id: "circ-out",
    label: "Circ Out",
    group: "Power",
    p1: [0, 0.55],
    p2: [0.45, 1],
    description: "Circular arc deceleration: brisk, rounded, and slightly softer at the finish than Quart. Good for badges and playful confirmations.",
  },
  {
    id: "back-out",
    label: "Back Out",
    group: "Expressive",
    p1: [0.34, 1.56],
    p2: [0.64, 1],
    description: "Overshoots past the target before settling back. Adds tactile, spring-like personality to buttons, toggles, and modal pops.",
  },
  {
    id: "anticipate",
    label: "Anticipate",
    group: "Expressive",
    p1: [0.36, 0],
    p2: [0.66, -0.56],
    description: "Pulls backward before launching forward. Use sparingly for dramatic exits or playful character motion where the wind-up is the point.",
  },
  {
    id: "snap",
    label: "Snap",
    group: "Expressive",
    p1: [0.87, 0],
    p2: [0.13, 1],
    description: "Holds near the start and end and sprints through the middle. Reads as a crisp mechanical click for toggles, switches, and segmented controls.",
  },
  {
    id: "smooth",
    label: "Smooth",
    group: "Signature",
    p1: [0.22, 1],
    p2: [0.36, 1],
    description: "ForgeDesk's signature ease-out: a quick launch with a long, soft landing and zero overshoot. Balanced for buttons, cards, and navigation transitions.",
  },
];

export const SPRING_PRESETS = [
  { id: "snappy-ui", label: "Snappy UI", stiffness: 300, damping: 24, mass: 1, initialVelocity: 0 },
  { id: "gentle-float", label: "Gentle Float", stiffness: 80, damping: 14, mass: 1, initialVelocity: 0 },
  { id: "bouncy-pop", label: "Bouncy Pop", stiffness: 260, damping: 12, mass: 1, initialVelocity: 0 },
  { id: "heavy-sheet", label: "Heavy Sheet", stiffness: 120, damping: 22, mass: 1.6, initialVelocity: 0 },
  { id: "critical", label: "Critically Damped", stiffness: 200, damping: 40, mass: 2, initialVelocity: 0 },
  { id: "velocity-flick", label: "Velocity Flick", stiffness: 180, damping: 18, mass: 1, initialVelocity: 6 },
];

/* ================================================================== */
/* Small shared helpers                                                */
/* ================================================================== */

export function roundTo(n, decimals = 4) {
  const factor = 10 ** decimals;
  const r = Math.round((Number(n) + Number.EPSILON) * factor) / factor;
  return Object.is(r, -0) ? 0 : r;
}

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function clampInt(value, min, max, fallback) {
  return Math.round(clampNumber(value, min, max, fallback));
}

/** Format a number with at most `decimals` decimals, trimming trailing zeros. */
export function formatNumber(n, decimals = 3) {
  const num = Number(n);
  if (!Number.isFinite(num)) return "0";
  const r = roundTo(num, decimals);
  if (r === 0) return "0";
  let s = r.toFixed(decimals);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/* ================================================================== */
/* 2. Cubic-bezier math & validation                                   */
/* ================================================================== */

export function clampBezier(bezier) {
  const b = bezier && typeof bezier === "object" ? bezier : {};
  return {
    x1: clampNumber(b.x1, BEZIER_LIMITS.x.min, BEZIER_LIMITS.x.max, DEFAULT_BEZIER.x1),
    y1: clampNumber(b.y1, BEZIER_LIMITS.y.min, BEZIER_LIMITS.y.max, DEFAULT_BEZIER.y1),
    x2: clampNumber(b.x2, BEZIER_LIMITS.x.min, BEZIER_LIMITS.x.max, DEFAULT_BEZIER.x2),
    y2: clampNumber(b.y2, BEZIER_LIMITS.y.min, BEZIER_LIMITS.y.max, DEFAULT_BEZIER.y2),
  };
}

/**
 * Validate raw cubic-bezier control points.
 * x1/x2 must sit in [0, 1]; y1/y2 in [-2, 3].
 */
export function validateBezier(input) {
  const src = input && typeof input === "object" ? input : {};
  const errors = {};
  const value = {};
  for (const key of ["x1", "y1", "x2", "y2"]) {
    const raw = src[key];
    const n = typeof raw === "string" && raw.trim() === "" ? NaN : Number(raw);
    if (raw === null || raw === undefined || raw === "" || !Number.isFinite(n)) {
      errors[key] = "Enter a number.";
      continue;
    }
    if (key === "x1" || key === "x2") {
      if (n < BEZIER_LIMITS.x.min || n > BEZIER_LIMITS.x.max) {
        errors[key] = "x must be between 0 and 1.";
        continue;
      }
    } else if (n < BEZIER_LIMITS.y.min || n > BEZIER_LIMITS.y.max) {
      errors[key] = "y must be between −2 and 3.";
      continue;
    }
    value[key] = n;
  }
  const valid = Object.keys(errors).length === 0;
  return { valid, errors, value: valid ? value : null };
}

// Bernstein polynomial for one axis with P0 = 0 and P3 = 1.
function curveAxis(t, a1, a2) {
  const c = 3 * a1;
  const b = 3 * (a2 - a1) - c;
  const a = 1 - c - b;
  return ((a * t + b) * t + c) * t;
}

function curveAxisDerivative(t, a1, a2) {
  const c = 3 * a1;
  const b = 3 * (a2 - a1) - c;
  const a = 1 - c - b;
  return (3 * a * t + 2 * b) * t + c;
}

/** Sample the parametric curve at parameter t ∈ [0, 1] (both axes). */
export function sampleBezier(bezier, t) {
  const b = clampBezier(bezier);
  const tt = clampNumber(t, 0, 1, 0);
  return {
    x: curveAxis(tt, b.x1, b.x2),
    y: curveAxis(tt, b.y1, b.y2),
  };
}

/**
 * Solve x(t) = progressX for t using Newton-Raphson with a bisection fallback.
 * Robust even when x'(t) approaches zero (e.g. cubic-bezier(0, y, 0, y)).
 */
export function solveBezierT(progressX, x1, x2) {
  const px = clampNumber(progressX, 0, 1, 0);
  if (px === 0) return 0;
  if (px === 1) return 1;

  let t = px;
  for (let i = 0; i < 8; i += 1) {
    const xt = curveAxis(t, x1, x2) - px;
    if (Math.abs(xt) < 1e-7) return t;
    const d = curveAxisDerivative(t, x1, x2);
    if (Math.abs(d) < 1e-4) break;
    const next = t - xt / d;
    if (!Number.isFinite(next) || next < 0 || next > 1) break;
    t = next;
  }

  let lo = 0;
  let hi = 1;
  t = px;
  for (let i = 0; i < 64; i += 1) {
    const xt = curveAxis(t, x1, x2);
    const err = xt - px;
    if (Math.abs(err) < 1e-9) return t;
    if (err < 0) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return t;
}

/**
 * Evaluate progress y for a given time progress x ∈ [0, 1].
 * y may overshoot outside [0, 1] when y1/y2 do.
 */
export function evaluateBezier(bezier, progressX) {
  const b = clampBezier(bezier);
  const px = Number(progressX);
  if (Number.isNaN(px)) return 0;
  if (px <= 0) return 0;
  if (px >= 1) return 1;
  if (b.x1 === b.y1 && b.x2 === b.y2) return px;
  const t = solveBezierT(px, b.x1, b.x2);
  return curveAxis(t, b.y1, b.y2);
}

/** Slope dy/dx of the curve at time progress x (used for diagnostics). */
export function bezierSlopeAt(bezier, progressX) {
  const b = clampBezier(bezier);
  const px = clampNumber(progressX, 0, 1, 0);
  const t = solveBezierT(px, b.x1, b.x2);
  const dx = curveAxisDerivative(t, b.x1, b.x2);
  const dy = curveAxisDerivative(t, b.y1, b.y2);
  if (Math.abs(dx) < 1e-9) return dy === 0 ? 0 : dy > 0 ? Infinity : -Infinity;
  return dy / dx;
}

/** Ordered points along the parametric curve for SVG plotting. */
export function sampleBezierPoints(bezier, count = 64) {
  const b = clampBezier(bezier);
  const n = clampInt(count, 2, 400, 64);
  const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    pts.push({
      t: roundTo(t, 5),
      x: roundTo(curveAxis(t, b.x1, b.x2), 5),
      y: roundTo(curveAxis(t, b.y1, b.y2), 5),
    });
  }
  return pts;
}

/** Format a cubic-bezier as a CSS timing function string. */
export function formatBezierCss(bezier, { decimals = 3 } = {}) {
  const b = clampBezier(bezier);
  return `cubic-bezier(${formatNumber(b.x1, decimals)}, ${formatNumber(b.y1, decimals)}, ${formatNumber(b.x2, decimals)}, ${formatNumber(b.y2, decimals)})`;
}

export function presetToBezier(preset) {
  if (!preset || !Array.isArray(preset.p1) || !Array.isArray(preset.p2)) return { ...DEFAULT_BEZIER };
  return {
    x1: Number(preset.p1[0]) || 0,
    y1: Number(preset.p1[1]) || 0,
    x2: Number(preset.p2[0]) || 0,
    y2: Number(preset.p2[1]) || 0,
  };
}

export function findMatchingPreset(bezier, tolerance = 0.0005) {
  const b = clampBezier(bezier);
  for (const preset of BEZIER_PRESETS) {
    const pb = presetToBezier(preset);
    if (
      Math.abs(pb.x1 - b.x1) <= tolerance &&
      Math.abs(pb.y1 - b.y1) <= tolerance &&
      Math.abs(pb.x2 - b.x2) <= tolerance &&
      Math.abs(pb.y2 - b.y2) <= tolerance
    ) {
      return preset;
    }
  }
  return null;
}

/** Summarize a curve: value at 50% time, peak overshoot, undershoot. */
export function summarizeBezier(bezier, samples = 240) {
  const b = clampBezier(bezier);
  const n = clampInt(samples, 24, 2000, 240);
  let maxY = 0;
  let minY = 0;
  let maxX = 0;
  let minX = 0;
  for (let i = 1; i <= n; i += 1) {
    const x = i / n;
    const y = evaluateBezier(b, x);
    if (y > maxY) {
      maxY = y;
      maxX = x;
    }
    if (y < minY) {
      minY = y;
      minX = x;
    }
  }
  return {
    mid: roundTo(evaluateBezier(b, 0.5), 4),
    peakProgress: roundTo(maxY, 4),
    peakAt: roundTo(maxX, 3),
    overshootPct: roundTo(Math.max(0, maxY - 1) * 100, 2),
    undershootPct: roundTo(Math.max(0, -minY) * 100, 2),
    lowAt: roundTo(minX, 3),
  };
}

/* ================================================================== */
/* 3. Spring physics                                                   */
/* ================================================================== */

export function validateSpringParams(input) {
  const src = input && typeof input === "object" ? input : {};
  const errors = {};
  const value = {};
  for (const key of ["stiffness", "damping", "mass", "initialVelocity"]) {
    const lim = SPRING_LIMITS[key];
    const raw = src[key];
    const n = typeof raw === "string" && raw.trim() === "" ? NaN : Number(raw);
    if (raw === null || raw === undefined || raw === "" || !Number.isFinite(n)) {
      errors[key] = "Enter a number.";
      continue;
    }
    if (n < lim.min || n > lim.max) {
      errors[key] = `Must stay between ${lim.min} and ${lim.max}.`;
      continue;
    }
    value[key] = n;
  }
  const valid = Object.keys(errors).length === 0;
  return { valid, errors, value: valid ? value : null };
}

export function classifyRegime(dampingRatio) {
  const z = Number(dampingRatio);
  if (!Number.isFinite(z) || z < 0) return "invalid";
  if (z === 0) return "undamped";
  if (Math.abs(z - 1) <= 1e-6) return "critical";
  return z < 1 ? "underdamped" : "overdamped";
}

export function regimeLabel(regime) {
  switch (regime) {
    case "underdamped":
      return "Underdamped";
    case "critical":
      return "Critically damped";
    case "overdamped":
      return "Overdamped";
    case "undamped":
      return "Undamped";
    default:
      return "Invalid";
  }
}

function safeSpring(params) {
  const check = validateSpringParams(params);
  return check.valid ? check.value : { ...DEFAULT_SPRING };
}

/**
 * Exact analytic spring progress p(t) for a unit step (0 → 1) with mass m,
 * stiffness k, damping c and initial velocity v0 (units per second).
 * Equation: m·u'' + c·u' + k·u = 0 with u = p − 1, u(0) = −1, u'(0) = v0.
 */
export function springProgressAt(params, timeSeconds) {
  const { stiffness: k, damping: c, mass: m, initialVelocity: v0 } = safeSpring(params);
  const t = Math.max(0, Number(timeSeconds) || 0);
  const wn = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  const u0 = -1;

  if (zeta < 1 - 1e-9) {
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    const A = u0;
    const B = (v0 + zeta * wn * u0) / wd;
    const u = Math.exp(-zeta * wn * t) * (A * Math.cos(wd * t) + B * Math.sin(wd * t));
    return 1 + u;
  }
  if (zeta <= 1 + 1e-9) {
    const u = (u0 + (v0 + wn * u0) * t) * Math.exp(-wn * t);
    return 1 + u;
  }
  const sq = Math.sqrt(zeta * zeta - 1);
  const r1 = -wn * (zeta - sq); // slow root
  const r2 = -wn * (zeta + sq); // fast root
  const A = (v0 - r2 * u0) / (r1 - r2);
  const B = u0 - A;
  return 1 + A * Math.exp(r1 * t) + B * Math.exp(r2 * t);
}

/** Exact analytic spring velocity dp/dt at time t (units per second). */
export function springVelocityAt(params, timeSeconds) {
  const { stiffness: k, damping: c, mass: m, initialVelocity: v0 } = safeSpring(params);
  const t = Math.max(0, Number(timeSeconds) || 0);
  const wn = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  const u0 = -1;

  if (zeta < 1 - 1e-9) {
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    const A = u0;
    const B = (v0 + zeta * wn * u0) / wd;
    const env = Math.exp(-zeta * wn * t);
    const u = env * (A * Math.cos(wd * t) + B * Math.sin(wd * t));
    const du = env * (-zeta * wn * (A * Math.cos(wd * t) + B * Math.sin(wd * t)) + wd * (-A * Math.sin(wd * t) + B * Math.cos(wd * t)));
    return du;
  }
  if (zeta <= 1 + 1e-9) {
    const env = Math.exp(-wn * t);
    return env * ((v0 + wn * u0) - wn * (u0 + (v0 + wn * u0) * t));
  }
  const sq = Math.sqrt(zeta * zeta - 1);
  const r1 = -wn * (zeta - sq);
  const r2 = -wn * (zeta + sq);
  const A = (v0 - r2 * u0) / (r1 - r2);
  const B = u0 - A;
  return A * r1 * Math.exp(r1 * t) + B * r2 * Math.exp(r2 * t);
}

/**
 * Numerically integrate the spring with classic RK4 until it settles within
 * `settleThreshold` (fraction of travel, default 0.1%) of the target.
 */
export function simulateSpring({
  stiffness = DEFAULT_SPRING.stiffness,
  damping = DEFAULT_SPRING.damping,
  mass = DEFAULT_SPRING.mass,
  initialVelocity = DEFAULT_SPRING.initialVelocity,
  settleThreshold = DEFAULT_SETTLE_THRESHOLD,
  maxDuration = 12,
  dt = 0.0005,
  sampleCount = 120,
} = {}) {
  const k = clampNumber(stiffness, SPRING_LIMITS.stiffness.min, SPRING_LIMITS.stiffness.max, DEFAULT_SPRING.stiffness);
  const c = clampNumber(damping, SPRING_LIMITS.damping.min, SPRING_LIMITS.damping.max, DEFAULT_SPRING.damping);
  const m = clampNumber(mass, SPRING_LIMITS.mass.min, SPRING_LIMITS.mass.max, DEFAULT_SPRING.mass);
  const v0 = clampNumber(initialVelocity, SPRING_LIMITS.initialVelocity.min, SPRING_LIMITS.initialVelocity.max, DEFAULT_SPRING.initialVelocity);
  const threshold = clampNumber(settleThreshold, 1e-6, 0.25, DEFAULT_SETTLE_THRESHOLD);
  const cap = clampNumber(maxDuration, 0.5, 60, 12);
  const step = clampNumber(dt, 0.00005, 0.01, 0.0005);

  const params = { stiffness: k, damping: c, mass: m, initialVelocity: v0 };
  const wn = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  const regime = classifyRegime(zeta);
  const dampedFrequency = regime === "underdamped" ? wn * Math.sqrt(1 - zeta * zeta) : 0;

  const accel = (p, v) => (-c * v - k * (p - 1)) / m;
  let p = 0;
  let v = v0;
  let t = 0;
  let maxP = 0;
  let minP = 0;
  let peakT = 0;
  let lowT = 0;
  let lastOut = 0;
  let prevV = v0;
  let bounces = 0;
  let quiet = 0;
  let capped = true;
  const totalSteps = Math.ceil(cap / step);

  for (let i = 0; i < totalSteps; i += 1) {
    const k1p = v;
    const k1v = accel(p, v);
    const k2p = v + 0.5 * step * k1v;
    const k2v = accel(p + 0.5 * step * k1p, v + 0.5 * step * k1v);
    const k3p = v + 0.5 * step * k2v;
    const k3v = accel(p + 0.5 * step * k2p, v + 0.5 * step * k2v);
    const k4p = v + step * k3v;
    const k4v = accel(p + step * k3p, v + step * k3v);
    p += (step / 6) * (k1p + 2 * k2p + 2 * k3p + k4p);
    v += (step / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    t = (i + 1) * step;

    if (p > maxP) {
      maxP = p;
      peakT = t;
    }
    if (p < minP) {
      minP = p;
      lowT = t;
    }
    const err = Math.abs(p - 1);
    if (err > threshold) lastOut = t;
    if (prevV > 0 && v <= 0 && p > 1 + threshold * 0.5) bounces += 1;
    prevV = v;

    if (t > 0.35 && err < threshold * 0.2 && Math.abs(v) < threshold * wn * 0.2) {
      quiet += step;
      if (quiet >= 0.2 && t > lastOut + 0.2) {
        capped = false;
        break;
      }
    } else {
      quiet = 0;
    }
  }

  if (capped && Math.abs(p - 1) < threshold && cap - lastOut >= 0.15) {
    capped = false;
  }
  // `lastOut` is the final instant the error exceeded the threshold, so the
  // spring is settled one integration step later (error now inside the band).
  const settleSec = capped ? cap : Math.min(cap, lastOut + step);
  const settleMs = roundTo(settleSec * 1000, 1);

  const count = clampInt(sampleCount, 8, 600, 120);
  const samples = [];
  for (let i = 0; i <= count; i += 1) {
    const frac = i / count;
    samples.push({
      tMs: roundTo(frac * settleMs, 2),
      progress: i === 0 ? 0 : i === count ? 1 : springProgressAt(params, (frac * settleMs) / 1000),
    });
  }

  return {
    params,
    dampingRatio: zeta,
    naturalFrequency: wn,
    dampedFrequency,
    regime,
    regimeLabel: regimeLabel(regime),
    settleMs,
    settleThreshold: threshold,
    settled: !capped,
    capped,
    maxProgress: maxP,
    minProgress: minP,
    peakProgress: maxP,
    peakTimeMs: roundTo(peakT * 1000, 1),
    lowProgress: minP,
    lowTimeMs: roundTo(lowT * 1000, 1),
    overshootPct: Math.max(0, (maxP - 1) * 100),
    undershootPct: Math.max(0, -minP * 100),
    bounces,
    samples,
  };
}

/* ================================================================== */
/* 4. linear() easing generator + cubic-bezier fallback fitter         */
/* ================================================================== */

/**
 * Build sampled stops for CSS linear() from a simulated spring.
 * 24–48 samples, endpoints forced to 0 and 1, consecutive duplicate
 * rounded values collapsed, percentages strictly ascending.
 */
export function buildLinearStops(params, sim, { points = 32, decimals = 3 } = {}) {
  const spring = safeSpring(params);
  const count = clampInt(points, SPRING_POINT_LIMITS.min, SPRING_POINT_LIMITS.max, 32);
  const settleMs = Math.max(1, Number(sim?.settleMs) || 1);
  const raw = [];
  for (let i = 0; i < count; i += 1) {
    const frac = i / (count - 1);
    let progress;
    if (i === 0) progress = 0;
    else if (i === count - 1) progress = 1;
    else progress = springProgressAt(spring, (frac * settleMs) / 1000);
    progress = clampNumber(progress, -1, 2, 0);
    raw.push({ percent: roundTo(frac * 100, 2), progress: roundTo(progress, decimals) });
  }

  const stops = [];
  for (const cur of raw) {
    const last = stops[stops.length - 1];
    if (last && cur.progress === last.progress) {
      last.percent = cur.percent;
      continue;
    }
    stops.push({ ...cur });
  }
  stops[0].percent = 0;
  stops[0].progress = 0;
  stops[stops.length - 1].percent = 100;
  stops[stops.length - 1].progress = 1;
  for (let i = 1; i < stops.length; i += 1) {
    if (!(stops[i].percent > stops[i - 1].percent)) {
      stops[i].percent = Math.min(100, roundTo(stops[i - 1].percent + 0.01, 2));
    }
  }
  stops[stops.length - 1].percent = 100;
  return stops;
}

/** Format stops as `linear(0, 0.123 3.23%, …, 1 100%)`. */
export function formatLinearEasing(stops) {
  const list = Array.isArray(stops) ? stops : [];
  if (list.length < 2) return "linear(0, 1)";
  const parts = list.map((s, i) => {
    const val = formatNumber(s.progress, 4);
    if (i === 0) return val;
    if (i === list.length - 1) return `${val} 100%`;
    return `${val} ${formatNumber(s.percent, 2)}%`;
  });
  return `linear(${parts.join(", ")})`;
}

/** Generate a copy-ready linear() easing string for a spring. */
export function generateLinearEasing(params = DEFAULT_SPRING, { points = 32, settleThreshold = DEFAULT_SETTLE_THRESHOLD, maxDuration = 12, decimals = 3 } = {}) {
  const spring = safeSpring(params);
  const sim = simulateSpring({ ...spring, settleThreshold, maxDuration });
  const stops = buildLinearStops(spring, sim, { points, decimals });
  return {
    css: formatLinearEasing(stops),
    stops,
    settleMs: sim.settleMs,
    settled: sim.settled,
    capped: sim.capped,
    pointCount: stops.length,
    requestedPoints: clampInt(points, SPRING_POINT_LIMITS.min, SPRING_POINT_LIMITS.max, 32),
  };
}

function fitSpringBezier(spring, sim, samples = 24) {
  const n = clampInt(samples, 8, 64, 24);
  const settleMs = Math.max(1, sim.settleMs);
  const xs = [];
  const ys = [];
  for (let i = 0; i <= n; i += 1) {
    const frac = i / n;
    xs.push(frac);
    ys.push(i === 0 ? 0 : i === n ? 1 : springProgressAt(spring, (frac * settleMs) / 1000));
  }

  const clampCand = (c) => ({
    x1: clampNumber(c.x1, 0, 1, 0.3),
    y1: clampNumber(c.y1, -1, 2.5, 1),
    x2: clampNumber(c.x2, 0, 1, 0.6),
    y2: clampNumber(c.y2, -1, 2.5, 1),
  });
  const mse = (cand) => {
    let sum = 0;
    for (let i = 1; i < n; i += 1) {
      const d = evaluateBezier(cand, xs[i]) - ys[i];
      sum += d * d;
    }
    return sum / Math.max(1, n - 1);
  };

  const starts = [
    { x1: 0.2, y1: 0.85, x2: 0.4, y2: 1 },
    { x1: 0.3, y1: 1.2, x2: 0.55, y2: 1 },
    { x1: 0.45, y1: 1.05, x2: 0.7, y2: 1 },
    { x1: 0.15, y1: 0.95, x2: 0.35, y2: 1 },
  ];
  let best = null;
  let bestMse = Infinity;
  for (const start of starts) {
    let cur = clampCand(start);
    let curMse = mse(cur);
    let step = 0.2;
    for (let iter = 0; iter < 60 && step >= 0.0015; iter += 1) {
      let improved = false;
      for (const key of ["x1", "y1", "x2", "y2"]) {
        for (const dir of [1, -1]) {
          const next = clampCand({ ...cur, [key]: cur[key] + dir * step });
          if (next[key] === cur[key]) continue;
          const e = mse(next);
          if (e < curMse - 1e-10) {
            cur = next;
            curMse = e;
            improved = true;
          }
        }
      }
      if (!improved) step *= 0.5;
    }
    if (curMse < bestMse) {
      bestMse = curMse;
      best = cur;
    }
  }

  const rounded = {
    x1: roundTo(best.x1, 3),
    y1: roundTo(best.y1, 3),
    x2: roundTo(best.x2, 3),
    y2: roundTo(best.y2, 3),
  };
  let sum = 0;
  let maxErr = 0;
  for (let i = 0; i <= n; i += 1) {
    const target = i === 0 ? 0 : i === n ? 1 : ys[i];
    const d = evaluateBezier(rounded, xs[i]) - target;
    sum += d * d;
    if (Math.abs(d) > maxErr) maxErr = Math.abs(d);
  }
  const rms = Math.sqrt(sum / (n + 1));
  return {
    bezier: rounded,
    css: formatBezierCss(rounded),
    rmsError: roundTo(rms, 4),
    maxError: roundTo(maxErr, 4),
    rmsErrorPct: roundTo(rms * 100, 2),
    samples: n + 1,
    settleMs,
    quality: rms <= 0.015 ? "good" : rms <= 0.05 ? "approximate" : "rough",
  };
}

/** Fit a single cubic-bezier fallback to the spring's step response. */
export function approximateSpringBezier(params = DEFAULT_SPRING, { samples = 24, settleThreshold = DEFAULT_SETTLE_THRESHOLD, maxDuration = 12 } = {}) {
  const spring = safeSpring(params);
  const sim = simulateSpring({ ...spring, settleThreshold, maxDuration });
  return fitSpringBezier(spring, sim, samples);
}

/**
 * One-shot spring model: single RK4 simulation feeding the stats, linear()
 * stops and the cubic-bezier fallback fit.
 */
export function buildSpringModel(springInput, { points = 32, settleThreshold = DEFAULT_SETTLE_THRESHOLD, maxDuration = 12 } = {}) {
  const params = safeSpring(springInput);
  const sim = simulateSpring({ ...params, settleThreshold, maxDuration });
  const stops = buildLinearStops(params, sim, { points });
  const requested = clampInt(points, SPRING_POINT_LIMITS.min, SPRING_POINT_LIMITS.max, 32);
  const linear = {
    css: formatLinearEasing(stops),
    stops,
    settleMs: sim.settleMs,
    settled: sim.settled,
    capped: sim.capped,
    pointCount: stops.length,
    requestedPoints: requested,
  };
  const approx = fitSpringBezier(params, sim);
  return { params, sim, linear, approx };
}

/** Copy-ready CSS block for a spring transition with cubic-bezier fallback. */
export function generateSpringCss(params = DEFAULT_SPRING, { selector = DEFAULT_SELECTOR, points = 32, delayMs = 0, settleThreshold = DEFAULT_SETTLE_THRESHOLD, model = null } = {}) {
  const name = sanitizeSelector(selector);
  const resolved = model && model.linear && model.approx && model.sim ? model : buildSpringModel(params, { points, settleThreshold });
  const delay = clampInt(delayMs, 0, 60000, 0);
  const dur = Math.max(1, Math.round(resolved.sim.settleMs));
  return `/* Spring easing — ${resolved.linear.requestedPoints} sampled stops, settles in ${dur}ms (${resolved.sim.regimeLabel}) */
.${name} {
  transition-property: transform, opacity, filter;
  transition-duration: ${dur}ms;
  transition-delay: ${delay}ms;
  /* Fallback for engines without linear() easing */
  transition-timing-function: ${resolved.approx.css};
  transition-timing-function: ${resolved.linear.css};
}
`;
}

/* ================================================================== */
/* 5. Keyframes, timeline helpers, selector sanitization               */
/* ================================================================== */

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function normalizeHexColor(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  return HEX_COLOR_RE.test(s) ? s : "";
}

/** Sanitize a user-supplied class name into a safe CSS identifier. */
export function sanitizeSelector(raw, fallback = DEFAULT_SELECTOR) {
  let s = String(raw ?? "").trim();
  s = s.replace(/^[.#]+/, "");
  s = s.replace(/\s+/g, "-");
  s = s.replace(/[^A-Za-z0-9_-]/g, "");
  s = s.replace(/-{2,}/g, "-");
  s = s.replace(/^[-_]+|[-_]+$/g, "");
  if (!s) return fallback;
  if (/^[0-9]/.test(s)) s = `m-${s}`;
  s = s.slice(0, 48).replace(/[-_]+$/g, "");
  return s || fallback;
}

/** Validate a complete keyframe list (2–4 frames, ascending offsets 0…100). */
export function validateKeyframes(list) {
  const errors = [];
  if (!Array.isArray(list)) {
    return { valid: false, errors: [{ index: -1, field: "keyframes", message: "Keyframes must be a list." }], keyframes: null };
  }
  if (list.length < MIN_KEYFRAMES || list.length > MAX_KEYFRAMES) {
    errors.push({ index: -1, field: "count", message: `Use between ${MIN_KEYFRAMES} and ${MAX_KEYFRAMES} keyframes.` });
  }
  const normalized = [];
  let prevOffset = -Infinity;
  list.forEach((raw, index) => {
    const kf = raw && typeof raw === "object" ? raw : {};
    const isFirst = index === 0;
    const isLast = index === list.length - 1;
    const offset = Number(kf.offset);
    if (kf.offset === "" || kf.offset === null || kf.offset === undefined || !Number.isFinite(offset)) {
      errors.push({ index, field: "offset", message: "Offset must be a number." });
    } else if (offset < 0 || offset > 100) {
      errors.push({ index, field: "offset", message: "Offset must stay between 0% and 100%." });
    } else if (isFirst && offset !== 0) {
      errors.push({ index, field: "offset", message: "The first keyframe must sit at 0%." });
    } else if (isLast && !isFirst && offset !== 100) {
      errors.push({ index, field: "offset", message: "The last keyframe must sit at 100%." });
    } else if (offset <= prevOffset) {
      errors.push({ index, field: "offset", message: `Offset must be greater than the previous keyframe (${formatNumber(prevOffset, 2)}%).` });
    }
    if (Number.isFinite(offset)) prevOffset = offset;

    const item = { offset: Number.isFinite(offset) ? roundTo(offset, 3) : 0 };
    for (const field of KEYFRAME_FIELDS) {
      const lim = KEYFRAME_LIMITS[field];
      const rawVal = kf[field];
      const n = typeof rawVal === "string" && rawVal.trim() === "" ? NaN : Number(rawVal);
      if (rawVal === null || rawVal === undefined || rawVal === "" || !Number.isFinite(n)) {
        errors.push({ index, field, message: `${lim.label} must be a number.` });
        item[field] = 0;
      } else if (n < lim.min || n > lim.max) {
        errors.push({ index, field, message: `${lim.label} must stay between ${lim.min} and ${lim.max}${lim.unit ? ` ${lim.unit}` : ""}.` });
        item[field] = clampNumber(n, lim.min, lim.max, 0);
      } else {
        item[field] = n;
      }
    }
    const bgRaw = kf.bgColor === null || kf.bgColor === undefined ? "" : String(kf.bgColor).trim();
    if (bgRaw && !HEX_COLOR_RE.test(bgRaw)) {
      errors.push({ index, field: "bgColor", message: "Background color must be a hex value such as #1d4ed8." });
      item.bgColor = "";
    } else {
      item.bgColor = bgRaw ? bgRaw.toLowerCase() : "";
    }
    normalized.push(item);
  });
  const valid = errors.length === 0;
  return { valid, errors, keyframes: valid ? normalized : null };
}

/** Validate a single field edit against the current keyframe list. */
export function validateKeyframeField(field, rawValue, keyframes, index) {
  const text = String(rawValue ?? "").trim();
  if (text === "") return { valid: false, value: null, message: "Enter a value." };
  const n = Number(text);
  if (!Number.isFinite(n)) return { valid: false, value: null, message: "Enter a valid number." };

  if (field === "offset") {
    if (!Array.isArray(keyframes) || index <= 0 || index >= keyframes.length - 1) {
      return { valid: false, value: null, message: "The 0% and 100% keyframes are fixed." };
    }
    if (n <= 0 || n >= 100) return { valid: false, value: null, message: "Offset must be greater than 0% and less than 100%." };
    const prev = Number(keyframes[index - 1].offset);
    const next = Number(keyframes[index + 1].offset);
    if (!(n > prev && n < next)) {
      return { valid: false, value: null, message: `Offset must be greater than ${formatNumber(prev, 2)}% and less than ${formatNumber(next, 2)}%.` };
    }
    return { valid: true, value: roundTo(n, 3), message: "" };
  }

  const lim = KEYFRAME_LIMITS[field];
  if (!lim) return { valid: false, value: null, message: "Unknown keyframe property." };
  if (n < lim.min || n > lim.max) {
    return { valid: false, value: null, message: `${lim.label} must stay between ${lim.min} and ${lim.max}${lim.unit ? ` ${lim.unit}` : ""}.` };
  }
  return { valid: true, value: n, message: "" };
}

export function formatKeyframeTransform(kf) {
  return `translateX(${formatNumber(kf.translateX, 2)}px) translateY(${formatNumber(kf.translateY, 2)}px) scale(${formatNumber(kf.scale, 3)}) rotate(${formatNumber(kf.rotate, 2)}deg)`;
}

export function formatKeyframeDeclarations(kf) {
  const lines = [
    `transform: ${formatKeyframeTransform(kf)};`,
    `opacity: ${formatNumber(kf.opacity, 3)};`,
    `filter: blur(${formatNumber(kf.blur, 2)}px);`,
  ];
  const bg = normalizeHexColor(kf.bgColor);
  if (bg) lines.push(`background-color: ${bg};`);
  return lines;
}

/** Linearly interpolate transform properties between two keyframes. */
export function interpolateKeyframeProps(a, b, t) {
  const f = clampNumber(t, 0, 1, 0);
  const lerp = (x, y, d) => roundTo(Number(x) + (Number(y) - Number(x)) * f, d);
  return {
    translateX: lerp(a.translateX, b.translateX, 2),
    translateY: lerp(a.translateY, b.translateY, 2),
    scale: lerp(a.scale, b.scale, 3),
    rotate: lerp(a.rotate, b.rotate, 2),
    opacity: lerp(a.opacity, b.opacity, 3),
    blur: lerp(a.blur, b.blur, 2),
    bgColor: a.bgColor || b.bgColor || "",
  };
}

/** Insert a keyframe at the midpoint of the widest gap (max 4 frames). */
export function addKeyframe(keyframes) {
  if (!Array.isArray(keyframes) || keyframes.length >= MAX_KEYFRAMES) return Array.isArray(keyframes) ? keyframes.map((k) => ({ ...k })) : [];
  const list = keyframes.map((k) => ({ ...k }));
  let bestIdx = 0;
  let bestGap = -1;
  for (let i = 0; i < list.length - 1; i += 1) {
    const gap = Number(list[i + 1].offset) - Number(list[i].offset);
    if (gap > bestGap) {
      bestGap = gap;
      bestIdx = i;
    }
  }
  const a = list[bestIdx];
  const b = list[bestIdx + 1];
  const decimals = bestGap < 2 ? 2 : 1;
  const offset = roundTo((Number(a.offset) + Number(b.offset)) / 2, decimals);
  const frame = { offset, ...interpolateKeyframeProps(a, b, 0.5) };
  list.splice(bestIdx + 1, 0, frame);
  return list;
}

/** Remove an interior keyframe; the 0% and 100% frames are permanent. */
export function removeKeyframe(keyframes, index) {
  if (!Array.isArray(keyframes)) return [];
  const list = keyframes.map((k) => ({ ...k }));
  if (list.length <= MIN_KEYFRAMES || index <= 0 || index >= list.length - 1) return list;
  list.splice(index, 1);
  return list;
}

/** Clamp a dragged interior offset between its neighbours (endpoints fixed). */
export function clampKeyframeOffset(keyframes, index, desired, minGap = 1) {
  if (!Array.isArray(keyframes) || !keyframes.length) return 0;
  const max = keyframes.length - 1;
  if (index <= 0) return 0;
  if (index >= max) return 100;
  const prev = Number(keyframes[index - 1].offset);
  const next = Number(keyframes[index + 1].offset);
  const gap = Math.max(0.1, Number(minGap) || 1);
  const lo = prev + gap;
  const hi = next - gap;
  if (lo > hi) return roundTo((prev + next) / 2, 2);
  const v = Number(desired);
  if (!Number.isFinite(v)) return roundTo(Number(keyframes[index].offset) || 0, 1);
  return roundTo(Math.min(hi, Math.max(lo, v)), 1);
}

/* ================================================================== */
/* 6. CSS / Tailwind v4 / WAAPI / reduced-motion generators            */
/* ================================================================== */

export function normalizeIterations(value) {
  const label = String(value ?? "").trim().toLowerCase();
  if (value === Infinity || label === "infinite" || label === "infinity") return "infinite";
  const n = Number(value);
  if (!Number.isFinite(n)) return "1";
  return String(Math.min(1000, Math.max(1, Math.round(n))));
}

export function normalizeTimingSettings({
  durationMs = 600,
  delayMs = 0,
  iterations = 1,
  direction = "normal",
  fillMode = "both",
  speed = 1,
  loop = false,
} = {}) {
  const dir = TIMING_LIMITS.directions.includes(direction) ? direction : "normal";
  const fill = TIMING_LIMITS.fillModes.includes(fillMode) ? fillMode : "both";
  const sp = Number(speed);
  return {
    durationMs: clampInt(durationMs, 1, 60000, 600),
    delayMs: clampInt(delayMs, 0, 60000, 0),
    iterations: normalizeIterations(iterations),
    direction: dir,
    fillMode: fill,
    speed: TIMING_LIMITS.speeds.includes(sp) ? sp : 1,
    loop: Boolean(loop),
  };
}

function resolveKeyframes(keyframes) {
  const v = validateKeyframes(keyframes);
  if (v.valid) return { keyframes: v.keyframes, valid: true, errors: [] };
  return { keyframes: validateKeyframes(DEFAULT_KEYFRAMES).keyframes, valid: false, errors: v.errors };
}

/** `@keyframes` + `.selector` animation CSS with reduced-motion guard. */
export function generateKeyframesCss(options = {}) {
  const {
    selector = DEFAULT_SELECTOR,
    keyframes = DEFAULT_KEYFRAMES,
    timingFunction = "ease",
    durationMs = 600,
    delayMs = 0,
    iterations = 1,
    direction = "normal",
    fillMode = "both",
    includeReducedMotion = true,
  } = options;

  const name = sanitizeSelector(selector);
  const resolved = resolveKeyframes(keyframes);
  const kfs = resolved.keyframes;
  const t = normalizeTimingSettings({ durationMs, delayMs, iterations, direction, fillMode });
  const easing = safeTimingFunction(timingFunction);

  const blocks = kfs
    .map((kf) => {
      const decls = formatKeyframeDeclarations(kf)
        .map((d) => `    ${d}`)
        .join("\n");
      return `  ${formatNumber(kf.offset, 2)}% {\n${decls}\n  }`;
    })
    .join("\n\n");

  let out = `/* ForgeDesk CSS Motion Studio — keyframe animation */
@keyframes ${name} {
${blocks}
}

.${name} {
  animation: ${name} ${t.durationMs}ms ${easing} ${t.delayMs}ms ${t.iterations} ${t.direction} ${t.fillMode};
  will-change: transform, opacity, filter;
}
`;
  if (includeReducedMotion) {
    out += `\n${generateReducedMotionCss({ selector: name, keyframes: kfs, mode: "keyframes" })}`;
  }
  if (!resolved.valid) {
    const note = resolved.errors.map((e) => e.message).join(" ");
    out = `/* Warning: supplied keyframes were invalid (${note}). Default motion was applied instead. */\n${out}`;
  }
  return out;
}

/** Tailwind CSS v4 `@theme` block with `--animate-*`, `--ease-*` and nested keyframes. */
export function generateTailwindV4(options = {}) {
  const {
    selector = DEFAULT_SELECTOR,
    keyframes = DEFAULT_KEYFRAMES,
    timingFunction = "ease",
    durationMs = 600,
    delayMs = 0,
    iterations = 1,
    direction = "normal",
    fillMode = "both",
  } = options;

  const name = sanitizeSelector(selector);
  const resolved = resolveKeyframes(keyframes);
  const kfs = resolved.keyframes;
  const t = normalizeTimingSettings({ durationMs, delayMs, iterations, direction, fillMode });
  const easing = safeTimingFunction(timingFunction);

  const blocks = kfs
    .map((kf) => {
      const decls = formatKeyframeDeclarations(kf)
        .map((d) => `      ${d}`)
        .join("\n");
      return `    ${formatNumber(kf.offset, 2)}% {\n${decls}\n    }`;
    })
    .join("\n\n");

  const warning = resolved.valid ? "" : `/* Warning: supplied keyframes were invalid; default motion was applied instead. */\n`;
  return `${warning}/* ForgeDesk CSS Motion Studio — Tailwind CSS v4 theme tokens */
/* Usage: <div class="animate-${name}">Animated element</div> */
@theme {
  --ease-${name}: ${easing};
  --animate-${name}: ${name} ${t.durationMs}ms ${easing} ${t.delayMs}ms ${t.iterations} ${t.direction} ${t.fillMode};

  @keyframes ${name} {
${blocks}
  }
}
`;
}

/** Build the plain-object spec consumed by element.animate(). */
export function buildWaapiSpec(options = {}) {
  const {
    selector = DEFAULT_SELECTOR,
    keyframes = DEFAULT_KEYFRAMES,
    timingFunction = "ease",
    durationMs = 600,
    delayMs = 0,
    iterations = 1,
    direction = "normal",
    fillMode = "both",
  } = options;

  const resolved = resolveKeyframes(keyframes);
  const t = normalizeTimingSettings({ durationMs, delayMs, iterations, direction, fillMode });
  const easing = safeTimingFunction(timingFunction);
  const frames = resolved.keyframes.map((kf) => {
    const frame = {
      offset: roundTo(kf.offset / 100, 4),
      transform: formatKeyframeTransform(kf),
      opacity: roundTo(kf.opacity, 3),
      filter: `blur(${formatNumber(kf.blur, 2)}px)`,
    };
    if (kf.bgColor) frame.backgroundColor = kf.bgColor;
    return frame;
  });

  return {
    selector: `.${sanitizeSelector(selector)}`,
    keyframes: frames,
    options: {
      duration: t.durationMs,
      delay: t.delayMs,
      iterations: t.iterations === "infinite" ? Infinity : Number(t.iterations),
      direction: t.direction,
      fill: t.fillMode,
      easing,
    },
  };
}

/** Web Animations API snippet (no stylesheet needed). */
export function generateWaapi(options = {}) {
  const spec = buildWaapiSpec(options);
  const frameLines = spec.keyframes
    .map((frame) => {
      const entries = [
        `offset: ${formatNumber(frame.offset, 4)}`,
        `transform: ${JSON.stringify(frame.transform)}`,
        `opacity: ${formatNumber(frame.opacity, 3)}`,
        `filter: ${JSON.stringify(frame.filter)}`,
      ];
      if (frame.backgroundColor) entries.push(`backgroundColor: ${JSON.stringify(frame.backgroundColor)}`);
      return `      { ${entries.join(", ")} }`;
    })
    .join(",\n");
  const o = spec.options;
  const iterationsJs = o.iterations === Infinity ? "Infinity" : String(o.iterations);
  return `// ForgeDesk CSS Motion Studio — Web Animations API (no stylesheet required)
const target = document.querySelector(${JSON.stringify(spec.selector)});
if (target) {
  target.animate(
    [
${frameLines}
    ],
    {
      duration: ${o.duration},
      delay: ${o.delay},
      iterations: ${iterationsJs},
      direction: ${JSON.stringify(o.direction)},
      fill: ${JSON.stringify(o.fill)},
      easing: ${JSON.stringify(o.easing)},
    }
  );
}
`;
}

/** Transition CSS timing snippet for the selected easing source. */
export function generateTimingCss({
  selector = DEFAULT_SELECTOR,
  easingSource = "bezier",
  bezier = DEFAULT_BEZIER,
  spring = DEFAULT_SPRING,
  springPoints = 32,
  durationMs = 600,
  delayMs = 0,
  settleThreshold = DEFAULT_SETTLE_THRESHOLD,
  springModel = null,
} = {}) {
  const name = sanitizeSelector(selector);
  const delay = clampInt(delayMs, 0, 60000, 0);

  if (easingSource === "spring") {
    const model = springModel && springModel.linear && springModel.approx && springModel.sim
      ? springModel
      : buildSpringModel(spring, { points: springPoints, settleThreshold });
    const dur = Math.max(1, Math.round(model.sim.settleMs));
    return `/* Spring easing — ${model.linear.requestedPoints} sampled stops, settles in ${dur}ms (${model.sim.regimeLabel}) */
.${name} {
  transition-property: transform, opacity, filter;
  transition-duration: ${dur}ms;
  transition-delay: ${delay}ms;
  /* Fallback for engines without linear() easing */
  transition-timing-function: ${model.approx.css};
  transition-timing-function: ${model.linear.css};
}
`;
  }

  const dur = clampInt(durationMs, 1, 60000, 600);
  const b = clampBezier(bezier);
  return `/* Cubic-bezier easing — ${formatBezierCss(b)} */
.${name} {
  transition-property: transform, opacity, filter;
  transition-duration: ${dur}ms;
  transition-delay: ${delay}ms;
  transition-timing-function: ${formatBezierCss(b)};
}
`;
}

/** prefers-reduced-motion block: jumps to the final keyframe or kills transitions. */
export function generateReducedMotionCss({ selector = DEFAULT_SELECTOR, keyframes = DEFAULT_KEYFRAMES, mode = "keyframes" } = {}) {
  const name = sanitizeSelector(selector);
  if (mode === "timing") {
    return `@media (prefers-reduced-motion: reduce) {
  .${name} {
    transition-duration: 0.01ms !important;
    transition-delay: 0ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}
`;
  }
  const resolved = resolveKeyframes(keyframes);
  const last = resolved.keyframes[resolved.keyframes.length - 1];
  const decls = [
    "animation: none !important;",
    "transition: none !important;",
    `transform: ${formatKeyframeTransform(last)} !important;`,
    `opacity: ${formatNumber(last.opacity, 3)} !important;`,
    `filter: blur(${formatNumber(last.blur, 2)}px) !important;`,
  ];
  if (last.bgColor) decls.push(`background-color: ${last.bgColor} !important;`);
  return `@media (prefers-reduced-motion: reduce) {
  .${name} {
${decls.map((d) => `    ${d}`).join("\n")}
  }
}
`;
}

/* ================================================================== */
/* 7. Easing-string validation & state normalization                   */
/* ================================================================== */

const NUMBER_TOKEN_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const STEP_POSITIONS = ["jump-start", "jump-end", "jump-none", "jump-both", "start", "end"];

/**
 * Validate an arbitrary CSS easing string (keyword, cubic-bezier(), linear(),
 * steps()). Rejects anything that could break out of a CSS declaration.
 */
export function validateEasingString(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return { valid: false, type: "empty", normalized: "ease", reason: "Easing value is empty." };
  if (raw.length > 6000) return { valid: false, type: "too-long", normalized: "ease", reason: "Easing string exceeds 6,000 characters." };

  const lower = raw.toLowerCase();
  if (EASING_KEYWORDS.includes(lower)) {
    return { valid: true, type: "keyword", normalized: lower, reason: "" };
  }

  let m = /^cubic-bezier\(\s*([^()]+)\s*\)$/i.exec(raw);
  if (m) {
    const tokens = m[1].split(",").map((p) => p.trim());
    if (tokens.length !== 4 || tokens.some((n) => !NUMBER_TOKEN_RE.test(n))) {
      return { valid: false, type: "cubic-bezier", normalized: "ease", reason: "cubic-bezier() needs exactly four numeric arguments." };
    }
    const [x1, y1, x2, y2] = tokens.map(Number);
    if (![x1, y1, x2, y2].every(Number.isFinite)) {
      return { valid: false, type: "cubic-bezier", normalized: "ease", reason: "cubic-bezier() arguments must be finite numbers." };
    }
    if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
      return { valid: false, type: "cubic-bezier", normalized: "ease", reason: "x1 and x2 must stay between 0 and 1." };
    }
    if (Math.abs(y1) > 10 || Math.abs(y2) > 10) {
      return { valid: false, type: "cubic-bezier", normalized: "ease", reason: "y control points must stay between −10 and 10." };
    }
    return {
      valid: true,
      type: "cubic-bezier",
      normalized: `cubic-bezier(${formatNumber(x1, 3)}, ${formatNumber(y1, 3)}, ${formatNumber(x2, 3)}, ${formatNumber(y2, 3)})`,
      reason: "",
    };
  }

  m = /^linear\(\s*([^()]+)\s*\)$/i.exec(raw);
  if (m) {
    const parts = m[1].split(",").map((p) => p.trim());
    if (!parts.length || parts.length > 240) {
      return { valid: false, type: "linear", normalized: "ease", reason: "linear() must contain between 1 and 240 stops." };
    }
    let prevPercent = -1;
    const cleaned = [];
    for (const part of parts) {
      const tokens = part.split(/\s+/).filter(Boolean);
      if (tokens.length < 1 || tokens.length > 3) {
        return { valid: false, type: "linear", normalized: "ease", reason: "Each linear() stop needs a number and up to two percentage positions." };
      }
      if (!NUMBER_TOKEN_RE.test(tokens[0])) {
        return { valid: false, type: "linear", normalized: "ease", reason: "linear() stop values must be plain numbers." };
      }
      const val = Number(tokens[0]);
      if (!Number.isFinite(val) || Math.abs(val) > 10) {
        return { valid: false, type: "linear", normalized: "ease", reason: "linear() stop values must stay between −10 and 10." };
      }
      const pcts = [];
      for (let i = 1; i < tokens.length; i += 1) {
        const pm = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))%$/.exec(tokens[i]);
        if (!pm) {
          return { valid: false, type: "linear", normalized: "ease", reason: "linear() stop positions must be percentages such as 25%." };
        }
        const pct = Number(pm[1]);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
          return { valid: false, type: "linear", normalized: "ease", reason: "linear() percentages must stay between 0% and 100%." };
        }
        if (pct < prevPercent) {
          return { valid: false, type: "linear", normalized: "ease", reason: "linear() percentages must be non-decreasing." };
        }
        prevPercent = pct;
        pcts.push(`${formatNumber(pct, 2)}%`);
      }
      cleaned.push([formatNumber(val, 4), ...pcts].join(" "));
    }
    return { valid: true, type: "linear", normalized: `linear(${cleaned.join(", ")})`, reason: "" };
  }

  m = /^steps\(\s*([^()]+)\s*\)$/i.exec(raw);
  if (m) {
    const tokens = m[1].split(",").map((p) => p.trim());
    if (tokens.length < 1 || tokens.length > 2 || !/^\d+$/.test(tokens[0])) {
      return { valid: false, type: "steps", normalized: "ease", reason: "steps() needs a positive integer and an optional jump position." };
    }
    const count = Number(tokens[0]);
    if (!Number.isInteger(count) || count < 1 || count > 1000) {
      return { valid: false, type: "steps", normalized: "ease", reason: "steps() count must be an integer between 1 and 1000." };
    }
    let pos = "";
    if (tokens.length === 2) {
      const p = tokens[1].toLowerCase();
      if (!STEP_POSITIONS.includes(p)) {
        return { valid: false, type: "steps", normalized: "ease", reason: "steps() position must be jump-start, jump-end, jump-none, jump-both, start, or end." };
      }
      pos = `, ${p}`;
    }
    return { valid: true, type: "steps", normalized: `steps(${count}${pos})`, reason: "" };
  }

  return { valid: false, type: "unknown", normalized: "ease", reason: "Unsupported easing syntax. Use a keyword, cubic-bezier(), linear(), or steps()." };
}

/** Return a validated easing string, or the fallback when invalid. */
export function safeTimingFunction(input, fallback = "ease") {
  const res = validateEasingString(input);
  return res.valid ? res.normalized : fallback;
}

/** Normalize arbitrary persisted data into a safe, complete studio state. */
export function normalizeStudioState(raw, defaults = DEFAULT_STATE) {
  const base = defaults && typeof defaults === "object" ? defaults : DEFAULT_STATE;
  const src = raw && typeof raw === "object" ? raw : {};
  const out = JSON.parse(JSON.stringify(base));

  if (["bezier", "spring", "keyframes", "export"].includes(src.tab)) out.tab = src.tab;
  if (["timing", "keyframes", "tailwind", "waapi"].includes(src.exportTab)) out.exportTab = src.exportTab;
  if (["bezier", "spring"].includes(src.easingSource)) out.easingSource = src.easingSource;

  const bz = validateBezier(src.bezier);
  if (bz.valid) out.bezier = bz.value;
  const ghost = validateBezier(src.ghostBezier);
  if (ghost.valid) out.ghostBezier = ghost.value;

  const spring = validateSpringParams(src.spring);
  if (spring.valid) out.spring = spring.value;
  if (src.springPoints !== undefined && Number.isFinite(Number(src.springPoints))) {
    out.springPoints = clampInt(src.springPoints, SPRING_POINT_LIMITS.min, SPRING_POINT_LIMITS.max, 32);
  }

  const kf = validateKeyframes(src.keyframes);
  if (kf.valid) out.keyframes = kf.keyframes;

  if (typeof src.selector === "string") out.selector = sanitizeSelector(src.selector);

  const t = normalizeTimingSettings({ ...out.timing, ...(src.timing && typeof src.timing === "object" ? src.timing : {}) });
  out.timing = {
    durationMs: clampInt(t.durationMs, TIMING_LIMITS.durationMs.min, TIMING_LIMITS.durationMs.max, 600),
    delayMs: clampInt(t.delayMs, TIMING_LIMITS.delayMs.min, TIMING_LIMITS.delayMs.max, 0),
    iterations: ["1", "3", "infinite"].includes(String(t.iterations)) ? String(t.iterations) : "1",
    direction: t.direction,
    fillMode: t.fillMode,
    speed: t.speed,
    loop: typeof src.timing?.loop === "boolean" ? src.timing.loop : out.timing.loop,
  };

  if (typeof src.compareLinear === "boolean") out.compareLinear = src.compareLinear;
  return out;
}
