import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  BEZIER_LIMITS,
  SPRING_LIMITS,
  TIMING_LIMITS,
  KEYFRAME_LIMITS,
  SPRING_POINT_LIMITS,
  DEFAULT_SETTLE_THRESHOLD,
  DEFAULT_BEZIER,
  DEFAULT_GHOST_BEZIER,
  DEFAULT_SPRING,
  DEFAULT_TIMING,
  DEFAULT_KEYFRAMES,
  DEFAULT_STATE,
  BEZIER_PRESETS,
  SPRING_PRESETS,
  roundTo,
  clampNumber,
  clampInt,
  formatNumber,
  escapeHtml,
  clampBezier,
  validateBezier,
  sampleBezier,
  solveBezierT,
  evaluateBezier,
  bezierSlopeAt,
  sampleBezierPoints,
  formatBezierCss,
  presetToBezier,
  findMatchingPreset,
  summarizeBezier,
  validateSpringParams,
  classifyRegime,
  regimeLabel,
  springProgressAt,
  springVelocityAt,
  simulateSpring,
  buildLinearStops,
  formatLinearEasing,
  generateLinearEasing,
  approximateSpringBezier,
  buildSpringModel,
  generateSpringCss,
  normalizeHexColor,
  sanitizeSelector,
  validateKeyframes,
  validateKeyframeField,
  formatKeyframeTransform,
  formatKeyframeDeclarations,
  interpolateKeyframeProps,
  addKeyframe,
  removeKeyframe,
  clampKeyframeOffset,
  normalizeIterations,
  normalizeTimingSettings,
  generateKeyframesCss,
  generateTailwindV4,
  buildWaapiSpec,
  generateWaapi,
  generateTimingCss,
  generateReducedMotionCss,
  validateEasingString,
  safeTimingFunction,
  normalizeStudioState,
} from "../site/tools/css-motion-studio/tool.js";

/* ---------------- Independent reference solver (bisection only) ---------------- */

function refAxis(t, a1, a2) {
  const mt = 1 - t;
  return 3 * mt * mt * t * a1 + 3 * mt * t * t * a2 + t * t * t;
}

function refEvaluate(bezier, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 90; i += 1) {
    const mid = (lo + hi) / 2;
    if (refAxis(mid, bezier.x1, bezier.x2) < x) lo = mid;
    else hi = mid;
  }
  return refAxis((lo + hi) / 2, bezier.y1, bezier.y2);
}

const clone = (v) => JSON.parse(JSON.stringify(v));

function cloneKeyframes(list = DEFAULT_KEYFRAMES) {
  return list.map((kf) => ({ ...kf }));
}

/* ================================================================== */
describe("Presets & constants", () => {
  it("ships every required curated preset with description, CSS string and valid control points", () => {
    const ids = BEZIER_PRESETS.map((p) => p.id);
    for (const required of [
      "linear",
      "ease",
      "ease-in",
      "ease-out",
      "ease-in-out",
      "material-standard",
      "material-emphasized",
      "expo-out",
      "quart-out",
      "back-out",
      "circ-out",
      "anticipate",
      "snap",
      "smooth",
    ]) {
      assert.ok(ids.includes(required), `Missing preset ${required}`);
    }
    assert.ok(BEZIER_PRESETS.length >= 14);
    const seen = new Set();
    for (const preset of BEZIER_PRESETS) {
      assert.ok(!seen.has(preset.id), `Duplicate preset id ${preset.id}`);
      seen.add(preset.id);
      assert.ok(preset.label.length > 1);
      assert.ok(preset.description.length > 60, `${preset.id} needs a real description`);
      const b = presetToBezier(preset);
      const check = validateBezier(b);
      assert.equal(check.valid, true, `${preset.id} must be valid`);
      assert.ok(b.x1 >= 0 && b.x1 <= 1 && b.x2 >= 0 && b.x2 <= 1);
      assert.ok(b.y1 >= -2 && b.y1 <= 3 && b.y2 >= -2 && b.y2 <= 3);
      assert.equal(formatBezierCss(b), `cubic-bezier(${formatNumber(b.x1)}, ${formatNumber(b.y1)}, ${formatNumber(b.x2)}, ${formatNumber(b.y2)})`);
      assert.equal(findMatchingPreset(b)?.id, preset.id);
    }
  });

  it("default bezier matches the Smooth preset and ghost is a valid distinct curve", () => {
    assert.equal(findMatchingPreset(DEFAULT_BEZIER)?.id, "smooth");
    assert.equal(validateBezier(DEFAULT_GHOST_BEZIER).valid, true);
    assert.notDeepEqual(DEFAULT_BEZIER, DEFAULT_GHOST_BEZIER);
    assert.equal(validateBezier(DEFAULT_STATE.bezier).valid, true);
  });

  it("spring presets are valid and cover all three damping regimes", () => {
    assert.ok(SPRING_PRESETS.length >= 5);
    const regimes = new Set();
    for (const preset of SPRING_PRESETS) {
      const params = {
        stiffness: preset.stiffness,
        damping: preset.damping,
        mass: preset.mass,
        initialVelocity: preset.initialVelocity,
      };
      assert.equal(validateSpringParams(params).valid, true, `${preset.id} must be valid`);
      regimes.add(classifyRegime(preset.damping / (2 * Math.sqrt(preset.stiffness * preset.mass))));
    }
    assert.ok(regimes.has("underdamped"));
    assert.ok(regimes.has("critical"));
  });
});

/* ================================================================== */
describe("Cubic-bezier validation & formatting", () => {
  it("accepts boundary values and rejects out-of-range or non-numeric inputs", () => {
    assert.equal(validateBezier({ x1: 0, y1: -2, x2: 1, y2: 3 }).valid, true);
    assert.equal(validateBezier({ x1: "0.25", y1: "0.1", x2: "0.25", y2: "1" }).valid, true);
    assert.equal(validateBezier({ x1: 0.5, y1: 0, x2: 0.5, y2: 1 }).value.x1, 0.5);

    const negX = validateBezier({ x1: -0.01, y1: 0, x2: 0.5, y2: 1 });
    assert.equal(negX.valid, false);
    assert.ok(negX.errors.x1);
    assert.equal(negX.value, null);

    const bigX = validateBezier({ x1: 0.5, y1: 0, x2: 1.01, y2: 1 });
    assert.equal(bigX.valid, false);
    assert.ok(bigX.errors.x2);

    const lowY = validateBezier({ x1: 0.5, y1: -2.01, x2: 0.5, y2: 1 });
    assert.equal(lowY.valid, false);
    assert.ok(lowY.errors.y1);

    const highY = validateBezier({ x1: 0.5, y1: 0, x2: 0.5, y2: 3.01 });
    assert.equal(highY.valid, false);
    assert.ok(highY.errors.y2);

    for (const bad of [null, undefined, "nope", 42, {}, { x1: "", y1: 0, x2: 0.5, y2: 1 }, { x1: "abc", y1: 0, x2: 0.5, y2: 1 }, { x1: NaN, y1: 0, x2: 0.5, y2: 1 }]) {
      assert.equal(validateBezier(bad).valid, false, `Expected invalid for ${JSON.stringify(bad)}`);
    }
    assert.equal(validateBezier(null).valid, false);
  });

  it("formats numbers and CSS strings cleanly with clamping", () => {
    assert.equal(formatNumber(0.22, 3), "0.22");
    assert.equal(formatNumber(1, 3), "1");
    assert.equal(formatNumber(-0.56, 3), "-0.56");
    assert.equal(formatNumber(0.0004, 3), "0");
    assert.equal(formatNumber(-0, 3), "0");
    assert.equal(formatNumber(NaN, 3), "0");
    assert.equal(formatNumber(1.23456, 2), "1.23");
    assert.equal(roundTo(-0.00001, 3), 0);

    assert.equal(formatBezierCss({ x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 }), "cubic-bezier(0.25, 0.1, 0.25, 1)");
    assert.equal(formatBezierCss({ x1: 0, y1: 0, x2: 1, y2: 1 }), "cubic-bezier(0, 0, 1, 1)");
    assert.equal(formatBezierCss({ x1: 0.33333, y1: 1.5, x2: 0.66667, y2: 1 }, { decimals: 2 }), "cubic-bezier(0.33, 1.5, 0.67, 1)");
    // Clamping guards hostile direct calls
    assert.equal(formatBezierCss({ x1: 9, y1: 99, x2: -4, y2: -99 }), "cubic-bezier(1, 3, 0, -2)");
    assert.deepEqual(clampBezier(null), DEFAULT_BEZIER);
  });

  it("findMatchingPreset tolerates tiny float noise but not real differences", () => {
    assert.equal(findMatchingPreset({ x1: 0.2201, y1: 0.9999, x2: 0.36, y2: 1 })?.id, "smooth");
    assert.equal(findMatchingPreset({ x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5 }), null);
  });
});

