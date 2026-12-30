// Pure ES module for ForgeDesk WCAG 2.1, APCA Contrast & Color System Studio.
// Zero DOM access so it runs identically in browsers and Node.js.

export const PALETTE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

const LIGHTNESS_TARGETS = {
  50: 0.97,
  100: 0.92,
  200: 0.84,
  300: 0.72,
  400: 0.59,
  500: null, // Anchor exact base color at 500
  600: 0.42,
  700: 0.33,
  800: 0.24,
  900: 0.16,
  950: 0.09,
};

// APCA-W3 0.0.98G-4g constants
const APCA = {
  mainTRC: 2.4,
  sRco: 0.2126729,
  sGco: 0.7151522,
  sBco: 0.0721750,
  normBG: 0.56,
  normTXT: 0.57,
  revTXT: 0.62,
  revBG: 0.65,
  blkThrs: 0.022,
  blkClmp: 1.414,
  scaleBoW: 1.14,
  scaleWoB: 1.14,
  loBoWoffset: 0.027,
  loWoBoffset: 0.027,
  loClip: 0.1,
  deltaYmin: 0.0005,
};

// Viénot (1999) / Machado linear-RGB color-vision deficiency simulation matrices (row-major 3x3)
export const COLOR_BLINDNESS_TYPES = [
  {
    id: "normal",
    label: "Normal",
    description: "Standard trichromatic vision",
    matrix: [
      1, 0, 0,
      0, 1, 0,
      0, 0, 1,
    ],
  },
  {
    id: "protanopia",
    label: "Protanopia",
    description: "Red-blind (~1% of males)",
    matrix: [
      0.152286, 1.052583, -0.204868,
      0.114503, 0.786281, 0.099216,
      -0.003882, -0.048116, 1.051998,
    ],
  },
  {
    id: "deuteranopia",
    label: "Deuteranopia",
    description: "Green-blind (~1% of males)",
    matrix: [
      0.367322, 0.860646, -0.227968,
      0.280085, 0.672501, 0.047413,
      -0.011820, 0.042940, 0.968881,
    ],
  },
  {
    id: "tritanopia",
    label: "Tritanopia",
    description: "Blue-blind (rare, <0.01%)",
    matrix: [
      1.255528, -0.076749, -0.178779,
      -0.078411, 0.930809, 0.147602,
      0.004733, 0.691367, 0.303900,
    ],
  },
  {
    id: "achromatopsia",
    label: "Achromatopsia",
    description: "Complete monochromacy (luminance only)",
    matrix: [
      0.2126, 0.7152, 0.0722,
      0.2126, 0.7152, 0.0722,
      0.2126, 0.7152, 0.0722,
    ],
  },
];

export const DEFAULT_PRESETS = [
  { id: "cobalt-paper", name: "Cobalt on Paper", fg: "#1d4ed8", bg: "#fafafa", brand: "#1d4ed8" },
  { id: "obsidian-light", name: "Obsidian Studio", fg: "#f4f4f5", bg: "#111114", brand: "#3b82f6" },
  { id: "ink-white", name: "Editorial Ink", fg: "#09090b", bg: "#ffffff", brand: "#0f766e" },
  { id: "emerald-badge", name: "Success Alert", fg: "#047857", bg: "#ecfdf5", brand: "#047857" },
  { id: "failing-slate", name: "Failing Slate", fg: "#94a3b8", bg: "#ffffff", brand: "#64748b" },
];

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function roundTo(n, decimals = 2) {
  const f = 10 ** decimals;
  const r = Math.round((Number(n) + Number.EPSILON) * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export function escapeXml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Parse #RGB, #RRGGBB, bare hex, rgb()/rgba(), hsl()/hsla(), or { r, g, b }.
 * Returns null for invalid input.
 */
export function parseColor(input) {
  if (input && typeof input === "object" && "r" in input && "g" in input && "b" in input) {
    const r = Number(input.r);
    const g = Number(input.g);
    const b = Number(input.b);
    if ([r, g, b].every((v) => Number.isFinite(v) && v >= 0 && v <= 255)) {
      return { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
    }
    return null;
  }

  const raw = String(input ?? "").trim();
  if (!raw) return null;

  const hexMatch = raw.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    };
  }

  const rgbMatch = raw.match(
    /^rgba?\(\s*(\d{1,3})\s*(?:,|\s)\s*(\d{1,3})\s*(?:,|\s)\s*(\d{1,3})(?:\s*(?:,|\/)\s*[\d.]+%?)?\s*\)$/i
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return { r, g, b };
    }
    return null;
  }

  const hslMatch = raw.match(
    /^hsla?\(\s*(-?[\d.]+)(?:deg)?\s*(?:,|\s)\s*([\d.]+)%\s*(?:,|\s)\s*([\d.]+)%(?:\s*(?:,|\/)\s*[\d.]+%?)?\s*\)$/i
  );
  if (hslMatch) {
    const h = Number(hslMatch[1]);
    const s = Number(hslMatch[2]);
    const l = Number(hslMatch[3]);
    if (Number.isFinite(h) && s >= 0 && s <= 100 && l >= 0 && l <= 100) {
      return hslToRgb({ h, s: s / 100, l: l / 100 });
    }
    return null;
  }

  return null;
}

