// Pure Diff Studio engine: Myers O(ND) line diff with prefix/suffix trimming and a
// bounded edit-distance guard, token-level LCS for intra-line highlighting, unified
// patch formatting, comparison stats, summary / JSON / self-contained HTML reports,
// and file validation guards. Zero DOM globals so it runs in browsers and Node tests.

export const MAX_FILE_BYTES = 500 * 1024;
export const MAX_COMPARE_CHARS = 5_000_000;
export const DEFAULT_MAX_D = 2000;
export const MAX_CONTEXT_LINES = 20;
export const MAX_TOKEN_CELLS = 160000;

export const ALLOWED_EXTENSIONS = [
  "txt", "md", "json", "js", "ts", "css", "html",
  "csv", "xml", "yml", "yaml", "py", "sql",
];

export const DEFAULT_OPTIONS = Object.freeze({
  ignoreWhitespace: false,
  ignoreCase: false,
  ignoreBlankLines: false,
  trimTrailing: true,
  contextLines: 3,
});

export const EXAMPLES = [
  {
    id: "json",
    label: "JSON config",
    description: "Service configuration with version, pool, SSL, and rate-limit edits.",
    leftName: "config.json",
    rightName: "config.json",
    left: [
      "{",
      '  "name": "forge-api",',
      '  "version": "2.3.0",',
      '  "port": 8080,',
      '  "database": {',
      '    "host": "db.internal",',
      '    "pool": 5,',
      '    "ssl": false',
      "  },",
      '  "features": ["billing", "webhooks"],',
      '  "logLevel": "info"',
      "}",
      "",
    ].join("\n"),
    right: [
      "{",
      '  "name": "forge-api",',
      '  "version": "2.4.0",',
      '  "port": 8080,',
      '  "database": {',
      '    "host": "db.internal",',
      '    "pool": 12,',
      '    "ssl": true',
      "  },",
      '  "features": ["billing", "webhooks", "audit-log"],',
      '  "logLevel": "warn",',
      '  "rateLimit": {',
      '    "windowMs": 60000,',
      '    "max": 120',
      "  }",
      "}",
      "",
    ].join("\n"),
  },
  {
    id: "js",
    label: "JS function",
    description: "Refactoring a cart discount function with new guard clauses and coupon logic.",
    leftName: "cart.js",
    rightName: "cart.js",
    left: [
      "function applyDiscount(cart, member) {",
      "  let total = 0;",
      "  for (const item of cart) {",
      "    total += item.price * item.qty;",
      "  }",
      "  if (member) {",
      "    total = total * 0.95;",
      "  }",
      "  return Math.round(total * 100) / 100;",
      "}",
      "",
    ].join("\n"),
    right: [
      "function applyDiscount(cart, member, coupon) {",
      "  let subtotal = 0;",
      "  for (const item of cart) {",
      "    if (item.qty <= 0) continue;",
      "    subtotal += item.price * item.qty;",
      "  }",
      "  let discount = member ? 0.05 : 0;",
      "  if (coupon && subtotal >= coupon.minSpend) {",
      "    discount += coupon.rate;",
      "  }",
      "  const total = subtotal * (1 - Math.min(discount, 0.4));",
      "  return Math.round(total * 100) / 100;",
      "}",
      "",
    ].join("\n"),
  },
  {
    id: "prose",
    label: "Prose",
    description: "Editing a shipping update notice with changed times, ranges, and policy lines.",
    leftName: "shipping-update-v1.md",
    rightName: "shipping-update-v2.md",
    left: [
      "Shipping update for December",
      "",
      "Orders placed before 2 PM IST ship the same business day.",
      "Delivery usually takes 3 to 5 working days across metro cities.",
      "We currently do not ship to international addresses.",
      "",
      "If your parcel is delayed, reply to your confirmation email.",
      "",
    ].join("\n"),
    right: [
      "Shipping update for December",
      "",
      "Orders placed before 4 PM IST ship the same business day.",
      "Delivery usually takes 2 to 4 working days across metro cities,",
      "and 5 to 7 working days for other serviceable pincodes.",
      "We now ship to select international addresses at checkout.",
      "",
      "If your parcel is delayed by more than 48 hours, reply to your",
      "confirmation email with your order number.",
      "",
    ].join("\n"),
  },
  {
    id: "csv",
    label: "CSV",
    description: "Pricing table with updated plan rates, seat limits, and a new enterprise tier.",
    leftName: "pricing.csv",
    rightName: "pricing.csv",
    left: [
      "plan,monthly_usd,annual_usd,seats",
      "starter,0,0,1",
      "pro,12,120,3",
      "team,29,290,10",
      "business,79,790,25",
      "",
    ].join("\n"),
    right: [
      "plan,monthly_usd,annual_usd,seats",
      "starter,0,0,1",
      "pro,14,140,5",
      "team,29,290,12",
      "business,79,790,40",
      "enterprise,custom,custom,unlimited",
      "",
    ].join("\n"),
  },
];

/* ------------------------------------------------------------------ */
/* Small shared helpers                                                */
/* ------------------------------------------------------------------ */

