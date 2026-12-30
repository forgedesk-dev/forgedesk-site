// Pure RFC 4180 CSV parser, stats engine, transformer, splitter, and multi-format exporter.
// Safe to import in both browser ES modules and Node.js unit tests (zero DOM globals).

export const CSV_PRESETS = [
  {
    id: "orders",
    label: "Sales Orders (RFC 4180)",
    delimiter: ",",
    csv: [
      "order_id,customer,region,units,unit_price,notes,paid",
      'ORD-101,"Acme, Inc.",APAC,4,1250.50,"Line 1\nLine 2 with ""quotes""",true',
      'ORD-102,"Beta Studio",EU,2,800.00,"Standard retainer | Q4",true',
      'ORD-103,"Gamma Labs",NA,1,420.25,"Pending PO review",false',
      'ORD-104,"Delta Co.",APAC,5,990.00,"Priority sprint",true',
      'ORD-105,"Acme, Inc.",EU,3,610.00,"Renewal invoice",true',
      'ORD-106,"Epsilon Systems",NA,2,1450.75,"Annual support plan",false',
    ].join("\n"),
  },
  {
    id: "dirty",
    label: "Dirty CRM Contacts",
    delimiter: ",",
    csv: [
      " Full Name , email_address , Company , Deal Size ",
      "  ,  ,  ,  ",
      " Asha   Nair , asha@example.com ,  Northstar  , 4200 ",
      "asha nair,asha@example.com,Northstar,4200",
      " Ben Carter , ben@example.com , Pixel  Co , 1850 ",
      " Asha Nair , asha@example.com , Northstar , 4200 ",
      " Maya   Lin , maya@example.com , BrightLabs , 6400 ",
      "",
    ].join("\n"),
  },
  {
    id: "eu-semicolon",
    label: "EU Semicolon Invoices",
    delimiter: ";",
    csv: [
      "invoice_no;client;country;amount_eur;status",
      "EU-2026-01;Nordic Works;DE;1800;paid",
      "EU-2026-02;Atelier Lumiere;FR;2450.5;pending",
      "EU-2026-03;Alpen Tech;AT;920;paid",
      "EU-2026-04;Nordic Works;DE;1350;paid",
    ].join("\n"),
  },
  {
    id: "metrics-tsv",
    label: "API Latency (TSV)",
    delimiter: "\t",
    csv: [
      "endpoint\tmethod\tp50_ms\tp95_ms\trequests",
      "/api/invoices\tPOST\t42\t118\t12840",
      "/api/health\tGET\t4\t9\t84210",
      "/api/export\tPOST\t195\t420\t2310",
      "/api/clients\tGET\t19\t55\t31900",
    ].join("\n"),
  },
];

const DELIMITER_META = [
  { char: ",", label: "Comma (,)" },
  { char: ";", label: "Semicolon (;)" },
  { char: "\t", label: "Tab (\\t)" },
  { char: "|", label: "Pipe (|)" },
];

/**
 * Strip UTF-8 BOM if present.
 */
function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Smart delimiter auto-detector analyzing quoted fields across the first ~15 lines.
 */
