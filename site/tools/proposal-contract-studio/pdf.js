// ForgeDesk Proposal & Contract Studio — zero-dependency multi-page vector PDF generator.
// Produces a real %PDF-1.4 binary (A4 595.28 x 841.89 pt) with Helvetica / Helvetica-Bold /
// Helvetica-Oblique standard fonts, automatic pagination, wrapped narrative, tier cards,
// tables, clauses, signature blocks, page numbers and valid xref offsets.
// Pure ES module — runs identically in the browser and in Node.js unit tests.

import {
  getMode,
  getCurrency,
  providerDisplayName,
  clientDisplayName,
  projectDisplayName,
  cleanText,
  parseRichText,
  parseDeliverables,
  formatMinorPdf,
  formatLongDate,
  validUntilIso,
  formatPctValue,
  scaledPctToNumber,
  parsePctScaled,
  toMinorUnits,
  renderClauseText,
  calculateTotals,
  documentBaseName,
  slugify,
} from "./tool.js";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 48;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const TOP_Y = 54;
const BOTTOM_Y = 786;

const INK = [0.04, 0.04, 0.05];
const BODY = [0.22, 0.22, 0.25];
const MUTED = [0.36, 0.36, 0.4];
const SOFT = [0.5, 0.5, 0.55];
const BORDER = [0.86, 0.86, 0.89];
const FAINT = [0.945, 0.945, 0.955];
const WHITE = [1, 1, 1];
const ACCENT = [0.114, 0.306, 0.847];
const ACCENT_SOFT = [0.957, 0.973, 1.0];
const SUCCESS = [0.024, 0.373, 0.275];
const SUCCESS_SOFT = [0.925, 0.992, 0.961];
const SUCCESS_BORDER = [0.65, 0.95, 0.82];
const WARN_BG = [1.0, 0.984, 0.922];
const WARN_BORDER = [0.988, 0.827, 0.302];
const WARN_TEXT = [0.573, 0.251, 0.055];

/* Helvetica AFM character widths (1/1000 em) for ASCII 32..126 */
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
/* Helvetica-Bold AFM character widths for ASCII 32..126 */
const HELV_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

const SYMBOL_MAP = {
  "₹": "INR ", "€": "EUR ", "£": "GBP ", "¥": "JPY ",
  "—": "-", "–": "-", "‒": "-", "−": "-", "‐": "-",
  "•": "-", "·": "-", "“": '"', "”": '"', "‘": "'", "’": "'", "‚": ",", "„": '"',
  "…": "...", "×": "x", "→": "->", "←": "<-", "≤": "<=", "≥": ">=", "≠": "!=",
  "✓": "v", "✔": "v", "©": "(c)", "®": "(R)", "™": "TM", "\u00a0": " ", "\t": "  ",
  "\u2028": "\n", "\u2029": "\n", "\u200b": "",
};

/** Transliterate arbitrary Unicode into printable ASCII safe for PDF literal strings. */
export function toPdfAscii(input) {
  const s = String(input ?? "").replace(/\r\n?/g, "\n");
  let out = "";
  for (const ch of s) {
    if (ch === "\n") {
      out += "\n";
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(SYMBOL_MAP, ch)) {
      out += SYMBOL_MAP[ch];
      continue;
    }
    const code = ch.codePointAt(0);
    if (code >= 32 && code <= 126) {
      out += ch;
      continue;
    }
    if (code < 32) continue;
    const decomposed = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (decomposed && /^[\x20-\x7E]+$/.test(decomposed)) {
      out += decomposed;
    } else {
      out += "?";
    }
  }
  return out;
}

/** Escape an ASCII string for use inside a PDF literal string (...) */
export function pdfLiteral(text) {
  return toPdfAscii(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/\n+/g, " ");
}

function fmtColor(rgb) {
  return `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)}`;
}

/** Measure the width of a string in points using Helvetica AFM metrics. */
export function measureText(text, size, bold = false) {
  const s = toPdfAscii(text).replace(/\n/g, " ");
  const table = bold ? HELV_BOLD : HELV;
  let units = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    units += code >= 32 && code <= 126 ? table[code - 32] : 556;
  }
  return (units * size) / 1000;
}

/** Word-wrap text into lines that fit maxWidth (points). Honors explicit newlines. */
export function wrapPdfText(text, maxWidth, size, bold = false) {
  const out = [];
  const paragraphs = toPdfAscii(text).split("\n");
  for (const para of paragraphs) {
    const clean = para.replace(/\s+/g, " ").trim();
    if (!clean) {
      out.push("");
      continue;
    }
    const words = clean.split(" ");
    let cur = "";
    for (const rawWord of words) {
      const test = cur ? `${cur} ${rawWord}` : rawWord;
      if (measureText(test, size, bold) <= maxWidth) {
        cur = test;
        continue;
      }
      if (cur) {
        out.push(cur);
        cur = "";
      }
      let word = rawWord;
      while (measureText(word, size, bold) > maxWidth && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && measureText(word.slice(0, cut), size, bold) > maxWidth) cut -= 1;
        out.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      cur = word;
    }
    if (cur) out.push(cur);
  }
  return out.length ? out : [""];
}

class Doc {
  constructor(header) {
    this.header = header;
    this.pages = [];
    this.ops = [];
    this.y = TOP_Y;
    this.newPage(false);
  }

