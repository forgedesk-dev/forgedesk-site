import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_FILE_BYTES,
  DEFAULT_SETTINGS,
  OUTPUT_FORMATS,
  REPORT_COLUMNS,
  formatBytes,
  formatDimensions,
  formatElapsed,
  formatSavingsPct,
  normalizeMime,
  originalFormatLabel,
  getOutputFormat,
  formatSupportsQuality,
  resolveExtension,
  normalizeHexColor,
  hexToRgb,
  computeTargetDimensions,
  fitContain,
  fitCover,
  scaleDimensions,
  escapeHtml,
  sanitizeFilename,
  sanitizeSuffix,
  buildOutputFilename,
  uniqueFilename,
  makeZipFilename,
  classifyFile,
  validateImageDimensions,
  computeSavings,
  summarizeResults,
  parseTargetKb,
  normalizeSettings,
  settingsSignature,
  searchTargetQuality,
  planTargetSize,
  crc32,
  toDosDateTime,
  normalizeZipPath,
  buildZip,
  inspectZip,
  buildReportCsv,
} from "../site/tools/image-compressor/tool.js";

/* ------------------------------------------------------------------ */
/* Formatting helpers                                                  */
/* ------------------------------------------------------------------ */

describe("Image Compressor — formatting helpers", () => {
  it("formats bytes across B, KB, MB, GB and clamps invalid input", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(-50), "0 B");
    assert.equal(formatBytes("not-a-number"), "0 B");
    assert.equal(formatBytes(undefined), "0 B");
    assert.equal(formatBytes(1), "1 B");
    assert.equal(formatBytes(1023), "1023 B");
    assert.equal(formatBytes(1024), "1.0 KB");
    assert.equal(formatBytes(1536), "1.5 KB");
    assert.equal(formatBytes("2048"), "2.0 KB");
    assert.equal(formatBytes(1024 * 1024), "1.00 MB");
    assert.equal(formatBytes(2.5 * 1024 * 1024), "2.50 MB");
    assert.equal(formatBytes(3 * 1024 * 1024 * 1024), "3.00 GB");
    assert.equal(formatBytes(1024, { kbDigits: 2 }), "1.00 KB");
    assert.equal(formatBytes(5 * 1024 * 1024, { mbDigits: 1 }), "5.0 MB");
  });

  it("formats dimensions, elapsed time, and signed savings percentages", () => {
    assert.equal(formatDimensions(1920, 1080), "1920 × 1080 px");
    assert.equal(formatDimensions("800.4", 600), "800 × 600 px");
    assert.equal(formatDimensions(null, undefined), "0 × 0 px");

    assert.equal(formatElapsed(0), "<1 ms");
    assert.equal(formatElapsed(0.4), "<1 ms");
    assert.equal(formatElapsed(142.4), "142 ms");
    assert.equal(formatElapsed(1000), "1.00 s");
    assert.equal(formatElapsed(1240), "1.24 s");
    assert.equal(formatElapsed(Number.NaN), "<1 ms");

    assert.equal(formatSavingsPct(75), "-75.0%");
    assert.equal(formatSavingsPct(72.36), "-72.4%");
    assert.equal(formatSavingsPct(-20), "+20.0%");
    assert.equal(formatSavingsPct(0), "0.0%");
    assert.equal(formatSavingsPct(0.02), "0.0%");
    assert.equal(formatSavingsPct("oops"), "0.0%");
  });

  it("normalizes MIME aliases and derives original format labels", () => {
    assert.equal(normalizeMime("image/jpg"), "image/jpeg");
    assert.equal(normalizeMime("IMAGE/PNG; charset=binary"), "image/png");
    assert.equal(normalizeMime("image/x-png"), "image/png");
    assert.equal(normalizeMime(""), "");
    assert.equal(normalizeMime(null), "");
    assert.equal(originalFormatLabel("image/jpeg", "a.jpg"), "JPEG");
    assert.equal(originalFormatLabel("", "photo.JPG"), "JPEG");
    assert.equal(originalFormatLabel("", "art.webp"), "WebP");
    assert.equal(originalFormatLabel("image/png", "x.bin"), "PNG");
    assert.equal(originalFormatLabel("application/octet-stream", "blob.bin"), "Image");
    assert.equal(getOutputFormat("image/webp").ext, "webp");
    assert.equal(getOutputFormat("image/jpeg").ext, "jpg");
    assert.equal(getOutputFormat("image/png").supportsQuality, false);
    assert.equal(getOutputFormat("image/gif"), null);
    assert.equal(formatSupportsQuality("image/webp"), true);
    assert.equal(formatSupportsQuality("image/png"), false);
    assert.equal(formatSupportsQuality("bogus"), false);
    assert.equal(resolveExtension("image/jpeg"), "jpg");
    assert.equal(resolveExtension("jpeg"), "jpg");
    assert.equal(resolveExtension("PNG"), "png");
    assert.equal(resolveExtension("something-else"), "webp");
    assert.equal(OUTPUT_FORMATS.length, 3);
  });

  it("normalizes hex colours and converts to RGB", () => {
    assert.equal(normalizeHexColor("#fff"), "#ffffff");
    assert.equal(normalizeHexColor("ABC"), "#aabbcc");
    assert.equal(normalizeHexColor(" #1D4ED8 "), "#1d4ed8");
    assert.equal(normalizeHexColor("12345"), "#ffffff");
    assert.equal(normalizeHexColor("#12345678"), "#ffffff");
    assert.equal(normalizeHexColor("nope", null), null);
    assert.equal(normalizeHexColor(null, "#000000"), "#000000");
    assert.deepEqual(hexToRgb("#1d4ed8"), { r: 29, g: 78, b: 216 });
    assert.deepEqual(hexToRgb("#fff"), { r: 255, g: 255, b: 255 });
    assert.equal(hexToRgb("nope"), null);
  });
});

/* ------------------------------------------------------------------ */
/* Dimensions                                                          */
/* ------------------------------------------------------------------ */

