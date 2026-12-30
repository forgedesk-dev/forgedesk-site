import test from "node:test";
import assert from "node:assert/strict";

import {
  LARGE_PAYLOAD_THRESHOLD,
  MAX_HIGHLIGHT_CHARS,
  highlightJsonToHtml,
  diagnoseJsonIssues,
  repairJson,
  inspectJsonSafety,
  buildJsonPath,
  parseJsonPath,
  queryJsonPath,
  diffJsonStrings,
  jsonToTypeScript,
  jsonStringToTypeScript,
  jsonToZod,
  jsonStringToZod,
  jsonToJsonSchema,
  jsonStringToJsonSchema,
} from "../site/tools/json-formatter/tool.js";

import {
  CSV_PRESETS,
  detectDelimiter,
  parseCsv,
  normalizeHeaderCase,
  cleanCsv,
  splitCsvByColumn,
  computeColumnStats,
  sortTableRows,
  filterTableRows,
  csvToJson,
  csvToTsv,
  csvToSql,
  csvToMarkdownTable,
} from "../site/tools/csv-converter/tool.js";

import {
  ALLOWED_FLAGS,
  COMMON_PATTERNS,
  detectReDoS,
  normalizeFlags,
  runRegexTest,
  buildHighlightedHtml,
  runRegexReplace,
  explainRegex,
  runAssertions,
  generateRegexSnippet,
  buildRegexReport,
} from "../site/tools/regex-tester/tool.js";

// =========================================================================
// 1. JSON / TS Studio
// =========================================================================

test("JSON syntax highlighter escapes XSS and respects large-payload guard", () => {
  const xss = '{"msg":"<script>x=1</script> & \'quoted\'","ok":true,"n":42,"z":null}';
  const hl = highlightJsonToHtml(xss, { errorLine: 1 });
  assert.equal(hl.truncated, false);
  assert.ok(!hl.html.includes("<script>"));
  assert.ok(hl.html.includes("&lt;script&gt;"));
  assert.ok(hl.html.includes("syn-key"));
  assert.ok(hl.html.includes("syn-str"));
  assert.ok(hl.html.includes("syn-bool"));
  assert.ok(hl.html.includes("syn-num"));
  assert.ok(hl.html.includes("syn-null"));
  assert.ok(hl.html.includes("fd-err-line"));

  const huge = "x".repeat(MAX_HIGHLIGHT_CHARS + 50);
  const guarded = highlightJsonToHtml(huge);
  assert.equal(guarded.truncated, true);
  assert.equal(guarded.html.length, huge.length);

  const safety = inspectJsonSafety("a".repeat(LARGE_PAYLOAD_THRESHOLD + 10));
  assert.equal(safety.isLarge, true);
  assert.equal(safety.highlightDisabled, true);
});

test("JSON smart diagnostics and Auto-Repair preserve valid string URLs and quotes", () => {
  const broken = [
    "\uFEFF// top comment",
    "{",
    "  service: 'api',",
    '  url: "https://example.com/a,}", // trailing comment',
    "  /* block comment */",
    "  flag: True,",
    "  off: False,",
    "  empty: None,",
    "  undef: undefined,",
    "  quote: 'it\\'s \"fine\"',",
    "  arr: [1, 2, 3,],",
    "  smart: \u201chello 🚀\u201d,",
    "}",
  ].join("\n");

  const diag = diagnoseJsonIssues(broken);
  assert.equal(diag.validAsIs, false);
  assert.equal(diag.hasRepairable, true);
  assert.ok(diag.issues.length >= 6);

  const repaired = repairJson(broken, 2);
  assert.equal(repaired.ok, true, repaired.error?.message || "Repair failed");
  assert.equal(repaired.value.service, "api");
  assert.equal(repaired.value.url, "https://example.com/a,}");
  assert.equal(repaired.value.flag, true);
  assert.equal(repaired.value.off, false);
  assert.equal(repaired.value.empty, null);
  assert.equal(repaired.value.undef, null);
  assert.equal(repaired.value.quote, 'it\'s "fine"');
  assert.deepEqual(repaired.value.arr, [1, 2, 3]);
  assert.equal(repaired.value.smart, "hello 🚀");
  assert.ok(repaired.changes.length >= 6);
});