  newPage(continuation) {
    this.ops = [];
    this.pages.push(this.ops);
    if (continuation) {
      this.text(this.header.left, MARGIN_X, 30, { size: 7.8, bold: true, color: MUTED });
      this.text(this.header.right, PAGE_W - MARGIN_X, 30, { size: 7.8, bold: true, color: ACCENT, align: "right" });
      this.hline(MARGIN_X, 39, PAGE_W - MARGIN_X, 39, { color: BORDER, lw: 0.5 });
      this.y = TOP_Y;
    } else {
      this.y = TOP_Y;
    }
  }

  ensure(h) {
    if (this.y + h > BOTTOM_Y) {
      this.newPage(true);
      return true;
    }
    return false;
  }

  text(str, x, baselineTopY, { size = 9.5, bold = false, italic = false, color = INK, align = "left" } = {}) {
    const safe = pdfLiteral(str);
    if (!safe) return;
    const w = measureText(safe, size, bold);
    let drawX = x;
    if (align === "right") drawX = x - w;
    else if (align === "center") drawX = x - w / 2;
    const font = bold ? "F2" : italic ? "F3" : "F1";
    this.ops.push(
      `BT /${font} ${size} Tf ${fmtColor(color)} rg 1 0 0 1 ${drawX.toFixed(2)} ${(PAGE_H - baselineTopY).toFixed(2)} Tm (${safe}) Tj ET`
    );
  }

  rect(x, yTop, w, h, { fill = null, stroke = null, lw = 0.6 } = {}) {
    const py = PAGE_H - yTop - h;
    let op = "S";
    if (fill && stroke) op = "B";
    else if (fill) op = "f";
    let s = `q ${lw} w`;
    if (fill) s += ` ${fmtColor(fill)} rg`;
    if (stroke) s += ` ${fmtColor(stroke)} RG`;
    s += ` ${x.toFixed(2)} ${py.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op} Q`;
    this.ops.push(s);
  }

  hline(x1, yTop, x2, yTop2, { color = BORDER, lw = 0.5 } = {}) {
    this.ops.push(
      `q ${lw} w ${fmtColor(color)} RG ${x1.toFixed(2)} ${(PAGE_H - yTop).toFixed(2)} m ${x2.toFixed(2)} ${(PAGE_H - yTop2).toFixed(2)} l S Q`
    );
  }

  circle(cx, cyTop, r, color = ACCENT) {
    const cy = PAGE_H - cyTop;
    const k = 0.5523 * r;
    const p = (v) => v.toFixed(2);
    this.ops.push(
      `q ${fmtColor(color)} rg ` +
        `${p(cx - r)} ${p(cy)} m ` +
        `${p(cx - r)} ${p(cy + k)} ${p(cx - k)} ${p(cy + r)} ${p(cx)} ${p(cy + r)} c ` +
        `${p(cx + k)} ${p(cy + r)} ${p(cx + r)} ${p(cy + k)} ${p(cx + r)} ${p(cy)} c ` +
        `${p(cx + r)} ${p(cy - k)} ${p(cx + k)} ${p(cy - r)} ${p(cx)} ${p(cy - r)} c ` +
        `${p(cx - k)} ${p(cy - r)} ${p(cx - r)} ${p(cy - k)} ${p(cx - r)} ${p(cy)} c f Q`
    );
  }
}

/* ------------------------------------------------------------------ */
/* Content blocks                                                      */
/* ------------------------------------------------------------------ */

function drawSectionTitle(doc, title) {
  // Keep a section heading together with at least a few lines of following content.
  doc.ensure(78);
  doc.y += 6;
  doc.text(title.toUpperCase(), MARGIN_X, doc.y + 9.4, { size: 9.4, bold: true, color: ACCENT });
  doc.y += 9.4 + 5.5;
  doc.hline(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, { color: BORDER, lw: 0.6 });
  doc.y += 13;
}

/** Draw narrative / clause body: paragraphs, hard line breaks, and "- " bullets. */
function drawRichText(doc, text, { size = 9.3, color = BODY, indent = 0, width = CONTENT_W } = {}) {
  const leading = size * 1.45;
  const blocks = parseRichText(text);
  for (const b of blocks) {
    if (b.type === "bullet") {
      const lines = wrapPdfText(b.text, width - 13, size, false);
      lines.forEach((ln, idx) => {
        doc.ensure(leading);
        const baseline = doc.y + size;
        if (idx === 0) doc.circle(MARGIN_X + indent + 3, baseline - size * 0.3, 1.35, ACCENT);
        doc.text(ln, MARGIN_X + indent + 12, baseline, { size, color });
        doc.y += leading;
      });
      doc.y += 1.5;
    } else if (b.text === "") {
      doc.y += leading * 0.42;
    } else {
      const lines = wrapPdfText(b.text, width, size, false);
      for (const ln of lines) {
        doc.ensure(leading);
        doc.text(ln, MARGIN_X + indent, doc.y + size, { size, color });
        doc.y += leading;
      }
    }
  }
}

function drawBulletList(doc, items, { size = 8.8, indent = 0, width = CONTENT_W, color = BODY } = {}) {
  const leading = size * 1.42;
  for (const item of items) {
    const lines = wrapPdfText(item, width - 13, size, false);
    lines.forEach((ln, idx) => {
      doc.ensure(leading);
      const baseline = doc.y + size;
      if (idx === 0) doc.circle(MARGIN_X + indent + 3, baseline - size * 0.3, 1.35, ACCENT);
      doc.text(ln, MARGIN_X + indent + 12, baseline, { size, color });
      doc.y += leading;
    });
    doc.y += 1.5;
  }
}

