// Pure Regex Tester, Highlighter, Capture Extractor, Replace & Pattern Library.
// Safe to import in both browser ES modules and Node.js unit tests (no DOM globals).

export const ALLOWED_FLAGS = ["g", "i", "m", "s", "u"];
export const DEFAULT_MAX_MATCHES = 2000;

export const COMMON_PATTERNS = [
  {
    id: "email",
    label: "Email",
    pattern: "\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b",
    flags: "gi",
    sample: "Contact billing@forgedesk.example or support@my-studio.co.in for details.",
    note: "Basic email format match (RFC 5322 allows additional rare characters).",
  },
  {
    id: "url",
    label: "URL (HTTP/HTTPS)",
    pattern: "https?:\\/\\/(?:[A-Za-z0-9-]+\\.)+[A-Za-z]{2,}(?::\\d{1,5})?(?:\\/[^\\s<>\"']*)?",
    flags: "gi",
    sample: "Docs: https://forgedesk-7pd.pages.dev/tools/regex-tester/ and http://example.org:8080/api?v=2",
    note: "Matches HTTP/HTTPS URLs with domain names.",
  },
  {
    id: "iso-date",
    label: "ISO Date",
    pattern: "\\b(\\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])\\b",
    flags: "g",
    sample: "Sprint dates: 2026-01-15 to 2026-12-30. Invalid month: 2026-13-05.",
    note: "Format-only YYYY-MM-DD (does not reject Feb 30).",
  },
  {
    id: "uuid",
    label: "UUID",
    pattern: "\\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\b",
    flags: "gi",
    sample: "Trace ID: 550e8400-e29b-41d4-a716-446655440000",
    note: "Matches standard RFC 4122 UUIDs (versions 1–5).",
  },
  {
    id: "slug",
    label: "URL Slug",
    pattern: "\\b[a-z0-9]+(?:-[a-z0-9]+)*\\b",
    flags: "g",
    sample: "forgedesk-json-formatter regex-tester-v2 Invalid_Slug",
    note: "Lowercase alphanumeric words joined by single hyphens.",
  },
  {
    id: "in-phone",
    label: "Indian Phone (format only)",
    pattern: "(?:\\+91[\\s-]?|0)?[6-9]\\d{9}\\b",
    flags: "g",
    sample: "Call +91 9876543210, 09123456789, or 8123456789. Not a phone: 5123456789.",
    note: "Format-only regex for 10-digit Indian mobile numbers starting with 6–9. Does not verify active registration.",
  },
  {
    id: "in-pan",
    label: "Indian PAN (format only)",
    pattern: "\\b[A-Z]{5}\\d{4}[A-Z]\\b",
    flags: "g",
    sample: "Sample PAN formats: ABCDE1234F, ZZZZZ9999A (invalid: ABC121234F).",
    note: "Format-only regex (5 letters, 4 digits, 1 letter). Does not verify taxpayer entity or NSDL status.",
  },
  {
    id: "in-gst",
    label: "Indian GSTIN (format only)",
    pattern: "\\b(?:0[1-9]|[1-2]\\d|3[0-8])[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\\b",
    flags: "g",
    sample: "Format sample: 27ABCDE1234F1Z5 (invalid state code: 99ABCDE1234F1Z5).",
    note: "Format-only regex for 15-character GSTIN structure. Does NOT verify the check digit or GST portal status.",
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
  { maxMatches = DEFAULT_MAX_MATCHES } = {}
) {
  const source = String(text ?? "");
  if (String(pattern ?? "") === "") {
    return {
      ok: true,
      flags: normalizeFlags(flags).normalized,
      matches: [],
      segments: source ? [{ text: source, matched: false, matchIndex: -1 }] : [],
      truncated: false,
      error: null,
    };
  }

  const compiled = compileRegex(pattern, flags);
  if (!compiled.ok) {
    return {
      ok: false,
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

  if (!isGlobal) {
    const m = re.exec(source);
    if (m) {
      matches.push({
        index: m.index,
        end: m.index + m[0].length,
        match: m[0],
        groups: m.slice(1).map((v) => (v === undefined ? null : v)),
        namedGroups: m.groups ? { ...m.groups } : null,
      });
    }
  } else {
    let m;
    while ((m = re.exec(source)) !== null) {
      if (matches.length >= limit) {
        truncated = true;
        break;
      }
      matches.push({
        index: m.index,
        end: m.index + m[0].length,
        match: m[0],
        groups: m.slice(1).map((v) => (v === undefined ? null : v)),
        namedGroups: m.groups ? { ...m.groups } : null,
      });
      if (m[0].length === 0) {
        // Prevent infinite loop on zero-width matches while respecting surrogate pairs under /u.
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

  // Build XSS-safe segments for highlighting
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
    flags: compiled.flags,
    matches,
    segments,
    truncated,
    error: null,
  };
}

/**
 * Produce strictly HTML-escaped highlight markup using <mark> elements.
 * Every text fragment (matched and unmatched) is escaped via escapeHtml().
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