export function rgbToHex(color) {
  const c = parseColor(color);
  if (!c) return null;
  const toHex = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

export function formatRgb(color) {
  const c = parseColor(color);
  if (!c) return "";
  return `rgb(${c.r}, ${c.g}, ${c.b})`;
}

export function formatHsl(color) {
  const h = rgbToHsl(color);
  if (!h) return "";
  return `hsl(${Math.round(h.h)}, ${Math.round(h.s * 100)}%, ${Math.round(h.l * 100)}%)`;
}

export function rgbToHsl(color) {
  const c = parseColor(color);
  if (!c) return null;
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h, s, l };
}

export function hslToRgb({ h, s, l }) {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 1);
  const lig = clamp(l, 0, 1);

  if (sat === 0) {
    const v = Math.round(lig * 255);
    return { r: v, g: v, b: v };
  }

  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const hk = hue / 360;

  const hue2rgb = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  return {
    r: Math.round(hue2rgb(hk + 1 / 3) * 255),
    g: Math.round(hue2rgb(hk) * 255),
    b: Math.round(hue2rgb(hk - 1 / 3) * 255),
  };
}

function srgbToLinearWcag(channel) {
  const s = clamp(channel / 255, 0, 1);
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function linearToSrgbChannel(lin) {
  const c = clamp(lin, 0, 1);
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return clamp(Math.round(s * 255), 0, 255);
}

/**
 * Exact WCAG 2.1 relative luminance (0 to 1).
 */
export function relativeLuminance(color) {
  const c = parseColor(color);
  if (!c) throw new Error("Invalid color input for relativeLuminance");
  return (
    0.2126 * srgbToLinearWcag(c.r) +
    0.7152 * srgbToLinearWcag(c.g) +
    0.0722 * srgbToLinearWcag(c.b)
  );
}

/**
 * Exact WCAG 2.1 contrast ratio between two colors (1 to 21).
 */
export function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * APCA-W3 0.0.98G-4g perceptual contrast value (Lc, approx -108 to +106).
 * Positive = dark text on light background. Negative = light text on dark background.
 */
export function apcaContrast(fg, bg) {
  const txtRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!txtRgb || !bgRgb) return null;

  let Ytxt =
    APCA.sRco * (txtRgb.r / 255) ** APCA.mainTRC +
    APCA.sGco * (txtRgb.g / 255) ** APCA.mainTRC +
    APCA.sBco * (txtRgb.b / 255) ** APCA.mainTRC;
  let Ybg =
    APCA.sRco * (bgRgb.r / 255) ** APCA.mainTRC +
    APCA.sGco * (bgRgb.g / 255) ** APCA.mainTRC +
    APCA.sBco * (bgRgb.b / 255) ** APCA.mainTRC;

  if (Ytxt < APCA.blkThrs) Ytxt += (APCA.blkThrs - Ytxt) ** APCA.blkClmp;
  if (Ybg < APCA.blkThrs) Ybg += (APCA.blkThrs - Ybg) ** APCA.blkClmp;

  if (Math.abs(Ybg - Ytxt) < APCA.deltaYmin) return 0;

  let outputContrast = 0;
  if (Ybg > Ytxt) {
    const sapc = (Ybg ** APCA.normBG - Ytxt ** APCA.normTXT) * APCA.scaleBoW;
    outputContrast = sapc < APCA.loClip ? 0 : (sapc - APCA.loBoWoffset) * 100;
  } else {
    const sapc = (Ybg ** APCA.revBG - Ytxt ** APCA.revTXT) * APCA.scaleWoB;
    outputContrast = sapc > -APCA.loClip ? 0 : (sapc + APCA.loWoBoffset) * 100;
  }

  return Object.is(outputContrast, -0) ? 0 : outputContrast;
}