function drawWarnBox(doc, message) {
  const size = 8.3;
  const lines = wrapPdfText(message, CONTENT_W - 20, size, false);
  const h = 14 + lines.length * 11.4;
  doc.ensure(h + 6);
  doc.rect(MARGIN_X, doc.y, CONTENT_W, h, { fill: WARN_BG, stroke: WARN_BORDER, lw: 0.6 });
  lines.forEach((ln, i) => doc.text(ln, MARGIN_X + 10, doc.y + 15 + i * 11.4, { size, color: WARN_TEXT }));
  doc.y += h + 8;
}

function drawTable(doc, { columns, rows }) {
  const size = 8.6;
  const leading = 11.2;
  const padX = 5;
  const totalW = columns.reduce((a, c) => a + c.width, 0);
  const scale = CONTENT_W / totalW;
  const cols = columns.map((c) => ({ ...c, w: c.width * scale }));

  const drawHeader = () => {
    const headerH = 19;
    doc.rect(MARGIN_X, doc.y, CONTENT_W, headerH, { fill: FAINT, stroke: BORDER, lw: 0.5 });
    let x = MARGIN_X;
    for (const c of cols) {
      const align = c.align === "right" ? "right" : "left";
      const tx = align === "right" ? x + c.w - padX : x + padX;
      doc.text(String(c.label).toUpperCase(), tx, doc.y + 12.4, { size: 7.1, bold: true, color: MUTED, align });
      x += c.w;
    }
    doc.y += headerH;
  };

  drawHeader();
  for (const row of rows) {
    const cellLines = row.map((cell, i) => wrapPdfText(String(cell ?? ""), cols[i].w - padX * 2, size, Boolean(cols[i].bold)));
    const maxLines = Math.max(1, ...cellLines.map((c) => c.length));
    const rowH = maxLines * leading + 9;
    if (doc.y + rowH > BOTTOM_Y) {
      doc.newPage(true);
      drawHeader();
    }
    const rowTop = doc.y;
    let x = MARGIN_X;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      const align = c.align === "right" ? "right" : "left";
      const tx = align === "right" ? x + c.w - padX : x + padX;
      cellLines[i].forEach((ln, li) => {
        doc.text(ln, tx, rowTop + 5 + size + li * leading, {
          size,
          bold: Boolean(c.bold),
          color: c.color || INK,
          align,
        });
      });
      x += c.w;
    }
    doc.y = rowTop + rowH;
    doc.hline(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, { color: FAINT, lw: 0.5 });
  }
}

function drawSummaryRows(doc, rows) {
  for (const row of rows) {
    if (row.style === "total") {
      doc.ensure(26);
      doc.rect(MARGIN_X, doc.y + 2, CONTENT_W, 22, { fill: FAINT, stroke: ACCENT, lw: 0.8 });
      doc.text(row.label, MARGIN_X + 9, doc.y + 16.2, { size: 9.6, bold: true, color: INK });
      doc.text(row.value, PAGE_W - MARGIN_X - 9, doc.y + 16.2, { size: 10.2, bold: true, color: ACCENT, align: "right" });
      doc.y += 30;
    } else {
      doc.ensure(18);
      const isDue = row.style === "due";
      doc.text(row.label, MARGIN_X + 2, doc.y + 11, { size: 9, bold: isDue, color: isDue ? ACCENT : BODY });
      doc.text(row.value, PAGE_W - MARGIN_X - 2, doc.y + 11, { size: 9, bold: isDue, color: isDue ? ACCENT : INK, align: "right" });
      doc.y += 16;
      doc.hline(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, { color: FAINT, lw: 0.5 });
    }
  }
  doc.y += 4;
}

/* ------------------------------------------------------------------ */
/* Tier cards                                                          */
/* ------------------------------------------------------------------ */

function prepareTier(tier, selectedId, currency) {
  const gap = 10;
  const cardW = (CONTENT_W - gap * 2) / 3;
  const pad = 9;
  const innerW = cardW - pad * 2;
  const nameLines = wrapPdfText(cleanText(tier.name) || "Unnamed package", innerW, 10, true);
  const priceLines = wrapPdfText(formatMinorPdf(toMinorUnits(tier.price), currency), innerW, 12.2, true);
  const timeLines = wrapPdfText(cleanText(tier.timeline) || "Timeline TBD", innerW, 8, false);
  const deliverables = parseDeliverables(tier.deliverables);
  const bulletBlocks = deliverables.map((d) => wrapPdfText(d, innerW - 9, 7.9, false));
  const badges = [];
  if (tier.recommended) badges.push({ text: "RECOMMENDED", bg: SUCCESS_SOFT, fg: SUCCESS });
  if (tier.id === selectedId) badges.push({ text: "SELECTED", bg: ACCENT, fg: WHITE });
  return { tier, nameLines, priceLines, timeLines, bulletBlocks, badges, isSelected: tier.id === selectedId };
}

function tierCardHeight(p, hasBadges) {
  let h = 9;
  if (hasBadges) h += 16;
  h += p.nameLines.length * 12.6 + 2;
  h += p.priceLines.length * 15 + 3;
  h += p.timeLines.length * 10.2 + 6;
  h += 4 + 8;
  if (p.bulletBlocks.length) {
    for (const bl of p.bulletBlocks) h += bl.length * 10.2 + 2.5;
  } else {
    h += 10.2;
  }
  h += 9;
  return h;
}

