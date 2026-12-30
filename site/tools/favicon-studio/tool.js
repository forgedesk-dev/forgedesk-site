// Pure Favicon Studio engine: icon specs, crop/padding geometry, real multi-resolution
// ICO container encoder/parser, ZIP writer/parser (CRC32 + stored entries), PWA manifest
// builder/validator, HTML <head> snippet, README generator, filename sanitization, and
// state sanitizer. Zero DOM access so it runs identically in browsers and Node.js tests.

export const STORAGE_KEY = "fd_favicon_studio_v1";
export const ICO_SIZES = [16, 32, 48];
export const OPTIONAL_SIZES = [96, 144, 384];
export const MASKABLE_SAFE_INSET_PCT = 10; // 10% per side
export const MASKABLE_SAFE_TOTAL_PCT = 20; // 20% total safe padding
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

export const FIT_MODES = ["contain", "cover"];
export const MANIFEST_DISPLAY_MODES = ["standalone", "fullscreen", "minimal-ui", "browser"];
export const MONOGRAM_SHAPES = ["square", "rounded", "circle"];
export const MONOGRAM_WEIGHTS = [500, 600, 700, 800, 900];

export const MONOGRAM_SYMBOLS = [
  { id: "none", label: "None (initials)" },
  { id: "bolt", label: "Bolt" },
  { id: "layers", label: "Layers" },
  { id: "diamond", label: "Diamond" },
  { id: "code", label: "Code brackets" },
  { id: "spark", label: "Spark" },
];

export const MONOGRAM_FONTS = [
  { id: "sans", label: "Inter / Sans", stack: 'Inter, "Segoe UI", system-ui, sans-serif' },
  { id: "serif", label: "Serif (Georgia)", stack: 'Georgia, "Times New Roman", serif' },
  { id: "mono", label: "JetBrains Mono", stack: '"JetBrains Mono", ui-monospace, Consolas, monospace' },
];

export const SAMPLE_LOGOS = [
  { id: "forge", name: "Forge Layers", desc: "Cobalt tile with stacked white layers", bg: "#1d4ed8", fg: "#ffffff" },
  { id: "orbit", name: "Orbit Ring", desc: "Obsidian disc with amber orbit and core", bg: "#111114", fg: "#fbbf24" },
  { id: "pulse", name: "Pulse Mark", desc: "Emerald tile with a crisp heartbeat trace", bg: "#065f46", fg: "#ecfdf5" },
  { id: "prism", name: "Prism Fold", desc: "Paper tile with a two-tone folded prism", bg: "#f4f4f5", fg: "#1d4ed8" },
];

// Full Canvas icon set. `opaque` icons ignore transparency + corner radius (platform requirement),
// `maskable` icons also enforce the 20% total safe padding.
export const ICON_SPECS = [
  { id: "favicon16", file: "favicon-16x16.png", width: 16, height: 16, group: "favicon", label: "Favicon 16", purpose: "Browser tab (standard DPI)", optional: false, opaque: false, maskable: false, inIco: true },
  { id: "favicon32", file: "favicon-32x32.png", width: 32, height: 32, group: "favicon", label: "Favicon 32", purpose: "Browser tab (HiDPI) & taskbar", optional: false, opaque: false, maskable: false, inIco: true },
  { id: "favicon48", file: "favicon-48x48.png", width: 48, height: 48, group: "favicon", label: "Favicon 48", purpose: "Windows shortcut / ICO entry", optional: false, opaque: false, maskable: false, inIco: true },
  { id: "apple180", file: "apple-touch-icon-180x180.png", width: 180, height: 180, group: "apple", label: "Apple Touch Icon", purpose: "iOS home screen (opaque, square)", optional: false, opaque: true, maskable: false, inIco: false },
  { id: "pwa192", file: "pwa-192x192.png", width: 192, height: 192, group: "pwa", label: "PWA 192", purpose: "Android launcher / install prompt", optional: false, opaque: false, maskable: false, inIco: false },
  { id: "pwa512", file: "pwa-512x512.png", width: 512, height: 512, group: "pwa", label: "PWA 512", purpose: "PWA splash screen / store listing", optional: false, opaque: false, maskable: false, inIco: false },
  { id: "maskable512", file: "maskable-512x512.png", width: 512, height: 512, group: "maskable", label: "Maskable 512", purpose: "Adaptive icon — 20% safe padding", optional: false, opaque: true, maskable: true, inIco: false },
  { id: "icon96", file: "icon-96x96.png", width: 96, height: 96, group: "optional", label: "Icon 96", purpose: "Optional — shortcuts / desktop", optional: true, opaque: false, maskable: false, inIco: false },
  { id: "icon144", file: "icon-144x144.png", width: 144, height: 144, group: "optional", label: "Icon 144", purpose: "Optional — tablet / shortcut tile", optional: true, opaque: false, maskable: false, inIco: false },
  { id: "icon384", file: "icon-384x384.png", width: 384, height: 384, group: "optional", label: "Icon 384", purpose: "Optional — large launcher density", optional: true, opaque: false, maskable: false, inIco: false },
];

