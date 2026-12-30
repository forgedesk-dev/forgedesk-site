// Pure ES module for ForgeDesk Image Compressor & Converter Studio.
// Zero DOM access so it runs identically in browsers and Node.js.

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_BATCH_FILES = 30;
export const MAX_IMAGE_PIXELS = 40_000_000;
export const MAX_IMAGE_SIDE = 12000;
export const MIN_QUALITY = 10;
export const MAX_QUALITY = 100;
export const MIN_SIDE = 24;

export const TARGET_MIN_KB = 10;
export const TARGET_MAX_KB = 10240;
export const TARGET_PRESETS = [100, 250, 500];

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const ACCEPTED_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

export const OUTPUT_FORMATS = [
  {
    id: "image/webp",
    label: "WebP",
    longLabel: "WebP (Smallest)",
    ext: "webp",
    mime: "image/webp",
    supportsQuality: true,
    supportsAlpha: true,
    tagline: "Smallest · keeps alpha",
  },
  {
    id: "image/jpeg",
    label: "JPEG",
    longLabel: "JPEG (Universal)",
    ext: "jpg",
    mime: "image/jpeg",
    supportsQuality: true,
    supportsAlpha: false,
    tagline: "Universal · no alpha",
  },
  {
    id: "image/png",
    label: "PNG",
    longLabel: "PNG (Lossless)",
    ext: "png",
    mime: "image/png",
    supportsQuality: false,
    supportsAlpha: true,
    tagline: "Lossless · sharp UI",
  },
];

export const SIZE_PRESETS = [
  { id: "original", label: "Original", value: 0 },
  { id: "1920", label: "1920", value: 1920 },
  { id: "1280", label: "1280", value: 1280 },
  { id: "800", label: "800", value: 800 },
  { id: "400", label: "400", value: 400 },
  { id: "custom", label: "Custom", value: null },
];

export const DEFAULT_SETTINGS = Object.freeze({
  format: "image/webp",
  quality: 80,
  preset: "original",
  maxWidth: 0,
  maxHeight: 0,
  targetEnabled: false,
  targetKb: 250,
  targetPreset: "250",
  background: "#ffffff",
  suffix: "-min",
});

export const REPORT_COLUMNS = [
  { key: "outputFile", label: "Output File" },
  { key: "originalFile", label: "Original File" },
  { key: "originalFormat", label: "Original Format" },
  { key: "originalBytes", label: "Original Bytes" },
  { key: "outputFormat", label: "Output Format" },
  { key: "outputBytes", label: "Output Bytes" },
  { key: "savedBytes", label: "Saved Bytes" },
  { key: "savedPercent", label: "Saved Percent" },
  { key: "originalDimensions", label: "Original Dimensions" },
  { key: "outputDimensions", label: "Output Dimensions" },
  { key: "quality", label: "Quality" },
  { key: "targetKb", label: "Target KB" },
  { key: "targetMet", label: "Target Met" },
  { key: "status", label: "Status" },
];

const MIME_ALIASES = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
  "image/x-webp": "image/webp",
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: false });

/* ------------------------------------------------------------------ */
/* Small numeric helpers                                               */
/* ------------------------------------------------------------------ */

function num(value, fallback) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function formatBytes(bytes, options = {}) {
  const b = Number(bytes);
  if (!Number.isFinite(b) || b <= 0) return "0 B";
  const kbDigits = Number.isFinite(Number(options.kbDigits)) ? Number(options.kbDigits) : 1;
  const mbDigits = Number.isFinite(Number(options.mbDigits)) ? Number(options.mbDigits) : 2;
  if (b < 1024) return `${Math.round(b)} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(kbDigits)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(mbDigits)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDimensions(width, height) {
  const w = Math.max(0, Math.round(num(width, 0)));
  const h = Math.max(0, Math.round(num(height, 0)));
  return `${w} × ${h} px`;
}

export function formatElapsed(ms) {
  const v = Number(ms);
  if (!Number.isFinite(v) || v < 1) return "<1 ms";
  if (v < 1000) return `${Math.round(v)} ms`;
  return `${(v / 1000).toFixed(2)} s`;
}

export function formatSavingsPct(savedPct) {
  const p = Number(savedPct);
  if (!Number.isFinite(p) || Math.abs(p) < 0.05) return "0.0%";
  return p > 0 ? `-${p.toFixed(1)}%` : `+${Math.abs(p).toFixed(1)}%`;
}

/* ------------------------------------------------------------------ */
/* Formats & mime helpers                                              */
/* ------------------------------------------------------------------ */

export function normalizeMime(type) {
  const base = String(type ?? "").split(";")[0].trim().toLowerCase();
  if (!base) return "";
  return MIME_ALIASES[base] || base;
}

function extensionOf(name) {
  const base = String(name ?? "").replace(/\\/g, "/").split("/").pop() || "";
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) return "";
  return base.slice(idx + 1).toLowerCase();
}

function mimeFromExtension(ext) {
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return "";
}

export function originalFormatLabel(type, name = "") {
  const mime = normalizeMime(type) || mimeFromExtension(extensionOf(name));
  if (mime === "image/png") return "PNG";
  if (mime === "image/webp") return "WebP";
  if (mime === "image/jpeg") return "JPEG";
  return "Image";
}

export function getOutputFormat(id) {
  return OUTPUT_FORMATS.find((f) => f.id === id) || null;
}

export function formatSupportsQuality(format) {
  const fmt = getOutputFormat(format);
  return fmt ? fmt.supportsQuality : false;
}

export function resolveExtension(formatOrExt) {
  const key = String(formatOrExt ?? "").trim().toLowerCase();
  const fmt = OUTPUT_FORMATS.find((f) => f.id === key);
  if (fmt) return fmt.ext;
  if (key === "jpeg" || key === "jpg" || key === "image/jpg") return "jpg";
  if (key === "png" || key === "image/x-png") return "png";
  if (key === "webp" || key === "image/webp") return "webp";
  return "webp";
}

/* ------------------------------------------------------------------ */
/* Colour helpers                                                      */
/* ------------------------------------------------------------------ */

export function normalizeHexColor(value, fallback = "#ffffff") {
  const raw = String(value ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toLowerCase()}`;
  return fallback;
}

