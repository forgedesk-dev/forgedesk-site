// Pure ES module for ForgeDesk Multi-Platform Safe-Zone & Asset Crop Studio.
// Zero DOM access so it runs identically in browsers and Node.js.

export const EXPORT_FORMATS = [
  { id: "image/png", label: "PNG (Lossless)", ext: "png", supportsQuality: false },
  { id: "image/webp", label: "WebP (Compact)", ext: "webp", supportsQuality: true },
  { id: "image/jpeg", label: "JPEG (Universal)", ext: "jpg", supportsQuality: true },
];

export const PLATFORMS = {
  "youtube-thumb": {
    id: "youtube-thumb",
    shortLabel: "YouTube",
    label: "YouTube Thumbnail (16:9)",
    ratioLabel: "16:9",
    width: 1280,
    height: 720,
    aspectW: 16,
    aspectH: 9,
    hasMiniFeedCheck: true,
    safeRect: { x: 0.05, y: 0.06, w: 0.90, h: 0.84 },
    overlays: [
      { id: "yt-timestamp", label: "Duration Timestamp", x: 0.83, y: 0.81, w: 0.14, h: 0.13, kind: "badge", badgeText: "12:34" },
      { id: "yt-progress", label: "Progress Bar Edge", x: 0.0, y: 0.96, w: 1.0, h: 0.04, kind: "bar" },
    ],
  },
  "youtube-shorts": {
    id: "youtube-shorts",
    shortLabel: "Shorts",
    label: "YouTube Shorts (9:16)",
    ratioLabel: "9:16",
    width: 1080,
    height: 1920,
    aspectW: 9,
    aspectH: 16,
    hasMiniFeedCheck: false,
    safeRect: { x: 0.06, y: 0.12, w: 0.74, h: 0.62 },
    overlays: [
      { id: "yts-top", label: "Top Controls", x: 0.0, y: 0.0, w: 1.0, h: 0.10, kind: "chrome" },
      { id: "yts-right", label: "Like / Comment / Share", x: 0.82, y: 0.44, w: 0.18, h: 0.42, kind: "rail" },
      { id: "yts-bottom", label: "Channel, Title & Audio", x: 0.0, y: 0.78, w: 1.0, h: 0.22, kind: "chrome" },
    ],
  },
  "instagram-reels": {
    id: "instagram-reels",
    shortLabel: "Reels",
    label: "Instagram Reels (9:16)",
    ratioLabel: "9:16",
    width: 1080,
    height: 1920,
    aspectW: 9,
    aspectH: 16,
    hasMiniFeedCheck: false,
    safeRect: { x: 0.06, y: 0.14, w: 0.76, h: 0.58 },
    profileGridRect: { x: 0.0, y: 0.1484, w: 1.0, h: 0.7031 }, // Centered 4:5 inside 9:16
    overlays: [
      { id: "igr-top", label: "Reels Header & Camera", x: 0.0, y: 0.0, w: 1.0, h: 0.11, kind: "chrome" },
      { id: "igr-right", label: "Like / Comment / Send", x: 0.84, y: 0.50, w: 0.16, h: 0.36, kind: "rail" },
      { id: "igr-bottom", label: "Profile, Caption & Audio", x: 0.0, y: 0.75, w: 1.0, h: 0.25, kind: "chrome" },
    ],
  },
  tiktok: {
    id: "tiktok",
    shortLabel: "TikTok",
    label: "TikTok Video (9:16)",
    ratioLabel: "9:16",
    width: 1080,
    height: 1920,
    aspectW: 9,
    aspectH: 16,
    hasMiniFeedCheck: false,
    safeRect: { x: 0.06, y: 0.12, w: 0.74, h: 0.60 },
    overlays: [
      { id: "tt-top", label: "Following / For You", x: 0.0, y: 0.0, w: 1.0, h: 0.10, kind: "chrome" },
      { id: "tt-right", label: "Avatar & Action Rail", x: 0.81, y: 0.38, w: 0.19, h: 0.44, kind: "rail" },
      { id: "tt-bottom", label: "Username, Caption & Sound", x: 0.0, y: 0.76, w: 1.0, h: 0.24, kind: "chrome" },
    ],
  },
  "x-og-card": {
    id: "x-og-card",
    shortLabel: "X / OG",
    label: "X / OG Social Card (1200×630)",
    ratioLabel: "1.91:1",
    width: 1200,
    height: 630,
    aspectW: 1200,
    aspectH: 630,
    hasMiniFeedCheck: false,
    safeRect: { x: 0.06, y: 0.08, w: 0.88, h: 0.78 },
    overlays: [
      { id: "og-domain", label: "Domain Pill", x: 0.025, y: 0.86, w: 0.22, h: 0.10, kind: "badge", badgeText: "forgedesk.app" },
      { id: "og-edge-top", label: "Corner Radius / Trim", x: 0.0, y: 0.0, w: 1.0, h: 0.05, kind: "margin" },
      { id: "og-edge-bot", label: "Bottom Trim", x: 0.0, y: 0.96, w: 1.0, h: 0.04, kind: "margin" },
    ],
  },
  square: {
    id: "square",
    shortLabel: "Square",
    label: "Square Feed Post (1:1)",
    ratioLabel: "1:1",
    width: 1080,
    height: 1080,
    aspectW: 1,
    aspectH: 1,
    hasMiniFeedCheck: false,
    safeRect: { x: 0.06, y: 0.06, w: 0.88, h: 0.88 },
    overlays: [
      { id: "sq-top", label: "Top Margin", x: 0.0, y: 0.0, w: 1.0, h: 0.05, kind: "margin" },
      { id: "sq-bottom", label: "Bottom Margin", x: 0.0, y: 0.95, w: 1.0, h: 0.05, kind: "margin" },
    ],
  },
};

