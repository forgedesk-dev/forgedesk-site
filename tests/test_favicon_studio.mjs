import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";

import {
  ACCEPTED_UPLOAD_TYPES,
  DEFAULT_STATE,
  ICON_SPECS,
  ICO_SIZES,
  MASKABLE_SAFE_INSET_PCT,
  MASKABLE_SAFE_TOTAL_PCT,
  OPTIONAL_SIZES,
  SAMPLE_LOGOS,
  activeIconSpecs,
  buildHeadSnippet,
  buildIconPack,
  buildManifest,
  buildReadme,
  clampNumber,
  computeIconGeometry,
  computeMaskableSafePadding,
  computeMonogramFontSize,
  crc32,
  encodeIco,
  encodeZip,
  escapeHtml,
  formatBytes,
  getIconSpec,
  isPngBytes,
  isValidHexColor,
  monogramLetters,
  normalizeHexColor,
  normalizeManifestInput,
  oneLine,
  parseIco,
  parseZip,
  sanitizeDesignState,
  sanitizeFilename,
  serializeManifest,
  toUint8Array,
  validateManifestInput,
} from "../site/tools/favicon-studio/tool.js";

/* ---------------- Helpers ---------------- */

function fakePng(seed, extra = 6) {
  const bytes = new Uint8Array(8 + extra);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (let i = 8; i < bytes.length; i += 1) bytes[i] = (seed + i * 7) & 0xff;
  return bytes;
}

function fakePackPngs(includeOptional) {
  const map = new Map();
  for (const spec of activeIconSpecs(includeOptional)) map.set(spec.file, fakePng(spec.width, 6));
  return map;
}

const BASE_INPUT = {
  name: "Café ⚡ App",
  shortName: "Café",
  themeColor: "#1D4ED8",
  backgroundColor: "#FFFFFF",
  startUrl: "/app",
  display: "standalone",
};

/* ---------------- Icon specs ---------------- */

test("icon specs cover the full required PNG set, optional sizes, and ICO entries", () => {
  const required = activeIconSpecs(false);
  const all = activeIconSpecs(true);
  assert.equal(required.length, 7);
  assert.equal(all.length, 10);

  const files = required.map((s) => s.file);
  for (const file of [
    "favicon-16x16.png",
    "favicon-32x32.png",
    "favicon-48x48.png",
    "apple-touch-icon-180x180.png",
    "pwa-192x192.png",
    "pwa-512x512.png",
    "maskable-512x512.png",
  ]) {
    assert.ok(files.includes(file), `missing required icon ${file}`);
  }

  for (const size of OPTIONAL_SIZES) {
    assert.ok(all.some((s) => s.optional && s.width === size && s.file === `icon-${size}x${size}.png`));
  }
  assert.equal(all.filter((s) => s.optional).length, 3);

  assert.deepEqual(ICO_SIZES, [16, 32, 48]);
  for (const size of ICO_SIZES) {
    const spec = all.find((s) => s.width === size && s.inIco);
    assert.ok(spec, `missing ICO source ${size}`);
    assert.equal(spec.optional, false);
  }

  const maskable = getIconSpec("maskable512");
  assert.equal(maskable.width, 512);
  assert.equal(maskable.maskable, true);
  assert.equal(maskable.opaque, true);
  assert.equal(maskable.file, "maskable-512x512.png");

  const apple = getIconSpec("apple-touch-icon-180x180.png");
  assert.equal(apple.width, 180);
  assert.equal(apple.opaque, true);
  assert.equal(apple.maskable, false);
  assert.equal(getIconSpec("does-not-exist"), null);
  assert.equal(MASKABLE_SAFE_INSET_PCT * 2, MASKABLE_SAFE_TOTAL_PCT);
  assert.equal(MASKABLE_SAFE_TOTAL_PCT, 20);
  assert.ok(SAMPLE_LOGOS.length >= 4);
  assert.ok(ACCEPTED_UPLOAD_TYPES.includes("image/svg+xml"));
});

/* ---------------- Crop / padding geometry ---------------- */

test("contain geometry centers the artwork inside the padded box", () => {
  const g = computeIconGeometry({ srcW: 512, srcH: 512, size: 16, fit: "contain", paddingPct: 10 });
  assert.equal(g.padPx, 2);
  assert.equal(g.effPadPct, 10);
  assert.equal(g.boxW, 12);
  assert.equal(g.boxH, 12);
  assert.equal(g.drawW, 12);
  assert.equal(g.drawH, 12);
  assert.equal(g.drawX, 2);
  assert.equal(g.drawY, 2);
  assert.ok(Math.abs(g.scale - 12 / 512) < 1e-12);
  assert.equal(g.safeRadius, 16 * 0.4);
  assert.equal(g.safeInsetPx, 2);
});

test("contain vs cover geometry for non-square artwork", () => {
  const cover = computeIconGeometry({ srcW: 200, srcH: 100, size: 100, fit: "cover", paddingPct: 0 });
  assert.equal(cover.fit, "cover");
  assert.equal(cover.scale, 1);
  assert.equal(cover.drawW, 200);
  assert.equal(cover.drawH, 100);
  assert.equal(cover.drawX, -50);
  assert.equal(cover.drawY, 0);

  const contain = computeIconGeometry({ srcW: 200, srcH: 100, size: 100, fit: "contain" });
  assert.equal(contain.fit, "contain");
  assert.equal(contain.scale, 0.5);
  assert.equal(contain.drawW, 100);
  assert.equal(contain.drawH, 50);
  assert.equal(contain.drawX, 0);
  assert.equal(contain.drawY, 25);

  const tall = computeIconGeometry({ srcW: 100, srcH: 400, size: 100, fit: "cover" });
  assert.equal(tall.scale, 1);
  assert.equal(tall.drawW, 100);
  assert.equal(tall.drawH, 400);
  assert.equal(tall.drawX, 0);
  assert.equal(tall.drawY, -150);
});

