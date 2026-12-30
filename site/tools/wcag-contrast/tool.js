// Pure ES module for ForgeDesk WCAG 2.1 Contrast Checker, Accessible Palette & CSS Variable Generator.
// Zero DOM access so it runs identically in browsers and Node.js.

export const PALETTE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

const LIGHTNESS_TARGETS = {
  50: 0.96,
  100: 0.91,
  200: 0.82,
  300: 0.70,
  400: 0.58,
  500: null, // Anchor exact base color at 500
  600: 0.40,
  700: 0.31,
  800: 0.22,
  900: 0.14,
};

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/**
 * Parse #RGB, #RRGGBB, RGB, RRGGBB, or rgb(r, g, b) / rgb(r g b) into { r, g, b }.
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
  }

  return null;
}

export function rgbToHex(color) {
  const c = parseColor(color);
  if (!c) return null;
  const toHex = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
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

/**
 * Exact WCAG 2.1 relative luminance.
 */
export function relativeLuminance(color) {
  const c = parseColor(color);
  if (!c) throw new Error("Invalid color input for relativeLuminance");
  const linearize = (channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(c.r) + 0.7152 * linearize(c.g) + 0.0722 * linearize(c.b);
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
 * Full WCAG 2.1 evaluation object with AA/AAA pass/fail statuses.
 */
export function evaluateContrast(fg, bg) {
  const fgRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!fgRgb || !bgRgb) return null;

  const fgLuminance = relativeLuminance(fgRgb);
  const bgLuminance = relativeLuminance(bgRgb);
  const ratio = (Math.max(fgLuminance, bgLuminance) + 0.05) / (Math.min(fgLuminance, bgLuminance) + 0.05);
  const ratioRounded = Math.round(ratio * 100) / 100;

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

  return {
    fgHex: rgbToHex(fgRgb),
    bgHex: rgbToHex(bgRgb),
    fgLuminance,
    bgLuminance,
    ratio,
    ratioRounded,
    checks,
    grade,
  };
}

function searchLightness(hsl, bgRgb, targetRatio, goDarker) {
  let lo = goDarker ? 0 : hsl.l;
  let hi = goDarker ? hsl.l : 1;
  let best = null;

  for (let i = 0; i < 20; i += 1) {
    const mid = (lo + hi) / 2;
    const candRgb = hslToRgb({ h: hsl.h, s: hsl.s, l: mid });
    const candRatio = contrastRatio(candRgb, bgRgb);
    if (candRatio >= targetRatio) {
      best = { rgb: candRgb, hex: rgbToHex(candRgb), ratio: candRatio, l: mid };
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
 * Suggest the closest accessible foreground color that meets targetRatio against bg.
 */
export function suggestAccessibleColor(fg, bg, targetRatio = 4.5) {
  const fgRgb = parseColor(fg);
  const bgRgb = parseColor(bg);
  if (!fgRgb || !bgRgb) return null;

  const currentRatio = contrastRatio(fgRgb, bgRgb);
  if (currentRatio >= targetRatio) {
    return {
      hex: rgbToHex(fgRgb),
      ratio: Math.round(currentRatio * 100) / 100,
      changed: false,
      direction: "none",
    };
  }

  const fgHsl = rgbToHsl(fgRgb);
  const darker = searchLightness(fgHsl, bgRgb, targetRatio, true);
  const lighter = searchLightness(fgHsl, bgRgb, targetRatio, false);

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
    // Ultimate fallback: pure black or pure white
    const blackRatio = contrastRatio("#000000", bgRgb);
    const whiteRatio = contrastRatio("#ffffff", bgRgb);
    if (whiteRatio >= blackRatio) {
      chosen = { hex: "#ffffff", ratio: whiteRatio };
      direction = "lighter";
    } else {
      chosen = { hex: "#000000", ratio: blackRatio };
      direction = "darker";
    }
  }

  return {
    hex: chosen.hex,
    ratio: Math.round(chosen.ratio * 100) / 100,
    changed: true,
    direction,
  };
}

/**
 * Generate a 10-step tint/shade palette (50..900) anchored at 500 = base color.
 */
export function generateScale(baseColor, tokenName = "brand") {
  const baseRgb = parseColor(baseColor);
  if (!baseRgb) return null;
  const baseHex = rgbToHex(baseRgb);
  const hsl = rgbToHsl(baseRgb);
  const safeName = sanitizeTokenName(tokenName);

  const steps = PALETTE_STEPS.map((step) => {
    let hex;
    if (step === 500) {
      hex = baseHex;
    } else {
      let targetL;
      if (step < 500) {
        // Interpolate tints smoothly from base lightness toward near-white (0.97)
        const t = (500 - step) / 450;
        const floorTarget = LIGHTNESS_TARGETS[step];
        const interp = hsl.l + (0.97 - hsl.l) * t;
        targetL = clamp(Math.max(floorTarget, interp * 0.55 + floorTarget * 0.45), hsl.l, 0.98);
      } else {
        // Interpolate shades smoothly from base lightness toward deep dark (0.11)
        const t = (step - 500) / 400;
        const floorTarget = LIGHTNESS_TARGETS[step];
        const interp = hsl.l - (hsl.l - 0.11) * t;
        targetL = clamp(Math.min(floorTarget, interp * 0.55 + floorTarget * 0.45), 0.06, hsl.l);
      }
      // Gently reduce saturation on very pale tints to keep them clean
      const satAdjust = step <= 100 ? hsl.s * 0.85 : step >= 800 ? Math.min(1, hsl.s * 1.05) : hsl.s;
      hex = rgbToHex(hslToRgb({ h: hsl.h, s: satAdjust, l: targetL }));
    }

    const onWhite = Math.round(contrastRatio(hex, "#ffffff") * 100) / 100;
    const onBlack = Math.round(contrastRatio(hex, "#000000") * 100) / 100;
    return {
      step,
      name: `--color-${safeName}-${step}`,
      hex,
      contrastOnWhite: onWhite,
      contrastOnBlack: onBlack,
      bestText: onWhite >= onBlack ? "#ffffff" : "#000000",
    };
  });

  return { tokenName: safeName, baseHex, steps };
}

export function sanitizeTokenName(name) {
  const cleaned = String(name || "brand")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "brand";
}

export function exportCssVariables(scale) {
  if (!scale || !Array.isArray(scale.steps)) return "";
  const lines = scale.steps.map((s) => `  ${s.name}: ${s.hex};`);
  return `:root {\n${lines.join("\n")}\n}\n`;
}

export function exportTailwindV4Theme(scale) {
  if (!scale || !Array.isArray(scale.steps)) return "";
  const lines = scale.steps.map((s) => `  ${s.name}: ${s.hex};`);
  return `@theme {\n${lines.join("\n")}\n}\n`;
}