export function detectDelimiter(input) {
  const text = stripBom(String(input ?? ""));
  if (!text.trim()) {
    return { delimiter: ",", label: "Comma (,)", confidence: 0, counts: {} };
  }

  // Extract up to 15 complete logical lines respecting double quotes
  const sampleLines = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < text.length && sampleLines.length < 15; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
    } else if (!inQuotes && (ch === "\n" || ch === "\r")) {
      if (current.trim() !== "") sampleLines.push(current);
      current = "";
      if (ch === "\r" && text[i + 1] === "\n") i++;
    } else {
      current += ch;
    }
  }
  if (current.trim() !== "" && sampleLines.length < 15) sampleLines.push(current);

  const countDelimOutsideQuotes = (line, delim) => {
    let q = false;
    let c = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') i++;
        else q = !q;
      } else if (!q && ch === delim) {
        c++;
      }
    }
    return c;
  };

  let best = DELIMITER_META[0];
  let bestScore = -1;
  const counts = {};

  for (const meta of DELIMITER_META) {
    const lineCounts = sampleLines.map((l) => countDelimOutsideQuotes(l, meta.char));
    const total = lineCounts.reduce((a, b) => a + b, 0);
    counts[meta.char] = total;
    if (total === 0) continue;

    const first = lineCounts[0];
    const matchingLines = lineCounts.filter((c) => c === first && c > 0).length;
    const consistency = sampleLines.length > 0 ? matchingLines / sampleLines.length : 0;
    const nonZeroLines = lineCounts.filter((c) => c > 0).length;
    const avg = total / sampleLines.length;
    // Reward high consistency and presence across all rows
    const score = consistency * 100 + (nonZeroLines / sampleLines.length) * 40 + Math.min(avg, 20);
    if (score > bestScore) {
      bestScore = score;
      best = meta;
    }
  }

  const confidence = bestScore <= 0 ? 0 : Math.min(1, bestScore / 145);
  return { delimiter: best.char, label: best.label, confidence, counts };
}

/**
 * Parse RFC 4180 CSV text into a 2D array of strings.
 * Properly handles quoted commas, escaped quotes (""), multiline quoted fields,
 * CRLF / LF / CR line endings, UTF-8 BOM, and reports exact line/column for unclosed quotes.
 */
export function parseCsv(input, { delimiter = ",", strictQuotes = true } = {}) {
  const text = stripBom(String(input ?? ""));
  if (text === "") {
    return { ok: true, rows: [], error: null, errorLine: null, errorColumn: null };
  }
  const delim = typeof delimiter === "string" && delimiter.length === 1 ? delimiter : ",";

  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let quoteStartLine = 1;
  let quoteStartCol = 1;
  let line = 1;
  let col = 1;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          col += 2;
        } else {
          inQuotes = false;
          i += 1;
          col += 1;
        }
      } else if (ch === "\r") {
        field += ch;
        if (text[i + 1] === "\n") {
          field += "\n";
          i += 2;
        } else {
          i += 1;
        }
        line += 1;
        col = 1;
      } else if (ch === "\n") {
        field += ch;
        i += 1;
        line += 1;
        col = 1;
      } else {
        field += ch;
        i += 1;
        col += 1;
      }
      continue;
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      quoteStartLine = line;
      quoteStartCol = col;
      i += 1;
      col += 1;
    } else if (ch === delim) {
      row.push(field);
      field = "";
      fieldStarted = false;
      i += 1;
      col += 1;
    } else if (ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      i += text[i + 1] === "\n" ? 2 : 1;
      line += 1;
      col = 1;
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      i += 1;
      line += 1;
      col = 1;
    } else {
      field += ch;
      fieldStarted = true;
      i += 1;
      col += 1;
    }
  }

  if (inQuotes && strictQuotes) {
    return {
      ok: false,
      rows: [],
      error: `Unclosed quoted field detected in CSV input (opened at line ${quoteStartLine}, column ${quoteStartCol}).`,
      errorLine: quoteStartLine,
      errorColumn: quoteStartCol,
    };
  }

  if (fieldStarted || field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return { ok: true, rows, error: null, errorLine: null, errorColumn: null };
}