export function listPlatforms() {
  return Object.values(PLATFORMS);
}

export function getPlatform(id) {
  return PLATFORMS[id] || PLATFORMS["youtube-thumb"];
}

export function getExportFormat(mimeType) {
  return EXPORT_FORMATS.find((f) => f.id === mimeType) || EXPORT_FORMATS[0];
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function normalizeRotation(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return 0;
  const snapped = Math.round(n / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

export function getRotatedDimensions(imgW, imgH, rotation = 0) {
  const iw = Math.max(1, Number(imgW) || 1);
  const ih = Math.max(1, Number(imgH) || 1);
  const rot = normalizeRotation(rotation);
  if (rot === 90 || rot === 270) {
    return { width: ih, height: iw, rotation: rot };
  }
  return { width: iw, height: ih, rotation: rot };
}

/**
 * Fit an aspect ratio cleanly inside a maximum preview bounding box.
 */
export function computeFitRect({ aspectW, aspectH, maxW, maxH }) {
  const aw = Number(aspectW) || 16;
  const ah = Number(aspectH) || 9;
  const mw = Math.max(1, Number(maxW) || 640);
  const mh = Math.max(1, Number(maxH) || 360);
  const scale = Math.min(mw / aw, mh / ah);
  return {
    width: Math.round(aw * scale),
    height: Math.round(ah * scale),
  };
}

/**
 * Compute gap-free cover-fit draw and source crop geometry accounting for rotation, flips, zoom, and pan.
 */
export function computeCoverTransform({
  imgW,
  imgH,
  boxW,
  boxH,
  zoom = 1,
  panX = 0,
  panY = 0,
  rotation = 0,
  flipH = false,
  flipV = false,
}) {
  const { width: effW, height: effH, rotation: normRot } = getRotatedDimensions(imgW, imgH, rotation);
  const bw = Math.max(1, Number(boxW) || 1);
  const bh = Math.max(1, Number(boxH) || 1);

  const safeZoom = clamp(Number.isFinite(Number(zoom)) ? Number(zoom) : 1, 1, 4);
  const safePanX = clamp(Number.isFinite(Number(panX)) ? Number(panX) : 0, -1, 1);
  const safePanY = clamp(Number.isFinite(Number(panY)) ? Number(panY) : 0, -1, 1);

  const baseScale = Math.max(bw / effW, bh / effH);
  const scale = baseScale * safeZoom;

  const drawW = effW * scale;
  const drawH = effH * scale;

  const maxOffsetX = Math.max(0, (drawW - bw) / 2);
  const maxOffsetY = Math.max(0, (drawH - bh) / 2);

  const offsetX = safePanX * maxOffsetX;
  const offsetY = safePanY * maxOffsetY;

  const dx = (bw - drawW) / 2 + offsetX;
  const dy = (bh - drawH) / 2 + offsetY;

  const centerX = dx + drawW / 2;
  const centerY = dy + drawH / 2;

  const cropW = bw / scale;
  const cropH = bh / scale;
  const cropX = clamp(-dx / scale, 0, Math.max(0, effW - cropW));
  const cropY = clamp(-dy / scale, 0, Math.max(0, effH - cropH));

  return {
    baseScale,
    scale,
    zoom: safeZoom,
    panX: safePanX,
    panY: safePanY,
    rotation: normRot,
    flipH: Boolean(flipH),
    flipV: Boolean(flipV),
    effW,
    effH,
    drawW,
    drawH,
    dx,
    dy,
    centerX,
    centerY,
    maxOffsetX,
    maxOffsetY,
    cropX,
    cropY,
    cropW,
    cropH,
  };
}

/**
 * Convert normalized platform overlay definitions to pixel rectangles for a target box.
 */
export function resolveOverlayPixels(platformOrId, boxW, boxH) {
  const platform = typeof platformOrId === "string" ? getPlatform(platformOrId) : platformOrId;
  const w = Math.max(1, Number(boxW) || platform.width);
  const h = Math.max(1, Number(boxH) || platform.height);

  const toPx = (r) => ({
    ...r,
    px: Math.round(r.x * w),
    py: Math.round(r.y * h),
    pw: Math.round(r.w * w),
    ph: Math.round(r.h * h),
  });

  const safePx = toPx(platform.safeRect);
  const safeCoveragePct = Math.round(((safePx.pw * safePx.ph) / (w * h)) * 100);

  return {
    platformId: platform.id,
    width: w,
    height: h,
    safeRect: safePx,
    safeCoveragePct,
    profileGridRect: platform.profileGridRect ? toPx(platform.profileGridRect) : null,
    zones: platform.overlays.map(toPx),
  };
}

/**
 * Build a canvas/CSS filter string supporting brightness, contrast, and low-contrast readability check.
 */
export function buildCanvasFilter({ brightness = 100, contrast = 100, lowContrastCheck = false } = {}) {
  const b = clamp(Number.isFinite(Number(brightness)) ? Number(brightness) : 100, 20, 200);
  const c = clamp(Number.isFinite(Number(contrast)) ? Number(contrast) : 100, 20, 200);
  if (lowContrastCheck) {
    return `brightness(${Math.round(b * 1.06)}%) contrast(${Math.round(c * 0.56)}%) saturate(42%)`;
  }
  if (b === 100 && c === 100) return "none";
  return `brightness(${Math.round(b)}%) contrast(${Math.round(c)}%)`;
}

/**
 * Deterministic fallback byte-size estimate for exported image dimensions/format/quality.
 */
export function estimateExportBytes({ width, height, mimeType = "image/png", quality = 0.9 } = {}) {
  const px = Math.max(1, Number(width) || 1) * Math.max(1, Number(height) || 1);
  const q = clamp(Number.isFinite(Number(quality)) ? Number(quality) : 0.9, 0.1, 1);
  switch (mimeType) {
    case "image/webp":
      return Math.round(px * (0.04 + 0.24 * q ** 1.4));
    case "image/jpeg":
      return Math.round(px * (0.06 + 0.34 * q ** 1.5));
    case "image/png":
    default:
      return Math.round(px * 0.52);
  }
}

export function formatBytes(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${Math.round(b)} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function safeBaseFilename(name) {
  const cleaned = String(name || "asset")
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || "asset";
}