export function hexToRgb(hex) {
  const norm = normalizeHexColor(hex, null);
  if (!norm) return null;
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

/* ------------------------------------------------------------------ */
/* Dimensions                                                          */
/* ------------------------------------------------------------------ */

/**
 * Aspect-locked resize inside a maximum bounding box. Never upscales unless allowUpscale is true.
 * A maxWidth or maxHeight of 0 means "no limit on that edge".
 */
export function computeTargetDimensions({ width, height, maxWidth = 0, maxHeight = 0, allowUpscale = false } = {}) {
  const w = Math.max(1, Math.floor(num(width, 1)));
  const h = Math.max(1, Math.floor(num(height, 1)));
  const mw = Math.max(0, Math.floor(num(maxWidth, 0)));
  const mh = Math.max(0, Math.floor(num(maxHeight, 0)));

  let scale = 1;
  if (allowUpscale) {
    const sx = mw > 0 ? mw / w : Infinity;
    const sy = mh > 0 ? mh / h : Infinity;
    const fit = Math.min(sx, sy);
    scale = Number.isFinite(fit) ? fit : 1;
  } else {
    if (mw > 0) scale = Math.min(scale, mw / w);
    if (mh > 0) scale = Math.min(scale, mh / h);
  }

  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));
  return {
    width: outW,
    height: outH,
    scale,
    scaled: outW !== w || outH !== h,
  };
}

/** Fit an image entirely inside a box (may upscale small images to fill the box). */
export function fitContain({ width, height, boxWidth, boxHeight } = {}) {
  const w = Math.max(1, num(width, 1));
  const h = Math.max(1, num(height, 1));
  const bw = Math.max(1, num(boxWidth, 1));
  const bh = Math.max(1, num(boxHeight, 1));
  const scale = Math.min(bw / w, bh / h);
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));
  return {
    width: outW,
    height: outH,
    scale,
    offsetX: (bw - outW) / 2,
    offsetY: (bh - outH) / 2,
  };
}

/** Fill a box completely, reporting draw geometry and the centered source crop. */
export function fitCover({ width, height, boxWidth, boxHeight } = {}) {
  const w = Math.max(1, num(width, 1));
  const h = Math.max(1, num(height, 1));
  const bw = Math.max(1, num(boxWidth, 1));
  const bh = Math.max(1, num(boxHeight, 1));
  const scale = Math.max(bw / w, bh / h);
  const drawWidth = w * scale;
  const drawHeight = h * scale;
  const cropWidth = bw / scale;
  const cropHeight = bh / scale;
  return {
    width: bw,
    height: bh,
    scale,
    drawWidth,
    drawHeight,
    offsetX: (bw - drawWidth) / 2,
    offsetY: (bh - drawHeight) / 2,
    cropX: (w - cropWidth) / 2,
    cropY: (h - cropHeight) / 2,
    cropWidth,
    cropHeight,
  };
}

export function scaleDimensions({ width, height, scale = 1, min = 1 } = {}) {
  const w = Math.max(1, num(width, 1));
  const h = Math.max(1, num(height, 1));
  const s = Math.max(0.0001, num(scale, 1));
  const floor = Math.max(1, Math.round(num(min, 1)));
  return {
    width: Math.max(floor, Math.round(w * s)),
    height: Math.max(floor, Math.round(h * s)),
  };
}

/* ------------------------------------------------------------------ */
/* Filenames & escaping                                                */
/* ------------------------------------------------------------------ */

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeFilename(name, { fallback = "image", maxLength = 80 } = {}) {
  let s = String(name ?? "").replace(/\\/g, "/");
  s = s.slice(s.lastIndexOf("/") + 1);
  s = s.replace(/\.[^.]*$/, "");
  try {
    s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  } catch {
    /* normalize unsupported in this runtime — keep original characters */
  }
  s = s
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_.]+|[-_.]+$/g, "");
  const limit = Math.max(1, Math.floor(num(maxLength, 80)));
  s = s.slice(0, limit).replace(/[-_.]+$/g, "");
  return s || fallback;
}