export function formatCsvCell(value, delimiter = ",") {
  const s = value === null || value === undefined ? "" : String(value);
  const delim = typeof delimiter === "string" && delimiter.length === 1 ? delimiter : ",";
  const needsQuote = s.includes(delim) || s.includes('"') || s.includes("\n") || s.includes("\r");
  if (needsQuote) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function serializeCsv(rows, { delimiter = ",", lineEnding = "\n" } = {}) {
  const delim = typeof delimiter === "string" && delimiter.length === 1 ? delimiter : ",";
  const eol = lineEnding === "\r\n" ? "\r\n" : "\n";
  return rows.map((row) => row.map((cell) => formatCsvCell(cell, delim)).join(delim)).join(eol);
}

export function normalizeHeaderCase(name, mode = "original") {
  const raw = String(name ?? "").trim();
  if (!raw || mode === "original") return raw;

  const words = raw
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-./]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

  if (words.length === 0) return raw;
  if (mode === "snake_case") {
    return words.map((w) => w.toLowerCase()).join("_");
  }
  if (mode === "camelCase") {
    return words
      .map((w, idx) => {
        const lower = w.toLowerCase();
        return idx === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join("");
  }
  if (mode === "Title Case") {
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  }
  return raw;
}

function resolveColumnIndex(headers, colSpec) {
  if (colSpec === null || colSpec === undefined || colSpec === "") return -1;
  if (typeof colSpec === "number" && Number.isInteger(colSpec) && colSpec >= 0) return colSpec;
  const asNum = Number(colSpec);
  if (String(colSpec).trim() !== "" && Number.isInteger(asNum) && asNum >= 0 && headers && asNum < headers.length) {
    if (!headers.includes(String(colSpec))) return asNum;
  }
  if (Array.isArray(headers)) {
    const exact = headers.indexOf(String(colSpec));
    if (exact !== -1) return exact;
    const lower = headers.findIndex((h) => String(h).trim().toLowerCase() === String(colSpec).trim().toLowerCase());
    if (lower !== -1) return lower;
  }
  return -1;
}

/**
 * Clean & Transform CSV rows: trim whitespace, collapse internal spaces, drop empty rows,
 * deduplicate by all columns or selected key column, and normalize header case.
 */
export function cleanCsv(
  input,
  {
    delimiter = ",",
    hasHeader = true,
    trimWhitespace = true,
    collapseSpaces = false,
    dropEmptyRows = true,
    dedupeRows = true,
    dedupeByColumn = null,
    caseInsensitiveDedupe = false,
    headerCase = "original",
  } = {}
) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, csv: "", rows: [], stats: null, error: parsed.error };
  if (parsed.rows.length === 0) {
    return {
      ok: true,
      csv: "",
      rows: [],
      stats: {
        inputRows: 0,
        outputRows: 0,
        emptyRemoved: 0,
        duplicatesRemoved: 0,
        cellsTrimmed: 0,
        spacesCollapsed: 0,
        headersRenamed: 0,
      },
      error: null,
    };
  }

  let cellsTrimmed = 0;
  let spacesCollapsed = 0;
  const transformed = parsed.rows.map((row) =>
    row.map((cell) => {
      let val = cell;
      if (trimWhitespace) {
        const t = val.trim();
        if (t !== val) cellsTrimmed++;
        val = t;
      }
      if (collapseSpaces) {
        const c = val.replace(/[ \t]{2,}/g, " ");
        if (c !== val) spacesCollapsed++;
        val = c;
      }
      return val;
    })
  );

  let header = null;
  let headersRenamed = 0;
  let dataRows = transformed;
  if (hasHeader && transformed.length > 0) {
    header = transformed[0].map((h) => {
      const next = normalizeHeaderCase(h, headerCase);
      if (next !== h) headersRenamed++;
      return next;
    });
    dataRows = transformed.slice(1);
  }

  const origHeader = hasHeader && transformed.length > 0 ? transformed[0] : null;
  let keyIdx = -1;
  if (dedupeByColumn !== null && dedupeByColumn !== "" && dedupeByColumn !== "__all__") {
    const candidates = origHeader || (transformed[0] || []).map((_, idx) => `column_${idx + 1}`);
    keyIdx = resolveColumnIndex(candidates, dedupeByColumn);
    if (keyIdx < 0 && header) {
      keyIdx = resolveColumnIndex(header, dedupeByColumn);
    }
  }

  let emptyRemoved = 0;
  let duplicatesRemoved = 0;
  const seen = new Set();
  const kept = [];

  for (const row of dataRows) {
    const isEmpty = row.every((c) => c.trim() === "");
    if (dropEmptyRows && isEmpty) {
      emptyRemoved++;
      continue;
    }

    if (dedupeRows) {
      let key;
      if (keyIdx >= 0) {
        const rawKey = String(row[keyIdx] ?? "");
        key = caseInsensitiveDedupe ? rawKey.toLowerCase() : rawKey;
      } else {
        key = JSON.stringify(caseInsensitiveDedupe ? row.map((c) => c.toLowerCase()) : row);
      }
      if (seen.has(key)) {
        duplicatesRemoved++;
        continue;
      }
      seen.add(key);
    }

    kept.push(row);
  }

  const outputRows = header ? [header, ...kept] : kept;
  return {
    ok: true,
    csv: serializeCsv(outputRows, { delimiter }),
    rows: outputRows,
    stats: {
      inputRows: dataRows.length,
      outputRows: kept.length,
      emptyRemoved,
      duplicatesRemoved,
      cellsTrimmed,
      spacesCollapsed,
      headersRenamed,
    },
    error: null,
  };
}

