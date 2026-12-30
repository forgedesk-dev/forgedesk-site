import test from "node:test";
import assert from "node:assert/strict";

import {
  locateJsonError,
  parseJson,
  formatJson,
  minifyJson,
  sortJsonKeys,
  formatSortedJson,
  diffJson,
  diffJsonStrings,
  jsonToTypeScript,
  jsonStringToTypeScript,
} from "../site/tools/json-formatter/tool.js";

import {
  parseCsv,
  serializeCsv,
  cleanCsv,
  splitCsv,
  csvToJson,
  jsonToCsv,
  csvToMarkdownTable,
  markdownTableToCsv,
  jsonToMarkdownTable,
  markdownTableToJson,
} from "../site/tools/csv-converter/tool.js";

import {
  COMMON_PATTERNS,
  escapeHtml,
  normalizeFlags,
  compileRegex,
  runRegexTest,
  buildHighlightedHtml,
  runRegexReplace,
} from "../site/tools/regex-tester/tool.js";

import {
  generateUuidV4,
  generateUuidBatch,
  calculatePasswordEntropy,
  classifyEntropy,
  generateSecurePassword,
  hashText,
  base64UrlDecodeToString,
  decodeJwt,
} from "../site/tools/crypto-jwt-lab/tool.js";

// ===================== T003: JSON Formatter =====================

test("JSON format, minify, validate, and stats", () => {
  const raw = '{"b":1,"a":[true,null,"hi"]}';
  const pretty = formatJson(raw, 2);
  assert.equal(pretty.ok, true);
  assert.equal(pretty.output, '{\n  "b": 1,\n  "a": [\n    true,\n    null,\n    "hi"\n  ]\n}');
  assert.equal(pretty.stats.keys, 2);
  assert.equal(pretty.stats.topLevelType, "object");

  const tabbed = formatJson(raw, "tab");
  assert.equal(tabbed.ok, true);
  assert.match(tabbed.output, /\n\t"b": 1/);

  const min = minifyJson(pretty.output);
  assert.equal(min.ok, true);
  assert.equal(min.output, raw);
});

test("JSON error locator resolves line, column, and snippet", () => {
  const bad = '{\n  "a": 1,\n  "b": \n}';
  const res = parseJson(bad);
  assert.equal(res.ok, false);
  assert.ok(res.error.line >= 3);
  assert.ok(res.error.column >= 1);
  assert.ok(res.error.snippet.includes("^"));

  const empty = parseJson("   ");
  assert.equal(empty.ok, false);
  assert.equal(empty.error.line, 1);

  const ff = locateJsonError("{\n  bad\n}", "JSON.parse: expected property name at line 2 column 3");
  assert.equal(ff.line, 2);
  assert.equal(ff.column, 3);
  assert.ok(ff.snippet.includes("  bad"));
});

test("JSON recursive key sorter preserves array order", () => {
  const input = { z: 1, a: [{ d: 4, c: 3 }, { B: 2, a: 1 }] };
  const sorted = sortJsonKeys(input);
  assert.deepEqual(Object.keys(sorted), ["a", "z"]);
  assert.deepEqual(Object.keys(sorted.a[0]), ["c", "d"]);
  assert.deepEqual(Object.keys(sorted.a[1]), ["B", "a"]);

  const ci = sortJsonKeys({ B: 2, a: 1 }, { caseInsensitive: true });
  assert.deepEqual(Object.keys(ci), ["a", "B"]);

  const formatted = formatSortedJson('{"b":2,"a":1}', 2);
  assert.equal(formatted.ok, true);
  assert.deepEqual(Object.keys(JSON.parse(formatted.output)), ["a", "b"]);
});

test("JSON diff reports added, removed, changed, and identical", () => {
  const left = { a: 1, b: { x: true, y: "old" }, list: [1, 2], drop: "bye" };
  const right = { a: 1, b: { x: true, y: "new" }, list: [1, 2, 3], add: 42 };
  const diff = diffJson(left, right);
  assert.equal(diff.summary.identical, false);
  assert.equal(diff.summary.added, 2);
  assert.equal(diff.summary.removed, 1);
  assert.equal(diff.summary.changed, 1);
  assert.equal(diff.added.some((e) => e.path === "$.add" && e.value === 42), true);
  assert.equal(diff.added.some((e) => e.path === "$.list[2]" && e.value === 3), true);
  assert.equal(diff.removed[0].path, "$.drop");
  assert.equal(diff.changed[0].path, "$.b.y");

  const same = diffJsonStrings('{"k":1}', '{"k":1}');
  assert.equal(same.ok, true);
  assert.equal(same.diff.summary.identical, true);

  const badRight = diffJsonStrings('{"k":1}', "{oops}");
  assert.equal(badRight.ok, false);
  assert.equal(badRight.side, "right");
});