function nowMs() {
  return typeof performance !== "undefined" && performance && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function sanitizeLabel(name, fallback) {
  const s = String(name ?? "").replace(/[\r\n\t]+/g, " ").trim();
  return s || fallback;
}

export function formatBytes(n) {
  const bytes = Math.max(0, Number(n) || 0);
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes % 1024 === 0 ? 0 : 1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeOptions(raw = {}) {
  const o = raw && typeof raw === "object" ? raw : {};
  const ctxRaw = Number(o.contextLines);
  const contextLines = Number.isFinite(ctxRaw)
    ? Math.max(0, Math.min(MAX_CONTEXT_LINES, Math.round(ctxRaw)))
    : DEFAULT_OPTIONS.contextLines;
  return {
    ignoreWhitespace: Boolean(o.ignoreWhitespace),
    ignoreCase: Boolean(o.ignoreCase),
    ignoreBlankLines: Boolean(o.ignoreBlankLines),
    trimTrailing: o.trimTrailing === undefined ? DEFAULT_OPTIONS.trimTrailing : Boolean(o.trimTrailing),
    contextLines,
  };
}

export function describeOptions(rawOptions = {}) {
  const o = normalizeOptions(rawOptions);
  const active = [];
  if (o.ignoreWhitespace) active.push("ignore whitespace");
  if (o.ignoreCase) active.push("ignore case");
  if (o.ignoreBlankLines) active.push("ignore blank lines");
  if (!o.trimTrailing) active.push("keep trailing spaces");
  if (o.contextLines !== DEFAULT_OPTIONS.contextLines) active.push(`context ${o.contextLines}`);
  return active;
}

export function validateFile(name, size) {
  const rawName = String(name ?? "").trim();
  if (!rawName) return { ok: false, reason: "Missing file name." };
  const dot = rawName.lastIndexOf(".");
  const ext = dot > 0 && dot < rawName.length - 1 ? rawName.slice(dot + 1).toLowerCase() : "";
  if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      reason: `Unsupported file type${ext ? ` .${ext}` : ""} — allowed: ${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(", ")}.`,
    };
  }
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes < 0) {
    return { ok: false, reason: "File size could not be determined." };
  }
  if (bytes > MAX_FILE_BYTES) {
    return {
      ok: false,
      reason: `File is ${formatBytes(bytes)} — over the ${formatBytes(MAX_FILE_BYTES)} limit. Trim it or paste only the section you need.`,
    };
  }
  return { ok: true, ext };
}

export function suggestExportBase(leftName, rightName) {
  const clean = (n) => {
    const base = String(n ?? "").trim().replace(/\.[A-Za-z0-9]+$/, "");
    return base.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  };
  const l = clean(leftName);
  const r = clean(rightName);
  if (l && r && l !== r) return `${l}-vs-${r}`;
  return l || r || "comparison";
}

/* ------------------------------------------------------------------ */
/* Line splitting & normalization                                      */
/* ------------------------------------------------------------------ */

