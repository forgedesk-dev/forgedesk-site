// Pure, XSS-safe Markdown-to-HTML converter and print template builder for ForgeDesk Markdown Studio.
// Safe to import in both browser ES modules and Node.js unit tests (zero DOM access).

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function decodeBasicEntities(str) {
  return String(str ?? "")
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
    .replaceAll("&colon;", ":");
}

/**
 * Validates and normalizes URLs strictly to http:, https:, or mailto:.
 * Rejects javascript:, vbscript:, data:, protocol-relative //, and obfuscated schemes.
 */
export function sanitizeUrl(rawUrl) {
  if (rawUrl == null) return null;
  // Decode any HTML entities, strip ASCII control characters (e.g. \t, \n, \r, \0), and trim.
  const decoded = decodeBasicEntities(String(rawUrl))
    .replace(/[\u0000-\u001F\u007F]+/g, "")
    .trim();
  if (!decoded) return null;

  // Reject protocol-relative URLs or whitespace inside scheme.
  if (decoded.startsWith("//")) return null;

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

function renderInline(rawLine) {
  // Strip NUL so internal placeholders can never collide with user input.
  let text = String(rawLine ?? "").replaceAll("\u0000", "");

  // 1. Extract inline code spans before escaping or formatting.
  const codeTokens = [];
  text = text.replace(/(`+)([^`]+?)\1/g, (_, _ticks, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code.trim().length === 0 ? code : code)}</code>`);
    return `\u0000C${idx}\u0000`;
  });

  // 2. Escape ALL remaining raw HTML tags and quotes.
  let out = escapeHtml(text);

  // 3. Links: [label](url) — allow only safe http/https/mailto URLs.
  // Protect generated <a> tags so emphasis rules don't touch href attributes.
  const linkTokens = [];
  out = out.replace(/\[([^\[\]]+)\]\(([^()\s]+(?:\([^()]*\)[^()\s]*)?)\)/g, (_, label, rawUrl) => {
    const safe = sanitizeUrl(rawUrl);
    if (!safe) {
      return label; // Reject unsafe URL; render only escaped plain text.
    }
    const idx = linkTokens.length;
    const isMail = safe.toLowerCase().startsWith("mailto:");
    const attrs = isMail
      ? `href="${escapeHtml(safe)}"`
      : `href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer"`;
    linkTokens.push(`<a ${attrs}>${label}</a>`);
    return `\u0000L${idx}\u0000`;
  });

  // Also neutralize markdown image syntax ![alt](url) into safe alt text (no external tracking pixels).
  out = out.replace(/!\[([^\[\]]*)\]\([^)]*\)/g, (_, alt) => {
    return alt ? `<span class="img-alt">[Image: ${alt}]</span>` : "";
  });

  // 4. Strong / Emphasis / Strikethrough (safe on escaped text).
  out = out.replace(/\*\*\*([^*\n]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  out = out.replace(/___([^_\n]+?)___/g, "<strong><em>$1</em></strong>");
  out = out.replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, "$1<strong>$2</strong>");
  out = out.replace(/\*([^*\n]+?)\*/g, "<em>$1</em>");
  out = out.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, "$1<em>$2</em>");
  out = out.replace(/~~([^~\n]+?)~~/g, "<del>$1</del>");

  // 5. Restore protected link tokens (allowing emphasis inside link text if user wrote [**bold**](https://...)).
  out = out.replace(/\u0000L(\d+)\u0000/g, (_, i) => {
    const tag = linkTokens[Number(i)] || "";
    return tag;
  });

  // 6. Restore inline code tokens last.
  out = out.replace(/\u0000C(\d+)\u0000/g, (_, i) => codeTokens[Number(i)] || "");

  return out;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-{3,}:?$/.test(c));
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