function drawTiersStacked(doc, prepared, currency) {
  prepared.forEach((p, idx) => {
    doc.ensure(58);
    if (idx > 0) {
      doc.y += 4;
      doc.hline(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, { color: BORDER, lw: 0.5 });
      doc.y += 12;
    }
    const name = cleanText(p.tier.name) || "Unnamed package";
    doc.text(name, MARGIN_X, doc.y + 10.4, { size: 10.4, bold: true, color: INK });
    doc.text(formatMinorPdf(toMinorUnits(p.tier.price), currency), PAGE_W - MARGIN_X, doc.y + 10.4, {
      size: 10.4,
      bold: true,
      color: p.isSelected ? ACCENT : INK,
      align: "right",
    });
    doc.y += 15;
    const tagBits = [];
    if (p.isSelected) tagBits.push("Selected package");
    if (p.tier.recommended) tagBits.push("Recommended");
    tagBits.push(cleanText(p.tier.timeline) || "Timeline TBD");
    doc.text(tagBits.join("  ·  "), MARGIN_X, doc.y + 8, { size: 8, color: MUTED });
    doc.y += 12;
    if (p.bulletBlocks.length) {
      drawBulletList(doc, parseDeliverables(p.tier.deliverables), { size: 8.4, indent: 0, width: CONTENT_W });
    } else {
      doc.text("Deliverables to be confirmed.", MARGIN_X, doc.y + 8.2, { size: 8.2, color: SOFT });
      doc.y += 12;
    }
    doc.y += 3;
  });
}

function drawTiers(doc, tiers, selectedId, currency) {
  const gap = 10;
  const cardW = (CONTENT_W - gap * 2) / 3;
  const pad = 9;
  const prepared = tiers.map((t) => prepareTier(t, selectedId, currency));
  const hasBadges = prepared.some((p) => p.badges.length > 0);
  const cardH = Math.max(...prepared.map((p) => tierCardHeight(p, hasBadges)));
  const maxCardH = BOTTOM_Y - TOP_Y - 6;
  if (cardH > maxCardH) {
    drawTiersStacked(doc, prepared, currency);
    return;
  }
  doc.ensure(cardH + 4);
  const top = doc.y;
  prepared.forEach((p, idx) => {
    const x = MARGIN_X + idx * (cardW + gap);
    doc.rect(x, top, cardW, cardH, {
      fill: p.isSelected ? ACCENT_SOFT : WHITE,
      stroke: p.isSelected ? ACCENT : BORDER,
      lw: p.isSelected ? 1.1 : 0.6,
    });
    let y = top + 9;
    if (hasBadges) {
      let bx = x + pad;
      for (const b of p.badges) {
        const bw = measureText(b.text, 6.2, true) + 9;
        doc.rect(bx, y, bw, 11.2, { fill: b.bg, stroke: b.bg, lw: 0.3 });
        doc.text(b.text, bx + 4.5, y + 8, { size: 6.2, bold: true, color: b.fg });
        bx += bw + 4;
      }
      y += 16;
    }
    for (const ln of p.nameLines) {
      doc.text(ln, x + pad, y + 10, { size: 10, bold: true, color: INK });
      y += 12.6;
    }
    y += 2;
    for (const ln of p.priceLines) {
      doc.text(ln, x + pad, y + 12.2, { size: 12.2, bold: true, color: p.isSelected ? ACCENT : INK });
      y += 15;
    }
    y += 3;
    for (const ln of p.timeLines) {
      doc.text(ln, x + pad, y + 8, { size: 8, color: MUTED });
      y += 10.2;
    }
    y += 6;
    doc.hline(x + pad, y + 4, x + cardW - pad, y + 4, { color: p.isSelected ? ACCENT : BORDER, lw: 0.5 });
    y += 4 + 8;
    if (p.bulletBlocks.length) {
      p.bulletBlocks.forEach((bl) => {
        bl.forEach((ln, li) => {
          if (li === 0) doc.circle(x + pad + 2.4, y + 7.9 - 7.9 * 0.3, 1.2, ACCENT);
          doc.text(ln, x + pad + 8, y + 7.9, { size: 7.9, color: BODY });
          y += 10.2;
        });
        y += 2.5;
      });
    } else {
      doc.text("Deliverables to be confirmed.", x + pad, y + 7.9, { size: 7.9, color: SOFT });
      y += 10.2;
    }
  });
  doc.y = top + cardH + 10;
}

