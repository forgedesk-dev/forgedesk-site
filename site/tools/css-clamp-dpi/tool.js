// Pure ES module for ForgeDesk CSS Fluid Clamp Scale & Print DPI Studio.
// Zero DOM access so it runs identically in browsers and Node.js.

export const DPI_PRESETS = [72, 150, 300, 600, 1200];

export const SCALE_RATIOS = [
  { id: "minor-third", label: "Minor Third", ratio: 1.2 },
  { id: "major-third", label: "Major Third", ratio: 1.25 },
  { id: "perfect-fourth", label: "Perfect Fourth", ratio: 1.333 },
  { id: "augmented-fourth", label: "Augmented Fourth", ratio: 1.414 },
  { id: "golden-ratio", label: "Golden Ratio", ratio: 1.618 },
];

export const TYPE_TOKEN_DEFS = [
  { token: "xs", label: "Extra Small", tag: "small", power: -1.5 },
  { token: "sm", label: "Small / Meta", tag: "span", power: -0.75 },
  { token: "body", label: "Body Copy", tag: "p", power: 0 },
  { token: "h6", label: "Heading H6", tag: "h6", power: 0.5 },
  { token: "h5", label: "Heading H5", tag: "h5", power: 1 },
  { token: "h4", label: "Heading H4", tag: "h4", power: 1.5 },
  { token: "h3", label: "Heading H3", tag: "h3", power: 2 },
  { token: "h2", label: "Heading H2", tag: "h2", power: 3 },
  { token: "h1", label: "Heading H1", tag: "h1", power: 4 },
];

export const SPACING_TOKEN_DEFS = [
  { token: "3xs", mult: 0.25 },
  { token: "2xs", mult: 0.5 },
  { token: "xs", mult: 0.75 },
  { token: "sm", mult: 1 },
  { token: "md", mult: 1.5 },
  { token: "lg", mult: 2 },
  { token: "xl", mult: 3 },
  { token: "2xl", mult: 4 },
  { token: "3xl", mult: 6 },
];

export const PRINT_PRESETS = [
  { id: "a0", label: "A0 (841 × 1189 mm)", shortLabel: "A0", category: "ISO", width: 841, height: 1189, unit: "mm" },
  { id: "a1", label: "A1 (594 × 841 mm)", shortLabel: "A1", category: "ISO", width: 594, height: 841, unit: "mm" },
  { id: "a2", label: "A2 (420 × 594 mm)", shortLabel: "A2", category: "ISO", width: 420, height: 594, unit: "mm" },
  { id: "a3", label: "A3 (297 × 420 mm)", shortLabel: "A3", category: "ISO", width: 297, height: 420, unit: "mm" },
  { id: "a4", label: "A4 (210 × 297 mm)", shortLabel: "A4", category: "ISO", width: 210, height: 297, unit: "mm" },
  { id: "a5", label: "A5 (148 × 210 mm)", shortLabel: "A5", category: "ISO", width: 148, height: 210, unit: "mm" },
  { id: "a6", label: "A6 (105 × 148 mm)", shortLabel: "A6", category: "ISO", width: 105, height: 148, unit: "mm" },
  { id: "letter", label: "US Letter (8.5 × 11 in)", shortLabel: "Letter", category: "US", width: 8.5, height: 11, unit: "in" },
  { id: "tabloid", label: "Tabloid (11 × 17 in)", shortLabel: "Tabloid", category: "US", width: 11, height: 17, unit: "in" },
  { id: "4x6", label: "4×6 Photo (4 × 6 in)", shortLabel: "4×6", category: "Photo", width: 4, height: 6, unit: "in" },
  { id: "5x7", label: "5×7 Photo (5 × 7 in)", shortLabel: "5×7", category: "Photo", width: 5, height: 7, unit: "in" },
  { id: "poster", label: "Poster (18 × 24 in)", shortLabel: "Poster", category: "Print", width: 18, height: 24, unit: "in" },
  { id: "card", label: "Business Card (3.5 × 2 in)", shortLabel: "Biz Card", category: "Print", width: 3.5, height: 2, unit: "in" },
];

export const CLAMP_PRESETS = [
  { id: "body", label: "Body", minSize: 16, maxSize: 18, minViewport: 360, maxViewport: 1280 },
  { id: "lead", label: "Lead", minSize: 18, maxSize: 22, minViewport: 360, maxViewport: 1280 },
  { id: "h4", label: "H4", minSize: 18, maxSize: 24, minViewport: 360, maxViewport: 1280 },
  { id: "h3", label: "H3", minSize: 20, maxSize: 28, minViewport: 360, maxViewport: 1280 },
  { id: "h2", label: "H2", minSize: 24, maxSize: 40, minViewport: 360, maxViewport: 1280 },
  { id: "h1", label: "H1", minSize: 32, maxSize: 56, minViewport: 360, maxViewport: 1280 },
  { id: "hero", label: "Hero", minSize: 40, maxSize: 76, minViewport: 375, maxViewport: 1440 },
];

