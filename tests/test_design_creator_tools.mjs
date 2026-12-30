import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { byteLength, optimizeSvg, svgToJsx, svgToDataUri } from "../site/tools/svg-optimizer/tool.js";
import {
  parseColor,
  rgbToHex,
  relativeLuminance,
  contrastRatio,
  evaluateContrast,
  suggestAccessibleColor,
  generateScale,
  exportCssVariables,
  exportTailwindV4Theme,
} from "../site/tools/wcag-contrast/tool.js";
import {
  calculateClamp,
  evaluateClampAt,
  convertUnits,
  pixelsToPrint,
  printToPixels,
  PRINT_PRESETS,
} from "../site/tools/css-clamp-dpi/tool.js";
import {
  listPlatforms,
  getPlatform,
  computeFitRect,
  computeCoverTransform,
  resolveOverlayPixels,
} from "../site/tools/safe-zone-preview/tool.js";

describe("SVG Optimizer, Minifier & JSX / Data-URI Converter (T009)", () => {
  it("strips comments, metadata, editor attrs, empty defs/g, rounds precision, and reports savings", () => {
    const raw = `<?xml version="1.0" encoding="UTF-8"?>
<!-- comment to remove -->
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
     xmlns:xlink="http://www.w3.org/1999/xlink"
     version="1.1"
     viewBox="0 0 24.0000 24.0000"
     enable-background="new 0 0 24 24">
  <metadata>author info</metadata>
  <sodipodi:namedview pagecolor="#fff" />
  <defs>   </defs>
  <g><g></g></g>
  <path d="M 1.23456 2.9999 L 10.5000 12.0000" fill="#2563eb" inkscape:label="layer1" />
</svg>`;

    const res = optimizeSvg(raw, { precision: 2 });
    assert.ok(res.svg.startsWith("<svg"));
    assert.ok(!res.svg.includes("<!--"));
    assert.ok(!res.svg.includes("<?xml"));
    assert.ok(!res.svg.includes("<metadata>"));
    assert.ok(!res.svg.includes("namedview"));
    assert.ok(!res.svg.includes("xmlns:inkscape"));
    assert.ok(!res.svg.includes("xmlns:xlink"));
    assert.ok(!res.svg.includes("inkscape:label"));
    assert.ok(!res.svg.includes("<defs>"));
    assert.ok(!res.svg.includes("<g>"));
    assert.ok(res.svg.includes('viewBox="0 0 24 24"'));
    assert.ok(res.svg.includes('d="M 1.23 3 L 10.5 12"'));
    assert.equal(res.originalBytes, byteLength(raw));
    assert.equal(res.optimizedBytes, byteLength(res.svg));
    assert.equal(res.savedBytes, res.originalBytes - res.optimizedBytes);
    assert.ok(res.savedPercent > 40, `Expected >40% saved, got ${res.savedPercent}%`);
    assert.equal(res.stats.removedComments, 1);
    assert.ok(res.stats.removedEmpty >= 3);
  });

  it("preserves whitespace inside <text> elements", () => {
    const raw = `<svg xmlns="http://www.w3.org/2000/svg"><text x="10" y="20">Hello   World</text></svg>`;
    const res = optimizeSvg(raw);
    assert.ok(res.svg.includes("Hello   World"));
  });

  it("warns when SVG contains script tags or inline event handlers", () => {
    const risky = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>`;
    const res = optimizeSvg(risky);
    assert.ok(res.warnings.length >= 2);
  });

  it("converts SVG to React JSX component snippet", () => {
    const svg = `<svg viewBox="0 0 24 24" class="icon" stroke-width="2" fill-rule="evenodd" style="stop-color: #fff; font-size: 12px"><path d="M0 0h24v24H0z"/></svg>`;
    const jsx = svgToJsx(svg, { componentName: "myCheckIcon" });
    assert.ok(jsx.includes("export function MyCheckIcon(props)"));
    assert.ok(jsx.includes('className="icon"'));
    assert.ok(jsx.includes('strokeWidth="2"'));
    assert.ok(jsx.includes('fillRule="evenodd"'));
    assert.ok(jsx.includes("style={{ stopColor: '#fff', fontSize: '12px' }}"));
    assert.ok(jsx.includes("{...props}"));
  });

  it("converts SVG to CSS background data-URI", () => {
    const svg = `<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#ff0000"/></svg>`;
    const { dataUri, css } = svgToDataUri(svg);
    assert.ok(dataUri.startsWith("data:image/svg+xml,"));
    assert.ok(dataUri.includes("xmlns='http://www.w3.org/2000/svg'"));
    assert.ok(dataUri.includes("%23ff0000"));
    assert.ok(css.startsWith('background-image: url("data:image/svg+xml,'));
  });
});