/**
 * Translate an APCA Lc score into practical typography reading-size guidance.
 */
export function apcaGuidance(lc) {
  const score = Number(lc);
  if (!Number.isFinite(score)) return null;
  const abs = Math.abs(score);
  const polarity = score > 0 ? "dark-on-light" : score < 0 ? "light-on-dark" : "neutral";
  const polarityLabel = score > 0 ? "Dark on Light" : score < 0 ? "Light on Dark" : "Zero Contrast";

  let tier = "Fail";
  let badgeClass = "danger";
  let summary = "Too low for readable text or meaningful UI indicators.";
  let minBody = "Not legible";
  let minLarge = "Not legible";

  if (abs >= 90) {
    tier = "Preferred Body";
    badgeClass = "success";
    summary = "Exceeds optimal fluency for small body copy (14px regular and finer).";
    minBody = "14px (400)";
    minLarge = "12px (500)";
  } else if (abs >= 75) {
    tier = "Body Text";
    badgeClass = "success";
    summary = "Comfortable for long-form paragraphs at 16px regular or 14px medium.";
    minBody = "16px (400)";
    minLarge = "14px (500)";
  } else if (abs >= 60) {
    tier = "Content Text";
    badgeClass = "accent";
    summary = "Use for subheadings, bold UI labels, or content text 24px regular / 16px bold.";
    minBody = "24px (400)";
    minLarge = "16px (700)";
  } else if (abs >= 45) {
    tier = "Large Headlines";
    badgeClass = "warning";
    summary = "Sufficient for large headlines (36px regular / 24px bold) and crisp icons.";
    minBody = "36px (400)";
    minLarge = "24px (700)";
  } else if (abs >= 30) {
    tier = "Spot & UI Only";
    badgeClass = "warning";
    summary = "Spot text, large display, placeholders, or disabled controls only.";
    minBody = "Display only";
    minLarge = "48px+ (400)";
  } else if (abs >= 15) {
    tier = "Non-Text Subtle";
    badgeClass = "danger";
    summary = "Faint dividers and structural borders only. Never use for readable text.";
    minBody = "Fail";
    minLarge = "Fail";
  }

  return {
    lc: roundTo(score, 1),
    absLc: roundTo(abs, 1),
    polarity,
    polarityLabel,
    tier,
    badgeClass,
    summary,
    minBody,
    minLarge,
    checks: {
      bodyPreferred: abs >= 90,
      bodyStandard: abs >= 75,
      contentBold: abs >= 60,
      largeHead: abs >= 45,
      spotUi: abs >= 30,
    },
  };
}

/**
 * Full dual-engine WCAG 2.1 + APCA evaluation.
 */
export function evaluateContrast(fg, bg) {
  const fgRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!fgRgb || !bgRgb) return null;

  const fgLuminance = relativeLuminance(fgRgb);
  const bgLuminance = relativeLuminance(bgRgb);
  const ratio = (Math.max(fgLuminance, bgLuminance) + 0.05) / (Math.min(fgLuminance, bgLuminance) + 0.05);
  const ratioRounded = roundTo(ratio, 2);

  const checks = {
    normalAA: ratio >= 4.5,
    normalAAA: ratio >= 7,
    largeAA: ratio >= 3,
    largeAAA: ratio >= 4.5,
    uiAA: ratio >= 3,
  };

  let grade = "Fail";
  if (checks.normalAAA) grade = "AAA";
  else if (checks.normalAA) grade = "AA";
  else if (checks.largeAA) grade = "AA Large";

  const lcRaw = apcaContrast(fgRgb, bgRgb);

  return {
    fgHex: rgbToHex(fgRgb),
    bgHex: rgbToHex(bgRgb),
    fgRgb,
    bgRgb,
    fgLuminance,
    bgLuminance,
    ratio,
    ratioRounded,
    checks,
    grade,
    apca: apcaGuidance(lcRaw),
  };
}