test("zoom scales around center and offsets shift by percent of canvas", () => {
  const z = computeIconGeometry({ srcW: 100, srcH: 100, size: 100, zoom: 2 });
  assert.equal(z.drawW, 200);
  assert.equal(z.drawH, 200);
  assert.equal(z.drawX, -50);
  assert.equal(z.drawY, -50);

  const o = computeIconGeometry({ srcW: 100, srcH: 100, size: 100, offsetX: 25, offsetY: -10 });
  assert.equal(o.centerX, 75);
  assert.equal(o.centerY, 40);
  assert.equal(o.drawX, 25);
  assert.equal(o.drawY, -10);
});

test("maskable icons always reserve the 20% total safe padding (10% per side)", () => {
  assert.equal(computeMaskableSafePadding(0), 10);
  assert.equal(computeMaskableSafePadding(4), 10);
  assert.equal(computeMaskableSafePadding(25), 25);
  assert.equal(computeMaskableSafePadding(99), 45);
  assert.equal(computeMaskableSafePadding(-5), 10);
  assert.equal(computeMaskableSafePadding("abc"), 10);

  const m0 = computeIconGeometry({ srcW: 512, srcH: 512, size: 512, paddingPct: 0, maskable: true });
  assert.equal(m0.effPadPct, 10);
  assert.equal(m0.padPx, 51);
  assert.equal(m0.boxW, 410);
  assert.equal(m0.drawW, 410);
  assert.equal(m0.drawX, 51);
  assert.ok(Math.abs(m0.safeRadius - 204.8) < 1e-9);

  const m25 = computeIconGeometry({ srcW: 512, srcH: 512, size: 512, paddingPct: 25, maskable: true });
  assert.equal(m25.effPadPct, 25);
  assert.equal(m25.padPx, 128);
  assert.equal(m25.boxW, 256);

  const plain = computeIconGeometry({ srcW: 512, srcH: 512, size: 512, paddingPct: 0 });
  assert.equal(plain.padPx, 0);
  assert.equal(plain.boxW, 512);
  assert.equal(plain.safeInsetPx, 51);
});

test("geometry clamps hostile numeric input and unknown fit modes", () => {
  const g = computeIconGeometry({
    srcW: 100,
    srcH: 100,
    size: 100,
    paddingPct: 99,
    zoom: 9,
    offsetX: 200,
    offsetY: -200,
    fit: "stretch",
  });
  assert.equal(g.fit, "contain");
  assert.equal(g.effPadPct, 45);
  assert.equal(g.padPx, 45);
  assert.equal(g.boxW, 10);
  assert.equal(g.scale, 0.4);
  assert.equal(g.drawW, 40);
  assert.equal(g.centerX, 100);
  assert.equal(g.centerY, 0);
  assert.equal(g.drawX, 80);
  assert.equal(g.drawY, -20);

  const bad = computeIconGeometry({ srcW: "oops", srcH: NaN, size: "x", paddingPct: "no", zoom: 0.01 });
  assert.equal(bad.size, 512);
  assert.equal(bad.scale, 512 * 0.25);
  assert.equal(bad.padPx, 0);
  assert.equal(bad.boxW, 512);
  assert.equal(clampNumber(undefined, 0, 10, 7), 7);
  assert.equal(clampNumber(Infinity, 0, 10, 3), 3);
  assert.equal(clampNumber("42", 0, 10, 0), 10);
});

/* ---------------- Monogram helpers ---------------- */

test("monogram initials are trimmed, capped at three code points, and uppercased", () => {
  assert.equal(monogramLetters(" ab "), "AB");
  assert.equal(monogramLetters("abcdef"), "ABC");
  assert.equal(monogramLetters("a😀b"), "A😀B");
  assert.equal(monogramLetters(""), "");
  assert.equal(monogramLetters(null), "");
});

test("monogram font size scales down as initials get longer and symbols win over initials", () => {
  assert.equal(computeMonogramFontSize({ initials: "A", size: 1000 }), 540);
  assert.equal(computeMonogramFontSize({ initials: "AB", size: 1000 }), 420);
  assert.equal(computeMonogramFontSize({ initials: "ABC", size: 1000 }), 320);
  assert.equal(computeMonogramFontSize({ initials: "", size: 1000 }), 300);
  assert.equal(computeMonogramFontSize({ initials: "AB", symbol: "bolt", size: 1000 }), 440);
  assert.equal(computeMonogramFontSize({ initials: "AB", symbol: "none", size: 1000 }), 420);
  assert.equal(computeMonogramFontSize({ initials: "A", size: 16 }), 9);
  assert.equal(computeMonogramFontSize({ initials: "A", size: 99999 }), Math.round(4096 * 0.54));
});

/* ---------------- Filename sanitization ---------------- */