function drawScopeBox(doc, tier, currency) {
  const pad = 12;
  const innerW = CONTENT_W - pad * 2;
  const deliverables = parseDeliverables(tier.deliverables);
  const nameLines = wrapPdfText(cleanText(tier.name) || "Selected package", innerW - 120, 11.6, true);
  const priceStr = formatMinorPdf(toMinorUnits(tier.price), currency);
  const timeLines = wrapPdfText(cleanText(tier.timeline) || "Timeline TBD", innerW, 8.3, false);
  const bulletBlocks = deliverables.map((d) => wrapPdfText(d, innerW - 12, 8.8, false));

  let h = pad + nameLines.length * 14 + 4 + timeLines.length * 10.4 + 8 + 6;
  if (bulletBlocks.length) bulletBlocks.forEach((bl) => { h += bl.length * 11 + 2.5; });
  else h += 12;
  h += pad;

  if (h > BOTTOM_Y - 80) {
    // Very long deliverable list: flow without the tinted box so nothing gets clipped.
    doc.ensure(44);
    doc.text(cleanText(tier.name) || "Selected package", MARGIN_X, doc.y + 11, { size: 11.4, bold: true, color: INK });
    doc.text(priceStr, PAGE_W - MARGIN_X, doc.y + 11, { size: 11.4, bold: true, color: ACCENT, align: "right" });
    doc.y += 15;
    for (const ln of wrapPdfText(cleanText(tier.timeline) || "Timeline TBD", CONTENT_W, 8.3, false)) {
      doc.ensure(11);
      doc.text(ln, MARGIN_X, doc.y + 8.3, { size: 8.3, color: MUTED });
      doc.y += 10.4;
    }
    doc.y += 4;
    if (deliverables.length) drawBulletList(doc, deliverables, { size: 8.8, indent: 0, width: CONTENT_W });
    else {
      doc.text("Deliverables to be confirmed.", MARGIN_X, doc.y + 8.6, { size: 8.6, color: SOFT });
      doc.y += 12;
    }
    doc.y += 4;
    return;
  }

  doc.ensure(h + 4);
  const top = doc.y;
  doc.rect(MARGIN_X, top, CONTENT_W, h, { fill: [0.975, 0.98, 0.992], stroke: BORDER, lw: 0.6 });
  let y = top + pad;
  for (const ln of nameLines) {
    doc.text(ln, MARGIN_X + pad, y + 11, { size: 11.4, bold: true, color: INK });
    y += 14;
  }
  doc.text(priceStr, PAGE_W - MARGIN_X - pad, top + pad + 11, { size: 11.4, bold: true, color: ACCENT, align: "right" });
  y += 4;
  for (const ln of timeLines) {
    doc.text(ln, MARGIN_X + pad, y + 8.3, { size: 8.3, color: MUTED });
    y += 10.4;
  }
  y += 6;
  doc.hline(MARGIN_X + pad, y + 4, PAGE_W - MARGIN_X - pad, y + 4, { color: BORDER, lw: 0.5 });
  y += 4 + 8;
  if (bulletBlocks.length) {
    bulletBlocks.forEach((bl) => {
      bl.forEach((ln, li) => {
        if (li === 0) doc.circle(MARGIN_X + pad + 2.6, y + 8.8 - 8.8 * 0.3, 1.3, ACCENT);
        doc.text(ln, MARGIN_X + pad + 9, y + 8.8, { size: 8.8, color: BODY });
        y += 11;
      });
      y += 2.5;
    });
  } else {
    doc.text("Deliverables to be confirmed.", MARGIN_X + pad, y + 8.8, { size: 8.8, color: SOFT });
    y += 12;
  }
  doc.y = top + h + 6;
}

/* ------------------------------------------------------------------ */
/* Signatures                                                          */
/* ------------------------------------------------------------------ */

function drawSignatures(doc, state) {
  const sig = state.signature || {};
  const sp = sig.provider || {};
  const sc = sig.client || {};
  const accepted = Boolean(sig.accepted);
  const boxW = (CONTENT_W - 12) / 2;
  const boxH = 126;

  const disclaimerText =
    "E-signature & legal notice: Typed signatures record each party's intent to sign, but they are not cryptographic or qualified electronic signatures. This document was generated with ForgeDesk Proposal & Contract Studio as general information - it is not legal advice. Consult a qualified attorney before signing agreements of significant value.";
  const dLines = wrapPdfText(disclaimerText, CONTENT_W - 20, 7.4, false);
  const dH = 20 + (dLines.length - 1) * 9.6;

  const acceptLine = "Client accepts this document and agrees to the scope, fees, payment schedule, and terms stated above.";
  const acceptLines = wrapPdfText(acceptLine, CONTENT_W - 40, 7.5, false);
  const acceptH = 20 + acceptLines.length * 9.6;

  const needed = 16 + boxH + 12 + acceptH + 10 + dH + 8;
  if (doc.y + 42 + needed > BOTTOM_Y) doc.newPage(true);
  drawSectionTitle(doc, "Acceptance & Signatures");

  const top = doc.y;
  const drawBox = (x, role, signer) => {
    doc.rect(x, top, boxW, boxH, { fill: WHITE, stroke: BORDER, lw: 0.7 });
    doc.text(role.toUpperCase(), x + 10, top + 15, { size: 7, bold: true, color: ACCENT });
    let fy = top + 21;
    const field = (label, value, isSignature = false) => {
      doc.text(label.toUpperCase(), x + 10, fy + 6.4, { size: 6.2, bold: true, color: SOFT });
      fy += 9.2;
      if (isSignature) {
        if (value) doc.text(value, x + 10, fy + 11.5, { size: 13.5, italic: true, color: INK });
        fy += 15;
        doc.hline(x + 10, fy, x + boxW - 10, fy, { color: BORDER, lw: 0.6 });
        fy += 5.5;
      } else {
        doc.text(value || "-", x + 10, fy + 8.4, { size: 8.8, color: INK });
        fy += 11.6;
      }
    };
    field("Legal Name", cleanText(signer.name) || "-");
    field("Title", cleanText(signer.title) || "-");
    field("Typed Signature", cleanText(signer.signature) || "", true);
    field("Date", formatLongDate(signer.date, "-"));
  };
  drawBox(MARGIN_X, "Provider", sp);
  drawBox(MARGIN_X + boxW + 12, "Client", sc);
  doc.y = top + boxH + 12;

  // Acceptance box
  doc.ensure(acceptH + 2);
  doc.rect(MARGIN_X, doc.y, CONTENT_W, acceptH, {
    fill: accepted ? SUCCESS_SOFT : [0.98, 0.98, 0.985],
    stroke: accepted ? SUCCESS_BORDER : BORDER,
    lw: 0.6,
  });
  doc.rect(MARGIN_X + 10, doc.y + 8, 10, 10, { fill: WHITE, stroke: accepted ? SUCCESS : SOFT, lw: 0.8 });
  if (accepted) doc.text("X", MARGIN_X + 12.3, doc.y + 15.8, { size: 7.2, bold: true, color: SUCCESS });
  doc.text(accepted ? "Client acceptance recorded." : "Awaiting Client acceptance.", MARGIN_X + 26, doc.y + 12.6, {
    size: 8.5,
    bold: true,
    color: accepted ? SUCCESS : INK,
  });
  acceptLines.forEach((ln, i) => {
    doc.text(ln, MARGIN_X + 26, doc.y + 22.4 + i * 9.6, { size: 7.5, color: accepted ? [0.07, 0.3, 0.22] : MUTED });
  });
  doc.y += acceptH + 10;

  // Disclaimer box
  doc.ensure(dH + 2);
  doc.rect(MARGIN_X, doc.y, CONTENT_W, dH, { fill: [0.98, 0.98, 0.985], stroke: BORDER, lw: 0.5 });
  dLines.forEach((ln, i) => doc.text(ln, MARGIN_X + 10, doc.y + 12.5 + i * 9.6, { size: 7.4, color: MUTED }));
  doc.y += dH + 8;
}