export function markdownToHtml(markdown = "") {
  const src = String(markdown ?? "")
    .replaceAll("\u0000", "")
    .replace(/\r\n?/g, "\n");
  const lines = src.split("\n");
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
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
      if (i < lines.length) i++; // consume closing fence
      const cls = fence.lang ? ` class="language-${fence.lang}"` : "";
      html.push(`<pre><code${cls}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // Headings (# .. ######)
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      html.push("<hr />");
      i++;
      continue;
    }

    // GFM Table (header row + separator row)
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
        .map((h, idx) => {
          const align = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : "";
          return `<th${align}>${renderInline(h)}</th>`;
        })
        .join("");
      const tbody = bodyRows
        .map((row) => {
          const cells = [];
          for (let c = 0; c < colCount; c++) {
            const align = aligns[c] ? ` style="text-align:${aligns[c]}"` : "";
            cells.push(`<td${align}>${renderInline(row[c] ?? "")}</td>`);
          }
          return `<tr>${cells.join("")}</tr>`;
        })
        .join("\n");
      html.push(
        `<div class="table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`
      );
      continue;
    }

    // Blockquote
    if (/^ {0,3}>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^ {0,3}>\s?/, ""));
        i++;
      }
      html.push(`<blockquote>${markdownToHtml(quoteLines.join("\n"))}</blockquote>`);
      continue;
    }

    // Lists (unordered or ordered, single level with nested task checkbox support)
    const firstItem = isListItem(line);
    if (firstItem) {
      const tag = firstItem.type;
      const items = [];
      while (i < lines.length) {
        const cur = isListItem(lines[i]);
        if (!cur || cur.type !== tag) break;
        const task = cur.text.match(/^\[([ xX])\]\s+(.*)$/);
        if (task) {
          const checked = task[1].toLowerCase() === "x" ? " checked" : "";
          items.push(
            `<li class="task-item"><input type="checkbox" disabled${checked} aria-label="Task item" /> ${renderInline(task[2])}</li>`
          );
        } else {
          items.push(`<li>${renderInline(cur.text)}</li>`);
        }
        i++;
      }
      html.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }

    // Paragraph (collect consecutive plain lines)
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

  return html.join("\n");
}

export const TEMPLATES = {
  resume: {
    id: "resume",
    name: "Modern Resume",
    description: "Clean single-column ATS-friendly resume with crisp divider rules and balanced print margins.",
  },
  memo: {
    id: "memo",
    name: "Clean Memo / Doc",
    description: "Editorial business memo, SOP, or proposal layout with comfortable reading width and styled tables.",
  },
};

export function getTemplateCss(templateId = "resume") {
  const base = `
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #0f172a; }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    a { color: #1d4ed8; text-decoration: none; border-bottom: 1px solid rgba(29, 78, 216, 0.25); }
    a:hover { border-bottom-color: #1d4ed8; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.88em;
      background: #f1f5f9;
      padding: 1px 5px;
      border-radius: 4px;
      color: #0f172a;
    }
    pre {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 12px 14px;
      overflow-x: auto;
      font-size: 0.86rem;
      line-height: 1.45;
      margin: 12px 0;
    }
    pre code { background: none; padding: 0; border-radius: 0; }
    blockquote {
      margin: 12px 0;
      padding: 8px 14px;
      border-left: 3px solid #2563eb;
      background: #f8fafc;
      color: #334155;
    }
    blockquote p { margin: 0; }
    .table-wrap { overflow-x: auto; margin: 14px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; color: #0f172a; }
    hr { border: 0; border-top: 1px solid #cbd5e1; margin: 16px 0; }
    .task-item { list-style: none; margin-left: -18px; }
    .img-alt { font-style: italic; color: #475569; }
    @page { margin: 14mm; }
    @media print {
      body { padding: 0; }
      .doc { max-width: none; padding: 0; box-shadow: none; border: none; }
      a { color: #0f172a; border-bottom: none; }
      pre, blockquote, table, tr { break-inside: avoid; }
      h1, h2, h3 { break-after: avoid; }
    }
  `;

  if (templateId === "memo") {
    return (
      base +
      `
      .doc {
        max-width: 760px;
        margin: 0 auto;
        padding: 36px 40px;
        font-size: 10.5pt;
        line-height: 1.62;
      }
      h1 {
        font-size: 1.9rem;
        line-height: 1.2;
        letter-spacing: -0.02em;
        margin: 0 0 10px;
        color: #0f172a;
        border-bottom: 2px solid #2563eb;
        padding-bottom: 8px;
      }
      h2 {
        font-size: 1.28rem;
        margin: 22px 0 8px;
        color: #1e293b;
        letter-spacing: -0.01em;
      }
      h3 { font-size: 1.05rem; margin: 16px 0 6px; color: #334155; }
      p { margin: 0 0 10px; color: #1e293b; }
      ul, ol { margin: 6px 0 12px; padding-left: 22px; }
      li { margin: 3px 0; }
    `
    );
  }

  // Modern Resume template
  return (
    base +
    `
    .doc {
      max-width: 800px;
      margin: 0 auto;
      padding: 28px 34px;
      font-size: 9.8pt;
      line-height: 1.44;
    }
    h1 {
      font-size: 2rem;
      letter-spacing: -0.03em;
      margin: 0 0 4px;
      color: #0f172a;
    }
    h1 + p {
      color: #475569;
      font-size: 0.94rem;
      margin-bottom: 12px;
      padding-bottom: 10px;
      border-bottom: 2px solid #0f172a;
    }
    h2 {
      font-size: 0.9rem;
      text-transform: uppercase;
      letter-spacing: 0.09em;
      color: #1d4ed8;
      margin: 16px 0 6px;
      padding-bottom: 3px;
      border-bottom: 1px solid #cbd5e1;
    }
    h3 {
      font-size: 1.01rem;
      margin: 10px 0 2px;
      color: #0f172a;
    }
    h3 + p {
      color: #475569;
      font-size: 0.9rem;
      margin: 0 0 4px;
    }
    p { margin: 0 0 7px; color: #1e293b; }
    ul, ol { margin: 4px 0 9px; padding-left: 19px; }
    li { margin: 2px 0; color: #1e293b; }
    hr { margin: 12px 0; }
  `
  );
}