/**
 * Simulate color-vision deficiency in linear sRGB space with strict [0, 255] clamping.
 */
export function simulateColorBlindness(color, type = "normal") {
  const c = parseColor(color);
  if (!c) return null;
  const spec = COLOR_BLINDNESS_TYPES.find((t) => t.id === type) || COLOR_BLINDNESS_TYPES[0];
  if (spec.id === "normal") {
    return { r: c.r, g: c.g, b: c.b, hex: rgbToHex(c), type: spec.id };
  }

  const lr = srgbToLinearWcag(c.r);
  const lg = srgbToLinearWcag(c.g);
  const lb = srgbToLinearWcag(c.b);
  const m = spec.matrix;

  const sr = clamp(m[0] * lr + m[1] * lg + m[2] * lb, 0, 1);
  const sg = clamp(m[3] * lr + m[4] * lg + m[5] * lb, 0, 1);
  const sb = clamp(m[6] * lr + m[7] * lg + m[8] * lb, 0, 1);

  const r = linearToSrgbChannel(sr);
  const g = linearToSrgbChannel(sg);
  const b = linearToSrgbChannel(sb);
  return { r, g, b, hex: rgbToHex({ r, g, b }), type: spec.id };
}

/**
 * Convert a 3x3 simulation matrix to an SVG feColorMatrix values string.
 */
export function getColorMatrixValues(type = "normal") {
  const spec = COLOR_BLINDNESS_TYPES.find((t) => t.id === type) || COLOR_BLINDNESS_TYPES[0];
  const m = spec.matrix;
  return [
    m[0], m[1], m[2], 0, 0,
    m[3], m[4], m[5], 0, 0,
    m[6], m[7], m[8], 0, 0,
    0, 0, 0, 1, 0,
  ].map((v) => v.toFixed(4)).join(" ");
}

function searchLightness(hsl, bgRgb, metricFn, target, goDarker) {
  let lo = goDarker ? 0 : hsl.l;
  let hi = goDarker ? hsl.l : 1;
  let best = null;

  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    const candRgb = hslToRgb({ h: hsl.h, s: hsl.s, l: mid });
    const score = metricFn(candRgb, bgRgb);
    if (score >= target) {
      best = { rgb: candRgb, hex: rgbToHex(candRgb), score, l: mid };
      if (goDarker) lo = mid;
      else hi = mid;
    } else {
      if (goDarker) hi = mid;
      else lo = mid;
    }
  }
  return best;
}

/**
 * Suggest the closest accessible foreground color that preserves hue/saturation and meets WCAG targetRatio.
 */
export function suggestAccessibleColor(fg, bg, targetRatio = 4.5) {
  const fgRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!fgRgb || !bgRgb) return null;

  const currentRatio = contrastRatio(fgRgb, bgRgb);
  if (currentRatio >= targetRatio) {
    return {
      hex: rgbToHex(fgRgb),
      ratio: roundTo(currentRatio, 2),
      apcaLc: roundTo(apcaContrast(fgRgb, bgRgb), 1),
      changed: false,
      direction: "none",
      deltaL: 0,
    };
  }

  const fgHsl = rgbToHsl(fgRgb);
  const darker = searchLightness(fgHsl, bgRgb, contrastRatio, targetRatio, true);
  const lighter = searchLightness(fgHsl, bgRgb, contrastRatio, targetRatio, false);

  let chosen = null;
  let direction = "none";

  if (darker && lighter) {
    if (Math.abs(darker.l - fgHsl.l) <= Math.abs(lighter.l - fgHsl.l)) {
      chosen = darker;
      direction = "darker";
    } else {
      chosen = lighter;
      direction = "lighter";
    }
  } else if (darker) {
    chosen = darker;
    direction = "darker";
  } else if (lighter) {
    chosen = lighter;
    direction = "lighter";
  } else {
    const blackRatio = contrastRatio("#000000", bgRgb);
    const whiteRatio = contrastRatio("#ffffff", bgRgb);
    if (whiteRatio >= blackRatio) {
      chosen = { rgb: { r: 255, g: 255, b: 255 }, hex: "#ffffff", score: whiteRatio, l: 1 };
      direction = "lighter";
    } else {
      chosen = { rgb: { r: 0, g: 0, b: 0 }, hex: "#000000", score: blackRatio, l: 0 };
      direction = "darker";
    }
  }

  return {
    hex: chosen.hex,
    ratio: roundTo(chosen.score, 2),
    apcaLc: roundTo(apcaContrast(chosen.rgb, bgRgb), 1),
    changed: true,
    direction,
    deltaL: roundTo((chosen.l - fgHsl.l) * 100, 1),
  };
}