export const DEFAULT_STATE = {
  sourceMode: "sample",
  sampleIndex: 0,
  monogram: {
    initials: "FD",
    symbol: "none",
    weight: 800,
    shape: "rounded",
    font: "sans",
    fg: "#ffffff",
    bg: "#1d4ed8",
    gradient: false,
    gradEnd: "#1e3a8a",
  },
  transform: {
    fit: "contain",
    padding: 0,
    radius: 0,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    bgColor: "#0f172a",
    transparent: true,
  },
  guide: true,
  includeOptional: true,
  manifest: {
    name: "Forge App",
    shortName: "Forge",
    themeColor: "#1d4ed8",
    backgroundColor: "#ffffff",
    startUrl: "/",
    display: "standalone",
  },
};

export function activeIconSpecs(includeOptional = true) {
  return ICON_SPECS.filter((spec) => includeOptional || !spec.optional);
}

export function getIconSpec(idOrFile) {
  return ICON_SPECS.find((spec) => spec.id === idOrFile || spec.file === idOrFile) || null;
}

export function clampNumber(value, min, max, fallback = min) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/* ---------------- Text & color helpers ---------------- */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function oneLine(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseHex(input) {
  if (typeof input !== "string") return null;
  let s = input.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split("").map((c) => c + c).join("");
  if (/^[0-9a-fA-F]{6}$/.test(s)) return `#${s.toLowerCase()}`;
  return null;
}

export function isValidHexColor(input) {
  return parseHex(input) !== null;
}

export function normalizeHexColor(input, fallback = "#000000") {
  const parsed = parseHex(input);
  if (parsed) return parsed;
  return parseHex(fallback) || "#000000";
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ["KB", "MB", "GB"];
  let value = n / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const text = value >= 100 ? value.toFixed(0) : value.toFixed(1);
  return `${text} ${units[unit]}`;
}

export function sanitizeFilename(name, fallback = "app") {
  const fb = oneLine(fallback).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "app";
  let s = String(name ?? "").normalize("NFKC").toLowerCase();
  s = s.replace(/[\u0000-\u001f\u007f]/g, "");
  s = s.replace(/[^\p{L}\p{N}]+/gu, "-");
  s = s.replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  s = s.slice(0, 60).replace(/-+$/g, "");
  if (!s) return fb;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s)) s = `app-${s}`;
  return s;
}

/* ---------------- Crop / padding / safe-zone geometry ---------------- */

export function computeMaskableSafePadding(paddingPct = 0) {
  return Math.max(clampNumber(paddingPct, 0, 45, 0), MASKABLE_SAFE_INSET_PCT);
}