test("sanitizeFilename strips traversal, reserved characters, and Windows device names", () => {
  assert.equal(sanitizeFilename("../../etc/passwd"), "etc-passwd");
  assert.equal(sanitizeFilename("..\\..\\windows\\system32"), "windows-system32");
  assert.equal(sanitizeFilename("My  App: v2?"), "my-app-v2");
  assert.equal(sanitizeFilename("  Forge  Studio!!  "), "forge-studio");
  assert.equal(sanitizeFilename("CON"), "app-con");
  assert.equal(sanitizeFilename("com1"), "app-com1");
  assert.equal(sanitizeFilename("LPT9"), "app-lpt9");
  assert.equal(sanitizeFilename("..."), "app");
  assert.equal(sanitizeFilename(""), "app");
  assert.equal(sanitizeFilename(null), "app");
  assert.equal(sanitizeFilename("   ", "My Fallback!"), "my-fallback");
  assert.equal(sanitizeFilename("Café ☕ App"), "café-app");
  assert.equal(sanitizeFilename("a".repeat(100)).length, 60);
  assert.equal(sanitizeFilename("bad<>:\"/\\|?*name"), "bad-name");
  assert.equal(sanitizeFilename("trailing---"), "trailing");
  assert.ok(!sanitizeFilename("<script>name</script>").includes("<"));
  assert.equal(sanitizeFilename("x".repeat(59) + " y"), "x".repeat(59));
});

/* ---------------- Text, color & byte helpers ---------------- */

test("escapeHtml neutralizes all five HTML-significant characters", () => {
  assert.equal(escapeHtml(`<img src=x onerror="boom('1')"> & more`), "&lt;img src=x onerror=&quot;boom(&#39;1&#39;)&quot;&gt; &amp; more");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(0), "0");
  assert.equal(escapeHtml("plain"), "plain");
});

test("oneLine collapses control characters and whitespace", () => {
  assert.equal(oneLine("Acme\nCorp\tLtd"), "Acme Corp Ltd");
  assert.equal(oneLine("  spaced   out  "), "spaced out");
  assert.equal(oneLine("null\u0000byte"), "null byte");
  assert.equal(oneLine(null), "");
});

test("hex color parsing accepts 3/6 digits and normalizes to lowercase 6-digit", () => {
  assert.equal(normalizeHexColor("#ABC"), "#aabbcc");
  assert.equal(normalizeHexColor("1D4ED8"), "#1d4ed8");
  assert.equal(normalizeHexColor("  #FfFfFf  "), "#ffffff");
  assert.equal(normalizeHexColor("blue", "#123456"), "#123456");
  assert.equal(normalizeHexColor("", "bogus"), "#000000");
  assert.equal(normalizeHexColor(null), "#000000");
  assert.equal(isValidHexColor("#abc"), true);
  assert.equal(isValidHexColor("AABBCC"), true);
  assert.equal(isValidHexColor("#abcd"), false);
  assert.equal(isValidHexColor("rgb(0,0,0)"), false);
  assert.equal(isValidHexColor(null), false);
});

test("formatBytes renders tabular byte sizes deterministically", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1023), "1023 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(102400), "100 KB");
  assert.equal(formatBytes(1048576), "1.0 MB");
  assert.equal(formatBytes(1572864), "1.5 MB");
  assert.equal(formatBytes(-1), "—");
  assert.equal(formatBytes(NaN), "—");
});

/* ---------------- Manifest builder & validator ---------------- */

test("buildManifest produces a valid, complete PWA manifest", () => {
  const manifest = buildManifest(BASE_INPUT, { includeOptional: true });
  assert.equal(manifest.name, "Café ⚡ App");
  assert.equal(manifest.short_name, "Café");
  assert.equal(manifest.start_url, "/app");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#1d4ed8");
  assert.equal(manifest.background_color, "#ffffff");
  assert.equal(manifest.icons.length, 6);
  assert.deepEqual(manifest.icons.map((i) => i.src), [
    "pwa-192x192.png",
    "pwa-512x512.png",
    "maskable-512x512.png",
    "icon-96x96.png",
    "icon-144x144.png",
    "icon-384x384.png",
  ]);
  assert.deepEqual(manifest.icons.map((i) => i.purpose), ["any", "any", "maskable", "any", "any", "any"]);
  assert.deepEqual(manifest.icons.map((i) => i.sizes), ["192x192", "512x512", "512x512", "96x96", "144x144", "384x384"]);
  assert.ok(manifest.icons.every((i) => i.type === "image/png"));

  const lite = buildManifest(BASE_INPUT, { includeOptional: false });
  assert.equal(lite.icons.length, 3);
  assert.deepEqual(lite.icons.map((i) => i.src), ["pwa-192x192.png", "pwa-512x512.png", "maskable-512x512.png"]);

  const sub = buildManifest(BASE_INPUT, { includeOptional: false, basePath: "/assets/icons" });
  assert.equal(sub.icons[0].src, "/assets/icons/pwa-192x192.png");

  const text = serializeManifest(BASE_INPUT, { includeOptional: true });
  const reparsed = JSON.parse(text);
  assert.deepEqual(reparsed, manifest);
  assert.ok(text.endsWith("\n"));
  assert.ok(text.includes('\n  "short_name": "Café",'));
});

