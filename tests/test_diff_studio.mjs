import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_EXTENSIONS,
  DEFAULT_OPTIONS,
  EXAMPLES,
  MAX_COMPARE_CHARS,
  MAX_FILE_BYTES,
  buildHtmlReport,
  buildHunks,
  buildJsonReport,
  computeLineDiff,
  describeOptions,
  diffLineTokens,
  escapeHtml,
  formatBytes,
  formatSummaryText,
  formatUnifiedDiff,
  myersDiff,
  normalizeLineForCompare,
  normalizeOptions,
  renderRowLeftHtml,
  renderRowRightHtml,
  renderSideRowHtml,
  renderSideTableHtml,
  splitLines,
  suggestExportBase,
  tokenizeLine,
  validateFile,
} from "../site/tools/diff-studio/tool.js";

/* ------------------------------------------------------------------ */
/* Test helpers                                                        */
/* ------------------------------------------------------------------ */

function lcsLength(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[n][m];
}

function reconstructLeft(rows) {
  return rows.filter((r) => r.left != null).map((r) => r.left);
}

function reconstructRight(rows) {
  return rows.filter((r) => r.right != null).map((r) => r.right);
}

function assertRowInvariants(res) {
  let prevLeft = 0;
  let prevRight = 0;
  for (const row of res.rows) {
    if (row.leftNo != null) {
      assert.ok(row.leftNo > prevLeft, `left numbers must strictly increase (${row.leftNo} after ${prevLeft})`);
      prevLeft = row.leftNo;
    }
    if (row.rightNo != null) {
      assert.ok(row.rightNo > prevRight, `right numbers must strictly increase (${row.rightNo} after ${prevRight})`);
      prevRight = row.rightNo;
    }
    if (row.type === "equal") {
      assert.ok(row.leftNo != null && row.rightNo != null && row.left != null && row.right != null);
    } else if (row.type === "delete") {
      assert.ok(row.leftNo != null && row.rightNo === null && row.left != null && row.right === null);
    } else if (row.type === "insert") {
      assert.ok(row.leftNo === null && row.rightNo != null && row.left === null && row.right != null);
    } else if (row.type === "replace") {
      assert.ok(row.leftNo != null && row.rightNo != null && row.left != null && row.right != null);
      assert.ok(Array.isArray(row.leftParts) && Array.isArray(row.rightParts));
      assert.equal(typeof row.leftHtml, "string");
      assert.equal(typeof row.rightHtml, "string");
    } else {
      assert.fail(`unexpected row type: ${row.type}`);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 1. Constants, line splitting, normalization                         */
/* ------------------------------------------------------------------ */

test("constants match the documented file and option guards", () => {
  assert.equal(MAX_FILE_BYTES, 500 * 1024);
  assert.equal(MAX_COMPARE_CHARS, 5_000_000);
  assert.deepEqual(ALLOWED_EXTENSIONS, ["txt", "md", "json", "js", "ts", "css", "html", "csv", "xml", "yml", "yaml", "py", "sql"]);
  assert.equal(DEFAULT_OPTIONS.trimTrailing, true);
  assert.equal(DEFAULT_OPTIONS.contextLines, 3);
});

test("splitLines handles empty input, trailing newlines, CRLF, CR, and blank lines", () => {
  assert.deepEqual(splitLines(""), []);
  assert.deepEqual(splitLines(null), []);
  assert.deepEqual(splitLines("a"), ["a"]);
  assert.deepEqual(splitLines("a\n"), ["a"]);
  assert.deepEqual(splitLines("a\nb\n"), ["a", "b"]);
  assert.deepEqual(splitLines("a\nb"), ["a", "b"]);
  assert.deepEqual(splitLines("a\r\nb\r\n"), ["a", "b"]);
  assert.deepEqual(splitLines("a\rb\r"), ["a", "b"]);
  assert.deepEqual(splitLines("\n"), [""]);
  assert.deepEqual(splitLines("\n\n"), ["", ""]);
  assert.deepEqual(splitLines("a\n\nb"), ["a", "", "b"]);
  assert.deepEqual(splitLines("a\n\n"), ["a", ""]);
});

test("normalizeOptions clamps context lines and defaults trimTrailing to true", () => {
  assert.deepEqual(normalizeOptions({}), { ignoreWhitespace: false, ignoreCase: false, ignoreBlankLines: false, trimTrailing: true, contextLines: 3 });
  assert.equal(normalizeOptions({ contextLines: 99 }).contextLines, 20);
  assert.equal(normalizeOptions({ contextLines: -5 }).contextLines, 0);
  assert.equal(normalizeOptions({ contextLines: "7" }).contextLines, 7);
  assert.equal(normalizeOptions({ contextLines: "abc" }).contextLines, 3);
  assert.equal(normalizeOptions({ trimTrailing: false }).trimTrailing, false);
  assert.equal(normalizeOptions({ ignoreCase: 1 }).ignoreCase, true);
});

test("normalizeLineForCompare applies trim, whitespace, and case rules", () => {
  assert.equal(normalizeLineForCompare("  Hello   World  ", { trimTrailing: true }), "  Hello   World");
  assert.equal(normalizeLineForCompare("  Hello   World  ", { trimTrailing: true, ignoreWhitespace: true }), "Hello World");
  assert.equal(normalizeLineForCompare("  Hello   World  ", { ignoreWhitespace: true, ignoreCase: true }), "hello world");
  assert.equal(normalizeLineForCompare("Hello", { ignoreCase: true }), "hello");
  assert.equal(normalizeLineForCompare("Hello  ", { trimTrailing: false }), "Hello  ");
});

/* ------------------------------------------------------------------ */
/* 2. Identical / empty / add / delete / replace                       */
/* ------------------------------------------------------------------ */

test("identical inputs produce only equal rows, 100% similarity, and no unified diff", () => {
  const text = "alpha\nbeta\ngamma\n";
  const res = computeLineDiff(text, text);
  assert.equal(res.ok, true);
  assert.equal(res.identical, true);
  assert.equal(res.empty, false);
  assert.equal(res.rows.length, 3);
  assert.ok(res.rows.every((r) => r.type === "equal"));
  assert.deepEqual(res.stats.added, 0);
  assert.deepEqual(res.stats.removed, 0);
  assert.deepEqual(res.stats.changed, 0);
  assert.equal(res.stats.unchanged, 3);
  assert.equal(res.stats.similarity, 100);
  assert.equal(res.hunks.length, 0);
  assert.equal(formatUnifiedDiff(res), "");
  assert.equal(res.meta.algorithm, "trivial");
});

test("both empty inputs report empty + identical with 100% similarity", () => {
  const res = computeLineDiff("", "");
  assert.equal(res.ok, true);
  assert.equal(res.empty, true);
  assert.equal(res.identical, true);
  assert.equal(res.rows.length, 0);
  assert.equal(res.hunks.length, 0);
  assert.equal(res.stats.similarity, 100);
  assert.equal(res.stats.linesOriginal, 0);
  assert.equal(res.stats.linesModified, 0);
  assert.equal(formatUnifiedDiff(res), "");
});

test("empty original vs non-empty modified yields pure inserts with 0% similarity", () => {
  const res = computeLineDiff("", "one\ntwo\nthree\n");
  assert.equal(res.identical, false);
  assert.equal(res.empty, false);
  assert.equal(res.rows.length, 3);
  assert.ok(res.rows.every((r) => r.type === "insert"));
  assert.deepEqual(res.rows.map((r) => r.rightNo), [1, 2, 3]);
  assert.deepEqual(res.rows.map((r) => r.leftNo), [null, null, null]);
  assert.equal(res.stats.added, 3);
  assert.equal(res.stats.removed, 0);
  assert.equal(res.stats.changed, 0);
  assert.equal(res.stats.similarity, 0);
  assert.equal(res.meta.algorithm, "trivial");
  assertRowInvariants(res);
  const unified = formatUnifiedDiff(res, { leftName: "empty.txt", rightName: "new.txt" });
  assert.equal(unified, "--- a/empty.txt\n+++ b/new.txt\n@@ -0,0 +1,3 @@\n+one\n+two\n+three\n");
});

test("non-empty original vs empty modified yields pure deletes with 0% similarity", () => {
  const res = computeLineDiff("one\ntwo\n", "");
  assert.ok(res.rows.every((r) => r.type === "delete"));
  assert.equal(res.stats.removed, 2);
  assert.equal(res.stats.added, 0);
  assert.equal(res.stats.similarity, 0);
  assertRowInvariants(res);
  const unified = formatUnifiedDiff(res);
  assert.equal(unified, "--- a/original\n+++ b/modified\n@@ -1,2 +0,0 @@\n-one\n-two\n");
});

test("detects add, delete, and paired replace rows in one pass", () => {
  const left = "alpha\nbeta\ngamma\ndelta";
  const right = "alpha\nBETA\ngamma\nomega\nepsilon";
  const res = computeLineDiff(left, right);
  assert.equal(res.identical, false);
  assert.deepEqual(res.rows.map((r) => r.type), ["equal", "replace", "equal", "replace", "insert"]);
  assert.equal(res.rows[1].left, "beta");
  assert.equal(res.rows[1].right, "BETA");
  assert.equal(res.rows[3].left, "delta");
  assert.equal(res.rows[3].right, "omega");
  assert.equal(res.rows[4].right, "epsilon");
  assert.equal(res.stats.changed, 2);
  assert.equal(res.stats.added, 1);
  assert.equal(res.stats.removed, 0);
  assert.equal(res.stats.unchanged, 2);
  assertRowInvariants(res);
  assert.deepEqual(reconstructLeft(res.rows), splitLines(left));
  assert.deepEqual(reconstructRight(res.rows), splitLines(right));
});

test("unequal change blocks pair index-wise and leave leftovers as insert/delete", () => {
  const left = "a\nb\nc";
  const right = "a\nx\ny\nz";
  const res = computeLineDiff(left, right);
  assert.deepEqual(res.rows.map((r) => r.type), ["equal", "replace", "replace", "insert"]);
  assert.equal(res.stats.changed, 2);
  assert.equal(res.stats.added, 1);
  assert.equal(res.stats.removed, 0);
  assert.equal(res.rows[3].right, "z");

  const left2 = "a\nb\nc\nd";
  const right2 = "a\nx";
  const res2 = computeLineDiff(left2, right2);
  assert.deepEqual(res2.rows.map((r) => r.type), ["equal", "replace", "delete", "delete"]);
  assert.equal(res2.stats.changed, 1);
  assert.equal(res2.stats.removed, 2);
  assert.equal(res2.stats.added, 0);
  assertRowInvariants(res2);
});

/* ------------------------------------------------------------------ */
/* 3. Myers optimality, fallback guard, CRLF & unicode                 */
/* ------------------------------------------------------------------ */

test("myersDiff returns a shortest edit script matching DP LCS length", () => {
  const cases = [
    [["A", "B", "C", "D"], ["A", "X", "C", "Y", "D"]],
    [["1", "2", "3"], ["4", "5", "6"]],
    [["a", "b", "c", "d", "e"], ["a", "c", "e"]],
    [["x"], ["x", "x", "x"]],
    [["p", "q", "r", "s", "t", "u"], ["t", "u", "v", "w", "p", "q"]],
    [["a", "a", "a", "b"], ["a", "b", "b", "a"]],
  ];
  for (const [a, b] of cases) {
    const ops = myersDiff(a, b, 100);
    assert.ok(ops, "expected an edit script within budget");
    const equalCount = ops.filter((o) => o.op === "equal").length;
    assert.equal(equalCount, lcsLength(a, b), `LCS mismatch for ${a.join("")} vs ${b.join("")}`);
    // Reconstruct both sequences from ops.
    const rebuiltA = [];
    const rebuiltB = [];
    for (const o of ops) {
      if (o.op === "equal") {
        assert.equal(a[o.a], b[o.b]);
        rebuiltA.push(a[o.a]);
        rebuiltB.push(b[o.b]);
      } else if (o.op === "delete") {
        rebuiltA.push(a[o.a]);
      } else {
        rebuiltB.push(b[o.b]);
      }
    }
    assert.deepEqual(rebuiltA, a);
    assert.deepEqual(rebuiltB, b);
  }
});

test("computeLineDiff unchanged count equals optimal LCS for Myers runs", () => {
  const left = "one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\nten";
  const right = "zero\none\nthree\nFOUR\nfive\nsix\nseven\nnine\nten\neleven";
  const res = computeLineDiff(left, right);
  assert.equal(res.meta.algorithm, "myers");
  const expectedLcs = lcsLength(splitLines(left), splitLines(right));
  assert.equal(res.stats.unchanged, expectedLcs);
  assertRowInvariants(res);
});

test("Myers budget overflow falls back to fast block alignment and still preserves content", () => {
  const left = "l1\nl2\nl3\nl4\nl5\nl6\nl7\nl8";
  const right = "r1\nr2\nr3\nr4\nr5\nr6\nr7\nr8";
  const res = computeLineDiff(left, right, {}, { maxD: 2 });
  assert.equal(res.ok, true);
  assert.equal(res.meta.guarded, true);
  assert.equal(res.meta.algorithm, "fallback");
  assert.equal(res.meta.maxD, 2);
  assert.equal(res.rows.length, 8);
  assert.ok(res.rows.every((r) => r.type === "replace"));
  assert.deepEqual(reconstructLeft(res.rows), splitLines(left));
  assert.deepEqual(reconstructRight(res.rows), splitLines(right));
  assert.equal(res.stats.changed, 8);
  assertRowInvariants(res);
});

test("CRLF vs LF and unicode/emoji lines compare cleanly", () => {
  const left = "café ☕\r\n🚀 launch\r\nplain";
  const right = "café ☕\n🚀 launch\nplain";
  const res = computeLineDiff(left, right);
  assert.equal(res.identical, true);
  assert.equal(res.stats.unchanged, 3);

  const changed = computeLineDiff("🚀 launch\ncafé", "🚀 relaunch\ncafé");
  assert.equal(changed.rows[0].type, "replace");
  assert.ok(changed.rows[0].rightHtml.includes("relaunch"));
  assert.ok(changed.rows[0].leftHtml.includes("ds-intra-del"));
});

/* ------------------------------------------------------------------ */
/* 4. Multi-hunk, context lines, unified patch formatting              */
/* ------------------------------------------------------------------ */

function numberedLines(count) {
  return Array.from({ length: count }, (_, i) => `line ${String(i + 1).padStart(2, "0")}`);
}

test("multi-hunk splitting respects the context setting and merges when hunks touch", () => {
  const base = numberedLines(24);
  const left = base.join("\n");
  const right = base.map((l, i) => (i === 2 || i === 20 ? `${l} changed` : l)).join("\n");

  const res3 = computeLineDiff(left, right, { contextLines: 3 });
  assert.equal(res3.hunks.length, 2);
  assert.equal(res3.hunks[0].header, "@@ -1,6 +1,6 @@");
  assert.equal(res3.hunks[0].startRow, 0);
  assert.equal(res3.hunks[0].endRow, 5);
  assert.equal(res3.hunks[0].firstChangeRow, 2);
  assert.equal(res3.hunks[1].header, "@@ -18,7 +18,7 @@");
  assert.equal(res3.hunks[1].startRow, 17);
  assert.equal(res3.hunks[1].endRow, 23);
  assert.equal(res3.hunks[1].firstChangeRow, 20);
  assert.equal(res3.stats.hunks, 2);

  const res10 = computeLineDiff(left, right, { contextLines: 10 });
  assert.equal(res10.hunks.length, 1);
  assert.equal(res10.hunks[0].startRow, 0);
  assert.equal(res10.hunks[0].endRow, 23);
  assert.equal(res10.hunks[0].header, "@@ -1,24 +1,24 @@");

  const res0 = computeLineDiff(left, right, { contextLines: 0 });
  assert.equal(res0.hunks.length, 2);
  assert.equal(res0.hunks[0].header, "@@ -3,1 +3,1 @@");
  assert.equal(res0.hunks[0].startRow, 2);
  assert.equal(res0.hunks[0].endRow, 2);
  assert.equal(res0.hunks[1].header, "@@ -21,1 +21,1 @@");
});

test("unified diff matches the standard header, hunk, and line prefix format exactly", () => {
  const left = "one\ntwo\nthree\nfour\nfive";
  const right = "one\nTWO\nthree\nfour\nfive\nsix";
  const res = computeLineDiff(left, right);
  const expected = [
    "--- a/original.txt",
    "+++ b/modified.txt",
    "@@ -1,5 +1,6 @@",
    " one",
    "-two",
    "+TWO",
    " three",
    " four",
    " five",
    "+six",
    "",
  ].join("\n");
  assert.equal(formatUnifiedDiff(res, { leftName: "original.txt", rightName: "modified.txt" }), expected);
});

test("unified diff emits separate hunks, zero-context headers, and sanitized labels", () => {
  const base = numberedLines(24);
  const left = base.join("\n");
  const right = base.map((l, i) => (i === 2 || i === 20 ? `${l} changed` : l)).join("\n");
  const res = computeLineDiff(left, right, { contextLines: 3 });
  const unified = formatUnifiedDiff(res, { leftName: "old\nname.txt", rightName: "new\tname.txt" });
  const lines = unified.split("\n");
  assert.equal(lines[0], "--- a/old name.txt");
  assert.equal(lines[1], "+++ b/new name.txt");
  assert.equal(lines[2], "@@ -1,6 +1,6 @@");
  assert.ok(unified.includes("@@ -18,7 +18,7 @@"));
  assert.ok(unified.includes("-line 03\n+line 03 changed"));
  assert.equal(unified.endsWith("\n"), true);

  // Zero-context insertion at the very top uses -0,0.
  const topInsert = computeLineDiff("A\nB", "X\nA\nB", { contextLines: 0 });
  assert.equal(formatUnifiedDiff(topInsert), "--- a/original\n+++ b/modified\n@@ -0,0 +1,1 @@\n+X\n");

  // Identical rows always format to an empty string.
  assert.equal(formatUnifiedDiff(computeLineDiff("same\nsame", "same\nsame")), "");
  // Row arrays are accepted directly too.
  assert.equal(formatUnifiedDiff([{ type: "equal", leftNo: 1, rightNo: 1, left: "a", right: "a" }]), "");
});

test("buildHunks returns an empty list for identical rows and clamps context", () => {
  const identical = computeLineDiff("a\nb", "a\nb").rows;
  assert.deepEqual(buildHunks(identical, 3), []);
  const res = computeLineDiff("a\nb\nc", "a\nX\nc");
  assert.equal(buildHunks(res.rows, 999)[0].startRow, 0);
  assert.equal(buildHunks(res.rows, -2)[0].header, "@@ -2,1 +2,1 @@");
});

/* ------------------------------------------------------------------ */
/* 5. Ignore options                                                   */
/* ------------------------------------------------------------------ */

test("ignoreWhitespace collapses runs of spaces and ignores leading/trailing gaps", () => {
  const same = computeLineDiff("const x = 1;", "const   x   =   1;", { ignoreWhitespace: true });
  assert.equal(same.identical, true);
  assert.equal(same.stats.unchanged, 1);
  assert.equal(same.rows[0].type, "equal");

  const diff = computeLineDiff("const x = 1;", "const   x   =   2;", { ignoreWhitespace: true });
  assert.equal(diff.identical, false);
  assert.equal(diff.rows[0].type, "replace");

  const tabs = computeLineDiff("a\tb", "a  b", { ignoreWhitespace: true });
  assert.equal(tabs.identical, true);
});

test("ignoreCase compares lines case-insensitively without altering displayed text", () => {
  const same = computeLineDiff("Hello World\nSELECT * FROM users;", "hello world\nselect * from users;", { ignoreCase: true });
  assert.equal(same.identical, true);
  assert.equal(same.rows[0].left, "Hello World");
  assert.equal(same.rows[0].right, "hello world");

  const diff = computeLineDiff("Hello", "hello world", { ignoreCase: true });
  assert.equal(diff.identical, false);
  assert.equal(diff.rows[0].type, "replace");
});

test("ignoreBlankLines drops whitespace-only lines and reports effective vs raw counts", () => {
  const res = computeLineDiff("a\n\nb\n   \nc", "a\nb\nc", { ignoreBlankLines: true });
  assert.equal(res.identical, true);
  assert.equal(res.stats.linesOriginal, 5);
  assert.equal(res.stats.linesModified, 3);
  assert.equal(res.stats.effectiveOriginal, 3);
  assert.equal(res.stats.effectiveModified, 3);
  assert.equal(res.stats.ignoredBlankOriginal, 2);
  assert.equal(res.stats.ignoredBlankModified, 0);
  assert.equal(res.rows.length, 3);
  assert.deepEqual(res.rows.map((r) => r.leftNo), [1, 3, 5]);
  assert.deepEqual(res.rows.map((r) => r.rightNo), [1, 2, 3]);

  const notIgnored = computeLineDiff("a\n\nb", "a\nb");
  assert.equal(notIgnored.identical, false);
  assert.equal(notIgnored.stats.removed, 1);
});

test("trimTrailing ignores trailing spaces by default and can be turned off", () => {
  const same = computeLineDiff("alpha   \nbeta\t", "alpha\nbeta");
  assert.equal(same.identical, true);

  const strict = computeLineDiff("alpha   \nbeta", "alpha\nbeta", { trimTrailing: false });
  assert.equal(strict.identical, false);
  assert.equal(strict.stats.changed, 1);
  assert.equal(strict.rows[0].type, "replace");
});

test("combined ignore rules make noisy reformatting compare identical", () => {
  const left = "  Foo   Bar  \n\n  BAZ qux  ";
  const right = "foo bar\nbaz   QUX";
  const res = computeLineDiff(left, right, { ignoreWhitespace: true, ignoreCase: true, ignoreBlankLines: true });
  assert.equal(res.identical, true);
  assert.equal(res.stats.unchanged, 2);
  assert.equal(res.stats.similarity, 100);
});

/* ------------------------------------------------------------------ */
/* 6. Intra-line token segmentation                                    */
/* ------------------------------------------------------------------ */

test("tokenizeLine splits words, whitespace runs, punctuation, and unicode", () => {
  assert.deepEqual(tokenizeLine("a + b"), ["a", " ", "+", " ", "b"]);
  assert.deepEqual(tokenizeLine("foo_bar(1, 2)"), ["foo_bar", "(", "1", ",", " ", "2", ")"]);
  assert.deepEqual(tokenizeLine(""), []);
  assert.deepEqual(tokenizeLine("café 🚀"), ["café", " ", "🚀"]);
});

test("diffLineTokens highlights only the appended tokens on the modified side", () => {
  const a = "const total = price * qty;";
  const b = "const total = price * qty + tax;";
  const res = diffLineTokens(a, b, {});
  assert.equal(res.leftParts.some((p) => p.changed), false);
  assert.equal(res.leftParts.map((p) => p.text).join(""), a);
  assert.equal(res.rightParts.map((p) => p.text).join(""), b);
  const changedText = res.rightParts.filter((p) => p.changed).map((p) => p.text).join("");
  // The trailing ";" is matched with the original terminator, so only " + tax" is new.
  assert.equal(changedText, " + tax");
  assert.ok(res.similarity > 0.8 && res.similarity < 0.9);
  assert.equal(res.tokensLeft, 12);
  assert.equal(res.tokensRight, 16);
  assert.equal(res.matchedTokens, 12);
});

test("diffLineTokens marks changed words on both sides for word substitutions", () => {
  const res = diffLineTokens("delivery takes 3 to 5 days", "delivery takes 2 to 4 days", {});
  const leftChanged = res.leftParts.filter((p) => p.changed).map((p) => p.text).join("");
  const rightChanged = res.rightParts.filter((p) => p.changed).map((p) => p.text).join("");
  assert.equal(leftChanged, "35");
  assert.equal(rightChanged, "24");
  assert.equal(res.leftParts.map((p) => p.text).join(""), "delivery takes 3 to 5 days");
  assert.equal(res.rightParts.map((p) => p.text).join(""), "delivery takes 2 to 4 days");
});

test("diffLineTokens respects ignoreCase, ignoreWhitespace, and empty lines", () => {
  const ci = diffLineTokens("Hello World", "hello world", { ignoreCase: true });
  assert.equal(ci.leftParts.some((p) => p.changed), false);
  assert.equal(ci.rightParts.some((p) => p.changed), false);
  assert.equal(ci.similarity, 1);

  const ws = diffLineTokens("foo   bar", "foo bar", { ignoreWhitespace: true });
  assert.equal(ws.leftParts.some((p) => p.changed), false);
  assert.equal(ws.similarity, 1);

  const empty = diffLineTokens("", "x", {});
  assert.deepEqual(empty.leftParts, []);
  assert.deepEqual(empty.rightParts, [{ text: "x", changed: true }]);
  assert.equal(empty.similarity, 0);

  const bothEmpty = diffLineTokens("", "", {});
  assert.equal(bothEmpty.similarity, 1);
  assert.deepEqual(bothEmpty.leftParts, []);
});

test("diffLineTokens trims trailing whitespace tokens when trimTrailing is on", () => {
  const trimmed = diffLineTokens("value  ", "value", {});
  assert.equal(trimmed.leftParts.some((p) => p.changed), false);
  assert.equal(trimmed.similarity, 1);
  const kept = diffLineTokens("value  ", "value", { trimTrailing: false });
  assert.equal(kept.leftParts.some((p) => p.changed), true);
});

test("diffLineTokens respects the maxCells guard and still keeps prefix/suffix matches", () => {
  const res = diffLineTokens("a b c d e", "a x c y e", {}, { maxCells: 1 });
  assert.equal(res.leftParts.map((p) => p.text).join(""), "a b c d e");
  assert.equal(res.rightParts.map((p) => p.text).join(""), "a x c y e");
  // Prefix "a " and suffix " e" stay unchanged; the middle is marked changed.
  assert.equal(res.leftParts[0].changed, false);
  assert.equal(res.leftParts[0].text, "a ");
  assert.equal(res.leftParts[res.leftParts.length - 1].changed, false);
  assert.equal(res.leftParts[res.leftParts.length - 1].text, " e");
  assert.equal(res.matchedTokens, 4);
  assert.ok(res.similarity > 0 && res.similarity < 0.5);
});

/* ------------------------------------------------------------------ */
/* 7. Aligned side-by-side rows & HTML row rendering                   */
/* ------------------------------------------------------------------ */

test("side-by-side rows align line numbers and filler cells for delete/insert rows", () => {
  const res = computeLineDiff("a\nb\nc\nd\ne\nf", "a\nX\ne\nf\nY\nZ");
  assertRowInvariants(res);
  assert.deepEqual(res.rows.map((r) => r.type), ["equal", "replace", "delete", "delete", "equal", "equal", "insert", "insert"]);
  const deleteRow = res.rows.find((r) => r.type === "delete");
  const insertRow = res.rows.find((r) => r.type === "insert");
  assert.ok(deleteRow, "expected at least one delete row");
  assert.ok(insertRow, "expected at least one insert row");

  const delHtml = renderSideRowHtml(deleteRow, { rowIndex: 3 });
  assert.ok(delHtml.includes('data-row="3"'));
  assert.equal((delHtml.match(/ds-fill/g) || []).length, 3);
  assert.ok(delHtml.includes("ds-row-delete"));
  assert.ok(delHtml.includes(">−</td>"));

  const insHtml = renderSideRowHtml(insertRow, { hunkIndex: 1 });
  assert.ok(insHtml.includes('data-hunk="1"'));
  assert.equal((insHtml.match(/ds-fill/g) || []).length, 3);
  assert.ok(insHtml.includes("ds-row-insert"));
  assert.ok(insHtml.includes(">+</td>"));

  const eqHtml = renderSideRowHtml(res.rows[0]);
  assert.equal((eqHtml.match(/ds-fill/g) || []).length, 0);
  assert.ok(eqHtml.includes("ds-row-equal"));
});

test("side-by-side row numbers cover every effective line exactly once", () => {
  const left = Array.from({ length: 40 }, (_, i) => `row ${i + 1}`).join("\n");
  const rightArr = [];
  for (let i = 1; i <= 45; i++) {
    if (i % 7 === 0) continue;
    rightArr.push(i % 5 === 0 ? `row ${i} edited` : `row ${i}`);
  }
  const right = rightArr.join("\n");
  const res = computeLineDiff(left, right);
  assertRowInvariants(res);
  const leftNos = res.rows.filter((r) => r.leftNo != null).map((r) => r.leftNo);
  const rightNos = res.rows.filter((r) => r.rightNo != null).map((r) => r.rightNo);
  assert.deepEqual(leftNos, Array.from({ length: 40 }, (_, i) => i + 1));
  assert.deepEqual(rightNos, Array.from({ length: rightArr.length }, (_, i) => i + 1));
  assert.equal(reconstructLeft(res.rows).length, 40);
  assert.equal(reconstructRight(res.rows).length, rightArr.length);
  assert.equal(res.stats.unchanged + res.stats.changed + res.stats.added, rightArr.length);
  assert.equal(res.stats.unchanged + res.stats.changed + res.stats.removed, 40);
});

/* ------------------------------------------------------------------ */
/* 8. Similarity bounds & stats                                        */
/* ------------------------------------------------------------------ */

test("similarity stays within 0..100 and matches the documented formula", () => {
  assert.equal(computeLineDiff("abc", "abc").stats.similarity, 100);
  assert.equal(computeLineDiff("abc", "xyz").stats.similarity, 0);
  assert.equal(computeLineDiff("", "abc").stats.similarity, 0);
  assert.equal(computeLineDiff("", "").stats.similarity, 100);
  // 4 of 5 tokens shared on a single replace pair -> 80%.
  assert.equal(computeLineDiff("alpha beta gamma", "alpha beta delta").stats.similarity, 80);
  // One unchanged line + one fully replaced line -> 2*1 / 4 = 50%.
  assert.equal(computeLineDiff("keep\nabc", "keep\nxyz").stats.similarity, 50);

  const inputs = [
    ["a\nb\nc\nd", "a\nB\nc\nd\ne"],
    ["x", "x\ny\nz"],
    ["one two three", "one four three"],
    ["", "a\nb"],
  ];
  for (const [l, r] of inputs) {
    const s = computeLineDiff(l, r).stats.similarity;
    assert.ok(s >= 0 && s <= 100, `similarity out of bounds: ${s}`);
    assert.equal(s, Math.round(s * 10) / 10);
  }
});

test("stats line counts distinguish raw lines from effective lines", () => {
  const res = computeLineDiff("a\n\nb\n", "a\nb\n\nc\n", { ignoreBlankLines: true });
  assert.equal(res.stats.linesOriginal, 3);
  assert.equal(res.stats.linesModified, 4);
  assert.equal(res.stats.effectiveOriginal, 2);
  assert.equal(res.stats.effectiveModified, 3);
  assert.equal(res.stats.unchanged, 2);
  assert.equal(res.stats.added, 1);
  assert.equal(res.stats.changed, 0);
  assert.equal(res.stats.removed, 0);
  assert.equal(res.stats.hunks, 1);
});

/* ------------------------------------------------------------------ */
/* 9. XSS escaping & report safety                                     */
/* ------------------------------------------------------------------ */

const EVIL_LEFT = [
  "<script>globalThis.pwned = 1</script>",
  '<img src=x onerror="globalThis.pwned=2">',
  "</td></tr></table><svg onload=globalThis.pwned=3>",
  '"quoted" & \'single\' < >',
  "plain line",
].join("\n");
const EVIL_RIGHT = [
  "<script>globalThis.pwned = 9</script>",
  '<img src=y onerror="globalThis.pwned=8">',
  "<b>bold</b> & \"quoted\" <em>tag</em>",
  "another plain line",
  "</style></head><body onload=globalThis.pwned=7>",
].join("\n");
const EVIL_LEFT_NAME = 'evil" onmouseover="globalThis.pwned=4.html';
const EVIL_RIGHT_NAME = "</title><script>globalThis.pwned=5</script>.js";

test("escapeHtml escapes all five HTML-significant characters", () => {
  assert.equal(escapeHtml(`<a href="x" data-y='z'>&</a>`), "&lt;a href=&quot;x&quot; data-y=&#39;z&#39;&gt;&amp;&lt;/a&gt;");
  assert.equal(escapeHtml(null), "");
});

test("row renderers and side tables never emit raw user HTML", () => {
  const res = computeLineDiff(EVIL_LEFT, EVIL_RIGHT);
  assert.equal(res.ok, true);
  for (const row of res.rows) {
    const leftHtml = renderRowLeftHtml(row);
    const rightHtml = renderRowRightHtml(row);
    for (const html of [leftHtml, rightHtml]) {
      assert.equal(/<script/i.test(html), false, "raw script tag leaked");
      assert.equal(/<img/i.test(html), false, "raw img tag leaked");
      assert.equal(/<svg/i.test(html), false, "raw svg tag leaked");
      assert.equal(/<b>/i.test(html), false, "raw b tag leaked");
      assert.equal(/<[a-z]+[^>]*\son\w+\s*=/i.test(html), false, "raw event handler attribute leaked");
    }
    const rowHtml = renderSideRowHtml(row);
    assert.equal(/<script/i.test(rowHtml), false);
    assert.equal(/<img/i.test(rowHtml), false);
    assert.equal(/<svg/i.test(rowHtml), false);
  }
  const table = renderSideTableHtml(res.rows, { leftName: EVIL_LEFT_NAME, rightName: EVIL_RIGHT_NAME });
  assert.equal(/<script/i.test(table), false);
  assert.equal(/<img/i.test(table), false);
  // Intra-line spans can split escaped text into pieces; removing only the known span markup
  // must reveal the complete escaped lines and never a raw tag.
  const tableText = table.replace(/<\/?span[^>]*>/g, "");
  assert.equal(tableText.includes("&lt;script&gt;globalThis.pwned = 1&lt;/script&gt;"), true);
  assert.equal(tableText.includes("&lt;img src=x onerror=&quot;globalThis.pwned=2&quot;&gt;"), true);
  assert.equal(tableText.includes("evil&quot; onmouseover=&quot;globalThis.pwned=4.html"), true);
  assert.equal(table.includes('evil" onmouseover="'), false);
});

test("HTML report is self-contained, theme-aware, and escapes every user-controlled field", () => {
  const res = computeLineDiff(EVIL_LEFT, EVIL_RIGHT);
  const html = buildHtmlReport(res, {
    leftName: EVIL_LEFT_NAME,
    rightName: EVIL_RIGHT_NAME,
    generatedAt: "2026-12-30T10:00:00.000Z",
  });
  assert.ok(html.startsWith("<!doctype html>"));
  assert.ok(html.includes('<meta charset="utf-8" />'));
  assert.ok(html.includes("prefers-color-scheme: dark"));
  assert.ok(html.includes("<style>"));
  assert.ok(html.includes('class="ds-table"'));
  const htmlText = html.replace(/<\/?span[^>]*>/g, "");
  assert.ok(htmlText.includes("&lt;script&gt;globalThis.pwned = 1&lt;/script&gt;"));
  assert.ok(htmlText.includes("&lt;img src=x onerror=&quot;globalThis.pwned=2&quot;&gt;"));
  assert.equal(/<script/i.test(html), false, "report must not contain any script tag");
  assert.equal(/<img/i.test(html), false, "report must not contain raw img tags");
  assert.equal(/<svg/i.test(html), false, "report must not contain raw svg tags");
  assert.equal(/<b>/i.test(html), false);
  assert.equal(/<link\b/i.test(html), false, "report must not load external stylesheets");
  assert.equal(html.includes("http://"), false);
  assert.equal(html.includes("https://"), false);
  assert.equal(html.includes("</title><script"), false);
  assert.ok(html.includes("&lt;/title&gt;&lt;script&gt;globalThis.pwned=5&lt;/script&gt;"));
  assert.ok(html.includes("evil&quot; onmouseover=&quot;globalThis.pwned=4.html"));
  assert.ok(html.includes("Unified diff (patch)"));
  assert.ok(html.includes("2026-12-30T10:00:00.000Z"));
  // Escaped patch content inside <pre>.
  const preMatch = html.match(/<pre class="rpt-pre">([\s\S]*?)<\/pre>/);
  assert.ok(preMatch, "unified patch pre block expected");
  assert.ok(preMatch[1].includes("-&lt;script&gt;globalThis.pwned = 1&lt;/script&gt;"));
  assert.ok(preMatch[1].includes("+&lt;script&gt;globalThis.pwned = 9&lt;/script&gt;"));
});

test("HTML report handles identical and empty results gracefully", () => {
  const identical = computeLineDiff("same\nlines", "same\nlines");
  const html = buildHtmlReport(identical, { leftName: "a.txt", rightName: "b.txt", generatedAt: "2026-01-01T00:00:00.000Z" });
  assert.ok(html.includes("Identical — no differences found"));
  assert.ok(html.includes("No differences — nothing to patch."));
  assert.ok(html.includes("100.0%"));
  assert.equal(/<script/i.test(html), false);

  const empty = computeLineDiff("", "");
  const emptyHtml = buildHtmlReport(empty, { leftName: "", rightName: "" });
  assert.ok(emptyHtml.includes("Both inputs are empty"));
  assert.ok(emptyHtml.includes("No lines to display."));
});

test("unified diff, summary, and JSON report stay plain text and round-trip hostile content", () => {
  const res = computeLineDiff(EVIL_LEFT, EVIL_RIGHT, { ignoreCase: true, contextLines: 2 });
  const unified = formatUnifiedDiff(res, { leftName: EVIL_LEFT_NAME, rightName: EVIL_RIGHT_NAME });
  assert.ok(unified.startsWith("--- a/evil\" onmouseover=\"globalThis.pwned=4.html\n"));
  assert.ok(unified.includes("-<script>globalThis.pwned = 1</script>"));
  assert.ok(unified.includes("+<script>globalThis.pwned = 9</script>"));

  const summary = formatSummaryText(res, { leftName: EVIL_LEFT_NAME, rightName: EVIL_RIGHT_NAME, elapsedMs: 1.25 });
  assert.ok(summary.includes("Diff Studio — Comparison Summary"));
  assert.ok(summary.includes("ignore case on"));
  assert.ok(summary.includes("Hunks:"));
  assert.ok(summary.includes("Computed in: 1.3 ms"));
  assert.ok(summary.includes("no text left the browser"));

  const json = buildJsonReport(res, { leftName: EVIL_LEFT_NAME, rightName: EVIL_RIGHT_NAME, generatedAt: "2026-12-30T00:00:00.000Z" });
  assert.equal(json.tool, "ForgeDesk Diff Studio");
  assert.equal(json.version, 1);
  assert.equal(json.leftName, EVIL_LEFT_NAME);
  assert.equal(json.identical, false);
  assert.equal(json.options.contextLines, 2);
  assert.deepEqual(json.activeRules, ["ignore case", "context 2"]);
  assert.ok(Array.isArray(json.rows) && json.rows.length === res.rows.length);
  assert.ok(Array.isArray(json.hunks) && json.hunks.length === res.hunks.length);
  assert.equal(json.rows[0].left, "<script>globalThis.pwned = 1</script>");
  // Round-trip through JSON must preserve raw text.
  const parsed = JSON.parse(JSON.stringify(json));
  assert.equal(parsed.rows[0].left, "<script>globalThis.pwned = 1</script>");
  assert.equal(Object.hasOwn(parsed.rows[0], "leftHtml"), false);
});

/* ------------------------------------------------------------------ */
/* 10. File validation & helpers                                       */
/* ------------------------------------------------------------------ */

test("validateFile enforces allowed extensions and the 500 KB guard", () => {
  for (const ext of ALLOWED_EXTENSIONS) {
    assert.equal(validateFile(`sample.${ext}`, 1024).ok, true, `.${ext} should be allowed`);
  }
  assert.equal(validateFile("CONFIG.JSON", 10).ok, true);
  assert.equal(validateFile("archive.config.yaml", 10).ok, true);
  assert.equal(validateFile("empty.txt", 0).ok, true);
  assert.equal(validateFile("boundary.txt", MAX_FILE_BYTES).ok, true);

  const tooBig = validateFile("big.txt", MAX_FILE_BYTES + 1);
  assert.equal(tooBig.ok, false);
  assert.ok(tooBig.reason.includes("500 KB"));

  const huge = validateFile("huge.json", 620 * 1024);
  assert.equal(huge.ok, false);
  assert.ok(huge.reason.includes("620 KB"));

  const badExt = validateFile("payload.exe", 100);
  assert.equal(badExt.ok, false);
  assert.ok(badExt.reason.includes(".exe"));
  assert.equal(validateFile("README", 100).ok, false);
  assert.equal(validateFile(".txt", 100).ok, false);
  assert.equal(validateFile("", 100).ok, false);
  assert.equal(validateFile("a.txt", -1).ok, false);
  assert.equal(validateFile("a.txt", Number.NaN).ok, false);
});

test("formatBytes, suggestExportBase, and describeOptions behave predictably", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1024), "1 KB");
  assert.equal(formatBytes(MAX_FILE_BYTES), "500 KB");
  assert.equal(formatBytes(620 * 1024), "620 KB");
  assert.equal(formatBytes(2 * 1024 * 1024), "2.0 MB");

  assert.equal(suggestExportBase("config.json", "config.json"), "config");
  assert.equal(suggestExportBase("a.js", "b.js"), "a-vs-b");
  assert.equal(suggestExportBase("", ""), "comparison");
  assert.equal(suggestExportBase("my file!.md", ""), "my-file");
  assert.equal(suggestExportBase("", "release.notes.md"), "release.notes");

  assert.deepEqual(describeOptions({}), []);
  assert.deepEqual(describeOptions({ ignoreWhitespace: true, ignoreCase: true, trimTrailing: false, contextLines: 5 }), [
    "ignore whitespace",
    "ignore case",
    "keep trailing spaces",
    "context 5",
  ]);
  assert.deepEqual(describeOptions({ ignoreBlankLines: true, contextLines: 3 }), ["ignore blank lines"]);
});

