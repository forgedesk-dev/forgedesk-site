// Pure JSON workbench engine for ForgeDesk JSON / TS Studio.
// Safe to import in both browser ES modules and Node.js unit tests (zero DOM globals).

export const LARGE_PAYLOAD_THRESHOLD = 150_000;
export const MAX_HIGHLIGHT_CHARS = 120_000;
export const MAX_TREE_DEPTH = 32;
export const MAX_TREE_NODES = 4000;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/**
 * Minimal RFC 8259 position scanner used as fallback when newer V8/Node versions
 * omit "at position N" from SyntaxError messages.
 */
function findJsonErrorPosition(text) {
  let i = 0;
  const len = text.length;

  function skipWs() {
    while (i < len) {
      const ch = text[i];
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") i++;
      else break;
    }
  }

  function scanString() {
    if (text[i] !== '"') return false;
    i++;
    while (i < len) {
      const ch = text[i];
      if (ch === "\\") {
        i++;
        if (i >= len) return false;
        const esc = text[i];
        if (esc === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 1, i + 5))) return false;
          i += 5;
        } else if ('"\\/bfnrt'.includes(esc)) {
          i++;
        } else {
          return false;
        }
      } else if (ch === '"') {
        i++;
        return true;
      } else if (ch.charCodeAt(0) < 0x20) {
        return false;
      } else {
        i++;
      }
    }
    return false;
  }

  function scanNumber() {
    const start = i;
    if (text[i] === "-") i++;
    if (text[i] === "0") {
      i++;
    } else if (text[i] >= "1" && text[i] <= "9") {
      while (i < len && text[i] >= "0" && text[i] <= "9") i++;
    } else {
      return false;
    }
    if (text[i] === ".") {
      i++;
      if (!(text[i] >= "0" && text[i] <= "9")) return false;
      while (i < len && text[i] >= "0" && text[i] <= "9") i++;
    }
    if (text[i] === "e" || text[i] === "E") {
      i++;
      if (text[i] === "+" || text[i] === "-") i++;
      if (!(text[i] >= "0" && text[i] <= "9")) return false;
      while (i < len && text[i] >= "0" && text[i] <= "9") i++;
    }
    return i > start;
  }

  function scanValue() {
    skipWs();
    if (i >= len) return false;
    const ch = text[i];
    if (ch === "{") {
      i++;
      skipWs();
      if (text[i] === "}") {
        i++;
        return true;
      }
      while (i < len) {
        skipWs();
        if (!scanString()) return false;
        skipWs();
        if (text[i] !== ":") return false;
        i++;
        if (!scanValue()) return false;
        skipWs();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "}") {
          i++;
          return true;
        }
        return false;
      }
      return false;
    }
    if (ch === "[") {
      i++;
      skipWs();
      if (text[i] === "]") {
        i++;
        return true;
      }
      while (i < len) {
        if (!scanValue()) return false;
        skipWs();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i] === "]") {
          i++;
          return true;
        }
        return false;
      }
      return false;
    }
    if (ch === '"') return scanString();
    if (ch === "-" || (ch >= "0" && ch <= "9")) return scanNumber();
    if (text.startsWith("true", i)) { i += 4; return true; }
    if (text.startsWith("false", i)) { i += 5; return true; }
    if (text.startsWith("null", i)) { i += 4; return true; }
    return false;
  }

  if (!scanValue()) return Math.min(i, len);
  skipWs();
  return i < len ? i : null;
}

/**
 * Extract 1-based line, column, and snippet from a JSON.parse error message.
 * Works across V8/Node ("at position N" or omitted position) and Firefox/Safari ("line L column C").
 */
export function locateJsonError(input, errorMessage = "") {
  const text = String(input ?? "");
  const message = String(errorMessage || "Invalid JSON");

  let line = null;
  let column = null;
  let position = null;

  const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColMatch) {
    line = Number(lineColMatch[1]);
    column = Number(lineColMatch[2]);
  }

  const posMatch = message.match(/position\s+(\d+)/i);
  if (posMatch) {
    position = Math.min(Number(posMatch[1]), text.length);
  }

  if (position === null && line === null && column === null) {
    position = findJsonErrorPosition(text);
  }

  if (position !== null && (line === null || column === null)) {
    const upTo = text.slice(0, position);
    const parts = upTo.split("\n");
    line = parts.length;
    column = parts[parts.length - 1].length + 1;
  } else if (line !== null && column !== null && position === null) {
    const lines = text.split("\n");
    let offset = 0;
    for (let i = 0; i < Math.min(line - 1, lines.length); i++) {
      offset += lines[i].length + 1;
    }
    position = Math.min(offset + Math.max(0, column - 1), text.length);
  }

  let snippet = "";
  if (line !== null && column !== null) {
    const lines = text.split("\n");
    const target = lines[line - 1] ?? "";
    const caretOffset = Math.max(0, Math.min(column - 1, target.length));
    snippet = `${target}\n${" ".repeat(caretOffset)}^`;
  }

  return { message, line, column, position, snippet };
}

function measureJsonStats(text, value) {
  const bytes = new TextEncoder().encode(text).length;
  let keys = 0;
  let nodes = 0;
  let maxDepth = 0;

  function walk(node, depth) {
    nodes++;
    if (depth > maxDepth) maxDepth = depth;
    if (nodes > 250_000) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
    } else if (node !== null && typeof node === "object") {
      const entries = Object.keys(node);
      keys += entries.length;
      for (const k of entries) walk(node[k], depth + 1);
    }
  }

  walk(value, value !== null && typeof value === "object" ? 1 : 0);
  return {
    characters: text.length,
    bytes,
    keys,
    nodes,
    maxDepth,
    topLevelType: Array.isArray(value) ? "array" : value === null ? "null" : typeof value,
  };
}