/* ------------------------------------------------------------------ */
/* PDF assembly                                                        */
/* ------------------------------------------------------------------ */

function contactLinesForPdf(p, includeWebsite) {
  const lines = [];
  if (includeWebsite && cleanText(p.website)) lines.push(cleanText(p.website));
  if (cleanText(p.email)) lines.push(cleanText(p.email));
  if (cleanText(p.phone)) lines.push(cleanText(p.phone));
  if (cleanText(p.address)) {
    for (const raw of cleanText(p.address).split("\n")) {
      const ln = raw.trim();
      if (ln) lines.push(ln);
    }
  }
  return lines;
}

function drawPartyBlock(doc, x, topY, label, name, contactLines, colW) {
  let y = topY;
  doc.text(label.toUpperCase(), x, y, { size: 7.1, bold: true, color: SOFT });
  y += 11.5;
  const nameLines = wrapPdfText(name, colW, 9.5, true).slice(0, 2);
  for (const ln of nameLines) {
    doc.text(ln, x, y, { size: 9.5, bold: true, color: INK });
    y += 11.2;
  }
  for (const ln of contactLines.slice(0, 9)) {
    for (const wl of wrapPdfText(ln, colW, 8.2, false).slice(0, 2)) {
      doc.text(wl, x, y, { size: 8.2, color: MUTED });
      y += 10.2;
    }
  }
  return y;
}