export function splitLines(text) {
  const s = String(text ?? "").replace(/\r\n?/g, "\n");
  if (s === "") return [];
  const lines = s.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function normalizeLineForCompare(line, options = {}) {
  let s = String(line ?? "");
  if (options.trimTrailing !== false) s = s.replace(/[ \t]+$/, "");
  if (options.ignoreWhitespace) s = s.replace(/\s+/g, " ").trim();
  if (options.ignoreCase) s = s.toLowerCase();
  return s;
}

/* ------------------------------------------------------------------ */
/* Myers O(ND) shortest edit script (bounded, prefix/suffix trimmed)   */
/* ------------------------------------------------------------------ */

/**
 * Compute a shortest edit script between two key arrays using Myers' O(ND) greedy
 * algorithm with a linear-space-per-layer snapshot trace. Returns null when the
 * edit distance exceeds maxD so callers can fall back without freezing the UI.
 * Ops: { op: "equal"|"delete"|"insert", a?, b? }.
 */
export function myersDiff(a, b, maxD = DEFAULT_MAX_D) {
  const n = a.length;
  const m = b.length;
  if (n === 0 && m === 0) return [];
  if (n === 0) return b.map((_, i) => ({ op: "insert", b: i }));
  if (m === 0) return a.map((_, i) => ({ op: "delete", a: i }));

  const max = n + m;
  const limit = Math.min(max, Math.max(0, Math.floor(Number.isFinite(maxD) ? maxD : DEFAULT_MAX_D)));
  const offset = max;
  const v = new Int32Array(2 * max + 3);
  const trace = [];
  let foundD = -1;

  for (let d = 0; d <= limit; d++) {
    const snap = new Int32Array(2 * d + 1);
    for (let k = -d; k <= d; k++) snap[k + d] = v[offset + k];
    trace.push(snap);

    for (let k = -d; k <= d; k += 2) {
      const idx = offset + k;
      let x;
      if (k === -d || (k !== d && v[idx - 1] < v[idx + 1])) {
        x = v[idx + 1];
      } else {
        x = v[idx - 1] + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[idx] = x;
      if (x >= n && y >= m) {
        foundD = d;
        break;
      }
    }
    if (foundD >= 0) break;
  }

  if (foundD < 0) return null;

  const ops = [];
  let x = n;
  let y = m;
  for (let d = foundD; d >= 1; d--) {
    const prev = trace[d];
    const at = (kk) => prev[kk + d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && at(k - 1) < at(k + 1))) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    const snakeStartX = prevX + (prevK === k - 1 ? 1 : 0);
    const snakeStartY = prevY + (prevK === k + 1 ? 1 : 0);
    while (x > snakeStartX && y > snakeStartY) {
      ops.push({ op: "equal", a: x - 1, b: y - 1 });
      x--;
      y--;
    }
    if (prevK === k - 1) {
      ops.push({ op: "delete", a: x - 1 });
      x--;
    } else {
      ops.push({ op: "insert", b: y - 1 });
      y--;
    }
  }
  while (x > 0 && y > 0) {
    ops.push({ op: "equal", a: x - 1, b: y - 1 });
    x--;
    y--;
  }
  ops.reverse();
  return ops;
}

/* ------------------------------------------------------------------ */
/* Token-level (intra-line) diff via LCS                               */
/* ------------------------------------------------------------------ */

export function tokenizeLine(line) {
  const s = String(line ?? "");
  if (!s) return [];
  return s.match(/[\p{L}\p{N}_]+|\s+|[^\s\p{L}\p{N}_]/gu) || [];
}

function buildParts(tokens, keep) {
  const parts = [];
  for (let i = 0; i < tokens.length; i++) {
    const changed = !keep[i];
    const last = parts[parts.length - 1];
    if (last && last.changed === changed) last.text += tokens[i];
    else parts.push({ text: tokens[i], changed });
  }
  return parts;
}

/**
 * Word/token level comparison of two single lines for intra-line highlighting.
 * Returns merged segments for both sides plus a 0..1 token similarity.
 */
export function diffLineTokens(left, right, rawOptions = {}, tokenOptions = {}) {
  const options = normalizeOptions(rawOptions);
  const maxCells = Number.isFinite(tokenOptions.maxCells) ? Math.max(0, tokenOptions.maxCells) : MAX_TOKEN_CELLS;
  const leftRaw = String(left ?? "");
  const rightRaw = String(right ?? "");
  const leftSrc = options.trimTrailing ? leftRaw.replace(/[ \t]+$/, "") : leftRaw;
  const rightSrc = options.trimTrailing ? rightRaw.replace(/[ \t]+$/, "") : rightRaw;
  const a = tokenizeLine(leftSrc);
  const b = tokenizeLine(rightSrc);

  const eq = (x, y) => {
    if (options.ignoreWhitespace && /^\s+$/.test(x) && /^\s+$/.test(y)) return true;
    return options.ignoreCase ? x.toLowerCase() === y.toLowerCase() : x === y;
  };

  let pre = 0;
  while (pre < a.length && pre < b.length && eq(a[pre], b[pre])) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && eq(a[a.length - 1 - suf], b[b.length - 1 - suf])) suf++;

  const midA = a.slice(pre, a.length - suf);
  const midB = b.slice(pre, b.length - suf);
  const aKeep = new Array(a.length).fill(false);
  const bKeep = new Array(b.length).fill(false);
  for (let i = 0; i < pre; i++) {
    aKeep[i] = true;
    bKeep[i] = true;
  }
  for (let i = 0; i < suf; i++) {
    aKeep[a.length - 1 - i] = true;
    bKeep[b.length - 1 - i] = true;
  }

  let matchedMid = 0;
  if (midA.length > 0 && midB.length > 0 && midA.length * midB.length <= maxCells) {
    const n = midA.length;
    const m = midB.length;
    const w = m + 1;
    const dp = new Int32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (eq(midA[i], midB[j])) {
          dp[i * w + j] = dp[(i + 1) * w + j + 1] + 1;
        } else {
          const down = dp[(i + 1) * w + j];
          const rightV = dp[i * w + j + 1];
          dp[i * w + j] = down >= rightV ? down : rightV;
        }
      }
    }
    matchedMid = dp[0];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (eq(midA[i], midB[j])) {
        aKeep[pre + i] = true;
        bKeep[pre + j] = true;
        i++;
        j++;
      } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
        i++;
      } else {
        j++;
      }
    }
  }

  const matched = pre + suf + matchedMid;
  const total = a.length + b.length;
  const similarity = total === 0 ? 1 : (2 * matched) / total;
  return {
    leftParts: buildParts(a, aKeep),
    rightParts: buildParts(b, bKeep),
    similarity: Math.max(0, Math.min(1, similarity)),
    tokensLeft: a.length,
    tokensRight: b.length,
    matchedTokens: matched,
  };
}

function partsToHtml(parts, kind) {
  const cls = kind === "del" ? "ds-intra ds-intra-del" : "ds-intra ds-intra-add";
  return parts
    .map((p) => (p.changed ? `<span class="${cls}">${escapeHtml(p.text)}</span>` : escapeHtml(p.text)))
    .join("");
}

/* ------------------------------------------------------------------ */
/* Hunk builder                                                        */
/* ------------------------------------------------------------------ */

export function buildHunks(rows, contextLines = 3) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const ctxRaw = Number(contextLines);
  const C = Number.isFinite(ctxRaw) ? Math.max(0, Math.min(MAX_CONTEXT_LINES, Math.round(ctxRaw))) : 3;
  const changeIdx = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].type !== "equal") changeIdx.push(i);
  }
  if (changeIdx.length === 0) return [];

  const groups = [];
  let gStart = Math.max(0, changeIdx[0] - C);
  let gEnd = Math.min(rows.length - 1, changeIdx[0] + C);
  for (let k = 1; k < changeIdx.length; k++) {
    const idx = changeIdx[k];
    const start = Math.max(0, idx - C);
    const end = Math.min(rows.length - 1, idx + C);
    if (start <= gEnd + 1) {
      if (end > gEnd) gEnd = end;
    } else {
      groups.push([gStart, gEnd]);
      gStart = start;
      gEnd = end;
    }
  }
  groups.push([gStart, gEnd]);

  return groups.map(([startRow, endRow], index) => {
    let oldLines = 0;
    let newLines = 0;
    let firstOld = null;
    let firstNew = null;
    let firstChangeRow = startRow;
    let foundChange = false;
    for (let r = startRow; r <= endRow; r++) {
      const row = rows[r];
      if (!foundChange && row.type !== "equal") {
        firstChangeRow = r;
        foundChange = true;
      }
      if (row.leftNo != null) {
        oldLines++;
        if (firstOld === null) firstOld = row.leftNo;
      }
      if (row.rightNo != null) {
        newLines++;
        if (firstNew === null) firstNew = row.rightNo;
      }
    }
    let oldStart;
    if (oldLines > 0) {
      oldStart = firstOld;
    } else {
      oldStart = 0;
      for (let r = startRow - 1; r >= 0; r--) {
        if (rows[r].leftNo != null) {
          oldStart = rows[r].leftNo;
          break;
        }
      }
    }
    let newStart;
    if (newLines > 0) {
      newStart = firstNew;
    } else {
      newStart = 0;
      for (let r = startRow - 1; r >= 0; r--) {
        if (rows[r].rightNo != null) {
          newStart = rows[r].rightNo;
          break;
        }
      }
    }
    const header = `@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`;
    return { index, startRow, endRow, firstChangeRow, oldStart, oldLines, newStart, newLines, header };
  });
}