export function computeIconGeometry({
  srcW = 1,
  srcH = 1,
  size = 512,
  fit = "contain",
  paddingPct = 0,
  zoom = 1,
  offsetX = 0,
  offsetY = 0,
  maskable = false,
} = {}) {
  const s = clampNumber(size, 1, 4096, 512);
  const sw = Math.max(1, clampNumber(srcW, 0.0001, 100000, 1));
  const sh = Math.max(1, clampNumber(srcH, 0.0001, 100000, 1));
  const safePadding = computeMaskableSafePadding(paddingPct);
  const effPadPct = maskable ? safePadding : clampNumber(paddingPct, 0, 45, 0);
  const padPx = Math.round((s * effPadPct) / 100);
  const boxW = Math.max(1, s - padPx * 2);
  const boxH = boxW;
  const mode = fit === "cover" ? "cover" : "contain";
  const baseScale = mode === "cover" ? Math.max(boxW / sw, boxH / sh) : Math.min(boxW / sw, boxH / sh);
  const scale = baseScale * clampNumber(zoom, 0.25, 4, 1);
  const drawW = sw * scale;
  const drawH = sh * scale;
  const centerX = s / 2 + (clampNumber(offsetX, -50, 50, 0) / 100) * s;
  const centerY = s / 2 + (clampNumber(offsetY, -50, 50, 0) / 100) * s;
  const drawX = centerX - drawW / 2;
  const drawY = centerY - drawH / 2;
  return {
    size: s,
    fit: mode,
    padPx,
    effPadPct,
    boxX: padPx,
    boxY: padPx,
    boxW,
    boxH,
    scale,
    drawX,
    drawY,
    drawW,
    drawH,
    centerX,
    centerY,
    safeInsetPx: Math.round(s * (MASKABLE_SAFE_INSET_PCT / 100)),
    safeRadius: s * 0.4,
    safeDiameter: s * 0.8,
  };
}

/* ---------------- Monogram helpers ---------------- */

export function monogramLetters(initials) {
  return Array.from(String(initials ?? "").trim()).slice(0, 3).join("").toUpperCase();
}

export function computeMonogramFontSize({ initials = "", symbol = "none", size = 512 } = {}) {
  const s = clampNumber(size, 1, 4096, 512);
  if (symbol && symbol !== "none") return Math.round(s * 0.44);
  const count = monogramLetters(initials).length;
  const ratio = count <= 0 ? 0.3 : count === 1 ? 0.54 : count === 2 ? 0.42 : 0.32;
  return Math.round(s * ratio);
}

/* ---------------- State sanitizer ---------------- */

