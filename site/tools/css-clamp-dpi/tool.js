// Pure ES module for ForgeDesk CSS Clamp, px-to-rem/em & DPI Print Size Calculator.
// Zero DOM access so it runs identically in browsers and Node.js.

export const DPI_PRESETS = [72, 150, 300, 600];

export const PRINT_PRESETS = [
  { id: "a4", label: "A4 (210 × 297 mm)", width: 210, height: 297, unit: "mm" },
  { id: "a3", label: "A3 (297 × 420 mm)", width: 297, height: 420, unit: "mm" },
  { id: "letter", label: "US Letter (8.5 × 11 in)", width: 8.5, height: 11, unit: "in" },
  { id: "4x6", label: "4×6 Photo (4 × 6 in)", width: 4, height: 6, unit: "in" },
  { id: "5x7", label: "5×7 Photo (5 × 7 in)", width: 5, height: 7, unit: "in" },
  { id: "card", label: "Business Card (3.5 × 2 in)", width: 3.5, height: 2, unit: "in" },
];

export const CLAMP_PRESETS = [
  { id: "body", label: "Body Text", minSize: 16, maxSize: 18, minViewport: 360, maxViewport: 1280 },
  { id: "h3", label: "Heading H3", minSize: 20, maxSize: 28, minViewport: 360, maxViewport: 1280 },
  { id: "h2", label: "Heading H2", minSize: 24, maxSize: 40, minViewport: 360, maxViewport: 1280 },
  { id: "h1", label: "Heading H1", minSize: 32, maxSize: 56, minViewport: 360, maxViewport: 1280 },
  { id: "hero", label: "Hero Display", minSize: 40, maxSize: 76, minViewport: 375, maxViewport: 1440 },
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
 * Sizes and viewports are specified in px.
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
    expression,
    cssSnippet: `font-size: ${expression};`,
  };
}

/**
 * Evaluate the exact rendered font size of a clamp() result at a specific viewport width (px).
 */
export function evaluateClampAt(clampResult, viewportPx) {
  if (!clampResult) return null;
  const vp = Number(viewportPx);
  if (!Number.isFinite(vp)) return null;
  const linearPx = clampResult.interceptPx + clampResult.slope * vp;
  const px = Math.min(clampResult.highPx, Math.max(clampResult.lowPx, linearPx));
  return {
    viewportPx: vp,
    px: roundTo(px, 2),
    rem: roundTo(px / clampResult.rootFontSize, 4),
  };
}

/**
 * Convert between px, rem, em, and pt using root & parent font sizes.
 */
export function convertUnits({
  value = 16,
  fromUnit = "px",
  rootFontSize = 16,
  parentFontSize = 16,
} = {}) {
  const v = Number(value);
  const root = Number(rootFontSize) > 0 ? Number(rootFontSize) : 16;
  const parent = Number(parentFontSize) > 0 ? Number(parentFontSize) : 16;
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
  };
}

/**
 * Convert pixel dimensions to physical print dimensions at a given DPI.
 */
export function pixelsToPrint({ widthPx = 2480, heightPx = 3508, dpi = 300 } = {}) {
  const wPx = Number(widthPx);
  const hPx = Number(heightPx);
  const d = Number(dpi);
  if (![wPx, hPx, d].every((n) => Number.isFinite(n) && n > 0)) return null;

  const widthIn = wPx / d;
  const heightIn = hPx / d;
  return {
    widthPx: Math.round(wPx),
    heightPx: Math.round(hPx),
    dpi: d,
    widthIn: roundTo(widthIn, 3),
    heightIn: roundTo(heightIn, 3),
    widthCm: roundTo(widthIn * CM_PER_INCH, 2),
    heightCm: roundTo(heightIn * CM_PER_INCH, 2),
    widthMm: roundTo(widthIn * MM_PER_INCH, 1),
    heightMm: roundTo(heightIn * MM_PER_INCH, 1),
    megapixels: roundTo((wPx * hPx) / 1_000_000, 2),
  };
}

/**
 * Convert physical print dimensions (in, cm, or mm) to required pixel dimensions at a given DPI.
 */
export function printToPixels({ width = 210, height = 297, unit = "mm", dpi = 300 } = {}) {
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

  const widthPx = Math.round(widthIn * d);
  const heightPx = Math.round(heightIn * d);
  return {
    widthPx,
    heightPx,
    dpi: d,
    widthIn: roundTo(widthIn, 3),
    heightIn: roundTo(heightIn, 3),
    widthCm: roundTo(widthIn * CM_PER_INCH, 2),
    heightCm: roundTo(heightIn * CM_PER_INCH, 2),
    widthMm: roundTo(widthIn * MM_PER_INCH, 1),
    heightMm: roundTo(heightIn * MM_PER_INCH, 1),
    megapixels: roundTo((widthPx * heightPx) / 1_000_000, 2),
  };
}