export function sanitizeSuffix(suffix) {
  return String(suffix ?? "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

export function buildOutputFilename(originalName, formatOrExt = "image/webp", { suffix = "-min" } = {}) {
  const base = sanitizeFilename(originalName, { fallback: "image" });
  const ext = resolveExtension(formatOrExt);
  const clean = sanitizeSuffix(suffix);
  return clean ? `${base}-${clean}.${ext}` : `${base}.${ext}`;
}

export function uniqueFilename(filename, used = new Set()) {
  const taken = used instanceof Set ? used : new Set(Array.from(used || [], (v) => String(v).toLowerCase()));
  const raw = String(filename || "file");
  const match = /^(.*?)(\.[A-Za-z0-9]+)?$/.exec(raw);
  const stem = match && match[1] ? match[1] : "file";
  const ext = match && match[2] ? match[2] : "";
  let candidate = `${stem}${ext}`;
  let n = 2;
  while (taken.has(candidate.toLowerCase()) && n < 100000) {
    candidate = `${stem}-${n}${ext}`;
    n += 1;
  }
  return candidate;
}

export function makeZipFilename(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `forgedesk-images-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.zip`;
}

/* ------------------------------------------------------------------ */
/* Validation & savings                                                */
/* ------------------------------------------------------------------ */

export function classifyFile(fileInfo = {}, options = {}) {
  const maxBytes = num(options.maxBytes, MAX_FILE_BYTES);
  const acceptedTypes = Array.isArray(options.acceptedTypes) ? options.acceptedTypes : ACCEPTED_TYPES;
  const acceptedExtensions = Array.isArray(options.acceptedExtensions) ? options.acceptedExtensions : ACCEPTED_EXTENSIONS;
  const name = String(fileInfo?.name ?? "").trim();
  const rawType = normalizeMime(fileInfo?.type);
  const size = Number(fileInfo?.size);

  if (!name) return { ok: false, code: "invalid-file", error: "Missing filename.", kind: null };
  if (!Number.isFinite(size) || size < 0) return { ok: false, code: "invalid-file", error: "File size could not be read.", kind: null };
  if (size === 0) return { ok: false, code: "empty", error: "File is empty (0 bytes).", kind: null };
  if (size > maxBytes) {
    return {
      ok: false,
      code: "too-large",
      error: `File is ${formatBytes(size)} — over the ${formatBytes(maxBytes)} limit.`,
      kind: null,
    };
  }

  const ext = extensionOf(name);
  if (rawType) {
    if (!acceptedTypes.includes(rawType)) {
      return {
        ok: false,
        code: "unsupported-type",
        error: `Unsupported format (${rawType}). Use JPEG, PNG, or WebP.`,
        kind: null,
      };
    }
    return { ok: true, code: null, error: null, kind: rawType };
  }
  if (acceptedExtensions.includes(ext)) {
    return { ok: true, code: null, error: null, kind: mimeFromExtension(ext) };
  }
  return {
    ok: false,
    code: "unsupported-type",
    error: ext ? `Unsupported ".${ext}" file. Use JPEG, PNG, or WebP.` : "Unknown file type. Use JPEG, PNG, or WebP.",
    kind: null,
  };
}

export function validateImageDimensions(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
    return { ok: false, error: "Image dimensions could not be read." };
  }
  if (w > MAX_IMAGE_SIDE || h > MAX_IMAGE_SIDE) {
    return {
      ok: false,
      error: `Image is ${Math.round(w)}×${Math.round(h)} px — exceeds the 12,000 px per-side limit for in-browser processing.`,
    };
  }
  if (w * h > MAX_IMAGE_PIXELS) {
    return {
      ok: false,
      error: `Image is ${(w * h / 1_000_000).toFixed(1)} MP — exceeds the 40 MP in-browser processing limit. Resize it first.`,
    };
  }
  return { ok: true, error: null };
}

export function computeSavings(originalBytes, outputBytes) {
  const o = Math.max(0, num(originalBytes, 0));
  const n = Math.max(0, num(outputBytes, 0));
  const savedBytes = o - n;
  const savedPct = o > 0 ? Math.round((savedBytes / o) * 1000) / 10 : 0;
  return {
    originalBytes: o,
    outputBytes: n,
    savedBytes,
    savedPct,
    ratio: o > 0 ? n / o : 0,
    smaller: n < o,
    larger: n > o,
  };
}

export function summarizeResults(items = [], options = {}) {
  const list = Array.isArray(items) ? items : [];
  const currentSig = options.currentSig ?? null;
  let done = 0;
  let fresh = 0;
  let stale = 0;
  let failed = 0;
  let pending = 0;
  let processing = 0;
  let totalOriginal = 0;
  let totalOutput = 0;
  let totalSaved = 0;

  for (const it of list) {
    const st = it?.status;
    if (st === "done") {
      done += 1;
      const isFresh = currentSig == null || it.result?.sig === currentSig;
      if (isFresh) {
        fresh += 1;
        const o = num(it.result?.originalBytes, num(it.size, 0));
        const n = num(it.result?.bytes, 0);
        totalOriginal += o;
        totalOutput += n;
        totalSaved += o - n;
      } else {
        stale += 1;
      }
    } else if (st === "error") {
      failed += 1;
    } else if (st === "processing" || st === "loading") {
      processing += 1;
    } else {
      pending += 1;
    }
  }

  const savedPct = totalOriginal > 0 ? Math.round((totalSaved / totalOriginal) * 1000) / 10 : 0;
  return {
    total: list.length,
    done,
    fresh,
    stale,
    failed,
    pending,
    processing,
    totalOriginal,
    totalOutput,
    totalSaved,
    savedPct,
  };
}

export function parseTargetKb(value) {
  if (value === null || value === undefined) {
    return { ok: false, kb: null, bytes: null, error: "Enter a target size in KB." };
  }
  let s = String(value).trim().toLowerCase();
  if (!s) return { ok: false, kb: null, bytes: null, error: "Enter a target size in KB." };
  s = s.replace(/\s*(kb|kib|k)\s*$/, "");
  if (!/^\d+(\.\d+)?$/.test(s)) {
    return { ok: false, kb: null, bytes: null, error: "Target size must be a positive number in KB." };
  }
  const kb = Number(s);
  if (!Number.isFinite(kb) || kb <= 0) {
    return { ok: false, kb: null, bytes: null, error: "Target size must be a positive number in KB." };
  }
  if (kb < TARGET_MIN_KB) {
    return { ok: false, kb: null, bytes: null, error: `Target must be at least ${TARGET_MIN_KB} KB.` };
  }
  if (kb > TARGET_MAX_KB) {
    return { ok: false, kb: null, bytes: null, error: `Target must be 10,240 KB (10 MB) or less.` };
  }
  const rounded = Math.round(kb * 10) / 10;
  return { ok: true, kb: rounded, bytes: Math.round(rounded * 1024), error: null };
}

export function normalizeSettings(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const format = OUTPUT_FORMATS.some((f) => f.id === src.format) ? src.format : DEFAULT_SETTINGS.format;
  const quality = clamp(Math.round(num(src.quality, DEFAULT_SETTINGS.quality)), MIN_QUALITY, MAX_QUALITY);

  let preset = SIZE_PRESETS.some((p) => p.id === src.preset) ? src.preset : DEFAULT_SETTINGS.preset;
  let maxWidth = 0;
  let maxHeight = 0;
  if (preset === "custom") {
    maxWidth = clamp(Math.round(num(src.maxWidth, 0)), 0, MAX_IMAGE_SIDE);
    maxHeight = clamp(Math.round(num(src.maxHeight, 0)), 0, MAX_IMAGE_SIDE);
  } else {
    const found = SIZE_PRESETS.find((p) => p.id === preset);
    const v = found && Number.isFinite(found.value) ? found.value : 0;
    maxWidth = v;
    maxHeight = v;
  }
  if (preset !== "custom" && maxWidth === 0 && maxHeight === 0) preset = "original";

  let targetPreset = String(src.targetPreset ?? "");
  let targetKb = clamp(Math.round(num(src.targetKb, DEFAULT_SETTINGS.targetKb) * 10) / 10, TARGET_MIN_KB, TARGET_MAX_KB);
  if (TARGET_PRESETS.map(String).includes(targetPreset)) {
    targetKb = Number(targetPreset);
  } else if (targetPreset !== "custom") {
    targetPreset = TARGET_PRESETS.includes(targetKb) ? String(targetKb) : "custom";
  }

  const background = normalizeHexColor(src.background, DEFAULT_SETTINGS.background);
  const suffix = typeof src.suffix === "string"
    ? src.suffix.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24)
    : DEFAULT_SETTINGS.suffix;

  return {
    format,
    quality,
    preset,
    maxWidth,
    maxHeight,
    targetEnabled: Boolean(src.targetEnabled),
    targetKb,
    targetPreset,
    background,
    suffix,
  };
}