/* ------------------------------------------------------------------ */
/* 11. Bundled examples                                                */
/* ------------------------------------------------------------------ */

test("all four bundled examples are valid, non-trivial, and produce diffs", () => {
  assert.equal(EXAMPLES.length, 4);
  assert.deepEqual(EXAMPLES.map((e) => e.id), ["json", "js", "prose", "csv"]);
  for (const ex of EXAMPLES) {
    assert.ok(ex.label && ex.description && ex.leftName && ex.rightName);
    assert.ok(ex.left.length > 20 && ex.right.length > 20);
    const res = computeLineDiff(ex.left, ex.right);
    assert.equal(res.ok, true);
    assert.equal(res.identical, false, `${ex.id} example should contain differences`);
    assert.ok(res.hunks.length >= 1);
    assert.ok(res.stats.added + res.stats.removed + res.stats.changed >= 2);
    assert.ok(res.stats.similarity > 0 && res.stats.similarity < 100);
    assertRowInvariants(res);
    assert.deepEqual(reconstructLeft(res.rows), splitLines(ex.left));
    assert.deepEqual(reconstructRight(res.rows), splitLines(ex.right));
    const unified = formatUnifiedDiff(res);
    assert.ok(unified.includes("--- a/"));
    assert.ok(unified.includes("@@ -"));
  }
  const json = EXAMPLES.find((e) => e.id === "json");
  assert.equal(JSON.parse(json.left).name, "forge-api");
  assert.equal(JSON.parse(json.right).version, "2.4.0");
  const csv = EXAMPLES.find((e) => e.id === "csv");
  assert.equal(csv.left.trim().split("\n").length, 5);
  assert.equal(csv.right.trim().split("\n").length, 6);
});