test("validateManifestInput accepts valid input, expands short hex, and emits quality warnings", () => {
  const ok = validateManifestInput({
    name: "Acme",
    shortName: "Acme",
    themeColor: "#ABC",
    backgroundColor: "ffffff",
    startUrl: "/app",
    display: "standalone",
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.warnings, []);
  assert.equal(ok.normalized.themeColor, "#aabbcc");
  assert.equal(ok.normalized.backgroundColor, "#ffffff");

  const warn = validateManifestInput({
    name: "A".repeat(40),
    shortName: "A Very Long Short Name",
    themeColor: "#000000",
    backgroundColor: "#ffffff",
    startUrl: "app/dashboard",
    display: "minimal-ui",
  });
  assert.equal(warn.ok, true);
  assert.equal(warn.errors.length, 0);
  const fields = warn.warnings.map((w) => w.field).sort();
  assert.deepEqual(fields, ["name", "shortName", "startUrl"]);

  for (const mode of ["standalone", "fullscreen", "minimal-ui", "browser"]) {
    assert.equal(validateManifestInput({ ...BASE_INPUT, display: mode }).ok, true);
  }
});

test("validateManifestInput rejects missing fields, bad colors, bad display, and unsafe URLs", () => {
  const empty = validateManifestInput({ name: "  ", shortName: "", themeColor: "blue", backgroundColor: "#12", startUrl: "", display: "kiosk" });
  assert.equal(empty.ok, false);
  assert.deepEqual(empty.errors.map((e) => e.field).sort(), ["backgroundColor", "display", "name", "shortName", "startUrl", "themeColor"]);

  for (const badUrl of ["javascript:steal()", "JavaScript:steal()", "java\nscript:steal()", "data:text/html,<b>x</b>", "vbscript:msgbox", "file:///etc/passwd", "https://example.com/a b", "https://example.com/\"x", "<script>x</script>"]) {
    const res = validateManifestInput({ ...BASE_INPUT, startUrl: badUrl });
    assert.equal(res.ok, false, `expected rejection for ${JSON.stringify(badUrl)}`);
    assert.ok(res.errors.some((e) => e.field === "startUrl"));
  }

  const relative = validateManifestInput({ ...BASE_INPUT, startUrl: "dashboard" });
  assert.equal(relative.ok, true);
  assert.ok(relative.warnings.some((w) => w.field === "startUrl"));

  for (const goodUrl of ["/", "/app", "./app", "https://example.com/app", "http://localhost:3000/"]) {
    assert.equal(validateManifestInput({ ...BASE_INPUT, startUrl: goodUrl }).ok, true, `expected valid URL ${goodUrl}`);
  }
});

test("normalizeManifestInput falls back safely for every invalid field", () => {
  const n = normalizeManifestInput({
    name: "   ",
    shortName: "",
    themeColor: "nope",
    backgroundColor: "#12345",
    startUrl: "javascript:steal()",
    display: "weird",
  });
  assert.equal(n.name, "My App");
  assert.equal(n.shortName, "My App");
  assert.equal(n.themeColor, "#1d4ed8");
  assert.equal(n.backgroundColor, "#ffffff");
  assert.equal(n.startUrl, "/");
  assert.equal(n.display, "standalone");

  const derived = normalizeManifestInput({ name: "Supercalifragilistic Brand", shortName: "" });
  assert.equal(derived.shortName, "Supercalifra");
  assert.equal(derived.shortName.length, 12);

  const kept = normalizeManifestInput({ name: "Acme", shortName: "A Very Long Short Name", startUrl: "/go", display: "fullscreen" });
  assert.equal(kept.shortName, "A Very Long Short Name");
  assert.equal(kept.startUrl, "/go");
  assert.equal(kept.display, "fullscreen");

  const safe = normalizeManifestInput({ ...BASE_INPUT, startUrl: "data:text/html,oops" });
  assert.equal(safe.startUrl, "/");
  const serialized = serializeManifest({ ...BASE_INPUT, startUrl: "data:text/html,oops" });
  assert.equal(JSON.parse(serialized).start_url, "/");
});

test("default state manifest passes validation", () => {
  const res = validateManifestInput(DEFAULT_STATE.manifest);
  assert.equal(res.ok, true);
  assert.deepEqual(res.errors, []);
});

/* ---------------- HTML head snippet ---------------- */

test("buildHeadSnippet emits complete icon, manifest, and meta tags", () => {
  const html = buildHeadSnippet(BASE_INPUT);
  assert.ok(html.includes('<link rel="icon" href="/favicon.ico" sizes="any" />'));
  assert.ok(html.includes('<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />'));
  assert.ok(html.includes('<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />'));
  assert.ok(html.includes('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-180x180.png" />'));
  assert.ok(html.includes('<link rel="manifest" href="/manifest.webmanifest" />'));
  assert.ok(html.includes('<meta name="theme-color" content="#1d4ed8" />'));
  assert.ok(html.includes('<meta name="application-name" content="Café ⚡ App" />'));
  assert.ok(html.includes('<meta name="apple-mobile-web-app-title" content="Café ⚡ App" />'));
  assert.equal((html.match(/<link /g) || []).length, 5);
  assert.equal((html.match(/<meta /g) || []).length, 3);

  const sub = buildHeadSnippet(BASE_INPUT, { basePath: "/sub" });
  assert.ok(sub.includes('href="/sub/favicon.ico"'));
  assert.ok(sub.includes('href="/sub/manifest.webmanifest"'));

  const relative = buildHeadSnippet(BASE_INPUT, { basePath: "" });
  assert.ok(relative.includes('href="favicon.ico"'));
  assert.ok(relative.includes('href="manifest.webmanifest"'));
});

test("buildHeadSnippet escapes hostile app names and base paths (XSS safe)", () => {
  const hostileName = `"><img src=x onerror=boom()><script>window.x=1</script>`;
  const html = buildHeadSnippet({ ...BASE_INPUT, name: hostileName });
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;img src=x onerror=boom()&gt;"));
  assert.ok(html.includes("&lt;script&gt;window.x=1&lt;/script&gt;"));
  assert.ok(html.includes('content="&quot;&gt;&lt;img'));
  assert.equal((html.match(/<link /g) || []).length, 5);
  assert.equal((html.match(/<meta /g) || []).length, 3);
  assert.equal((html.match(/<script/g) || []).length, 0);

  const quoted = buildHeadSnippet({ ...BASE_INPUT, name: "O'Reilly <b>Studio</b>" });
  assert.ok(quoted.includes("O&#39;Reilly &lt;b&gt;Studio&lt;/b&gt;"));
  assert.ok(!quoted.includes("<b>"));

  const hostileBase = buildHeadSnippet(BASE_INPUT, { basePath: `/x"><script>window.y=1</script>` });
  assert.ok(!hostileBase.includes("<script>"));
  assert.ok(hostileBase.includes("&lt;script&gt;"));
});

/* ---------------- README ---------------- */

test("buildReadme includes steps, platform notes, and the complete active file list", () => {
  const readme = buildReadme(BASE_INPUT, { includeOptional: true });
  for (const needle of [
    "Café ⚡ App — Favicon & PWA Icon Pack",
    "Install steps",
    "head-snippet.html",
    "manifest.webmanifest",
    "favicon.ico",
    "favicon-16x16.png",
    "maskable-512x512.png",
    "icon-384x384.png",
    "20% total",
    "purpose \"any\"",
  ]) {
    assert.ok(readme.includes(needle), `README missing: ${needle}`);
  }

  const lite = buildReadme(BASE_INPUT, { includeOptional: false });
  assert.ok(!lite.includes("icon-96x96.png"));
  assert.ok(!lite.includes("icon-144x144.png"));
  assert.ok(!lite.includes("icon-384x384.png"));
  assert.ok(lite.includes("apple-touch-icon-180x180.png"));

  const custom = buildReadme(BASE_INPUT, { files: ["alpha.png", "beta.txt"] });
  assert.ok(custom.includes("  - alpha.png"));
  assert.ok(custom.includes("  - beta.txt"));
});

test("buildReadme collapses newlines and control characters in the app name", () => {
  const readme = buildReadme({ ...BASE_INPUT, name: "Acme\nCorp\u0000Ltd" });
  assert.ok(readme.includes("App name: Acme Corp Ltd"));
  assert.ok(!readme.includes("Acme\nCorp"));
});

/* ---------------- ICO container ---------------- */

test("encodeIco writes a real ICONDIR + ICONDIRENTRY table with embedded PNG payloads", () => {
  const png16 = fakePng(16, 5);
  const png32 = fakePng(32, 9);
  const png48 = fakePng(48, 13);
  const ico = encodeIco([
    { size: 48, png: png48 },
    { size: 16, png: png16 },
    { size: 32, png: png32 },
  ]);
  const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);

  assert.equal(ico.length, 6 + 16 * 3 + png16.length + png32.length + png48.length);
  assert.equal(view.getUint16(0, true), 0);
  assert.equal(view.getUint16(2, true), 1);
  assert.equal(view.getUint16(4, true), 3);

  const payloads = [png16, png32, png48];
  const offsets = [54, 54 + png16.length, 54 + png16.length + png32.length];
  [16, 32, 48].forEach((size, i) => {
    const base = 6 + i * 16;
    assert.equal(ico[base], size);
    assert.equal(ico[base + 1], size);
    assert.equal(ico[base + 2], 0);
    assert.equal(ico[base + 3], 0);
    assert.equal(view.getUint16(base + 4, true), 1);
    assert.equal(view.getUint16(base + 6, true), 32);
    assert.equal(view.getUint32(base + 8, true), payloads[i].length);
    assert.equal(view.getUint32(base + 12, true), offsets[i]);
    const slice = ico.slice(offsets[i], offsets[i] + payloads[i].length);
    assert.deepEqual([...slice], [...payloads[i]]);
    assert.ok(isPngBytes(slice.slice(0, 8)));
  });
  assert.equal(offsets[2] + png48.length, ico.length);

  const parsed = parseIco(ico);
  assert.equal(parsed.reserved, 0);
  assert.equal(parsed.type, 1);
  assert.equal(parsed.count, 3);
  assert.deepEqual(parsed.entries.map((e) => e.width), [16, 32, 48]);
  assert.deepEqual(parsed.entries.map((e) => e.height), [16, 32, 48]);
  assert.deepEqual(parsed.entries.map((e) => e.planes), [1, 1, 1]);
  assert.deepEqual(parsed.entries.map((e) => e.bitCount), [32, 32, 32]);
  assert.deepEqual(parsed.entries.map((e) => e.imageOffset), offsets);
  assert.ok(parsed.entries.every((e) => e.isPng));
  assert.deepEqual([...parsed.entries[1].image], [...png32]);
  assert.equal(parsed.entries[0].bytesInRes, png16.length);
});