/* ================================================================== */
describe("Cubic-bezier evaluation (Newton-Raphson + bisection fallback)", () => {
  it("returns exact endpoints regardless of control points", () => {
    for (const preset of BEZIER_PRESETS) {
      const b = presetToBezier(preset);
      assert.equal(evaluateBezier(b, 0), 0);
      assert.equal(evaluateBezier(b, 1), 1);
      assert.equal(evaluateBezier(b, -3), 0);
      assert.equal(evaluateBezier(b, 42), 1);
      assert.equal(evaluateBezier(b, NaN), 0);
      assert.equal(evaluateBezier(b, Infinity), 1);
    }
  });

  it("matches an independent bisection reference across presets and random curves", () => {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const curves = BEZIER_PRESETS.map(presetToBezier);
    for (let i = 0; i < 24; i += 1) {
      curves.push({ x1: rand(), y1: -1 + rand() * 3.5, x2: rand(), y2: -1 + rand() * 3.5 });
    }
    for (const curve of curves) {
      for (const x of [0.01, 0.1, 0.25, 0.3333, 0.5, 0.6667, 0.75, 0.9, 0.99]) {
        const actual = evaluateBezier(curve, x);
        const expected = refEvaluate(curve, x);
        assert.ok(Math.abs(actual - expected) < 2e-5, `Mismatch at x=${x} for ${JSON.stringify(curve)}: ${actual} vs ${expected}`);
      }
    }
  });

  it("solves x(t) = progress accurately, including degenerate zero-slope x curves", () => {
    const curves = [
      { x1: 0, x2: 0 },
      { x1: 0, x2: 1 },
      { x1: 1, x2: 0 },
      { x1: 1, x2: 1 },
      { x1: 0.42, x2: 0.58 },
      { x1: 0.87, x2: 0.13 },
    ];
    for (const { x1, x2 } of curves) {
      for (const x of [0.001, 0.05, 0.2, 0.5, 0.8, 0.95, 0.999]) {
        const t = solveBezierT(x, x1, x2);
        assert.ok(t >= 0 && t <= 1, `t out of range: ${t}`);
        assert.ok(Math.abs(refAxis(t, x1, x2) - x) < 1e-5, `x(t) mismatch for x=${x}, x1=${x1}, x2=${x2}`);
      }
    }
    assert.equal(solveBezierT(0, 0.4, 0.2), 0);
    assert.equal(solveBezierT(1, 0.4, 0.2), 1);
  });

  it("reproduces the well-known CSS ease value at 50% time", () => {
    const ease = { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 };
    const mid = evaluateBezier(ease, 0.5);
    assert.ok(Math.abs(mid - 0.8024) < 0.001, `Expected ~0.8024, got ${mid}`);
  });

  it("keeps monotonic progress for monotonic curves and allows overshoot curves to exceed 1", () => {
    for (const preset of BEZIER_PRESETS) {
      const b = presetToBezier(preset);
      const monotonic = b.y1 >= 0 && b.y1 <= 1 && b.y2 >= 0 && b.y2 <= 1;
      let prev = -Infinity;
      for (let i = 0; i <= 100; i += 1) {
        const y = evaluateBezier(b, i / 100);
        if (monotonic) assert.ok(y >= prev - 1e-9, `${preset.id} must not decrease (${prev} -> ${y})`);
        prev = y;
      }
    }
    const backOut = presetToBezier(BEZIER_PRESETS.find((p) => p.id === "back-out"));
    assert.ok(evaluateBezier(backOut, 0.75) > 1, "Back Out should overshoot past 1");
    const anticipate = presetToBezier(BEZIER_PRESETS.find((p) => p.id === "anticipate"));
    assert.ok(evaluateBezier(anticipate, 0.25) < 0, "Anticipate should dip below 0");
    const smooth = presetToBezier(BEZIER_PRESETS.find((p) => p.id === "smooth"));
    let maxSmooth = 0;
    for (let i = 0; i <= 200; i += 1) maxSmooth = Math.max(maxSmooth, evaluateBezier(smooth, i / 200));
    assert.ok(maxSmooth <= 1 + 1e-9, "Smooth must never overshoot");
    assert.ok(evaluateBezier(smooth, 0.5) > 0.8, "Smooth launches quickly");
  });

  it("samples parametric points, slopes and summaries consistently", () => {
    const b = { x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 };
    const pts = sampleBezierPoints(b, 40);
    assert.equal(pts.length, 41);
    assert.deepEqual({ x: pts[0].x, y: pts[0].y }, { x: 0, y: 0 });
    assert.deepEqual({ x: pts[40].x, y: pts[40].y }, { x: 1, y: 1 });
    assert.deepEqual(sampleBezier(b, 0.5), { x: refAxis(0.5, b.x1, b.x2), y: refAxis(0.5, b.y1, b.y2) });
    assert.deepEqual(sampleBezier(b, -1), { x: 0, y: 0 });
    assert.deepEqual(sampleBezier(b, 2), { x: 1, y: 1 });

    const summary = summarizeBezier(b);
    assert.ok(summary.peakProgress > 1.05);
    assert.ok(summary.overshootPct > 5);
    assert.equal(summary.undershootPct, 0);
    assert.ok(summary.mid > 0.8);

    const anti = summarizeBezier({ x1: 0.36, y1: 0, x2: 0.66, y2: -0.56 });
    assert.ok(anti.undershootPct > 1);
    assert.equal(anti.overshootPct, 0);

    const lin = summarizeBezier({ x1: 0, y1: 0, x2: 1, y2: 1 });
    assert.equal(lin.overshootPct, 0);
    assert.equal(lin.mid, 0.5);

    assert.ok(bezierSlopeAt({ x1: 0, y1: 0, x2: 1, y2: 1 }, 0.5) > 0.99);
    assert.ok(Number.isFinite(bezierSlopeAt(b, 0.5)));
  });
});

/* ================================================================== */
describe("Easing string validation", () => {
  it("accepts keywords, cubic-bezier, linear() and steps()", () => {
    for (const kw of ["linear", "ease", "ease-in", "ease-out", "ease-in-out", "step-start", "step-end", "EASE-IN"]) {
      const res = validateEasingString(kw);
      assert.equal(res.valid, true, kw);
      assert.equal(res.normalized, kw.toLowerCase());
    }
    const cb = validateEasingString("cubic-bezier(0.22, 1, 0.36, 1)");
    assert.equal(cb.valid, true);
    assert.equal(cb.type, "cubic-bezier");
    assert.equal(cb.normalized, "cubic-bezier(0.22, 1, 0.36, 1)");
    assert.equal(validateEasingString("cubic-bezier(0, 1.56, .5, 1)").valid, true);
    assert.equal(validateEasingString("cubic-bezier(0, 0, 1, 1)").normalized, "cubic-bezier(0, 0, 1, 1)");

    const lin = validateEasingString("linear(0, 0.25 25%, 0.8 60%, 1.05 80%, 1 100%)");
    assert.equal(lin.valid, true);
    assert.equal(lin.type, "linear");
    assert.equal(lin.normalized, "linear(0, 0.25 25%, 0.8 60%, 1.05 80%, 1 100%)");
    assert.equal(validateEasingString("linear(0, 1)").valid, true);
    // Two percentage positions on a single stop describe a flat segment and are valid CSS.
    const flatStop = validateEasingString("linear(0, 1 50% 60%, 1)");
    assert.equal(flatStop.valid, true);
    assert.equal(flatStop.normalized, "linear(0, 1 50% 60%, 1)");

    const st = validateEasingString("steps(4, jump-end)");
    assert.equal(st.valid, true);
    assert.equal(st.normalized, "steps(4, jump-end)");
    assert.equal(validateEasingString("steps(2)").normalized, "steps(2)");
  });

  it("rejects malformed and injection-shaped easing strings", () => {
    const bad = [
      "",
      "   ",
      "bounce",
      "cubic-bezier(0, 0, 1)",
      "cubic-bezier(0, 0, 1, 1, 1)",
      "cubic-bezier(1.2, 0, 0, 1)",
      "cubic-bezier(0, 0, -0.1, 1)",
      "cubic-bezier(0, 50, 1, 1)",
      "cubic-bezier(0, 0, 1, 1); } body { display:none",
      "cubic-bezier(0, 0, 1, 1) /* x */",
      "linear()",
      "linear(0, 1 150%)",
      "linear(0 60%, 0.5 20%, 1)",
      "linear(0, 1 50% 60% 70%)",
      "linear(0, 1) ; color: red",
      "linear(0, calc(0.5) 50%, 1)",
      "steps(0)",
      "steps(2.5)",
      "steps(4, sideways)",
      "ease url(javascript:void(0))",
      "url(data:text/css,x)",
      "x".repeat(6001),
    ];
    for (const value of bad) {
      const res = validateEasingString(value);
      assert.equal(res.valid, false, `Expected invalid easing: ${value.slice(0, 60)}`);
      assert.equal(res.normalized, "ease");
      assert.ok(res.reason.length > 4);
    }
    assert.equal(safeTimingFunction("cubic-bezier(0, 0, 1, 1); } body{display:none"), "ease");
    assert.equal(safeTimingFunction("linear(0, 0.5 50%, 1)", "linear"), "linear(0, 0.5 50%, 1)");
    assert.equal(safeTimingFunction("", "cubic-bezier(0, 0, 1, 1)"), "cubic-bezier(0, 0, 1, 1)");
  });
});