test("JSONPath parser and query runner handle dot, bracket, negative index, slice, wildcard, and recursive descent", () => {
  const doc = {
    owner: { name: "Asha 🚀" },
    "x-region": "ap-south-1",
    endpoints: [
      { path: "/health", auth: false },
      { path: "/invoices", auth: true },
      { path: "/pdf", auth: true },
    ],
  };

  assert.equal(buildJsonPath(["endpoints", 0, "path"]), "$.endpoints[0].path");
  assert.equal(buildJsonPath(["x-region"]), '$["x-region"]');

  assert.deepEqual(queryJsonPath(doc, "$.owner.name").values, ["Asha 🚀"]);
  assert.deepEqual(queryJsonPath(doc, '$["x-region"]').values, ["ap-south-1"]);
  assert.deepEqual(queryJsonPath(doc, "$.endpoints[*].path").values, ["/health", "/invoices", "/pdf"]);
  assert.deepEqual(queryJsonPath(doc, "$.endpoints[-1].path").values, ["/pdf"]);
  assert.deepEqual(queryJsonPath(doc, "$.endpoints[0:2].path").values, ["/health", "/invoices"]);
  assert.equal(queryJsonPath(doc, "$.endpoints[0:2]").matches.length, 2);
  assert.deepEqual(queryJsonPath(doc, "$..auth").values, [false, true, true]);
  assert.deepEqual(queryJsonPath(doc, "endpoints[1].path").values, ["/invoices"]);

  const bad = parseJsonPath("$.endpoints[unclosed");
  assert.equal(bad.ok, false);
  assert.match(bad.error, /unclosed/i);
});