export function sanitizeDesignState(raw) {
  const d = DEFAULT_STATE;
  const src = raw && typeof raw === "object" ? raw : {};
  const mono = src.monogram && typeof src.monogram === "object" ? src.monogram : {};
  const tr = src.transform && typeof src.transform === "object" ? src.transform : {};
  const mf = src.manifest && typeof src.manifest === "object" ? src.manifest : {};
  const symbolIds = MONOGRAM_SYMBOLS.map((s) => s.id);
  const fontIds = MONOGRAM_FONTS.map((f) => f.id);
  const weight = Number(mono.weight);
  return {
    sourceMode: ["upload", "sample", "monogram"].includes(src.sourceMode) ? src.sourceMode : d.sourceMode,
    sampleIndex: Math.round(clampNumber(src.sampleIndex, 0, SAMPLE_LOGOS.length - 1, d.sampleIndex)),
    monogram: {
      initials: Array.from(String(mono.initials ?? d.monogram.initials).trim()).slice(0, 3).join(""),
      symbol: symbolIds.includes(mono.symbol) ? mono.symbol : d.monogram.symbol,
      weight: MONOGRAM_WEIGHTS.includes(weight) ? weight : d.monogram.weight,
      shape: MONOGRAM_SHAPES.includes(mono.shape) ? mono.shape : d.monogram.shape,
      font: fontIds.includes(mono.font) ? mono.font : d.monogram.font,
      fg: normalizeHexColor(mono.fg, d.monogram.fg),
      bg: normalizeHexColor(mono.bg, d.monogram.bg),
      gradient: mono.gradient === undefined ? d.monogram.gradient : Boolean(mono.gradient),
      gradEnd: normalizeHexColor(mono.gradEnd, d.monogram.gradEnd),
    },
    transform: {
      fit: FIT_MODES.includes(tr.fit) ? tr.fit : d.transform.fit,
      padding: Math.round(clampNumber(tr.padding, 0, 45, d.transform.padding)),
      radius: Math.round(clampNumber(tr.radius, 0, 50, d.transform.radius)),
      zoom: Math.round(clampNumber(tr.zoom, 0.5, 3, d.transform.zoom) * 100) / 100,
      offsetX: Math.round(clampNumber(tr.offsetX, -50, 50, d.transform.offsetX)),
      offsetY: Math.round(clampNumber(tr.offsetY, -50, 50, d.transform.offsetY)),
      bgColor: normalizeHexColor(tr.bgColor, d.transform.bgColor),
      transparent: tr.transparent === undefined ? d.transform.transparent : Boolean(tr.transparent),
    },
    guide: src.guide === undefined ? d.guide : Boolean(src.guide),
    includeOptional: src.includeOptional === undefined ? d.includeOptional : Boolean(src.includeOptional),
    manifest: {
      name: typeof mf.name === "string" ? mf.name.slice(0, 80) : d.manifest.name,
      shortName: typeof mf.shortName === "string" ? mf.shortName.slice(0, 40) : d.manifest.shortName,
      themeColor: typeof mf.themeColor === "string" ? mf.themeColor.trim().slice(0, 16) : d.manifest.themeColor,
      backgroundColor: typeof mf.backgroundColor === "string" ? mf.backgroundColor.trim().slice(0, 16) : d.manifest.backgroundColor,
      startUrl: typeof mf.startUrl === "string" ? mf.startUrl.slice(0, 200) : d.manifest.startUrl,
      display: MANIFEST_DISPLAY_MODES.includes(mf.display) ? mf.display : d.manifest.display,
    },
  };
}

/* ---------------- PWA manifest builder & validator ---------------- */

function normalizeBasePath(basePath) {
  const b = String(basePath ?? "").replace(/\\/g, "/").trim();
  if (!b) return "";
  return b.endsWith("/") ? b : `${b}/`;
}

function stripControl(value) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "");
}

function isDangerousUrl(value) {
  return /^(?:javascript|data|vbscript|file|blob)\s*:/i.test(value);
}