/** Signature of every setting that can change encoded bytes, used to flag outdated results. */
export function settingsSignature(settings = {}) {
  const s = normalizeSettings(settings);
  const fmt = getOutputFormat(s.format);
  const bgPart = fmt && fmt.id === "image/jpeg" ? s.background : "-";
  return [
    s.format,
    `q${s.quality}`,
    `${s.maxWidth}x${s.maxHeight}`,
    s.targetEnabled ? `t${s.targetKb}` : "t0",
    `bg${bgPart}`,
    `s${s.suffix}`,
  ].join("|");
}

/* ------------------------------------------------------------------ */
/* Target-size search (injected encoder)                               */
/* ------------------------------------------------------------------ */

async function normalizeEncodeResult(raw) {
  if (raw === null || raw === undefined) return { ok: false, res: null, bytes: null };
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0
      ? { ok: true, res: { bytes: raw }, bytes: raw }
      : { ok: false, res: null, bytes: null };
  }
  const bytes = Number(raw.bytes);
  if (!Number.isFinite(bytes) || bytes < 0) return { ok: false, res: raw, bytes: null };
  return { ok: true, res: raw, bytes };
}

/**
 * Binary-search the highest quality in [minQuality, maxQuality] whose encoded size is <= targetBytes.
 * `encode(quality)` may return a byte count or an object with a numeric `bytes` field.
 */