describe("Image Compressor — dimensions", () => {
  it("locks aspect ratio inside a bounding box and never upscales by default", () => {
    assert.deepEqual(computeTargetDimensions({ width: 1600, height: 1000, maxWidth: 0, maxHeight: 0 }), {
      width: 1600,
      height: 1000,
      scale: 1,
      scaled: false,
    });
    assert.deepEqual(computeTargetDimensions({ width: 1600, height: 1000, maxWidth: 800, maxHeight: 0 }), {
      width: 800,
      height: 500,
      scale: 0.5,
      scaled: true,
    });
    assert.deepEqual(computeTargetDimensions({ width: 1600, height: 1000, maxWidth: 0, maxHeight: 500 }), {
      width: 800,
      height: 500,
      scale: 0.5,
      scaled: true,
    });
    const box = computeTargetDimensions({ width: 1600, height: 1000, maxWidth: 1280, maxHeight: 1280 });
    assert.equal(box.width, 1280);
    assert.equal(box.height, 800);
    assert.equal(box.scaled, true);

    const portrait = computeTargetDimensions({ width: 3000, height: 4000, maxWidth: 1080, maxHeight: 1350 });
    assert.equal(portrait.width, 1013);
    assert.equal(portrait.height, 1350);
    assert.ok(Math.abs(portrait.width / portrait.height - 0.75) < 0.002);
  });

  it("keeps small images unchanged unless upscaling is explicitly allowed", () => {
    const same = computeTargetDimensions({ width: 800, height: 600, maxWidth: 1920, maxHeight: 1920 });
    assert.equal(same.width, 800);
    assert.equal(same.height, 600);
    assert.equal(same.scaled, false);
    assert.equal(same.scale, 1);

    const up = computeTargetDimensions({ width: 800, height: 600, maxWidth: 1600, maxHeight: 1600, allowUpscale: true });
    assert.equal(up.width, 1600);
    assert.equal(up.height, 1200);
    assert.equal(up.scale, 2);
    assert.equal(up.scaled, true);

    const noBox = computeTargetDimensions({ width: 800, height: 600, maxWidth: 0, maxHeight: 0, allowUpscale: true });
    assert.equal(noBox.width, 800);
    assert.equal(noBox.height, 600);
    assert.equal(noBox.scale, 1);
  });

  it("handles odd aspect ratios, tiny bounds, and invalid input safely", () => {
    const wide = computeTargetDimensions({ width: 3000, height: 1000, maxWidth: 1280, maxHeight: 1280 });
    assert.equal(wide.width, 1280);
    assert.equal(wide.height, 427);

    const tiny = computeTargetDimensions({ width: 33, height: 17, maxWidth: 1, maxHeight: 1 });
    assert.equal(tiny.width, 1);
    assert.equal(tiny.height, 1);

    const strip = computeTargetDimensions({ width: 2000, height: 1, maxWidth: 500, maxHeight: 0 });
    assert.equal(strip.width, 500);
    assert.equal(strip.height, 1);
    assert.equal(strip.scaled, true);

    const strings = computeTargetDimensions({ width: "1600", height: "1000", maxWidth: "640", maxHeight: "640" });
    assert.equal(strings.width, 640);
    assert.equal(strings.height, 400);

    assert.deepEqual(computeTargetDimensions({}), { width: 1, height: 1, scale: 1, scaled: false });
    assert.deepEqual(computeTargetDimensions({ width: -20, height: "bad" }), { width: 1, height: 1, scale: 1, scaled: false });
  });

  it("computes contain geometry (may upscale to fill the box)", () => {
    const a = fitContain({ width: 1600, height: 1000, boxWidth: 400, boxHeight: 400 });
    assert.equal(a.width, 400);
    assert.equal(a.height, 250);
    assert.equal(a.scale, 0.25);
    assert.equal(a.offsetX, 0);
    assert.equal(a.offsetY, 75);

    const b = fitContain({ width: 100, height: 50, boxWidth: 400, boxHeight: 400 });
    assert.equal(b.width, 400);
    assert.equal(b.height, 200);
    assert.equal(b.scale, 4);
    assert.equal(b.offsetY, 100);

    const c = fitContain({ width: 1000, height: 1000, boxWidth: 300, boxHeight: 200 });
    assert.equal(c.width, 200);
    assert.equal(c.height, 200);
    assert.equal(c.offsetX, 50);
    assert.equal(c.offsetY, 0);

    const safe = fitContain({});
    assert.equal(safe.width, 1);
    assert.equal(safe.height, 1);
  });

  it("computes cover geometry with centered crop rectangles", () => {
    const landscape = fitCover({ width: 1600, height: 1000, boxWidth: 400, boxHeight: 400 });
    assert.equal(landscape.scale, 0.4);
    assert.equal(landscape.drawWidth, 640);
    assert.equal(landscape.drawHeight, 400);
    assert.equal(landscape.offsetX, -120);
    assert.equal(landscape.offsetY, 0);
    assert.equal(landscape.cropWidth, 1000);
    assert.equal(landscape.cropHeight, 1000);
    assert.equal(landscape.cropX, 300);
    assert.equal(landscape.cropY, 0);

    const portrait = fitCover({ width: 1000, height: 1600, boxWidth: 400, boxHeight: 400 });
    assert.equal(portrait.scale, 0.4);
    assert.equal(portrait.drawWidth, 400);
    assert.equal(portrait.drawHeight, 640);
    assert.equal(portrait.offsetX, 0);
    assert.equal(portrait.offsetY, -120);
    assert.equal(portrait.cropX, 0);
    assert.equal(portrait.cropY, 300);

    const exact = fitCover({ width: 100, height: 50, boxWidth: 400, boxHeight: 200 });
    assert.equal(exact.scale, 4);
    assert.equal(exact.offsetX, 0);
    assert.equal(exact.offsetY, 0);
    assert.equal(exact.cropWidth, 100);
    assert.equal(exact.cropHeight, 50);
  });

  it("scales dimensions with a floor", () => {
    assert.deepEqual(scaleDimensions({ width: 1600, height: 1000, scale: 0.5 }), { width: 800, height: 500 });
    assert.deepEqual(scaleDimensions({ width: 10, height: 10, scale: 0.01, min: 4 }), { width: 4, height: 4 });
    assert.deepEqual(scaleDimensions({ width: 0, height: -3, scale: "x" }), { width: 1, height: 1 });
  });
});

/* ------------------------------------------------------------------ */
/* Filenames & escaping                                                */
/* ------------------------------------------------------------------ */