/* ================================================================== */
describe("Spring analytic model", () => {
  it("validates spring parameters and clamps ranges", () => {
    assert.equal(validateSpringParams(DEFAULT_SPRING).valid, true);
    assert.equal(validateSpringParams({ stiffness: 0, damping: 10, mass: 1, initialVelocity: 0 }).valid, false);
    assert.equal(validateSpringParams({ stiffness: 10, damping: -1, mass: 1, initialVelocity: 0 }).valid, false);
    assert.equal(validateSpringParams({ stiffness: 10, damping: 10, mass: 0, initialVelocity: 0 }).valid, false);
    assert.equal(validateSpringParams({ stiffness: 10, damping: 10, mass: 1, initialVelocity: 25 }).valid, false);
    assert.equal(validateSpringParams({ stiffness: 10, damping: 10, mass: 1, initialVelocity: "" }).valid, false);
    assert.equal(validateSpringParams({ stiffness: 2000, damping: 200, mass: 20, initialVelocity: -20 }).valid, true);
    assert.equal(validateSpringParams(null).valid, false);
  });

  it("classifies damping regimes including exact critical damping", () => {
    assert.equal(classifyRegime(0), "undamped");
    assert.equal(classifyRegime(0.2), "underdamped");
    assert.equal(classifyRegime(0.999), "underdamped");
    assert.equal(classifyRegime(1), "critical");
    assert.equal(classifyRegime(1.0000001), "critical");
    assert.equal(classifyRegime(1.01), "overdamped");
    assert.equal(classifyRegime(3), "overdamped");
    assert.equal(classifyRegime(-1), "invalid");
    assert.equal(classifyRegime(NaN), "invalid");
    assert.equal(regimeLabel("underdamped"), "Underdamped");
    assert.equal(regimeLabel("critical"), "Critically damped");
    assert.equal(regimeLabel("overdamped"), "Overdamped");
    assert.equal(regimeLabel("undamped"), "Undamped");

    const critical = { stiffness: 200, damping: 40, mass: 2, initialVelocity: 0 };
    const zeta = critical.damping / (2 * Math.sqrt(critical.stiffness * critical.mass));
    assert.equal(classifyRegime(zeta), "critical");
    assert.equal(SPRING_PRESETS.find((p) => p.id === "critical").damping / (2 * Math.sqrt(200 * 2)), 1);
  });

  it("matches closed-form solutions for critical and overdamped springs", () => {
    const critical = { stiffness: 200, damping: 40, mass: 2, initialVelocity: 0 };
    // wn = 10: p(t) = 1 - (1 + 10t)e^(-10t)
    assert.equal(springProgressAt(critical, 0), 0);
    for (const t of [0.05, 0.1, 0.25, 0.5, 1]) {
      const expected = 1 - (1 + 10 * t) * Math.exp(-10 * t);
      assert.ok(Math.abs(springProgressAt(critical, t) - expected) < 1e-12, `critical mismatch at t=${t}`);
    }
    assert.ok(springVelocityAt(critical, 0) === 0);
    assert.ok(Math.abs(springVelocityAt(critical, 0.5) - 100 * 0.5 * Math.exp(-5)) < 1e-9);

    // Overdamped: k=100, c=60, m=1 -> wn=10, zeta=3, r1=-10(3-2sqrt2), r2=-10(3+2sqrt2)
    const over = { stiffness: 100, damping: 60, mass: 1, initialVelocity: 0 };
    assert.equal(springProgressAt(over, 0), 0);
    let prev = 0;
    for (const t of [0.02, 0.1, 0.3, 0.8, 2, 5]) {
      const p = springProgressAt(over, t);
      assert.ok(p >= prev - 1e-12, "overdamped step response must rise monotonically");
      prev = p;
      // Independent formula with roots
      const sq = Math.sqrt(9 - 1);
      const r1 = -10 * (3 - sq);
      const r2 = -10 * (3 + sq);
      const A = (0 - r2 * -1) / (r1 - r2);
      const B = -1 - A;
      const expected = 1 + A * Math.exp(r1 * t) + B * Math.exp(r2 * t);
      assert.ok(Math.abs(p - expected) < 1e-10);
    }
    assert.ok(Math.abs(springProgressAt(over, 10) - 1) < 1e-3);

    // Positive initial velocity: p'(0) = v0 for every regime
    for (const damping of [12, 40, 70]) {
      const params = { stiffness: 200, damping, mass: 2, initialVelocity: 5 };
      assert.ok(Math.abs(springVelocityAt(params, 0) - 5) < 1e-9, `v(0) must equal initial velocity for damping=${damping}`);
    }
  });

  it("matches the analytic underdamped overshoot formula for v0 = 0", () => {
    const params = { stiffness: 180, damping: 20, mass: 1, initialVelocity: 0 };
    const zeta = 20 / (2 * Math.sqrt(180));
    const analytic = Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
    const sim = simulateSpring(params);
    assert.equal(sim.regime, "underdamped");
    assert.ok(Math.abs(sim.overshootPct / 100 - analytic) < 0.002, `overshoot ${sim.overshootPct}% vs analytic ${(analytic * 100).toFixed(3)}%`);

    const bouncy = { stiffness: 260, damping: 12, mass: 1, initialVelocity: 0 };
    const z2 = 12 / (2 * Math.sqrt(260));
    const analytic2 = Math.exp((-Math.PI * z2) / Math.sqrt(1 - z2 * z2));
    const sim2 = simulateSpring(bouncy);
    assert.ok(Math.abs(sim2.overshootPct / 100 - analytic2) < 0.003);
    assert.ok(sim2.overshootPct > 25);
    assert.ok(sim2.bounces >= 2, "Bouncy spring should cross the target peak at least twice");
  });
});