export function buildStandaloneHtml({ markdown = "", title = "Document", template = "resume" } = {}) {
  const tpl = TEMPLATES[template] ? template : "resume";
  const safeTitle = escapeHtml(String(title || "Document").trim() || "Document");
  const body = markdownToHtml(markdown);
  const css = getTemplateCss(tpl);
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
    title: "Avery Patel — Product Designer Resume",
    template: "resume",
    markdown: `# Avery Patel
Senior Product Designer · Austin, TX · [avery@example.com](mailto:avery@example.com) · [Portfolio](https://example.com)

## Summary
Product designer with 7+ years building B2B SaaS workflows, accessible design systems, and data-heavy interfaces. Comfortable partnering directly with engineering from discovery through shipped code.

## Experience

### Lead Product Designer — Northstar Ops
*2023 – Present · Remote*
- Redesigned onboarding and billing flows, increasing self-serve activation by **28%** in two quarters.
- Built a token-based component library shared across 4 web apps (\`Figma\` + \`React\`), cutting UI QA bugs by 40%.
- Mentored 3 mid-level designers through weekly critique and design-systems office hours.

### Product Designer — Ledgerline Software
*2020 – 2023 · Austin, TX*
- Owned invoice automation and reconciliation views used daily by **18,000+ small businesses**.
- Partnered with support to simplify tax settings, reducing billing tickets by **34%**.

## Skills
| Category | Tools & Methods |
| :--- | :--- |
| Design | Figma, Prototyping, Design Systems, WCAG 2.2 AA |
| Research | Usability Testing, Jobs-to-be-Done, Funnel Analytics |
| Delivery | HTML/CSS, Design Tokens, Git, Agile Sprints |

## Education
**B.S. in Interaction Design** — University of Texas at Austin *(2015 – 2019)*
`,
  },
  memo: {
    title: "Q1 Product Launch Memo",
    template: "memo",
    markdown: `# Product Launch Readiness Memo

**To:** Executive & Operations Team
**From:** Product Lead
**Date:** December 30, 2026
**Subject:** Go-live checklist for v2.4 Reporting Suite

> **TL;DR:** Core features are feature-complete and passing QA. Two low-risk documentation items remain before the scheduled January 12 rollout.

## Milestone Status

| Workstream | Owner | Status | Target Date |
| :--- | :--- | :---: | ---: |
| CSV & PDF Exports | Engineering | Complete | Jan 03 |
| Security Review | AppSec | Complete | Jan 05 |
| Help Center Guides | Docs | In Progress | Jan 09 |
| Customer Notice | Support | Scheduled | Jan 10 |

## Rollout Checklist
- [x] Verify automated regression suite passes on staging
- [x] Confirm zero critical accessibility warnings
- [ ] Publish migration FAQ and changelog
- [ ] Send opt-in beta notice to pilot accounts

## Sample Webhook Payload
\`\`\`json
{
  "event": "report.exported",
  "format": "pdf",
  "rows": 1420
}
\`\`\`

---

Questions or blockers? Reply directly to [ops@example.com](mailto:ops@example.com) or review the [release notes](https://example.com/releases).
`,
  },
};