test("encodeIco encodes 256px entries as zero bytes per the ICO spec", () => {
  const ico = encodeIco([{ size: 256, png: fakePng(256, 3) }]);
  const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);
  assert.equal(ico[6], 0);
  assert.equal(ico[7], 0);
  assert.equal(view.getUint16(4, true), 1);
  const parsed = parseIco(ico);
  assert.equal(parsed.entries[0].width, 256);
  assert.equal(parsed.entries[0].height, 256);
  assert.equal(parsed.entries[0].imageOffset, 22);
});

test("encodeIco and parseIco reject malformed containers", () => {
  const png = fakePng(16);
  assert.throws(() => encodeIco([]), /at least one image/);
  assert.throws(() => encodeIco(null), /at least one image/);
  assert.throws(() => encodeIco([{ size: 0, png }]), /Invalid ICO entry size/);
  assert.throws(() => encodeIco([{ size: 257, png }]), /Invalid ICO entry size/);
  assert.throws(() => encodeIco([{ size: 16.5, png }]), /Invalid ICO entry size/);
  assert.throws(() => encodeIco([{ size: 16, png: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) }]), /must be a PNG image/);
  assert.throws(() => parseIco(new Uint8Array([0, 0, 1, 0])), /too short/);
  assert.throws(() => parseIco(new Uint8Array([0, 0, 2, 0, 0, 0])), /Not a valid ICO container/);
  const truncated = new Uint8Array(6 + 16);
  const tview = new DataView(truncated.buffer);
  truncated[2] = 1;
  truncated[4] = 1;
  tview.setUint32(6 + 8, 100, true);
  tview.setUint32(6 + 12, 22, true);
  assert.throws(() => parseIco(truncated), /outside the file/);
});