export function normalizeManifestInput(input = {}) {
  const src = input && typeof input === "object" ? input : {};
  const rawName = oneLine(src.name);
  const name = rawName || "My App";
  const rawShort = oneLine(src.shortName);
  const shortName = rawShort || name.slice(0, 12).trim() || "App";
  const urlClean = stripControl(src.startUrl).trim();
  const startUrl = !urlClean || isDangerousUrl(urlClean) || /[\s<>"']/.test(urlClean) ? "/" : urlClean;
  return {
    name,
    shortName,
    themeColor: normalizeHexColor(src.themeColor, "#1d4ed8"),
    backgroundColor: normalizeHexColor(src.backgroundColor, "#ffffff"),
    startUrl,
    display: MANIFEST_DISPLAY_MODES.includes(src.display) ? src.display : "standalone",
  };
}

export function validateManifestInput(input = {}) {
  const src = input && typeof input === "object" ? input : {};
  const errors = [];
  const warnings = [];
  const rawName = oneLine(src.name);
  const rawShort = oneLine(src.shortName);

  if (!rawName) errors.push({ field: "name", message: "App name is required for the manifest." });
  else if (rawName.length > 30) warnings.push({ field: "name", message: "Names longer than 30 characters are often truncated on install prompts." });

  if (!rawShort) errors.push({ field: "shortName", message: "Short name is required (it labels the home-screen icon)." });
  else if (rawShort.length > 12) warnings.push({ field: "shortName", message: "Short names over 12 characters are usually clipped under home-screen icons." });

  if (!isValidHexColor(src.themeColor)) errors.push({ field: "themeColor", message: "Theme color must be a hex value such as #1D4ED8." });
  if (!isValidHexColor(src.backgroundColor)) errors.push({ field: "backgroundColor", message: "Background color must be a hex value such as #FFFFFF." });

  const url = stripControl(src.startUrl).trim();
  if (!url) {
    errors.push({ field: "startUrl", message: "Start URL is required (use / for the site root)." });
  } else if (isDangerousUrl(url)) {
    errors.push({ field: "startUrl", message: "Start URL cannot use javascript:, data:, vbscript:, file:, or blob: schemes." });
  } else if (/[\s<>"']/.test(url)) {
    errors.push({ field: "startUrl", message: "Start URL cannot contain spaces, quotes, or angle brackets." });
  } else if (!/^(\/|\.\/|\.\.\/|https?:\/\/)/i.test(url)) {
    warnings.push({ field: "startUrl", message: "Start URL is relative — root-relative paths like / or /app are recommended." });
  }

  if (!MANIFEST_DISPLAY_MODES.includes(src.display)) {
    errors.push({ field: "display", message: `Display mode must be one of: ${MANIFEST_DISPLAY_MODES.join(", ")}.` });
  }

  return { ok: errors.length === 0, errors, warnings, normalized: normalizeManifestInput(src) };
}

export function buildManifest(input, { includeOptional = true, basePath = "" } = {}) {
  const norm = normalizeManifestInput(input);
  const base = normalizeBasePath(basePath);
  const specs = activeIconSpecs(includeOptional);
  const toEntry = (spec, purpose) => ({
    src: `${base}${spec.file}`,
    sizes: `${spec.width}x${spec.height}`,
    type: "image/png",
    purpose,
  });
  const icons = [
    ...specs.filter((s) => s.id === "pwa192" || s.id === "pwa512").map((s) => toEntry(s, "any")),
    ...specs.filter((s) => s.maskable).map((s) => toEntry(s, "maskable")),
    ...specs.filter((s) => s.optional).map((s) => toEntry(s, "any")),
  ];
  return {
    name: norm.name,
    short_name: norm.shortName,
    start_url: norm.startUrl,
    display: norm.display,
    theme_color: norm.themeColor,
    background_color: norm.backgroundColor,
    icons,
  };
}

export function serializeManifest(input, opts = {}) {
  return `${JSON.stringify(buildManifest(input, opts), null, 2)}\n`;
}

/* ---------------- HTML head snippet ---------------- */

export function buildHeadSnippet(input, { basePath = "/" } = {}) {
  const norm = normalizeManifestInput(input);
  const base = normalizeBasePath(basePath);
  const href = (file) => escapeHtml(`${base}${file}`);
  const nameAttr = escapeHtml(norm.name);
  const lines = [
    "<!-- Favicons & PWA -->",
    `<link rel="icon" href="${href("favicon.ico")}" sizes="any" />`,
    `<link rel="icon" type="image/png" sizes="32x32" href="${href("favicon-32x32.png")}" />`,
    `<link rel="icon" type="image/png" sizes="16x16" href="${href("favicon-16x16.png")}" />`,
    `<link rel="apple-touch-icon" sizes="180x180" href="${href("apple-touch-icon-180x180.png")}" />`,
    `<link rel="manifest" href="${href("manifest.webmanifest")}" />`,
    `<meta name="theme-color" content="${escapeHtml(norm.themeColor)}" />`,
    `<meta name="application-name" content="${nameAttr}" />`,
    `<meta name="apple-mobile-web-app-title" content="${nameAttr}" />`,
  ];
  return `${lines.join("\n")}\n`;
}

/* ---------------- README generator ---------------- */

export function buildReadme(input, { includeOptional = true, files = null } = {}) {
  const norm = normalizeManifestInput(input);
  const app = oneLine(norm.name);
  const short = oneLine(norm.shortName);
  const active = activeIconSpecs(includeOptional);
  const defaultFiles = ["favicon.ico", ...active.map((s) => s.file), "manifest.webmanifest", "head-snippet.html", "README.txt"];
  const list = Array.isArray(files) && files.length ? files.slice() : defaultFiles;
  const rule = "=".repeat(Math.min(64, Math.max(28, app.length + 32)));
  const lines = [
    `${app} — Favicon & PWA Icon Pack`,
    rule,
    "",
    "Generated locally with ForgeDesk Favicon & App Icon Studio.",
    `App name: ${app}`,
    `Short name: ${short}`,
    `Theme color: ${norm.themeColor}`,
    `Background color: ${norm.backgroundColor}`,
    `Start URL: ${norm.startUrl}`,
    `Display mode: ${norm.display}`,
    "",
    "Files in this pack",
    "------------------",
    ...list.map((f) => `  - ${oneLine(f)}`),
    "",
    "Install steps",
    "-------------",
    "1. Unzip every file into the root folder of your website (next to index.html), or into a subfolder if you set a custom base path in the head snippet.",
    "2. Open head-snippet.html and paste its contents inside the <head> of every page template.",
    "3. Keep manifest.webmanifest and all PNG icons in the same folder so the relative icon paths resolve.",
    "4. Deploy, then hard-refresh the browser to bypass cached favicons (favicons cache aggressively).",
    "5. Verify with browser DevTools > Application > Manifest, and run a Lighthouse installability audit.",
    "",
    "Platform notes",
    "--------------",
    "- favicon.ico is a real multi-resolution container holding 16x16, 32x32, and 48x48 PNG entries.",
    "- apple-touch-icon-180x180.png is rendered opaque and square because iOS applies its own corner mask.",
    "- maskable-512x512.png keeps artwork inside the central 80% safe zone (10% padding per side, 20% total) and always uses an opaque background.",
    "- pwa-192x192.png and pwa-512x512.png are referenced by manifest.webmanifest with purpose \"any\".",
    "",
    "Cache tip: if visitors still see an old icon after deploying, add a version query to the icon links (for example favicon.ico?v=2).",
    "",
  ];
  return lines.join("\n");
}

/* ---------------- Binary helpers ---------------- */

export function toUint8Array(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === "string") return new TextEncoder().encode(data);
  if (Array.isArray(data)) return Uint8Array.from(data);
  throw new TypeError("Unsupported binary input");
}

export function isPngBytes(data) {
  const b = toUint8Array(data);
  return (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  );
}

/* ---------------- Real multi-resolution ICO container ---------------- */

export function encodeIco(entries) {
  if (!Array.isArray(entries) || entries.length === 0) throw new Error("ICO requires at least one image");
  if (entries.length > 65535) throw new Error("ICO supports at most 65,535 images");
  const normalized = entries.map((entry) => {
    const size = Number(entry?.size ?? entry?.width);
    if (!Number.isInteger(size) || size < 1 || size > 256) throw new Error(`Invalid ICO entry size: ${entry?.size}`);
    const png = toUint8Array(entry?.png);
    if (!isPngBytes(png)) throw new Error(`ICO entry ${size}x${size} must be a PNG image`);
    return { size, png };
  });
  normalized.sort((a, b) => a.size - b.size);

  const headerSize = 6 + 16 * normalized.length;
  const total = headerSize + normalized.reduce((sum, e) => sum + e.png.length, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type: icon
  view.setUint16(4, normalized.length, true);

  let offset = headerSize;
  normalized.forEach((entry, index) => {
    const base = 6 + index * 16;
    out[base] = entry.size === 256 ? 0 : entry.size;
    out[base + 1] = entry.size === 256 ? 0 : entry.size;
    out[base + 2] = 0; // color count (0 = truecolor)
    out[base + 3] = 0; // reserved
    view.setUint16(base + 4, 1, true); // planes
    view.setUint16(base + 6, 32, true); // bits per pixel
    view.setUint32(base + 8, entry.png.length, true);
    view.setUint32(base + 12, offset, true);
    out.set(entry.png, offset);
    offset += entry.png.length;
  });
  return out;
}

export function parseIco(input) {
  const bytes = toUint8Array(input);
  if (bytes.length < 6) throw new Error("ICO data too short");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reserved = view.getUint16(0, true);
  const type = view.getUint16(2, true);
  const count = view.getUint16(4, true);
  if (reserved !== 0 || type !== 1) throw new Error("Not a valid ICO container");
  if (bytes.length < 6 + count * 16) throw new Error("ICO directory is truncated");
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    const base = 6 + i * 16;
    const width = bytes[base] === 0 ? 256 : bytes[base];
    const height = bytes[base + 1] === 0 ? 256 : bytes[base + 1];
    const colorCount = bytes[base + 2];
    const entryReserved = bytes[base + 3];
    const planes = view.getUint16(base + 4, true);
    const bitCount = view.getUint16(base + 6, true);
    const bytesInRes = view.getUint32(base + 8, true);
    const imageOffset = view.getUint32(base + 12, true);
    if (imageOffset + bytesInRes > bytes.length) throw new Error("ICO entry points outside the file");
    const image = bytes.slice(imageOffset, imageOffset + bytesInRes);
    entries.push({
      width,
      height,
      colorCount,
      reserved: entryReserved,
      planes,
      bitCount,
      bytesInRes,
      imageOffset,
      isPng: isPngBytes(image),
      image,
    });
  }
  return { reserved, type, count, entries };
}

/* ---------------- ZIP writer (stored entries + CRC32) ---------------- */

let CRC_TABLE = null;
function crcTable() {
  if (CRC_TABLE) return CRC_TABLE;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  CRC_TABLE = table;
  return table;
}

export function crc32(input) {
  const data = toUint8Array(input);
  const table = crcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xff];
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  let year = d.getUTCFullYear();
  if (year < 1980) year = 1980;
  if (year > 2107) year = 2107;
  const time = ((d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2)) & 0xffff;
  const day = (((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate()) & 0xffff;
  return { time, date: day };
}

export function encodeZip(entries, { date = new Date() } = {}) {
  if (!Array.isArray(entries)) throw new TypeError("ZIP entries must be an array");
  if (entries.length > 65535) throw new Error("ZIP supports at most 65,535 entries");
  const encoder = new TextEncoder();
  const prepared = entries.map((entry, index) => {
    const name = String(entry?.name ?? "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!name || name.split("/").includes("..")) throw new Error(`Invalid ZIP entry name at index ${index}`);
    const nameBytes = encoder.encode(name);
    if (nameBytes.length > 0xffff) throw new Error(`ZIP entry name too long: ${name}`);
    const data = entry.data === undefined || entry.data === null ? new Uint8Array(0) : toUint8Array(entry.data);
    if (data.length > 0xffffffff) throw new Error("ZIP entry too large");
    const dt = dosDateTime(entry.mtime || date);
    return { name, nameBytes, data, crc: crc32(data), time: dt.time, date: dt.date };
  });

  let localSize = 0;
  let centralSize = 0;
  for (const p of prepared) {
    localSize += 30 + p.nameBytes.length + p.data.length;
    centralSize += 46 + p.nameBytes.length;
  }
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  const localOffsets = [];
  let offset = 0;

  for (const p of prepared) {
    localOffsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true); // version needed
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 file names
    view.setUint16(offset + 8, 0, true); // stored (no compression)
    view.setUint16(offset + 10, p.time, true);
    view.setUint16(offset + 12, p.date, true);
    view.setUint32(offset + 14, p.crc, true);
    view.setUint32(offset + 18, p.data.length, true);
    view.setUint32(offset + 22, p.data.length, true);
    view.setUint16(offset + 26, p.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(p.nameBytes, offset + 30);
    out.set(p.data, offset + 30 + p.nameBytes.length);
    offset += 30 + p.nameBytes.length + p.data.length;
  }

  const centralOffset = offset;
  prepared.forEach((p, index) => {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true); // version made by
    view.setUint16(offset + 6, 20, true); // version needed
    view.setUint16(offset + 8, 0x0800, true); // UTF-8
    view.setUint16(offset + 10, 0, true); // stored
    view.setUint16(offset + 12, p.time, true);
    view.setUint16(offset + 14, p.date, true);
    view.setUint32(offset + 16, p.crc, true);
    view.setUint32(offset + 20, p.data.length, true);
    view.setUint32(offset + 24, p.data.length, true);
    view.setUint16(offset + 28, p.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true); // extra length
    view.setUint16(offset + 32, 0, true); // comment length
    view.setUint16(offset + 34, 0, true); // disk start
    view.setUint16(offset + 36, 0, true); // internal attrs
    view.setUint32(offset + 38, 0, true); // external attrs
    view.setUint32(offset + 42, localOffsets[index], true);
    out.set(p.nameBytes, offset + 46);
    offset += 46 + p.nameBytes.length;
  });

  // End of central directory record
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralSize, true);
  view.setUint32(offset + 16, centralOffset, true);
  view.setUint16(offset + 20, 0, true);
  return out;
}

export function parseZip(input) {
  const bytes = toUint8Array(input);
  if (bytes.length < 22) throw new Error("ZIP data too short");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const lowest = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= lowest; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("ZIP end-of-central-directory record not found");
  const totalEntries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (cdOffset + cdSize > bytes.length) throw new Error("ZIP central directory is out of bounds");
  const decoder = new TextDecoder("utf-8");
  const entries = [];
  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) throw new Error("Invalid central directory signature");
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const time = view.getUint16(pos + 12, true);
    const date = view.getUint16(pos + 14, true);
    const crc = view.getUint32(pos + 16, true);
    const compSize = view.getUint32(pos + 20, true);
    const uncompSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.slice(pos + 46, pos + 46 + nameLen));
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) throw new Error("Invalid local file header signature");
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > bytes.length) throw new Error("ZIP entry data is out of bounds");
    const data = bytes.slice(dataStart, dataStart + compSize);
    entries.push({ name, flags, method, time, date, crc, compSize, uncompSize, localOffset, data });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return { totalEntries, cdSize, cdOffset, entries };
}

