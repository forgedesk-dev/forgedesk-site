import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  PALETTE_STEPS,
  COLOR_BLINDNESS_TYPES,
  parseColor,
  rgbToHex,
  relativeLuminance,
  contrastRatio,
  apcaContrast,
  apcaGuidance,
  evaluateContrast,
  simulateColorBlindness,
  getColorMatrixValues,
  suggestAccessibleColor,
  suggestAccessibleApca,
  suggestAllFixes,
  generateScale,
  exportCssVariables,
  exportTailwindV4Theme,
  exportScssVariables,
  exportW3cTokens,
  exportPaletteSvg,
  normalizeSavedPreset,
} from "../site/tools/wcag-contrast/tool.js";

import {
  DPI_PRESETS,
  SCALE_RATIOS,
  PRINT_PRESETS,
  calculateClamp,
  evaluateClampAt,
  clampCurvePoints,
  generateTypeScale,
  generateSpacingScale,
  exportScaleCss,
  exportScaleTailwindV4,
  exportScaleJson,
  convertUnits,
  formatAspectRatio,
  pixelsToPrint,
  printToPixels,
  buildPaperPreviewGeometry,
} from "../site/tools/css-clamp-dpi/tool.js";

import {
  EXPORT_FORMATS,
  listPlatforms,
  getPlatform,
  getExportFormat,
  normalizeRotation,
  getRotatedDimensions,
  computeFitRect,
  computeCoverTransform,
  resolveOverlayPixels,
  buildCanvasFilter,
  estimateExportBytes,
  formatBytes,
  safeBaseFilename,
} from "../site/tools/safe-zone-preview/tool.js";