export async function searchTargetQuality({
  targetBytes,
  minQuality = MIN_QUALITY,
  maxQuality = MAX_QUALITY,
  encode,
} = {}) {
  const target = Number(targetBytes);
  const empty = {
    ok: false,
    reason: null,
    quality: null,
    result: null,
    bytes: null,
    attempts: 0,
    sizeAtMinQuality: null,
    sizeAtMaxQuality: null,
    minResult: null,
  };
  if (!Number.isFinite(target) || target <= 0) return { ...empty, reason: "invalid-target" };
  if (typeof encode !== "function") return { ...empty, reason: "invalid-encoder" };

  const lo = clamp(Math.round(num(minQuality, MIN_QUALITY)), 1, 100);
  const hi = clamp(Math.round(num(maxQuality, MAX_QUALITY)), 1, 100);
  if (hi < lo) return { ...empty, reason: "invalid-range" };

  let attempts = 0;
  const run = async (q) => {
    attempts += 1;
    try {
      return await normalizeEncodeResult(await encode(q));
    } catch {
      return { ok: false, res: null, bytes: null };
    }
  };

  const top = await run(hi);
  if (!top.ok) return { ...empty, reason: "encode-failed", attempts };
  if (top.bytes <= target) {
    return {
      ok: true,
      reason: null,
      quality: hi,
      result: top.res,
      bytes: top.bytes,
      attempts,
      sizeAtMinQuality: top.bytes,
      sizeAtMaxQuality: top.bytes,
      minResult: top.res,
    };
  }
  if (hi === lo) {
    return {
      ok: false,
      reason: "exceeds-at-min-quality",
      quality: lo,
      result: top.res,
      bytes: top.bytes,
      attempts,
      sizeAtMinQuality: top.bytes,
      sizeAtMaxQuality: top.bytes,
      minResult: top.res,
    };
  }

  const bottom = await run(lo);
  if (!bottom.ok) {
    return { ...empty, reason: "encode-failed", attempts, sizeAtMaxQuality: top.bytes };
  }
  if (bottom.bytes > target) {
    return {
      ok: false,
      reason: "exceeds-at-min-quality",
      quality: lo,
      result: bottom.res,
      bytes: bottom.bytes,
      attempts,
      sizeAtMinQuality: bottom.bytes,
      sizeAtMaxQuality: top.bytes,
      minResult: bottom.res,
    };
  }

  let bestQ = lo;
  let bestRes = bottom.res;
  let bestBytes = bottom.bytes;
  let a = lo + 1;
  let b = hi - 1;
  while (a <= b) {
    const mid = Math.floor((a + b) / 2);
    const r = await run(mid);
    if (!r.ok) {
      b = mid - 1;
      continue;
    }
    if (r.bytes <= target) {
      bestQ = mid;
      bestRes = r.res;
      bestBytes = r.bytes;
      a = mid + 1;
    } else {
      b = mid - 1;
    }
  }

  return {
    ok: true,
    reason: null,
    quality: bestQ,
    result: bestRes,
    bytes: bestBytes,
    attempts,
    sizeAtMinQuality: bottom.bytes,
    sizeAtMaxQuality: top.bytes,
    minResult: bottom.res,
  };
}

/**
 * Plan an output that fits under targetBytes.
 * - Lossy formats (WebP/JPEG): search quality first; if even minQuality is too large,
 *   scale dimensions down geometrically and search again.
 * - Lossless PNG: quality cannot drop, so dimensions are scaled down iteratively.
 * `encode({ width, height, quality })` returns `{ bytes, ... }` (quality is null for PNG).
 */