/**
 * Suggest the closest foreground meeting an absolute APCA Lc threshold while preserving hue.
 */
export function suggestAccessibleApca(fg, bg, targetAbsLc = 75) {
  const fgRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!fgRgb || !bgRgb) return null;

  const currentLc = apcaContrast(fgRgb, bgRgb);
  if (Math.abs(currentLc) >= targetAbsLc) {
    return {
      hex: rgbToHex(fgRgb),
      ratio: roundTo(contrastRatio(fgRgb, bgRgb), 2),
      apcaLc: roundTo(currentLc, 1),
      changed: false,
      direction: "none",
      deltaL: 0,
    };
  }

  const fgHsl = rgbToHsl(fgRgb);
  const absApca = (c, b) => Math.abs(apcaContrast(c, b));
  const darker = searchLightness(fgHsl, bgRgb, absApca, targetAbsLc, true);
  const lighter = searchLightness(fgHsl, bgRgb, absApca, targetAbsLc, false);

  let chosen = null;
  let direction = "none";
  if (darker && lighter) {
    if (Math.abs(darker.l - fgHsl.l) <= Math.abs(lighter.l - fgHsl.l)) {
      chosen = darker;
      direction = "darker";
    } else {
      chosen = lighter;
      direction = "lighter";
    }
  } else if (darker) {
    chosen = darker;
    direction = "darker";
  } else if (lighter) {
    chosen = lighter;
    direction = "lighter";
  } else {
    const blackLc = absApca("#000000", bgRgb);
    const whiteLc = absApca("#ffffff", bgRgb);
    if (whiteLc >= blackLc) {
      chosen = { rgb: { r: 255, g: 255, b: 255 }, hex: "#ffffff", score: whiteLc, l: 1 };
      direction = "lighter";
    } else {
      chosen = { rgb: { r: 0, g: 0, b: 0 }, hex: "#000000", score: blackLc, l: 0 };
      direction = "darker";
    }
  }

  return {
    hex: chosen.hex,
    ratio: roundTo(contrastRatio(chosen.rgb, bgRgb), 2),
    apcaLc: roundTo(apcaContrast(chosen.rgb, bgRgb), 1),
    changed: true,
    direction,
    deltaL: roundTo((chosen.l - fgHsl.l) * 100, 1),
  };
}

export function suggestAllFixes(fg, bg) {
  const fgRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!fgRgb || !bgRgb) return [];
  return [
    { id: "ui", label: "UI / Large", targetLabel: "3.0:1", ...suggestAccessibleColor(fgRgb, bgRgb, 3) },
    { id: "aa", label: "WCAG AA", targetLabel: "4.5:1", ...suggestAccessibleColor(fgRgb, bgRgb, 4.5) },
    { id: "aaa", label: "WCAG AAA", targetLabel: "7.0:1", ...suggestAccessibleColor(fgRgb, bgRgb, 7) },
    { id: "apca", label: "APCA Body", targetLabel: "Lc 75", ...suggestAccessibleApca(fgRgb, bgRgb, 75) },
  ];
}

export function sanitizeTokenName(name) {
  const cleaned = String(name || "brand")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "brand";
}

/**
 * Generate an 11-step tint/shade palette (50..950) anchored at 500 = exact base color.
 */