export function inspectJsonSafety(raw, parsedValue = undefined) {
  const text = String(raw ?? "");
  const chars = text.length;
  const bytes = new TextEncoder().encode(text).length;
  let keys = 0;
  let nodes = 0;
  let maxDepth = 0;
  let treeTruncated = false;

  if (parsedValue !== undefined) {
    const walk = (node, depth) => {
      nodes++;
      if (depth > maxDepth) maxDepth = depth;
      if (nodes > MAX_TREE_NODES || depth > MAX_TREE_DEPTH) {
        treeTruncated = true;
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) {
          walk(item, depth + 1);
          if (treeTruncated && nodes > MAX_TREE_NODES) return;
        }
      } else if (isPlainObject(node)) {
        const entries = Object.keys(node);
        keys += entries.length;
        for (const k of entries) {
          walk(node[k], depth + 1);
          if (treeTruncated && nodes > MAX_TREE_NODES) return;
        }
      }
    };
    walk(parsedValue, parsedValue !== null && typeof parsedValue === "object" ? 1 : 0);
  }

  return {
    chars,
    bytes,
    keys,
    nodes,
    maxDepth,
    isLarge: chars > LARGE_PAYLOAD_THRESHOLD,
    highlightDisabled: chars > MAX_HIGHLIGHT_CHARS,
    isTooDeep: maxDepth > MAX_TREE_DEPTH,
    treeTruncated,
  };
}

export function parseJson(input) {
  const raw = String(input ?? "");
  if (raw.trim() === "") {
    return {
      ok: false,
      value: undefined,
      error: {
        message: "Input is empty. Paste valid JSON to begin.",
        line: 1,
        column: 1,
        position: 0,
        snippet: "",
      },
    };
  }
  try {
    const value = JSON.parse(raw);
    return { ok: true, value, error: null };
  } catch (err) {
    return {
      ok: false,
      value: undefined,
      error: locateJsonError(raw, err instanceof Error ? err.message : String(err)),
    };
  }
}

export function formatJson(input, indent = 2) {
  const parsed = parseJson(input);
  if (!parsed.ok) return { ok: false, output: "", stats: null, error: parsed.error };
  const space = indent === "tab" ? "\t" : Math.max(0, Math.min(8, Number(indent) || 2));
  const output = JSON.stringify(parsed.value, null, space);
  return {
    ok: true,
    output,
    stats: measureJsonStats(output, parsed.value),
    error: null,
  };
}

export function minifyJson(input) {
  const parsed = parseJson(input);
  if (!parsed.ok) return { ok: false, output: "", stats: null, error: parsed.error };
  const output = JSON.stringify(parsed.value);
  return {
    ok: true,
    output,
    stats: measureJsonStats(output, parsed.value),
    error: null,
  };
}

export function sortJsonKeys(value, { caseInsensitive = false } = {}) {
  if (Array.isArray(value)) {
    return value.map((item) => sortJsonKeys(item, { caseInsensitive }));
  }
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value).sort((a, b) => {
      if (caseInsensitive) {
        const cmp = a.toLowerCase().localeCompare(b.toLowerCase());
        if (cmp !== 0) return cmp;
      }
      return a < b ? -1 : a > b ? 1 : 0;
    });
    const out = {};
    for (const k of keys) {
      out[k] = sortJsonKeys(value[k], { caseInsensitive });
    }
    return out;
  }
  return value;
}

export function formatSortedJson(input, indent = 2, options = {}) {
  const parsed = parseJson(input);
  if (!parsed.ok) return { ok: false, output: "", stats: null, error: parsed.error };
  const sorted = sortJsonKeys(parsed.value, options);
  const space = indent === "tab" ? "\t" : Math.max(0, Math.min(8, Number(indent) || 2));
  const output = JSON.stringify(sorted, null, space);
  return {
    ok: true,
    output,
    stats: measureJsonStats(output, sorted),
    error: null,
  };
}

/**
 * Single-pass syntax highlighter for JSON and JSON-with-comments/single-quotes.
 * Strictly escapes all text content and guards large payloads to prevent UI freezes.
 */