/**
 * Split CSV into chunks of N data rows, optionally repeating the header row on every chunk.
 */
export function splitCsv(
  input,
  chunkSize = 100,
  { delimiter = ",", includeHeader = true, baseName = "data" } = {}
) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, chunks: [], totalDataRows: 0, error: parsed.error };
  if (parsed.rows.length === 0) return { ok: true, chunks: [], totalDataRows: 0, error: null };

  const size = Math.max(1, Math.floor(Number(chunkSize) || 1));
  const safeBase = String(baseName || "data").replace(/[^A-Za-z0-9_-]/g, "_") || "data";

  const header = includeHeader ? parsed.rows[0] : null;
  const dataRows = includeHeader ? parsed.rows.slice(1) : parsed.rows;
  const chunks = [];

  if (dataRows.length === 0 && header) {
    return {
      ok: true,
      totalDataRows: 0,
      chunks: [
        {
          part: 1,
          totalParts: 1,
          rowCount: 0,
          filename: `${safeBase}_part1.csv`,
          csv: serializeCsv([header], { delimiter }),
        },
      ],
      error: null,
    };
  }

  const totalParts = Math.ceil(dataRows.length / size);
  for (let i = 0; i < dataRows.length; i += size) {
    const slice = dataRows.slice(i, i + size);
    const partRows = header ? [header, ...slice] : slice;
    const part = Math.floor(i / size) + 1;
    chunks.push({
      part,
      totalParts,
      rowCount: slice.length,
      filename: `${safeBase}_part${part}.csv`,
      csv: serializeCsv(partRows, { delimiter }),
    });
  }

  return { ok: true, chunks, totalDataRows: dataRows.length, error: null };
}

/**
 * Split CSV into one file per unique value of a chosen column (by name or 0-based index).
 */