/* ------------------------------------------------------------------ */
/* 12. Large-input guard & performance sanity                          */
/* ------------------------------------------------------------------ */

test("oversized combined input is rejected before diffing", () => {
  const half = "a".repeat(2_600_000);
  const other = "b".repeat(2_600_000);
  const t0 = performance.now();
  const res = computeLineDiff(half, other);
  const elapsed = performance.now() - t0;
  assert.equal(res.ok, false);
  assert.ok(res.error.includes("safety limit"));
  assert.equal(res.rows.length, 0);
  assert.equal(res.hunks.length, 0);
  assert.equal(res.identical, false);
  assert.ok(elapsed < 1500, `oversize guard should reject instantly (${elapsed.toFixed(1)} ms)`);
});

test("3000-line file with scattered edits diffs quickly and accurately", () => {
  const total = 3000;
  const leftArr = [];
  const rightArr = [];
  for (let i = 1; i <= total; i++) {
    leftArr.push(`line ${i}: const value_${i} = ${i * 3};`);
    if (i === 1000) rightArr.push(`line ${i}: // inserted audit marker before ${i}`);
    if (i === 1800) continue; // deleted line
    rightArr.push(i % 250 === 0 ? `line ${i}: const value_${i} = ${i * 3 + 1};` : `line ${i}: const value_${i} = ${i * 3};`);
  }
  const left = leftArr.join("\n");
  const right = rightArr.join("\n");
  const t0 = performance.now();
  const res = computeLineDiff(left, right);
  const elapsed = performance.now() - t0;
  assert.equal(res.ok, true);
  assert.equal(res.meta.algorithm, "myers");
  assert.equal(res.meta.guarded, false);
  assert.ok(elapsed < 2500, `3000-line diff took ${elapsed.toFixed(1)} ms`);
  assert.equal(res.stats.linesOriginal, total);
  assert.equal(res.stats.linesModified, total); // one deletion + one insertion
  assert.equal(res.stats.added, 1);
  assert.equal(res.stats.removed, 1);
  assert.equal(res.stats.changed, 12); // multiples of 250 from 250..3000, except 1800 is deleted
  assert.deepEqual(reconstructLeft(res.rows), leftArr);
  assert.deepEqual(reconstructRight(res.rows), rightArr);
  assert.ok(res.hunks.length >= 10);
  assertRowInvariants(res);
});