/* ------------------------------------------------------------------ */
/* Main line diff                                                      */
/* ------------------------------------------------------------------ */

function makeEmptyStats(linesOriginal = 0, linesModified = 0) {
  return {
    added: 0,
    removed: 0,
    changed: 0,
    unchanged: 0,
    hunks: 0,
    similarity: 0,
    linesOriginal,
    linesModified,
    effectiveOriginal: 0,
    effectiveModified: 0,
    ignoredBlankOriginal: 0,
    ignoredBlankModified: 0,
  };
}

/**
 * Compare two texts line by line.
 * Options: ignoreWhitespace, ignoreCase, ignoreBlankLines, trimTrailing, contextLines.
 * diffOptions.maxD overrides the Myers edit-distance budget (default 2000).
 */
export function computeLineDiff(originalText, modifiedText, rawOptions = {}, diffOptions = {}) {
  const t0 = nowMs();
  const options = normalizeOptions(rawOptions);
  const leftText = originalText == null ? "" : String(originalText);
  const rightText = modifiedText == null ? "" : String(modifiedText);

  if (leftText.length + rightText.length > MAX_COMPARE_CHARS) {
    return {
      ok: false,
      error: `Inputs total ${formatBytes(leftText.length + rightText.length)} of text — over the ${formatBytes(MAX_COMPARE_CHARS)} safety limit. Split the comparison into smaller sections.`,
      identical: false,
      empty: false,
      options,
      rows: [],
      hunks: [],
      stats: makeEmptyStats(splitLines(leftText).length, splitLines(rightText).length),
      meta: { elapsedMs: nowMs() - t0, algorithm: "none", guarded: false, maxD: 0, totalRows: 0 },
    };
  }

  const leftLines = splitLines(leftText);
  const rightLines = splitLines(rightText);

  const leftEntries = [];
  for (let i = 0; i < leftLines.length; i++) {
    const text = leftLines[i];
    const key = normalizeLineForCompare(text, options);
    if (options.ignoreBlankLines && key.trim() === "") continue;
    leftEntries.push({ text, no: i + 1, key });
  }
  const rightEntries = [];
  for (let i = 0; i < rightLines.length; i++) {
    const text = rightLines[i];
    const key = normalizeLineForCompare(text, options);
    if (options.ignoreBlankLines && key.trim() === "") continue;
    rightEntries.push({ text, no: i + 1, key });
  }

  const rows = [];
  const pushEqual = (li, ri) => {
    const l = leftEntries[li];
    const r = rightEntries[ri];
    rows.push({ type: "equal", leftNo: l.no, rightNo: r.no, left: l.text, right: r.text });
  };
  const pushDelete = (li) => {
    const l = leftEntries[li];
    rows.push({ type: "delete", leftNo: l.no, rightNo: null, left: l.text, right: null });
  };
  const pushInsert = (ri) => {
    const r = rightEntries[ri];
    rows.push({ type: "insert", leftNo: null, rightNo: r.no, left: null, right: r.text });
  };
  const pushReplace = (li, ri) => {
    const l = leftEntries[li];
    const r = rightEntries[ri];
    const tok = diffLineTokens(l.text, r.text, options);
    rows.push({
      type: "replace",
      leftNo: l.no,
      rightNo: r.no,
      left: l.text,
      right: r.text,
      leftParts: tok.leftParts,
      rightParts: tok.rightParts,
      leftHtml: partsToHtml(tok.leftParts, "del"),
      rightHtml: partsToHtml(tok.rightParts, "add"),
      tokenSimilarity: tok.similarity,
    });
  };

  // Trim common prefix and suffix (always part of some optimal alignment).
  let prefix = 0;
  const minLen = Math.min(leftEntries.length, rightEntries.length);
  while (prefix < minLen && leftEntries[prefix].key === rightEntries[prefix].key) prefix++;
  let suffix = 0;
  while (
    suffix < leftEntries.length - prefix &&
    suffix < rightEntries.length - prefix &&
    leftEntries[leftEntries.length - 1 - suffix].key === rightEntries[rightEntries.length - 1 - suffix].key
  ) {
    suffix++;
  }

  for (let i = 0; i < prefix; i++) pushEqual(i, i);

  const midL = leftEntries.length - prefix - suffix;
  const midR = rightEntries.length - prefix - suffix;
  let algorithm = "trivial";
  let guarded = false;
  let maxD = Number.isFinite(diffOptions.maxD) ? Math.max(0, Math.floor(diffOptions.maxD)) : DEFAULT_MAX_D;

  if (midL === 0 && midR === 0) {
    // Only identical lines.
  } else if (midL === 0) {
    for (let j = 0; j < midR; j++) pushInsert(prefix + j);
  } else if (midR === 0) {
    for (let i = 0; i < midL; i++) pushDelete(prefix + i);
  } else {
    const aKeys = new Array(midL);
    for (let i = 0; i < midL; i++) aKeys[i] = leftEntries[prefix + i].key;
    const bKeys = new Array(midR);
    for (let j = 0; j < midR; j++) bKeys[j] = rightEntries[prefix + j].key;
    const midOps = myersDiff(aKeys, bKeys, maxD);
    let ops = midOps;
    if (ops) {
      algorithm = "myers";
    } else {
      guarded = true;
      algorithm = "fallback";
      ops = [];
      for (let i = 0; i < midL; i++) ops.push({ op: "delete", a: i });
      for (let j = 0; j < midR; j++) ops.push({ op: "insert", b: j });
    }

    let k = 0;
    while (k < ops.length) {
      const op = ops[k];
      if (op.op === "equal") {
        pushEqual(prefix + op.a, prefix + op.b);
        k++;
        continue;
      }
      const dels = [];
      const ins = [];
      while (k < ops.length && ops[k].op !== "equal") {
        if (ops[k].op === "delete") dels.push(prefix + ops[k].a);
        else ins.push(prefix + ops[k].b);
        k++;
      }
      const pairs = Math.min(dels.length, ins.length);
      for (let p = 0; p < pairs; p++) pushReplace(dels[p], ins[p]);
      for (let p = pairs; p < dels.length; p++) pushDelete(dels[p]);
      for (let p = pairs; p < ins.length; p++) pushInsert(ins[p]);
    }
  }

  const suffixLeftStart = prefix + midL;
  const suffixRightStart = prefix + midR;
  for (let k = 0; k < suffix; k++) pushEqual(suffixLeftStart + k, suffixRightStart + k);

  // Stats
  let added = 0;
  let removed = 0;
  let changed = 0;
  let unchanged = 0;
  let replaceUnits = 0;
  for (const row of rows) {
    if (row.type === "equal") unchanged++;
    else if (row.type === "insert") added++;
    else if (row.type === "delete") removed++;
    else {
      changed++;
      replaceUnits += row.tokenSimilarity != null ? row.tokenSimilarity : 0;
    }
  }

  const effOrig = leftEntries.length;
  const effMod = rightEntries.length;
  let similarity;
  if (effOrig === 0 && effMod === 0) similarity = 100;
  else if (effOrig === 0 || effMod === 0) similarity = 0;
  else {
    const units = unchanged + replaceUnits;
    similarity = (2 * units * 100) / (effOrig + effMod);
    similarity = Math.max(0, Math.min(100, similarity));
  }
  similarity = Math.round(similarity * 10) / 10;

  const identical = changed === 0 && added === 0 && removed === 0;
  const empty = effOrig === 0 && effMod === 0;
  const hunks = buildHunks(rows, options.contextLines);

  return {
    ok: true,
    error: null,
    identical,
    empty,
    options,
    rows,
    hunks,
    stats: {
      added,
      removed,
      changed,
      unchanged,
      hunks: hunks.length,
      similarity,
      linesOriginal: leftLines.length,
      linesModified: rightLines.length,
      effectiveOriginal: effOrig,
      effectiveModified: effMod,
      ignoredBlankOriginal: leftLines.length - effOrig,
      ignoredBlankModified: rightLines.length - effMod,
    },
    meta: {
      elapsedMs: nowMs() - t0,
      algorithm,
      guarded,
      maxD,
      totalRows: rows.length,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Unified diff formatting                                             */
/* ------------------------------------------------------------------ */

export function formatUnifiedDiff(resultOrRows, options = {}) {
  const rows = Array.isArray(resultOrRows) ? resultOrRows : resultOrRows?.rows;
  if (!Array.isArray(rows) || rows.length === 0) return "";
  const contextRaw = options.contextLines != null
    ? options.contextLines
    : (resultOrRows?.options?.contextLines != null ? resultOrRows.options.contextLines : DEFAULT_OPTIONS.contextLines);
  const hunks = buildHunks(rows, contextRaw);
  if (hunks.length === 0) return "";
  const leftName = sanitizeLabel(options.leftName, "original");
  const rightName = sanitizeLabel(options.rightName, "modified");
  const out = [`--- a/${leftName}`, `+++ b/${rightName}`];
  for (const h of hunks) {
    out.push(h.header);
    for (let r = h.startRow; r <= h.endRow; r++) {
      const row = rows[r];
      if (row.type === "equal") {
        out.push(` ${row.left}`);
      } else if (row.type === "delete") {
        out.push(`-${row.left}`);
      } else if (row.type === "insert") {
        out.push(`+${row.right}`);
      } else {
        out.push(`-${row.left}`);
        out.push(`+${row.right}`);
      }
    }
  }
  return `${out.join("\n")}\n`;
}

/* ------------------------------------------------------------------ */
/* Row HTML renderers (strictly escaped)                               */
/* ------------------------------------------------------------------ */

export function renderRowLeftHtml(row) {
  if (!row || row.left == null) return "";
  if (row.type === "replace" && typeof row.leftHtml === "string") return row.leftHtml;
  return escapeHtml(row.left);
}

export function renderRowRightHtml(row) {
  if (!row || row.right == null) return "";
  if (row.type === "replace" && typeof row.rightHtml === "string") return row.rightHtml;
  return escapeHtml(row.right);
}

export function renderSideRowHtml(row, options = {}) {
  const attrs = `${options.hunkIndex != null ? ` data-hunk="${options.hunkIndex}"` : ""}${options.rowIndex != null ? ` data-row="${options.rowIndex}"` : ""}`;
  const leftHtml = renderRowLeftHtml(row);
  const rightHtml = renderRowRightHtml(row);
  const leftNo = row.leftNo != null ? String(row.leftNo) : "";
  const rightNo = row.rightNo != null ? String(row.rightNo) : "";
  if (row.type === "delete") {
    return `<tr class="ds-row ds-row-delete"${attrs}><td class="ds-no ds-l">${leftNo}</td><td class="ds-sign ds-l">−</td><td class="ds-code ds-l ds-divider">${leftHtml}</td><td class="ds-no ds-fill ds-r"></td><td class="ds-sign ds-fill ds-r"></td><td class="ds-code ds-fill ds-r"></td></tr>`;
  }
  if (row.type === "insert") {
    return `<tr class="ds-row ds-row-insert"${attrs}><td class="ds-no ds-fill ds-l"></td><td class="ds-sign ds-fill ds-l"></td><td class="ds-code ds-fill ds-l ds-divider"></td><td class="ds-no ds-r">${rightNo}</td><td class="ds-sign ds-r">+</td><td class="ds-code ds-r">${rightHtml}</td></tr>`;
  }
  if (row.type === "replace") {
    return `<tr class="ds-row ds-row-replace"${attrs}><td class="ds-no ds-l">${leftNo}</td><td class="ds-sign ds-l">−</td><td class="ds-code ds-l ds-divider">${leftHtml}</td><td class="ds-no ds-r">${rightNo}</td><td class="ds-sign ds-r">+</td><td class="ds-code ds-r">${rightHtml}</td></tr>`;
  }
  return `<tr class="ds-row ds-row-equal"${attrs}><td class="ds-no ds-l">${leftNo}</td><td class="ds-sign ds-l"></td><td class="ds-code ds-l ds-divider">${leftHtml}</td><td class="ds-no ds-r">${rightNo}</td><td class="ds-sign ds-r"></td><td class="ds-code ds-r">${rightHtml}</td></tr>`;
}

export function renderSideTableHtml(rows, options = {}) {
  const leftName = sanitizeLabel(options.leftName, "original");
  const rightName = sanitizeLabel(options.rightName, "modified");
  const body = (rows || []).map((row) => renderSideRowHtml(row)).join("");
  return `<table class="ds-table" aria-label="Side-by-side line diff"><colgroup><col class="ds-col-no"><col class="ds-col-sign"><col><col class="ds-col-no"><col class="ds-col-sign"><col></colgroup><thead><tr><th colspan="3" class="ds-th-l"><span class="ds-th-dot ds-dot-del"></span>Original · ${escapeHtml(leftName)}</th><th colspan="3" class="ds-th-r"><span class="ds-th-dot ds-dot-add"></span>Modified · ${escapeHtml(rightName)}</th></tr></thead><tbody>${body}</tbody></table>`;
}

/* ------------------------------------------------------------------ */
/* Summary, JSON, and self-contained HTML report                       */
/* ------------------------------------------------------------------ */

export function formatSummaryText(result, options = {}) {
  const stats = result?.stats || makeEmptyStats();
  const opts = result?.options || normalizeOptions(options.options || {});
  const leftName = sanitizeLabel(options.leftName, "original");
  const rightName = sanitizeLabel(options.rightName, "modified");
  const status = !result?.ok
    ? "Error"
    : result.empty
      ? "Both panes empty"
      : result.identical
        ? "Identical"
        : "Differences found";
  const lines = [
    "Diff Studio — Comparison Summary",
    `Original: ${leftName} (${stats.linesOriginal ?? 0} lines)`,
    `Modified: ${rightName} (${stats.linesModified ?? 0} lines)`,
    `Status: ${status}`,
    `Similarity: ${(Number(stats.similarity) || 0).toFixed(1)}%`,
    `Changes: +${stats.added ?? 0} added · −${stats.removed ?? 0} removed · ~${stats.changed ?? 0} changed · ${stats.unchanged ?? 0} unchanged`,
    `Hunks: ${stats.hunks ?? 0} (context ${opts.contextLines} lines)`,
    `Options: ignore whitespace ${opts.ignoreWhitespace ? "on" : "off"} · ignore case ${opts.ignoreCase ? "on" : "off"} · ignore blank lines ${opts.ignoreBlankLines ? "on" : "off"} · trim trailing spaces ${opts.trimTrailing ? "on" : "off"}`,
  ];
  if (result?.meta?.guarded) lines.push("Note: large change set aligned with the fast block fallback (non-minimal but complete).");
  if (options.elapsedMs != null && Number.isFinite(options.elapsedMs)) {
    lines.push(`Computed in: ${Math.max(0, options.elapsedMs).toFixed(1)} ms`);
  }
  lines.push("Generated locally in ForgeDesk Diff Studio — no text left the browser.");
  return lines.join("\n");
}

export function buildJsonReport(result, options = {}) {
  const stats = result?.stats || makeEmptyStats();
  const opts = result?.options || normalizeOptions(options.options || {});
  const leftName = sanitizeLabel(options.leftName, "original");
  const rightName = sanitizeLabel(options.rightName, "modified");
  return {
    tool: "ForgeDesk Diff Studio",
    version: 1,
    generatedAt: options.generatedAt || new Date().toISOString(),
    leftName,
    rightName,
    identical: Boolean(result?.identical),
    empty: Boolean(result?.empty),
    similarity: Number(stats.similarity) || 0,
    stats: { ...stats },
    options: { ...opts },
    activeRules: describeOptions(opts),
    algorithm: result?.meta?.algorithm || "none",
    guarded: Boolean(result?.meta?.guarded),
    hunks: (result?.hunks || []).map((h) => ({
      index: h.index,
      header: h.header,
      oldStart: h.oldStart,
      oldLines: h.oldLines,
      newStart: h.newStart,
      newLines: h.newLines,
    })),
    rows: (result?.rows || []).map((r) => ({
      type: r.type,
      leftNo: r.leftNo,
      rightNo: r.rightNo,
      left: r.left,
      right: r.right,
    })),
  };
}

const REPORT_CSS = `
:root {
  color-scheme: light dark;
  --bg: #fafafa; --surface: #ffffff; --surface-subtle: #f4f4f5; --surface-code: #f6f8fa;
  --border: #e4e4e7; --border-strong: #d4d4d8; --text: #09090b; --muted: #5b5b64;
  --accent: #1d4ed8; --accent-soft: rgba(29, 78, 216, 0.08); --accent-border: rgba(29, 78, 216, 0.28);
  --add: #065f46; --add-bg: rgba(6, 95, 70, 0.075); --add-strong: rgba(6, 95, 70, 0.24);
  --del: #b91c1c; --del-bg: rgba(185, 28, 28, 0.07); --del-strong: rgba(185, 28, 28, 0.22);
  --gutter: #f4f4f5;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #09090b; --surface: #111114; --surface-subtle: #18181c; --surface-code: #0d0d10;
    --border: #27272a; --border-strong: #3f3f46; --text: #f4f4f5; --muted: #9a9aa3;
    --accent: #60a5fa; --accent-soft: rgba(96, 165, 250, 0.14); --accent-border: rgba(96, 165, 250, 0.38);
    --add: #34d399; --add-bg: rgba(52, 211, 153, 0.11); --add-strong: rgba(52, 211, 153, 0.30);
    --del: #f87171; --del-bg: rgba(248, 113, 113, 0.11); --del-strong: rgba(248, 113, 113, 0.30);
    --gutter: #18181c;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0; background: var(--bg); color: var(--text);
  font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
  font-size: 14px; line-height: 1.55; -webkit-font-smoothing: antialiased;
}
.rpt-wrap { max-width: 1240px; margin: 0 auto; padding: 28px 20px 40px; }
.rpt-head { padding-bottom: 18px; border-bottom: 1px solid var(--border); margin-bottom: 18px; }
.rpt-kicker { font-size: 11.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent); margin-bottom: 8px; }
.rpt-head h1 { margin: 0 0 6px; font-size: clamp(22px, 3.4vw, 30px); letter-spacing: -0.03em; line-height: 1.15; word-break: break-word; }
.rpt-arrow { color: var(--muted); font-weight: 500; }
.rpt-status { margin: 0 0 4px; color: var(--text); font-weight: 600; font-size: 14px; }
.rpt-meta { color: var(--muted); font-size: 12.5px; word-break: break-word; }
.rpt-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 10px; margin-top: 16px; }
.rpt-stat { padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface-subtle); }
.rpt-stat span { display: block; font-size: 11.5px; color: var(--muted); font-weight: 500; }
.rpt-stat strong { display: block; font-size: 19px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; margin-top: 2px; }
.rpt-stat strong.add { color: var(--add); }
.rpt-stat strong.del { color: var(--del); }
.rpt-stat strong.chg { color: var(--accent); }
.rpt-panel { border: 1px solid var(--border); border-radius: 12px; background: var(--surface); margin-bottom: 16px; overflow: hidden; }
.rpt-panel h2 { margin: 0; padding: 11px 16px; font-size: 13px; font-weight: 600; background: var(--surface-subtle); border-bottom: 1px solid var(--border); }
.rpt-panel summary { padding: 12px 16px; font-size: 13px; font-weight: 600; cursor: pointer; background: var(--surface-subtle); }
.rpt-empty { margin: 0; padding: 24px 16px; color: var(--muted); font-size: 13px; text-align: center; }
.rpt-scroll { max-height: 72vh; overflow: auto; background: var(--surface-code); }
.rpt-pre { margin: 0; padding: 12px 14px; background: var(--surface-code); color: var(--text); font-family: "JetBrains Mono", ui-monospace, "Cascadia Code", Consolas, monospace; font-size: 12.5px; line-height: 1.62; overflow: auto; white-space: pre; tab-size: 2; }
.rpt-foot { margin-top: 20px; padding-top: 14px; border-top: 1px solid var(--border); color: var(--muted); font-size: 12px; }
.ds-table { border-collapse: collapse; width: max-content; min-width: 100%; table-layout: auto; font-family: "JetBrains Mono", ui-monospace, "Cascadia Code", Consolas, monospace; font-size: 12.5px; line-height: 1.62; tab-size: 2; }
.ds-table th { position: sticky; top: 0; z-index: 2; padding: 7px 10px; text-align: left; background: var(--surface-subtle); color: var(--text); border-bottom: 1px solid var(--border); font-family: "Inter", "Segoe UI", system-ui, sans-serif; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
.ds-table th.ds-th-l { border-right: 1px solid var(--border); }
.ds-th-dot { display: inline-block; width: 8px; height: 8px; border-radius: 999px; margin-right: 6px; vertical-align: 0; }
.ds-dot-del { background: var(--del); }
.ds-dot-add { background: var(--add); }
.ds-table td { padding: 1px 0; vertical-align: top; }
.ds-table td.ds-no { width: 46px; min-width: 46px; padding: 1px 7px 1px 4px; text-align: right; color: var(--muted); background: var(--gutter); border-right: 1px solid var(--border); user-select: none; font-variant-numeric: tabular-nums; font-size: 11.5px; white-space: nowrap; }
.ds-table td.ds-sign { width: 20px; min-width: 20px; padding: 1px 0; text-align: center; font-weight: 600; user-select: none; white-space: nowrap; color: var(--muted); }
.ds-table td.ds-code { padding: 1px 10px; white-space: pre; color: var(--text); }
.ds-table td.ds-divider { border-right: 1px solid var(--border); }
.ds-table td.ds-fill { background-color: var(--surface-subtle); background-image: repeating-linear-gradient(135deg, transparent 0 6px, var(--border) 6px 7px); }
.ds-row-delete td.ds-l, .ds-row-replace td.ds-l { background-color: var(--del-bg); }
.ds-row-delete td.ds-l.ds-sign, .ds-row-replace td.ds-l.ds-sign { color: var(--del); }
.ds-row-delete td.ds-l.ds-no, .ds-row-replace td.ds-l.ds-no { color: var(--del); box-shadow: inset 3px 0 0 var(--del); }
.ds-row-insert td.ds-r, .ds-row-replace td.ds-r { background-color: var(--add-bg); }
.ds-row-insert td.ds-r.ds-sign, .ds-row-replace td.ds-r.ds-sign { color: var(--add); }
.ds-row-insert td.ds-r.ds-no, .ds-row-replace td.ds-r.ds-no { color: var(--add); box-shadow: inset 3px 0 0 var(--add); }
.ds-intra { border-radius: 3px; padding: 1px 0; }
.ds-intra-del { background-color: var(--del-strong); box-shadow: inset 0 -1px 0 var(--del); }
.ds-intra-add { background-color: var(--add-strong); box-shadow: inset 0 -1px 0 var(--add); }
@media print {
  body { background: #ffffff; }
  .rpt-scroll { max-height: none; overflow: visible; }
  .rpt-panel { break-inside: auto; }
  .rpt-panel details { display: block; }
}
`;

export function buildHtmlReport(result, options = {}) {
  const rows = Array.isArray(result?.rows) ? result.rows : [];
  const stats = result?.stats || makeEmptyStats();
  const opts = result?.options || normalizeOptions(options.options || {});
  const leftName = sanitizeLabel(options.leftName, "original");
  const rightName = sanitizeLabel(options.rightName, "modified");
  const generatedAt = options.generatedAt || new Date().toISOString();
  const unified = formatUnifiedDiff(rows, { contextLines: opts.contextLines, leftName, rightName });
  const activeRules = describeOptions(opts);
  const ruleLine = activeRules.length ? activeRules.join(", ") : "default (trim trailing spaces, 3 context lines)";
  const statusText = !result?.ok
    ? "Comparison error"
    : rows.length === 0
      ? "Both inputs are empty"
      : result.identical
        ? "Identical — no differences found"
        : `${stats.hunks} hunk${stats.hunks === 1 ? "" : "s"} · +${stats.added} added · −${stats.removed} removed · ~${stats.changed} changed`;
  const sim = Math.max(0, Math.min(100, Number(stats.similarity) || 0));
  const tableHtml = renderSideTableHtml(rows, { leftName, rightName });
  const tableBlock = rows.length
    ? `<div class="rpt-scroll">${tableHtml}</div>`
    : `<p class="rpt-empty">No lines to display.</p>`;
  const unifiedBlock = unified
    ? `<pre class="rpt-pre">${escapeHtml(unified)}</pre>`
    : `<p class="rpt-empty">No differences — nothing to patch.</p>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<title>Diff Report — ${escapeHtml(leftName)} vs ${escapeHtml(rightName)}</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="rpt-wrap">
  <header class="rpt-head">
    <div class="rpt-kicker">ForgeDesk Diff Studio · Comparison Report</div>
    <h1>${escapeHtml(leftName)} <span class="rpt-arrow">→</span> ${escapeHtml(rightName)}</h1>
    <p class="rpt-status">${escapeHtml(statusText)}</p>
    <div class="rpt-meta">Generated ${escapeHtml(generatedAt)} · Rules: ${escapeHtml(ruleLine)}</div>
    <div class="rpt-stats">
      <div class="rpt-stat"><span>Added</span><strong class="add">+${stats.added}</strong></div>
      <div class="rpt-stat"><span>Removed</span><strong class="del">−${stats.removed}</strong></div>
      <div class="rpt-stat"><span>Changed</span><strong class="chg">~${stats.changed}</strong></div>
      <div class="rpt-stat"><span>Unchanged</span><strong>${stats.unchanged}</strong></div>
      <div class="rpt-stat"><span>Similarity</span><strong>${sim.toFixed(1)}%</strong></div>
      <div class="rpt-stat"><span>Lines O → M</span><strong>${stats.linesOriginal} → ${stats.linesModified}</strong></div>
    </div>
  </header>
  <section class="rpt-panel">
    <h2>Side-by-side comparison</h2>
    ${tableBlock}
  </section>
  <details class="rpt-panel"${unified ? " open" : ""}>
    <summary>Unified diff (patch)</summary>
    ${unifiedBlock}
  </details>
  <footer class="rpt-foot">Generated locally in your browser by ForgeDesk Diff Studio. No text or file ever left the device. · forgedesk-7pd.pages.dev/tools/diff-studio/</footer>
</div>
</body>
</html>
`;
}