describe("Group D — Tool 1: WCAG 2.1, APCA Contrast & Color System Studio", () => {
  it("parses #RGB, #RRGGBB, bare hex, rgb(), hsl(), objects and rejects malformed strings", () => {
    assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255 });
    assert.deepEqual(parseColor("09090b"), { r: 9, g: 9, b: 11 });
    assert.deepEqual(parseColor("#1D4ED8"), { r: 29, g: 78, b: 216 });
    assert.deepEqual(parseColor("rgb(29, 78, 216)"), { r: 29, g: 78, b: 216 });
    assert.deepEqual(parseColor("rgb(29 78 216 / 0.5)"), { r: 29, g: 78, b: 216 });
    const fromHsl = parseColor("hsl(0, 100%, 50%)");
    assert.deepEqual(fromHsl, { r: 255, g: 0, b: 0 });
    assert.equal(rgbToHex(parseColor("hsl(240, 100%, 50%)")), "#0000ff");
    assert.equal(parseColor("invalid"), null);
    assert.equal(parseColor("rgb(999, 0, 0)"), null);
    assert.equal(parseColor("hsl(0, 150%, 50%)"), null);
    assert.equal(parseColor(""), null);
  });

  it("computes exact WCAG 2.1 luminance, contrast ratios, and threshold grades", () => {
    assert.equal(relativeLuminance("#000000"), 0);
    assert.ok(Math.abs(relativeLuminance("#ffffff") - 1) < 1e-12);

    assert.ok(Math.abs(contrastRatio("#000000", "#ffffff") - 21) < 1e-9);
    assert.ok(Math.abs(contrastRatio("#ffffff", "#000000") - 21) < 1e-9);
    assert.equal(contrastRatio("#1d4ed8", "#1d4ed8"), 1);

    const bw = evaluateContrast("#000000", "#ffffff");
    assert.equal(bw.ratioRounded, 21);
    assert.equal(bw.grade, "AAA");
    assert.deepEqual(bw.checks, {
      normalAA: true,
      normalAAA: true,
      largeAA: true,
      largeAAA: true,
      uiAA: true,
    });

    const aa = evaluateContrast("#767676", "#ffffff"); // ~4.54:1
    assert.equal(aa.checks.normalAA, true);
    assert.equal(aa.checks.normalAAA, false);
    assert.equal(aa.grade, "AA");

    const largeOnly = evaluateContrast("#888888", "#ffffff"); // ~3.54:1
    assert.equal(largeOnly.checks.largeAA, true);
    assert.equal(largeOnly.checks.normalAA, false);
    assert.equal(largeOnly.grade, "AA Large");

    const fail = evaluateContrast("#cbd5e1", "#ffffff"); // < 2:1
    assert.equal(fail.checks.uiAA, false);
    assert.equal(fail.grade, "Fail");
  });

  it("computes accurate APCA-W3 Lc sign, range, polarity, and reading-size guidance", () => {
    const bow = apcaContrast("#000000", "#ffffff");
    assert.ok(bow > 100 && bow < 110, `Expected BoW ~106 Lc, got ${bow}`);

    const wob = apcaContrast("#ffffff", "#000000");
    assert.ok(wob < -100 && wob > -112, `Expected WoB ~-107.9 Lc, got ${wob}`);

    assert.equal(apcaContrast("#1d4ed8", "#1d4ed8"), 0);
    assert.equal(apcaContrast("#808080", "#828282"), 0); // inside loClip deadzone

    const gBow = apcaGuidance(bow);
    assert.equal(gBow.polarity, "dark-on-light");
    assert.equal(gBow.tier, "Preferred Body");
    assert.equal(gBow.checks.bodyPreferred, true);

    const gWob = apcaGuidance(wob);
    assert.equal(gWob.polarity, "light-on-dark");
    assert.equal(gWob.checks.bodyStandard, true);

    const gFail = apcaGuidance(12);
    assert.equal(gFail.tier, "Fail");
    assert.equal(gFail.checks.spotUi, false);
  });

  it("simulates all 5 color-vision deficiency modes with strict [0, 255] clamping", () => {
    assert.equal(COLOR_BLINDNESS_TYPES.length, 5);
    const ids = COLOR_BLINDNESS_TYPES.map((t) => t.id);
    assert.deepEqual(ids, ["normal", "protanopia", "deuteranopia", "tritanopia", "achromatopsia"]);

    for (const sample of ["#ff0000", "#00ff00", "#0000ff", "#1d4ed8", "#ffffff", "#000000", "#f59e0b"]) {
      for (const mode of ids) {
        const sim = simulateColorBlindness(sample, mode);
        assert.ok(sim, `Failed for ${sample} / ${mode}`);
        assert.ok(sim.r >= 0 && sim.r <= 255 && Number.isInteger(sim.r));
        assert.ok(sim.g >= 0 && sim.g <= 255 && Number.isInteger(sim.g));
        assert.ok(sim.b >= 0 && sim.b <= 255 && Number.isInteger(sim.b));
        assert.match(sim.hex, /^#[0-9a-f]{6}$/);
      }
    }

    // Normal is identity
    assert.equal(simulateColorBlindness("#1d4ed8", "normal").hex, "#1d4ed8");

    // Achromatopsia yields equal R/G/B channels
    const mono = simulateColorBlindness("#ef4444", "achromatopsia");
    assert.equal(mono.r, mono.g);
    assert.equal(mono.g, mono.b);

    // SVG feColorMatrix string has exactly 20 numeric entries
    const matValues = getColorMatrixValues("protanopia").trim().split(/\s+/);
    assert.equal(matValues.length, 20);
    assert.ok(matValues.every((v) => Number.isFinite(Number(v))));
  });

  it("auto-fixes failing colors for WCAG AA, AAA, UI, and APCA Body while preserving pass states", () => {
    const aaFix = suggestAccessibleColor("#94a3b8", "#ffffff", 4.5);
    assert.equal(aaFix.changed, true);
    assert.equal(aaFix.direction, "darker");
    assert.ok(contrastRatio(aaFix.hex, "#ffffff") >= 4.5);

    const aaaFix = suggestAccessibleColor("#94a3b8", "#ffffff", 7);
    assert.equal(aaaFix.changed, true);
    assert.ok(contrastRatio(aaaFix.hex, "#ffffff") >= 7);

    const apcaFix = suggestAccessibleApca("#94a3b8", "#0b0f19", 75);
    assert.ok(Math.abs(apcaContrast(apcaFix.hex, "#0b0f19")) >= 75);

    const fixes = suggestAllFixes("#94a3b8", "#ffffff");
    assert.equal(fixes.length, 4);
    assert.deepEqual(fixes.map((f) => f.id), ["ui", "aa", "aaa", "apca"]);

    const unchanged = suggestAccessibleColor("#000000", "#ffffff", 7);
    assert.equal(unchanged.changed, false);
  });

  it("generates 11-step (50–950) scale and exports CSS, Tailwind v4, SCSS, W3C JSON, and XML-safe SVG card", () => {
    assert.deepEqual(PALETTE_STEPS, [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]);
    const scale = generateScale("#1d4ed8", "Brand <Primary> \"&\"");
    assert.equal(scale.steps.length, 11);
    assert.equal(scale.steps[0].step, 50);
    assert.equal(scale.steps[5].step, 500);
    assert.equal(scale.steps[5].hex, "#1d4ed8");
    assert.equal(scale.steps[10].step, 950);

    // Every step exposes contrast vs white and black
    for (const s of scale.steps) {
      assert.ok(s.contrastOnWhite >= 1 && s.contrastOnWhite <= 21);
      assert.ok(s.contrastOnBlack >= 1 && s.contrastOnBlack <= 21);
    }

    const css = exportCssVariables(scale);
    assert.ok(css.startsWith(":root {"));
    assert.ok(css.includes("-50:") && css.includes("-950:"));

    const tw = exportTailwindV4Theme(scale);
    assert.ok(tw.startsWith("@theme {"));
    assert.ok(tw.includes("-500: #1d4ed8;"));

    const scss = exportScssVariables(scale);
    assert.ok(scss.includes("$color-brand-primary-50:"));
    assert.ok(scss.includes("-scale: ("));

    const w3cRaw = exportW3cTokens(scale);
    const w3c = JSON.parse(w3cRaw);
    const group = w3c.color[scale.tokenName];
    assert.equal(group.$type, "color");
    assert.equal(group["500"].$value, "#1d4ed8");
    assert.equal(group["950"].$value, scale.steps[10].hex);

    const svg = exportPaletteSvg(scale);
    assert.ok(svg.includes("<svg"));
    assert.ok(svg.includes("950"));
    assert.ok(!svg.includes("<script"));
    assert.ok(!svg.includes("<Primary>"));

    // Preset sanitizer
    assert.equal(normalizeSavedPreset({ name: "Test", fg: "not-a-color", bg: "#fff" }), null);
    const p = normalizeSavedPreset({ name: "  Hero CTA  ", fg: "#fff", bg: "#09090b" });
    assert.equal(p.fg, "#ffffff");
    assert.equal(p.bg, "#09090b");
    assert.equal(p.name, "Hero CTA");
  });
});