export function highlightJsonToHtml(input, { errorLine = null, maxChars = MAX_HIGHLIGHT_CHARS } = {}) {
  const text = String(input ?? "");
  if (text.length > maxChars) {
    return {
      html: escapeHtml(text) + (text.endsWith("\n") ? " " : ""),
      truncated: true,
      lineCount: text.split("\n").length,
    };
  }

  const len = text.length;
  let i = 0;
  let line = 1;
  const lines = [""];

  const append = (html) => {
    lines[lines.length - 1] += html;
  };
  const appendText = (raw, cls = "") => {
    const parts = raw.split("\n");
    parts.forEach((part, idx) => {
      if (part.length > 0) {
        append(cls ? `<span class="${cls}">${escapeHtml(part)}</span>` : escapeHtml(part));
      }
      if (idx < parts.length - 1) {
        line++;
        lines.push("");
      }
    });
  };

  while (i < len) {
    const ch = text[i];

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      if (ch === "\n") {
        line++;
        lines.push("");
        i++;
      } else if (ch === "\r") {
        if (text[i + 1] === "\n") i++;
        line++;
        lines.push("");
        i++;
      } else {
        append(ch);
        i++;
      }
      continue;
    }

    // Line comment
    if (ch === "/" && text[i + 1] === "/") {
      const start = i;
      i += 2;
      while (i < len && text[i] !== "\n" && text[i] !== "\r") i++;
      appendText(text.slice(start, i), "syn-comment");
      continue;
    }

    // Block comment
    if (ch === "/" && text[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i < len && !(text[i] === "*" && text[i + 1] === "/")) i++;
      if (i < len) i += 2;
      appendText(text.slice(start, i), "syn-comment");
      continue;
    }

    // Double or single quoted string (detect object key if followed by colon)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i++;
      while (i < len) {
        const c = text[i];
        if (c === "\\") {
          i += 2;
        } else if (c === quote) {
          i++;
          break;
        } else if (c === "\n") {
          break;
        } else {
          i++;
        }
      }
      let look = i;
      while (look < len && (text[look] === " " || text[look] === "\t" || text[look] === "\r" || text[look] === "\n")) look++;
      const isKey = text[look] === ":";
      appendText(text.slice(start, i), isKey ? "syn-key" : "syn-str");
      continue;
    }

    // Numbers
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      const match = text.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (match) {
        append(`<span class="syn-num">${escapeHtml(match[0])}</span>`);
        i += match[0].length;
        continue;
      }
    }

    // Keywords / unquoted identifiers
    if (/[A-Za-z_$]/.test(ch)) {
      const match = text.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
      if (match) {
        const word = match[0];
        let look = i + word.length;
        while (look < len && (text[look] === " " || text[look] === "\t")) look++;
        if (text[look] === ":") {
          append(`<span class="syn-key">${escapeHtml(word)}</span>`);
        } else if (word === "true" || word === "false" || word === "True" || word === "False") {
          append(`<span class="syn-bool">${escapeHtml(word)}</span>`);
        } else if (word === "null" || word === "None" || word === "undefined") {
          append(`<span class="syn-null">${escapeHtml(word)}</span>`);
        } else {
          append(escapeHtml(word));
        }
        i += word.length;
        continue;
      }
    }

    // Punctuation
    if ("{}[]:,".includes(ch)) {
      append(`<span class="syn-punct">${escapeHtml(ch)}</span>`);
      i++;
      continue;
    }

    append(escapeHtml(ch));
    i++;
  }

  const outLines = lines.map((content, idx) => {
    const lineNo = idx + 1;
    if (errorLine && lineNo === errorLine) {
      return `<span class="fd-err-line">${content || " "}</span>`;
    }
    return content;
  });

  // Preserve visual height of trailing empty line inside <pre>
  let html = outLines.join("\n");
  if (text.endsWith("\n")) html += " ";
  return { html, truncated: false, lineCount: lines.length };
}

/**
 * Repair common malformed JSON patterns using a string-aware state machine.
 * Never mutates characters inside valid double-quoted strings.
 */