const MM_PER_INCH = 25.4;
const CM_PER_INCH = 2.54;

function roundTo(n, decimals = 4) {
  const factor = 10 ** decimals;
  const r = Math.round((Number(n) + Number.EPSILON) * factor) / factor;
  return Object.is(r, -0) ? 0 : r;
}

function fmt(n, decimals = 4) {
  const r = roundTo(n, decimals);
  if (r === 0) return "0";
  return String(r);
}

/**
 * Compute an exact CSS clamp(min, preferred, max) fluid expression.
 * Sizes and viewports are specified in px. Handles normal & inverse (minSize > maxSize).
 */
export function calculateClamp({
  minSize = 16,
  maxSize = 32,
  minViewport = 320,
  maxViewport = 1280,
  rootFontSize = 16,
  unit = "rem",
} = {}) {
  const sMin = Number(minSize);
  const sMax = Number(maxSize);
  const vMin = Number(minViewport);
  const vMax = Number(maxViewport);
  const root = Number(rootFontSize) > 0 ? Number(rootFontSize) : 16;

  if (![sMin, sMax, vMin, vMax].every(Number.isFinite) || vMax === vMin) {
    return null;
  }

  const slope = (sMax - sMin) / (vMax - vMin); // px per px
  const interceptPx = sMin - slope * vMin;
  const slopeVw = slope * 100;

  const lowPx = Math.min(sMin, sMax);
  const highPx = Math.max(sMin, sMax);

  const usePx = unit === "px";
  const minVal = usePx ? `${fmt(lowPx, 3)}px` : `${fmt(lowPx / root, 4)}rem`;
  const maxVal = usePx ? `${fmt(highPx, 3)}px` : `${fmt(highPx / root, 4)}rem`;
  const interceptVal = usePx ? interceptPx : interceptPx / root;
  const interceptUnit = usePx ? "px" : "rem";

  let preferred;
  const roundedIntercept = roundTo(interceptVal, usePx ? 3 : 4);
  const roundedSlopeVw = roundTo(slopeVw, 4);

  if (roundedSlopeVw === 0) {
    preferred = `${fmt(interceptVal, usePx ? 3 : 4)}${interceptUnit}`;
  } else if (roundedIntercept === 0) {
    preferred = `${fmt(roundedSlopeVw, 4)}vw`;
  } else if (roundedSlopeVw < 0) {
    preferred = `${fmt(roundedIntercept, usePx ? 3 : 4)}${interceptUnit} - ${fmt(Math.abs(roundedSlopeVw), 4)}vw`;
  } else {
    preferred = `${fmt(roundedIntercept, usePx ? 3 : 4)}${interceptUnit} + ${fmt(roundedSlopeVw, 4)}vw`;
  }

  const expression = `clamp(${minVal}, ${preferred}, ${maxVal})`;
  return {
    minSize: sMin,
    maxSize: sMax,
    minViewport: vMin,
    maxViewport: vMax,
    rootFontSize: root,
    unit: usePx ? "px" : "rem",
    slope,
    slopeVw,
    interceptPx,
    interceptRem: interceptPx / root,
    lowPx,
    highPx,
    isInverse: sMin > sMax,
    expression,
    cssSnippet: `font-size: ${expression};`,
  };
}

/**
 * Evaluate the exact rendered size of a clamp() result at a specific viewport width (px).
 */
export function evaluateClampAt(clampResult, viewportPx) {
  if (!clampResult) return null;
  const vp = Number(viewportPx);
  if (!Number.isFinite(vp)) return null;
  const linearPx = clampResult.interceptPx + clampResult.slope * vp;
  const px = Math.min(clampResult.highPx, Math.max(clampResult.lowPx, linearPx));
  const vLow = Math.min(clampResult.minViewport, clampResult.maxViewport);
  const vHigh = Math.max(clampResult.minViewport, clampResult.maxViewport);
  let zone = "fluid";
  if (vp <= vLow) zone = clampResult.isInverse ? "max" : "min";
  else if (vp >= vHigh) zone = clampResult.isInverse ? "min" : "max";

  return {
    viewportPx: vp,
    px: roundTo(px, 2),
    rem: roundTo(px / clampResult.rootFontSize, 4),
    zone,
  };
}

