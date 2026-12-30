// Pure ES module for ForgeDesk SVG Optimizer, Minifier, Security Sanitizer,
// React TSX/JSX, Vue SFC & CSS data-URI Converter. Zero DOM access.

const EDITOR_ATTR_PREFIXES = ["inkscape:", "sodipodi:", "sketch:", "figma:", "adobe:"];
const EDITOR_XMLNS = [
  "xmlns:inkscape",
  "xmlns:sodipodi",
  "xmlns:dc",
  "xmlns:cc",
  "xmlns:rdf",
  "xmlns:sketch",
  "xmlns:i",
  "xmlns:x",
  "xmlns:graph",
  "xmlns:ns",
  "xmlns:serif",
];

const NUMERIC_ATTRS = new Set([
  "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
  "dx", "dy", "width", "height", "viewBox", "d", "points",
  "stroke-width", "stroke-miterlimit", "stroke-dashoffset",
  "stroke-dasharray", "font-size", "letter-spacing", "word-spacing",
  "offset", "stdDeviation", "opacity", "fill-opacity", "stroke-opacity",
  "stop-opacity", "transform",
]);

const STRUCTURAL_G_ATTRS = /\b(?:id|class|transform|clip-path|mask|filter|style|opacity|fill|stroke)\s*=/i;

const JSX_ATTR_MAP = new Map([
  ["class", "className"],
  ["for", "htmlFor"],
  ["xlink:href", "xlinkHref"],
  ["xml:space", "xmlSpace"],
  ["xml:lang", "xmlLang"],
  ["xmlns:xlink", "xmlnsXlink"],
  ["tabindex", "tabIndex"],
  ["crossorigin", "crossOrigin"],
]);

/**
 * Compute UTF-8 byte length accurately in both Node.js and browsers.
 */
export function byteLength(str) {
  const s = String(str ?? "");
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(s).length;
  }
  return unescape(encodeURIComponent(s)).length;
}

/**
 * Deterministic pure-JS gzip byte size estimate (DEFLATE-style LZ approximation + 18-byte gzip framing).
 */
export function estimateGzipBytes(str) {
  const s = String(str ?? "");
  const rawLen = byteLength(s);
  if (rawLen === 0) return 0;
  // Estimate dictionary compression ratio using repeated 4-byte token frequency (fast, zero allocations spike).
  const cap = Math.min(rawLen, 16384);
  const sample = s.slice(0, cap);
  const seen = new Set();
  let hits = 0;
  const total = Math.max(1, sample.length - 3);
  for (let i = 0; i < sample.length - 3; i += 2) {
    const gram = sample.slice(i, i + 4);
    if (seen.has(gram)) hits += 1;
    else seen.add(gram);
  }
  const uniqueRatio = Math.min(1, seen.size / Math.max(1, total / 2));
  const hitRatio = hits / Math.max(1, total / 2);
  const compressFactor = Math.max(0.24, Math.min(0.95, 0.34 + 0.56 * uniqueRatio - 0.16 * hitRatio));
  return Math.max(20, Math.round(18 + rawLen * compressFactor));
}

/**
 * Accurate gzip measurement using native CompressionStream when available, with sync estimate fallback.
 */
export async function measureGzipBytes(str) {
  const s = String(str ?? "");
  if (!s) return 0;
  if (typeof CompressionStream === "function" && typeof Blob === "function") {
    try {
      const stream = new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"));
      const buf = await new Response(stream).arrayBuffer();
      return buf.byteLength;
    } catch {
      return estimateGzipBytes(s);
    }
  }
  return estimateGzipBytes(s);
}

function roundNumberToken(token, precision) {
  const n = Number(token);
  if (!Number.isFinite(n)) return token;
  if (precision <= 0) {
    const rounded = Math.round(n);
    return Object.is(rounded, -0) ? "0" : String(rounded);
  }
  const factor = 10 ** precision;
  const rounded = Math.round((n + Number.EPSILON) * factor) / factor;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  let out = rounded.toFixed(precision);
  if (out.includes(".")) {
    out = out.replace(/\.?0+$/, "");
  }
  return out === "-0" ? "0" : out;
}

function roundNumericValue(value, precision) {
  return value.replace(/-?\d*\.\d+(?:e[-+]?\d+)?/gi, (match) => {
    if (/e/i.test(match)) return match;
    return roundNumberToken(match, precision);
  });
}