function runRepairPass(raw) {
  const counts = {
    bom: 0,
    smartQuotes: 0,
    lineComments: 0,
    blockComments: 0,
    singleQuotes: 0,
    unquotedKeys: 0,
    trailingCommas: 0,
    literals: 0,
  };

  let text = String(raw ?? "");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
    counts.bom = 1;
  }

  const len = text.length;
  let i = 0;
  let out = "";
  const containerStack = []; // '{' or '['

  const peekNonWs = (from) => {
    let j = from;
    while (j < len) {
      const c = text[j];
      if (c === " " || c === "\t" || c === "\r" || c === "\n") {
        j++;
      } else if (c === "/" && text[j + 1] === "/") {
        j += 2;
        while (j < len && text[j] !== "\n" && text[j] !== "\r") j++;
      } else if (c === "/" && text[j + 1] === "*") {
        j += 2;
        while (j < len && !(text[j] === "*" && text[j + 1] === "/")) j++;
        j += 2;
      } else {
        return text[j];
      }
    }
    return "";
  };

  while (i < len) {
    const ch = text[i];

    // Line comment
    if (ch === "/" && text[i + 1] === "/") {
      counts.lineComments++;
      i += 2;
      while (i < len && text[i] !== "\n" && text[i] !== "\r") i++;
      continue;
    }

    // Block comment
    if (ch === "/" && text[i + 1] === "*") {
      counts.blockComments++;
      i += 2;
      while (i < len && !(text[i] === "*" && text[i + 1] === "/")) i++;
      if (i < len) i += 2;
      out += " ";
      continue;
    }

    // Smart double quotes outside strings
    if (ch === "\u201c" || ch === "\u201d") {
      counts.smartQuotes++;
      out += '"';
      i++;
      continue;
    }

    // Valid double-quoted string: copy verbatim (preserving escapes and contents)
    if (ch === '"') {
      out += '"';
      i++;
      while (i < len) {
        const c = text[i];
        if (c === "\\") {
          out += text.slice(i, i + 2);
          i += 2;
        } else if (c === '"' || c === "\u201d") {
          if (c === "\u201d") counts.smartQuotes++;
          out += '"';
          i++;
          break;
        } else if (c === "\n") {
          out += "\\n";
          i++;
        } else if (c === "\r") {
          if (text[i + 1] === "\n") i++;
          out += "\\n";
          i++;
        } else {
          out += c;
          i++;
        }
      }
      continue;
    }

    // Single-quoted or smart-single-quoted string -> double-quoted JSON string
    if (ch === "'" || ch === "\u2018" || ch === "\u2019") {
      if (ch === "'" ) counts.singleQuotes++;
      else counts.smartQuotes++;
      out += '"';
      i++;
      while (i < len) {
        const c = text[i];
        if (c === "\\") {
          const next = text[i + 1];
          if (next === "'") {
            out += "'";
            i += 2;
          } else {
            out += text.slice(i, i + 2);
            i += 2;
          }
        } else if (c === "'" || c === "\u2019") {
          if (c === "\u2019") counts.smartQuotes++;
          out += '"';
          i++;
          break;
        } else if (c === '"') {
          out += '\\"';
          i++;
        } else if (c === "\n") {
          out += "\\n";
          i++;
        } else if (c === "\r") {
          if (text[i + 1] === "\n") i++;
          out += "\\n";
          i++;
        } else {
          out += c;
          i++;
        }
      }
      continue;
    }

    // Containers
    if (ch === "{") {
      containerStack.push("{");
      out += ch;
      i++;
      continue;
    }
    if (ch === "[") {
      containerStack.push("[");
      out += ch;
      i++;
      continue;
    }
    if (ch === "}" || ch === "]") {
      if (containerStack.length > 0) containerStack.pop();
      out += ch;
      i++;
      continue;
    }

    // Trailing comma detection
    if (ch === ",") {
      const nextSig = peekNonWs(i + 1);
      if (nextSig === "}" || nextSig === "]") {
        counts.trailingCommas++;
        i++;
        continue;
      }
      out += ch;
      i++;
      continue;
    }

    // Identifiers: unquoted object keys or Python/JS literals
    if (/[A-Za-z_$]/.test(ch)) {
      const match = text.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$-]*/);
      if (match) {
        const word = match[0];
        const nextSig = peekNonWs(i + word.length);
        const inObject = containerStack[containerStack.length - 1] === "{";
        const prevTrim = out.trimEnd();
        const prevChar = prevTrim[prevTrim.length - 1];
        const keyPosition = inObject && (prevChar === "{" || prevChar === ",");

        if (keyPosition && nextSig === ":") {
          counts.unquotedKeys++;
          out += JSON.stringify(word);
        } else if (word === "True") {
          counts.literals++;
          out += "true";
        } else if (word === "False") {
          counts.literals++;
          out += "false";
        } else if (word === "None" || word === "undefined") {
          counts.literals++;
          out += "null";
        } else {
          out += word;
        }
        i += word.length;
        continue;
      }
    }

    out += ch;
    i++;
  }

  const labels = [
    ["bom", "Stripped UTF-8 BOM"],
    ["smartQuotes", "Replaced curly/smart quotes"],
    ["lineComments", "Removed // line comments"],
    ["blockComments", "Removed /* */ block comments"],
    ["singleQuotes", "Converted single-quoted strings to double quotes"],
    ["unquotedKeys", "Quoted unquoted object keys"],
    ["trailingCommas", "Removed trailing commas"],
    ["literals", "Normalized Python/JS literals (True/False/None/undefined)"],
  ];

  const changes = labels
    .filter(([k]) => counts[k] > 0)
    .map(([kind, label]) => ({ kind, count: counts[kind], label }));

  return { repaired: out, changes, counts };
}

export function diagnoseJsonIssues(input) {
  const raw = String(input ?? "");
  if (raw.trim() === "") {
    return { issues: [], hasRepairable: false, validAsIs: false };
  }
  let validAsIs = false;
  try {
    JSON.parse(raw);
    validAsIs = true;
  } catch {
    validAsIs = false;
  }
  if (validAsIs) {
    return { issues: [], hasRepairable: false, validAsIs: true };
  }
  const pass = runRepairPass(raw);
  return {
    issues: pass.changes,
    hasRepairable: pass.changes.length > 0,
    validAsIs: false,
  };
}

export function repairJson(input, indent = 2) {
  const raw = String(input ?? "");
  if (raw.trim() === "") {
    return {
      ok: false,
      repaired: "",
      value: undefined,
      changes: [],
      error: locateJsonError(raw, "Input is empty."),
    };
  }

  const pass = runRepairPass(raw);
  try {
    const value = JSON.parse(pass.repaired);
    const space = indent === "tab" ? "\t" : Math.max(0, Math.min(8, Number(indent) || 2));
    const formatted = JSON.stringify(value, null, space);
    return {
      ok: true,
      repaired: formatted,
      value,
      changes: pass.changes,
      stats: measureJsonStats(formatted, value),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      repaired: pass.repaired,
      value: undefined,
      changes: pass.changes,
      error: locateJsonError(pass.repaired, err instanceof Error ? err.message : String(err)),
    };
  }
}

/**
 * Build a canonical JSONPath string from path segments.
 */
export function buildJsonPath(segments = []) {
  let out = "$";
  for (const seg of segments) {
    if (typeof seg === "number") {
      out += `[${seg}]`;
    } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(String(seg))) {
      out += `.${seg}`;
    } else {
      out += `[${JSON.stringify(String(seg))}]`;
    }
  }
  return out;
}

/**
 * Parse dot/bracket/wildcard/slice/recursive-descent JSONPath expressions.
 * Supports: $, .key, ['key'], ["key"], [0], [-1], [start:end], [*], .*, ..key, ..[*]
 */