describe("Group D — Tool 2: CSS Fluid Clamp Scale & Print DPI Studio", () => {
  it("computes exact CSS clamp() expressions, inverse clamps, and curve samples", () => {
    const c = calculateClamp({
      minSize: 16,
      maxSize: 32,
      minViewport: 320,
      maxViewport: 1280,
      rootFontSize: 16,
      unit: "rem",
    });
    assert.equal(c.expression, "clamp(1rem, 0.6667rem + 1.6667vw, 2rem)");
    assert.equal(c.isInverse, false);

    assert.equal(evaluateClampAt(c, 280).zone, "min");
    assert.equal(evaluateClampAt(c, 320).px, 16);
    assert.equal(evaluateClampAt(c, 800).px, 24);
    assert.equal(evaluateClampAt(c, 800).zone, "fluid");
    assert.equal(evaluateClampAt(c, 1280).px, 32);
    assert.equal(evaluateClampAt(c, 1600).zone, "max");

    // Inverse scaling (minSize > maxSize)
    const inv = calculateClamp({ minSize: 32, maxSize: 16, minViewport: 320, maxViewport: 1280 });
    assert.equal(inv.isInverse, true);
    assert.ok(inv.expression.includes(" - "));
    assert.equal(evaluateClampAt(inv, 320).px, 32);
    assert.equal(evaluateClampAt(inv, 1280).px, 16);
    assert.equal(evaluateClampAt(inv, 200).zone, "max");
    assert.equal(evaluateClampAt(inv, 1920).zone, "min");

    // Rejects equal viewport widths
    assert.equal(calculateClamp({ minViewport: 800, maxViewport: 800 }), null);

    const pts = clampCurvePoints(c, { startVp: 320, endVp: 1920, samples: 24 });
    assert.ok(pts.length >= 25);
    assert.equal(pts[0].viewportPx, 320);
    assert.equal(pts[pts.length - 1].viewportPx, 1920);
    assert.ok(pts.some((p) => p.viewportPx === 1280));
  });

  it("generates full multi-token type & spacing scales and exports CSS, Tailwind v4, and JSON", () => {
    assert.equal(SCALE_RATIOS.length, 5);
    assert.deepEqual(SCALE_RATIOS.map((r) => r.ratio), [1.2, 1.25, 1.333, 1.414, 1.618]);

    const typeScale = generateTypeScale({ baseMin: 15, baseMax: 16, minRatio: 1.2, maxRatio: 1.25 });
    assert.equal(typeScale.length, 9);
    assert.deepEqual(typeScale.map((t) => t.token), ["xs", "sm", "body", "h6", "h5", "h4", "h3", "h2", "h1"]);
    // Strictly increasing max size from xs -> h1
    for (let i = 1; i < typeScale.length; i += 1) {
      assert.ok(typeScale[i].maxPx > typeScale[i - 1].maxPx);
    }

    const spaceScale = generateSpacingScale({ baseMin: 16, baseMax: 20 });
    assert.equal(spaceScale.length, 9);
    assert.equal(spaceScale[0].cssVar, "--space-3xs");
    assert.equal(spaceScale[8].cssVar, "--space-3xl");

    const css = exportScaleCss(typeScale, spaceScale);
    assert.ok(css.includes(":root {"));
    assert.ok(css.includes("--text-h1: clamp("));
    assert.ok(css.includes("--space-md: clamp("));

    const tw = exportScaleTailwindV4(typeScale, spaceScale);
    assert.ok(tw.includes("@theme {"));
    assert.ok(tw.includes("--spacing-fluid-sm: clamp("));

    const parsedJson = JSON.parse(exportScaleJson(typeScale, spaceScale, { ratio: 1.25 }));
    assert.ok(parsedJson.typography.h1.clamp.startsWith("clamp("));
    assert.ok(parsedJson.spacing["3xl"].clamp.startsWith("clamp("));
  });

  it("converts between px, rem, em, pt, vw, and vh accurately", () => {
    const res = convertUnits({
      value: 36,
      fromUnit: "px",
      rootFontSize: 16,
      parentFontSize: 18,
      viewportW: 1440,
      viewportH: 900,
    });
    assert.equal(res.px, 36);
    assert.equal(res.rem, 2.25);
    assert.equal(res.em, 2);
    assert.equal(res.pt, 27);
    assert.equal(res.vw, 2.5);
    assert.equal(res.vh, 4);

    const fromVw = convertUnits({ value: 5, fromUnit: "vw", viewportW: 1200, viewportH: 800 });
    assert.equal(fromVw.px, 60);

    const fromVh = convertUnits({ value: 10, fromUnit: "vh", viewportW: 1200, viewportH: 800 });
    assert.equal(fromVh.px, 80);
  });

  it("computes DPI presets, A0–A6/US/Print presets, 3 mm bleed, megapixels, RGB/CMYK sizes, and paper diagram geometry", () => {
    assert.deepEqual(DPI_PRESETS, [72, 150, 300, 600, 1200]);
    for (const id of ["a0", "a1", "a2", "a3", "a4", "a5", "a6", "letter", "tabloid", "4x6", "5x7", "poster", "card"]) {
      assert.ok(PRINT_PRESETS.some((p) => p.id === id), `Missing print preset ${id}`);
    }

    const a4 = PRINT_PRESETS.find((p) => p.id === "a4");
    const a4Res = printToPixels({ width: a4.width, height: a4.height, unit: a4.unit, dpi: 300, bleedMm: 3 });
    assert.equal(a4Res.widthPx, 2480);
    assert.equal(a4Res.heightPx, 3508);
    assert.equal(a4Res.bleedMm, 3);
    assert.equal(a4Res.bleedPx, 35);
    assert.equal(a4Res.widthWithBleedMm, 216);
    assert.equal(a4Res.heightWithBleedMm, 303);
    assert.equal(a4Res.widthWithBleedPx, 2551);
    assert.equal(a4Res.heightWithBleedPx, 3579);
    assert.equal(a4Res.megapixels, 8.7);
    assert.equal(a4Res.uncompressedRgbBytes, 2480 * 3508 * 3);
    assert.ok(a4Res.uncompressedRgbMb > 24 && a4Res.uncompressedRgbMb < 26);
    assert.equal(a4Res.aspectRatio, "1 : √2 (ISO)");
    assert.equal(a4Res.orientation, "Portrait");

    const pxBack = pixelsToPrint({ widthPx: 3000, heightPx: 1500, dpi: 300, bleedMm: 0 });
    assert.equal(pxBack.widthIn, 10);
    assert.equal(pxBack.heightIn, 5);
    assert.equal(pxBack.aspectRatio, "2 : 1");
    assert.equal(formatAspectRatio(1920, 1080), "16 : 9");

    const geom = buildPaperPreviewGeometry({ widthMm: 210, heightMm: 297, bleedMm: 3, safeMarginMm: 5 });
    assert.ok(geom.trim.x > geom.bleed.x);
    assert.ok(geom.trim.w < geom.bleed.w);
    assert.ok(geom.safe.w < geom.trim.w);
  });
});