test("TypeScript generator options: type alias, readonly, strictNull false, optionalAll", () => {
  const data = { id: 1, title: "Demo", bio: null, tags: ["a", "b"] };
  const ts = jsonToTypeScript(data, "Profile", {
    style: "type",
    readonly: true,
    strictNull: false,
    optionalAll: true,
  });
  assert.match(ts, /export type Profile = \{/);
  assert.match(ts, /readonly id\?: number;/);
  assert.match(ts, /readonly bio\?: unknown;/);
  assert.match(ts, /readonly tags\?: readonly string\[\];/);

  const errRes = jsonStringToTypeScript("{bad", "X");
  assert.equal(errRes.ok, false);
});

test("Zod schema generator handles nested objects, arrays of mixed shapes, nullables, and quoted keys", () => {
  const payload = {
    id: 1,
    "x-env": "prod",
    note: null,
    user: { name: "Dev", score: 99.5 },
    items: [
      { sku: "A1", qty: 2 },
      { sku: "B2", qty: 1, coupon: "SAVE10" },
    ],
  };
  const code = jsonToZod(payload, "OrderPayload");
  assert.match(code, /import \{ z \} from "zod";/);
  assert.match(code, /export const UserSchema = z\.object\(/);
  assert.match(code, /"x-env": z\.string\(\),/);
  assert.match(code, /note: z\.null\(\),/);
  assert.match(code, /coupon: z\.string\(\)\.optional\(\),/);
  assert.match(code, /export type OrderPayload = z\.infer<typeof OrderPayloadSchema>;/);

  // Declaration order: nested UserSchema appears before OrderPayloadSchema
  assert.ok(code.indexOf("UserSchema") < code.indexOf("export const OrderPayloadSchema"));

  assert.equal(jsonStringToZod("{oops", "Bad").ok, false);
});

test("JSON Schema Draft 2020-12 distinguishes integer/number, required keys, and unions", () => {
  const payload = {
    count: 5,
    price: 19.99,
    items: [
      { id: 1, label: "a" },
      { id: 2, label: null, extra: true },
    ],
  };
  const { schema, json } = jsonToJsonSchema(payload, "Catalog");
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.title, "Catalog");
  assert.equal(schema.properties.count.type, "integer");
  assert.equal(schema.properties.price.type, "number");
  assert.deepEqual(schema.properties.items.items.properties.label.type, ["string", "null"]);
  assert.deepEqual(schema.properties.items.items.required, ["id", "label"]);
  assert.ok(JSON.parse(json).properties.count.type === "integer");

  assert.equal(jsonStringToJsonSchema("", "Empty").ok, false);
});

test("JSON diff handles Unicode keys, XSS strings, and nested arrays", () => {
  const res = diffJsonStrings(
    JSON.stringify({ "🚀": 1, html: "<b>old</b>", arr: [1, 2] }),
    JSON.stringify({ "🚀": 2, html: "<script>new</script>", arr: [1, 2, 3] })
  );
  assert.equal(res.ok, true);
  assert.equal(res.diff.summary.changed, 2);
  assert.equal(res.diff.summary.added, 1);
});

// =========================================================================
// 2. CSV Studio
// =========================================================================

test("CSV delimiter auto-detector identifies comma, semicolon, tab, and pipe accurately", () => {
  assert.equal(detectDelimiter("a,b,c\n1,2,3\n4,5,6").delimiter, ",");
  assert.equal(detectDelimiter("a;b;c\n1;2;3\n4;5;6").delimiter, ";");
  assert.equal(detectDelimiter("a\tb\tc\n1\t2\t3\n4\t5\t6").delimiter, "\t");
  assert.equal(detectDelimiter("a|b|c\n1|2|3\n4|5|6").delimiter, "|");
  // Commas inside quotes must not fool semicolon detection
  assert.equal(detectDelimiter('name;note\n"Acme, Inc., LLC";ok\n"Beta, Co.";ok').delimiter, ";");
  assert.ok(CSV_PRESETS.length >= 4);
});

test("CSV parser reports exact line and column for unclosed quotes", () => {
  const bad = 'id,name,note\n1,"ok","starts here\nand keeps going';
  const res = parseCsv(bad);
  assert.equal(res.ok, false);
  assert.equal(res.errorLine, 2);
  assert.equal(res.errorColumn, 8);
  assert.match(res.error, /line 2, column 8/i);
});

test("CSV header normalization, collapse spaces, and key-column deduplication", () => {
  assert.equal(normalizeHeaderCase("Order ID", "snake_case"), "order_id");
  assert.equal(normalizeHeaderCase("first-name", "camelCase"), "firstName");
  assert.equal(normalizeHeaderCase("user_email_addr", "Title Case"), "User Email Addr");
  assert.equal(normalizeHeaderCase("Keep Me", "original"), "Keep Me");

  const dirty = [
    " User ID , Full Name , Role ",
    "  ,  ,  ",
    "U1, Asha   Nair , Lead",
    "u1, Asha Nair Alt , Dev",
    "U2, Ben Carter , QA",
  ].join("\n");

  const cleaned = cleanCsv(dirty, {
    trimWhitespace: true,
    collapseSpaces: true,
    dropEmptyRows: true,
    dedupeRows: true,
    dedupeByColumn: "User ID",
    caseInsensitiveDedupe: true,
    headerCase: "snake_case",
  });
  assert.equal(cleaned.ok, true);
  assert.equal(cleaned.stats.outputRows, 2);
  assert.equal(cleaned.stats.emptyRemoved, 1);
  assert.equal(cleaned.stats.duplicatesRemoved, 1);
  assert.ok(cleaned.stats.spacesCollapsed >= 1);
  assert.equal(cleaned.stats.headersRenamed, 3);
  assert.deepEqual(cleaned.rows[0], ["user_id", "full_name", "role"]);
  assert.equal(cleaned.rows[1][1], "Asha Nair");
});

test("CSV column statistics, numeric sort, and row filter", () => {
  const csv = "item,price,region\nA,100,EU\nB,20,NA\nC,5,EU\nD,,APAC\nE,20,EU";
  const parsed = parseCsv(csv);
  const stats = computeColumnStats(parsed.rows, { hasHeader: true });
  const priceStat = stats[1];
  assert.equal(priceStat.name, "price");
  assert.equal(priceStat.isNumeric, true);
  assert.equal(priceStat.nonEmpty, 4);
  assert.equal(priceStat.empty, 1);
  assert.equal(priceStat.uniqueCount, 3);
  assert.equal(priceStat.sum, 145);
  assert.equal(priceStat.avg, 36.25);
  assert.equal(priceStat.min, 5);
  assert.equal(priceStat.max, 100);

  const dataRows = parsed.rows.slice(1);
  const asc = sortTableRows(dataRows, 1, "asc");
  assert.deepEqual(asc.map((r) => r[0]), ["C", "B", "E", "A", "D"]); // Empty row D stays last!
  const desc = sortTableRows(dataRows, 1, "desc");
  assert.deepEqual(desc.map((r) => r[0]), ["A", "B", "E", "C", "D"]);

  const filtered = filterTableRows(dataRows, "eu", [2]);
  assert.equal(filtered.length, 3);
  assert.equal(filterTableRows(dataRows, "eu", [0]).length, 0);
});

test("CSV split-by-column groups rows safely including empty values and special chars", () => {
  const csv = 'id,region,note\n1,"APAC / South",a\n2,"EU",b\n3,"APAC / South",c\n4,"",d';
  const res = splitCsvByColumn(csv, "region", { baseName: "orders", includeHeader: true });
  assert.equal(res.ok, true);
  assert.equal(res.columnName, "region");
  assert.equal(res.totalDataRows, 4);
  assert.equal(res.chunks.length, 3);
  assert.equal(res.chunks[0].rowCount, 2);
  assert.equal(res.chunks[0].filename, "orders_apac_south.csv");
  assert.match(res.chunks[0].csv, /^id,region,note\n1,/);
  assert.equal(res.chunks[2].key, "(empty)");
});

test("CSV exports: keyed JSON, TSV, aligned Markdown, and SQL injection-safe INSERT", () => {
  const csv = "id,name,zip,amount,active,note\n1,O'Brien,00712,42.5,true,\n2,\"Robert'); DROP TABLE users;--\",12345,0,false,null";

  const keyed = csvToJson(csv, { mode: "keyed", keyColumn: "id", parseTypes: true });
  assert.equal(keyed.ok, true);
  assert.equal(keyed.data["1"].name, "O'Brien");
  assert.equal(keyed.data["1"].amount, 42.5);

  const tsv = csvToTsv(csv);
  assert.equal(tsv.ok, true);
  assert.ok(tsv.tsv.includes("\tO'Brien\t"));

  const md = csvToMarkdownTable(csv, { alignments: ["right", "left", "center", "right", "center", "left"] });
  assert.equal(md.ok, true);
  assert.match(md.markdown, /\| ---: \| :--- \| :---: \| ---: \| :---: \| :--- \|/);

  const pgSql = csvToSql(csv, { tableName: "users; DROP TABLE x", dialect: "standard", batchInsert: false, inferTypes: true });
  assert.equal(pgSql.ok, true);
  assert.equal(pgSql.rowCount, 2);
  assert.match(pgSql.sql, /INSERT INTO "users_DROP_TABLE_x"/);
  assert.ok(pgSql.sql.includes("'O''Brien'"));
  assert.ok(pgSql.sql.includes("'00712'")); // Leading zero preserved as string!
  assert.ok(pgSql.sql.includes("42.5"));
  assert.ok(pgSql.sql.includes("TRUE"));
  assert.ok(pgSql.sql.includes("NULL"));
  assert.ok(pgSql.sql.includes("'Robert''); DROP TABLE users;--'"));

  const mySql = csvToSql("id,path\n1,C:\\temp\\a'b", { tableName: "files", dialect: "mysql", batchInsert: true });
  assert.equal(mySql.ok, true);
  assert.match(mySql.sql, /INSERT INTO `files` \(`id`, `path`\) VALUES\n  \(1, 'C:\\\\temp\\\\a''b'\);/);
});

// =========================================================================
// 3. Regex Lab
// =========================================================================

test("Regex flags support ES2022 d flag and indices extraction", () => {
  assert.ok(ALLOWED_FLAGS.includes("d"));
  assert.deepEqual(normalizeFlags("dgid"), { normalized: "gid", invalid: [] });
  const res = runRegexTest("(?<word>\\w+)", "gd", "hi dev");
  assert.equal(res.ok, true);
  assert.equal(res.matches.length, 2);
  assert.deepEqual(res.matches[0].indices[0], [0, 2]);
  assert.deepEqual(res.matches[1].indices[1], [3, 6]);
});

test("ReDoS guard blocks catastrophic patterns and allows all 18 presets safely", () => {
  for (const evil of ["(a+)+", "(.*)*", "(\\w+)+", "(a+b?)+", "(a|a)+", "(ab|a)+", "([a-z]+){2,}", "((a*))*"]) {
    const check = detectReDoS(evil);
    assert.equal(check.risk, "high", `Expected high ReDoS risk for ${evil}`);
    assert.equal(check.safe, false);
    const blocked = runRegexTest(evil, "g", "aaaaaaaaaaaaaaaaaaaaaaaaa!");
    assert.equal(blocked.ok, false);
    assert.equal(blocked.unsafe, true);
  }

  // Adjacent wildcards warn medium
  assert.equal(detectReDoS(".*.*").risk, "medium");

  // All 18+ presets MUST pass safety guard cleanly!
  assert.ok(COMMON_PATTERNS.length >= 15);
  for (const preset of COMMON_PATTERNS) {
    const check = detectReDoS(preset.pattern);
    assert.equal(check.safe, true, `Preset "${preset.id}" triggered false-positive ReDoS: ${JSON.stringify(check.warnings)}`);
    const res = runRegexTest(preset.pattern, preset.flags, preset.sample);
    assert.equal(res.ok, true, `Preset "${preset.id}" failed to run: ${res.error}`);
  }
});

test("Regex plain-English explainer handles anchors, classes, groups, lookarounds, quantifiers, and Unicode", () => {
  const rows = explainRegex("^(?<yr>\\d{4})-(?:0[1-9]|1[0-2])(?<=\\d)[a-z]+?\\p{L}$");
  assert.ok(rows.length >= 10);
  assert.equal(rows[0].token, "^");
  assert.equal(rows[0].kind, "Anchor");
  assert.ok(rows.some((r) => r.token === "(?<yr>" && r.explanation.includes('named capturing group #1 "yr"')));
  assert.ok(rows.some((r) => r.token === "\\d" && r.explanation.includes("digit")));
  assert.ok(rows.some((r) => r.token === "{4}" && r.explanation.includes("Exactly 4")));
  assert.ok(rows.some((r) => r.token === "(?:" && r.explanation.includes("non-capturing")));
  assert.ok(rows.some((r) => r.token === "(?<=" && r.explanation.includes("lookbehind")));
  assert.ok(rows.some((r) => r.token === "+?" && r.explanation.includes("lazy")));
  assert.ok(rows.some((r) => r.token === "\\p{L}" && r.kind === "Unicode"));
});

test("Regex assertion suite scores Should Match / Should NOT Match and guards ReDoS", () => {
  const iso = COMMON_PATTERNS.find((p) => p.id === "iso-date");
  const res = runAssertions(iso.pattern, iso.flags, [
    { id: "1", text: "2026-12-30", expected: "match", mode: "full" },
    { id: "2", text: "2026-13-01", expected: "no_match", mode: "full" },
    { id: "3", text: "due 2026-05-01!", expected: "match", mode: "any" },
    { id: "4", text: "due 2026-05-01!", expected: "no_match", mode: "full" },
  ]);
  assert.equal(res.ok, true);
  assert.equal(res.total, 4);
  assert.equal(res.passed, 4);
  assert.equal(res.failed, 0);
  assert.equal(res.scorePct, 100);

  const blocked = runAssertions("(a+)+", "g", [{ id: "x", text: "aaa!", expected: "match" }]);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.unsafe, true);
});