test("completely different large files fall back to block alignment without freezing", () => {
  const n = 2500;
  const left = Array.from({ length: n }, (_, i) => `alpha record ${i + 1}`).join("\n");
  const right = Array.from({ length: n }, (_, i) => `beta entry ${i + 1}`).join("\n");
  const t0 = performance.now();
  const res = computeLineDiff(left, right);
  const elapsed = performance.now() - t0;
  assert.equal(res.ok, true);
  assert.equal(res.meta.guarded, true);
  assert.equal(res.meta.algorithm, "fallback");
  assert.ok(elapsed < 3500, `fallback diff took ${elapsed.toFixed(1)} ms`);
  assert.equal(res.rows.length, n);
  assert.equal(res.stats.changed, n);
  assert.equal(res.stats.unchanged, 0);
  assert.ok(res.stats.similarity >= 0 && res.stats.similarity <= 100);
  assert.deepEqual(reconstructLeft(res.rows), splitLines(left));
  assert.deepEqual(reconstructRight(res.rows), splitLines(right));
});

test("a very long modified line stays responsive thanks to the token LCS guard", () => {
  const wordsLeft = [];
  const wordsRight = [];
  for (let i = 0; i < 4000; i++) {
    wordsLeft.push(`w${i}`);
    wordsRight.push(i % 100 === 0 ? `x${i}` : `w${i}`);
  }
  const left = wordsLeft.join(" ");
  const right = wordsRight.join(" ");
  const t0 = performance.now();
  const res = computeLineDiff(left, right);
  const elapsed = performance.now() - t0;
  assert.equal(res.ok, true);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].type, "replace");
  assert.ok(elapsed < 2500, `long-line diff took ${elapsed.toFixed(1)} ms`);
  assert.ok(res.rows[0].leftHtml.includes("ds-intra-del"));
  assert.ok(res.rows[0].rightHtml.includes("ds-intra-add"));
  assert.equal(res.rows[0].leftParts.map((p) => p.text).join(""), left);
  assert.equal(res.rows[0].rightParts.map((p) => p.text).join(""), right);
  assert.ok(res.rows[0].tokenSimilarity > 0 && res.rows[0].tokenSimilarity < 1);
});