/* ---------------- CRC32 & ZIP ---------------- */

test("crc32 matches the standard check vector and Node zlib", () => {
  assert.equal(crc32("123456789"), 0xcbf43926);
  assert.equal(crc32(""), 0);
  assert.equal(crc32(new Uint8Array([0, 1, 2, 3, 255])), 0x7b35f858);
  if (typeof zlib.crc32 === "function") {
    for (const sample of ["", "hello", "ForgeDesk ⚡", "x".repeat(5000), "line1\nline2\n"]) {
      assert.equal(crc32(sample), zlib.crc32(Buffer.from(sample, "utf8")) >>> 0);
    }
  }
});

test("encodeZip writes stored entries, central directory, and EOCD with correct offsets", () => {
  const date = new Date(Date.UTC(2026, 11, 30, 12, 34, 56));
  const entries = [
    { name: "favicon.ico", data: new Uint8Array([1, 2, 3, 4, 5]) },
    { name: "manifest.webmanifest", data: '{"name":"Café ⚡"}\n' },
    { name: "empty.txt", data: "" },
    { name: "nested/notes.txt", data: new Uint8Array(70000).fill(65) },
  ];
  const zip = encodeZip(entries, { date });
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

  // First local file header
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint16(4, true), 20);
  assert.equal(view.getUint16(6, true), 0x0800);
  assert.equal(view.getUint16(8, true), 0);
  assert.equal(view.getUint16(10, true), 25692);
  assert.equal(view.getUint16(12, true), 23966);
  assert.equal(view.getUint32(14, true), crc32(entries[0].data));
  assert.equal(view.getUint32(18, true), 5);
  assert.equal(view.getUint32(22, true), 5);
  assert.equal(view.getUint16(26, true), "favicon.ico".length);
  assert.equal(view.getUint16(28, true), 0);
  assert.equal(new TextDecoder().decode(zip.slice(30, 41)), "favicon.ico");
  assert.deepEqual([...zip.slice(41, 46)], [1, 2, 3, 4, 5]);

  const parsed = parseZip(zip);
  assert.equal(parsed.totalEntries, 4);
  assert.deepEqual(parsed.entries.map((e) => e.name), ["favicon.ico", "manifest.webmanifest", "empty.txt", "nested/notes.txt"]);
  assert.deepEqual([...parsed.entries[0].data], [1, 2, 3, 4, 5]);
  assert.equal(new TextDecoder().decode(parsed.entries[1].data), '{"name":"Café ⚡"}\n');
  assert.equal(parsed.entries[2].data.length, 0);
  assert.equal(parsed.entries[3].data.length, 70000);
  for (const e of parsed.entries) {
    assert.equal(e.method, 0);
    assert.equal(e.flags, 0x0800);
    assert.equal(e.crc, crc32(e.data));
    assert.equal(e.compSize, e.data.length);
    assert.equal(e.uncompSize, e.data.length);
    assert.equal(e.time, 25692);
    assert.equal(e.date, 23966);
    assert.equal(view.getUint32(e.localOffset, true), 0x04034b50);
  }

  const eocd = zip.length - 22;
  assert.equal(view.getUint32(eocd, true), 0x06054b50);
  assert.equal(view.getUint16(eocd + 4, true), 0);
  assert.equal(view.getUint16(eocd + 6, true), 0);
  assert.equal(view.getUint16(eocd + 8, true), 4);
  assert.equal(view.getUint16(eocd + 10, true), 4);
  assert.equal(view.getUint32(eocd + 12, true), parsed.cdSize);
  assert.equal(view.getUint32(eocd + 16, true), parsed.cdOffset);
  assert.equal(view.getUint16(eocd + 20, true), 0);
  assert.equal(parsed.cdOffset + parsed.cdSize, eocd);
  assert.equal(view.getUint32(parsed.cdOffset, true), 0x02014b50);

  // Central directory sizes add up to cdSize
  let cdWalk = parsed.cdOffset;
  for (const e of parsed.entries) {
    const nameLen = view.getUint16(cdWalk + 28, true);
    assert.equal(view.getUint32(cdWalk + 16, true), e.crc);
    assert.equal(view.getUint32(cdWalk + 42, true), e.localOffset);
    cdWalk += 46 + nameLen;
  }
  assert.equal(cdWalk, eocd);
});

test("encodeZip handles an empty archive and normalizes leading slashes", () => {
  const empty = encodeZip([]);
  assert.equal(empty.length, 22);
  const view = new DataView(empty.buffer, empty.byteOffset, empty.byteLength);
  assert.equal(view.getUint32(0, true), 0x06054b50);
  const parsed = parseZip(empty);
  assert.equal(parsed.totalEntries, 0);
  assert.deepEqual(parsed.entries, []);

  const abs = parseZip(encodeZip([{ name: "/root.txt", data: "ok" }]));
  assert.equal(abs.entries[0].name, "root.txt");

  const backslash = parseZip(encodeZip([{ name: "dir\\file.txt", data: "ok" }]));
  assert.equal(backslash.entries[0].name, "dir/file.txt");

  const emptyData = parseZip(encodeZip([{ name: "blank.bin" }]));
  assert.equal(emptyData.entries[0].data.length, 0);
  assert.equal(emptyData.entries[0].crc, 0);
});