export function splitCsvByColumn(
  input,
  columnSpec,
  { delimiter = ",", hasHeader = true, includeHeader = true, baseName = "data" } = {}
) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, columnName: "", totalDataRows: 0, chunks: [], error: parsed.error };
  if (parsed.rows.length === 0) return { ok: true, columnName: "", totalDataRows: 0, chunks: [], error: null };

  const header = hasHeader ? parsed.rows[0] : null;
  const dataRows = hasHeader ? parsed.rows.slice(1) : parsed.rows;
  const colNames = header || Array.from({ length: Math.max(...parsed.rows.map((r) => r.length), 1) }, (_, i) => `Column ${i + 1}`);
  const colIdx = resolveColumnIndex(colNames, columnSpec);
  if (colIdx < 0) {
    return {
      ok: false,
      columnName: "",
      totalDataRows: 0,
      chunks: [],
      error: `Column "${columnSpec}" was not found in CSV headers.`,
    };
  }

  const safeBase = String(baseName || "data").replace(/[^A-Za-z0-9_-]/g, "_") || "data";
  const groups = new Map();
  for (const row of dataRows) {
    const rawVal = String(row[colIdx] ?? "").trim();
    const key = rawVal === "" ? "(empty)" : rawVal;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const usedSlugs = new Set();
  const chunks = [];
  let part = 1;
  const totalParts = groups.size;
  for (const [key, rows] of groups.entries()) {
    let slug = key.replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase() || "empty";
    if (usedSlugs.has(slug)) {
      let n = 2;
      while (usedSlugs.has(`${slug}_${n}`)) n++;
      slug = `${slug}_${n}`;
    }
    usedSlugs.add(slug);
    const outRows = includeHeader && header ? [header, ...rows] : rows;
    chunks.push({
      key,
      slug,
      part,
      totalParts,
      rowCount: rows.length,
      filename: `${safeBase}_${slug}.csv`,
      csv: serializeCsv(outRows, { delimiter }),
    });
    part++;
  }

  return {
    ok: true,
    columnName: colNames[colIdx],
    totalDataRows: dataRows.length,
    chunks,
    error: null,
  };
}

/**
 * Parse strict finite decimal string for column statistics (avoids treating IDs with leading zeros as numbers? Keep numbers numeric unless non-standard).
 */
function parseNumericStat(value) {
  const s = String(value ?? "").trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function roundStat(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1e6) / 1e6;
}

/**
 * Compute per-column statistics (non-empty, unique, numeric sum/avg/min/max).
 */
export function computeColumnStats(rows, { hasHeader = true } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const colCount = Math.max(...rows.map((r) => r.length), 0);
  const headers = hasHeader ? rows[0] : Array.from({ length: colCount }, (_, i) => `Column ${i + 1}`);
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const stats = [];
  for (let c = 0; c < colCount; c++) {
    const uniques = new Set();
    let nonEmpty = 0;
    let empty = 0;
    const nums = [];
    const sampleValues = [];

    for (const row of dataRows) {
      const raw = String(row[c] ?? "");
      const trimmed = raw.trim();
      if (trimmed === "") {
        empty++;
      } else {
        nonEmpty++;
        uniques.add(trimmed);
        if (sampleValues.length < 3 && !sampleValues.includes(trimmed)) sampleValues.push(trimmed);
        const num = parseNumericStat(trimmed);
        if (num !== null) nums.push(num);
      }
    }

    const isNumeric = nonEmpty > 0 && nums.length === nonEmpty;
    let sum = null;
    let avg = null;
    let min = null;
    let max = null;
    if (nums.length > 0 && isNumeric) {
      let total = 0;
      let lo = nums[0];
      let hi = nums[0];
      for (const n of nums) {
        total += n;
        if (n < lo) lo = n;
        if (n > hi) hi = n;
      }
      sum = roundStat(total);
      avg = roundStat(total / nums.length);
      min = roundStat(lo);
      max = roundStat(hi);
    }

    stats.push({
      index: c,
      name: String(headers[c] ?? "").trim() || `Column ${c + 1}`,
      totalRows: dataRows.length,
      nonEmpty,
      empty,
      uniqueCount: uniques.size,
      isNumeric,
      numericCount: nums.length,
      sum,
      avg,
      min,
      max,
      sampleValues,
    });
  }
  return stats;
}

/**
 * Numeric-aware table row sort; empty cells always sort to the bottom.
 */
export function sortTableRows(dataRows, colIndex, direction = "asc") {
  const mult = direction === "desc" ? -1 : 1;
  return dataRows
    .map((row, idx) => ({ row, idx }))
    .sort((a, b) => {
      const va = String(a.row[colIndex] ?? "").trim();
      const vb = String(b.row[colIndex] ?? "").trim();
      if (va === "" && vb === "") return a.idx - b.idx;
      if (va === "") return 1;
      if (vb === "") return -1;
      const na = parseNumericStat(va);
      const nb = parseNumericStat(vb);
      if (na !== null && nb !== null) {
        return na === nb ? a.idx - b.idx : (na - nb) * mult;
      }
      const cmp = va.localeCompare(vb, undefined, { numeric: true, sensitivity: "base" });
      return cmp === 0 ? a.idx - b.idx : cmp * mult;
    })
    .map((x) => x.row);
}