/**
 * Generate ordered curve samples across [startVp..endVp] for interactive SVG plotting.
 */
export function clampCurvePoints(clampResult, { startVp = 320, endVp = 1920, samples = 40 } = {}) {
  if (!clampResult) return [];
  const lo = Number(startVp);
  const hi = Number(endVp);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return [];
  const count = Math.max(4, Math.min(200, Math.round(samples)));

  const set = new Set([lo, hi]);
  for (let i = 1; i < count; i += 1) {
    set.add(roundTo(lo + ((hi - lo) * i) / count, 2));
  }
  if (clampResult.minViewport > lo && clampResult.minViewport < hi) set.add(clampResult.minViewport);
  if (clampResult.maxViewport > lo && clampResult.maxViewport < hi) set.add(clampResult.maxViewport);

  return [...set]
    .sort((a, b) => a - b)
    .map((vp) => evaluateClampAt(clampResult, vp));
}

/**
 * Generate a complete fluid typography scale (xs, sm, body, h6..h1).
 */
export function generateTypeScale({
  baseMin = 15,
  baseMax = 16,
  minRatio = 1.2,
  maxRatio = 1.25,
  minViewport = 360,
  maxViewport = 1440,
  rootFontSize = 16,
  unit = "rem",
} = {}) {
  const bMin = Number(baseMin);
  const bMax = Number(baseMax);
  const rMin = Number(minRatio);
  const rMax = Number(maxRatio);
  const vMin = Number(minViewport);
  const vMax = Number(maxViewport);
  const root = Number(rootFontSize) > 0 ? Number(rootFontSize) : 16;

  if (![bMin, bMax, rMin, rMax, vMin, vMax].every((n) => Number.isFinite(n) && n > 0) || vMax === vMin) {
    return [];
  }

  return TYPE_TOKEN_DEFS.map((def) => {
    const minPx = roundTo(bMin * rMin ** def.power, 2);
    const maxPx = roundTo(bMax * rMax ** def.power, 2);
    const clamp = calculateClamp({
      minSize: minPx,
      maxSize: maxPx,
      minViewport: vMin,
      maxViewport: vMax,
      rootFontSize: root,
      unit,
    });
    return {
      token: def.token,
      label: def.label,
      tag: def.tag,
      cssVar: `--text-${def.token}`,
      minPx,
      maxPx,
      clamp,
    };
  });
}

/**
 * Generate a complementary fluid spacing scale (--space-3xs .. --space-3xl).
 */
export function generateSpacingScale({
  baseMin = 16,
  baseMax = 20,
  minViewport = 360,
  maxViewport = 1440,
  rootFontSize = 16,
  unit = "rem",
} = {}) {
  const bMin = Number(baseMin);
  const bMax = Number(baseMax);
  const vMin = Number(minViewport);
  const vMax = Number(maxViewport);
  const root = Number(rootFontSize) > 0 ? Number(rootFontSize) : 16;

  if (![bMin, bMax, vMin, vMax].every((n) => Number.isFinite(n) && n > 0) || vMax === vMin) {
    return [];
  }

  return SPACING_TOKEN_DEFS.map((def) => {
    const minPx = roundTo(bMin * def.mult, 2);
    const maxPx = roundTo(bMax * def.mult, 2);
    const clamp = calculateClamp({
      minSize: minPx,
      maxSize: maxPx,
      minViewport: vMin,
      maxViewport: vMax,
      rootFontSize: root,
      unit,
    });
    return {
      token: def.token,
      cssVar: `--space-${def.token}`,
      multiplier: def.mult,
      minPx,
      maxPx,
      clamp,
    };
  });
}

export function exportScaleCss(typeScale = [], spacingScale = []) {
  const lines = [];
  if (typeScale.length) {
    lines.push("  /* Fluid Typography Scale */");
    typeScale.forEach((t) => {
      if (t.clamp) lines.push(`  ${t.cssVar}: ${t.clamp.expression};`);
    });
  }
  if (spacingScale.length) {
    if (lines.length) lines.push("");
    lines.push("  /* Fluid Spacing Scale */");
    spacingScale.forEach((s) => {
      if (s.clamp) lines.push(`  ${s.cssVar}: ${s.clamp.expression};`);
    });
  }
  return `:root {\n${lines.join("\n")}\n}\n`;
}

