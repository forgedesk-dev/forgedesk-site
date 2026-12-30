// Pure ES module for ForgeDesk SVG Optimizer, Minifier & JSX / CSS data-URI Converter.
// Zero DOM access so it runs identically in browsers and Node.js.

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

function roundNumberToken(token, precision) {
  const n = Number(token);
  if (!Number.isFinite(n)) return token;
  if (precision <= 0) {
    const rounded = Math.round(n);
    return Object.is(rounded, -0) ? "0" : String(rounded);
  }
  const factor = 10 ** precision;
  let rounded = Math.round((n + Number.EPSILON) * factor) / factor;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  let out = rounded.toFixed(precision);
  if (out.includes(".")) {
    out = out.replace(/\.?0+$/, "");
  }
  return out === "-0" ? "0" : out;
}

function roundNumericValue(value, precision) {
  // Replace floating/decimal numbers while leaving scientific notation or units intact.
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
    // Empty <defs> or whitespace-only <defs>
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
    // Empty <g> without meaningful structural/visual attributes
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

function detectSecurityWarnings(svg) {
  const warnings = [];
  if (/<script\b/i.test(svg)) {
    warnings.push("Contains <script> tag — preview is safely sandboxed via <img> blob URL.");
  }
  if (/\son[a-z]+\s*=/i.test(svg)) {
    warnings.push("Contains inline event handler attribute(s) (on*) — never inline untrusted SVGs directly into HTML.");
  }
  if (/(?:xlink:href|href)\s*=\s*["']\s*javascript:/i.test(svg)) {
    warnings.push("Contains javascript: URI inside href attribute.");
  }
  if (/<foreignObject\b/i.test(svg)) {
    warnings.push("Contains <foreignObject> — review before embedding in apps.");
  }
  return warnings;
}

/**
 * Optimize and minify an SVG string safely using pure JavaScript.
 */
export function optimizeSvg(input, options = {}) {
  const opts = {
    stripComments: true,
    stripMetadata: true,
    removeEmpty: true,
    minifyWhitespace: true,
    collapsePrecision: true,
    precision: 2,
    stripTitleDesc: false,
    ...options,
  };

  const original = String(input ?? "");
  const originalBytes = byteLength(original);
  const warnings = detectSecurityWarnings(original);
  const stats = {
    removedComments: 0,
    removedMetadata: 0,
    removedEmpty: 0,
    removedEditorAttrs: 0,
  };

  if (!original.trim()) {
    return {
      svg: "",
      originalBytes,
      optimizedBytes: 0,
      savedBytes: originalBytes,
      savedPercent: 0,
      stats,
      warnings,
    };
  }

  let svg = original;

  // Strip XML declaration and DOCTYPE
  svg = svg.replace(/<\?xml[\s\S]*?\?>/gi, () => {
    stats.removedMetadata += 1;
    return "";
  });
  svg = svg.replace(/<!DOCTYPE[\s\S]*?>/gi, () => {
    stats.removedMetadata += 1;
    return "";
  });

  // Strip XML comments
  if (opts.stripComments) {
    svg = svg.replace(/<!--[\s\S]*?-->/g, () => {
      stats.removedComments += 1;
      return "";
    });
  }

  // Strip metadata and editor-only elements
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

  // Protect <text> and <tspan> and <style> inner contents during whitespace/tag cleanup
  const protectedBlocks = [];
  svg = svg.replace(/<(text|style)\b[^>]*>[\s\S]*?<\/\1>/gi, (match) => {
    const idx = protectedBlocks.length;
    protectedBlocks.push(match);
    return `__FD_SVG_BLOCK_${idx}__`;
  });

  // Clean attributes inside start / self-closing tags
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

  // Restore protected blocks before removing empty containers
  svg = svg.replace(/__FD_SVG_BLOCK_(\d+)__/g, (_, idx) => protectedBlocks[Number(idx)] ?? "");

  if (opts.removeEmpty) {
    const stripped = stripEmptyContainers(svg);
    svg = stripped.svg;
    stats.removedEmpty = stripped.removed;
  }

  if (opts.minifyWhitespace) {
    // Re-protect <text> / <style> so inner spaces remain intact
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
  const savedBytes = Math.max(0, originalBytes - optimizedBytes);
  const savedPercent = originalBytes > 0
    ? Math.round(((originalBytes - optimizedBytes) / originalBytes) * 1000) / 10
    : 0;

  return {
    svg,
    originalBytes,
    optimizedBytes,
    savedBytes,
    savedPercent,
    stats,
    warnings,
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
  const startsWithNum = /^[0-9]/.test(cleaned);
  const base = startsWithNum ? `Icon${cleaned}` : cleaned;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

/**
 * Convert an SVG markup string into a React JSX component snippet.
 */
export function svgToJsx(svgInput, options = {}) {
  const componentName = sanitizeComponentName(options.componentName || "Icon");
  const spreadProps = options.spreadProps !== false;
  let body = String(svgInput ?? "").trim();

  // Strip XML declarations, doctypes, comments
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

  return `export function ${componentName}(props) {\n  return (\n    ${body}\n  );\n}\n`;
}

/**
 * Convert an SVG string into a CSS-ready UTF-8 data URI and background-image snippet.
 */
export function svgToDataUri(svgInput) {
  let clean = String(svgInput ?? "").trim();
  if (!clean) {
    return { dataUri: "", css: "" };
  }
  // Ensure xmlns exists so browsers render standalone SVG data URIs
  if (!/\bxmlns\s*=/i.test(clean)) {
    clean = clean.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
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