function stripEmptyContainers(svg) {
  let current = svg;
  let removed = 0;
  let changed = true;
  while (changed) {
    changed = false;
    current = current.replace(/<defs\b[^>]*>\s*<\/defs>/gi, () => {
      removed += 1;
      changed = true;
      return "";
    });
    current = current.replace(/<defs\b[^>]*\/>/gi, () => {
      removed += 1;
      changed = true;
      return "";
    });
    current = current.replace(/<g\b([^>]*)>\s*<\/g>/gi, (full, attrs) => {
      if (STRUCTURAL_G_ATTRS.test(attrs)) return full;
      removed += 1;
      changed = true;
      return "";
    });
    current = current.replace(/<g\b([^>]*)\/>/gi, (full, attrs) => {
      if (STRUCTURAL_G_ATTRS.test(attrs)) return full;
      removed += 1;
      changed = true;
      return "";
    });
  }
  return { svg: current, removed };
}

export function sanitizeSvgWarnings(svg) {
  const s = String(svg ?? "");
  const details = [];

  const scriptMatches = s.match(/<script\b/gi);
  if (scriptMatches) {
    details.push({
      severity: "critical",
      rule: "script-tag",
      count: scriptMatches.length,
      message: `Contains ${scriptMatches.length} <script> tag(s) — preview is safely sandboxed via <img> blob URL.`,
    });
  }

  const handlerMatches = s.match(/\son[a-z]+\s*=/gi);
  if (handlerMatches) {
    details.push({
      severity: "critical",
      rule: "inline-handler",
      count: handlerMatches.length,
      message: `Contains ${handlerMatches.length} inline event handler attribute(s) (on*) — never inline untrusted SVGs directly into HTML.`,
    });
  }

  const jsHrefMatches = s.match(/(?:xlink:href|href)\s*=\s*(?:"\s*javascript:|'\s*javascript:|javascript:)/gi);
  if (jsHrefMatches) {
    details.push({
      severity: "critical",
      rule: "javascript-uri",
      count: jsHrefMatches.length,
      message: `Contains ${jsHrefMatches.length} javascript: URI inside href attribute.`,
    });
  }

  const foreignMatches = s.match(/<foreignObject\b/gi);
  if (foreignMatches) {
    details.push({
      severity: "warning",
      rule: "foreign-object",
      count: foreignMatches.length,
      message: `Contains ${foreignMatches.length} <foreignObject> element(s) — review before embedding in apps.`,
    });
  }

  const dataHtmlMatches = s.match(/(?:xlink:href|href)\s*=\s*["']\s*data:text\/html/gi);
  if (dataHtmlMatches) {
    details.push({
      severity: "critical",
      rule: "data-html-uri",
      count: dataHtmlMatches.length,
      message: `Contains ${dataHtmlMatches.length} data:text/html URI inside href attribute.`,
    });
  }

  return details;
}

export function inspectSvgMeta(svgInput) {
  const s = String(svgInput ?? "");
  if (!s.trim() || !/<svg\b/i.test(s)) {
    return {
      valid: false,
      viewBox: null,
      width: null,
      height: null,
      elementCount: 0,
      nodeCount: 0,
      pathCount: 0,
      hasTitle: false,
      hasDesc: false,
      hasCurrentColor: false,
    };
  }
  const svgTagMatch = s.match(/<svg\b([^>]*)>/i);
  const rootAttrs = svgTagMatch ? svgTagMatch[1] : "";
  const attr = (name) => {
    const m = rootAttrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
    return m ? (m[1] !== undefined ? m[1] : m[2]).trim() : null;
  };
  const elements = s.match(/<[A-Za-z_][A-Za-z0-9:._-]*\b/g) || [];
  const comments = s.match(/<!--[\s\S]*?-->/g) || [];
  const paths = s.match(/<path\b/gi) || [];

  return {
    valid: true,
    viewBox: attr("viewBox"),
    width: attr("width"),
    height: attr("height"),
    elementCount: elements.length,
    nodeCount: elements.length + comments.length,
    pathCount: paths.length,
    hasTitle: /<title\b/i.test(s),
    hasDesc: /<desc\b/i.test(s),
    hasCurrentColor: /\b(?:fill|stroke)\s*=\s*["']currentColor["']/i.test(s),
  };
}

function isConvertiblePaint(val) {
  const trimmed = String(val ?? "").trim().toLowerCase();
  if (!trimmed || trimmed === "none" || trimmed === "transparent" || trimmed === "currentcolor" || trimmed === "inherit") {
    return false;
  }
  if (trimmed.startsWith("url(")) return false;
  return true;
}

/**
 * Optimize and minify an SVG string safely using pure JavaScript.
 */
export function optimizeSvg(input, options = {}) {
  const opts = {
    stripXmlDecl: true,
    stripComments: true,
    stripMetadata: true,
    removeEmpty: true,
    minifyWhitespace: true,
    collapsePrecision: true,
    precision: 2,
    keepViewBox: true,
    convertToCurrentColor: false,
    stripTitleDesc: false,
    ...options,
  };

  const original = String(input ?? "");
  const originalBytes = byteLength(original);
  const originalGzipBytes = estimateGzipBytes(original);
  const warningDetails = sanitizeSvgWarnings(original);
  const warnings = warningDetails.map((d) => d.message);
  const stats = {
    removedXmlDecl: 0,
    removedComments: 0,
    removedMetadata: 0,
    removedEmpty: 0,
    removedEditorAttrs: 0,
    convertedCurrentColor: 0,
  };

  if (!original.trim()) {
    return {
      svg: "",
      originalBytes,
      optimizedBytes: 0,
      savedBytes: originalBytes,
      savedPercent: 0,
      originalGzipBytes,
      gzipBytes: 0,
      savedGzipPercent: 0,
      stats,
      warnings,
      warningDetails,
      meta: inspectSvgMeta(""),
    };
  }

  let svg = original;

  if (opts.stripXmlDecl) {
    svg = svg.replace(/<\?xml[\s\S]*?\?>/gi, () => {
      stats.removedXmlDecl += 1;
      stats.removedMetadata += 1;
      return "";
    });
    svg = svg.replace(/<!DOCTYPE[\s\S]*?>/gi, () => {
      stats.removedXmlDecl += 1;
      stats.removedMetadata += 1;
      return "";
    });
  }

  if (opts.stripComments) {
    svg = svg.replace(/<!--[\s\S]*?-->/g, () => {
      stats.removedComments += 1;
      return "";
    });
  }

  if (opts.stripMetadata) {
    svg = svg.replace(/<metadata\b[^>]*>[\s\S]*?<\/metadata>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
    svg = svg.replace(/<sodipodi:namedview\b[^>]*>[\s\S]*?<\/sodipodi:namedview>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
    svg = svg.replace(/<sodipodi:namedview\b[^>]*\/>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
    svg = svg.replace(/<i:pgf\b[^>]*>[\s\S]*?<\/i:pgf>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
    svg = svg.replace(/<rdf:RDF\b[^>]*>[\s\S]*?<\/rdf:RDF>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
    svg = svg.replace(/<(?:inkscape|sodipodi|sketch|figma):[A-Za-z0-9_-]+\b[^>]*\/>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
  }

  if (opts.stripTitleDesc) {
    svg = svg.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
    svg = svg.replace(/<desc\b[^>]*>[\s\S]*?<\/desc>/gi, () => {
      stats.removedMetadata += 1;
      return "";
    });
  }

  const protectedBlocks = [];
  svg = svg.replace(/<(text|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (match) => {
    const idx = protectedBlocks.length;
    protectedBlocks.push(match);
    return `__FD_SVG_BLOCK_${idx}__`;
  });

  const precision = Math.min(6, Math.max(0, Math.round(Number(opts.precision) || 0)));
  const usesXlink = /\bxlink:href\s*=/i.test(svg);

  svg = svg.replace(/<([A-Za-z_][A-Za-z0-9:._-]*)(\s+[^>]*?)?(\/?)>/g, (full, tag, rawAttrs = "", slash = "") => {
    if (!rawAttrs) return `<${tag}${slash}>`;
    const attrRegex = /([A-Za-z_:][A-Za-z0-9:._-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    const kept = [];
    let m;
    while ((m = attrRegex.exec(rawAttrs)) !== null) {
      const name = m[1];
      const lower = name.toLowerCase();
      let val = m[2] !== undefined ? m[2] : m[3];

      if (lower === "viewbox" && opts.keepViewBox === false) {
        stats.removedEditorAttrs += 1;
        continue;
      }

      if (opts.stripMetadata) {
        if (EDITOR_XMLNS.includes(lower)) {
          stats.removedEditorAttrs += 1;
          continue;
        }
        if (lower === "xmlns:xlink" && !usesXlink) {
          stats.removedEditorAttrs += 1;
          continue;
        }
        if (EDITOR_ATTR_PREFIXES.some((p) => lower.startsWith(p))) {
          stats.removedEditorAttrs += 1;
          continue;
        }
        if (lower === "enable-background" || lower === "xml:space" || (lower === "version" && tag.toLowerCase() === "svg")) {
          stats.removedEditorAttrs += 1;
          continue;
        }
      }

      if (opts.convertToCurrentColor && (lower === "fill" || lower === "stroke") && isConvertiblePaint(val)) {
        val = "currentColor";
        stats.convertedCurrentColor += 1;
      }

      if (opts.convertToCurrentColor && lower === "style") {
        const replaced = val.replace(/\b(fill|stroke)\s*:\s*([^;]+)/gi, (decl, prop, pVal) => {
          if (isConvertiblePaint(pVal)) {
            stats.convertedCurrentColor += 1;
            return `${prop}: currentColor`;
          }
          return decl;
        });
        val = replaced;
      }

      if (opts.minifyWhitespace) {
        val = val.replace(/\s+/g, " ").trim();
      }
      if (opts.collapsePrecision && NUMERIC_ATTRS.has(name)) {
        val = roundNumericValue(val, precision);
      }

      kept.push(`${name}="${val}"`);
    }

    const attrStr = kept.length ? " " + kept.join(" ") : "";
    return `<${tag}${attrStr}${slash}>`;
  });

  svg = svg.replace(/__FD_SVG_BLOCK_(\d+)__/g, (_, idx) => protectedBlocks[Number(idx)] ?? "");

  if (opts.removeEmpty) {
    const stripped = stripEmptyContainers(svg);
    svg = stripped.svg;
    stats.removedEmpty = stripped.removed;
  }

  if (opts.minifyWhitespace) {
    const blocks2 = [];
    svg = svg.replace(/<(text|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (match) => {
      const idx = blocks2.length;
      blocks2.push(match);
      return `__FD_SVG_WS_${idx}__`;
    });
    svg = svg
      .replace(/>\s+</g, "><")
      .replace(/\s*\/>/g, "/>")
      .trim();
    svg = svg.replace(/__FD_SVG_WS_(\d+)__/g, (_, idx) => blocks2[Number(idx)] ?? "");
  } else {
    svg = svg.trim();
  }

  const optimizedBytes = byteLength(svg);
  const gzipBytes = estimateGzipBytes(svg);
  const savedBytes = Math.max(0, originalBytes - optimizedBytes);
  const savedPercent = originalBytes > 0
    ? Math.round(((originalBytes - optimizedBytes) / originalBytes) * 1000) / 10
    : 0;
  const savedGzipPercent = originalGzipBytes > 0
    ? Math.round(((originalGzipBytes - gzipBytes) / originalGzipBytes) * 1000) / 10
    : 0;

  return {
    svg,
    originalBytes,
    optimizedBytes,
    savedBytes,
    savedPercent,
    originalGzipBytes,
    gzipBytes,
    savedGzipPercent,
    stats,
    warnings,
    warningDetails,
    meta: inspectSvgMeta(svg),
  };
}

function kebabToCamel(str) {
  return str.replace(/[-:]([a-z])/g, (_, ch) => ch.toUpperCase());
}

function cssStyleToJsxObject(styleStr) {
  const entries = [];
  styleStr.split(";").forEach((decl) => {
    const colon = decl.indexOf(":");
    if (colon === -1) return;
    const prop = decl.slice(0, colon).trim();
    const val = decl.slice(colon + 1).trim();
    if (!prop || !val) return;
    const camel = prop.startsWith("--") ? JSON.stringify(prop) : kebabToCamel(prop.toLowerCase());
    const escapedVal = val.replace(/'/g, "\\'");
    entries.push(`${camel}: '${escapedVal}'`);
  });
  return `{{ ${entries.join(", ")} }}`;
}

function sanitizeComponentName(name) {
  const cleaned = String(name || "Icon").replace(/[^A-Za-z0-9_]/g, "");
  if (!cleaned) return "Icon";
  const base = /^[0-9]/.test(cleaned) ? `Icon${cleaned}` : cleaned;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/**
 * Convert an SVG markup string into a React JSX or TSX component snippet.
 */
export function svgToJsx(svgInput, options = {}) {
  const componentName = sanitizeComponentName(options.componentName || "Icon");
  const spreadProps = options.spreadProps !== false;
  const typescript = Boolean(options.typescript);
  let body = String(svgInput ?? "").trim();

  body = body.replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "");
  body = body.replace(/<!--[\s\S]*?-->/g, "").trim();

  if (!body) return "";

  let rootPatched = false;
  body = body.replace(/<([A-Za-z_][A-Za-z0-9:._-]*)(\s+[^>]*?)?(\/?)>/g, (full, tag, rawAttrs = "", slash = "") => {
    const attrRegex = /([A-Za-z_:][A-Za-z0-9:._-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    const attrs = [];
    let m;
    while ((m = attrRegex.exec(rawAttrs)) !== null) {
      const name = m[1];
      const lower = name.toLowerCase();
      const val = m[2] !== undefined ? m[2] : m[3];

      if (lower === "xmlns:xlink") continue;
      if (lower === "style") {
        attrs.push(`style=${cssStyleToJsxObject(val)}`);
        continue;
      }

      let jsxName;
      if (JSX_ATTR_MAP.has(lower)) {
        jsxName = JSX_ATTR_MAP.get(lower);
      } else if (lower.startsWith("data-") || lower.startsWith("aria-")) {
        jsxName = lower;
      } else if (name.includes("-") || name.includes(":")) {
        jsxName = kebabToCamel(name);
      } else {
        jsxName = name;
      }
      attrs.push(`${jsxName}="${val}"`);
    }

    if (!rootPatched && tag.toLowerCase() === "svg" && spreadProps) {
      attrs.push("{...props}");
      rootPatched = true;
    }

    const attrStr = attrs.length ? " " + attrs.join(" ") : "";
    return `<${tag}${attrStr}${slash}>`;
  });

  if (typescript) {
    return `import type { SVGProps } from "react";\n\nexport function ${componentName}(props: SVGProps<SVGSVGElement>) {\n  return (\n    ${body}\n  );\n}\n`;
  }
  return `export function ${componentName}(props) {\n  return (\n    ${body}\n  );\n}\n`;
}

export function svgToTsx(svgInput, options = {}) {
  return svgToJsx(svgInput, { ...options, typescript: true });
}

/**
 * Convert an SVG string into a Vue 3 Single File Component (.vue).
 */
export function svgToVueSfc(svgInput, options = {}) {
  const componentName = sanitizeComponentName(options.componentName || "Icon");
  const lang = options.lang === "js" ? "" : ' lang="ts"';
  let body = String(svgInput ?? "").trim();
  body = body.replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "");
  body = body.replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!body) return "";

  const withAttrs = body.replace(/<svg\b([^>]*)>/i, (full, attrs) => {
    if (/\bv-bind\s*=/i.test(attrs)) return full;
    return `<svg${attrs} v-bind="$attrs">`;
  });

  return `<script setup${lang}>\ndefineOptions({ name: "${componentName}" });\n</script>\n\n<template>\n  ${withAttrs}\n</template>\n`;
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  if (typeof globalThis.btoa === "function") {
    return globalThis.btoa(bin);
  }
  throw new Error("Base64 encoder unavailable.");
}

/**
 * Convert an SVG string into a CSS-ready UTF-8 or Base64 data URI and background-image snippet.
 */
export function svgToDataUri(svgInput, options = {}) {
  let clean = String(svgInput ?? "").trim();
  if (!clean) {
    return { dataUri: "", css: "" };
  }
  if (!/\bxmlns\s*=/i.test(clean)) {
    clean = clean.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (options.mode === "base64") {
    const b64 = utf8ToBase64(clean);
    const dataUri = `data:image/svg+xml;base64,${b64}`;
    const css = `background-image: url("${dataUri}");`;
    return { dataUri, css };
  }
  const encoded = clean
    .replace(/"/g, "'")
    .replace(/\s+/g, " ")
    .replace(/%/g, "%25")
    .replace(/#/g, "%23")
    .replace(/{/g, "%7B")
    .replace(/}/g, "%7D")
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E")
    .replace(/&/g, "%26");

  const dataUri = `data:image/svg+xml,${encoded}`;
  const css = `background-image: url("${dataUri}");`;
  return { dataUri, css };
}

export function svgToDataUriVariants(svgInput) {
  return {
    utf8: svgToDataUri(svgInput, { mode: "utf8" }),
    base64: svgToDataUri(svgInput, { mode: "base64" }),
  };
}