test("encodeZip and parseZip reject malformed archives", () => {
  assert.throws(() => encodeZip("nope"), /must be an array/);
  assert.throws(() => encodeZip([{ name: "../evil.txt", data: "x" }]), /Invalid ZIP entry name/);
  assert.throws(() => encodeZip([{ name: "a/../b.txt", data: "x" }]), /Invalid ZIP entry name/);
  assert.throws(() => encodeZip([{ name: "", data: "x" }]), /Invalid ZIP entry name/);
  assert.throws(() => parseZip(new Uint8Array(10)), /too short/);
  assert.throws(() => parseZip(new Uint8Array(40)), /end-of-central-directory/);

  const zip = encodeZip([{ name: "a.txt", data: "hello" }]);
  const corrupted = zip.slice();
  corrupted[0] = 0x00;
  assert.throws(() => parseZip(corrupted), /Invalid local file header/);
});

/* ---------------- Icon pack assembly ---------------- */

test("buildIconPack assembles PNGs, real ICO, manifest, head snippet, and README into a valid ZIP", () => {
  const pack = buildIconPack({ pngByFile: fakePackPngs(true), input: BASE_INPUT, includeOptional: true });
  const names = pack.files.map((f) => f.name);
  assert.equal(names[0], "favicon.ico");
  assert.equal(names.length, 1 + 10 + 3);
  for (const spec of ICON_SPECS) assert.ok(names.includes(spec.file), `pack missing ${spec.file}`);
  assert.deepEqual(names.slice(-3), ["manifest.webmanifest", "head-snippet.html", "README.txt"]);

  const zip = encodeZip(pack.files, { date: new Date(Date.UTC(2026, 0, 2, 3, 4, 6)) });
  const parsed = parseZip(zip);
  assert.equal(parsed.totalEntries, 14);
  const byName = new Map(parsed.entries.map((e) => [e.name, e]));
  for (const entry of parsed.entries) assert.equal(entry.crc, crc32(entry.data));

  const ico = parseIco(byName.get("favicon.ico").data);
  assert.equal(ico.count, 3);
  assert.deepEqual(ico.entries.map((e) => e.width), [16, 32, 48]);
  assert.ok(ico.entries.every((e) => e.isPng));
  assert.deepEqual([...ico.entries[0].image], [...fakePng(16, 6)]);

  const manifest = JSON.parse(new TextDecoder().decode(byName.get("manifest.webmanifest").data));
  assert.equal(manifest.name, "Café ⚡ App");
  assert.equal(manifest.short_name, "Café");
  assert.equal(manifest.theme_color, "#1d4ed8");
  assert.equal(manifest.background_color, "#ffffff");
  assert.equal(manifest.start_url, "/app");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.icons.length, 6);
  assert.equal(manifest.icons.filter((i) => i.purpose === "maskable").length, 1);
  assert.deepEqual(manifest.icons.find((i) => i.purpose === "maskable"), {
    src: "maskable-512x512.png",
    sizes: "512x512",
    type: "image/png",
    purpose: "maskable",
  });

  const head = new TextDecoder().decode(byName.get("head-snippet.html").data);
  assert.ok(head.includes('href="/favicon.ico"'));
  assert.ok(head.includes("Café ⚡ App"));
  assert.ok(head.includes('name="theme-color" content="#1d4ed8"'));

  const readme = new TextDecoder().decode(byName.get("README.txt").data);
  assert.ok(readme.includes("Café ⚡ App — Favicon & PWA Icon Pack"));
  assert.ok(readme.includes("  - favicon.ico"));
  assert.ok(readme.includes("  - icon-384x384.png"));
  assert.ok(readme.includes("  - README.txt"));
});

test("buildIconPack excludes optional sizes when disabled and preserves manifest consistency", () => {
  const pack = buildIconPack({ pngByFile: fakePackPngs(false), input: BASE_INPUT, includeOptional: false });
  const names = pack.files.map((f) => f.name);
  assert.equal(names.length, 1 + 7 + 3);
  assert.ok(!names.includes("icon-96x96.png"));
  assert.ok(!names.includes("icon-144x144.png"));
  assert.ok(!names.includes("icon-384x384.png"));

  const parsed = parseZip(encodeZip(pack.files));
  const byName = new Map(parsed.entries.map((e) => [e.name, e]));
  const manifest = JSON.parse(new TextDecoder().decode(byName.get("manifest.webmanifest").data));
  assert.equal(manifest.icons.length, 3);
  assert.deepEqual(manifest.icons.map((i) => i.src), ["pwa-192x192.png", "pwa-512x512.png", "maskable-512x512.png"]);
  const readme = new TextDecoder().decode(byName.get("README.txt").data);
  assert.ok(!readme.includes("icon-96x96.png"));
  assert.ok(!readme.includes("icon-384x384.png"));
});