export function parseJsonPath(query) {
  const src = String(query ?? "").trim();
  if (!src) return { ok: false, tokens: [], error: "Enter a JSONPath expression such as $.owner.name or $.endpoints[*].path." };

  let i = 0;
  const len = src.length;
  const tokens = [];

  if (src[0] === "$") {
    i = 1;
  } else if (src[0] !== "." && src[0] !== "[") {
    // Allow shorthand like "owner.name" or "endpoints[0].path"
    const m = src.match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
    if (!m) {
      return { ok: false, tokens: [], error: `Unexpected character '${src[0]}' at start of JSONPath.` };
    }
    tokens.push({ type: "key", value: m[0] });
    i = m[0].length;
  }

  while (i < len) {
    const ch = src[i];
    if (ch === ".") {
      if (src[i + 1] === ".") {
        i += 2;
        if (src[i] === "*") {
          tokens.push({ type: "recursiveWildcard" });
          i++;
        } else if (src[i] === "[") {
          const bracket = parseBracket(src, i);
          if (!bracket.ok) return { ok: false, tokens: [], error: bracket.error };
          tokens.push({ type: "recursive", target: bracket.token });
          i = bracket.next;
        } else {
          const m = src.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$-]*/);
          if (!m) return { ok: false, tokens: [], error: `Expected property name after '..' at position ${i}.` };
          tokens.push({ type: "recursiveKey", value: m[0] });
          i += m[0].length;
        }
      } else {
        i++;
        if (src[i] === "*") {
          tokens.push({ type: "wildcard" });
          i++;
        } else {
          const m = src.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$-]*/);
          if (!m) return { ok: false, tokens: [], error: `Expected property name after '.' at position ${i}.` };
          tokens.push({ type: "key", value: m[0] });
          i += m[0].length;
        }
      }
      continue;
    }

    if (ch === "[") {
      const bracket = parseBracket(src, i);
      if (!bracket.ok) return { ok: false, tokens: [], error: bracket.error };
      tokens.push(bracket.token);
      i = bracket.next;
      continue;
    }

    return { ok: false, tokens: [], error: `Unexpected token '${ch}' at position ${i}.` };
  }

  return { ok: true, tokens, error: null };
}

function parseBracket(src, start) {
  let i = start + 1;
  while (i < src.length && src[i] === " ") i++;
  if (i >= src.length) return { ok: false, error: "Unclosed '[' in JSONPath expression." };

  const ch = src[i];
  if (ch === "*") {
    i++;
    while (i < src.length && src[i] === " ") i++;
    if (src[i] !== "]") return { ok: false, error: "Expected ']' after '*'." };
    return { ok: true, token: { type: "wildcard" }, next: i + 1 };
  }

  if (ch === '"' || ch === "'") {
    const q = ch;
    i++;
    let key = "";
    while (i < src.length && src[i] !== q) {
      if (src[i] === "\\" && i + 1 < src.length) {
        key += src[i + 1];
        i += 2;
      } else {
        key += src[i++];
      }
    }
    if (src[i] !== q) return { ok: false, error: "Unclosed quoted key inside '[...]'." };
    i++;
    while (i < src.length && src[i] === " ") i++;
    if (src[i] !== "]") return { ok: false, error: "Expected ']' after quoted key." };
    return { ok: true, token: { type: "key", value: key }, next: i + 1 };
  }

  const close = src.indexOf("]", i);
  if (close === -1) return { ok: false, error: "Unclosed '[' in JSONPath expression." };
  const inner = src.slice(i, close).trim();

  if (/^-?\d*:-?\d*$/.test(inner) && inner.includes(":")) {
    const [a, b] = inner.split(":");
    return {
      ok: true,
      token: {
        type: "slice",
        start: a === "" ? null : Number(a),
        end: b === "" ? null : Number(b),
      },
      next: close + 1,
    };
  }

  if (/^-?\d+$/.test(inner)) {
    return { ok: true, token: { type: "index", value: Number(inner) }, next: close + 1 };
  }

  return { ok: false, error: `Unsupported bracket expression '[${inner}]'. Use index, slice, wildcard *, or quoted key.` };
}

