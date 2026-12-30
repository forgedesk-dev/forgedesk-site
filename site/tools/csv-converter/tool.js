// Pure RFC 4180 CSV parser, cleaner, splitter, and CSV <-> JSON <-> Markdown converter.
// Safe to import in both browser ES modules and Node.js unit tests (no DOM globals).

/**
 * Strip UTF-8 BOM if present.
 */
function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Parse RFC 4180 CSV text into a 2D array of strings.
 * Properly handles quoted commas, escaped quotes (""), multiline quoted fields,
 * and CRLF / LF / CR line endings.
 */
export function parseCsv(input, { delimiter = ",", strictQuotes = true } = {}) {
  const text = stripBom(String(input ?? ""));
  if (text === "") {
    return { ok: true, rows: [], error: null };
  }
  const delim = typeof delimiter === "string" && delimiter.length === 1 ? delimiter : ",";

  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
      continue;
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      i += 1;
    } else if (ch === delim) {
      row.push(field);
      field = "";
      fieldStarted = false;
      i += 1;
    } else if (ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      i += text[i + 1] === "\n" ? 2 : 1;
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      fieldStarted = false;
      i += 1;
    } else {
      field += ch;
      fieldStarted = true;
      i += 1;
    }
  }

  if (inQuotes && strictQuotes) {
    return {
      ok: false,
      rows: [],
      error: "Unclosed quoted field detected in CSV input.",
    };
  }

  if (fieldStarted || field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return { ok: true, rows, error: null };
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

/**
 * Clean CSV rows: trim whitespace, drop empty rows, deduplicate rows.
 */
export function cleanCsv(
  input,
  {
    delimiter = ",",
    hasHeader = true,
    trimWhitespace = true,
    dropEmptyRows = true,
    dedupeRows = true,
    caseInsensitiveDedupe = false,
  } = {}
) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, csv: "", rows: [], stats: null, error: parsed.error };
  if (parsed.rows.length === 0) {
    return {
      ok: true,
      csv: "",
      rows: [],
      stats: { inputRows: 0, outputRows: 0, emptyRemoved: 0, duplicatesRemoved: 0, cellsTrimmed: 0 },
      error: null,
    };
  }

  let cellsTrimmed = 0;
  const trimmedRows = parsed.rows.map((row) =>
    row.map((cell) => {
      if (!trimWhitespace) return cell;
      const t = cell.trim();
      if (t !== cell) cellsTrimmed++;
      return t;
    })
  );

  let header = null;
  let dataRows = trimmedRows;
  if (hasHeader && trimmedRows.length > 0) {
    header = trimmedRows[0];
    dataRows = trimmedRows.slice(1);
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
      const key = JSON.stringify(caseInsensitiveDedupe ? row.map((c) => c.toLowerCase()) : row);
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

export function csvToJson(input, { delimiter = ",", hasHeader = true, parseTypes = false } = {}) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, data: null, json: "", error: parsed.error };
  if (parsed.rows.length === 0) return { ok: true, data: [], json: "[]", error: null };

  const convert = (val) => (parseTypes ? coerceScalar(val) : val);

  if (!hasHeader) {
    const data = parsed.rows.map((row) => row.map(convert));
    return { ok: true, data, json: JSON.stringify(data, null, 2), error: null };
  }

  const headers = makeUniqueHeaders(parsed.rows[0]);
  const data = parsed.rows.slice(1).map((row) => {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = convert(row[i] ?? "");
    }
    return obj;
  });
  return { ok: true, data, json: JSON.stringify(data, null, 2), error: null };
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

  // Array of primitives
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

export function rowsToMarkdownTable(rows, { hasHeader = true } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return "";
  const colCount = Math.max(...rows.map((r) => r.length), 1);

  const normalizeRow = (r) => {
    const padded = [];
    for (let i = 0; i < colCount; i++) {
      padded.push(escapeMarkdownCell(r[i] ?? ""));
    }
    return `| ${padded.join(" | ")} |`;
  };

  const headerRow = hasHeader ? rows[0] : Array.from({ length: colCount }, (_, i) => `Column ${i + 1}`);
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const separator = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;

  return [normalizeRow(headerRow), separator, ...dataRows.map(normalizeRow)].join("\n");
}

export function csvToMarkdownTable(input, { delimiter = ",", hasHeader = true } = {}) {
  const parsed = parseCsv(input, { delimiter });
  if (!parsed.ok) return { ok: false, markdown: "", error: parsed.error };
  return {
    ok: true,
    markdown: rowsToMarkdownTable(parsed.rows, { hasHeader }),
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

export function jsonToMarkdownTable(jsonInput) {
  const res = jsonToCsv(jsonInput);
  if (!res.ok) return { ok: false, markdown: "", error: res.error };
  return {
    ok: true,
    markdown: rowsToMarkdownTable(res.rows, { hasHeader: true }),
    error: null,
  };
}

export function markdownTableToJson(markdown, { hasHeader = true, parseTypes = false } = {}) {
  const csvRes = markdownTableToCsv(markdown);
  if (!csvRes.ok) return { ok: false, json: "", data: null, error: csvRes.error };
  return csvToJson(csvRes.csv, { hasHeader, parseTypes });
}