describe("WCAG 2.1 Contrast Checker & Palette Generator (T013)", () => {
  it("parses #RGB, #RRGGBB, bare hex, and rgb() accurately and rejects invalid values", () => {
    assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255 });
    assert.deepEqual(parseColor("000"), { r: 0, g: 0, b: 0 });
    assert.deepEqual(parseColor("#2563EB"), { r: 37, g: 99, b: 235 });
    assert.deepEqual(parseColor("rgb(15, 23, 42)"), { r: 15, g: 23, b: 42 });
    assert.deepEqual(parseColor("rgb(15 23 42)"), { r: 15, g: 23, b: 42 });
    assert.equal(rgbToHex({ r: 37, g: 99, b: 235 }), "#2563eb");
    assert.equal(parseColor("not-a-color"), null);
    assert.equal(parseColor("rgb(300, 0, 0)"), null);
  });

  it("computes exact WCAG 2.1 relative luminance and contrast ratios", () => {
    assert.equal(relativeLuminance("#000000"), 0);
    assert.ok(Math.abs(relativeLuminance("#ffffff") - 1) < 1e-12);

    assert.ok(Math.abs(contrastRatio("#000000", "#ffffff") - 21) < 1e-9);
    assert.ok(Math.abs(contrastRatio("#ffffff", "#000000") - 21) < 1e-9);
    assert.equal(contrastRatio("#2563eb", "#2563eb"), 1);
  });

  it("evaluates AA/AAA thresholds correctly", () => {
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

    const mid = evaluateContrast("#767676", "#ffffff"); // ~4.54:1
    assert.equal(mid.checks.normalAA, true);
    assert.equal(mid.checks.normalAAA, false);
    assert.equal(mid.checks.largeAA, true);
    assert.equal(mid.checks.largeAAA, true);
    assert.equal(mid.grade, "AA");

    const weak = evaluateContrast("#94a3b8", "#ffffff"); // ~2.56:1
    assert.equal(weak.checks.normalAA, false);
    assert.equal(weak.checks.largeAA, false);
    assert.equal(weak.checks.uiAA, false);
    assert.equal(weak.grade, "Fail");
  });

  it("auto-suggests a closest passing foreground color meeting target ratio", () => {
    const suggestion = suggestAccessibleColor("#94a3b8", "#ffffff", 4.5);
    assert.equal(suggestion.changed, true);
    assert.equal(suggestion.direction, "darker");
    assert.ok(contrastRatio(suggestion.hex, "#ffffff") >= 4.5);

    const already = suggestAccessibleColor("#000000", "#ffffff", 7);
    assert.equal(already.changed, false);
    assert.equal(already.hex, "#000000");
  });

  it("generates a 10-step palette and exports :root CSS and Tailwind v4 @theme", () => {
    const scale = generateScale("#2563eb", "Primary Accent");
    assert.equal(scale.steps.length, 10);
    assert.equal(scale.steps[0].step, 50);
    assert.equal(scale.steps[5].step, 500);
    assert.equal(scale.steps[5].hex, "#2563eb");
    assert.equal(scale.steps[9].step, 900);

    const css = exportCssVariables(scale);
    assert.ok(css.startsWith(":root {"));
    assert.ok(css.includes("--color-primary-accent-50:"));
    assert.ok(css.includes("--color-primary-accent-500: #2563eb;"));

    const tw = exportTailwindV4Theme(scale);
    assert.ok(tw.startsWith("@theme {"));
    assert.ok(tw.includes("--color-primary-accent-900:"));
  });
});