export function exportScaleTailwindV4(typeScale = [], spacingScale = []) {
  const lines = [];
  if (typeScale.length) {
    lines.push("  /* Fluid Typography Tokens */");
    typeScale.forEach((t) => {
      if (t.clamp) lines.push(`  ${t.cssVar}: ${t.clamp.expression};`);
    });
  }
  if (spacingScale.length) {
    if (lines.length) lines.push("");
    lines.push("  /* Fluid Spacing Tokens */");
    spacingScale.forEach((s) => {
      if (s.clamp) lines.push(`  --spacing-fluid-${s.token}: ${s.clamp.expression};`);
    });
  }
  return `@theme {\n${lines.join("\n")}\n}\n`;
}

export function exportScaleJson(typeScale = [], spacingScale = [], meta = {}) {
  const typography = {};
  typeScale.forEach((t) => {
    typography[t.token] = {
      cssVar: t.cssVar,
      minPx: t.minPx,
      maxPx: t.maxPx,
      clamp: t.clamp?.expression || "",
    };
  });
  const spacing = {};
  spacingScale.forEach((s) => {
    spacing[s.token] = {
      cssVar: s.cssVar,
      multiplier: s.multiplier,
      minPx: s.minPx,
      maxPx: s.maxPx,
      clamp: s.clamp?.expression || "",
    };
  });
  return JSON.stringify({ meta, typography, spacing }, null, 2) + "\n";
}

/**
 * Full unit conversion matrix across px, rem, em, pt, vw, and vh.
 */
export function convertUnits({
  value = 16,
  fromUnit = "px",
  rootFontSize = 16,
  parentFontSize = 16,
  viewportW = 1440,
  viewportH = 900,
} = {}) {
  const v = Number(value);
  const root = Number(rootFontSize) > 0 ? Number(rootFontSize) : 16;
  const parent = Number(parentFontSize) > 0 ? Number(parentFontSize) : 16;
  const vwBase = Number(viewportW) > 0 ? Number(viewportW) : 1440;
  const vhBase = Number(viewportH) > 0 ? Number(viewportH) : 900;
  if (!Number.isFinite(v)) return null;

  let px;
  switch (fromUnit) {
    case "rem":
      px = v * root;
      break;
    case "em":
      px = v * parent;
      break;
    case "pt":
      px = v * (96 / 72);
      break;
    case "vw":
      px = (v / 100) * vwBase;
      break;
    case "vh":
      px = (v / 100) * vhBase;
      break;
    case "px":
    default:
      px = v;
      break;
  }

  return {
    px: roundTo(px, 4),
    rem: roundTo(px / root, 4),
    em: roundTo(px / parent, 4),
    pt: roundTo(px * (72 / 96), 4),
    vw: roundTo((px / vwBase) * 100, 4),
    vh: roundTo((px / vhBase) * 100, 4),
  };
}

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatAspectRatio(w, h) {
  const width = Number(w);
  const height = Number(h);
  if (!(width > 0 && height > 0)) return "—";
  const decimal = width / height;
  if (Math.abs(Math.max(width, height) / Math.min(width, height) - Math.SQRT2) < 0.015) {
    return width >= height ? "√2 : 1 (ISO)" : "1 : √2 (ISO)";
  }
  const scaledW = Math.round(width * 100);
  const scaledH = Math.round(height * 100);
  const d = gcd(scaledW, scaledH);
  const rw = scaledW / d;
  const rh = scaledH / d;
  if (rw <= 32 && rh <= 32) return `${rw} : ${rh}`;
  return `${roundTo(decimal, 2)} : 1`;
}

function buildPrintMetrics({ widthIn, heightIn, widthPx, heightPx, dpi, bleedMm }) {
  const safeBleedMm = Number.isFinite(Number(bleedMm)) && Number(bleedMm) >= 0 ? Number(bleedMm) : 0;
  const bleedIn = safeBleedMm / MM_PER_INCH;
  const bleedPx = Math.round(bleedIn * dpi);
  const widthMm = widthIn * MM_PER_INCH;
  const heightMm = heightIn * MM_PER_INCH;
  const widthWithBleedMm = widthMm + safeBleedMm * 2;
  const heightWithBleedMm = heightMm + safeBleedMm * 2;
  const widthWithBleedPx = Math.round((widthWithBleedMm / MM_PER_INCH) * dpi);
  const heightWithBleedPx = Math.round((heightWithBleedMm / MM_PER_INCH) * dpi);
  const pixels = widthPx * heightPx;
  const uncompressedRgbBytes = pixels * 3;
  const uncompressedCmykBytes = pixels * 4;

  return {
    widthPx,
    heightPx,
    dpi,
    widthIn: roundTo(widthIn, 3),
    heightIn: roundTo(heightIn, 3),
    widthCm: roundTo(widthIn * CM_PER_INCH, 2),
    heightCm: roundTo(heightIn * CM_PER_INCH, 2),
    widthMm: roundTo(widthMm, 1),
    heightMm: roundTo(heightMm, 1),
    bleedMm: roundTo(safeBleedMm, 2),
    bleedPx,
    widthWithBleedMm: roundTo(widthWithBleedMm, 1),
    heightWithBleedMm: roundTo(heightWithBleedMm, 1),
    widthWithBleedPx,
    heightWithBleedPx,
    megapixels: roundTo(pixels / 1_000_000, 2),
    uncompressedRgbBytes,
    uncompressedRgbMb: roundTo(uncompressedRgbBytes / (1024 * 1024), 2),
    uncompressedCmykMb: roundTo(uncompressedCmykBytes / (1024 * 1024), 2),
    aspectRatio: formatAspectRatio(widthMm, heightMm),
    orientation: widthMm === heightMm ? "Square" : widthMm > heightMm ? "Landscape" : "Portrait",
  };
}