export async function planTargetSize({
  targetBytes,
  format = "image/webp",
  width,
  height,
  maxQuality = MAX_QUALITY,
  minQuality = MIN_QUALITY,
  encode,
  minSide = MIN_SIDE,
  maxScaleSteps = 8,
} = {}) {
  const target = Number(targetBytes);
  const base = {
    ok: false,
    reason: null,
    strategy: "none",
    quality: null,
    width: null,
    height: null,
    bytes: null,
    result: null,
    attempts: 0,
    targetBytes: Number.isFinite(target) ? target : null,
    format: format ?? null,
    guidance: "",
    steps: [],
  };

  if (!Number.isFinite(target) || target <= 0) {
    return { ...base, reason: "invalid-target", guidance: "Enter a positive target size in bytes." };
  }
  const fmt = getOutputFormat(format);
  if (!fmt) return { ...base, reason: "unsupported-format", guidance: "Unsupported output format." };
  if (typeof encode !== "function") {
    return { ...base, reason: "invalid-encoder", guidance: "No encoder was provided." };
  }

  const startW = Math.floor(num(width, 0));
  const startH = Math.floor(num(height, 0));
  if (!(startW >= 1) || !(startH >= 1)) {
    return { ...base, reason: "invalid-dimensions", guidance: "Image dimensions must be positive integers." };
  }

  const minQ = clamp(Math.round(num(minQuality, MIN_QUALITY)), 1, 100);
  const maxQ = clamp(Math.round(num(maxQuality, MAX_QUALITY)), 1, 100);
  const floorSide = Math.max(1, Math.round(num(minSide, MIN_SIDE)));
  const maxSteps = Math.max(0, Math.min(20, Math.round(num(maxScaleSteps, 8))));

  const steps = [];
  let attempts = 0;

  const direct = async (w, h, q) => {
    attempts += 1;
    try {
      return await normalizeEncodeResult(await encode({ width: w, height: h, quality: q }));
    } catch {
      return { ok: false, res: null, bytes: null };
    }
  };

  const shrink = (w, h, bytes) => {
    const ratio = target / Math.max(1, bytes);
    const factor = clamp(Math.sqrt(ratio) * 0.94, 0.15, 0.9);
    const nextW = Math.max(floorSide, Math.floor(w * factor));
    const nextH = Math.max(floorSide, Math.floor(h * factor));
    return { nextW, nextH, factor };
  };

  /* ---------------- Lossy formats: quality search + scale fallback ---------------- */
  if (fmt.supportsQuality) {
    if (maxQ < minQ) {
      return { ...base, reason: "invalid-range", guidance: "Max quality must be at least the minimum quality." };
    }

    const searchAt = (w, h) =>
      searchTargetQuality({
        targetBytes: target,
        minQuality: minQ,
        maxQuality: maxQ,
        encode: (q) => encode({ width: w, height: h, quality: q }),
      });

    let curW = startW;
    let curH = startH;

    const first = await searchAt(curW, curH);
    attempts += first.attempts;
    steps.push({ width: curW, height: curH, quality: first.quality, bytes: first.bytes, ok: first.ok });

    if (first.ok) {
      return {
        ...base,
        ok: true,
        strategy: "quality",
        quality: first.quality,
        width: curW,
        height: curH,
        bytes: first.bytes,
        result: first.result,
        attempts,
        steps,
      };
    }
    if (first.reason === "encode-failed" || first.reason === "invalid-encoder") {
      return {
        ...base,
        reason: "encode-failed",
        width: curW,
        height: curH,
        attempts,
        steps,
        guidance: "The browser encoder failed for this image. Try another output format or a smaller maximum dimension.",
      };
    }

    let lastBytes = first.bytes;
    let lastRes = first.result;
    let lastQ = first.quality;

    for (let step = 0; step < maxSteps; step += 1) {
      const { nextW, nextH } = shrink(curW, curH, lastBytes);
      if (nextW >= curW && nextH >= curH) break;
      curW = nextW;
      curH = nextH;

      const res = await searchAt(curW, curH);
      attempts += res.attempts;
      steps.push({ width: curW, height: curH, quality: res.quality, bytes: res.bytes, ok: res.ok });

      if (res.ok) {
        return {
          ...base,
          ok: true,
          strategy: "quality+scale",
          quality: res.quality,
          width: curW,
          height: curH,
          bytes: res.bytes,
          result: res.result,
          attempts,
          steps,
          guidance: `Target met at ${curW}×${curH}px and Q${res.quality}. Quality search alone was not enough, so dimensions were scaled down automatically.`,
        };
      }
      if (res.reason === "encode-failed" || res.reason === "invalid-encoder") {
        return {
          ...base,
          reason: "encode-failed",
          width: curW,
          height: curH,
          attempts,
          steps,
          guidance: "The browser encoder failed while scaling this image down. Try another output format.",
        };
      }
      lastBytes = res.bytes;
      lastRes = res.result;
      lastQ = res.quality;
    }

    return {
      ...base,
      ok: false,
      reason: "target-too-small",
      quality: lastQ,
      width: curW,
      height: curH,
      bytes: lastBytes,
      result: lastRes,
      attempts,
      steps,
      guidance: `Even at Q${lastQ} and ${curW}×${curH}px the best encode is ${formatBytes(lastBytes)} — above the ${formatBytes(target)} target. Raise the target, lower the max dimensions, or switch to WebP.`,
    };
  }

  /* ---------------- Lossless PNG: dimension scaling only ---------------- */
  let curW = startW;
  let curH = startH;
  const first = await direct(curW, curH, null);
  steps.push({ width: curW, height: curH, quality: null, bytes: first.bytes, ok: first.ok && first.bytes <= target });

  if (!first.ok) {
    return {
      ...base,
      reason: "encode-failed",
      width: curW,
      height: curH,
      attempts,
      steps,
      guidance: "The browser encoder failed for this image. Try another output format or a smaller maximum dimension.",
    };
  }
  if (first.bytes <= target) {
    return {
      ...base,
      ok: true,
      strategy: "none",
      quality: null,
      width: curW,
      height: curH,
      bytes: first.bytes,
      result: first.res,
      attempts,
      steps,
    };
  }

  let last = first;
  let lastW = curW;
  let lastH = curH;

  for (let step = 0; step < maxSteps; step += 1) {
    const { nextW, nextH } = shrink(curW, curH, last.bytes);
    if (nextW >= curW && nextH >= curH) break;
    curW = nextW;
    curH = nextH;

    const r = await direct(curW, curH, null);
    steps.push({ width: curW, height: curH, quality: null, bytes: r.bytes, ok: r.ok && r.bytes <= target });

    if (!r.ok) {
      return {
        ...base,
        reason: "encode-failed",
        width: lastW,
        height: lastH,
        bytes: last.bytes,
        result: last.res,
        attempts,
        steps,
        guidance: "The browser encoder failed while scaling this PNG down. Try another output format.",
      };
    }
    last = r;
    lastW = curW;
    lastH = curH;
    if (r.bytes <= target) {
      return {
        ...base,
        ok: true,
        strategy: "scale",
        quality: null,
        width: curW,
        height: curH,
        bytes: r.bytes,
        result: r.res,
        attempts,
        steps,
        guidance: `PNG is lossless, so the target was reached by scaling dimensions to ${curW}×${curH}px. Choose WebP or JPEG for precise byte targets at full resolution.`,
      };
    }
  }

  return {
    ...base,
    ok: false,
    reason: "lossless-too-small",
    quality: null,
    width: lastW,
    height: lastH,
    bytes: last.bytes,
    result: last.res,
    attempts,
    steps,
    guidance: `PNG is lossless and cannot trade quality for bytes. Even at ${lastW}×${lastH}px the file is ${formatBytes(last.bytes)} — above the ${formatBytes(target)} target. Switch to WebP or JPEG, or raise the target.`,
  };
}