export function generateScale(baseColor, tokenName = "brand") {
  const baseRgb = parseColor(baseColor);
  if (!baseRgb) return null;
  const baseHex = rgbToHex(baseRgb);
  const hsl = rgbToHsl(baseRgb);
  const safeName = sanitizeTokenName(tokenName);

  const steps = PALETTE_STEPS.map((step) => {
    let hex;
    let rgb;
    if (step === 500) {
      hex = baseHex;
      rgb = baseRgb;
    } else {
      let targetL;
      if (step < 500) {
        const t = (500 - step) / 450;
        const floorTarget = LIGHTNESS_TARGETS[step];
        const interp = hsl.l + (0.98 - hsl.l) * t;
        targetL = clamp(interp * 0.6 + floorTarget * 0.4, hsl.l, 0.985);
        if (hsl.l > 0.9) targetL = clamp(hsl.l + (0.99 - hsl.l) * t, hsl.l, 0.99);
      } else {
        const t = (step - 500) / 450;
        const floorTarget = LIGHTNESS_TARGETS[step];
        const interp = hsl.l - (hsl.l - 0.08) * t;
        targetL = clamp(interp * 0.6 + floorTarget * 0.4, 0.05, hsl.l);
        if (hsl.l < 0.14) targetL = clamp(hsl.l * (1 - t * 0.65), 0.03, hsl.l);
      }
      const satAdjust = step <= 100 ? hsl.s * 0.85 : step >= 850 ? Math.min(1, hsl.s * 1.04) : hsl.s;
      rgb = hslToRgb({ h: hsl.h, s: satAdjust, l: targetL });
      hex = rgbToHex(rgb);
    }

    const onWhite = roundTo(contrastRatio(rgb, "#ffffff"), 2);
    const onBlack = roundTo(contrastRatio(rgb, "#000000"), 2);
    const apcaOnWhite = roundTo(apcaContrast("#ffffff", rgb), 1);
    const apcaOnBlack = roundTo(apcaContrast("#000000", rgb), 1);
    const bestText = onWhite >= onBlack ? "#ffffff" : "#000000";

    return {
      step,
      name: `--color-${safeName}-${step}`,
      hex,
      rgb,
      hsl: rgbToHsl(rgb),
      contrastOnWhite: onWhite,
      contrastOnBlack: onBlack,
      apcaOnWhite,
      apcaOnBlack,
      bestText,
      aaWhite: onWhite >= 4.5,
      aaBlack: onBlack >= 4.5,
    };
  });

  return { tokenName: safeName, baseHex, steps };
}

export function exportCssVariables(scale) {
  if (!scale || !Array.isArray(scale.steps)) return "";
  const lines = scale.steps.map((s) => `  ${s.name}: ${s.hex}; /* W ${s.contrastOnWhite}:1 | B ${s.contrastOnBlack}:1 */`);
  return `:root {\n${lines.join("\n")}\n}\n`;
}

export function exportTailwindV4Theme(scale) {
  if (!scale || !Array.isArray(scale.steps)) return "";
  const lines = scale.steps.map((s) => `  ${s.name}: ${s.hex};`);
  return `@theme {\n${lines.join("\n")}\n}\n`;
}

export function exportScssVariables(scale) {
  if (!scale || !Array.isArray(scale.steps)) return "";
  const prefix = `$color-${scale.tokenName}`;
  const vars = scale.steps.map((s) => `${prefix}-${s.step}: ${s.hex};`).join("\n");
  const mapEntries = scale.steps.map((s) => `  ${s.step}: ${prefix}-${s.step},`).join("\n");
  return `${vars}\n\n${prefix}-scale: (\n${mapEntries}\n);\n`;
}

export function exportW3cTokens(scale) {
  if (!scale || !Array.isArray(scale.steps)) return "{}";
  const group = { $type: "color" };
  scale.steps.forEach((s) => {
    group[String(s.step)] = {
      $value: s.hex,
      $description: `Step ${s.step} (anchor ${scale.baseHex}) — Contrast vs white ${s.contrastOnWhite}:1, vs black ${s.contrastOnBlack}:1`,
    };
  });
  return JSON.stringify({ color: { [scale.tokenName]: group } }, null, 2) + "\n";
}