describe("CSS Clamp, px-to-rem & DPI Print Size Calculator (T015)", () => {
  it("computes exact CSS clamp() slope, intercept, and viewport evaluations", () => {
    const c = calculateClamp({
      minSize: 16,
      maxSize: 32,
      minViewport: 320,
      maxViewport: 1280,
      rootFontSize: 16,
      unit: "rem",
    });
    assert.ok(Math.abs(c.slope - 16 / 960) < 1e-12);
    assert.ok(Math.abs(c.slopeVw - (16 / 960) * 100) < 1e-9);
    assert.ok(Math.abs(c.interceptPx - (16 - (16 / 960) * 320)) < 1e-9);
    assert.equal(c.expression, "clamp(1rem, 0.6667rem + 1.6667vw, 2rem)");

    assert.equal(evaluateClampAt(c, 200).px, 16);
    assert.equal(evaluateClampAt(c, 320).px, 16);
    assert.equal(evaluateClampAt(c, 800).px, 24);
    assert.equal(evaluateClampAt(c, 1280).px, 32);
    assert.equal(evaluateClampAt(c, 2000).px, 32);
  });

  it("handles inverse fluid clamp (minSize > maxSize)", () => {
    const c = calculateClamp({ minSize: 32, maxSize: 16, minViewport: 320, maxViewport: 1280 });
    assert.ok(c.expression.startsWith("clamp(1rem,"));
    assert.ok(c.expression.includes(" - "));
    assert.equal(evaluateClampAt(c, 320).px, 32);
    assert.equal(evaluateClampAt(c, 1280).px, 16);
  });

  it("converts between px, rem, em, and pt accurately", () => {
    const fromPx = convertUnits({ value: 24, fromUnit: "px", rootFontSize: 16, parentFontSize: 12 });
    assert.equal(fromPx.px, 24);
    assert.equal(fromPx.rem, 1.5);
    assert.equal(fromPx.em, 2);
    assert.equal(fromPx.pt, 18);

    const fromPt = convertUnits({ value: 12, fromUnit: "pt", rootFontSize: 16, parentFontSize: 16 });
    assert.equal(fromPt.px, 16);
    assert.equal(fromPt.rem, 1);
  });

  it("converts pixels and print dimensions accurately across DPI values", () => {
    const p = pixelsToPrint({ widthPx: 3000, heightPx: 1500, dpi: 300 });
    assert.equal(p.widthIn, 10);
    assert.equal(p.heightIn, 5);
    assert.equal(p.widthCm, 25.4);
    assert.equal(p.widthMm, 254);

    const a4 = PRINT_PRESETS.find((x) => x.id === "a4");
    const a4Px = printToPixels({ width: a4.width, height: a4.height, unit: a4.unit, dpi: 300 });
    assert.equal(a4Px.widthPx, 2480);
    assert.equal(a4Px.heightPx, 3508);

    const letter = PRINT_PRESETS.find((x) => x.id === "letter");
    const letterPx = printToPixels({ width: letter.width, height: letter.height, unit: letter.unit, dpi: 300 });
    assert.equal(letterPx.widthPx, 2550);
    assert.equal(letterPx.heightPx, 3300);
  });
});

describe("Thumbnail & Safe-Zone Previewer Geometry (T016)", () => {
  it("defines valid normalized overlay zones for all 5 platforms", () => {
    const platforms = listPlatforms();
    assert.equal(platforms.length, 5);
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
    assert.ok(getPlatform("instagram-reels").profileGridRect);
  });

  it("fits aspect ratio inside max preview bounds", () => {
    const wide = computeFitRect({ aspectW: 16, aspectH: 9, maxW: 640, maxH: 540 });
    assert.deepEqual(wide, { width: 640, height: 360 });
    const tall = computeFitRect({ aspectW: 9, aspectH: 16, maxW: 640, maxH: 540 });
    assert.equal(tall.height, 540);
    assert.equal(tall.width, Math.round((9 / 16) * 540));
  });

  it("computes gap-free cover crop transform with clamped zoom and pan", () => {
    const t = computeCoverTransform({
      imgW: 2000,
      imgH: 1000,
      boxW: 1280,
      boxH: 720,
      zoom: 1,
      panX: 0,
      panY: 0,
    });
    assert.ok(t.drawW >= 1280 - 0.001);
    assert.ok(t.drawH >= 720 - 0.001);
    assert.ok(t.cropX >= 0 && t.cropY >= 0);
    assert.ok(t.cropX + t.cropW <= 2000.001);
    assert.ok(t.cropY + t.cropH <= 1000.001);

    // Zoomed & out-of-range pan clamps cleanly
    const z = computeCoverTransform({
      imgW: 1000,
      imgH: 1000,
      boxW: 1000,
      boxH: 1000,
      zoom: 2,
      panX: 5,
      panY: -5,
    });
    assert.equal(z.panX, 1);
    assert.equal(z.panY, -1);
    assert.equal(z.cropW, 500);
    assert.equal(z.cropH, 500);
    assert.equal(z.cropX, 0);
    assert.equal(z.cropY, 500);
  });

  it("scales normalized overlay rectangles to exact export pixels", () => {
    const yt = resolveOverlayPixels("youtube-thumb", 1280, 720);
    assert.equal(yt.width, 1280);
    assert.equal(yt.height, 720);
    assert.equal(yt.zones.length, 2);
    const ts = yt.zones.find((z) => z.id === "yt-timestamp");
    assert.ok(ts.px > 1000 && ts.py > 550);

    const shorts = resolveOverlayPixels("youtube-shorts", 1080, 1920);
    assert.equal(shorts.width, 1080);
    assert.equal(shorts.height, 1920);
    assert.ok(shorts.safeRect.pw > 700 && shorts.safeRect.ph > 1000);
  });
});