/**
 * Convert pixel dimensions to physical print dimensions with optional bleed (default 0 mm).
 */
export function pixelsToPrint({ widthPx = 2480, heightPx = 3508, dpi = 300, bleedMm = 0 } = {}) {
  const wPx = Number(widthPx);
  const hPx = Number(heightPx);
  const d = Number(dpi);
  if (![wPx, hPx, d].every((n) => Number.isFinite(n) && n > 0)) return null;

  return buildPrintMetrics({
    widthIn: wPx / d,
    heightIn: hPx / d,
    widthPx: Math.round(wPx),
    heightPx: Math.round(hPx),
    dpi: d,
    bleedMm,
  });
}

/**
 * Convert physical print dimensions (in, cm, or mm) to pixel dimensions with optional bleed.
 */
export function printToPixels({ width = 210, height = 297, unit = "mm", dpi = 300, bleedMm = 0 } = {}) {
  const w = Number(width);
  const h = Number(height);
  const d = Number(dpi);
  if (![w, h, d].every((n) => Number.isFinite(n) && n > 0)) return null;

  let widthIn;
  let heightIn;
  switch (unit) {
    case "mm":
      widthIn = w / MM_PER_INCH;
      heightIn = h / MM_PER_INCH;
      break;
    case "cm":
      widthIn = w / CM_PER_INCH;
      heightIn = h / CM_PER_INCH;
      break;
    case "in":
    default:
      widthIn = w;
      heightIn = h;
      break;
  }

  return buildPrintMetrics({
    widthIn,
    heightIn,
    widthPx: Math.round(widthIn * d),
    heightPx: Math.round(heightIn * d),
    dpi: d,
    bleedMm,
  });
}

/**
 * Compute scaled SVG rectangles for bleed, trim, and inner safe-margin preview diagram.
 */
export function buildPaperPreviewGeometry({
  widthMm = 210,
  heightMm = 297,
  bleedMm = 3,
  safeMarginMm = 5,
  canvasW = 320,
  canvasH = 250,
  padding = 34,
} = {}) {
  const w = Math.max(1, Number(widthMm) || 210);
  const h = Math.max(1, Number(heightMm) || 297);
  const b = Math.max(0, Number(bleedMm) || 0);
  const s = Math.max(0, Math.min(Math.min(w, h) * 0.2, Number(safeMarginMm) || 0));

  const totalW = w + b * 2;
  const totalH = h + b * 2;
  const availW = Math.max(40, canvasW - padding * 2);
  const availH = Math.max(40, canvasH - padding * 2);
  const scale = Math.min(availW / totalW, availH / totalH);

  const bleedW = totalW * scale;
  const bleedH = totalH * scale;
  const bleedX = (canvasW - bleedW) / 2;
  const bleedY = (canvasH - bleedH) / 2;

  const trimX = bleedX + b * scale;
  const trimY = bleedY + b * scale;
  const trimW = w * scale;
  const trimH = h * scale;

  const safeX = trimX + s * scale;
  const safeY = trimY + s * scale;
  const safeW = Math.max(4, (w - s * 2) * scale);
  const safeH = Math.max(4, (h - s * 2) * scale);

  return {
    canvasW,
    canvasH,
    scale,
    bleed: { x: roundTo(bleedX, 1), y: roundTo(bleedY, 1), w: roundTo(bleedW, 1), h: roundTo(bleedH, 1) },
    trim: { x: roundTo(trimX, 1), y: roundTo(trimY, 1), w: roundTo(trimW, 1), h: roundTo(trimH, 1) },
    safe: { x: roundTo(safeX, 1), y: roundTo(safeY, 1), w: roundTo(safeW, 1), h: roundTo(safeH, 1) },
  };
}