describe("Group D — Tool 3: Multi-Platform Safe-Zone & Asset Crop Studio", () => {
  it("defines all 6 required platforms with valid normalized overlays", () => {
    const platforms = listPlatforms();
    assert.equal(platforms.length, 6);
    const ids = platforms.map((p) => p.id);
    assert.deepEqual(ids, [
      "youtube-thumb",
      "youtube-shorts",
      "instagram-reels",
      "tiktok",
      "x-og-card",
      "square",
    ]);

    for (const p of platforms) {
      assert.ok(p.width > 0 && p.height > 0);
      assert.ok(p.safeRect.x >= 0 && p.safeRect.y >= 0);
      assert.ok(p.safeRect.x + p.safeRect.w <= 1.0001);
      assert.ok(p.safeRect.y + p.safeRect.h <= 1.0001);
      for (const z of p.overlays) {
        assert.ok(z.x >= 0 && z.y >= 0 && z.w > 0 && z.h > 0);
        assert.ok(z.x + z.w <= 1.0001 && z.y + z.h <= 1.0001);
      }
    }

    assert.equal(getPlatform("youtube-thumb").hasMiniFeedCheck, true);
    assert.ok(getPlatform("instagram-reels").profileGridRect);
    assert.equal(getPlatform("x-og-card").width, 1200);
    assert.equal(getPlatform("x-og-card").height, 630);
  });

  it("handles rotation, flips, fit-rect, and gap-free cover crop clamping", () => {
    assert.equal(normalizeRotation(450), 90);
    assert.equal(normalizeRotation(-90), 270);
    assert.deepEqual(getRotatedDimensions(1600, 900, 90), { width: 900, height: 1600, rotation: 90 });
    assert.deepEqual(getRotatedDimensions(1600, 900, 180), { width: 1600, height: 900, rotation: 180 });

    const fit = computeFitRect({ aspectW: 16, aspectH: 9, maxW: 640, maxH: 520 });
    assert.deepEqual(fit, { width: 640, height: 360 });

    const rot = computeCoverTransform({
      imgW: 2000,
      imgH: 1000,
      boxW: 1080,
      boxH: 1920,
      zoom: 1,
      panX: 0,
      panY: 0,
      rotation: 90,
      flipH: true,
      flipV: false,
    });
    assert.equal(rot.effW, 1000);
    assert.equal(rot.effH, 2000);
    assert.ok(rot.drawW >= 1080 - 0.001);
    assert.ok(rot.drawH >= 1920 - 0.001);
    assert.equal(rot.flipH, true);
    assert.equal(rot.flipV, false);

    // Extreme pan and zoom values clamp safely
    const clamped = computeCoverTransform({
      imgW: 1000,
      imgH: 1000,
      boxW: 1000,
      boxH: 1000,
      zoom: 99,
      panX: 5,
      panY: -5,
    });
    assert.equal(clamped.zoom, 4);
    assert.equal(clamped.panX, 1);
    assert.equal(clamped.panY, -1);
    assert.equal(clamped.cropW, 250);
    assert.equal(clamped.cropH, 250);
  });

  it("resolves overlays, tone/low-contrast filters, export formats, byte estimates, and filenames", () => {
    const og = resolveOverlayPixels("x-og-card", 1200, 630);
    assert.equal(og.width, 1200);
    assert.equal(og.height, 630);
    assert.ok(og.safeCoveragePct > 60 && og.safeCoveragePct < 80);

    assert.equal(buildCanvasFilter({ brightness: 100, contrast: 100, lowContrastCheck: false }), "none");
    const glare = buildCanvasFilter({ brightness: 100, contrast: 100, lowContrastCheck: true });
    assert.ok(glare.includes("contrast(56%)") && glare.includes("saturate(42%)"));

    assert.equal(EXPORT_FORMATS.length, 3);
    assert.equal(getExportFormat("image/webp").ext, "webp");
    assert.equal(getExportFormat("image/jpeg").supportsQuality, true);
    assert.equal(getExportFormat("image/png").supportsQuality, false);

    const pngB = estimateExportBytes({ width: 1280, height: 720, mimeType: "image/png" });
    const webpB = estimateExportBytes({ width: 1280, height: 720, mimeType: "image/webp", quality: 0.8 });
    const jpgB = estimateExportBytes({ width: 1280, height: 720, mimeType: "image/jpeg", quality: 0.8 });
    assert.ok(webpB < jpgB && jpgB < pngB);
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(2048), "2.0 KB");
    assert.equal(formatBytes(1572864), "1.50 MB");

    assert.equal(safeBaseFilename("../../My Thumbnail (Final!).png"), "My-Thumbnail-Final");
    assert.equal(safeBaseFilename("   "), "asset");
  });
});