describe("Image Compressor — filenames and escaping", () => {
  it("sanitizes hostile, accented, path-traversal, and empty filenames", () => {
    assert.equal(sanitizeFilename("Vacation Photo (1).JPG"), "Vacation-Photo-1");
    assert.equal(sanitizeFilename("café résumé.png"), "cafe-resume");
    assert.equal(sanitizeFilename("../../etc/passwd"), "passwd");
    assert.equal(sanitizeFilename("C:\\Users\\me\\hero.png"), "hero");
    assert.equal(sanitizeFilename("..."), "image");
    assert.equal(sanitizeFilename("", { fallback: "photo" }), "photo");
    assert.equal(sanitizeFilename(null, { fallback: "fallback" }), "fallback");
    assert.equal(sanitizeFilename("图片.png"), "image");
    assert.equal(sanitizeFilename("--weird__name--.png"), "weird__name");
    assert.equal(sanitizeFilename("a--b..c.png"), "a-b-c");
    assert.equal(sanitizeFilename(`${"a".repeat(120)}.png`).length, 80);
    assert.equal(sanitizeFilename("x.png", { maxLength: 1 }), "x");
    assert.equal(sanitizeFilename("<img src=x onerror=steal()>.png"), "img-src-x-onerror-steal");
  });

  it("builds predictable output filenames with clean suffixes", () => {
    assert.equal(buildOutputFilename("Vacation Photo (1).JPG", "image/webp"), "Vacation-Photo-1-min.webp");
    assert.equal(buildOutputFilename("hero.png", "image/jpeg", { suffix: "-small" }), "hero-small.jpg");
    assert.equal(buildOutputFilename("hero.png", "image/jpeg", { suffix: "small" }), "hero-small.jpg");
    assert.equal(buildOutputFilename("hero.png", "png", { suffix: "" }), "hero.png");
    assert.equal(buildOutputFilename("hero.png", "image/webp", { suffix: " - " }), "hero.webp");
    assert.equal(buildOutputFilename("photo.jpg", "bogus-format"), "photo-min.webp");
    assert.equal(buildOutputFilename("café.png", "image/png", { suffix: "-web" }), "cafe-web.png");
    assert.equal(sanitizeSuffix(" -my file! "), "my-file");
    assert.equal(sanitizeSuffix(null), "");
  });

  it("deduplicates filenames case-insensitively for ZIP archives", () => {
    assert.equal(uniqueFilename("hero-min.webp", new Set(["hero-min.webp"])), "hero-min-2.webp");
    assert.equal(uniqueFilename("hero-min.webp", new Set(["hero-min.webp", "hero-min-2.webp"])), "hero-min-3.webp");
    assert.equal(uniqueFilename("hero-min.webp", ["HERO-MIN.WEBP"]), "hero-min-2.webp");
    assert.equal(uniqueFilename("hero-min.webp", new Set()), "hero-min.webp");
    assert.equal(uniqueFilename("file", new Set(["file"])), "file-2");
    const used = new Set();
    assert.equal(uniqueFilename("a.png", used), "a.png");
    used.add("a.png");
    assert.equal(uniqueFilename("a.png", used), "a-2.png");
  });

  it("escapes HTML metacharacters for safe innerHTML interpolation", () => {
    assert.equal(
      escapeHtml(`<img src=x onerror="steal()"> & 'q'`),
      "&lt;img src=x onerror=&quot;steal()&quot;&gt; &amp; &#39;q&#39;"
    );
    assert.equal(escapeHtml("<script>run()</script>"), "&lt;script&gt;run()&lt;/script&gt;");
    assert.equal(escapeHtml(null), "");
    assert.equal(escapeHtml(undefined), "");
    assert.equal(escapeHtml(42), "42");
    assert.equal(escapeHtml("&lt;"), "&amp;lt;");
    assert.equal(escapeHtml("plain-safe_name.webp"), "plain-safe_name.webp");
  });

  it("builds deterministic ZIP archive filenames", () => {
    assert.equal(makeZipFilename(new Date(2026, 11, 30, 18, 5, 9)), "forgedesk-images-20261230-1805.zip");
    assert.equal(makeZipFilename(new Date(2027, 0, 2, 3, 4, 5)), "forgedesk-images-20270102-0304.zip");
    assert.match(makeZipFilename(new Date("invalid")), /^forgedesk-images-\d{8}-\d{4}\.zip$/);
  });
});

/* ------------------------------------------------------------------ */
/* Validation, savings, settings                                       */
/* ------------------------------------------------------------------ */

describe("Image Compressor — file validation", () => {
  it("accepts JPEG, PNG, WebP with MIME aliases and extension fallback", () => {
    assert.deepEqual(classifyFile({ name: "a.png", type: "image/png", size: 1024 }), {
      ok: true,
      code: null,
      error: null,
      kind: "image/png",
    });
    assert.equal(classifyFile({ name: "a.jpg", type: "image/jpg", size: 10 }).kind, "image/jpeg");
    assert.equal(classifyFile({ name: "a.webp", type: "IMAGE/WEBP; charset=binary", size: 10 }).kind, "image/webp");
    assert.equal(classifyFile({ name: "photo.JPG", type: "", size: 10 }).kind, "image/jpeg");
    assert.equal(classifyFile({ name: "pic.jpeg", type: "", size: 10 }).kind, "image/jpeg");
    assert.equal(classifyFile({ name: "pic.webp", type: undefined, size: 10 }).kind, "image/webp");
  });

  it("rejects unsupported, empty, oversized, and malformed files with clear reasons", () => {
    const gif = classifyFile({ name: "anim.gif", type: "image/gif", size: 500 });
    assert.equal(gif.ok, false);
    assert.equal(gif.code, "unsupported-type");
    assert.match(gif.error, /Unsupported format/);

    const svg = classifyFile({ name: "icon.svg", type: "image/svg+xml", size: 500 });
    assert.equal(svg.ok, false);
    assert.equal(svg.code, "unsupported-type");

    const noExt = classifyFile({ name: "noext", type: "", size: 500 });
    assert.equal(noExt.ok, false);
    assert.equal(noExt.code, "unsupported-type");

    const big = classifyFile({ name: "huge.png", type: "image/png", size: MAX_FILE_BYTES + 1 });
    assert.equal(big.ok, false);
    assert.equal(big.code, "too-large");
    assert.match(big.error, /over the 25\.00 MB limit/);

    const customLimit = classifyFile({ name: "a.png", type: "image/png", size: 1001 }, { maxBytes: 1000 });
    assert.equal(customLimit.ok, false);
    assert.equal(customLimit.code, "too-large");

    const empty = classifyFile({ name: "zero.png", type: "image/png", size: 0 });
    assert.equal(empty.ok, false);
    assert.equal(empty.code, "empty");

    assert.equal(classifyFile({ name: "bad.png", type: "image/png", size: -1 }).code, "invalid-file");
    assert.equal(classifyFile({ name: "bad.png", type: "image/png", size: "abc" }).code, "invalid-file");
    assert.equal(classifyFile({ name: "", type: "image/png", size: 10 }).code, "invalid-file");
    assert.equal(classifyFile(null).ok, false);
  });

  it("validates decoded image dimensions against 12,000 px and 40 MP limits", () => {
    assert.deepEqual(validateImageDimensions(1920, 1080), { ok: true, error: null });
    assert.deepEqual(validateImageDimensions(6000, 6000), { ok: true, error: null });
    assert.equal(validateImageDimensions(0, 100).ok, false);
    assert.equal(validateImageDimensions(100, Number.NaN).ok, false);
    const side = validateImageDimensions(13000, 100);
    assert.equal(side.ok, false);
    assert.match(side.error, /12,000 px/);
    const pixels = validateImageDimensions(8000, 6000);
    assert.equal(pixels.ok, false);
    assert.match(pixels.error, /40 MP/);
  });
});