test("JSON to TypeScript generator handles nested, optional, nullable, and non-identifier keys", () => {
  const payload = {
    id: 1,
    "x-tag": "prod",
    owner: { name: "Asha", bio: null },
    items: [
      { id: 10, price: 9.5 },
      { id: 11, price: 12, discount: 2 },
    ],
    emptyArr: [],
  };
  const ts = jsonToTypeScript(payload, "order-response");
  assert.match(ts, /export interface OrderResponse \{/);
  assert.match(ts, /"x-tag": string;/);
  assert.match(ts, /bio: null;/);
  assert.match(ts, /discount\?: number;/);
  assert.match(ts, /emptyArr: unknown\[\];/);
  assert.match(ts, /export interface Owner \{/);

  const rootArr = jsonStringToTypeScript('[{"a":1},{"a":"x","b":true}]', "RowList");
  assert.equal(rootArr.ok, true);
  assert.match(rootArr.code, /export type RowList = /);
  assert.match(rootArr.code, /a: number \| string;/);
  assert.match(rootArr.code, /b\?: boolean;/);
});

// ===================== T004: CSV Converter =====================

test("RFC 4180 CSV parser handles quoted commas, escaped quotes, multiline, CRLF, and BOM", () => {
  const csv = '\uFEFFid,company,note\r\n1,"Acme, Inc.","Line 1\r\nHe said ""hi"""\r\n2,"Beta","ok"';
  const parsed = parseCsv(csv);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.rows.length, 3);
  assert.deepEqual(parsed.rows[0], ["id", "company", "note"]);
  assert.equal(parsed.rows[1][1], "Acme, Inc.");
  assert.equal(parsed.rows[1][2], 'Line 1\r\nHe said "hi"');

  const roundTrip = serializeCsv(parsed.rows);
  const reparsed = parseCsv(roundTrip);
  assert.deepEqual(reparsed.rows, parsed.rows);

  const unclosed = parseCsv('a,b\n1,"never closed');
  assert.equal(unclosed.ok, false);
  assert.match(unclosed.error, /unclosed/i);
});

test("CSV cleaner trims whitespace, drops empty rows, and deduplicates", () => {
  const dirty = [
    " name , role ",
    "  ,  ",
    " Asha , Dev ",
    "asha,dev",
    " Ben , QA ",
    " Asha , Dev ",
    "",
  ].join("\n");

  const exact = cleanCsv(dirty, { hasHeader: true, trimWhitespace: true, dropEmptyRows: true, dedupeRows: true });
  assert.equal(exact.ok, true);
  assert.equal(exact.stats.emptyRemoved, 1);
  assert.equal(exact.stats.duplicatesRemoved, 1);
  assert.equal(exact.stats.outputRows, 3);

  const ci = cleanCsv(dirty, { caseInsensitiveDedupe: true });
  assert.equal(ci.ok, true);
  assert.equal(ci.stats.duplicatesRemoved, 2);
  assert.equal(ci.stats.outputRows, 2);
});

test("CSV splitter creates N-row chunks with or without repeated headers", () => {
  const csv = "id,name\n1,a\n2,b\n3,c\n4,d\n5,e";
  const withHdr = splitCsv(csv, 2, { includeHeader: true, baseName: "leads" });
  assert.equal(withHdr.ok, true);
  assert.equal(withHdr.totalDataRows, 5);
  assert.equal(withHdr.chunks.length, 3);
  assert.equal(withHdr.chunks[0].filename, "leads_part1.csv");
  assert.equal(withHdr.chunks[0].csv, "id,name\n1,a\n2,b");
  assert.equal(withHdr.chunks[2].rowCount, 1);
  assert.equal(withHdr.chunks[2].csv, "id,name\n5,e");

  const noHdr = splitCsv(csv, 4, { includeHeader: false });
  assert.equal(noHdr.chunks.length, 2);
  assert.equal(noHdr.chunks[0].rowCount, 4);
  assert.equal(noHdr.chunks[1].rowCount, 2);
});

test("CSV <-> JSON <-> Markdown table conversions preserve escaping", () => {
  const csv = 'name,count,note\n"A, B",42,"x | y\nline2"\n"C",7,"ok"';
  const toJson = csvToJson(csv, { hasHeader: true, parseTypes: true });
  assert.equal(toJson.ok, true);
  assert.deepEqual(toJson.data[0], { name: "A, B", count: 42, note: "x | y\nline2" });

  const backCsv = jsonToCsv(toJson.data);
  assert.equal(backCsv.ok, true);
  assert.deepEqual(parseCsv(backCsv.csv).rows, parseCsv(csv).rows);

  const md = csvToMarkdownTable(csv);
  assert.equal(md.ok, true);
  assert.match(md.markdown, /\| x \\\| y<br>line2 \|/);

  const fromMd = markdownTableToCsv(md.markdown);
  assert.equal(fromMd.ok, true);
  assert.deepEqual(parseCsv(fromMd.csv).rows[1], ["A, B", "42", "x | y\nline2"]);

  const jsonMd = jsonToMarkdownTable([{ a: 1, b: 2 }, { a: 3, c: 4 }]);
  assert.equal(jsonMd.ok, true);
  assert.match(jsonMd.markdown, /\| a \| b \| c \|/);

  const mdJson = markdownTableToJson(jsonMd.markdown, { parseTypes: true });
  assert.equal(mdJson.ok, true);
  assert.deepEqual(mdJson.data[0], { a: 1, b: 2, c: "" });
});

// ===================== T006: Regex Tester =====================

test("Regex flags, compile errors, and zero-length infinite-loop guard", () => {
  assert.deepEqual(normalizeFlags("ugig"), { normalized: "giu", invalid: [] });
  assert.deepEqual(normalizeFlags("gx"), { normalized: "g", invalid: ["x"] });

  const badFlag = compileRegex("a", "gx");
  assert.equal(badFlag.ok, false);

  const badPat = compileRegex("[unclosed", "g");
  assert.equal(badPat.ok, false);

  const zeroLen = runRegexTest("^", "gm", "a\nb\nc");
  assert.equal(zeroLen.ok, true);
  assert.equal(zeroLen.matches.length, 3);

  const capped = runRegexTest("a", "g", "aaaaaaaaaa", { maxMatches: 4 });
  assert.equal(capped.ok, true);
  assert.equal(capped.matches.length, 4);
  assert.equal(capped.truncated, true);
});

test("Regex highlight output is strictly XSS-safe", () => {
  assert.equal(escapeHtml(`<script>"alert('x')"&`), "&lt;script&gt;&quot;alert(&#39;x&#39;)&quot;&amp;");

  const text = 'Safe <img src=x onerror="alert(1)"> match';
  const res = runRegexTest("onerror=\"alert\\(1\\)\"", "g", text);
  assert.equal(res.ok, true);
  const html = buildHighlightedHtml(res.segments);
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img"));
  assert.ok(html.includes('<mark class="rx-hit" data-match="1">onerror=&quot;alert(1)&quot;</mark>'));
});

test("Regex capture groups (numbered & named) and replace preview", () => {
  const res = runRegexTest("(?<year>\\d{4})-(\\d{2})-(\\d{2})", "g", "Date: 2026-12-30");
  assert.equal(res.ok, true);
  assert.equal(res.matches.length, 1);
  assert.deepEqual(res.matches[0].groups, ["2026", "12", "30"]);
  assert.deepEqual(res.matches[0].namedGroups, { year: "2026" });

  const rep = runRegexReplace("(\\d{4})-(\\d{2})-(\\d{2})", "g", "2026-12-30 and 2027-01-02", "$3/$2/$1");
  assert.equal(rep.ok, true);
  assert.equal(rep.count, 2);
  assert.equal(rep.output, "30/12/2026 and 02/01/2027");
});

test("Regex cheat sheet includes email, URL, ISO date, UUID, slug, and format-only Indian patterns", () => {
  const byId = Object.fromEntries(COMMON_PATTERNS.map((p) => [p.id, p]));
  for (const key of ["email", "url", "iso-date", "uuid", "slug", "in-phone", "in-pan", "in-gst"]) {
    assert.ok(byId[key], `Missing preset ${key}`);
  }
  assert.match(byId["in-phone"].label, /format only/i);
  assert.match(byId["in-pan"].label, /format only/i);
  assert.match(byId["in-gst"].label, /format only/i);

  assert.equal(runRegexTest(byId["in-phone"].pattern, "g", "+91 9876543210").matches.length, 1);
  assert.equal(runRegexTest(byId["in-phone"].pattern, "g", "5123456789").matches.length, 0);
  assert.equal(runRegexTest(byId["in-pan"].pattern, "g", "ABCDE1234F").matches.length, 1);
  assert.equal(runRegexTest(byId["in-gst"].pattern, "g", "27ABCDE1234F1Z5").matches.length, 1);
  assert.equal(runRegexTest(byId["in-gst"].pattern, "g", "99ABCDE1234F1Z5").matches.length, 0);
});

// ===================== T012: Crypto & JWT Lab =====================

test("UUID v4 generator produces valid RFC 4122 v4 IDs and clamps bulk 1-50", () => {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const single = generateUuidV4();
  assert.match(single, uuidRe);

  const upperNoDash = generateUuidV4({ uppercase: true, hyphens: false });
  assert.match(upperNoDash, /^[0-9A-F]{32}$/);

  assert.equal(generateUuidBatch(0).length, 1);
  assert.equal(generateUuidBatch(999).length, 50);
  const batch = generateUuidBatch(25);
  assert.equal(new Set(batch).size, 25);
});

test("CSPRNG password generator respects length, charsets, ambiguous filter, and entropy", () => {
  const pw = generateSecurePassword({
    length: 24,
    uppercase: true,
    lowercase: true,
    digits: true,
    symbols: true,
    excludeAmbiguous: true,
  });
  assert.equal(pw.ok, true);
  assert.equal(pw.password.length, 24);
  assert.ok(!/[O0Il1|]/.test(pw.password));
  assert.ok(/[A-Z]/.test(pw.password));
  assert.ok(/[a-z]/.test(pw.password));
  assert.ok(/[0-9]/.test(pw.password));
  assert.ok(pw.entropyBits > 100);
  assert.equal(pw.strength, "Very Strong");

  assert.equal(calculatePasswordEntropy(10, 16), 40);
  assert.equal(classifyEntropy(30), "Weak");
  assert.equal(classifyEntropy(50), "Fair");
  assert.equal(classifyEntropy(70), "Strong");

  const none = generateSecurePassword({ uppercase: false, lowercase: false, digits: false, symbols: false });
  assert.equal(none.ok, false);
});

test("SHA-256 and SHA-512 match standard NIST test vectors", async () => {
  const sha256Empty = await hashText("", "SHA-256");
  assert.equal(sha256Empty.hex, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Empty.bits, 256);

  const sha256Abc = await hashText("abc", "SHA-256");
  assert.equal(sha256Abc.hex, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

  const sha512Abc = await hashText("abc", "SHA-512");
  assert.equal(
    sha512Abc.hex,
    "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"
  );
  assert.equal(sha512Abc.bits, 512);
});

function toB64Url(obj) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}

test("JWT decoder handles UTF-8, Bearer prefix, exp/iat/nbf statuses, and never verifies signatures", () => {
  const nowMs = Date.UTC(2026, 11, 30, 6, 0, 0);
  const nowSec = Math.floor(nowMs / 1000);

  const validToken = `Bearer ${toB64Url({ alg: "HS256", typ: "JWT" })}.${toB64Url({
    sub: "u1",
    name: "Asha — Dev",
    iat: nowSec - 600,
    nbf: nowSec - 60,
    exp: nowSec + 3600,
  })}.sig`;

  const res = decodeJwt(validToken, nowMs);
  assert.equal(res.ok, true);
  assert.equal(res.signatureVerified, false);
  assert.match(res.warning, /signature is NOT verified/i);
  assert.equal(res.payload.name, "Asha — Dev");
  assert.equal(res.status, "valid-window");
  assert.equal(res.claims.exp.epochSeconds, nowSec + 3600);
  assert.match(res.claims.exp.relative, /^in /);

  const expiredToken = `${toB64Url({ alg: "RS256" })}.${toB64Url({ exp: nowSec - 120 })}.sig`;
  const expired = decodeJwt(expiredToken, nowMs);
  assert.equal(expired.ok, true);
  assert.equal(expired.status, "expired");
  assert.match(expired.claims.exp.relative, /ago$/);

  const futureToken = `${toB64Url({ alg: "none" })}.${toB64Url({ nbf: nowSec + 120, exp: nowSec + 3600 })}.`;
  const future = decodeJwt(futureToken, nowMs);
  assert.equal(future.ok, true);
  assert.equal(future.status, "not-yet-valid");
  assert.equal(future.signaturePresent, false);

  const malformed = decodeJwt("only.two");
  assert.equal(malformed.ok, false);
  assert.equal(malformed.signatureVerified, false);

  assert.equal(base64UrlDecodeToString(Buffer.from("hello ✓", "utf8").toString("base64url")), "hello ✓");
});