test("buildIconPack accepts prebuilt ICO bytes and reports missing PNG inputs", () => {
  const pngs = fakePackPngs(false);
  const prebuilt = encodeIco(ICO_SIZES.map((size) => ({ size, png: pngs.get(`favicon-${size}x${size}.png`) })));
  const pack = buildIconPack({ pngByFile: pngs, icoBytes: prebuilt, input: BASE_INPUT, includeOptional: false });
  const icoEntry = pack.files.find((f) => f.name === "favicon.ico");
  assert.deepEqual([...icoEntry.data], [...prebuilt]);

  const missingIco = fakePackPngs(false);
  missingIco.delete("favicon-48x48.png");
  assert.throws(() => buildIconPack({ pngByFile: missingIco, input: BASE_INPUT, includeOptional: false }), /Missing 48x48 PNG/);

  const missingPng = fakePackPngs(false);
  missingPng.delete("pwa-512x512.png");
  assert.throws(() => buildIconPack({ pngByFile: missingPng, input: BASE_INPUT, includeOptional: false }), /Missing PNG data for pwa-512x512\.png/);

  const plainObject = {};
  for (const [k, v] of fakePackPngs(false)) plainObject[k] = v;
  const fromObject = buildIconPack({ pngByFile: plainObject, input: BASE_INPUT, includeOptional: false });
  assert.equal(fromObject.files.length, 11);
});

/* ---------------- State sanitizer & binary helpers ---------------- */

test("sanitizeDesignState clamps numbers, repairs enums, and normalizes colors", () => {
  const s = sanitizeDesignState({
    sourceMode: "weird",
    sampleIndex: 99,
    monogram: { initials: "ABCDE", weight: 123, shape: "hex", font: "comic", fg: "red", bg: "#ABC", gradient: "yes", gradEnd: "oops" },
    transform: { fit: "stretch", padding: 99, radius: -5, zoom: 9, offsetX: -999, offsetY: "abc", bgColor: "oops", transparent: 0 },
    manifest: { name: 42, shortName: null, themeColor: "blue", backgroundColor: " #FFF ", startUrl: 7, display: "kiosk" },
    guide: 0,
    includeOptional: 0,
  });
  assert.equal(s.sourceMode, "sample");
  assert.equal(s.sampleIndex, SAMPLE_LOGOS.length - 1);
  assert.equal(s.monogram.initials, "ABC");
  assert.equal(s.monogram.weight, 800);
  assert.equal(s.monogram.shape, "rounded");
  assert.equal(s.monogram.font, "sans");
  assert.equal(s.monogram.fg, "#ffffff");
  assert.equal(s.monogram.bg, "#aabbcc");
  assert.equal(s.monogram.gradient, true);
  assert.equal(s.monogram.gradEnd, "#1e3a8a");
  assert.equal(s.transform.fit, "contain");
  assert.equal(s.transform.padding, 45);
  assert.equal(s.transform.radius, 0);
  assert.equal(s.transform.zoom, 3);
  assert.equal(s.transform.offsetX, -50);
  assert.equal(s.transform.offsetY, 0);
  assert.equal(s.transform.bgColor, "#0f172a");
  assert.equal(s.transform.transparent, false);
  assert.equal(s.manifest.name, "Forge App");
  assert.equal(s.manifest.shortName, "Forge");
  assert.equal(s.manifest.themeColor, "blue");
  assert.equal(s.manifest.backgroundColor, "#FFF");
  assert.equal(s.manifest.startUrl, "/");
  assert.equal(s.manifest.display, "standalone");
  assert.equal(s.guide, false);
  assert.equal(s.includeOptional, false);

  assert.deepEqual(sanitizeDesignState(null), DEFAULT_STATE);
  assert.deepEqual(sanitizeDesignState({}), DEFAULT_STATE);
  assert.deepEqual(sanitizeDesignState(DEFAULT_STATE), DEFAULT_STATE);

  const preserved = sanitizeDesignState({
    sourceMode: "monogram",
    sampleIndex: 2,
    monogram: { initials: "z", symbol: "bolt", weight: 500, shape: "circle", font: "mono", fg: "#111", bg: "#222", gradient: true, gradEnd: "#333" },
    transform: { fit: "cover", padding: 12, radius: 30, zoom: 1.5, offsetX: 10, offsetY: -10, bgColor: "#444", transparent: false },
    manifest: { name: "Keep", shortName: "Keep", themeColor: "#555", backgroundColor: "#666", startUrl: "/x", display: "browser" },
  });
  assert.equal(preserved.sourceMode, "monogram");
  assert.equal(preserved.sampleIndex, 2);
  assert.equal(preserved.monogram.symbol, "bolt");
  assert.equal(preserved.monogram.weight, 500);
  assert.equal(preserved.monogram.shape, "circle");
  assert.equal(preserved.monogram.font, "mono");
  assert.equal(preserved.monogram.fg, "#111111");
  assert.equal(preserved.transform.fit, "cover");
  assert.equal(preserved.transform.padding, 12);
  assert.equal(preserved.transform.radius, 30);
  assert.equal(preserved.transform.zoom, 1.5);
  assert.equal(preserved.manifest.display, "browser");
});

test("binary helpers convert strings, arrays, buffers, and detect PNG signatures", () => {
  assert.deepEqual([...toUint8Array("AB")], [65, 66]);
  assert.deepEqual([...toUint8Array([1, 2, 3])], [1, 2, 3]);
  assert.deepEqual([...toUint8Array(new Uint8Array([9, 8]).buffer)], [9, 8]);
  const view = new DataView(new Uint8Array([0, 7, 6, 5]).buffer, 1, 2);
  assert.deepEqual([...toUint8Array(view)], [7, 6]);
  assert.throws(() => toUint8Array(12345), /Unsupported binary input/);

  assert.equal(isPngBytes(fakePng(1)), true);
  assert.equal(isPngBytes(new Uint8Array([0x89, 0x50, 0x4e])), false);
  assert.equal(isPngBytes(new TextEncoder().encode("not a png at all")), false);
});