export function queryJsonPath(value, query, { maxResults = 1000 } = {}) {
  const parsed = parseJsonPath(query);
  if (!parsed.ok) {
    return { ok: false, matches: [], values: [], truncated: false, error: parsed.error };
  }

  let current = [{ path: [], value }];
  let truncated = false;

  const cap = Math.max(1, Number(maxResults) || 1000);

  const pushNext = (arr, item) => {
    if (arr.length >= cap) {
      truncated = true;
      return false;
    }
    arr.push(item);
    return true;
  };

  for (const tok of parsed.tokens) {
    const next = [];
    for (const node of current) {
      const val = node.value;
      if (tok.type === "key") {
        if (isPlainObject(val) && Object.prototype.hasOwnProperty.call(val, tok.value)) {
          if (!pushNext(next, { path: [...node.path, tok.value], value: val[tok.value] })) break;
        }
      } else if (tok.type === "index") {
        if (Array.isArray(val)) {
          const idx = tok.value < 0 ? val.length + tok.value : tok.value;
          if (idx >= 0 && idx < val.length) {
            if (!pushNext(next, { path: [...node.path, idx], value: val[idx] })) break;
          }
        }
      } else if (tok.type === "slice") {
        if (Array.isArray(val)) {
          const start = tok.start === null ? 0 : tok.start < 0 ? Math.max(0, val.length + tok.start) : tok.start;
          const end = tok.end === null ? val.length : tok.end < 0 ? Math.max(0, val.length + tok.end) : Math.min(val.length, tok.end);
          for (let i = start; i < end && i < val.length; i++) {
            if (!pushNext(next, { path: [...node.path, i], value: val[i] })) break;
          }
        }
      } else if (tok.type === "wildcard") {
        if (Array.isArray(val)) {
          for (let i = 0; i < val.length; i++) {
            if (!pushNext(next, { path: [...node.path, i], value: val[i] })) break;
          }
        } else if (isPlainObject(val)) {
          for (const k of Object.keys(val)) {
            if (!pushNext(next, { path: [...node.path, k], value: val[k] })) break;
          }
        }
      } else if (tok.type === "recursiveKey" || tok.type === "recursiveWildcard" || tok.type === "recursive") {
        const descend = (curVal, curPath, depth) => {
          if (depth > MAX_TREE_DEPTH || truncated) return;
          if (tok.type === "recursiveKey") {
            if (isPlainObject(curVal) && Object.prototype.hasOwnProperty.call(curVal, tok.value)) {
              pushNext(next, { path: [...curPath, tok.value], value: curVal[tok.value] });
            }
          } else if (tok.type === "recursiveWildcard") {
            if (Array.isArray(curVal)) {
              curVal.forEach((el, idx) => pushNext(next, { path: [...curPath, idx], value: el }));
            } else if (isPlainObject(curVal)) {
              Object.keys(curVal).forEach((k) => pushNext(next, { path: [...curPath, k], value: curVal[k] }));
            }
          } else if (tok.type === "recursive") {
            const sub = tok.target;
            if (sub.type === "key" && isPlainObject(curVal) && Object.prototype.hasOwnProperty.call(curVal, sub.value)) {
              pushNext(next, { path: [...curPath, sub.value], value: curVal[sub.value] });
            } else if (sub.type === "index" && Array.isArray(curVal)) {
              const idx = sub.value < 0 ? curVal.length + sub.value : sub.value;
              if (idx >= 0 && idx < curVal.length) pushNext(next, { path: [...curPath, idx], value: curVal[idx] });
            } else if (sub.type === "wildcard") {
              if (Array.isArray(curVal)) curVal.forEach((el, idx) => pushNext(next, { path: [...curPath, idx], value: el }));
              else if (isPlainObject(curVal)) Object.keys(curVal).forEach((k) => pushNext(next, { path: [...curPath, k], value: curVal[k] }));
            }
          }
          if (Array.isArray(curVal)) {
            for (let i = 0; i < curVal.length; i++) descend(curVal[i], [...curPath, i], depth + 1);
          } else if (isPlainObject(curVal)) {
            for (const k of Object.keys(curVal)) descend(curVal[k], [...curPath, k], depth + 1);
          }
        };
        descend(val, node.path, 0);
      }
      if (truncated) break;
    }
    current = next;
  }

  const matches = current.map((n) => ({ path: buildJsonPath(n.path), value: n.value }));
  return {
    ok: true,
    matches,
    values: matches.map((m) => m.value),
    truncated,
    error: null,
  };
}

