// Pure JSON utilities for ForgeDesk JSON Formatter, Validator, Diff & TypeScript Generator.
// Safe to import in both browser ES modules and Node.js unit tests (no DOM globals).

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

  return {
    message,
    line,
    column,
    position,
    snippet,
  };
}

function measureJsonStats(text, value) {
  const bytes = new TextEncoder().encode(text).length;
  let keys = 0;
  let maxDepth = 0;

  function walk(node, depth) {
    if (depth > maxDepth) maxDepth = depth;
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
    maxDepth,
    topLevelType: Array.isArray(value) ? "array" : value === null ? "null" : typeof value,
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

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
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

/**
 * Convert a parsed JSON value into TypeScript interfaces/type aliases.
 * Handles nested objects, arrays of heterogeneous objects (marking missing keys optional),
 * nullable unions, and quoted non-identifier keys.
 */
export function jsonToTypeScript(value, rootName = "Root") {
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

  function singularize(name) {
    if (name.endsWith("ies") && name.length > 3) return name.slice(0, -3) + "y";
    if (name.endsWith("s") && !name.endsWith("ss") && name.length > 2) return name.slice(0, -1);
    return name;
  }

  function buildObjectInterface(objects, preferredName) {
    const name = reserveName(preferredName);
    const keySet = new Set();
    for (const obj of objects) {
      for (const k of Object.keys(obj)) keySet.add(k);
    }

    const lines = [`export interface ${name} {`];
    for (const key of keySet) {
      const samples = [];
      let presentCount = 0;
      for (const obj of objects) {
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          presentCount++;
          samples.push(obj[key]);
        }
      }
      const optional = presentCount < objects.length;
      const propType = inferUnionType(samples, toPascalCase(key, "Field"));
      lines.push(`  ${formatPropertyKey(key)}${optional ? "?" : ""}: ${propType};`);
    }
    lines.push("}");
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
        primitives.push("null");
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
      const interfaceName = buildObjectInterface(objects, preferredName);
      unionParts.push(interfaceName);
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
    buildObjectInterface([value], safeRoot);
    return declarations.reverse().join("\n\n");
  }

  const resolvedType = inferUnionType([value], `${safeRoot}Item`);
  const ordered = declarations.reverse();
  ordered.push(`export type ${safeRoot} = ${resolvedType};`);
  return ordered.join("\n\n");
}

export function jsonStringToTypeScript(input, rootName = "Root") {
  const parsed = parseJson(input);
  if (!parsed.ok) return { ok: false, code: "", error: parsed.error };
  const code = jsonToTypeScript(parsed.value, rootName);
  return { ok: true, code, error: null };
}