/* ================================================================== */
describe("Spring numerical integration & settle detection", () => {
  it("integrates accurately, reports regimes and settles within sane bounds", () => {
    const sim = simulateSpring(DEFAULT_SPRING);
    assert.equal(sim.regime, "underdamped");
    assert.equal(sim.settled, true);
    assert.equal(sim.capped, false);
    assert.ok(sim.settleMs >= 300 && sim.settleMs <= 1500, `Default settle out of bounds: ${sim.settleMs}`);
    assert.ok(sim.dampingRatio > 0.7 && sim.dampingRatio < 0.8);
    assert.ok(Math.abs(sim.naturalFrequency - Math.sqrt(180)) < 1e-9);
    assert.ok(Math.abs(sim.dampedFrequency - Math.sqrt(180) * Math.sqrt(1 - sim.dampingRatio ** 2)) < 1e-9);
    // Analytic progress at the reported settle time is inside the threshold band
    assert.ok(Math.abs(springProgressAt(DEFAULT_SPRING, sim.settleMs / 1000) - 1) <= DEFAULT_SETTLE_THRESHOLD + 1e-4);
    // And 50 ms earlier the oscillation was still outside the band
    assert.ok(Math.abs(springProgressAt(DEFAULT_SPRING, Math.max(0, sim.settleMs / 1000 - 0.05)) - 1) > DEFAULT_SETTLE_THRESHOLD);
    // Samples
    assert.equal(sim.samples.length, 121);
    assert.equal(sim.samples[0].progress, 0);
    assert.equal(sim.samples[120].progress, 1);
    assert.ok(sim.samples.every((s) => Number.isFinite(s.tMs) && Number.isFinite(s.progress)));
    assert.ok(sim.peakTimeMs > 0 && sim.peakTimeMs < sim.settleMs);
    assert.ok(sim.peakProgress > 1.01 && sim.peakProgress < 1.06);
    assert.equal(sim.undershootPct, 0);
  });

  it("handles critical, overdamped and zero-damping edge cases", () => {
    const critical = simulateSpring({ stiffness: 200, damping: 40, mass: 2, initialVelocity: 0 });
    assert.equal(critical.regime, "critical");
    assert.equal(critical.settled, true);
    assert.ok(critical.overshootPct < 0.01, `Critical spring should not overshoot, got ${critical.overshootPct}`);
    assert.ok(critical.settleMs > 100 && critical.settleMs < 1500);
    assert.equal(critical.bounces, 0);

    const over = simulateSpring({ stiffness: 100, damping: 60, mass: 1, initialVelocity: 0 });
    assert.equal(over.regime, "overdamped");
    assert.equal(over.settled, true);
    assert.ok(over.overshootPct < 0.01);
    assert.ok(over.settleMs > critical.settleMs - 50, "Overdamped (zeta=3) settles slower than critical (zeta=1)");

    const undamped = simulateSpring({ stiffness: 180, damping: 0, mass: 1, initialVelocity: 0 });
    assert.equal(undamped.regime, "undamped");
    assert.equal(undamped.settled, false);
    assert.equal(undamped.capped, true);
    assert.equal(undamped.settleMs, 12000);
    assert.ok(undamped.overshootPct > 90, "Undamped spring swings up to ~200% progress");

    const cappedCustom = simulateSpring({ stiffness: 20, damping: 0.5, mass: 1, initialVelocity: 0, maxDuration: 3 });
    assert.equal(cappedCustom.capped, true);
    assert.equal(cappedCustom.settleMs, 3000);

    // Critical damping only overshoots when initial velocity exceeds wn (10 rad/s here)
    const criticalWithVelocity = simulateSpring({ stiffness: 200, damping: 40, mass: 2, initialVelocity: 15 });
    assert.equal(criticalWithVelocity.regime, "critical");
    assert.ok(criticalWithVelocity.overshootPct > 1, "Strong initial velocity should overshoot even at critical damping");
    const criticalGentle = simulateSpring({ stiffness: 200, damping: 40, mass: 2, initialVelocity: 4 });
    assert.equal(criticalGentle.overshootPct, 0, "Initial velocity below wn must not overshoot a critically damped spring");

    const negativeFlick = simulateSpring({ stiffness: 180, damping: 18, mass: 1, initialVelocity: -6 });
    assert.ok(negativeFlick.undershootPct > 5, `Negative initial velocity should undershoot first, got ${negativeFlick.undershootPct}%`);
    assert.ok(negativeFlick.lowTimeMs > 0 && negativeFlick.lowTimeMs < negativeFlick.settleMs);
  });

  it("responds monotonically to threshold, mass and damping changes", () => {
    const loose = simulateSpring({ ...DEFAULT_SPRING, settleThreshold: 0.02 });
    const tight = simulateSpring({ ...DEFAULT_SPRING, settleThreshold: 0.001 });
    const ultra = simulateSpring({ ...DEFAULT_SPRING, settleThreshold: 0.0001 });
    assert.ok(loose.settleMs < tight.settleMs);
    assert.ok(tight.settleMs <= ultra.settleMs);

    const heavy = simulateSpring({ stiffness: 180, damping: 20, mass: 4, initialVelocity: 0 });
    assert.ok(heavy.settleMs > tight.settleMs * 2, "Quadrupling mass slows the decay rate dramatically");
    assert.ok(heavy.dampingRatio < tight.dampingRatio);

    // Same damping, higher stiffness lowers the damping ratio and increases overshoot
    const stiff = simulateSpring({ stiffness: 600, damping: 20, mass: 1, initialVelocity: 0 });
    assert.ok(stiff.dampingRatio < tight.dampingRatio);
    assert.ok(stiff.overshootPct > tight.overshootPct * 3, "Higher stiffness with fixed damping overshoots much more");

    // Very light damping rings far longer than the default
    const ringy = simulateSpring({ stiffness: 180, damping: 8, mass: 1, initialVelocity: 0 });
    assert.ok(ringy.settleMs > tight.settleMs * 2);
    assert.ok(ringy.overshootPct > 30);

    const fastSnappy = simulateSpring(SPRING_PRESETS.find((p) => p.id === "snappy-ui"));
    const slowGentle = simulateSpring(SPRING_PRESETS.find((p) => p.id === "gentle-float"));
    assert.ok(fastSnappy.settleMs < slowGentle.settleMs);
  });

  it("is deterministic and guards invalid inputs", () => {
    const a = simulateSpring(DEFAULT_SPRING);
    const b = simulateSpring(DEFAULT_SPRING);
    assert.deepEqual(a, b);
    const guarded = simulateSpring({ stiffness: -50, damping: "oops", mass: 0, initialVelocity: 999 });
    assert.ok(Number.isFinite(guarded.settleMs));
    assert.ok(guarded.settleMs > 0);
    assert.equal(guarded.params.stiffness, SPRING_LIMITS.stiffness.min);
    assert.equal(guarded.params.mass, SPRING_LIMITS.mass.min);
    assert.equal(guarded.params.initialVelocity, SPRING_LIMITS.initialVelocity.max);
  });
});

/* ================================================================== */
describe("linear() easing generator", () => {
  const LINEAR_RE = /^linear\(0(?:, -?\d+(?:\.\d+)? \d+(?:\.\d+)?%)+, 1 100%\)$/;

  function parseLinear(css) {
    const inner = css.slice("linear(".length, -1);
    return inner.split(", ").map((part) => {
      const [val, pct] = part.split(" ");
      return { progress: Number(val), percent: pct ? Number(pct.replace("%", "")) : part === inner.split(", ")[0] ? 0 : 100 };
    });
  }

  it("enforces the 24–48 sample bounds and formats valid CSS", () => {
    const params = DEFAULT_SPRING;
    const low = generateLinearEasing(params, { points: 5 });
    assert.equal(low.requestedPoints, SPRING_POINT_LIMITS.min);
    assert.ok(low.pointCount <= 24 && low.pointCount >= 2);
    const high = generateLinearEasing(params, { points: 500 });
    assert.equal(high.requestedPoints, SPRING_POINT_LIMITS.max);
    assert.ok(high.pointCount <= 48);
    const mid = generateLinearEasing(params, { points: 32 });
    assert.equal(mid.requestedPoints, 32);
    assert.ok(mid.pointCount >= 24 && mid.pointCount <= 32);

    for (const result of [low, high, mid, generateLinearEasing(SPRING_PRESETS[2], { points: 48 })]) {
      assert.match(result.css, LINEAR_RE, `Bad linear() format: ${result.css.slice(0, 120)}`);
      assert.equal(result.css.startsWith("linear(0, "), true);
      assert.equal(result.css.endsWith(", 1 100%)"), true);
      const stops = parseLinear(result.css);
      assert.equal(stops[0].progress, 0);
      assert.equal(stops[0].percent, 0);
      assert.equal(stops[stops.length - 1].progress, 1);
      assert.equal(stops[stops.length - 1].percent, 100);
      for (let i = 0; i < stops.length; i += 1) {
        assert.ok(Number.isFinite(stops[i].progress) && Number.isFinite(stops[i].percent));
        assert.ok(stops[i].progress >= -1 && stops[i].progress <= 2, "progress must stay inside [-1, 2]");
        if (i > 0) {
          assert.ok(stops[i].percent > stops[i - 1].percent, "percentages must be strictly ascending");
          assert.notEqual(stops[i].progress, stops[i - 1].progress, "consecutive duplicate values must be collapsed");
        }
      }
    }
  });

  it("samples the true spring response at each stop time", () => {
    for (const preset of SPRING_PRESETS) {
      const result = generateLinearEasing(preset, { points: 40 });
      const stops = parseLinear(result.css);
      for (const stop of stops) {
        const tSec = (stop.percent / 100) * (result.settleMs / 1000);
        let expected = springProgressAt(preset, tSec);
        if (stop.percent === 0) expected = 0;
        if (stop.percent === 100) expected = 1;
        assert.ok(
          Math.abs(stop.progress - expected) <= 0.0025,
          `${preset.id}: stop ${stop.percent}% has ${stop.progress}, expected ${expected.toFixed(4)}`
        );
      }
      assert.equal(result.settleMs, simulateSpring(preset).settleMs);
    }
  });

  it("preserves overshoot for underdamped springs and avoids it for critical ones", () => {
    const bouncy = generateLinearEasing({ stiffness: 260, damping: 12, mass: 1, initialVelocity: 0 }, { points: 48 });
    const maxBouncy = Math.max(...bouncy.stops.map((s) => s.progress));
    assert.ok(maxBouncy > 1.1, `Bouncy spring linear() should carry overshoot, got ${maxBouncy}`);

    const critical = generateLinearEasing({ stiffness: 200, damping: 40, mass: 2, initialVelocity: 0 }, { points: 48 });
    const maxCritical = Math.max(...critical.stops.map((s) => s.progress));
    assert.ok(maxCritical <= 1.005, `Critical spring should not overshoot, got ${maxCritical}`);
  });

  it("formats stops directly and guards tiny stop arrays", () => {
    assert.equal(formatLinearEasing([{ percent: 0, progress: 0 }, { percent: 50, progress: 0.5 }, { percent: 100, progress: 1 }]), "linear(0, 0.5 50%, 1 100%)");
    assert.equal(formatLinearEasing([]), "linear(0, 1)");
    assert.equal(formatLinearEasing([{ percent: 0, progress: 0 }]), "linear(0, 1)");
    const stops = buildLinearStops(DEFAULT_SPRING, simulateSpring(DEFAULT_SPRING), { points: 10 });
    assert.ok(stops.length <= 24);
  });
});