function assemblePdf(pages, info) {
  const encoder = new TextEncoder();
  const pageCount = pages.length;
  const pageIds = [];
  for (let i = 0; i < pageCount; i++) pageIds.push(6 + i * 2);
  const kids = pageIds.map((id) => `${id} 0 R`).join(" ");

  const objects = [];
  objects.push({ id: 1, body: "<< /Type /Catalog /Pages 2 0 R >>" });
  objects.push({ id: 2, body: `<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>` });
  objects.push({ id: 3, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>" });
  objects.push({ id: 4, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>" });
  objects.push({ id: 5, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>" });
  pages.forEach((ops, i) => {
    const stream = ops.join("\n") + "\n";
    const streamLen = encoder.encode(stream).length;
    const pageId = 6 + i * 2;
    const contentId = 7 + i * 2;
    objects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
    objects.push({ id: contentId, body: `<< /Length ${streamLen} >>\nstream\n${stream}endstream` });
  });
  const infoId = 6 + pageCount * 2;
  const now = new Date();
  const pad2 = (n) => String(n).padStart(2, "0");
  const stamp = `D:${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  objects.push({
    id: infoId,
    body: `<< /Title (${pdfLiteral(info.title)}) /Producer (ForgeDesk Proposal & Contract Studio) /Creator (ForgeDesk Proposal & Contract Studio) /CreationDate (${stamp}) >>`,
  });

  let out = "%PDF-1.4\n";
  const offsets = new Map();
  for (const obj of objects) {
    offsets.set(obj.id, encoder.encode(out).length);
    out += `${obj.id} 0 obj\n${obj.body}\nendobj\n`;
  }
  const xrefPos = encoder.encode(out).length;
  const maxId = infoId;
  out += `xref\n0 ${maxId + 1}\n`;
  out += "0000000000 65535 f \n";
  for (let id = 1; id <= maxId; id++) {
    const off = offsets.get(id);
    out += `${String(off ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${maxId + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return encoder.encode(out);
}

/* ------------------------------------------------------------------ */
/* Public builder                                                      */
/* ------------------------------------------------------------------ */

/**
 * Build a multi-page vector PDF for the given proposal / contract state.
 * Returns { bytes: Uint8Array, pageCount: number, filename: string }.
 */
export function buildProposalPdf(state, totalsInput = null) {
  const s = state && typeof state === "object" ? state : {};
  const t = totalsInput || calculateTotals(s);
  const mode = getMode(s.mode);
  const cur = getCurrency(s.currency);
  const providerName = providerDisplayName(s);
  const clientName = clientDisplayName(s);
  const projectTitle = projectDisplayName(s);
  const docNumber = cleanText(s.docNumber) || "-";
  const provider = s.provider || {};
  const client = s.client || {};

  const doc = new Doc({ left: `${projectTitle} - ${docNumber}`, right: mode.docKind.toUpperCase() });

  /* ---------- Page 1 header ---------- */
  doc.rect(0, 0, PAGE_W, 7, { fill: ACCENT });
  doc.text(providerName, MARGIN_X, 42, { size: 15.5, bold: true, color: INK });
  const pContact = contactLinesForPdf(provider, true);
  pContact.slice(0, 4).forEach((ln, i) => {
    const text = wrapPdfText(ln, 250, 7.9, false)[0];
    doc.text(text, MARGIN_X, 56 + i * 10.4, { size: 7.9, color: MUTED });
  });
  doc.text(mode.docKind.toUpperCase(), PAGE_W - MARGIN_X, 42, { size: 14, bold: true, color: ACCENT, align: "right" });
  const metaLines = [
    `No. ${docNumber}`,
    `Date: ${formatLongDate(s.date, "-")}`,
    `Valid until: ${formatLongDate(validUntilIso(s), "-")}`,
  ];
  metaLines.forEach((ln, i) => doc.text(ln, PAGE_W - MARGIN_X, 56 + i * 10.4, { size: 7.9, color: MUTED, align: "right" }));

  let y = Math.max(56 + Math.max(pContact.length, 3) * 10.4, 84) + 6;
  doc.hline(MARGIN_X, y, PAGE_W - MARGIN_X, y, { color: BORDER, lw: 0.6 });
  y += 20;
  doc.text(`PREPARED FOR ${clientName}`.toUpperCase(), MARGIN_X, y, { size: 7.4, bold: true, color: MUTED });
  y += 9;
  const titleLines = wrapPdfText(projectTitle, CONTENT_W, 19.5, true).slice(0, 3);
  for (const ln of titleLines) {
    y += 21.5;
    doc.text(ln, MARGIN_X, y, { size: 19.5, bold: true, color: INK });
  }
  y += 18;

  const colW = (CONTENT_W - 24) / 2;
  const leftX = MARGIN_X;
  const rightX = MARGIN_X + colW + 24;
  const providerLines = contactLinesForPdf(provider, true);
  const clientLines = contactLinesForPdf(client, false);
  if (cleanText(provider.name) && cleanText(provider.company)) providerLines.unshift(cleanText(provider.name));
  if (cleanText(client.name) && cleanText(client.company)) clientLines.unshift(cleanText(client.name));

  // Reserve room for at least a few party lines; if the header is huge, continue on page 2.
  if (y + 46 > BOTTOM_Y) {
    doc.newPage(true);
    y = doc.y;
  }
  const leftBottom = drawPartyBlock(doc, leftX, y, "Prepared By", providerName, providerLines, colW);
  const rightBottom = drawPartyBlock(doc, rightX, y, "Prepared For", clientName, clientLines, colW);
  doc.y = Math.max(leftBottom, rightBottom) + 4;
  doc.hline(MARGIN_X, doc.y, PAGE_W - MARGIN_X, doc.y, { color: BORDER, lw: 0.6 });
  doc.y += 2;

  /* ---------- Narrative ---------- */
  if (mode.id !== "contract") {
    const narrativeBlocks = [
      ["problem", "Overview & The Challenge"],
      ["objectives", "Objectives & Success Criteria"],
      ["approach", "Our Approach"],
      ["timeline", "Timeline Summary"],
    ];
    for (const [key, title] of narrativeBlocks) {
      const text = cleanText(s.narrative?.[key]);
      if (!text) continue;
      drawSectionTitle(doc, title);
      drawRichText(doc, text, { size: 9.3, color: BODY });
      doc.y += 4;
    }
  }

  /* ---------- Packages ---------- */
  const tiers = Array.isArray(s.tiers) ? s.tiers : [];
  if (mode.id !== "contract") {
    if (tiers.length) {
      const preparedTiers = tiers.map((t) => prepareTier(t, s.selectedTierId, cur.code));
      const anyBadge = preparedTiers.some((p) => p.badges.length > 0);
      const cardsH = Math.max(...preparedTiers.map((p) => tierCardHeight(p, anyBadge)));
      const cardsFitPage = cardsH <= BOTTOM_Y - TOP_Y - 6;
      // Never leave the "Investment Packages" heading orphaned at the bottom of a page.
      doc.ensure(42 + (cardsFitPage ? cardsH + 8 : 170));
      drawSectionTitle(doc, "Investment Packages");
      drawTiers(doc, tiers, s.selectedTierId, cur.code);
      const note = `Pricing, the payment schedule and the contract scope below are based on the selected package: ${
        t.selectedTier ? cleanText(t.selectedTier.name) || "Selected package" : "none selected"
      }.`;
      for (const ln of wrapPdfText(note, CONTENT_W, 7.8, false)) {
        doc.ensure(10.6);
        doc.text(ln, MARGIN_X, doc.y + 7.8, { size: 7.8, color: MUTED });
        doc.y += 10.6;
      }
      doc.y += 4;
    }
  } else {
    drawSectionTitle(doc, "Scope of Deliverables");
    if (t.selectedTier) {
      drawScopeBox(doc, t.selectedTier, cur.code);
    } else {
      drawWarnBox(doc, "No package tier is selected. Choose one tier in the Packages tab before issuing this contract.");
    }
  }

  /* ---------- Selected add-ons ---------- */
  if (t.selectedAddons.length) {
    drawSectionTitle(doc, "Optional Add-ons Included");
    drawTable(doc, {
      columns: [
        { label: "Add-on", width: 380 },
        { label: "Price", width: 119, align: "right" },
      ],
      rows: t.selectedAddons.map((a) => [cleanText(a.name) || "Add-on", formatMinorPdf(toMinorUnits(a.price), cur.code)]),
    });
    doc.y += 6;
  }

  /* ---------- Investment summary ---------- */
  drawSectionTitle(doc, "Investment Summary");
  const taxLabel = cleanText(s.taxLabel) || "Tax";
  const taxRowText = t.taxPct <= 0 ? "Tax (0%)" : `${taxLabel} (${formatPctValue(t.taxPct)})`;
  const summaryRows = [];
  summaryRows.push({
    label: `Selected package${t.selectedTier && cleanText(t.selectedTier.name) ? ` - ${cleanText(t.selectedTier.name)}` : ""}`,
    value: formatMinorPdf(t.tierMinor, cur.code),
    style: "normal",
  });
  if (t.addonCount > 0) summaryRows.push({ label: `Add-ons (${t.addonCount})`, value: formatMinorPdf(t.addonsMinor, cur.code), style: "normal" });
  summaryRows.push({ label: "Subtotal", value: formatMinorPdf(t.subtotalMinor, cur.code), style: "normal" });
  summaryRows.push({ label: taxRowText, value: formatMinorPdf(t.taxMinor, cur.code), style: "normal" });
  summaryRows.push({ label: "Total contract value", value: formatMinorPdf(t.totalMinor, cur.code), style: "total" });
  summaryRows.push({ label: `Deposit due now (${formatPctValue(t.depositPct)})`, value: formatMinorPdf(t.depositMinor, cur.code), style: "due" });
  summaryRows.push({ label: `Balance due (${formatPctValue(Math.max(0, 100 - t.depositPct))})`, value: formatMinorPdf(t.balanceMinor, cur.code), style: "normal" });
  drawSummaryRows(doc, summaryRows);

  /* ---------- Payment schedule ---------- */
  drawSectionTitle(doc, "Payment Schedule");
  const milestones = Array.isArray(s.milestones) ? s.milestones : [];
  if (milestones.length) {
    drawTable(doc, {
      columns: [
        { label: "#", width: 22, align: "right" },
        { label: "Milestone", width: 178, bold: true },
        { label: "Due Trigger", width: 175 },
        { label: "Share", width: 50, align: "right" },
        { label: "Amount", width: 108, align: "right", bold: true },
      ],
      rows: milestones.map((m, i) => [
        String(i + 1),
        cleanText(m.label) || `Milestone ${i + 1}`,
        cleanText(m.trigger) || "-",
        formatPctValue(scaledPctToNumber(parsePctScaled(m.pct))),
        formatMinorPdf(t.milestoneAmounts[i] || 0, cur.code),
      ]),
    });
    doc.y += 6;
  } else {
    drawWarnBox(doc, "No milestones have been defined.");
  }
  if (!t.milestoneValidation.valid) {
    drawWarnBox(doc, `Schedule incomplete: ${t.milestoneValidation.message}`);
  }

  /* ---------- Clauses ---------- */
  const enabledClauses = (Array.isArray(s.clauses) ? s.clauses : []).filter(
    (c) => c && c.enabled && (cleanText(c.title) || cleanText(c.body))
  );
  if (enabledClauses.length) {
    drawSectionTitle(doc, "Terms & Conditions");
    enabledClauses.forEach((c, i) => {
      const title = cleanText(c.title) || "Clause";
      const titleLines = wrapPdfText(title, CONTENT_W - 16, 9.4, true);
      doc.ensure(22 + titleLines.length * 12.4 + 22);
      doc.text(`${i + 1}.`, MARGIN_X, doc.y + 9.4, { size: 9.4, bold: true, color: ACCENT });
      for (const ln of titleLines) {
        doc.ensure(12.8);
        doc.text(ln, MARGIN_X + 16, doc.y + 9.4, { size: 9.4, bold: true, color: INK });
        doc.y += 12.4;
      }
      doc.y += 1.5;
      const body = renderClauseText(c.body, s);
      if (cleanText(body)) {
        drawRichText(doc, body, { size: 8.8, color: BODY, indent: 16, width: CONTENT_W - 16 });
      }
      doc.y += 7;
    });
  }

  /* ---------- Signatures ---------- */
  drawSignatures(doc, s);

  /* ---------- Footers on every page ---------- */
  const totalPages = doc.pages.length;
  doc.pages.forEach((ops, idx) => {
    doc.ops = ops;
    doc.hline(MARGIN_X, 800, PAGE_W - MARGIN_X, 800, { color: BORDER, lw: 0.5 });
    doc.text("Generated with ForgeDesk Proposal & Contract Studio - Not legal advice", MARGIN_X, 813, { size: 7.2, color: SOFT });
    doc.text(`Page ${idx + 1} of ${totalPages}`, PAGE_W - MARGIN_X, 813, { size: 7.2, color: SOFT, align: "right" });
  });

  const bytes = assemblePdf(doc.pages, { title: `${mode.docKind} - ${projectTitle} (${docNumber})` });
  const base = documentBaseName(s, "pdf");
  return {
    bytes,
    pageCount: totalPages,
    filename: slugify(base.replace(/\.pdf$/i, ""), 72) ? base : `document-${slugify(projectTitle, 32) || "project"}.pdf`,
  };
}

/** Convenience: return just the Uint8Array bytes. */
export function buildProposalPdfBytes(state, totalsInput = null) {
  return buildProposalPdf(state, totalsInput).bytes;
}

/** Parse the declared page count from a generated PDF's /Pages object (for verification). */
export function readPdfPageCount(bytes) {
  const text = new TextDecoder("latin1").decode(bytes);
  const m = /\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(text);
  return m ? Number(m[1]) : 0;
}