/* ------------------------------------------------------------------ */
/* CRC-32                                                              */
/* ------------------------------------------------------------------ */

let crcTable = null;

function getCrcTable() {
  if (crcTable) return crcTable;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  crcTable = table;
  return table;
}

function asBytes(input, { allowString = false } = {}) {
  if (typeof input === "string" && allowString) return textEncoder.encode(input);
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return null;
}

export function crc32(input, seed = 0) {
  const bytes = asBytes(input, { allowString: true });
  if (!bytes) throw new TypeError("crc32 expects a string, Uint8Array, ArrayBuffer, or typed array.");
  const table = getCrcTable();
  let crc = ((Number(seed) >>> 0) ^ 0xffffffff) >>> 0;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/* ------------------------------------------------------------------ */
/* ZIP writer & reader (stored entries, pure JS, no libraries)         */
/* ------------------------------------------------------------------ */

export function toDosDateTime(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  let year = d.getFullYear();
  if (year < 1980) year = 1980;
  if (year > 2107) year = 2107;
  const month = clamp(d.getMonth() + 1, 1, 12);
  const day = clamp(d.getDate(), 1, 31);
  const hours = clamp(d.getHours(), 0, 23);
  const minutes = clamp(d.getMinutes(), 0, 59);
  const seconds = clamp(d.getSeconds(), 0, 59);
  const time = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | ((seconds >> 1) & 0x1f);
  const dateBits = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { time, date: dateBits };
}

export function normalizeZipPath(name) {
  const raw = String(name ?? "").replace(/\\/g, "/").trim();
  if (!raw) return "";
  const parts = raw.split("/").filter((seg) => seg && seg !== "." && seg !== "..");
  if (!parts.length) return "";
  parts[0] = parts[0].replace(/^[A-Za-z]:/, "");
  return parts
    .filter(Boolean)
    .map((seg) => seg.replace(/[\u0000-\u001f<>:"|?*]/g, "_"))
    .join("/");
}

/**
 * Build a standards-compliant ZIP archive with STORED (uncompressed) entries and CRC-32 checksums.
 * Returns a Uint8Array. Throws on empty archives, invalid entries, or ZIP64-sized inputs.
 */
export function buildZip(entries, options = {}) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error("ZIP archive needs at least one entry.");
  }
  if (entries.length > 0xffff) {
    throw new Error("ZIP archive exceeds the 65,535 entry limit.");
  }
  const { time, date: dosDate } = toDosDateTime(options.date ?? new Date());

  const prepared = entries.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`ZIP entry #${index + 1} is invalid.`);
    }
    const path = normalizeZipPath(entry.name);
    if (!path) {
      throw new Error(`ZIP entry #${index + 1} has an empty or unsafe name.`);
    }
    const nameBytes = textEncoder.encode(path);
    if (nameBytes.length > 0xffff) {
      throw new Error(`ZIP entry name is too long: ${path.slice(0, 40)}…`);
    }
    let data;
    if (typeof entry.data === "string") data = textEncoder.encode(entry.data);
    else if (entry.data instanceof Uint8Array) data = entry.data;
    else if (entry.data instanceof ArrayBuffer) data = new Uint8Array(entry.data);
    else if (ArrayBuffer.isView(entry.data)) data = new Uint8Array(entry.data.buffer, entry.data.byteOffset, entry.data.byteLength);
    else throw new Error(`ZIP entry "${path}" needs string, Uint8Array, or ArrayBuffer data.`);
    if (data.length > 0xffffffff) throw new Error(`ZIP entry "${path}" exceeds the 4 GB limit.`);
    return { path, nameBytes, data, crc: crc32(data) };
  });

  let localSize = 0;
  let centralSize = 0;
  for (const p of prepared) {
    localSize += 30 + p.nameBytes.length + p.data.length;
    centralSize += 46 + p.nameBytes.length;
  }
  const total = localSize + centralSize + 22;
  if (total > 0xffffffff) {
    throw new Error("ZIP archive exceeds the 4 GB limit (ZIP64 is not supported).");
  }

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  const FLAGS = 0x0800; // UTF-8 filename flag
  let offset = 0;
  const localOffsets = [];

  for (const p of prepared) {
    localOffsets.push(offset);
    view.setUint32(offset, 0x04034b50, true); // local file header signature
    view.setUint16(offset + 4, 20, true); // version needed to extract
    view.setUint16(offset + 6, FLAGS, true);
    view.setUint16(offset + 8, 0, true); // method 0 = stored
    view.setUint16(offset + 10, time, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, p.crc, true);
    view.setUint32(offset + 18, p.data.length, true);
    view.setUint32(offset + 22, p.data.length, true);
    view.setUint16(offset + 26, p.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true); // extra field length
    out.set(p.nameBytes, offset + 30);
    out.set(p.data, offset + 30 + p.nameBytes.length);
    offset += 30 + p.nameBytes.length + p.data.length;
  }

  const cdStart = offset;
  prepared.forEach((p, i) => {
    view.setUint32(offset, 0x02014b50, true); // central directory header signature
    view.setUint16(offset + 4, 20, true); // version made by
    view.setUint16(offset + 6, 20, true); // version needed
    view.setUint16(offset + 8, FLAGS, true);
    view.setUint16(offset + 10, 0, true); // method
    view.setUint16(offset + 12, time, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, p.crc, true);
    view.setUint32(offset + 20, p.data.length, true);
    view.setUint32(offset + 24, p.data.length, true);
    view.setUint16(offset + 28, p.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true); // extra length
    view.setUint16(offset + 32, 0, true); // comment length
    view.setUint16(offset + 34, 0, true); // disk number start
    view.setUint16(offset + 36, 0, true); // internal attributes
    view.setUint32(offset + 38, 0, true); // external attributes
    view.setUint32(offset + 42, localOffsets[i], true);
    out.set(p.nameBytes, offset + 46);
    offset += 46 + p.nameBytes.length;
  });

  const cdSize = offset - cdStart;
  view.setUint32(offset, 0x06054b50, true); // end of central directory signature
  view.setUint16(offset + 4, 0, true); // number of this disk
  view.setUint16(offset + 6, 0, true); // disk where central directory starts
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, cdSize, true);
  view.setUint32(offset + 16, cdStart, true);
  view.setUint16(offset + 20, 0, true); // comment length

  return out;
}

