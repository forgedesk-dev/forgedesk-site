// Zero-dependency pure-JS Vector PDF 1.4 binary generator (A4: 595.28 x 841.89 pt).
// Generates real downloadable, crisp vector PDFs with standard Helvetica/Helvetica-Bold fonts.
// Pure ES module — works identically in Browser AND Node.js unit tests.

const PAGE_W = 595.28;
const PAGE_H = 841.89;

function pdfEscape(str) {
  return String(str ?? "")
    .replace(/[^\x20-\x7E]/g, (ch) => {
      // Safe ASCII transliteration for common currency/punctuation in WinAnsi standard fonts
      const map = { "₹": "INR ", "€": "EUR ", "£": "GBP ", "—": "-", "–": "-", "•": "*", "“": '"', "”": '"', "’": "'", "×": "x" };
      return map[ch] || "?";
    })
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function hexToRgb01(hex) {
  const clean = String(hex || "#1d4ed8").replace("#", "");
  if (clean.length !== 6) return [0.11, 0.31, 0.85];
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [0.11, 0.31, 0.85];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function fmtRgb(rgb) {
  return rgb.map((v) => v.toFixed(3)).join(" ");
}

function wrapText(text, maxChars) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export function buildDocumentPdfBytes({
  brand = "ForgeDesk",
  title = "INVOICE",
  accentHex = "#1d4ed8",
  metaRows = [],
  leftBlock = { heading: "FROM", lines: [] },
  rightBlock = { heading: "BILL TO", lines: [] },
  tableHeaders = ["Description", "Qty", "Rate", "Amount"],
  rows = [],
  totals = [],
  notes = "",
  footer = "Generated locally with ForgeDesk — Private, zero-upload browser utility.",
} = {}) {
  const accent = hexToRgb01(accentHex);
  const ink = [0.04, 0.04, 0.05];
  const muted = [0.38, 0.38, 0.42];
  const border = [0.87, 0.87, 0.89];
  const subtle = [0.96, 0.96, 0.97];

  const ops = [];
  const text = (str, x, y, size = 10, font = "F1", color = ink, align = "left") => {
    const safe = pdfEscape(str);
    let drawX = x;
    if (align === "right") drawX = x - safe.length * size * 0.52;
    else if (align === "center") drawX = x - safe.length * size * 0.26;
    ops.push(`BT /${font} ${size} Tf ${fmtRgb(color)} rg 1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm (${safe}) Tj ET`);
  };
  const rect = (x, y, w, h, fill = null, stroke = null, lw = 0.7) => {
    ops.push("q");
    ops.push(`${lw} w`);
    if (fill) ops.push(`${fmtRgb(fill)} rg`);
    if (stroke) ops.push(`${fmtRgb(stroke)} RG`);
    ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill && stroke ? "B" : fill ? "f" : "S"}`);
    ops.push("Q");
  };
  const line = (x1, y1, x2, y2, stroke = border, lw = 0.6) => {
    ops.push(`q ${lw} w ${fmtRgb(stroke)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
  };

  // Top accent bar
  rect(0, PAGE_H - 8, PAGE_W, 8, accent, null);

  const M = 44;
  // Header
  text(brand, M, PAGE_H - 52, 18, "F2", ink);
  text(title, PAGE_W - M, PAGE_H - 52, 22, "F2", accent, "right");

  let metaY = PAGE_H - 76;
  metaRows.forEach(([k, v]) => {
    text(`${k}: `, PAGE_W - M - 110, metaY, 9, "F2", muted, "right");
    text(v, PAGE_W - M, metaY, 9, "F1", ink, "right");
    metaY -= 14;
  });

  // Address / party blocks
  const blockY = PAGE_H - 122;
  text(leftBlock.heading, M, blockY, 8, "F2", accent);
  leftBlock.lines.slice(0, 6).forEach((ln, i) => text(ln, M, blockY - 14 - i * 13, 9.5, i === 0 ? "F2" : "F1", i === 0 ? ink : muted));

  text(rightBlock.heading, 290, blockY, 8, "F2", accent);
  rightBlock.lines.slice(0, 6).forEach((ln, i) => text(ln, 290, blockY - 14 - i * 13, 9.5, i === 0 ? "F2" : "F1", i === 0 ? ink : muted));

  // Table header
  let y = Math.min(blockY - 108, metaY - 24);
  rect(M, y - 22, PAGE_W - M * 2, 22, subtle, border, 0.5);
  text(tableHeaders[0], M + 10, y - 14, 8.5, "F2", muted);
  text(tableHeaders[1], 345, y - 14, 8.5, "F2", muted, "right");
  text(tableHeaders[2], 440, y - 14, 8.5, "F2", muted, "right");
  text(tableHeaders[3], PAGE_W - M - 10, y - 14, 8.5, "F2", muted, "right");
  y -= 24;

  // Table rows
  for (const row of rows.slice(0, 26)) {
    const descLines = wrapText(row.description || "Item", 44);
    const rowH = Math.max(22, descLines.length * 12 + 8);
    if (y - rowH < 150) break;
    descLines.forEach((ln, idx) => text(ln, M + 10, y - 14 - idx * 12, 9.5, "F1", ink));
    text(String(row.qty ?? ""), 345, y - 14, 9.5, "F1", muted, "right");
    text(String(row.rate ?? ""), 440, y - 14, 9.5, "F1", muted, "right");
    text(String(row.amount ?? ""), PAGE_W - M - 10, y - 14, 9.5, "F2", ink, "right");
    y -= rowH;
    line(M, y, PAGE_W - M, y, border, 0.45);
  }

  // Totals block
  y -= 18;
  totals.forEach(([label, value, isGrand]) => {
    if (isGrand) {
      rect(318, y - 20, PAGE_W - M - 318, 26, subtle, accent, 0.9);
      text(label, 330, y - 10, 11, "F2", ink);
      text(value, PAGE_W - M - 10, y - 10, 12, "F2", accent, "right");
      y -= 34;
    } else {
      text(label, 330, y - 8, 9.5, "F1", muted);
      text(value, PAGE_W - M - 10, y - 8, 9.5, "F1", ink, "right");
      y -= 16;
    }
  });

  // Notes
  if (notes) {
    const ny = Math.max(92, y - 22);
    text("NOTES & PAYMENT TERMS", M, ny, 8, "F2", accent);
    wrapText(notes, 92).slice(0, 5).forEach((ln, i) => text(ln, M, ny - 14 - i * 12, 8.8, "F1", muted));
  }

  // Footer
  line(M, 42, PAGE_W - M, 42, border, 0.5);
  text(footer, M, 28, 7.8, "F1", muted);
  text("Page 1 of 1", PAGE_W - M, 28, 7.8, "F1", muted, "right");

  const stream = ops.join("\n") + "\n";
  const encoder = new TextEncoder();
  const streamLen = encoder.encode(stream).length;

  const objects = [
    `1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj`,
    `2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj`,
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj`,
    `4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`,
    `5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj`,
    `6 0 obj << /Length ${streamLen} >>\nstream\n${stream}endstream\nendobj`,
  ];

  let out = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(out).length);
    out += obj + "\n";
  }
  const xrefPos = encoder.encode(out).length;
  out += `xref\n0 ${objects.length + 1}\n`;
  out += `0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return encoder.encode(out);
}