describe("Image Compressor — savings, target parsing, settings", () => {
  it("computes savings including negative results when output grows", () => {
    assert.deepEqual(computeSavings(1000, 250), {
      originalBytes: 1000,
      outputBytes: 250,
      savedBytes: 750,
      savedPct: 75,
      ratio: 0.25,
      smaller: true,
      larger: false,
    });
    const grew = computeSavings(1000, 1200);
    assert.equal(grew.savedBytes, -200);
    assert.equal(grew.savedPct, -20);
    assert.equal(grew.larger, true);
    assert.equal(grew.smaller, false);
    assert.equal(computeSavings(0, 100).savedPct, 0);
    assert.equal(computeSavings(2048, 1024).savedPct, 50);
    assert.equal(computeSavings("bad", "bad").savedBytes, 0);
  });

  it("summarizes fresh, stale, failed, pending, and in-flight items", () => {
    const items = [
      { status: "done", size: 1000, result: { bytes: 400, originalBytes: 1000, sig: "S" } },
      { status: "done", size: 2000, result: { bytes: 1000, originalBytes: 2000, sig: "S" } },
      { status: "done", size: 500, result: { bytes: 300, originalBytes: 500, sig: "OLD" } },
      { status: "error", size: 300 },
      { status: "ready", size: 700 },
      { status: "processing", size: 100 },
      { status: "loading", size: 100 },
    ];
    const s = summarizeResults(items, { currentSig: "S" });
    assert.equal(s.total, 7);
    assert.equal(s.done, 3);
    assert.equal(s.fresh, 2);
    assert.equal(s.stale, 1);
    assert.equal(s.failed, 1);
    assert.equal(s.pending, 1);
    assert.equal(s.processing, 2);
    assert.equal(s.totalOriginal, 3000);
    assert.equal(s.totalOutput, 1400);
    assert.equal(s.totalSaved, 1600);
    assert.equal(s.savedPct, 53.3);

    const allFresh = summarizeResults(items);
    assert.equal(allFresh.fresh, 3);
    assert.equal(allFresh.stale, 0);
    assert.equal(allFresh.totalSaved, 1800);

    assert.deepEqual(summarizeResults([]), {
      total: 0,
      done: 0,
      fresh: 0,
      stale: 0,
      failed: 0,
      pending: 0,
      processing: 0,
      totalOriginal: 0,
      totalOutput: 0,
      totalSaved: 0,
      savedPct: 0,
    });
    assert.equal(summarizeResults(null).total, 0);
  });

  it("parses target sizes in KB with bounds and friendly errors", () => {
    assert.deepEqual(parseTargetKb("250"), { ok: true, kb: 250, bytes: 256000, error: null });
    assert.deepEqual(parseTargetKb(" 250 KB "), { ok: true, kb: 250, bytes: 256000, error: null });
    assert.deepEqual(parseTargetKb("250kb"), { ok: true, kb: 250, bytes: 256000, error: null });
    assert.deepEqual(parseTargetKb("100.5"), { ok: true, kb: 100.5, bytes: 102912, error: null });
    assert.equal(parseTargetKb("10").ok, true);
    assert.equal(parseTargetKb("10240").ok, true);
    assert.match(parseTargetKb("9").error, /at least 10 KB/);
    assert.match(parseTargetKb("10241").error, /10,240 KB/);
    assert.equal(parseTargetKb("0").ok, false);
    assert.equal(parseTargetKb("-5").ok, false);
    assert.equal(parseTargetKb("abc").ok, false);
    assert.equal(parseTargetKb("1e3").ok, false);
    assert.equal(parseTargetKb("").ok, false);
    assert.equal(parseTargetKb(null).ok, false);
    assert.equal(parseTargetKb(undefined).ok, false);
  });

  it("normalizes settings, clamps values, and derives presets", () => {
    assert.deepEqual(normalizeSettings({}), { ...DEFAULT_SETTINGS });
    assert.deepEqual(normalizeSettings(null), { ...DEFAULT_SETTINGS });

    const clamped = normalizeSettings({
      format: "image/gif",
      quality: 999,
      preset: "original",
      targetKb: 5,
      background: "nope",
      suffix: "a b!c",
    });
    assert.equal(clamped.format, "image/webp");
    assert.equal(clamped.quality, 100);
    assert.equal(clamped.targetKb, 10);
    assert.equal(clamped.targetPreset, "custom");
    assert.equal(clamped.background, "#ffffff");
    assert.equal(clamped.suffix, "abc");

    const p1280 = normalizeSettings({ preset: "1280", maxWidth: 50, maxHeight: 50 });
    assert.equal(p1280.maxWidth, 1280);
    assert.equal(p1280.maxHeight, 1280);

    const custom = normalizeSettings({ preset: "custom", maxWidth: 99999, maxHeight: -5 });
    assert.equal(custom.maxWidth, 12000);
    assert.equal(custom.maxHeight, 0);

    const presetTarget = normalizeSettings({ targetPreset: "100", targetKb: 999 });
    assert.equal(presetTarget.targetKb, 100);
    assert.equal(presetTarget.targetPreset, "100");

    const derivedCustom = normalizeSettings({ targetKb: 300 });
    assert.equal(derivedCustom.targetKb, 300);
    assert.equal(derivedCustom.targetPreset, "custom");

    const keptCustom = normalizeSettings({ targetPreset: "custom", targetKb: 250 });
    assert.equal(keptCustom.targetPreset, "custom");
    assert.equal(keptCustom.targetKb, 250);

    const qLow = normalizeSettings({ quality: 1 });
    assert.equal(qLow.quality, 10);
    const suffixLong = normalizeSettings({ suffix: "a".repeat(60) });
    assert.equal(suffixLong.suffix.length, 24);
  });

  it("flags only byte-affecting setting changes in settingsSignature", () => {
    assert.equal(
      settingsSignature({ format: "image/webp", background: "#ffffff" }),
      settingsSignature({ format: "image/webp", background: "#000000" })
    );
    assert.notEqual(
      settingsSignature({ format: "image/jpeg", background: "#ffffff" }),
      settingsSignature({ format: "image/jpeg", background: "#000000" })
    );
    assert.equal(
      settingsSignature({ targetEnabled: false, targetKb: 100 }),
      settingsSignature({ targetEnabled: false, targetKb: 500 })
    );
    assert.notEqual(
      settingsSignature({ targetEnabled: true, targetKb: 100 }),
      settingsSignature({ targetEnabled: true, targetKb: 500 })
    );
    assert.notEqual(settingsSignature({ quality: 80 }), settingsSignature({ quality: 60 }));
    assert.notEqual(settingsSignature({ preset: "custom", maxWidth: 1280, maxHeight: 1280 }), settingsSignature({ preset: "custom", maxWidth: 1920, maxHeight: 1920 }));
    assert.notEqual(settingsSignature({ suffix: "-min" }), settingsSignature({ suffix: "-web" }));
    assert.equal(settingsSignature({ quality: 80 }), settingsSignature({ quality: "80" }));
  });
});