/**
 * Validate a ZIP archive produced by buildZip and return its entries.
 * Throws a descriptive Error when signatures, bounds, or CRC-32 checksums are invalid.
 */
export function inspectZip(input) {
  const bytes = asBytes(input);
  if (!bytes) throw new TypeError("inspectZip expects a Uint8Array, ArrayBuffer, or typed array.");
  if (bytes.length < 22) throw new Error("Not a ZIP archive: file is too small.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= minPos; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a ZIP archive: missing end-of-central-directory record.");

  const totalEntries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (cdOffset + cdSize > bytes.length) throw new Error("Corrupt ZIP: central directory is out of bounds.");

  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) {
      throw new Error(`Corrupt ZIP: central directory entry #${i + 1} has an invalid signature.`);
    }
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const time = view.getUint16(p + 12, true);
    const date = view.getUint16(p + 14, true);
    const crc = view.getUint32(p + 16, true);
    const compressedSize = view.getUint32(p + 20, true);
    const uncompressedSize = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    if (p + 46 + nameLen + extraLen + commentLen > bytes.length) {
      throw new Error(`Corrupt ZIP: central directory entry #${i + 1} is truncated.`);
    }
    const name = textDecoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));

    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupt ZIP: local header for "${name}" is missing.`);
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const localName = textDecoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLen));
    if (localName !== name) throw new Error(`Corrupt ZIP: local header name mismatch for "${name}".`);

    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compressedSize > bytes.length) {
      throw new Error(`Corrupt ZIP: data for "${name}" is out of bounds.`);
    }
    const data = bytes.slice(dataStart, dataStart + compressedSize);
    if (method === 0) {
      if (crc32(data) !== crc) throw new Error(`Corrupt ZIP: CRC-32 mismatch for "${name}".`);
      if (uncompressedSize !== compressedSize) throw new Error(`Corrupt ZIP: size mismatch for "${name}".`);
    }

    entries.push({
      name,
      crc32: crc,
      method,
      flags,
      time,
      date,
      size: uncompressedSize,
      compressedSize,
      localOffset,
      data,
    });
    p += 46 + nameLen + extraLen + commentLen;
  }

  return {
    entries,
    totalEntries,
    cdOffset,
    cdSize,
    eocdOffset: eocd,
    bytes: bytes.length,
  };
}

/* ------------------------------------------------------------------ */
/* CSV report                                                          */
/* ------------------------------------------------------------------ */

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildReportCsv(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const lines = [REPORT_COLUMNS.map((c) => csvCell(c.label)).join(",")];
  for (const row of list) {
    lines.push(REPORT_COLUMNS.map((c) => csvCell(row ? row[c.key] : "")).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