/* ---------------- Full icon pack assembly ---------------- */

export function buildIconPack({ pngByFile, icoBytes = null, input, includeOptional = true, basePath = "" } = {}) {
  const png = pngByFile instanceof Map ? pngByFile : new Map(Object.entries(pngByFile || {}));
  const specs = activeIconSpecs(includeOptional);
  const files = [];

  let ico = icoBytes ? toUint8Array(icoBytes) : null;
  if (!ico) {
    const icoEntries = ICO_SIZES.map((size) => {
      const spec = specs.find((s) => s.width === size && s.inIco);
      const data = spec ? png.get(spec.file) : null;
      if (!spec || !data) throw new Error(`Missing ${size}x${size} PNG required for favicon.ico`);
      return { size, png: data };
    });
    ico = encodeIco(icoEntries);
  }
  files.push({ name: "favicon.ico", data: ico });

  for (const spec of specs) {
    const data = png.get(spec.file);
    if (!data) throw new Error(`Missing PNG data for ${spec.file}`);
    files.push({ name: spec.file, data: toUint8Array(data) });
  }

  const names = [...files.map((f) => f.name), "manifest.webmanifest", "head-snippet.html", "README.txt"];
  files.push({ name: "manifest.webmanifest", data: serializeManifest(input, { includeOptional, basePath }) });
  files.push({ name: "head-snippet.html", data: buildHeadSnippet(input, { basePath: basePath || "/" }) });
  files.push({ name: "README.txt", data: buildReadme(input, { includeOptional, files: names }) });
  return { files };
}