/**
 * Generate a crisp, self-contained downloadable SVG Palette Card (11 steps, zero scripts, XML-escaped).
 */
export function exportPaletteSvg(scale) {
  if (!scale || !Array.isArray(scale.steps)) return "";
  const count = scale.steps.length;
  const width = 1160;
  const height = 310;
  const padX = 32;
  const gap = 8;
  const cardW = (width - padX * 2 - gap * (count - 1)) / count;
  const safeName = escapeXml(scale.tokenName);
  const safeBase = escapeXml(scale.baseHex.toUpperCase());

  const swatches = scale.steps
    .map((s, idx) => {
      const x = padX + idx * (cardW + gap);
      const y = 94;
      const isAnchor = s.step === 500;
      const textFill = s.bestText;
      const subFill = s.bestText === "#ffffff" ? "rgba(255,255,255,0.82)" : "rgba(9,9,11,0.74)";
      const badge = isAnchor
        ? `<rect x="${(x + 8).toFixed(1)}" y="${y + 8}" width="${Math.max(36, cardW - 16).toFixed(1)}" height="20" rx="5" fill="${textFill}" fill-opacity="0.18"/><text x="${(x + cardW / 2).toFixed(1)}" y="${y + 22}" text-anchor="middle" font-family="Inter,Segoe UI,sans-serif" font-size="10" font-weight="700" fill="${textFill}">ANCHOR</text>`
        : "";
      return `<g>
        <rect x="${x.toFixed(1)}" y="${y}" width="${cardW.toFixed(1)}" height="128" rx="10" fill="${escapeXml(s.hex)}" stroke="#e4e4e7" stroke-width="1"/>
        ${badge}
        <text x="${(x + cardW / 2).toFixed(1)}" y="${y + 112}" text-anchor="middle" font-family="JetBrains Mono,Consolas,monospace" font-size="11" font-weight="600" fill="${subFill}">${s.step}</text>
        <text x="${(x + 4).toFixed(1)}" y="246" font-family="JetBrains Mono,Consolas,monospace" font-size="12" font-weight="600" fill="#09090b">${escapeXml(s.hex.toUpperCase())}</text>
        <text x="${(x + 4).toFixed(1)}" y="264" font-family="JetBrains Mono,Consolas,monospace" font-size="10" fill="#52525b">W ${s.contrastOnWhite.toFixed(1)}:1</text>
        <text x="${(x + 4).toFixed(1)}" y="279" font-family="JetBrains Mono,Consolas,monospace" font-size="10" fill="#52525b">B ${s.contrastOnBlack.toFixed(1)}:1</text>
      </g>`;
    })
    .join("\n  ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${safeName} color palette scale">
  <rect width="${width}" height="${height}" rx="16" fill="#fafafa" stroke="#e4e4e7" stroke-width="1"/>
  <rect x="${padX}" y="26" width="38" height="38" rx="9" fill="${escapeXml(scale.baseHex)}" stroke="#d4d4d8" stroke-width="1"/>
  <text x="${padX + 52}" y="44" font-family="Inter,Segoe UI,sans-serif" font-size="20" font-weight="700" fill="#09090b">${safeName} — 11-Step Color Scale</text>
  <text x="${padX + 52}" y="62" font-family="JetBrains Mono,Consolas,monospace" font-size="12" fill="#5b5b64">Steps 50–950 · Anchor 500: ${safeBase} · WCAG 2.1 Ratios vs White (W) &amp; Black (B)</text>
  <text x="${width - padX}" y="48" text-anchor="end" font-family="Inter,Segoe UI,sans-serif" font-size="12" font-weight="600" fill="#5b5b64">ForgeDesk Color Studio</text>
  ${swatches}
</svg>
`;
}

export function normalizeSavedPreset(item) {
  if (!item || typeof item !== "object") return null;
  const fg = rgbToHex(item.fg);
  const bg = rgbToHex(item.bg);
  if (!fg || !bg) return null;
  const brand = rgbToHex(item.brand) || fg;
  const name = String(item.name || "Untitled Palette").trim().slice(0, 48) || "Untitled Palette";
  const id = String(item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`).replace(/[^a-zA-Z0-9_-]/g, "");
  return { id, name, fg, bg, brand };
}