function joinObjectPath(base, key) {
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${base}.${key}`;
  }
  return `${base}[${JSON.stringify(key)}]`;
}

export function diffJson(leftValue, rightValue, basePath = "$") {
  const added = [];
  const removed = [];
  const changed = [];

  function compare(a, b, path) {
    if (Object.is(a, b)) return;

    if (Array.isArray(a) && Array.isArray(b)) {
      const maxLen = Math.max(a.length, b.length);
      for (let i = 0; i < maxLen; i++) {
        const itemPath = `${path}[${i}]`;
        if (i >= a.length) {
          added.push({ path: itemPath, value: b[i] });
        } else if (i >= b.length) {
          removed.push({ path: itemPath, value: a[i] });
        } else {
          compare(a[i], b[i], itemPath);
        }
      }
      return;
    }

    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const sortedKeys = Array.from(keys).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
      for (const key of sortedKeys) {
        const childPath = joinObjectPath(path, key);
        const inA = Object.prototype.hasOwnProperty.call(a, key);
        const inB = Object.prototype.hasOwnProperty.call(b, key);
        if (!inA && inB) {
          added.push({ path: childPath, value: b[key] });
        } else if (inA && !inB) {
          removed.push({ path: childPath, value: a[key] });
        } else {
          compare(a[key], b[key], childPath);
        }
      }
      return;
    }

    changed.push({ path, before: a, after: b });
  }

  compare(leftValue, rightValue, basePath);

  const total = added.length + removed.length + changed.length;
  return {
    added,
    removed,
    changed,
    summary: {
      added: added.length,
      removed: removed.length,
      changed: changed.length,
      total,
      identical: total === 0,
    },
  };
}

export function diffJsonStrings(leftInput, rightInput) {
  const left = parseJson(leftInput);
  if (!left.ok) return { ok: false, side: "left", diff: null, error: left.error };
  const right = parseJson(rightInput);
  if (!right.ok) return { ok: false, side: "right", diff: null, error: right.error };
  return {
    ok: true,
    side: null,
    diff: diffJson(left.value, right.value),
    error: null,
  };
}

function toPascalCase(raw, fallback = "Item") {
  const cleaned = String(raw ?? "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  let name = cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  if (/^[0-9]/.test(name)) name = `T${name}`;
  return name;
}

function formatPropertyKey(key) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

function singularize(name) {
  if (name.endsWith("ies") && name.length > 3) return name.slice(0, -3) + "y";
  if (name.endsWith("s") && !name.endsWith("ss") && name.length > 2) return name.slice(0, -1);
  return name;
}

/**
 * Convert a parsed JSON value into TypeScript interfaces or type aliases.
 * Default options remain 100% compatible with legacy callers.
 */
export function jsonToTypeScript(value, rootName = "Root", options = {}) {
  const {
    style = "interface",
    strictNull = true,
    readonly = false,
    optionalAll = false,
  } = options || {};

  const safeRoot = toPascalCase(rootName, "Root");
  const declarations = [];
  const usedNames = new Set();

  function reserveName(preferred) {
    let candidate = toPascalCase(preferred, "Node");
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    let idx = 2;
    while (usedNames.has(`${candidate}${idx}`)) idx++;
    const finalName = `${candidate}${idx}`;
    usedNames.add(finalName);
    return finalName;
  }

  function mergeTypes(types) {
    const unique = [];
    for (const t of types) {
      if (t && !unique.includes(t)) unique.push(t);
    }
    if (unique.length === 0) return "unknown";
    if (unique.length === 1) return unique[0];
    return unique.join(" | ");
  }

  function buildObjectDecl(objects, preferredName) {
    const name = reserveName(preferredName);
    const keySet = new Set();
    for (const obj of objects) {
      for (const k of Object.keys(obj)) keySet.add(k);
    }

    const roPrefix = readonly ? "readonly " : "";
    const head = style === "type" ? `export type ${name} = {` : `export interface ${name} {`;
    const foot = style === "type" ? "};" : "}";
    const lines = [head];

    for (const key of keySet) {
      const samples = [];
      let presentCount = 0;
      let sawNull = false;
      for (const obj of objects) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          presentCount++;
          if (obj[key] === null) sawNull = true;
          samples.push(obj[key]);
        }
      }
      const optional = optionalAll || presentCount < objects.length || (!strictNull && sawNull);
      const filteredSamples = !strictNull && sawNull ? samples.filter((s) => s !== null) : samples;
      let propType = filteredSamples.length === 0 ? "unknown" : inferUnionType(filteredSamples, toPascalCase(key, "Field"));
      if (readonly && propType.endsWith("[]") && !propType.startsWith("readonly ")) {
        propType = `readonly ${propType}`;
      }
      lines.push(`  ${roPrefix}${formatPropertyKey(key)}${optional ? "?" : ""}: ${propType};`);
    }
    lines.push(foot);
    declarations.push(lines.join("\n"));
    return name;
  }

  function inferUnionType(samples, preferredName) {
    if (samples.length === 0) return "unknown";
    const primitives = [];
    const objects = [];
    const arrays = [];

    for (const s of samples) {
      if (s === null) {
        if (strictNull) primitives.push("null");
      } else if (Array.isArray(s)) {
        arrays.push(s);
      } else if (typeof s === "object") {
        objects.push(s);
      } else {
        primitives.push(typeof s);
      }
    }

    const unionParts = [...primitives];

    if (objects.length > 0) {
      unionParts.push(buildObjectDecl(objects, preferredName));
    }

    if (arrays.length > 0) {
      const elemSamples = [];
      for (const arr of arrays) {
        for (const el of arr) elemSamples.push(el);
      }
      if (elemSamples.length === 0) {
        unionParts.push("unknown[]");
      } else {
        const elemType = inferUnionType(elemSamples, singularize(preferredName) + "Item");
        const wrapped = elemType.includes(" | ") ? `(${elemType})[]` : `${elemType}[]`;
        unionParts.push(wrapped);
      }
    }

    return mergeTypes(unionParts);
  }

  if (isPlainObject(value)) {
    buildObjectDecl([value], safeRoot);
    return declarations.reverse().join("\n\n");
  }

  const resolvedType = inferUnionType([value], `${safeRoot}Item`);
  const ordered = declarations.reverse();
  ordered.push(`export type ${safeRoot} = ${readonly && resolvedType.endsWith("[]") ? `readonly ${resolvedType}` : resolvedType};`);
  return ordered.join("\n\n");
}

export function jsonStringToTypeScript(input, rootName = "Root", options = {}) {
  const parsed = parseJson(input);
  if (!parsed.ok) return { ok: false, code: "", error: parsed.error };
  const code = jsonToTypeScript(parsed.value, rootName, options);
  return { ok: true, code, error: null };
}

/**
 * Generate Zod schema source code from a parsed JSON value.
 */
export function jsonToZod(value, rootName = "Root", options = {}) {
  const { strictNull = true, optionalAll = false } = options || {};
  const safeRoot = toPascalCase(rootName, "Root");
  const declarations = [];
  const usedNames = new Set();

  const reserve = (preferred) => {
    const base = `${toPascalCase(preferred, "Node")}Schema`;
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let idx = 2;
    while (usedNames.has(`${toPascalCase(preferred, "Node")}${idx}Schema`)) idx++;
    const name = `${toPascalCase(preferred, "Node")}${idx}Schema`;
    usedNames.add(name);
    return name;
  };

  const buildObj = (objects, preferredName) => {
    const name = reserve(preferredName);
    const keySet = new Set();
    objects.forEach((o) => Object.keys(o).forEach((k) => keySet.add(k)));

    const lines = [`export const ${name} = z.object({`];
    for (const key of keySet) {
      const samples = [];
      let present = 0;
      let sawNull = false;
      for (const obj of objects) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          present++;
          if (obj[key] === null) sawNull = true;
          samples.push(obj[key]);
        }
      }
      const optional = optionalAll || present < objects.length;
      const expr = inferZod(samples, toPascalCase(key, "Field"));
      const finalExpr = optional ? `${expr}.optional()` : expr;
      lines.push(`  ${formatPropertyKey(key)}: ${finalExpr},`);
    }
    lines.push("});");
    declarations.push(lines.join("\n"));
    return name;
  };

  const inferZod = (samples, preferredName) => {
    if (samples.length === 0) return "z.unknown()";
    let sawNull = false;
    const kinds = new Set();
    const objects = [];
    const arrays = [];

    for (const s of samples) {
      if (s === null) sawNull = true;
      else if (Array.isArray(s)) arrays.push(s);
      else if (typeof s === "object") objects.push(s);
      else kinds.add(typeof s);
    }

    const parts = [];
    for (const k of kinds) {
      if (k === "string") parts.push("z.string()");
      else if (k === "number") parts.push("z.number()");
      else if (k === "boolean") parts.push("z.boolean()");
      else parts.push("z.unknown()");
    }
    if (objects.length > 0) parts.push(buildObj(objects, preferredName));
    if (arrays.length > 0) {
      const elems = arrays.flat();
      const itemExpr = elems.length === 0 ? "z.unknown()" : inferZod(elems, singularize(preferredName) + "Item");
      parts.push(`z.array(${itemExpr})`);
    }

    let base;
    if (parts.length === 0) {
      return strictNull ? "z.null()" : "z.unknown()";
    } else if (parts.length === 1) {
      base = parts[0];
    } else {
      base = `z.union([${parts.join(", ")}])`;
    }

    if (sawNull && strictNull) base = `${base}.nullable()`;
    else if (sawNull && !strictNull) base = `${base}.nullish()`;
    return base;
  };

  let rootSchemaName;
  if (isPlainObject(value)) {
    rootSchemaName = buildObj([value], safeRoot);
  } else {
    const expr = inferZod([value], `${safeRoot}Item`);
    rootSchemaName = reserve(safeRoot);
    declarations.unshift(`export const ${rootSchemaName} = ${expr};`);
  }

  const body = declarations.join("\n\n");
  return `import { z } from "zod";\n\n${body}\n\nexport type ${safeRoot} = z.infer<typeof ${rootSchemaName}>;`;
}

export function jsonStringToZod(input, rootName = "Root", options = {}) {
  const parsed = parseJson(input);
  if (!parsed.ok) return { ok: false, code: "", error: parsed.error };
  const code = jsonToZod(parsed.value, rootName, options);
  return { ok: true, code, error: null };
}

/**
 * Generate JSON Schema (Draft 2020-12) from a parsed JSON value.
 */
export function jsonToJsonSchema(value, rootName = "Root", options = {}) {
  const { strictNull = true, optionalAll = false, additionalProperties = false } = options || {};
  const safeRoot = toPascalCase(rootName, "Root");

  const inferSchema = (samples) => {
    if (samples.length === 0) return {};
    let sawNull = false;
    let sawInt = false;
    let sawFloat = false;
    let sawString = false;
    let sawBool = false;
    const objects = [];
    const arrays = [];

    for (const s of samples) {
      if (s === null) sawNull = true;
      else if (Array.isArray(s)) arrays.push(s);
      else if (typeof s === "object") objects.push(s);
      else if (typeof s === "number") {
        if (Number.isInteger(s)) sawInt = true;
        else sawFloat = true;
      } else if (typeof s === "string") sawString = true;
      else if (typeof s === "boolean") sawBool = true;
    }

    const branches = [];
    if (sawString) branches.push({ type: "string" });
    if (sawFloat) branches.push({ type: "number" });
    else if (sawInt) branches.push({ type: "integer" });
    if (sawBool) branches.push({ type: "boolean" });

    if (objects.length > 0) {
      const keySet = new Set();
      objects.forEach((o) => Object.keys(o).forEach((k) => keySet.add(k)));
      const properties = {};
      const required = [];
      for (const k of keySet) {
        const keySamples = [];
        let present = 0;
        for (const obj of objects) {
          if (Object.prototype.hasOwnProperty.call(obj, k)) {
            present++;
            keySamples.push(obj[k]);
          }
        }
        properties[k] = inferSchema(keySamples);
        if (!optionalAll && present === objects.length) {
          required.push(k);
        }
      }
      const objSchema = {
        type: "object",
        properties,
        additionalProperties,
      };
      if (required.length > 0) objSchema.required = required;
      branches.push(objSchema);
    }

    if (arrays.length > 0) {
      const elems = arrays.flat();
      branches.push({
        type: "array",
        items: elems.length > 0 ? inferSchema(elems) : {},
      });
    }

    if (sawNull && strictNull) branches.push({ type: "null" });

    if (branches.length === 0) return strictNull ? { type: "null" } : {};
    if (branches.length === 1) return branches[0];

    // Compact primitive-only union into type: [...] per Draft 2020-12
    const allPrimitiveOnly = branches.every((b) => Object.keys(b).length === 1 && typeof b.type === "string");
    if (allPrimitiveOnly) {
      return { type: branches.map((b) => b.type) };
    }
    return { anyOf: branches };
  };

  const body = inferSchema([value]);
  const schema = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: safeRoot,
    ...body,
  };
  return { schema, json: JSON.stringify(schema, null, 2) };
}

export function jsonStringToJsonSchema(input, rootName = "Root", options = {}) {
  const parsed = parseJson(input);
  if (!parsed.ok) return { ok: false, schema: null, json: "", error: parsed.error };
  const res = jsonToJsonSchema(parsed.value, rootName, options);
  return { ok: true, schema: res.schema, json: res.json, error: null };
}
