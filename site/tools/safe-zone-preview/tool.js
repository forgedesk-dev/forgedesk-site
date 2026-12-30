// Pure ES module for ForgeDesk YouTube / Shorts / Reels / TikTok Safe-Zone Geometry.
// Zero DOM access so it runs identically in browsers and Node.js.

export const PLATFORMS = {
  "youtube-thumb": {
    id: "youtube-thumb",
    label: "YouTube Thumbnail (16:9)",
    width: 1280,
    height: 720,
    aspectW: 16,
    aspectH: 9,
    safeRect: { x: 0.05, y: 0.06, w: 0.90, h: 0.84 },
    overlays: [
      { id: "yt-timestamp", label: "Duration Timestamp", x: 0.83, y: 0.81, w: 0.14, h: 0.13, kind: "badge" },
      { id: "yt-progress", label: "Progress Bar Edge", x: 0.0, y: 0.96, w: 1.0, h: 0.04, kind: "bar" },
    ],
  },
  "youtube-shorts": {
    id: "youtube-shorts",
    label: "YouTube Shorts (9:16)",
    width: 1080,
    height: 1920,
    aspectW: 9,
    aspectH: 16,
    safeRect: { x: 0.06, y: 0.12, w: 0.74, h: 0.62 },
    overlays: [
      { id: "yts-top", label: "Top Controls", x: 0.0, y: 0.0, w: 1.0, h: 0.10, kind: "chrome" },
      { id: "yts-right", label: "Like / Comment / Share Rail", x: 0.82, y: 0.44, w: 0.18, h: 0.42, kind: "rail" },
      { id: "yts-bottom", label: "Channel, Title & Audio", x: 0.0, y: 0.78, w: 1.0, h: 0.22, kind: "chrome" },
    ],
  },
  "instagram-reels": {
    id: "instagram-reels",
    label: "Instagram Reels (9:16)",
    width: 1080,
    height: 1920,
    aspectW: 9,
    aspectH: 16,
    safeRect: { x: 0.06, y: 0.14, w: 0.76, h: 0.58 },
    profileGridRect: { x: 0.0, y: 0.1484, w: 1.0, h: 0.7031 }, // Centered 4:5 inside 9:16
    overlays: [
      { id: "igr-top", label: "Reels Header & Camera", x: 0.0, y: 0.0, w: 1.0, h: 0.11, kind: "chrome" },
      { id: "igr-right", label: "Like / Comment / Send Rail", x: 0.84, y: 0.50, w: 0.16, h: 0.36, kind: "rail" },
      { id: "igr-bottom", label: "Profile, Caption & Audio", x: 0.0, y: 0.75, w: 1.0, h: 0.25, kind: "chrome" },
    ],
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok Video (9:16)",
    width: 1080,
    height: 1920,
    aspectW: 9,
    aspectH: 16,
    safeRect: { x: 0.06, y: 0.12, w: 0.74, h: 0.60 },
    overlays: [
      { id: "tt-top", label: "Following / For You Tabs", x: 0.0, y: 0.0, w: 1.0, h: 0.10, kind: "chrome" },
      { id: "tt-right", label: "Avatar & Action Rail", x: 0.81, y: 0.38, w: 0.19, h: 0.44, kind: "rail" },
      { id: "tt-bottom", label: "Username, Caption & Sound", x: 0.0, y: 0.76, w: 1.0, h: 0.24, kind: "chrome" },
    ],
  },
  square: {
    id: "square",
    label: "Square Feed Post (1:1)",
    width: 1080,
    height: 1080,
    aspectW: 1,
    aspectH: 1,
    safeRect: { x: 0.06, y: 0.06, w: 0.88, h: 0.88 },
    overlays: [
      { id: "sq-top", label: "Edge Margin", x: 0.0, y: 0.0, w: 1.0, h: 0.05, kind: "margin" },
      { id: "sq-bottom", label: "Edge Margin", x: 0.0, y: 0.95, w: 1.0, h: 0.05, kind: "margin" },
    ],
  },
};

export function listPlatforms() {
  return Object.values(PLATFORMS);
}

export function getPlatform(id) {
  return PLATFORMS[id] || PLATFORMS["youtube-thumb"];
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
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
 * Compute cover-fit draw and source crop geometry with clamped zoom (>= 1) and pan (-1..1).
 * Guarantees zero letterbox gaps inside the target box.
 */
export function computeCoverTransform({
  imgW,
  imgH,
  boxW,
  boxH,
  zoom = 1,
  panX = 0,
  panY = 0,
}) {
  const iw = Math.max(1, Number(imgW) || 1);
  const ih = Math.max(1, Number(imgH) || 1);
  const bw = Math.max(1, Number(boxW) || 1);
  const bh = Math.max(1, Number(boxH) || 1);

  const safeZoom = clamp(Number.isFinite(Number(zoom)) ? Number(zoom) : 1, 1, 5);
  const safePanX = clamp(Number.isFinite(Number(panX)) ? Number(panX) : 0, -1, 1);
  const safePanY = clamp(Number.isFinite(Number(panY)) ? Number(panY) : 0, -1, 1);

  const baseScale = Math.max(bw / iw, bh / ih);
  const scale = baseScale * safeZoom;

  const drawW = iw * scale;
  const drawH = ih * scale;

  const maxOffsetX = Math.max(0, (drawW - bw) / 2);
  const maxOffsetY = Math.max(0, (drawH - bh) / 2);

  // Positive panX shifts image right (revealing more of the left side of the image)
  const offsetX = safePanX * maxOffsetX;
  const offsetY = safePanY * maxOffsetY;

  const dx = (bw - drawW) / 2 + offsetX;
  const dy = (bh - drawH) / 2 + offsetY;

  // Equivalent source crop rectangle in original image pixel coordinates
  const cropW = bw / scale;
  const cropH = bh / scale;
  const cropX = clamp(-dx / scale, 0, Math.max(0, iw - cropW));
  const cropY = clamp(-dy / scale, 0, Math.max(0, ih - cropH));

  return {
    baseScale,
    scale,
    zoom: safeZoom,
    panX: safePanX,
    panY: safePanY,
    drawW,
    drawH,
    dx,
    dy,
    maxOffsetX,
    maxOffsetY,
    cropX,
    cropY,
    cropW,
    cropH,
  };
}

/**
 * Convert normalized platform overlay definitions to pixel rectangles for a target width & height.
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

  return {
    platformId: platform.id,
    width: w,
    height: h,
    safeRect: toPx(platform.safeRect),
    profileGridRect: platform.profileGridRect ? toPx(platform.profileGridRect) : null,
    zones: platform.overlays.map(toPx),
  };
}