/* ================================================================== */
describe("Cubic-bezier spring fallback fitter", () => {
  it("fits a bounded, deterministic bezier with a low error for default and critical springs", () => {
    const fit = approximateSpringBezier(DEFAULT_SPRING);
    assert.ok(fit.bezier.x1 >= 0 && fit.bezier.x1 <= 1);
    assert.ok(fit.bezier.x2 >= 0 && fit.bezier.x2 <= 1);
    assert.ok(fit.bezier.y1 >= -1 && fit.bezier.y1 <= 2.5);
    assert.ok(fit.bezier.y2 >= -1 && fit.bezier.y2 <= 2.5);
    assert.equal(fit.css, formatBezierCss(fit.bezier));
    assert.ok(fit.rmsError <= 0.03, `Default spring fit RMS too high: ${fit.rmsError}`);
    assert.ok(["good", "approximate"].includes(fit.quality));
    assert.equal(fit.samples, 25);
    assert.deepEqual(approximateSpringBezier(DEFAULT_SPRING), fit, "Fit must be deterministic");

    const critical = approximateSpringBezier({ stiffness: 200, damping: 40, mass: 2, initialVelocity: 0 });
    assert.ok(critical.rmsError <= 0.03, `Critical spring fit RMS too high: ${critical.rmsError}`);

    const gentle = approximateSpringBezier({ stiffness: 80, damping: 14, mass: 1, initialVelocity: 0 });
    assert.ok(gentle.rmsError <= 0.05);

    const bouncy = approximateSpringBezier({ stiffness: 260, damping: 12, mass: 1, initialVelocity: 0 });
    assert.ok(bouncy.rmsError > fit.rmsError, "Multi-bounce spring should fit worse than the mild default");
    assert.ok(bouncy.rmsError <= 0.25);
    assert.ok(bouncy.quality === "approximate" || bouncy.quality === "rough");
  });

  it("buildSpringModel reuses one simulation for stats, linear() and fallback", () => {
    const model = buildSpringModel(DEFAULT_SPRING, { points: 36 });
    assert.equal(model.linear.requestedPoints, 36);
    assert.equal(model.linear.settleMs, model.sim.settleMs);
    assert.equal(model.approx.settleMs, model.sim.settleMs);
    assert.equal(model.approx.css, approximateSpringBezier(DEFAULT_SPRING).css);
    assert.equal(model.linear.css, generateLinearEasing(DEFAULT_SPRING, { points: 36 }).css);
    const guarded = buildSpringModel({ stiffness: "bad" });
    assert.deepEqual(guarded.params, DEFAULT_SPRING);
  });

  it("generateSpringCss emits a fallback declaration before linear()", () => {
    const css = generateSpringCss(DEFAULT_SPRING, { selector: "card-pop", points: 24, delayMs: 80 });
    assert.ok(css.includes(".card-pop {"));
    const fallbackIdx = css.indexOf("transition-timing-function: cubic-bezier(");
    const linearIdx = css.indexOf("transition-timing-function: linear(");
    assert.ok(fallbackIdx > 0 && linearIdx > fallbackIdx, "cubic-bezier fallback must precede linear()");
    assert.ok(css.includes("transition-delay: 80ms;"));
    assert.ok(/transition-duration: \d+ms;/.test(css));
    const name = sanitizeSelector("bad name; } body{");
    const safe = generateSpringCss(DEFAULT_SPRING, { selector: "bad name; } body{" });
    assert.ok(safe.includes(`.${name} {`));
    assert.equal(safe.includes("body{"), false);
  });
});

/* ================================================================== */
describe("Selector sanitization & HTML escaping", () => {
  it("normalizes class names into safe CSS identifiers", () => {
    assert.equal(sanitizeSelector("motion-card"), "motion-card");
    assert.equal(sanitizeSelector("  .hero-card  "), "hero-card");
    assert.equal(sanitizeSelector("#myCard"), "myCard");
    assert.equal(sanitizeSelector("my card"), "my-card");
    assert.equal(sanitizeSelector("my   card!!"), "my-card");
    assert.equal(sanitizeSelector(""), "motion-card");
    assert.equal(sanitizeSelector(null), "motion-card");
    assert.equal(sanitizeSelector("   "), "motion-card");
    assert.equal(sanitizeSelector("123 test"), "m-123-test");
    assert.equal(sanitizeSelector("--weird"), "weird");
    assert.equal(sanitizeSelector("a_b-c"), "a_b-c");
    assert.equal(sanitizeSelector("x".repeat(200)).length, 48);
    assert.equal(sanitizeSelector("!!!", "fallback-name"), "fallback-name");
    assert.equal(sanitizeSelector("a\nb\tc"), "a-b-c");
  });

  it("neutralizes CSS and HTML injection attempts", () => {
    const attacks = [
      'x"; } body { display:none } .y',
      "</style><script>throw 1</script>",
      "a{color:red}",
      "x'); DROP TABLE tools;--",
      "‹script›",
      ".a,.b>c+d~e",
      "x\\0",
    ];
    for (const attack of attacks) {
      const name = sanitizeSelector(attack);
      assert.match(name, /^[A-Za-z0-9_-]+$/, `Unsafe selector output for ${attack}: ${name}`);
      assert.ok(name.length >= 1 && name.length <= 48);
    }
    assert.equal(sanitizeSelector("a{color:red}"), "acolorred");
  });

  it("escapes HTML metacharacters and quotes", () => {
    assert.equal(escapeHtml('<script>throw "x" & \'y\'</script>'), "&lt;script&gt;throw &quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;");
    assert.equal(escapeHtml("<img src=x onerror=steal()>"), "&lt;img src=x onerror=steal()&gt;");
    assert.equal(escapeHtml(null), "");
    assert.equal(escapeHtml(undefined), "");
    assert.equal(escapeHtml(42), "42");
    assert.equal(escapeHtml("plain"), "plain");
  });
});

