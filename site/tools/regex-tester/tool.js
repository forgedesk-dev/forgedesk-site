// Pure Regex Lab engine: ReDoS guard, highlighter, capture extractor, plain-English explainer,
// unit-test assertion runner, code snippet exporter, and categorized preset library.
// Safe to import in both browser ES modules and Node.js unit tests (zero DOM globals).

export const ALLOWED_FLAGS = ["g", "i", "m", "s", "u", "d"];
export const DEFAULT_MAX_MATCHES = 2000;

export const COMMON_PATTERNS = [
  {
    id: "email",
    category: "Validation",
    label: "Email",
    pattern: "\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b",
    flags: "gi",
    sample: "Contact billing@forgedesk.example or support@my-studio.co.in for details.",
    note: "Basic email format match (RFC 5322 allows additional rare characters).",
    tests: [
      { text: "team@forgedesk.example", expected: "match", mode: "full" },
      { text: "invalid@localhost", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "url",
    category: "Web & Code",
    label: "URL (HTTP/HTTPS)",
    pattern: "https?:\\/\\/(?:[A-Za-z0-9-]+\\.)+[A-Za-z]{2,}(?::\\d{1,5})?(?:\\/[^\\s<>\"']*)?",
    flags: "gi",
    sample: "Docs: https://forgedesk-7pd.pages.dev/tools/regex-tester/ and http://example.org:8080/api?v=2",
    note: "Matches HTTP/HTTPS URLs with domain names.",
    tests: [
      { text: "https://example.com/docs?v=1", expected: "match", mode: "full" },
      { text: "ftp://files.example.com", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "iso-date",
    category: "Formats",
    label: "ISO Date",
    pattern: "\\b(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])\\b",
    flags: "g",
    sample: "Sprint dates: 2026-01-15 to 2026-12-30. Invalid month: 2026-13-05.",
    note: "Format-only YYYY-MM-DD with named capture groups (does not reject Feb 30).",
    tests: [
      { text: "2026-12-30", expected: "match", mode: "full" },
      { text: "2026-13-01", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "uuid",
    category: "Formats",
    label: "UUID",
    pattern: "\\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\b",
    flags: "gi",
    sample: "Trace ID: 550e8400-e29b-41d4-a716-446655440000",
    note: "Matches standard RFC 4122 UUIDs (versions 1–5).",
    tests: [
      { text: "550e8400-e29b-41d4-a716-446655440000", expected: "match", mode: "full" },
      { text: "550e8400-e29b-41d4-c716-446655440000", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "slug",
    category: "Web & Code",
    label: "URL Slug",
    pattern: "\\b[a-z0-9]+(?:-[a-z0-9]+)*\\b",
    flags: "g",
    sample: "forgedesk-json-formatter regex-tester-v2 Invalid_Slug",
    note: "Lowercase alphanumeric words joined by single hyphens.",
    tests: [
      { text: "my-blog-post-2026", expected: "match", mode: "full" },
      { text: "Bad_Slug!", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "in-phone",
    category: "India (format only)",
    label: "Indian Phone (format only)",
    pattern: "(?:\\+91[\\s-]?|0)?[6-9]\\d{9}\\b",
    flags: "g",
    sample: "Call +91 9876543210, 09123456789, or 8123456789. Not a phone: 5123456789.",
    note: "Format-only regex for 10-digit Indian mobile numbers starting with 6–9. Does not verify active registration.",
    tests: [
      { text: "+91 9876543210", expected: "match", mode: "full" },
      { text: "5123456789", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "in-pan",
    category: "India (format only)",
    label: "Indian PAN (format only)",
    pattern: "\\b[A-Z]{5}\\d{4}[A-Z]\\b",
    flags: "g",
    sample: "Sample PAN formats: ABCDE1234F, ZZZZZ9999A (invalid: ABC121234F).",
    note: "Format-only regex (5 letters, 4 digits, 1 letter). Does not verify taxpayer entity or NSDL status.",
    tests: [
      { text: "ABCDE1234F", expected: "match", mode: "full" },
      { text: "ABC121234F", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "in-gst",
    category: "India (format only)",
    label: "Indian GSTIN (format only)",
    pattern: "\\b(?:0[1-9]|[1-2]\\d|3[0-8])[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\\b",
    flags: "g",
    sample: "Format sample: 27ABCDE1234F1Z5 (invalid state code: 99ABCDE1234F1Z5).",
    note: "Format-only regex for 15-character GSTIN structure. Does NOT verify the check digit or GST portal status.",
    tests: [
      { text: "27ABCDE1234F1Z5", expected: "match", mode: "full" },
      { text: "99ABCDE1234F1Z5", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "semver",
    category: "Formats",
    label: "SemVer (v2.0.0)",
    pattern: "\\b(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-([0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?(?:\\+([0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?\\b",
    flags: "g",
    sample: "Releases: 1.0.0, 2.14.3-beta.1+build.42. Invalid: 01.2.3",
    note: "Semantic Versioning 2.0.0 with prerelease and build metadata captures.",
    tests: [
      { text: "2.4.0-rc.1+sha.a1b2", expected: "match", mode: "full" },
      { text: "01.0.0", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "ipv4",
    category: "Validation",
    label: "IPv4 Address",
    pattern: "\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b",
    flags: "g",
    sample: "Hosts: 192.168.1.1, 10.0.0.255. Invalid: 999.10.0.1",
    note: "Strict 0–255 octet check for dotted IPv4 addresses.",
    tests: [
      { text: "192.168.10.1", expected: "match", mode: "full" },
      { text: "256.0.0.1", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "hex-color",
    category: "Web & Code",
    label: "Hex Color",
    pattern: "#(?:[0-9A-Fa-f]{8}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3,4})\\b",
    flags: "g",
    sample: "Palette: #09090B, #1D4ED8, #fff, #047857CC. Bad: #12345",
    note: "Matches CSS 3, 4, 6, and 8-digit hex color codes.",
    tests: [
      { text: "#1D4ED8", expected: "match", mode: "full" },
      { text: "#12345", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "html-tag",
    category: "Web & Code",
    label: "HTML Tag",
    pattern: "<(\\/?)([a-zA-Z][a-zA-Z0-9-]*)\\b([^>]*)>",
    flags: "g",
    sample: '<section class="card"><h1>Title</h1><br/></section>',
    note: "Captures closing slash, tag name, and raw attribute string (for simple inspection).",
    tests: [
      { text: '<a href="/pricing/">', expected: "match", mode: "full" },
      { text: "3 < 5", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "md-link",
    category: "Web & Code",
    label: "Markdown Link",
    pattern: "\\[([^\\]]+)\\]\\(([^)\\s]+)(?:\\s+\"([^\"]+)\")?\\)",
    flags: "g",
    sample: 'Visit [ForgeDesk](https://forgedesk-7pd.pages.dev/ "Tools") or [Docs](/about/).',
    note: "Captures link text ($1), URL ($2), and optional title ($3).",
    tests: [
      { text: "[Home](/)", expected: "match", mode: "full" },
      { text: "plain text", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "time-24h",
    category: "Formats",
    label: "24-Hour Time",
    pattern: "\\b([01]\\d|2[0-3]):([0-5]\\d)(?::([0-5]\\d))?\\b",
    flags: "g",
    sample: "Logs: 08:30, 14:45:09, 23:59. Invalid: 25:00, 12:60",
    note: "Matches HH:MM or HH:MM:SS in 24-hour clock format.",
    tests: [
      { text: "23:59:59", expected: "match", mode: "full" },
      { text: "24:00", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "jwt",
    category: "Validation",
    label: "JWT Format",
    pattern: "\\beyJ[A-Za-z0-9_-]+\\.eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]*\\b",
    flags: "g",
    sample: "Token: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.sig_placeholder",
    note: "Format-only detector for Base64URL JSON Web Tokens (does not verify signatures).",
    tests: [
      { text: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc", expected: "match", mode: "full" },
      { text: "not.a.jwt", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "username",
    category: "Validation",
    label: "Username / Handle",
    pattern: "^[a-zA-Z][a-zA-Z0-9_-]{2,19}$",
    flags: "gm",
    sample: "dev_hero\nforge-desk\na1\n123bad",
    note: "3–20 chars starting with a letter; allows letters, digits, underscores, hyphens.",
    tests: [
      { text: "asha_dev26", expected: "match", mode: "full" },
      { text: "ab", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "css-var",
    category: "Web & Code",
    label: "CSS Custom Property",
    pattern: "var\\((--[a-zA-Z0-9-]+)(?:,\\s*([^)]+))?\\)",
    flags: "g",
    sample: "color: var(--accent); background: var(--surface, #fff);",
    note: "Captures CSS variable name ($1) and optional fallback ($2).",
    tests: [
      { text: "var(--text-muted, #666)", expected: "match", mode: "full" },
      { text: "var(accent)", expected: "no_match", mode: "full" },
    ],
  },
  {
    id: "hashtag",
    category: "Formats",
    label: "Social Hashtag",
    pattern: "(?<![\\w#])#([A-Za-z][A-Za-z0-9_]{1,49})\\b",
    flags: "g",
    sample: "Building #ForgeDesk #WebDev2026 #css_grid (not #123 or foo#bar).",
    note: "Uses negative lookbehind so mid-word # fragments are ignored.",
    tests: [
      { text: "#TypeScript", expected: "match", mode: "full" },
      { text: "foo#bar", expected: "no_match", mode: "any" },
    ],
  },
];

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function normalizeFlags(flags = "") {
  const seen = new Set();
  const raw = String(flags ?? "");
  const invalid = [];
  for (const ch of raw) {
    if (ALLOWED_FLAGS.includes(ch)) {
      seen.add(ch);
    } else {
      invalid.push(ch);
    }
  }
  const normalized = ALLOWED_FLAGS.filter((f) => seen.has(f)).join("");
  return { normalized, invalid };
}

/**
 * Static heuristic ReDoS / catastrophic backtracking analyzer.
 * Detects nested quantifiers, overlapping alternation under repetition,
 * adjacent unbounded wildcards, and huge bounded quantifiers BEFORE execution.
 */
export function detectReDoS(pattern) {
  const src = String(pattern ?? "");
  if (!src) return { safe: true, risk: "safe", warnings: [] };

  const warnings = [];
  const add = (code, message, token, severity = "high") => {
    if (!warnings.some((w) => w.code === code && w.token === token)) {
      warnings.push({ code, message, token, severity });
    }
  };

  // Helper to read a quantifier immediately following `pos`
  const readQuantifier = (pos) => {
    const ch = src[pos];
    if (ch === "+" || ch === "*") {
      const lazy = src[pos + 1] === "?";
      return { raw: src.slice(pos, pos + (lazy ? 2 : 1)), unbounded: true, repeating: true, next: pos + (lazy ? 2 : 1) };
    }
    if (ch === "?") {
      const lazy = src[pos + 1] === "?";
      return { raw: src.slice(pos, pos + (lazy ? 2 : 1)), unbounded: false, repeating: false, next: pos + (lazy ? 2 : 1) };
    }
    if (ch === "{") {
      const m = src.slice(pos).match(/^\{(\d+)(?:,(\d*))?\}\??/);
      if (m) {
        const min = Number(m[1]);
        const maxStr = m[2];
        const max = maxStr === undefined ? min : maxStr === "" ? Infinity : Number(maxStr);
        return {
          raw: m[0],
          min,
          max,
          unbounded: max === Infinity || max > 50,
          repeating: max > 1,
          next: pos + m[0].length,
        };
      }
    }
    return null;
  };

  // Check whether a literal separator character can match inside a character class body
  const charClassContainsLiteral = (clsBody, sep) => {
    if (sep === "-") {
      // Only a leading, trailing, or escaped hyphen matches a literal '-'
      const unescaped = clsBody.replace(/\\./g, "");
      return /\\-/.test(clsBody) || unescaped.startsWith("-") || unescaped.endsWith("-");
    }
    return clsBody.includes(sep);
  };

  // Helper: detect when a repeated group's body is unambiguously anchored by a disjoint
  // literal delimiter (e.g. `(?:[a-z0-9-]+\.)+` or `(?:-[a-z0-9]+)*`), which runs in linear time.
  const hasDisjointDelimiter = (groupBody) => {
    const inner = groupBody.replace(/^\(\?:/, "(").slice(1, -1);
    if (!inner || inner.includes("|")) return false;
    // Pattern 1: escaped literal separator like `\.` at start or end, not inside the char class
    const mLead = inner.match(/^\\([^dDwWsSbB])\[([^\]]+)\][+*]$/);
    if (mLead && !charClassContainsLiteral(mLead[2], mLead[1])) return true;
    const mTrail = inner.match(/^\[([^\]]+)\][+*]\\([^dDwWsSbB])$/);
    if (mTrail && !charClassContainsLiteral(mTrail[1], mTrail[2])) return true;
    // Pattern 2: single punctuation separator like `-` or `:` or `/` not inside the char class
    const mLeadLit = inner.match(/^([-/:;,._])\[([^\]]+)\][+*]$/);
    if (mLeadLit && !charClassContainsLiteral(mLeadLit[2], mLeadLit[1])) return true;
    const mTrailLit = inner.match(/^\[([^\]]+)\][+*]([-/:;,._])$/);
    if (mTrailLit && !charClassContainsLiteral(mTrailLit[1], mTrailLit[2])) return true;
    return false;
  };

  // Parse group stack tracking whether each group contains an inner quantifier or alternation
  const stack = [];
  let inCharClass = false;
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      i++;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      i++;
      continue;
    }
    if (ch === "(") {
      let headerLen = 1;
      if (src[i + 1] === "?") {
        if (src.startsWith("(?<=", i) || src.startsWith("(?<!", i)) headerLen = 4;
        else if (src[i + 2] === "<") {
          const end = src.indexOf(">", i + 3);
          headerLen = end !== -1 ? end - i + 1 : 2;
        } else {
          headerLen = 3; // (?: (?= (?!
        }
      }
      stack.push({ start: i, hasQuantifier: false, hasUnbounded: false, hasAlt: false, altBranches: [""], isLookaround: src.startsWith("(?=", i) || src.startsWith("(?!", i) || src.startsWith("(?<=", i) || src.startsWith("(?<!", i) });
      i += headerLen;
      continue;
    }
    if (ch === "|") {
      const top = stack[stack.length - 1];
      if (top) {
        top.hasAlt = true;
        top.altBranches.push("");
      }
      i++;
      continue;
    }
    if (ch === ")") {
      const grp = stack.pop();
      const q = readQuantifier(i + 1);
      if (grp) {
        const inner = src.slice(grp.start, i + 1);
        const safeDelimited = !grp.hasAlt && hasDisjointDelimiter(inner);
        if (q && q.repeating && !grp.isLookaround && !safeDelimited) {
          if (grp.hasUnbounded) {
            add("nested-quantifier", `Nested unbounded quantifier detected in "${inner}${q.raw}". This can cause exponential backtracking (ReDoS).`, `${inner}${q.raw}`, "high");
          } else if (grp.hasQuantifier && q.unbounded) {
            add("nested-repeat", `Repeated group "${inner}${q.raw}" contains an inner quantifier which may backtrack severely.`, `${inner}${q.raw}`, "high");
          }
          if (grp.hasAlt && q.unbounded) {
            const cleaned = grp.altBranches.map((b) => b.trim()).filter(Boolean);
            const hasDup = new Set(cleaned).size < cleaned.length;
            const hasWildOverlap = cleaned.some((b) => b.includes(".*") || b.includes(".+") || b === "\\w" || b === "\\d");
            const prefixOverlap = cleaned.some((a, ai) => cleaned.some((b, bi) => ai !== bi && a.length > 0 && b.startsWith(a)));
            if (hasDup || hasWildOverlap || prefixOverlap) {
              add("overlapping-alt", `Overlapping alternation inside repeated group "${inner}${q.raw}" can trigger catastrophic backtracking.`, `${inner}${q.raw}`, "high");
            }
          }
          if (q.unbounded) {
            stack.forEach((p) => { p.hasQuantifier = true; p.hasUnbounded = true; });
          } else {
            stack.forEach((p) => { p.hasQuantifier = true; });
          }
        } else if (safeDelimited) {
          // Safe delimited repetition does not poison parent groups unless nested inside another repeat without separator
          if (q && q.unbounded) {
            stack.forEach((p) => { p.hasQuantifier = true; });
          }
        } else if (grp.hasQuantifier || grp.hasUnbounded) {
          stack.forEach((p) => {
            p.hasQuantifier = p.hasQuantifier || grp.hasQuantifier;
            p.hasUnbounded = p.hasUnbounded || grp.hasUnbounded;
          });
        }
      }
      i = q ? q.next : i + 1;
      continue;
    }

    const top = stack[stack.length - 1];
    if (top) top.altBranches[top.altBranches.length - 1] += ch;

    const q = readQuantifier(i);
    if (q) {
      if (q.min > 500 || (Number.isFinite(q.max) && q.max > 5000)) {
        add("huge-bound", `Very large quantifier "${q.raw}" may slow down matching on long inputs.`, q.raw, "medium");
      }
      if (top && q.repeating) {
        top.hasQuantifier = true;
        if (q.unbounded) top.hasUnbounded = true;
      }
      i = q.next;
      continue;
    }
    i++;
  }

  // Adjacent greedy wildcards like .*.* or .+.+
  const adjWild = src.match(/\.[*+]\??\.[*+]\??/);
  if (adjWild) {
    add("adjacent-wildcards", `Adjacent greedy wildcards "${adjWild[0]}" can cause quadratic backtracking on non-matching input.`, adjWild[0], "medium");
  }

  const hasHigh = warnings.some((w) => w.severity === "high");
  const hasMed = warnings.some((w) => w.severity === "medium");
  const risk = hasHigh ? "high" : hasMed ? "medium" : "safe";
  return { safe: !hasHigh, risk, warnings };
}

export function compileRegex(pattern, flags = "") {
  const { normalized, invalid } = normalizeFlags(flags);
  if (invalid.length > 0) {
    return {
      ok: false,
      regex: null,
      flags: normalized,
      error: `Unsupported flag(s): ${invalid.join(", ")}. Allowed: ${ALLOWED_FLAGS.join(", ")}.`,
    };
  }
  try {
    const regex = new RegExp(String(pattern ?? ""), normalized);
    return { ok: true, regex, flags: normalized, error: null };
  } catch (err) {
    return {
      ok: false,
      regex: null,
      flags: normalized,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runRegexTest(
  pattern,
  flags = "g",
  text = "",
  { maxMatches = DEFAULT_MAX_MATCHES, skipSafetyCheck = false } = {}
) {
  const source = String(text ?? "");
  const pat = String(pattern ?? "");
  if (pat === "") {
    return {
      ok: true,
      flags: normalizeFlags(flags).normalized,
      matches: [],
      segments: source ? [{ text: source, matched: false, matchIndex: -1 }] : [],
      truncated: false,
      redos: { safe: true, risk: "safe", warnings: [] },
      error: null,
    };
  }

  const redos = detectReDoS(pat);
  if (!skipSafetyCheck && !redos.safe) {
    return {
      ok: false,
      unsafe: true,
      redos,
      flags: normalizeFlags(flags).normalized,
      matches: [],
      segments: [],
      truncated: false,
      error: `Blocked potentially catastrophic regex (ReDoS risk): ${redos.warnings[0]?.message || "nested quantifier detected."}`,
    };
  }

  const compiled = compileRegex(pat, flags);
  if (!compiled.ok) {
    return {
      ok: false,
      unsafe: false,
      redos,
      flags: compiled.flags,
      matches: [],
      segments: [],
      truncated: false,
      error: compiled.error,
    };
  }

  const re = compiled.regex;
  const isGlobal = re.global;
  const matches = [];
  let truncated = false;
  const limit = Math.max(1, Number(maxMatches) || DEFAULT_MAX_MATCHES);

  const pushMatch = (m) => {
    const item = {
      index: m.index,
      end: m.index + m[0].length,
      match: m[0],
      groups: m.slice(1).map((v) => (v === undefined ? null : v)),
      namedGroups: m.groups ? { ...m.groups } : null,
      indices: m.indices ? m.indices.map((span) => (span ? [span[0], span[1]] : null)) : null,
    };
    matches.push(item);
  };

  if (!isGlobal) {
    const m = re.exec(source);
    if (m) pushMatch(m);
  } else {
    let m;
    while ((m = re.exec(source)) !== null) {
      if (matches.length >= limit) {
        truncated = true;
        break;
      }
      pushMatch(m);
      if (m[0].length === 0) {
        if (re.unicode) {
          const code = source.codePointAt(re.lastIndex);
          re.lastIndex += code !== undefined && code > 0xffff ? 2 : 1;
        } else {
          re.lastIndex += 1;
        }
        if (re.lastIndex > source.length) break;
      }
    }
  }

  const segments = [];
  let cursor = 0;
  matches.forEach((entry, idx) => {
    if (entry.index > cursor) {
      segments.push({ text: source.slice(cursor, entry.index), matched: false, matchIndex: -1 });
    }
    if (entry.end > entry.index) {
      segments.push({ text: source.slice(entry.index, entry.end), matched: true, matchIndex: idx });
      cursor = entry.end;
    } else if (entry.index === cursor) {
      segments.push({ text: "", matched: true, matchIndex: idx });
    }
  });
  if (cursor < source.length) {
    segments.push({ text: source.slice(cursor), matched: false, matchIndex: -1 });
  }

  return {
    ok: true,
    unsafe: false,
    redos,
    flags: compiled.flags,
    matches,
    segments,
    truncated,
    error: null,
  };
}

/**
 * Produce strictly HTML-escaped highlight markup using <mark> elements.
 */
export function buildHighlightedHtml(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return "";
  return segments
    .map((seg) => {
      if (!seg.matched) return escapeHtml(seg.text);
      if (seg.text === "") {
        return `<mark class="rx-zero" title="Zero-length match #${seg.matchIndex + 1}"></mark>`;
      }
      const cls = seg.matchIndex % 2 === 0 ? "rx-hit" : "rx-hit rx-hit-alt";
      return `<mark class="${cls}" data-match="${seg.matchIndex + 1}">${escapeHtml(seg.text)}</mark>`;
    })
    .join("");
}

export function runRegexReplace(pattern, flags = "g", text = "", replacement = "") {
  const source = String(text ?? "");
  const rep = String(replacement ?? "");
  if (String(pattern ?? "") === "") {
    return { ok: true, output: source, count: 0, error: null };
  }

  const testRes = runRegexTest(pattern, flags, source);
  if (!testRes.ok) {
    return { ok: false, output: "", count: 0, error: testRes.error };
  }

  const compiled = compileRegex(pattern, flags);
  const output = source.replace(compiled.regex, rep);
  return {
    ok: true,
    output,
    count: testRes.matches.length,
    error: null,
  };
}

const ESCAPE_DOCS = {
  "\\d": ["Class", "Any digit (0–9)"],
  "\\D": ["Class", "Any character except a digit"],
  "\\w": ["Class", "Any word character (letter, digit, or _)"],
  "\\W": ["Class", "Any non-word character"],
  "\\s": ["Class", "Any whitespace (space, tab, newline)"],
  "\\S": ["Class", "Any non-whitespace character"],
  "\\b": ["Anchor", "Word boundary"],
  "\\B": ["Anchor", "Non-word boundary"],
  "\\n": ["Escape", "Newline character"],
  "\\r": ["Escape", "Carriage return character"],
  "\\t": ["Escape", "Tab character"],
  "\\0": ["Escape", "Null character"],
};

/**
 * Plain-English tokenizer/explainer producing structured readable steps for any regex pattern.
 */
export function explainRegex(pattern) {
  const src = String(pattern ?? "");
  if (!src) return [];

  const tokens = [];
  let i = 0;
  let depth = 0;
  let groupCount = 0;

  const push = (token, kind, explanation, d = depth) => {
    tokens.push({ token, kind, explanation, depth: Math.max(0, d) });
  };

  while (i < src.length) {
    const ch = src[i];

    // Escapes
    if (ch === "\\" && i + 1 < src.length) {
      const two = src.slice(i, i + 2);
      if (ESCAPE_DOCS[two]) {
        push(two, ESCAPE_DOCS[two][0], ESCAPE_DOCS[two][1]);
        i += 2;
        continue;
      }
      if (two === "\\k" && src[i + 2] === "<") {
        const end = src.indexOf(">", i + 3);
        if (end !== -1) {
          const tok = src.slice(i, end + 1);
          push(tok, "Backref", `Matches the same text captured by named group "${src.slice(i + 3, end)}"`);
          i = end + 1;
          continue;
        }
      }
      if (/[1-9]/.test(src[i + 1])) {
        push(two, "Backref", `Matches the same text captured by group #${src[i + 1]}`);
        i += 2;
        continue;
      }
      if ((two === "\\p" || two === "\\P") && src[i + 2] === "{") {
        const end = src.indexOf("}", i + 3);
        if (end !== -1) {
          const tok = src.slice(i, end + 1);
          const prop = src.slice(i + 3, end);
          push(tok, "Unicode", `${two === "\\p" ? "Matches" : "Excludes"} Unicode property "${prop}"`);
          i = end + 1;
          continue;
        }
      }
      if (two === "\\x" && /^[0-9a-fA-F]{2}/.test(src.slice(i + 2))) {
        const tok = src.slice(i, i + 4);
        push(tok, "Escape", `Hex character code 0x${src.slice(i + 2, i + 4)}`);
        i += 4;
        continue;
      }
      if (two === "\\u" && /^[0-9a-fA-F]{4}/.test(src.slice(i + 2))) {
        const tok = src.slice(i, i + 6);
        push(tok, "Escape", `Unicode character U+${src.slice(i + 2, i + 6).toUpperCase()}`);
        i += 6;
        continue;
      }
      push(two, "Literal", `Literal character "${src[i + 1]}"`);
      i += 2;
      continue;
    }

    // Character class [...]
    if (ch === "[") {
      let j = i + 1;
      if (src[j] === "^") j++;
      if (src[j] === "]") j++;
      while (j < src.length && src[j] !== "]") {
        if (src[j] === "\\") j += 2;
        else j++;
      }
      const raw = src.slice(i, Math.min(j + 1, src.length));
      const negated = raw[1] === "^";
      const inner = raw.slice(negated ? 2 : 1, raw.endsWith("]") ? -1 : raw.length);
      push(raw, "Class", `${negated ? "Any character NOT in" : "One character from"} set [${inner}]`);
      i = Math.min(j + 1, src.length);
      continue;
    }

    // Groups & lookarounds
    if (ch === "(") {
      if (src.startsWith("(?:", i)) {
        push("(?:", "Group", "Start non-capturing group");
        i += 3;
      } else if (src.startsWith("(?=", i)) {
        push("(?=", "Lookaround", "Positive lookahead (must be followed by)");
        i += 3;
      } else if (src.startsWith("(?!", i)) {
        push("(?!", "Lookaround", "Negative lookahead (must NOT be followed by)");
        i += 3;
      } else if (src.startsWith("(?<=", i)) {
        push("(?<=", "Lookaround", "Positive lookbehind (must be preceded by)");
        i += 4;
      } else if (src.startsWith("(?<!", i)) {
        push("(?<!", "Lookaround", "Negative lookbehind (must NOT be preceded by)");
        i += 4;
      } else if (src.startsWith("(?<", i)) {
        const end = src.indexOf(">", i + 3);
        groupCount++;
        if (end !== -1) {
          const name = src.slice(i + 3, end);
          push(src.slice(i, end + 1), "Group", `Start named capturing group #${groupCount} "${name}"`);
          i = end + 1;
        } else {
          push("(?<", "Group", `Start capturing group #${groupCount}`);
          i += 3;
        }
      } else {
        groupCount++;
        push("(", "Group", `Start capturing group #${groupCount}`);
        i += 1;
      }
      depth++;
      continue;
    }

    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      push(")", "Group", "End group", depth);
      i++;
      continue;
    }

    // Anchors
    if (ch === "^") {
      push("^", "Anchor", "Start of string (or line with /m)");
      i++;
      continue;
    }
    if (ch === "$") {
      push("$", "Anchor", "End of string (or line with /m)");
      i++;
      continue;
    }

    // Wildcard
    if (ch === ".") {
      push(".", "Class", "Any character except newline (or any char with /s)");
      i++;
      continue;
    }

    // Alternation
    if (ch === "|") {
      push("|", "Alternation", "OR — match either the branch before or after");
      i++;
      continue;
    }

    // Quantifiers
    if (ch === "*" || ch === "+" || ch === "?") {
      const lazy = src[i + 1] === "?";
      const tok = lazy ? `${ch}?` : ch;
      const desc = ch === "*"
        ? "0 or more times"
        : ch === "+"
          ? "1 or more times"
          : "0 or 1 time (optional)";
      push(tok, "Quantifier", `${desc}${lazy ? " (lazy — as few as possible)" : " (greedy)"}`);
      i += lazy ? 2 : 1;
      continue;
    }

    if (ch === "{") {
      const m = src.slice(i).match(/^\{(\d+)(?:,(\d*))?\}(\??)/);
      if (m) {
        const min = m[1];
        const max = m[2];
        const lazy = m[3] === "?";
        let desc;
        if (max === undefined) desc = `Exactly ${min} time${min === "1" ? "" : "s"}`;
        else if (max === "") desc = `${min} or more times`;
        else desc = `Between ${min} and ${max} times`;
        push(m[0], "Quantifier", `${desc}${lazy ? " (lazy)" : ""}`);
        i += m[0].length;
        continue;
      }
    }

    // Literal run
    let start = i;
    while (i < src.length && !".^$|?*+()[]{}\\".includes(src[i])) {
      // Stop right before a single char if next char is a quantifier so explanation attaches cleanly
      if (i > start && "*+?{".includes(src[i + 1] || "")) break;
      i++;
    }
    if (i === start) i++;
    const lit = src.slice(start, i);
    push(lit, "Literal", `Literal text "${lit}"`);
  }

  return tokens;
}

/**
 * Evaluate Should Match / Should NOT Match assertion suite against a regex.
 */
export function runAssertions(pattern, flags = "", cases = []) {
  const redos = detectReDoS(pattern);
  if (!redos.safe) {
    return {
      ok: false,
      unsafe: true,
      redos,
      total: cases.length,
      passed: 0,
      failed: cases.length,
      scorePct: 0,
      results: [],
      error: `Blocked ReDoS-risk pattern: ${redos.warnings[0]?.message || "unsafe nested quantifier"}`,
    };
  }

  // Strip g/y semantics per test so assertions behave deterministically
  const baseFlags = normalizeFlags(flags).normalized.replaceAll("g", "");
  const compiled = compileRegex(pattern, baseFlags);
  if (!compiled.ok) {
    return {
      ok: false,
      unsafe: false,
      redos,
      total: cases.length,
      passed: 0,
      failed: cases.length,
      scorePct: 0,
      results: [],
      error: compiled.error,
    };
  }

  const results = cases.map((c) => {
    const text = String(c.text ?? "");
    const mode = c.mode === "full" ? "full" : "any";
    const expected = c.expected === "no_match" ? "no_match" : "match";
    const m = compiled.regex.exec(text);
    const actualMatch = mode === "full" ? Boolean(m && m[0] === text) : Boolean(m);
    const pass = expected === "match" ? actualMatch : !actualMatch;
    return {
      id: c.id ?? "",
      label: c.label ?? "",
      text,
      expected,
      mode,
      actual: actualMatch ? "match" : "no_match",
      matchedText: m ? m[0] : "",
      pass,
    };
  });

  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  const scorePct = results.length === 0 ? 100 : Math.round((passed / results.length) * 100);
  return { ok: true, unsafe: false, redos, total: results.length, passed, failed, scorePct, results, error: null };
}

/**
 * Generate copy-ready JavaScript, Python, or Go code snippets for the current regex.
 */
export function generateRegexSnippet(pattern, flags = "g", lang = "js", { sampleText = "", replacement = "" } = {}) {
  const pat = String(pattern ?? "");
  const { normalized } = normalizeFlags(flags);
  const sample = String(sampleText || "Sample input text");
  const rep = String(replacement ?? "");

  if (lang === "python") {
    const pyFlags = [];
    if (normalized.includes("i")) pyFlags.push("re.IGNORECASE");
    if (normalized.includes("m")) pyFlags.push("re.MULTILINE");
    if (normalized.includes("s")) pyFlags.push("re.DOTALL");
    const safeRaw = !pat.includes('"""') && !pat.endsWith("\\");
    const patLiteral = safeRaw ? `r"""${pat}"""` : JSON.stringify(pat);
    const flagArg = pyFlags.length ? `, ${pyFlags.join(" | ")}` : "";
    const lines = [
      "import re",
      "",
      `pattern = re.compile(${patLiteral}${flagArg})`,
      `text = ${JSON.stringify(sample)}`,
      "",
      normalized.includes("g")
        ? "matches = [m.group(0) for m in pattern.finditer(text)]"
        : "match = pattern.search(text)\nmatches = [match.group(0)] if match else []",
      "print(matches)",
    ];
    if (rep) {
      const pyRep = rep.replace(/\$(\d+)/g, "\\\\$1").replace(/\$<([^>]+)>/g, "\\\\g<$1>").replace(/\$\$/g, "$");
      lines.push(`replaced = pattern.sub(${JSON.stringify(pyRep)}, text${normalized.includes("g") ? "" : ", count=1"})`);
      lines.push("print(replaced)");
    }
    return { lang: "python", ext: "py", code: lines.join("\n"), note: null };
  }

  if (lang === "go") {
    const inlineFlags = ["i", "m", "s"].filter((f) => normalized.includes(f)).join("");
    // Go RE2 uses (?P<name>...) for named capture groups instead of JS (?<name>...)
    const goCompatiblePat = pat.replace(/\(\?<([A-Za-z_][A-Za-z0-9_]*)>/g, "(?P<$1>");
    const fullPat = inlineFlags ? `(?${inlineFlags})${goCompatiblePat}` : goCompatiblePat;
    const goPat = fullPat.includes("`") ? JSON.stringify(fullPat) : "`" + fullPat + "`";
    const usesUnsupported = /\(\?[=!]|\(\?<[=!]|\\[1-9]|\\k</.test(pat);
    const lines = [
      "package main",
      "",
      "import (",
      '\t"fmt"',
      '\t"regexp"',
      ")",
      "",
      "func main() {",
      `\tre := regexp.MustCompile(${goPat})`,
      `\ttext := ${JSON.stringify(sample)}`,
      normalized.includes("g")
        ? "\tmatches := re.FindAllStringSubmatch(text, -1)"
        : "\tmatches := re.FindStringSubmatch(text)",
      "\tfmt.Println(matches)",
    ];
    if (rep) {
      const goRep = rep.replace(/\$<([^>]+)>/g, "${$1}");
      lines.push(`\treplaced := re.ReplaceAllString(text, ${JSON.stringify(goRep)})`);
      lines.push("\tfmt.Println(replaced)");
    }
    lines.push("}");
    return {
      lang: "go",
      ext: "go",
      code: lines.join("\n"),
      note: usesUnsupported
        ? "Note: Go's RE2 engine does not support lookarounds or backreferences; simplify the pattern before compiling in Go."
        : null,
    };
  }

  // Default: JavaScript
  const canLiteral = pat.length > 0 && !pat.includes("/") && !pat.includes("\n") && !pat.includes("\r");
  const jsExpr = canLiteral ? `/${pat}/${normalized}` : `new RegExp(${JSON.stringify(pat)}, ${JSON.stringify(normalized)})`;
  const lines = [
    `const regex = ${jsExpr};`,
    `const text = ${JSON.stringify(sample)};`,
    "",
    normalized.includes("g")
      ? "const matches = [...text.matchAll(regex)].map((m) => ({ match: m[0], index: m.index, groups: m.slice(1) }));"
      : "const m = regex.exec(text);\nconst matches = m ? [{ match: m[0], index: m.index, groups: m.slice(1) }] : [];",
    "// Inspect `matches` in your application",
  ];
  if (rep) {
    lines.push(`const replaced = text.replace(regex, ${JSON.stringify(rep)});`);
  }
  return { lang: "js", ext: "js", code: lines.join("\n"), note: null };
}

export function buildRegexReport(pattern, flags, text, testResult, assertionsResult = null) {
  return {
    tool: "ForgeDesk Regex Lab",
    generatedAt: new Date().toISOString(),
    pattern: String(pattern ?? ""),
    flags: normalizeFlags(flags).normalized,
    redos: testResult?.redos || detectReDoS(pattern),
    matchCount: testResult?.matches?.length || 0,
    truncated: Boolean(testResult?.truncated),
    matches: (testResult?.matches || []).slice(0, 500),
    explanation: explainRegex(pattern),
    assertions: assertionsResult
      ? {
          total: assertionsResult.total,
          passed: assertionsResult.passed,
          failed: assertionsResult.failed,
          scorePct: assertionsResult.scorePct,
          results: assertionsResult.results,
        }
      : null,
    sampleLength: String(text ?? "").length,
  };
}
