// Pure, XSS-safe GFM Markdown parser, syntax highlighter, TOC builder & print template engine.
// Zero DOM access — safe to import identically in browsers and Node.js unit tests.

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function decodeBasicEntities(str) {
  let prev = "";
  let cur = String(str ?? "");
  // Loop up to 3 passes to defeat double/triple entity obfuscation (e.g., &amp;#x6a;avascript:)
  for (let pass = 0; pass < 3 && cur !== prev; pass++) {
    prev = cur;
    cur = cur
      .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      })
      .replace(/&#([0-9]+);?/g, (_, dec) => {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      })
      .replaceAll("&amp;", "&")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&quot;", '"')
      .replaceAll("&#39;", "'")
      .replaceAll("&apos;", "'")
      .replaceAll("&colon;", ":")
      .replaceAll("&tab;", "\t")
      .replaceAll("&newline;", "\n");
  }
  return cur;
}

/**
 * Strictly validates URLs to allow ONLY http:, https:, or mailto:.
 * Rejects javascript:, vbscript:, data:, file:, protocol-relative //, and entity obfuscations.
 */
export function sanitizeUrl(rawUrl) {
  if (rawUrl == null) return null;
  const decoded = decodeBasicEntities(String(rawUrl))
    .replace(/[\u0000-\u001F\u007F\s]+/g, "")
    .trim();
  if (!decoded || decoded.startsWith("//")) return null;

  try {
    const parsed = new URL(decoded);
    const proto = parsed.protocol.toLowerCase();
    if (proto === "http:" || proto === "https:") {
      if (!parsed.hostname) return null;
      return parsed.href;
    }
    if (proto === "mailto:") {
      return decoded.toLowerCase().startsWith("mailto:") && decoded.length > 7 ? decoded : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidHexColor(hex) {
  return typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

export function slugifyHeading(text) {
  const plain = String(text ?? "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_~]+/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return plain || "section";
}

function createSlugger() {
  const seen = new Map();
  return (text) => {
    const base = slugifyHeading(text);
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}

/** Extract heading outline (h1–h4) with unique deterministic anchor IDs. */
export function extractHeadings(markdown = "") {
  const src = String(markdown ?? "").replaceAll("\u0000", "").replace(/\r\n?/g, "\n");
  const lines = src.split("\n");
  const slugger = createSlugger();
  const headings = [];
  let inFence = null;

  for (const line of lines) {
    const fence = isFenceStart(line);
    if (!inFence && fence) {
      inFence = new RegExp(`^ {0,3}${fence.char}{${fence.len},}\\s*$`);
      continue;
    }
    if (inFence) {
      if (inFence.test(line)) inFence = null;
      continue;
    }
    const m = line.match(/^ {0,3}(#{1,4})\s+(.+?)\s*#*$/);
    if (m) {
      const level = m[1].length;
      const text = m[2].trim();
      const plainText = text
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/[*_~]+/g, "");
      headings.push({ level, text: plainText, id: slugger(text) });
    }
  }
  return headings;
}

export function buildTocHtml(headings = [], { minLevel = 2, maxLevel = 3 } = {}) {
  const items = headings.filter((h) => h.level >= minLevel && h.level <= maxLevel);
  if (items.length < 2) return "";
  const list = items
    .map((h) => {
      const indent = Math.max(0, h.level - minLevel);
      const safeId = h.id.replace(/[^a-z0-9-]/g, "");
      return `<li class="toc-l${indent}"><a href="#${safeId}">${escapeHtml(h.text)}</a></li>`;
    })
    .join("");
  return `<nav class="doc-toc" aria-label="Table of Contents"><div class="toc-title">Contents</div><ul>${list}</ul></nav>`;
}

export function getDocumentStats(markdown = "") {
  const src = String(markdown ?? "").replace(/\r\n?/g, "\n");
  const trimmed = src.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const chars = src.length;
  const charsNoSpaces = src.replace(/\s/g, "").length;
  const lines = src ? src.split("\n").length : 0;
  const readingTimeMin = words === 0 ? 0 : Math.max(1, Math.ceil(words / 220));
  const headings = extractHeadings(src);
  const codeBlocks = (src.match(/^ {0,3}(?:`{3,}|~{3,})/gm) || []).length;
  return {
    words,
    chars,
    charsNoSpaces,
    lines,
    readingTimeMin,
    headingsCount: headings.length,
    codeBlocksCount: Math.floor(codeBlocks / 2),
  };
}

/** Single-pass XSS-safe code syntax highlighter (no catastrophic regex backtracking). */
export function highlightCode(code = "", lang = "") {
  const src = String(code ?? "");
  const l = String(lang || "").toLowerCase();
  const supported = new Set(["js", "javascript", "ts", "typescript", "json", "py", "python", "bash", "sh", "sql", "css", "html"]);
  if (!supported.has(l)) return escapeHtml(src);

  const kwSets = {
    js: /\b(const|let|var|function|return|if|else|for|while|import|export|from|async|await|try|catch|new|class|true|false|null|undefined|type|interface)\b/,
    py: /\b(def|class|return|if|elif|else|for|while|import|from|as|try|except|with|True|False|None|async|await|and|or|not|in)\b/,
    sql: /\b(SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|JOIN|LEFT|INNER|ON|GROUP|BY|ORDER|LIMIT|AS|AND|OR|NULL|NOT|INT|TEXT|VARCHAR)\b/i,
    bash: /\b(if|then|fi|for|do|done|export|echo|cd|npm|node|git|curl|cat|ls)\b/,
  };

  let out = "";
  let i = 0;
  const n = src.length;
  const isHashComment = l === "py" || l === "python" || l === "bash" || l === "sh";
  const kwRe =
    l === "py" || l === "python"
      ? kwSets.py
      : l === "sql"
        ? kwSets.sql
        : l === "bash" || l === "sh"
          ? kwSets.bash
          : kwSets.js;

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    // Comments
    if ((ch === "/" && next === "/" && l !== "json" && l !== "sql") || (isHashComment && ch === "#") || (l === "sql" && ch === "-" && next === "-")) {
      let end = src.indexOf("\n", i);
      if (end === -1) end = n;
      out += `<span class="tok-com">${escapeHtml(src.slice(i, end))}</span>`;
      i = end;
      continue;
    }
    if (ch === "/" && next === "*" && l !== "py" && l !== "python" && l !== "bash" && l !== "sh") {
      let end = src.indexOf("*/", i + 2);
      end = end === -1 ? n : end + 2;
      out += `<span class="tok-com">${escapeHtml(src.slice(i, end))}</span>`;
      i = end;
      continue;
    }

    // Strings
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === quote) { j++; break; }
        j++;
      }
      const token = src.slice(i, j);
      // JSON property keys vs values
      if (l === "json" && quote === '"') {
        let k = j;
        while (k < n && (src[k] === " " || src[k] === "\t")) k++;
        if (src[k] === ":") {
          out += `<span class="tok-key">${escapeHtml(token)}</span>`;
          i = j;
          continue;
        }
      }
      out += `<span class="tok-str">${escapeHtml(token)}</span>`;
      i = j;
      continue;
    }

    // HTML tags
    if (l === "html" && ch === "<") {
      let end = src.indexOf(">", i + 1);
      end = end === -1 ? n : end + 1;
      out += `<span class="tok-kw">${escapeHtml(src.slice(i, end))}</span>`;
      i = end;
      continue;
    }

    // Numbers
    if (/\d/.test(ch) && (i === 0 || !/[A-Za-z_]/.test(src[i - 1]))) {
      let j = i + 1;
      while (j < n && /[\d._xXa-fA-F]/.test(src[j])) j++;
      out += `<span class="tok-num">${escapeHtml(src.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Identifiers / keywords
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
      const word = src.slice(i, j);
      if (l === "json" && (word === "true" || word === "false" || word === "null")) {
        out += `<span class="tok-kw">${escapeHtml(word)}</span>`;
      } else if (l !== "json" && l !== "html" && l !== "css" && kwRe.test(word) && kwRe.exec(word)[0] === word) {
        out += `<span class="tok-kw">${escapeHtml(word)}</span>`;
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }
  return out;
}

function renderInline(rawLine) {
  let text = String(rawLine ?? "").replaceAll("\u0000", "");

  // 1. Extract inline code spans before escaping.
  const codeTokens = [];
  text = text.replace(/(`+)([^`]+?)\1/g, (_, _ticks, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000C${idx}\u0000`;
  });

  // 2. Escape ALL remaining raw HTML tags and attributes.
  let out = escapeHtml(text);

  // 3. Neutralize markdown images ![alt](url) to avoid tracking pixels or XSS attrs.
  out = out.replace(/!\[([^\[\]]*)\]\([^)]*\)/g, (_, alt) => {
    return alt ? `<span class="img-alt">[Image: ${alt}]</span>` : "";
  });

  // 4. Links [label](url) — strictly allow http/https/mailto only.
  const linkTokens = [];
  out = out.replace(/\[([^\[\]]+)\]\(([^()\s]+(?:\([^()]*\)[^()\s]*)?)\)/g, (_, label, rawUrl) => {
    const safe = sanitizeUrl(rawUrl);
    if (!safe) return label;
    const idx = linkTokens.length;
    const isMail = safe.toLowerCase().startsWith("mailto:");
    const attrs = isMail
      ? `href="${escapeHtml(safe)}"`
      : `href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer"`;
    linkTokens.push(`<a ${attrs}>${label}</a>`);
    return `\u0000L${idx}\u0000`;
  });

  // 5. Strong / Emphasis / Strikethrough
  out = out.replace(/\*\*\*([^*\n]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  out = out.replace(/___([^_\n]+?)___/g, "<strong><em>$1</em></strong>");
  out = out.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, "$1<strong>$2</strong>");
  out = out.replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
  out = out.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, "$1<em>$2</em>");
  out = out.replace(/~~([^~\n]+?)~~/g, "<del>$1</del>");

  // 6. Restore links & inline code
  out = out.replace(/\u0000L(\d+)\u0000/g, (_, i) => linkTokens[Number(i)] || "");
  out = out.replace(/\u0000C(\d+)\u0000/g, (_, i) => codeTokens[Number(i)] || "");
  return out;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  // Support escaped pipe \|
  const cells = [];
  let cur = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (trimmed[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(sepLine) {
  return splitTableRow(sepLine).map((c) => {
    const left = c.startsWith(":");
    const right = c.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return "";
  });
}

function isHorizontalRule(line) {
  return /^ {0,3}(?:([-*_])\s*){3,}$/.test(line);
}

function isFenceStart(line) {
  const m = line.match(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/);
  if (!m) return null;
  const marker = m[1];
  const info = m[2].trim().split(/\s+/)[0] || "";
  const safeLang = info.replace(/[^A-Za-z0-9_-]/g, "");
  return { char: marker[0], len: marker.length, lang: safeLang };
}

function isListItem(line) {
  const ul = line.match(/^(\s*)[-+*]\s+(.+)$/);
  if (ul) return { type: "ul", indent: ul[1].length, text: ul[2] };
  const ol = line.match(/^(\s*)\d+[.)]\s+(.+)$/);
  if (ol) return { type: "ol", indent: ol[1].length, text: ol[2] };
  return null;
}

function renderListBlock(items, startIndent) {
  const html = [];
  let i = 0;
  while (i < items.length) {
    const cur = items[i];
    const tag = cur.type;
    html.push(`<${tag}>`);
    while (i < items.length && items[i].type === tag && items[i].indent <= startIndent + 1) {
      const item = items[i];
      const task = item.text.match(/^\[([ xX])\]\s+(.*)$/);
      const inner = task
        ? `<input type="checkbox" disabled${task[1].toLowerCase() === "x" ? " checked" : ""} aria-label="Task item" /> ${renderInline(task[2])}`
        : renderInline(item.text);
      const cls = task ? ` class="task-item"` : "";
      i++;
      const nested = [];
      while (i < items.length && items[i].indent > item.indent + 1) {
        nested.push(items[i]);
        i++;
      }
      if (nested.length) {
        html.push(`<li${cls}>${inner}${renderListBlock(nested, nested[0].indent)}</li>`);
      } else {
        html.push(`<li${cls}>${inner}</li>`);
      }
    }
    html.push(`</${tag}>`);
    if (i < items.length && items[i].indent <= startIndent + 1 && items[i].type !== tag) continue;
    else if (i < items.length && items[i].indent > startIndent + 1) break;
  }
  return html.join("");
}

/**
 * Convert Markdown to sanitized GFM HTML.
 * Supports options `{ includeToc = false, syntaxHighlight = true }`.
 */
export function markdownToHtml(markdown = "", { includeToc = false, syntaxHighlight = true } = {}) {
  const src = String(markdown ?? "").replaceAll("\u0000", "").replace(/\r\n?/g, "\n");
  const lines = src.split("\n");
  const html = [];
  const slugger = createSlugger();
  let tocInserted = false;
  const tocHtml = includeToc ? buildTocHtml(extractHeadings(src)) : "";
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i++;
      continue;
    }

    // Fenced code blocks
    const fence = isFenceStart(line);
    if (fence) {
      const codeLines = [];
      i++;
      const closeRe = new RegExp(`^ {0,3}${fence.char}{${fence.len},}\\s*$`);
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const rawCode = codeLines.join("\n");
      const cls = fence.lang ? ` class="language-${fence.lang}"` : "";
      const langBadge = fence.lang ? `<span class="code-lang">${escapeHtml(fence.lang)}</span>` : "";
      const body = syntaxHighlight ? highlightCode(rawCode, fence.lang) : escapeHtml(rawCode);
      html.push(`<pre>${langBadge}<code${cls}>${body}</code></pre>`);
      continue;
    }

    // Headings with deterministic anchor IDs
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      const level = heading[1].length;
      const id = slugger(heading[2]);
      html.push(`<h${level} id="${id}">${renderInline(heading[2])}</h${level}>`);
      if (includeToc && tocHtml && !tocInserted && level === 1) {
        html.push(tocHtml);
        tocInserted = true;
      }
      i++;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      html.push("<hr />");
      i++;
      continue;
    }

    // GFM Table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      const aligns = parseTableAlignments(lines[i + 1]);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const colCount = Math.max(headers.length, aligns.length);
      const thead = headers
        .map((h, idx) => `<th${aligns[idx] ? ` style="text-align:${aligns[idx]}"` : ""}>${renderInline(h)}</th>`)
        .join("");
      const tbody = bodyRows
        .map((row) => {
          const cells = [];
          for (let c = 0; c < colCount; c++) {
            cells.push(`<td${aligns[c] ? ` style="text-align:${aligns[c]}"` : ""}>${renderInline(row[c] ?? "")}</td>`);
          }
          return `<tr>${cells.join("")}</tr>`;
        })
        .join("\n");
      html.push(`<div class="table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`);
      continue;
    }

    // Blockquotes & GitHub-style Callouts ([!NOTE], [!TIP], [!WARNING], [!IMPORTANT], [!CAUTION])
    if (/^ {0,3}>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^ {0,3}>\s?/, ""));
        i++;
      }
      const first = quoteLines[0] || "";
      const callout = first.match(/^\[!(NOTE|TIP|WARNING|IMPORTANT|CAUTION)\]\s*$/i);
      if (callout) {
        const kind = callout[1].toLowerCase();
        const inner = markdownToHtml(quoteLines.slice(1).join("\n"), { includeToc: false, syntaxHighlight });
        html.push(`<div class="callout callout-${kind}"><div class="callout-label">${callout[1].toUpperCase()}</div>${inner}</div>`);
      } else {
        html.push(`<blockquote>${markdownToHtml(quoteLines.join("\n"), { includeToc: false, syntaxHighlight })}</blockquote>`);
      }
      continue;
    }

    // Lists (with nested bullet/task support)
    const firstItem = isListItem(line);
    if (firstItem) {
      const collected = [];
      while (i < lines.length) {
        const cur = isListItem(lines[i]);
        if (!cur) break;
        collected.push(cur);
        i++;
      }
      html.push(renderListBlock(collected, collected[0].indent));
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !isFenceStart(lines[i]) &&
      !/^ {0,3}#{1,6}\s+/.test(lines[i]) &&
      !isHorizontalRule(lines[i]) &&
      !/^ {0,3}>/.test(lines[i]) &&
      !isListItem(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    html.push(`<p>${paraLines.map((l) => renderInline(l)).join("<br />\n")}</p>`);
  }

  if (includeToc && tocHtml && !tocInserted) {
    html.unshift(tocHtml);
  }
  return html.join("\n");
}

export const TEMPLATES = {
  resume: {
    id: "resume",
    name: "Swiss Modern Resume",
    description: "Clean single-column ATS-friendly resume with hairline dividers and crisp typographic rhythm.",
  },
  executive: {
    id: "executive",
    name: "Executive Compact",
    description: "High-density authoritative layout crafted to fit senior leadership resumes neatly onto 1 page.",
  },
  memo: {
    id: "memo",
    name: "Editorial Memo",
    description: "Comfortable business memo, SOP, or proposal template with styled callouts, TOC, and tables.",
  },
};

export const MARGIN_PRESETS = {
  compact: { id: "compact", label: "Compact (10mm)", pageMm: "10mm", padPx: "22px 26px" },
  normal: { id: "normal", label: "Normal (15mm)", pageMm: "15mm", padPx: "34px 40px" },
  spacious: { id: "spacious", label: "Spacious (22mm)", pageMm: "22mm", padPx: "46px 52px" },
};

export const PAGE_SIZES = {
  A4: { id: "A4", label: "A4 (210 × 297mm)", css: "A4" },
  Letter: { id: "Letter", label: "Letter (8.5 × 11in)", css: "letter" },
};

export function getTemplateCss(
  templateId = "resume",
  { accentHex = "#1d4ed8", fontScale = 1, marginPreset = "normal", pageSize = "A4" } = {}
) {
  const accent = isValidHexColor(accentHex) ? accentHex.trim() : "#1d4ed8";
  const scale = Math.min(1.25, Math.max(0.8, Number(fontScale) || 1));
  const m = MARGIN_PRESETS[marginPreset] || MARGIN_PRESETS.normal;
  const p = PAGE_SIZES[pageSize] || PAGE_SIZES.A4;

  const base = `
    :root { --accent: ${accent}; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #09090b; }
    body {
      font-family: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
      font-size: ${(10 * scale).toFixed(2)}pt;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    a { color: var(--accent); text-decoration: none; border-bottom: 1px solid rgba(29, 78, 216, 0.22); }
    a:hover { border-bottom-color: var(--accent); }
    code {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.87em;
      background: #f4f4f5;
      padding: 1px 5px;
      border-radius: 4px;
      color: #09090b;
    }
    pre {
      position: relative;
      background: #f8fafc;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 14px 16px;
      overflow-x: auto;
      font-size: 0.84em;
      line-height: 1.5;
      margin: 12px 0;
    }
    pre code { background: none; padding: 0; border-radius: 0; }
    .code-lang {
      position: absolute;
      top: 6px;
      right: 10px;
      font-family: "JetBrains Mono", ui-monospace, monospace;
      font-size: 0.72em;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
    }
    .tok-kw { color: #1d4ed8; font-weight: 600; }
    .tok-str { color: #047857; }
    .tok-num { color: #b45309; }
    .tok-key { color: #0f766e; font-weight: 600; }
    .tok-com { color: #71717a; font-style: italic; }
    blockquote {
      margin: 12px 0;
      padding: 8px 14px;
      border-left: 3px solid var(--accent);
      background: #f8fafc;
      color: #334155;
      border-radius: 0 6px 6px 0;
    }
    blockquote p { margin: 0; }
    .callout {
      margin: 12px 0;
      padding: 10px 14px;
      border-radius: 6px;
      border-left: 3px solid var(--accent);
      background: #f8fafc;
      font-size: 0.94em;
    }
    .callout p { margin: 4px 0 0; }
    .callout-label { font-size: 0.72em; font-weight: 700; letter-spacing: 0.08em; color: var(--accent); }
    .callout-warning, .callout-caution { border-left-color: #b45309; background: #fffbeb; }
    .callout-warning .callout-label, .callout-caution .callout-label { color: #b45309; }
    .callout-tip { border-left-color: #047857; background: #ecfdf5; }
    .callout-tip .callout-label { color: #047857; }
    .doc-toc {
      margin: 14px 0 18px;
      padding: 10px 14px;
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      background: #fafafa;
      font-size: 0.88em;
    }
    .toc-title { font-weight: 700; font-size: 0.78em; text-transform: uppercase; letter-spacing: 0.07em; color: #52525b; margin-bottom: 6px; }
    .doc-toc ul { margin: 0; padding: 0; list-style: none; }
    .doc-toc li { margin: 3px 0; }
    .doc-toc .toc-l1 { padding-left: 14px; font-size: 0.94em; }
    .doc-toc .toc-l2 { padding-left: 28px; font-size: 0.9em; }
    .table-wrap { overflow-x: auto; margin: 12px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 0.91em; font-variant-numeric: tabular-nums; }
    th, td { border: 1px solid #e4e4e7; padding: 7px 10px; text-align: left; vertical-align: top; }
    th { background: #f4f4f5; font-weight: 600; color: #09090b; }
    hr { border: 0; border-top: 1px solid #e4e4e7; margin: 14px 0; }
    .task-item { list-style: none; margin-left: -16px; }
    .img-alt { font-style: italic; color: #52525b; }
    .doc { max-width: 820px; margin: 0 auto; padding: ${m.padPx}; }
    @page { size: ${p.css}; margin: ${m.pageMm}; }
    @media print {
      body { padding: 0; }
      .doc { max-width: none; padding: 0; }
      a { color: #09090b; border-bottom: none; }
      pre, blockquote, .callout, table, tr, .doc-toc { break-inside: avoid; }
      h1, h2, h3 { break-after: avoid; }
    }
  `;

  if (templateId === "executive") {
    return (
      base +
      `
      .doc { font-size: ${(9.2 * scale).toFixed(2)}pt; line-height: 1.38; }
      h1 {
        font-size: 1.85em;
        letter-spacing: -0.025em;
        margin: 0 0 3px;
        padding-bottom: 6px;
        border-bottom: 2.5px solid var(--accent);
        color: #09090b;
      }
      h1 + p {
        font-size: 0.9em;
        color: #3f3f46;
        margin: 5px 0 10px;
      }
      h2 {
        font-size: 0.84em;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: #09090b;
        margin: 13px 0 5px;
        padding: 3px 0 3px 8px;
        border-left: 3px solid var(--accent);
        background: #f4f4f5;
      }
      h3 { font-size: 0.98em; margin: 8px 0 1px; color: #09090b; }
      h3 + p { font-size: 0.86em; color: #52525b; margin: 0 0 3px; }
      p { margin: 0 0 5px; color: #18181b; }
      ul, ol { margin: 3px 0 7px; padding-left: 18px; }
      li { margin: 1.5px 0; color: #18181b; }
    `
    );
  }

  if (templateId === "memo") {
    return (
      base +
      `
      .doc { font-size: ${(10.4 * scale).toFixed(2)}pt; line-height: 1.62; max-width: 760px; }
      h1 {
        font-size: 1.9em;
        line-height: 1.18;
        letter-spacing: -0.03em;
        margin: 0 0 10px;
        color: #09090b;
        border-bottom: 2px solid var(--accent);
        padding-bottom: 8px;
      }
      h2 { font-size: 1.26em; margin: 22px 0 8px; color: #09090b; letter-spacing: -0.015em; }
      h3 { font-size: 1.04em; margin: 16px 0 5px; color: #27272a; }
      p { margin: 0 0 10px; color: #27272a; }
      ul, ol { margin: 6px 0 12px; padding-left: 22px; }
      li { margin: 3px 0; }
    `
    );
  }

  // Swiss Modern Resume (default)
  return (
    base +
    `
    .doc { font-size: ${(9.8 * scale).toFixed(2)}pt; line-height: 1.44; }
    h1 {
      font-size: 2.05em;
      letter-spacing: -0.035em;
      margin: 0 0 4px;
      color: #09090b;
    }
    h1 + p {
      color: #52525b;
      font-size: 0.92em;
      margin: 0 0 12px;
      padding-bottom: 10px;
      border-bottom: 2px solid #09090b;
    }
    h2 {
      font-size: 0.85em;
      text-transform: uppercase;
      letter-spacing: 0.09em;
      color: var(--accent);
      margin: 15px 0 6px;
      padding-bottom: 3px;
      border-bottom: 1px solid #e4e4e7;
    }
    h3 { font-size: 1.0em; margin: 10px 0 2px; color: #09090b; }
    h3 + p { color: #52525b; font-size: 0.88em; margin: 0 0 4px; }
    p { margin: 0 0 6px; color: #27272a; }
    ul, ol { margin: 4px 0 9px; padding-left: 19px; }
    li { margin: 2px 0; color: #27272a; }
  `
  );
}

export function buildStandaloneHtml({
  markdown = "",
  title = "Document",
  template = "resume",
  accentHex = "#1d4ed8",
  fontScale = 1,
  marginPreset = "normal",
  pageSize = "A4",
  includeToc = false,
  syntaxHighlight = true,
} = {}) {
  const tpl = TEMPLATES[template] ? template : "resume";
  const safeTitle = escapeHtml(String(title || "Document").trim() || "Document");
  const body = markdownToHtml(markdown, { includeToc, syntaxHighlight });
  const css = getTemplateCss(tpl, { accentHex, fontScale, marginPreset, pageSize });
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>${css}</style>
</head>
<body>
  <article class="doc doc-${tpl}">
${body}
  </article>
</body>
</html>
`;
}

export const PRESETS = {
  resume: {
    id: "preset-resume",
    title: "Avery Patel — Senior Product Designer",
    template: "resume",
    accentHex: "#1d4ed8",
    includeToc: false,
    markdown: `# Avery Patel
Senior Product Designer · Austin, TX · [avery@example.com](mailto:avery@example.com) · [Portfolio](https://example.com)

## Summary
Product designer with 7+ years crafting B2B SaaS workflows, accessible design systems, and data-dense utilities. Experienced partnering directly with engineering from user discovery through shipped production UI.

## Experience

### Lead Product Designer — Northstar Ops
*2023 – Present · Remote*
- Redesigned billing and invoice onboarding, raising self-serve activation by **28%** in two quarters.
- Architected a token-driven component library shared across 4 web apps (\`Figma\` + \`React\`), cutting UI defects by **40%**.
- Mentored 3 mid-level designers through weekly critique and accessibility office hours.

### Product Designer — Ledgerline Software
*2020 – 2023 · Austin, TX*
- Owned invoice automation and reconciliation views used daily by **18,000+ small businesses**.
- Simplified tax & multi-currency setup, reducing billing support tickets by **34%**.

## Technical Skills
| Domain | Tools & Capabilities |
| :--- | :--- |
| Product Design | Figma, Design Systems, Rapid Prototyping, WCAG 2.2 AA |
| Research | Usability Studies, Jobs-to-be-Done, Funnel Diagnostics |
| Frontend Craft | HTML, CSS Tokens, Git, JavaScript Fundamentals |

## Education
**B.S. in Interaction Design** — University of Texas at Austin *(2015 – 2019)*
`,
  },
  executive: {
    id: "preset-exec",
    title: "Jordan Reyes — VP of Engineering",
    template: "executive",
    accentHex: "#0f172a",
    includeToc: false,
    markdown: `# Jordan Reyes
VP of Engineering · San Francisco, CA · [jordan@example.com](mailto:jordan@example.com) · [LinkedIn](https://example.com/in/jordan)

## Executive Profile
Engineering leader scaling distributed SaaS platforms from Series A to **$45M ARR**. Known for reliability discipline, crisp product delivery, and building high-retention engineering orgs (5 to 60+ engineers).

## Leadership Highlights
- **Platform Reliability:** Cut p95 API latency by **61%** and sustained **99.98%** uptime across multi-region cloud clusters.
- **Velocity:** Introduced trunk-based delivery and automated release gates, lifting deploy frequency from bi-weekly to **14x/day**.
- **Efficiency:** Optimized compute & observability spend, saving **$1.4M annually** while doubling throughput.

## Career History

### VP of Engineering — Meridian Cloud
*2022 – Present · San Francisco, CA*
- Leading 6 product squads, Platform Infrastructure, and AppSec across US & EU hubs.
- Drove SOC 2 Type II certification and enterprise SSO rollout unlocking 18 Fortune 1000 contracts.

### Director of Engineering — VectorPay
*2019 – 2022 · Seattle, WA*
- Scaled real-time ledger processing from 8k to **140k transactions/min** with zero data-loss incidents.
- Established engineering career ladders and raised internal promotion rate to 32% YoY.

## Education & Credentials
**M.S. Computer Science** — University of Washington · **AWS Solutions Architect**
`,
  },
  memo: {
    id: "preset-memo",
    title: "Q1 Product Launch Readiness Memo",
    template: "memo",
    accentHex: "#047857",
    includeToc: true,
    markdown: `# Product Launch Readiness Memo

**To:** Executive & Operations Team
**From:** Product Lead
**Date:** December 30, 2026
**Subject:** Go-live checklist for v2.4 Reporting Suite

> [!IMPORTANT]
> Core features are feature-complete and passing automated QA. Two low-risk documentation items remain before the scheduled January 12 rollout.

## Milestone Status

| Workstream | Owner | Status | Target Date |
| :--- | :--- | :---: | ---: |
| CSV & PDF Exports | Engineering | Complete | Jan 03 |
| Security Audit | AppSec | Complete | Jan 05 |
| Help Center Guides | Docs | In Progress | Jan 09 |
| Customer Notice | Support | Scheduled | Jan 10 |

## Rollout Checklist
- [x] Verify regression suite passes cleanly on staging
- [x] Confirm zero critical WCAG contrast issues
  - [x] Verified light and dark mode surfaces
  - [x] Verified keyboard focus navigation
- [ ] Publish migration FAQ and changelog
- [ ] Notify pilot accounts 72 hours prior

## Sample Webhook Payload
\`\`\`json
{
  "event": "report.exported",
  "format": "pdf",
  "rows": 1420,
  "checksumVerified": true
}
\`\`\`

> [!TIP]
> Teams can export legacy CSV snapshots directly from the workspace menu before migrating.

---

Questions or blockers? Email [ops@example.com](mailto:ops@example.com) or review the [release notes](https://example.com/releases).
`,
  },
};