/**
 * Case-insensitive row search across visible columns (or all columns when omitted).
 */
export function filterTableRows(dataRows, query = "", visibleCols = null) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return dataRows.slice();
  return dataRows.filter((row) => {
    const indices = Array.isArray(visibleCols) && visibleCols.length > 0
      ? visibleCols
      : row.map((_, idx) => idx);
    return indices.some((idx) => String(row[idx] ?? "").toLowerCase().includes(q));
  });
}

function makeUniqueHeaders(headers) {
  const counts = new Map();
  return headers.map((raw, idx) => {
    const base = String(raw ?? "").trim() || `column_${idx + 1}`;
    const seen = counts.get(base) || 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}_${seen + 1}`;
  });
}

function coerceScalar(value) {
  const trimmed = value.trim();
  if (trimmed === "") return "";
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return value;
}

export function csvToJson(
  input,
  { delimiter = ",", hasHeader = true, parseTypes = false, mode = "array", keyColumn = null } = {}
) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, data: null, json: "", error: parsed.error };
  if (parsed.rows.length === 0) {
    const emptyVal = mode === "keyed" ? {} : [];
    return { ok: true, data: emptyVal, json: JSON.stringify(emptyVal, null, 2), error: null };
  }

  const convert = (val) => (parseTypes ? coerceScalar(val) : val);

  if (!hasHeader) {
    const data = parsed.rows.map((row) => row.map(convert));
    return { ok: true, data, json: JSON.stringify(data, null, 2), error: null };
  }

  const headers = makeUniqueHeaders(parsed.rows[0]);
  const records = parsed.rows.slice(1).map((row) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = convert(row[i] ?? "");
    }
    return obj;
  });

  if (mode === "keyed") {
    const idx = keyColumn !== null && keyColumn !== "" ? resolveColumnIndex(headers, keyColumn) : 0;
    const targetKey = headers[idx >= 0 ? idx : 0];
    const mapObj = {};
    records.forEach((rec, rowIdx) => {
      const k = rec[targetKey] === "" || rec[targetKey] === null ? `row_${rowIdx + 1}` : String(rec[targetKey]);
      mapObj[k] = rec;
    });
    return { ok: true, data: mapObj, json: JSON.stringify(mapObj, null, 2), error: null };
  }

  return { ok: true, data: records, json: JSON.stringify(records, null, 2), error: null };
}

export function csvToTsv(input, { delimiter = "," } = {}) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, tsv: "", error: parsed.error };
  return { ok: true, tsv: serializeCsv(parsed.rows, { delimiter: "\t" }), error: null };
}

function sanitizeSqlIdentifier(raw, fallback = "col") {
  const cleaned = String(raw ?? "").trim().replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `c_${cleaned}` : cleaned;
}

function escapeSqlValue(raw, { dialect = "standard", inferTypes = true } = {}) {
  const val = raw === null || raw === undefined ? "" : String(raw);
  const trimmed = val.trim();
  if (inferTypes) {
    if (trimmed === "" || trimmed.toLowerCase() === "null") return "NULL";
    if (trimmed.toLowerCase() === "true") return "TRUE";
    if (trimmed.toLowerCase() === "false") return "FALSE";
    // Preserve leading-zero codes (e.g., ZIP/phone "00712") as strings
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n)) return trimmed;
    }
  }
  let escaped = val.replaceAll("'", "''");
  if (dialect === "mysql") {
    escaped = escaped.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r");
  }
  return `'${escaped}'`;
}

/**
 * Generate safe SQL INSERT INTO statements from CSV data.
 */
export function csvToSql(
  input,
  {
    delimiter = ",",
    hasHeader = true,
    tableName = "imported_data",
    dialect = "standard",
    batchInsert = false,
    inferTypes = true,
  } = {}
) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, sql: "", rowCount: 0, error: parsed.error };
  if (parsed.rows.length === 0) return { ok: true, sql: "", rowCount: 0, error: null };

  const colCount = Math.max(...parsed.rows.map((r) => r.length), 1);
  const safeTable = sanitizeSqlIdentifier(tableName, "imported_data");
  const rawHeaders = hasHeader ? parsed.rows[0] : Array.from({ length: colCount }, (_, i) => `col_${i + 1}`);
  const seenCols = new Map();
  const safeCols = Array.from({ length: colCount }, (_, idx) => {
    const base = sanitizeSqlIdentifier(rawHeaders[idx], `col_${idx + 1}`);
    const count = seenCols.get(base) || 0;
    seenCols.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const dataRows = hasHeader ? parsed.rows.slice(1) : parsed.rows;
  if (dataRows.length === 0) {
    return {
      ok: true,
      sql: `-- Table ${safeTable} (${safeCols.join(", ")}) has 0 data rows.`,
      rowCount: 0,
      error: null,
    };
  }

  const colQuote = dialect === "mysql" ? "`" : '"';
  const quotedTable = `${colQuote}${safeTable}${colQuote}`;
  const quotedCols = safeCols.map((c) => `${colQuote}${c}${colQuote}`).join(", ");
  const valueTuples = dataRows.map((row) => {
    const vals = [];
    for (let i = 0; i < colCount; i++) {
      vals.push(escapeSqlValue(row[i] ?? "", { dialect, inferTypes }));
    }
    return `(${vals.join(", ")})`;
  });

  const sql = batchInsert
    ? `INSERT INTO ${quotedTable} (${quotedCols}) VALUES\n  ${valueTuples.join(",\n  ")};`
    : valueTuples.map((tuple) => `INSERT INTO ${quotedTable} (${quotedCols}) VALUES ${tuple};`).join("\n");

  return { ok: true, sql, rowCount: dataRows.length, error: null };
}

export function jsonToCsv(jsonInput, { delimiter = "," } = {}) {
  let parsed = jsonInput;
  if (typeof jsonInput === "string") {
    try {
      parsed = JSON.parse(jsonInput);
    } catch (err) {
      return {
        ok: false,
        csv: "",
        rows: [],
        error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  if (!Array.isArray(parsed)) {
    return {
      ok: false,
      csv: "",
      rows: [],
      error: "JSON must be an array of objects or an array of arrays.",
    };
  }

  if (parsed.length === 0) {
    return { ok: true, csv: "", rows: [], error: null };
  }

  const stringifyCell = (val) => {
    if (val === null || val === undefined) return "";
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
  };

  if (Array.isArray(parsed[0])) {
    const rows = parsed.map((row) => (Array.isArray(row) ? row.map(stringifyCell) : [stringifyCell(row)]));
    return { ok: true, csv: serializeCsv(rows, { delimiter }), rows, error: null };
  }

  if (parsed[0] !== null && typeof parsed[0] === "object") {
    const keys = [];
    const seen = new Set();
    for (const item of parsed) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        for (const k of Object.keys(item)) {
          if (!seen.has(k)) {
            seen.add(k);
            keys.push(k);
          }
        }
      }
    }
    const rows = [keys];
    for (const item of parsed) {
      const obj = item && typeof item === "object" ? item : {};
      rows.push(keys.map((k) => stringifyCell(obj[k])));
    }
    return { ok: true, csv: serializeCsv(rows, { delimiter }), rows, error: null };
  }

  const rows = [["value"], ...parsed.map((v) => [stringifyCell(v)])];
  return { ok: true, csv: serializeCsv(rows, { delimiter }), rows, error: null };
}

function escapeMarkdownCell(value) {
  return String(value ?? "")
    .replaceAll("\r\n", "<br>")
    .replaceAll("\n", "<br>")
    .replaceAll("\r", "<br>")
    .replaceAll("|", "\\|");
}

function unescapeMarkdownCell(value) {
  return String(value ?? "")
    .trim()
    .replaceAll("\\|", "|")
    .replace(/<br\s*\/?>/gi, "\n");
}

export function rowsToMarkdownTable(rows, { hasHeader = true, alignment = null, alignments = null } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return "";
  const colCount = Math.max(...rows.map((r) => r.length), 1);

  const normalizeRow = (r) => {
    const padded = [];
    for (let i = 0; i < colCount; i++) {
      padded.push(escapeMarkdownCell(r[i] ?? ""));
    }
    return `| ${padded.join(" | ")} |`;
  };

  const sepCell = (idx) => {
    const a = Array.isArray(alignments) ? alignments[idx] : alignment;
    if (a === "left") return ":---";
    if (a === "center") return ":---:";
    if (a === "right") return "---:";
    return "---";
  };

  const headerRow = hasHeader ? rows[0] : Array.from({ length: colCount }, (_, i) => `Column ${i + 1}`);
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const separator = `| ${Array.from({ length: colCount }, (_, i) => sepCell(i)).join(" | ")} |`;

  return [normalizeRow(headerRow), separator, ...dataRows.map(normalizeRow)].join("\n");
}

export function csvToMarkdownTable(input, { delimiter = ",", hasHeader = true, alignment = null, alignments = null } = {}) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, markdown: "", error: parsed.error };
  return {
    ok: true,
    markdown: rowsToMarkdownTable(parsed.rows, { hasHeader, alignment, alignments }),
    error: null,
  };
}

function splitMarkdownRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);

  const cells = [];
  let current = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "|") {
      current += "\\|";
      i++;
    } else if (s[i] === "|") {
      cells.push(unescapeMarkdownCell(current));
      current = "";
    } else {
      current += s[i];
    }
  }
  cells.push(unescapeMarkdownCell(current));
  return cells;
}

function isMarkdownSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("-")) return false;
  const stripped = trimmed.replace(/^\||\|$/g, "");
  const parts = stripped.split("|");
  return parts.length > 0 && parts.every((p) => /^\s*:?-{3,}:?\s*$/.test(p));
}

export function markdownTableToRows(markdown) {
  const lines = stripBom(String(markdown ?? ""))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "" && l.includes("|"));

  if (lines.length === 0) {
    return { ok: false, rows: [], error: "No Markdown table rows found. Expected pipe-separated rows like | A | B |." };
  }

  const rows = [];
  for (const line of lines) {
    if (isMarkdownSeparatorLine(line)) continue;
    rows.push(splitMarkdownRow(line));
  }

  if (rows.length === 0) {
    return { ok: false, rows: [], error: "Markdown table contains only a separator row." };
  }

  return { ok: true, rows, error: null };
}

export function markdownTableToCsv(markdown, { delimiter = "," } = {}) {
  const parsed = markdownTableToRows(markdown);
  if (!parsed.ok) return { ok: false, csv: "", rows: [], error: parsed.error };
  return {
    ok: true,
    csv: serializeCsv(parsed.rows, { delimiter }),
    rows: parsed.rows,
    error: null,
  };
}

export function jsonToMarkdownTable(jsonInput, options = {}) {
  const res = jsonToCsv(jsonInput);
  if (!res.ok) return { ok: false, markdown: "", error: res.error };
  return {
    ok: true,
    markdown: rowsToMarkdownTable(res.rows, { hasHeader: true, ...options }),
    error: null,
  };
}

export function markdownTableToJson(markdown, { hasHeader = true, parseTypes = false } = {}) {
  const csvRes = markdownTableToCsv(markdown);
  if (!csvRes.ok) return { ok: false, json: "", data: null, error: csvRes.error };
  return csvToJson(csvRes.csv, { hasHeader, parseTypes });
}