/* ================================================================== */
describe("Keyframe validation", () => {
  it("accepts the default frames and normalized valid variants", () => {
    const ok = validateKeyframes(DEFAULT_KEYFRAMES);
    assert.equal(ok.valid, true);
    assert.equal(ok.errors.length, 0);
    assert.equal(ok.keyframes.length, 3);
    assert.deepEqual(ok.keyframes[0], DEFAULT_KEYFRAMES[0]);

    const withColor = cloneKeyframes().map((kf, i) => ({ ...kf, bgColor: i === 0 ? "#ABC" : i === 2 ? "#1D4ED8CC" : "" }));
    const res = validateKeyframes(withColor);
    assert.equal(res.valid, true);
    assert.equal(res.keyframes[0].bgColor, "#abc");
    assert.equal(res.keyframes[2].bgColor, "#1d4ed8cc");

    const two = validateKeyframes([cloneKeyframes()[0], { ...cloneKeyframes()[2], bgColor: null }]);
    assert.equal(two.valid, true);
    assert.equal(two.keyframes[1].bgColor, "");

    const four = validateKeyframes([
      { ...cloneKeyframes()[0] },
      { ...cloneKeyframes()[1], offset: 25 },
      { ...cloneKeyframes()[1], offset: 70 },
      { ...cloneKeyframes()[2] },
    ]);
    assert.equal(four.valid, true);
    assert.equal(four.keyframes.length, 4);
  });

  it("rejects wrong counts, bad endpoints, non-ascending offsets and out-of-range properties", () => {
    assert.equal(validateKeyframes("nope").valid, false);
    assert.equal(validateKeyframes(null).valid, false);
    assert.equal(validateKeyframes([]).valid, false);
    assert.equal(validateKeyframes([cloneKeyframes()[0]]).valid, false);

    const tooMany = [...cloneKeyframes(), { ...cloneKeyframes()[2], offset: 80 }, { ...cloneKeyframes()[2] }].slice(0, 5);
    const manyRes = validateKeyframes([
      { ...cloneKeyframes()[0] },
      { ...cloneKeyframes()[1], offset: 20 },
      { ...cloneKeyframes()[1], offset: 40 },
      { ...cloneKeyframes()[1], offset: 70 },
      { ...cloneKeyframes()[2] },
    ]);
    assert.equal(manyRes.valid, false);
    assert.ok(manyRes.errors.some((e) => e.field === "count"));
    assert.equal(tooMany.length, 5);

    const firstNotZero = cloneKeyframes();
    firstNotZero[0].offset = 5;
    assert.equal(validateKeyframes(firstNotZero).valid, false);

    const lastNot100 = cloneKeyframes();
    lastNot100[2].offset = 95;
    assert.equal(validateKeyframes(lastNot100).valid, false);

    const notAscending = cloneKeyframes();
    notAscending[1].offset = 0;
    assert.equal(validateKeyframes(notAscending).valid, false);

    const equalOffsets = cloneKeyframes();
    equalOffsets[1].offset = 100;
    assert.equal(validateKeyframes(equalOffsets).valid, false);

    const negativeOffset = cloneKeyframes();
    negativeOffset[1].offset = -10;
    assert.equal(validateKeyframes(negativeOffset).valid, false);

    const badProps = cloneKeyframes();
    badProps[1].opacity = 1.2;
    badProps[1].scale = -0.1;
    badProps[1].blur = 55;
    badProps[1].rotate = 2000;
    badProps[1].translateX = "abc";
    badProps[1].translateY = "";
    const propRes = validateKeyframes(badProps);
    assert.equal(propRes.valid, false);
    const fields = new Set(propRes.errors.map((e) => e.field));
    for (const f of ["opacity", "scale", "blur", "rotate", "translateX", "translateY"]) {
      assert.ok(fields.has(f), `Expected error for ${f}`);
    }
    assert.equal(propRes.keyframes, null);
  });

  it("validates hex colors strictly and rejects injection-shaped colors", () => {
    assert.equal(normalizeHexColor("#1D4ED8"), "#1d4ed8");
    assert.equal(normalizeHexColor(" #fff "), "#fff");
    assert.equal(normalizeHexColor("#1234"), "#1234");
    assert.equal(normalizeHexColor("#12345678"), "#12345678");
    for (const bad of ["red", "#12", "#12345", "#gggggg", "rgb(0,0,0)", "#fff; } body{", "url(x)", "", null]) {
      assert.equal(normalizeHexColor(bad), "", `Expected empty for ${bad}`);
    }
    const badColor = cloneKeyframes();
    badColor[1].bgColor = "#fff; } body { display:none";
    const res = validateKeyframes(badColor);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.field === "bgColor"));
  });

  it("validates single field edits with neighbor-aware offset rules", () => {
    const kfs = cloneKeyframes();
    assert.deepEqual(validateKeyframeField("offset", "42.5", kfs, 1), { valid: true, value: 42.5, message: "" });
    assert.equal(validateKeyframeField("offset", "0", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("offset", "100", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("offset", "abc", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("offset", "", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("offset", "50", kfs, 0).valid, false, "0% frame is fixed");
    assert.equal(validateKeyframeField("offset", "50", kfs, 2).valid, false, "100% frame is fixed");

    const tight = [
      { ...kfs[0], offset: 0 },
      { ...kfs[1], offset: 10 },
      { ...kfs[1], offset: 20 },
      { ...kfs[2], offset: 100 },
    ];
    assert.equal(validateKeyframeField("offset", "15", tight, 1).valid, true);
    assert.equal(validateKeyframeField("offset", "20", tight, 2).valid, true);
    const belowPrev = validateKeyframeField("offset", "10", tight, 2);
    assert.equal(belowPrev.valid, false);
    assert.ok(belowPrev.message.includes("10") && belowPrev.message.includes("100"), belowPrev.message);
    const tooLow = validateKeyframeField("offset", "5", tight, 2);
    assert.equal(tooLow.valid, false);
    assert.ok(tooLow.message.includes("10") && tooLow.message.includes("100"), tooLow.message);

    assert.equal(validateKeyframeField("opacity", "0.5", kfs, 1).valid, true);
    assert.equal(validateKeyframeField("opacity", "1.5", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("scale", "2.25", kfs, 1).valid, true);
    assert.equal(validateKeyframeField("scale", "-1", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("blur", "0", kfs, 1).valid, true);
    assert.equal(validateKeyframeField("blur", "41", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("translateX", "-2000", kfs, 1).valid, true);
    assert.equal(validateKeyframeField("translateX", "2001", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("unknown", "1", kfs, 1).valid, false);
    assert.equal(validateKeyframeField("rotate", "abc", kfs, 1).valid, false);
  });
});

/* ================================================================== */
describe("Timeline helpers", () => {
  it("formats transforms and declarations consistently", () => {
    const kf = { offset: 0, translateX: 12, translateY: -8.5, scale: 1.1, rotate: -45, opacity: 0.5, blur: 4, bgColor: "#1d4ed8" };
    assert.equal(formatKeyframeTransform(kf), "translateX(12px) translateY(-8.5px) scale(1.1) rotate(-45deg)");
    assert.deepEqual(formatKeyframeDeclarations(kf), [
      "transform: translateX(12px) translateY(-8.5px) scale(1.1) rotate(-45deg);",
      "opacity: 0.5;",
      "filter: blur(4px);",
      "background-color: #1d4ed8;",
    ]);
    const noColor = formatKeyframeDeclarations({ ...kf, bgColor: "" });
    assert.equal(noColor.length, 3);
    const badColor = formatKeyframeDeclarations({ ...kf, bgColor: "#fff; } body{" });
    assert.equal(badColor.length, 3, "Invalid color must be dropped");
  });

  it("interpolates properties and adds a frame at the widest gap midpoint", () => {
    const a = { offset: 0, translateX: 0, translateY: 20, scale: 0.9, rotate: 0, opacity: 0, blur: 8, bgColor: "" };
    const b = { offset: 100, translateX: 40, translateY: 0, scale: 1.1, rotate: 90, opacity: 1, blur: 0, bgColor: "#1d4ed8" };
    const mid = interpolateKeyframeProps(a, b, 0.5);
    assert.deepEqual(mid, { translateX: 20, translateY: 10, scale: 1, rotate: 45, opacity: 0.5, blur: 4, bgColor: "#1d4ed8" });
    assert.deepEqual(interpolateKeyframeProps(a, b, -5), { ...mid, translateX: 0, translateY: 20, scale: 0.9, rotate: 0, opacity: 0, blur: 8 });

    const two = [a, b];
    const three = addKeyframe(two);
    assert.equal(three.length, 3);
    assert.equal(three[1].offset, 50);
    assert.equal(three[1].translateY, 10);
    assert.equal(two.length, 2, "addKeyframe must not mutate its input");

    const four = addKeyframe(three);
    assert.equal(four.length, 4);
    assert.deepEqual(four.map((k) => k.offset), [0, 25, 50, 100], "Ties go to the first widest gap");
    assert.equal(four[1].translateY, 15);
    const five = addKeyframe(four);
    assert.equal(five.length, 4, "Never exceeds 4 frames");
    assert.deepEqual(five, four);

    const uneven = addKeyframe([
      { ...a, offset: 0 },
      { ...b, offset: 20 },
      { ...b, offset: 100 },
    ]);
    assert.equal(uneven[2].offset, 60, "Inserts at the midpoint of the widest gap");
    assert.equal(addKeyframe(null).length, 0);
  });

  it("removes only interior frames and protects the 0% / 100% endpoints", () => {
    const kfs = cloneKeyframes();
    const removed = removeKeyframe(kfs, 1);
    assert.equal(removed.length, 2);
    assert.equal(removed[0].offset, 0);
    assert.equal(removed[1].offset, 100);
    assert.equal(kfs.length, 3, "removeKeyframe must not mutate its input");
    assert.equal(removeKeyframe(removed, 0).length, 2);
    assert.equal(removeKeyframe(removed, 1).length, 2);
    assert.equal(removeKeyframe(removed, 0)[0].offset, 0);
    assert.equal(removeKeyframe(null, 0).length, 0);
    const four = [
      { ...kfs[0], offset: 0 },
      { ...kfs[1], offset: 20 },
      { ...kfs[1], offset: 70 },
      { ...kfs[2], offset: 100 },
    ];
    const out = removeKeyframe(four, 2);
    assert.equal(out.length, 3);
    assert.deepEqual(out.map((k) => k.offset), [0, 20, 100]);
  });

  it("clamps dragged offsets between neighbours with a minimum gap", () => {
    const kfs = cloneKeyframes(); // 0, 60, 100
    assert.equal(clampKeyframeOffset(kfs, 0, 55), 0);
    assert.equal(clampKeyframeOffset(kfs, 2, 10), 100);
    assert.equal(clampKeyframeOffset(kfs, 1, 42.26), 42.3);
    assert.equal(clampKeyframeOffset(kfs, 1, -20), 1);
    assert.equal(clampKeyframeOffset(kfs, 1, 500), 99);
    assert.equal(clampKeyframeOffset(kfs, 1, "abc"), 60);
    const four = [
      { offset: 0 },
      { offset: 20 },
      { offset: 70 },
      { offset: 100 },
    ];
    assert.equal(clampKeyframeOffset(four, 1, 69), 69);
    assert.equal(clampKeyframeOffset(four, 2, 21), 21);
    assert.equal(clampKeyframeOffset(four, 1, 69, 2), 68);
    // When the minimum gap cannot fit, fall back to the midpoint between neighbours
    assert.equal(clampKeyframeOffset([{ offset: 0 }, { offset: 2 }, { offset: 3 }, { offset: 100 }], 1, 2.5, 2), 1.5);
  });
});

/* ================================================================== */
describe("CSS / Tailwind / WAAPI generators", () => {
  const timing = "cubic-bezier(0.22, 1, 0.36, 1)";

  it("generates complete @keyframes CSS with animation shorthand and reduced-motion block", () => {
    const css = generateKeyframesCss({
      selector: "motion-card",
      keyframes: DEFAULT_KEYFRAMES,
      timingFunction: timing,
      durationMs: 600,
      delayMs: 120,
      iterations: 3,
      direction: "alternate",
      fillMode: "both",
    });
    assert.ok(css.includes("@keyframes motion-card {"));
    assert.ok(css.includes("  0% {"));
    assert.ok(css.includes("  60% {"));
    assert.ok(css.includes("  100% {"));
    assert.ok(css.includes("transform: translateX(0px) translateY(28px) scale(0.96) rotate(0deg);"));
    assert.ok(css.includes("opacity: 0;"));
    assert.ok(css.includes("filter: blur(6px);"));
    assert.ok(css.includes(".motion-card {"));
    assert.ok(css.includes(`animation: motion-card 600ms ${timing} 120ms 3 alternate both;`));
    assert.ok(css.includes("will-change: transform, opacity, filter;"));
    assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"));
    assert.ok(css.includes("animation: none !important;"));
    assert.ok(css.includes("opacity: 1 !important;"));
    // Balanced braces
    assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
  });

  it("supports infinite iterations, colors and arbitrary timing functions", () => {
    const frames = cloneKeyframes().map((kf, i) => ({ ...kf, bgColor: i === 0 ? "#1d4ed8" : i === 2 ? "#065f46" : "" }));
    const css = generateKeyframesCss({
      selector: "pulse",
      keyframes: frames,
      timingFunction: "linear(0, 0.4 30%, 1.02 70%, 1 100%)",
      iterations: "infinite",
      direction: "normal",
      fillMode: "forwards",
    });
    assert.ok(css.includes("infinite normal forwards;"));
    assert.ok(css.includes("background-color: #1d4ed8;"));
    assert.ok(css.includes("background-color: #065f46;"));
    assert.ok(css.includes("easing: linear(0, 0.4 30%, 1.02 70%, 1 100%)".replace("easing: ", "")) || css.includes("linear(0, 0.4 30%, 1.02 70%, 1 100%)"));
    assert.ok(css.includes("transition: none !important;"));
    assert.ok(css.includes("background-color: #065f46 !important;"));

    const inf = generateKeyframesCss({ iterations: Infinity });
    assert.ok(inf.includes("infinite"));
    const strInf = generateKeyframesCss({ iterations: "infinite" });
    assert.ok(strInf.includes("infinite"));
  });

  it("sanitizes selectors, clamps timings and falls back safely on invalid easing or keyframes", () => {
    const injected = generateKeyframesCss({
      selector: 'x"; } body { display:none } .y',
      timingFunction: "ease; } body { display:none",
      durationMs: 999999,
      delayMs: -50,
      iterations: 0,
      direction: "sideways",
      fillMode: "sticky",
    });
    assert.equal(injected.includes("body {"), false);
    assert.equal(injected.includes("display:none"), false);
    assert.ok(injected.includes("@keyframes x-body-displaynone-y {"));
    assert.ok(injected.includes(".x-body-displaynone-y {"));
    assert.ok(injected.includes("animation: x-body-displaynone-y 60000ms ease 0ms 1 normal both;"));
    assert.equal((injected.match(/{/g) || []).length, (injected.match(/}/g) || []).length);

    const invalidKf = generateKeyframesCss({ keyframes: [{ offset: 0 }] });
    assert.ok(invalidKf.startsWith("/* Warning: supplied keyframes were invalid"));
    assert.ok(invalidKf.includes("@keyframes motion-card {"));
    assert.ok(invalidKf.includes("60% {"));
    assert.equal((invalidKf.match(/{/g) || []).length, (invalidKf.match(/}/g) || []).length);

    const noReduced = generateKeyframesCss({ includeReducedMotion: false });
    assert.equal(noReduced.includes("prefers-reduced-motion"), false);
  });

  it("generates Tailwind v4 @theme tokens with nested keyframes", () => {
    const tw = generateTailwindV4({
      selector: "card-pop",
      keyframes: DEFAULT_KEYFRAMES,
      timingFunction: timing,
      durationMs: 450,
      delayMs: 50,
      iterations: "infinite",
      direction: "alternate",
      fillMode: "forwards",
    });
    assert.ok(tw.includes("@theme {"));
    assert.ok(tw.includes("--ease-card-pop: cubic-bezier(0.22, 1, 0.36, 1);"));
    assert.ok(tw.includes("--animate-card-pop: card-pop 450ms cubic-bezier(0.22, 1, 0.36, 1) 50ms infinite alternate forwards;"));
    assert.ok(tw.includes("  @keyframes card-pop {"));
    assert.ok(tw.includes("    0% {"));
    assert.ok(tw.includes("    100% {"));
    assert.ok(tw.includes('class="animate-card-pop"'));
    assert.equal((tw.match(/{/g) || []).length, (tw.match(/}/g) || []).length);
    assert.ok(tw.includes("background-color") === false);

    const injected = generateTailwindV4({ selector: "a b{c}", timingFunction: "ease; } html{display:none" });
    assert.ok(injected.includes("--ease-a-bc: ease;"));
    assert.equal(injected.includes("html{"), false);
    assert.equal((injected.match(/{/g) || []).length, (injected.match(/}/g) || []).length);
  });

  it("builds a WAAPI spec and emits syntactically valid JS", () => {
    const frames = cloneKeyframes();
    frames[1].bgColor = "#1d4ed8";
    const spec = buildWaapiSpec({
      selector: "hero-enter",
      keyframes: frames,
      timingFunction: timing,
      durationMs: 800,
      delayMs: 100,
      iterations: "infinite",
      direction: "reverse",
      fillMode: "none",
    });
    assert.equal(spec.selector, ".hero-enter");
    assert.equal(spec.keyframes.length, 3);
    assert.deepEqual(spec.keyframes.map((f) => f.offset), [0, 0.6, 1]);
    assert.equal(spec.keyframes[0].transform, "translateX(0px) translateY(28px) scale(0.96) rotate(0deg)");
    assert.equal(spec.keyframes[0].opacity, 0);
    assert.equal(spec.keyframes[0].filter, "blur(6px)");
    assert.equal(spec.keyframes[0].backgroundColor, undefined);
    assert.equal(spec.keyframes[1].backgroundColor, "#1d4ed8");
    assert.equal(spec.options.duration, 800);
    assert.equal(spec.options.delay, 100);
    assert.equal(spec.options.iterations, Infinity);
    assert.equal(spec.options.direction, "reverse");
    assert.equal(spec.options.fill, "none");
    assert.equal(spec.options.easing, timing);

    const js = generateWaapi({
      selector: "hero-enter",
      keyframes: frames,
      timingFunction: timing,
      durationMs: 800,
      delayMs: 100,
      iterations: "infinite",
      direction: "reverse",
      fillMode: "none",
    });
    assert.ok(js.includes('document.querySelector(".hero-enter")'));
    assert.ok(js.includes("target.animate("));
    assert.ok(js.includes("duration: 800,"));
    assert.ok(js.includes("delay: 100,"));
    assert.ok(js.includes("iterations: Infinity,"));
    assert.ok(js.includes('direction: "reverse",'));
    assert.ok(js.includes('fill: "none",'));
    assert.ok(js.includes(`easing: "${timing}",`));
    assert.ok(js.includes('backgroundColor: "#1d4ed8"'));
    assert.doesNotThrow(() => new Function(js), "Generated WAAPI code must parse as JavaScript");

    const finite = generateWaapi({ iterations: 3, selector: 'q"; document.body.innerHTML="x' });
    assert.ok(finite.includes("iterations: 3,"));
    assert.ok(finite.includes('document.querySelector(".q-documentbodyinnerHTMLx")'));
    assert.equal(finite.includes("document.body.innerHTML"), false);
    assert.doesNotThrow(() => new Function(finite));
  });

  it("generates transition timing CSS for bezier and spring sources", () => {
    const bz = generateTimingCss({ selector: "btn-press", easingSource: "bezier", bezier: DEFAULT_BEZIER, durationMs: 240, delayMs: 30 });
    assert.ok(bz.includes(".btn-press {"));
    assert.ok(bz.includes("transition-duration: 240ms;"));
    assert.ok(bz.includes("transition-delay: 30ms;"));
    assert.ok(bz.includes("transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);"));
    assert.ok(bz.includes("transition-property: transform, opacity, filter;"));

    const spring = generateTimingCss({ selector: "sheet", easingSource: "spring", spring: DEFAULT_SPRING, springPoints: 28, delayMs: 40 });
    const fallbackIdx = spring.indexOf("transition-timing-function: cubic-bezier(");
    const linearIdx = spring.indexOf("transition-timing-function: linear(");
    assert.ok(fallbackIdx > 0 && linearIdx > fallbackIdx);
    assert.ok(spring.includes("transition-delay: 40ms;"));
    assert.ok(spring.includes("28 sampled stops"));
    assert.ok(spring.includes("Underdamped"));
    const durMatch = /transition-duration: (\d+)ms;/.exec(spring);
    assert.ok(durMatch);
    const expectedDur = Math.round(simulateSpring(DEFAULT_SPRING).settleMs);
    assert.ok(Math.abs(Number(durMatch[1]) - expectedDur) <= 1);

    const injected = generateTimingCss({ selector: "a; } body{color:red", bezier: { x1: 9, y1: 99, x2: -1, y2: -99 } });
    assert.equal(injected.includes("body{"), false);
    assert.ok(injected.includes("cubic-bezier(1, 3, 0, -2)"));
    assert.equal((injected.match(/{/g) || []).length, (injected.match(/}/g) || []).length);
  });

  it("generates prefers-reduced-motion snippets for keyframes and timing modes", () => {
    const kf = generateReducedMotionCss({ selector: "motion-card", keyframes: DEFAULT_KEYFRAMES, mode: "keyframes" });
    assert.ok(kf.includes("@media (prefers-reduced-motion: reduce) {"));
    assert.ok(kf.includes("animation: none !important;"));
    assert.ok(kf.includes("transform: translateX(0px) translateY(0px) scale(1) rotate(0deg) !important;"));
    assert.ok(kf.includes("opacity: 1 !important;"));
    assert.ok(kf.includes("filter: blur(0px) !important;"));
    assert.equal((kf.match(/{/g) || []).length, (kf.match(/}/g) || []).length);

    const timingMode = generateReducedMotionCss({ selector: "fade", mode: "timing" });
    assert.ok(timingMode.includes(".fade {"));
    assert.ok(timingMode.includes("transition-duration: 0.01ms !important;"));
    assert.ok(timingMode.includes("animation-iteration-count: 1 !important;"));
    const sanitized = generateReducedMotionCss({ selector: "x} body{" });
    assert.equal(sanitized.includes("body{"), false);
    assert.equal((sanitized.match(/{/g) || []).length, (sanitized.match(/}/g) || []).length);
  });
});

/* ================================================================== */
describe("Timing settings & state normalization", () => {
  it("normalizes timing settings with clamps and enum fallbacks", () => {
    assert.deepEqual(normalizeTimingSettings(DEFAULT_TIMING), {
      durationMs: 600,
      delayMs: 0,
      iterations: "1",
      direction: "normal",
      fillMode: "both",
      speed: 1,
      loop: false,
    });
    assert.equal(normalizeIterations("infinite"), "infinite");
    assert.equal(normalizeIterations(Infinity), "infinite");
    assert.equal(normalizeIterations("Infinity"), "infinite");
    assert.equal(normalizeIterations(3), "3");
    assert.equal(normalizeIterations(2.6), "3");
    assert.equal(normalizeIterations(0), "1");
    assert.equal(normalizeIterations(-4), "1");
    assert.equal(normalizeIterations(99999), "1000");
    assert.equal(normalizeIterations("abc"), "1");
    assert.equal(normalizeIterations(null), "1");

    const clamped = normalizeTimingSettings({ durationMs: -50, delayMs: 999999, iterations: 0, direction: "diagonal", fillMode: "auto", speed: 3, loop: 1 });
    assert.equal(clamped.durationMs, 1);
    assert.equal(clamped.delayMs, 60000);
    assert.equal(clamped.iterations, "1");
    assert.equal(clamped.direction, "normal");
    assert.equal(clamped.fillMode, "both");
    assert.equal(clamped.speed, 1);
    assert.equal(clamped.loop, true);
    assert.equal(normalizeTimingSettings({ speed: 0.25 }).speed, 0.25);
    assert.equal(normalizeTimingSettings({ speed: 0.5 }).speed, 0.5);
  });

  it("normalizes hostile or corrupted persisted state back to safe defaults", () => {
    const fallback = normalizeStudioState(null);
    assert.deepEqual(fallback, DEFAULT_STATE);
    assert.notEqual(fallback, DEFAULT_STATE);
    assert.notEqual(fallback.bezier, DEFAULT_STATE.bezier);
    assert.notEqual(fallback.keyframes, DEFAULT_STATE.keyframes);

    const garbage = normalizeStudioState({
      tab: "hacked",
      exportTab: "evil",
      easingSource: "magic",
      bezier: { x1: 5, y1: 99, x2: -1, y2: -99 },
      ghostBezier: "bad",
      spring: { stiffness: 0, damping: -5, mass: 0, initialVelocity: 100 },
      springPoints: 900,
      keyframes: [{ offset: 50, opacity: 99 }],
      selector: '<img src=x onerror="steal()">',
      timing: { durationMs: -100, delayMs: -5, iterations: "77", direction: "sideways", fillMode: "weird", speed: 9, loop: "yes" },
      compareLinear: "yes",
    });
    assert.equal(garbage.tab, "bezier");
    assert.equal(garbage.exportTab, "timing");
    assert.equal(garbage.easingSource, "bezier");
    assert.deepEqual(garbage.bezier, DEFAULT_BEZIER);
    assert.deepEqual(garbage.ghostBezier, DEFAULT_GHOST_BEZIER);
    assert.deepEqual(garbage.spring, DEFAULT_SPRING);
    assert.equal(garbage.springPoints, 48);
    assert.deepEqual(garbage.keyframes, DEFAULT_KEYFRAMES);
    assert.match(garbage.selector, /^[A-Za-z0-9_-]+$/);
    assert.equal(garbage.selector.includes("<"), false);
    assert.equal(garbage.timing.durationMs, 50);
    assert.equal(garbage.timing.delayMs, 0);
    assert.equal(garbage.timing.iterations, "1");
    assert.equal(garbage.timing.direction, "normal");
    assert.equal(garbage.timing.fillMode, "both");
    assert.equal(garbage.timing.speed, 1);
    assert.equal(garbage.timing.loop, false);
    assert.equal(garbage.compareLinear, true);

    const custom = normalizeStudioState({
      tab: "spring",
      exportTab: "waapi",
      easingSource: "spring",
      bezier: { x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 },
      spring: { stiffness: 300, damping: 24, mass: 1, initialVelocity: 0 },
      springPoints: 40,
      keyframes: DEFAULT_KEYFRAMES,
      selector: "My Hero!",
      timing: { durationMs: 900, delayMs: 100, iterations: "infinite", direction: "alternate", fillMode: "forwards", speed: 0.5, loop: true },
      compareLinear: false,
    });
    assert.equal(custom.tab, "spring");
    assert.equal(custom.exportTab, "waapi");
    assert.equal(custom.easingSource, "spring");
    assert.deepEqual(custom.bezier, { x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 });
    assert.equal(custom.spring.stiffness, 300);
    assert.equal(custom.springPoints, 40);
    assert.equal(custom.selector, "My-Hero");
    assert.equal(custom.timing.iterations, "infinite");
    assert.equal(custom.timing.speed, 0.5);
    assert.equal(custom.timing.loop, true);
    assert.equal(custom.compareLinear, false);
    assert.equal(custom.keyframes.length, 3);
  });

  it("clamps helpers behave predictably at boundaries", () => {
    assert.equal(clampNumber(5, 0, 1, 0.5), 1);
    assert.equal(clampNumber(-5, 0, 1, 0.5), 0);
    assert.equal(clampNumber("bad", 0, 1, 0.5), 0.5);
    assert.equal(clampNumber(Infinity, 0, 1, 0.5), 0.5);
    assert.equal(clampInt(2.6, 1, 10, 5), 3);
    assert.equal(clampInt("bad", 1, 10, 5), 5);
    assert.equal(BEZIER_LIMITS.x.max, 1);
    assert.equal(BEZIER_LIMITS.y.min, -2);
    assert.equal(KEYFRAME_LIMITS.opacity.max, 1);
    assert.equal(TIMING_LIMITS.speeds.length, 3);
    assert.equal(TIMING_LIMITS.iterations.includes("infinite"), true);
    assert.equal(SPRING_LIMITS.mass.min, 0.1);
  });
});