/* ------------------------------------------------------------------ */
/* Target-size quality search                                          */
/* ------------------------------------------------------------------ */

const linearEncoder = (q) => ({ bytes: 1000 + 1100 * (q - 10), quality: q });

describe("Image Compressor — searchTargetQuality", () => {
  it("finds the highest quality that fits under the target", async () => {
    const calls = [];
    const res = await searchTargetQuality({
      targetBytes: 50000,
      encode: (q) => {
        calls.push(q);
        return linearEncoder(q);
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.reason, null);
    assert.equal(res.quality, 54);
    assert.equal(res.bytes, 49400);
    assert.equal(res.result.quality, 54);
    assert.equal(res.sizeAtMinQuality, 1000);
    assert.equal(res.sizeAtMaxQuality, 100000);
    assert.ok(res.attempts <= 10, `expected <= 10 encode calls, got ${res.attempts}`);
    assert.equal(calls.length, res.attempts);

    // Brute-force verification: returned quality is the maximum that fits.
    for (let q = 10; q <= 100; q += 1) {
      const fits = linearEncoder(q).bytes <= 50000;
      if (q > res.quality) assert.equal(fits, false, `quality ${q} should not fit`);
      else assert.equal(fits, true, `quality ${q} should fit`);
    }
  });

  it("returns the ceiling immediately when even max quality fits", async () => {
    const res = await searchTargetQuality({ targetBytes: 200000, encode: linearEncoder });
    assert.equal(res.ok, true);
    assert.equal(res.quality, 100);
    assert.equal(res.bytes, 100000);
    assert.equal(res.attempts, 1);

    const exact = await searchTargetQuality({ targetBytes: 100000, encode: linearEncoder });
    assert.equal(exact.ok, true);
    assert.equal(exact.quality, 100);
    assert.equal(exact.bytes, 100000);
  });

  it("honours exact boundaries at minimum quality", async () => {
    const exactMin = await searchTargetQuality({ targetBytes: 1000, encode: linearEncoder });
    assert.equal(exactMin.ok, true);
    assert.equal(exactMin.quality, 10);
    assert.equal(exactMin.bytes, 1000);

    const belowMin = await searchTargetQuality({ targetBytes: 999, encode: linearEncoder });
    assert.equal(belowMin.ok, false);
    assert.equal(belowMin.reason, "exceeds-at-min-quality");
    assert.equal(belowMin.quality, 10);
    assert.equal(belowMin.bytes, 1000);
    assert.equal(belowMin.result.quality, 10);
    assert.ok(belowMin.minResult);
  });

  it("respects custom quality ranges and ceilings", async () => {
    const ceiling = await searchTargetQuality({ targetBytes: 10_000_000, maxQuality: 60, encode: linearEncoder });
    assert.equal(ceiling.ok, true);
    assert.equal(ceiling.quality, 60);
    assert.equal(ceiling.bytes, 56000);

    const narrowed = await searchTargetQuality({ targetBytes: 30000, minQuality: 20, maxQuality: 40, encode: linearEncoder });
    assert.equal(narrowed.ok, true);
    // 1000 + 1100 * (q - 10) <= 30000 -> q <= 36.36
    assert.equal(narrowed.quality, 36);
    assert.equal(narrowed.bytes, 29600);

    const single = await searchTargetQuality({ targetBytes: 500, minQuality: 50, maxQuality: 50, encode: linearEncoder });
    assert.equal(single.ok, false);
    assert.equal(single.reason, "exceeds-at-min-quality");
    assert.equal(single.quality, 50);
    assert.equal(single.attempts, 1);

    const singleFit = await searchTargetQuality({ targetBytes: 1e9, minQuality: 50, maxQuality: 50, encode: linearEncoder });
    assert.equal(singleFit.ok, true);
    assert.equal(singleFit.quality, 50);
  });

  it("handles invalid arguments, encoder failures, and numeric results", async () => {
    for (const bad of [0, -100, Number.NaN, "abc", undefined, null]) {
      const res = await searchTargetQuality({ targetBytes: bad, encode: linearEncoder });
      assert.equal(res.ok, false);
      assert.equal(res.reason, "invalid-target");
      assert.equal(res.attempts, 0);
    }
    const noEncoder = await searchTargetQuality({ targetBytes: 5000 });
    assert.equal(noEncoder.reason, "invalid-encoder");

    const badRange = await searchTargetQuality({ targetBytes: 5000, minQuality: 80, maxQuality: 50, encode: linearEncoder });
    assert.equal(badRange.reason, "invalid-range");

    const nullEncoder = await searchTargetQuality({ targetBytes: 5000, encode: () => null });
    assert.equal(nullEncoder.ok, false);
    assert.equal(nullEncoder.reason, "encode-failed");

    const throwing = await searchTargetQuality({
      targetBytes: 5000,
      encode: () => {
        throw new Error("encoder exploded");
      },
    });
    assert.equal(throwing.ok, false);
    assert.equal(throwing.reason, "encode-failed");

    const negative = await searchTargetQuality({ targetBytes: 5000, encode: () => ({ bytes: -5 }) });
    assert.equal(negative.reason, "encode-failed");

    const numeric = await searchTargetQuality({ targetBytes: 50000, encode: (q) => 1000 + 1100 * (q - 10) });
    assert.equal(numeric.ok, true);
    assert.equal(numeric.quality, 54);
    assert.deepEqual(numeric.result, { bytes: 49400 });
  });

  it("keeps searching past a transient encoder failure at mid quality", async () => {
    const res = await searchTargetQuality({
      targetBytes: 50000,
      encode: (q) => (q === 55 ? null : linearEncoder(q)),
    });
    assert.equal(res.ok, true);
    assert.equal(res.quality, 54);
    assert.equal(res.bytes, 49400);
  });
});

/* ------------------------------------------------------------------ */
/* Target-size planner                                                 */
/* ------------------------------------------------------------------ */

const lossyPixelEncoder = ({ width, height, quality }) => ({
  bytes: Math.round(width * height * (0.02 + 0.5 * Math.pow(quality / 100, 1.6))),
  width,
  height,
  quality,
});

const pngPixelEncoder = ({ width, height, quality }) => ({
  bytes: width * height,
  width,
  height,
  quality,
});

describe("Image Compressor — planTargetSize (lossy)", () => {
  it("meets a reachable target using quality search alone at original dimensions", async () => {
    const res = await planTargetSize({
      targetBytes: 500000,
      format: "image/webp",
      width: 2000,
      height: 1500,
      encode: lossyPixelEncoder,
    });
    assert.equal(res.ok, true);
    assert.equal(res.reason, null);
    assert.equal(res.strategy, "quality");
    assert.equal(res.width, 2000);
    assert.equal(res.height, 1500);
    assert.ok(res.bytes <= 500000);
    assert.ok(res.quality >= 10 && res.quality <= 100);
    assert.equal(res.result.quality, res.quality);
    assert.equal(res.result.bytes, res.bytes);
    assert.equal(res.steps.length, 1);

    // Returned quality is the highest fitting one at full dimensions.
    const atQ = lossyPixelEncoder({ width: 2000, height: 1500, quality: res.quality });
    assert.equal(atQ.bytes, res.bytes);
    if (res.quality < 100) {
      const above = lossyPixelEncoder({ width: 2000, height: 1500, quality: res.quality + 1 });
      assert.ok(above.bytes > 500000, "quality + 1 should exceed the target");
    }
  });

  it("scales dimensions down when even minimum quality is too large", async () => {
    const res = await planTargetSize({
      targetBytes: 50000,
      format: "image/jpeg",
      width: 2000,
      height: 1500,
      encode: lossyPixelEncoder,
    });
    assert.equal(res.ok, true);
    assert.equal(res.strategy, "quality+scale");
    assert.ok(res.bytes <= 50000);
    assert.ok(res.width < 2000 && res.height < 1500);
    assert.ok(res.width >= 24 && res.height >= 24);
    assert.ok(Math.abs(res.width / res.height - 2000 / 1500) < 0.02, "aspect ratio should stay close");
    assert.match(res.guidance, /Target met at/);
    assert.ok(res.steps.length >= 2);
    assert.equal(res.steps[0].ok, false);
    assert.equal(res.steps[res.steps.length - 1].ok, true);

    const atQ = lossyPixelEncoder({ width: res.width, height: res.height, quality: res.quality });
    assert.equal(atQ.bytes, res.bytes);
    if (res.quality < 100) {
      const above = lossyPixelEncoder({ width: res.width, height: res.height, quality: res.quality + 1 });
      assert.ok(above.bytes > 50000);
    }
  });

  it("reports a best-effort result when the target is physically impossible", async () => {
    const res = await planTargetSize({
      targetBytes: 5,
      format: "image/webp",
      width: 2000,
      height: 1500,
      encode: lossyPixelEncoder,
      minSide: 24,
      maxScaleSteps: 8,
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "target-too-small");
    assert.equal(res.width, 24);
    assert.equal(res.height, 24);
    assert.ok(res.result);
    assert.equal(res.bytes, res.result.bytes);
    assert.ok(res.bytes > 5);
    assert.match(res.guidance, /Raise the target/);
    assert.ok(res.attempts <= 80);
  });

  it("treats the quality slider value as a ceiling", async () => {
    const res = await planTargetSize({
      targetBytes: 10_000_000,
      format: "image/webp",
      width: 1200,
      height: 800,
      maxQuality: 60,
      encode: lossyPixelEncoder,
    });
    assert.equal(res.ok, true);
    assert.equal(res.strategy, "quality");
    assert.equal(res.quality, 60);
    assert.equal(res.bytes, lossyPixelEncoder({ width: 1200, height: 800, quality: 60 }).bytes);
    assert.equal(res.attempts, 1);
  });

  it("validates arguments and surfaces encoder failures", async () => {
    assert.equal((await planTargetSize({ targetBytes: 0, width: 100, height: 100, encode: lossyPixelEncoder })).reason, "invalid-target");
    assert.equal((await planTargetSize({ targetBytes: 1000, format: "image/gif", width: 100, height: 100, encode: lossyPixelEncoder })).reason, "unsupported-format");
    assert.equal((await planTargetSize({ targetBytes: 1000, width: 0, height: 100, encode: lossyPixelEncoder })).reason, "invalid-dimensions");
    assert.equal((await planTargetSize({ targetBytes: 1000, width: 100, height: 100 })).reason, "invalid-encoder");
    assert.equal(
      (await planTargetSize({ targetBytes: 1000, width: 100, height: 100, maxQuality: 40, minQuality: 80, encode: lossyPixelEncoder })).reason,
      "invalid-range"
    );
    const failed = await planTargetSize({
      targetBytes: 1000,
      width: 100,
      height: 100,
      encode: () => {
        throw new Error("canvas unavailable");
      },
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.reason, "encode-failed");
    assert.ok(failed.guidance.length > 0);
  });
});

describe("Image Compressor — planTargetSize (lossless PNG)", () => {
  it("succeeds without resizing when the PNG already fits", async () => {
    const seen = [];
    const res = await planTargetSize({
      targetBytes: 600000,
      format: "image/png",
      width: 1000,
      height: 500,
      encode: (args) => {
        seen.push(args);
        return pngPixelEncoder(args);
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.strategy, "none");
    assert.equal(res.quality, null);
    assert.equal(res.width, 1000);
    assert.equal(res.height, 500);
    assert.equal(res.bytes, 500000);
    assert.equal(res.attempts, 1);
    assert.deepEqual(seen, [{ width: 1000, height: 500, quality: null }]);
  });

  it("scales dimensions to approach the target and explains lossless limits", async () => {
    const res = await planTargetSize({
      targetBytes: 100000,
      format: "image/png",
      width: 1000,
      height: 500,
      encode: pngPixelEncoder,
    });
    assert.equal(res.ok, true);
    assert.equal(res.strategy, "scale");
    assert.equal(res.quality, null);
    assert.equal(res.width, 420);
    assert.equal(res.height, 210);
    assert.equal(res.bytes, 88200);
    assert.ok(res.bytes <= 100000);
    assert.match(res.guidance, /lossless/);
    assert.match(res.guidance, /WebP or JPEG/);
    assert.equal(res.steps.length, 2);
  });

  it("returns clear guidance when a PNG target cannot be reached", async () => {
    const res = await planTargetSize({
      targetBytes: 10,
      format: "image/png",
      width: 1000,
      height: 500,
      encode: pngPixelEncoder,
      minSide: 24,
      maxScaleSteps: 8,
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, "lossless-too-small");
    assert.equal(res.width, 24);
    assert.equal(res.height, 24);
    assert.equal(res.bytes, 576);
    assert.ok(res.result);
    assert.match(res.guidance, /Switch to WebP or JPEG/);
    assert.equal(res.attempts, 3);
    assert.equal(res.steps.length, 3);
    assert.deepEqual(
      res.steps.map((s) => [s.width, s.height, s.bytes]),
      [
        [1000, 500, 500000],
        [150, 75, 11250],
        [24, 24, 576],
      ]
    );
  });

  it("handles PNG encoder failures", async () => {
    const firstFail = await planTargetSize({
      targetBytes: 1000,
      format: "image/png",
      width: 100,
      height: 100,
      encode: () => null,
    });
    assert.equal(firstFail.reason, "encode-failed");

    let call = 0;
    const laterFail = await planTargetSize({
      targetBytes: 100,
      format: "image/png",
      width: 100,
      height: 100,
      encode: (args) => {
        call += 1;
        if (call === 1) return pngPixelEncoder(args);
        return null;
      },
    });
    assert.equal(laterFail.ok, false);
    assert.equal(laterFail.reason, "encode-failed");
    assert.equal(laterFail.bytes, 10000);
    assert.equal(laterFail.width, 100);
    assert.equal(laterFail.height, 100);
  });
});

/* ------------------------------------------------------------------ */
/* CRC-32                                                              */
/* ------------------------------------------------------------------ */

describe("Image Compressor — CRC-32", () => {
  it("matches standard check vectors", () => {
    assert.equal(crc32(""), 0);
    assert.equal(crc32("123456789"), 0xcbf43926);
    assert.equal(crc32("hello"), 0x3610a686);
    assert.equal(crc32(new Uint8Array(0)), 0);
  });

  it("accepts strings, Uint8Array, ArrayBuffer, and typed array views", () => {
    const bytes = new TextEncoder().encode("123456789");
    assert.equal(crc32(bytes), 0xcbf43926);
    assert.equal(crc32(bytes.buffer), 0xcbf43926);
    assert.equal(crc32(new DataView(bytes.buffer)), 0xcbf43926);

    const padded = new Uint8Array([0, 0, ...bytes, 0]);
    assert.equal(crc32(padded.subarray(2, 2 + bytes.length)), 0xcbf43926);
  });

  it("encodes strings as UTF-8 and supports seed chaining", () => {
    assert.equal(crc32("é"), crc32(new Uint8Array([0xc3, 0xa9])));
    assert.equal(crc32("世界"), crc32(new TextEncoder().encode("世界")));
    const chained = crc32("world", crc32("hello"));
    assert.equal(chained, crc32("helloworld"));
    assert.equal(crc32("b", crc32("a")), crc32("ab"));
  });

  it("throws a TypeError on unsupported input", () => {
    assert.throws(() => crc32(42), TypeError);
    assert.throws(() => crc32(null), TypeError);
    assert.throws(() => crc32({}), TypeError);
  });
});

/* ------------------------------------------------------------------ */
/* ZIP writer & reader                                                 */
/* ------------------------------------------------------------------ */

describe("Image Compressor — ZIP archive", () => {
  const fixedDate = new Date(2026, 11, 30, 12, 34, 56);

  it("converts dates to DOS time/date fields with clamping", () => {
    const { time, date } = toDosDateTime(fixedDate);
    assert.equal(time, (12 << 11) | (34 << 5) | (56 >> 1));
    assert.equal(date, ((2026 - 1980) << 9) | (12 << 5) | 30);

    const oddSeconds = toDosDateTime(new Date(2026, 11, 30, 12, 34, 57));
    assert.equal(oddSeconds.time, time);

    const old = toDosDateTime(new Date(1970, 0, 1, 0, 0, 0));
    assert.equal(old.date, (1 << 5) | 1);
    assert.equal(old.time, 0);
  });

  it("normalizes ZIP entry paths and strips traversal segments", () => {
    assert.equal(normalizeZipPath("../evil/../../x.txt"), "evil/x.txt");
    assert.equal(normalizeZipPath("C:\\Users\\me\\hero.png"), "Users/me/hero.png");
    assert.equal(normalizeZipPath("//a/./b//c.png"), "a/b/c.png");
    assert.equal(normalizeZipPath("a<b>:c.txt"), "a_b__c.txt");
    assert.equal(normalizeZipPath(".."), "");
    assert.equal(normalizeZipPath(""), "");
    assert.equal(normalizeZipPath(null), "");
    assert.equal(normalizeZipPath("résumé-图片.png"), "résumé-图片.png");
  });

  it("writes valid local headers, central directory, and EOCD records", () => {
    const entries = [
      { name: "hero-min.webp", data: new Uint8Array([1, 2, 3, 4, 5]) },
      { name: "notes.txt", data: "Hello ForgeDesk ✓" },
      { name: "empty.bin", data: new Uint8Array(0) },
    ];
    const zip = buildZip(entries, { date: fixedDate });
    assert.ok(zip instanceof Uint8Array);
    assert.ok(zip.length > 22);

    // Local file header signature at byte 0.
    assert.deepEqual(Array.from(zip.subarray(0, 4)), [0x50, 0x4b, 0x03, 0x04]);

    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const eocd = zip.length - 22;
    assert.equal(view.getUint32(eocd, true), 0x06054b50);
    assert.equal(view.getUint16(eocd + 4, true), 0);
    assert.equal(view.getUint16(eocd + 6, true), 0);
    assert.equal(view.getUint16(eocd + 8, true), 3);
    assert.equal(view.getUint16(eocd + 10, true), 3);
    assert.equal(view.getUint16(eocd + 20, true), 0);

    const cdSize = view.getUint32(eocd + 12, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    assert.equal(cdOffset + cdSize, eocd);
    assert.equal(view.getUint32(cdOffset, true), 0x02014b50);

    // Local header field checks for the first entry.
    const nameLen = view.getUint16(26, true);
    assert.equal(view.getUint32(0, true), 0x04034b50);
    assert.equal(view.getUint16(4, true), 20);
    assert.equal(view.getUint16(6, true), 0x0800);
    assert.equal(view.getUint16(8, true), 0);
    assert.equal(view.getUint32(14, true), crc32(new Uint8Array([1, 2, 3, 4, 5])));
    assert.equal(view.getUint32(18, true), 5);
    assert.equal(view.getUint32(22, true), 5);
    assert.equal(nameLen, "hero-min.webp".length);
    assert.equal(view.getUint16(28, true), 0);
    assert.deepEqual(Array.from(zip.subarray(30 + nameLen, 30 + nameLen + 5)), [1, 2, 3, 4, 5]);

    // Round-trip via the reader.
    const inspected = inspectZip(zip);
    assert.equal(inspected.entries.length, 3);
    assert.equal(inspected.totalEntries, 3);
    assert.equal(inspected.cdOffset, cdOffset);
    assert.equal(inspected.cdSize, cdSize);
    assert.equal(inspected.eocdOffset, eocd);
    assert.equal(inspected.bytes, zip.length);

    const [first, second, third] = inspected.entries;
    assert.equal(first.name, "hero-min.webp");
    assert.equal(first.method, 0);
    assert.equal(first.flags, 0x0800);
    assert.equal(first.size, 5);
    assert.equal(first.compressedSize, 5);
    assert.equal(first.crc32, crc32(new Uint8Array([1, 2, 3, 4, 5])));
    assert.deepEqual(Array.from(first.data), [1, 2, 3, 4, 5]);
    assert.equal(first.time, (12 << 11) | (34 << 5) | (56 >> 1));
    assert.equal(first.date, ((2026 - 1980) << 9) | (12 << 5) | 30);

    assert.equal(second.name, "notes.txt");
    assert.equal(new TextDecoder().decode(second.data), "Hello ForgeDesk ✓");
    assert.equal(second.crc32, crc32("Hello ForgeDesk ✓"));

    assert.equal(third.name, "empty.bin");
    assert.equal(third.size, 0);
    assert.equal(third.crc32, 0);
    assert.equal(third.data.length, 0);
  });

  it("round-trips UTF-8 names, ArrayBuffer data, and typed array views", () => {
    const zip = buildZip(
      [
        { name: "résumé-图片.png", data: "unicode-payload" },
        { name: "buffer.bin", data: new Uint8Array([9, 8, 7]).buffer },
        { name: "view.bin", data: new Int16Array([258, 515]) },
      ],
      { date: fixedDate }
    );
    const { entries } = inspectZip(zip);
    assert.equal(entries[0].name, "résumé-图片.png");
    assert.equal(entries[0].flags, 0x0800);
    assert.equal(new TextDecoder().decode(entries[0].data), "unicode-payload");
    assert.deepEqual(Array.from(entries[1].data), [9, 8, 7]);
    assert.equal(entries[2].name, "view.bin");
    assert.equal(entries[2].size, 4);
    assert.deepEqual(Array.from(entries[2].data), Array.from(new Uint8Array(new Int16Array([258, 515]).buffer)));
  });

  it("normalizes traversal paths inside archives", () => {
    const zip = buildZip([{ name: "../../etc/evil.txt", data: "x" }], { date: fixedDate });
    const { entries } = inspectZip(zip);
    assert.equal(entries[0].name, "etc/evil.txt");
    assert.ok(!entries[0].name.includes(".."));
  });

  it("rejects empty archives, invalid entries, oversized counts, and long names", () => {
    assert.throws(() => buildZip([]), /at least one entry/);
    assert.throws(() => buildZip(null), /at least one entry/);
    assert.throws(() => buildZip("nope"), /at least one entry/);
    assert.throws(() => buildZip([null]), /invalid/);
    assert.throws(() => buildZip([{ name: "", data: "x" }]), /empty or unsafe/);
    assert.throws(() => buildZip([{ name: "..", data: "x" }]), /empty or unsafe/);
    assert.throws(() => buildZip([{ name: "a.txt", data: 42 }]), /needs string/);
    assert.throws(() => buildZip([{ name: "a.txt", data: null }]), /needs string/);
    assert.throws(() => buildZip([{ name: `${"a".repeat(65536)}.txt`, data: "x" }]), /too long/);

    const tooMany = Array.from({ length: 65536 }, (_, i) => ({ name: `f${i}.txt`, data: "" }));
    assert.throws(() => buildZip(tooMany), /65,535 entry limit/);
  });

  it("detects corrupted archives and CRC mismatches", () => {
    const zip = buildZip([{ name: "hero-min.webp", data: new Uint8Array([1, 2, 3, 4, 5]) }], { date: fixedDate });
    const dataOffset = 30 + "hero-min.webp".length;

    const corruptData = zip.slice();
    corruptData[dataOffset + 1] ^= 0xff;
    assert.throws(() => inspectZip(corruptData), /CRC-32 mismatch/);

    const corruptHeader = zip.slice();
    corruptHeader[0] = 0x00;
    assert.throws(() => inspectZip(corruptHeader), /local header/);

    const corruptEocd = zip.slice();
    corruptEocd[corruptEocd.length - 22] = 0x00;
    assert.throws(() => inspectZip(corruptEocd), /end-of-central-directory/);

    assert.throws(() => inspectZip(zip.subarray(0, 10)), /too small/);
    assert.throws(() => inspectZip(new Uint8Array(64)), /end-of-central-directory/);
    assert.throws(() => inspectZip("not-bytes"), TypeError);
    assert.throws(() => inspectZip(null), TypeError);
  });

  it("stays compatible when many small entries are archived", () => {
    const entries = Array.from({ length: 40 }, (_, i) => ({ name: `shot-${i + 1}-min.webp`, data: new Uint8Array([i, i + 1, i + 2]) }));
    const zip = buildZip(entries, { date: fixedDate });
    const info = inspectZip(zip);
    assert.equal(info.entries.length, 40);
    assert.equal(info.entries[39].name, "shot-40-min.webp");
    assert.deepEqual(Array.from(info.entries[39].data), [39, 40, 41]);
    assert.equal(info.entries[39].crc32, crc32(new Uint8Array([39, 40, 41])));
  });
});

/* ------------------------------------------------------------------ */
/* CSV report                                                          */
/* ------------------------------------------------------------------ */

describe("Image Compressor — CSV report", () => {
  it("emits the documented header and escapes quotes, commas, and newlines", () => {
    const csv = buildReportCsv([
      {
        outputFile: "hero-min.webp",
        originalFile: 'He said "hi", ok.png',
        originalFormat: "PNG",
        originalBytes: 2048,
        outputFormat: "WebP",
        outputBytes: 512,
        savedBytes: 1536,
        savedPercent: 75,
        originalDimensions: "1600x1000",
        outputDimensions: "1280x800",
        quality: 80,
        targetKb: "",
        targetMet: "",
        status: "done",
      },
    ]);
    const lines = csv.split("\r\n");
    assert.equal(lines[0], REPORT_COLUMNS.map((c) => c.label).join(","));
    assert.ok(lines[0].startsWith("Output File,Original File,Original Format,Original Bytes"));
    assert.equal(lines[1], 'hero-min.webp,"He said ""hi"", ok.png",PNG,2048,WebP,512,1536,75,1600x1000,1280x800,80,,,done');
    assert.ok(csv.endsWith("\r\n"));
    assert.equal(lines.length, 3);
  });

  it("handles empty input, missing keys, and newline cells", () => {
    const headerOnly = buildReportCsv([]);
    assert.equal(headerOnly, `${REPORT_COLUMNS.map((c) => c.label).join(",")}\r\n`);
    assert.equal(buildReportCsv(null), headerOnly);

    const csv = buildReportCsv([{ outputFile: "line\nbreak.webp", originalFile: " spaced.png ", savedPercent: null }]);
    const row = csv.split("\r\n")[1];
    assert.ok(row.startsWith('"line\nbreak.webp"," spaced.png "'));
    assert.ok(row.endsWith(",,"));
  });
});