test("Regex code snippet generator outputs JS, Python, and Go (including RE2 warning)", () => {
  const js = generateRegexSnippet("\\d{4}-\\d{2}", "gi", "js", { sampleText: "2026-12", replacement: "$&!" });
  assert.equal(js.ext, "js");
  assert.match(js.code, /const regex = \/\\d\{4\}-\\d\{2\}\/gi;/);
  assert.match(js.code, /matchAll/);

  // Slashes inside pattern safely use new RegExp(...)
  const jsSlash = generateRegexSnippet("https?:\\/\\/example\\.com", "gi", "js");
  assert.match(jsSlash.code, /new RegExp\(/);

  const py = generateRegexSnippet("(?<y>\\d{4})", "gim", "python", { replacement: "$<y>" });
  assert.equal(py.ext, "py");
  assert.match(py.code, /re\.IGNORECASE \| re\.MULTILINE/);
  assert.match(py.code, /pattern\.sub/);

  const goSafe = generateRegexSnippet("\\d+", "g", "go");
  assert.equal(goSafe.ext, "go");
  assert.equal(goSafe.note, null);
  assert.match(goSafe.code, /regexp\.MustCompile\(`\\d\+`\)/);

  const goNamed = generateRegexSnippet("(?<year>\\d{4})", "g", "go");
  assert.equal(goNamed.note, null);
  assert.match(goNamed.code, /\(\?P<year>\\d\{4\}\)/);

  const goWarn = generateRegexSnippet("(?<!foo)bar", "g", "go");
  assert.ok(goWarn.note && /RE2/i.test(goWarn.note));

  // Highlight XSS & Unicode emoji + report export
  const emojiRes = runRegexTest("🚀", "gu", "launch <b>🚀</b> today");
  assert.equal(emojiRes.matches.length, 1);
  const html = buildHighlightedHtml(emojiRes.segments);
  assert.ok(!html.includes("<b>"));
  assert.ok(html.includes("&lt;b&gt;<mark"));

  const report = buildRegexReport("🚀", "gu", "launch 🚀", emojiRes);
  assert.equal(report.tool, "ForgeDesk Regex Lab");
  assert.equal(report.matchCount, 1);
  assert.ok(report.explanation.length >= 1);

  const rep = runRegexReplace("(\\d+)", "g", "x=1 y=2", "[$1]");
  assert.equal(rep.output, "x=[1] y=[2]");
});
