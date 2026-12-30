import test from "node:test";
import assert from "node:assert/strict";

import {
  FORMAT_VERSION,
  MODES,
  CURRENCIES,
  CURRENCY_CODES,
  CLAUSE_LIBRARY,
  PRESETS,
  escapeHtml,
  nl2br,
  parseRichText,
  renderRichHtml,
  parseDeliverables,
  toMinorUnits,
  minorToCanonical,
  parsePctScaled,
  scaledPctToNumber,
  formatPctValue,
  formatPctScaled,
  pctToCanonical,
  formatMinor,
  formatMoney,
  formatMinorPdf,
  clampInt,
  parseIsoDate,
  isIsoDate,
  addDaysIso,
  formatLongDate,
  validUntilIso,
  slugify,
  documentBaseName,
  getPreset,
  getMode,
  providerDisplayName,
  clientDisplayName,
  buildLibraryClauses,
  renderClauseText,
  createInitialState,
  applyPreset,
  setMode,
  applyClauseModeDefaults,
  addCustomClause,
  updateClause,
  removeClause,
  resetClause,
  getSelectedTier,
  selectTier,
  allocateMilestones,
  validateMilestones,
  calculateTotals,
  validateState,
  canExport,
  normalizeState,
  createSampleState,
  buildProjectJson,
  parseProjectJson,
  buildDocumentBodyHtml,
  buildPreviewHtml,
  buildStandaloneHtml,
  buildMarkdown,
  buildSummary,
} from "../site/tools/proposal-contract-studio/tool.js";

import {
  toPdfAscii,
  pdfLiteral,
  measureText,
  wrapPdfText,
  buildProposalPdf,
  buildProposalPdfBytes,
  readPdfPageCount,
} from "../site/tools/proposal-contract-studio/pdf.js";

/* ------------------------------------------------------------------ */
/* Test helpers                                                        */
/* ------------------------------------------------------------------ */

function decodePdf(bytes) {
  return new TextDecoder("latin1").decode(bytes);
}

function verifyPdfStructure(bytes) {
  assert.ok(bytes instanceof Uint8Array, "PDF output is a Uint8Array");
  const text = decodePdf(bytes);
  assert.ok(text.startsWith("%PDF-1.4\n"), "PDF starts with %PDF-1.4");
  assert.ok(text.endsWith("%%EOF\n"), "PDF ends with %%EOF");
  assert.ok(text.includes("/Type /Catalog"), "PDF has a catalog");
  assert.ok(text.includes("/Type /Pages"), "PDF has a page tree");
  assert.ok(text.includes("/BaseFont /Helvetica"), "PDF embeds Helvetica");
  assert.ok(text.includes("/BaseFont /Helvetica-Bold"), "PDF embeds Helvetica-Bold");

  const startMatch = /startxref\n(\d+)\n%%EOF/.exec(text);
  assert.ok(startMatch, "PDF has startxref");
  const xrefPos = Number(startMatch[1]);
  assert.equal(text.slice(xrefPos, xrefPos + 4), "xref", "startxref points at the xref table");

  const lines = text.slice(xrefPos).split("\n");
  assert.equal(lines[0], "xref");
  const [firstId, countStr] = lines[1].split(" ");
  assert.equal(firstId, "0");
  const count = Number(countStr);
  assert.equal(lines[2], "0000000000 65535 f ", "first xref entry is the free object");

  for (let id = 1; id < count; id++) {
    const entry = lines[2 + id];
    assert.ok(/^\d{10} 00000 n $/.test(entry), `xref entry ${id} is well-formed`);
    const off = Number(entry.slice(0, 10));
    const expected = `${id} 0 obj`;
    assert.equal(text.slice(off, off + expected.length), expected, `xref offset for object ${id} is exact`);
  }

  // Every stream /Length must match the real byte length of its stream.
  const lenRe = /<< \/Length (\d+) >>\nstream\n/g;
  let m;
  let streamCount = 0;
  while ((m = lenRe.exec(text)) !== null) {
    const len = Number(m[1]);
    const start = m.index + m[0].length;
    assert.equal(text.slice(start + len, start + len + 9), "endstream", "stream length matches endstream position");
    streamCount += 1;
  }
  assert.ok(streamCount >= 1, "at least one content stream exists");

  // Every page object must be listed in /Kids and /Count must match.
  const kidsMatch = /\/Type \/Pages \/Kids \[([^\]]*)\] \/Count (\d+)/.exec(text);
  assert.ok(kidsMatch, "page tree exposes /Kids and /Count");
  const kids = kidsMatch[1].split(" ").filter((s) => s === "0" || /^\d+$/.test(s));
  const pageRefs = kidsMatch[1].split(/\s+/).filter((tok) => tok === "R").length;
  const declaredCount = Number(kidsMatch[2]);
  assert.equal(pageRefs, declaredCount, "/Kids lists exactly /Count page references");
  const pageObjs = (text.match(/\/Type \/Page\b/g) || []).length;
  assert.equal(pageObjs, declaredCount, "/Type /Page object count matches /Count");

  return { text, count, declaredCount };
}

function stateWith(overrides = {}) {
  const base = createInitialState("web-design", "combined");
  return { ...base, ...overrides };
}

/* ------------------------------------------------------------------ */
/* 1. Formatting & escaping primitives                                 */
/* ------------------------------------------------------------------ */

test("escapeHtml, nl2br and rich-text rendering neutralize XSS payloads", () => {
  assert.equal(escapeHtml(`<script>alert("x")</script> & 'q'`), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(nl2br("a < b\nc & d"), "a &lt; b<br>c &amp; d");

  const blocks = parseRichText("Intro line\n- first point\n* second point\n• third point\n\nClosing");
  assert.deepEqual(blocks, [
    { type: "line", text: "Intro line" },
    { type: "bullet", text: "first point" },
    { type: "bullet", text: "second point" },
    { type: "bullet", text: "third point" },
    { type: "line", text: "" },
    { type: "line", text: "Closing" },
  ]);
  assert.deepEqual(parseRichText("   \n\n  "), []);

  const html = renderRichHtml("- <b>bold</b>\n- a & b\n\nPara <img src=x onerror=1>");
  assert.ok(html.includes("<ul><li>&lt;b&gt;bold&lt;/b&gt;</li><li>a &amp; b</li></ul>"));
  assert.ok(html.includes("<p>Para &lt;img src=x onerror=1&gt;</p>"));
  assert.ok(!html.includes("<b>bold</b>"));
  assert.ok(!html.includes("<img"));

  assert.deepEqual(parseDeliverables("- One\n• Two\n\n  Three  \n- "), ["One", "Two", "Three"]);
  assert.deepEqual(parseDeliverables(""), []);
});

/* ------------------------------------------------------------------ */
/* 2. Exact minor-unit money math                                      */
/* ------------------------------------------------------------------ */

test("toMinorUnits parses decimals with exact half-up rounding and clamps invalid input", () => {
  assert.equal(toMinorUnits("19.99"), 1999);
  assert.equal(toMinorUnits(19.99), 1999);
  assert.equal(toMinorUnits("0.1") + toMinorUnits("0.2"), 30);
  assert.equal(toMinorUnits(0.1 + 0.2), 30, "IEEE drift like 0.30000000000000004 rounds cleanly");
  assert.equal(toMinorUnits("1,234.565"), 123457, "half-up on third decimal");
  assert.equal(toMinorUnits("1,234.564"), 123456);
  assert.equal(toMinorUnits("0.005"), 1);
  assert.equal(toMinorUnits("0.004"), 0);
  assert.equal(toMinorUnits("19.995"), 2000);
  assert.equal(toMinorUnits("1e3"), 100000);
  assert.equal(toMinorUnits("₹4,800.50"), 480050, "strips leading currency symbol");
  assert.equal(toMinorUnits("$ 1,200"), 120000);
  assert.equal(toMinorUnits(-50), 0, "negative values clamp to zero");
  assert.equal(toMinorUnits("-0.01"), 0);
  assert.equal(toMinorUnits("not a number"), 0);
  assert.equal(toMinorUnits("1.2.3"), 0);
  assert.equal(toMinorUnits(""), 0);
  assert.equal(toMinorUnits(null), 0);
  assert.equal(toMinorUnits(undefined), 0);
  assert.equal(toMinorUnits(Number.POSITIVE_INFINITY), 0);
  assert.equal(toMinorUnits("999999999999999999"), 999999999999, "clamped to max");
  assert.equal(minorToCanonical(480000), "4800");
  assert.equal(minorToCanonical(1999), "19.99");
  assert.equal(minorToCanonical(1050), "10.5");
  assert.equal(minorToCanonical(0), "0");
  assert.equal(minorToCanonical(1), "0.01");
});

test("percentage parsing keeps 4-decimal precision and clamps to 0–100%", () => {
  assert.equal(parsePctScaled("100"), 1000000n);
  assert.equal(parsePctScaled("33.33"), 333300n);
  assert.equal(parsePctScaled("8.25"), 82500n);
  assert.equal(parsePctScaled("0.0001"), 1n);
  assert.equal(parsePctScaled("33.335"), 333350n);
  assert.equal(parsePctScaled("150"), 1000000n);
  assert.equal(parsePctScaled("-10"), 0n);
  assert.equal(parsePctScaled("abc"), 0n);
  assert.equal(parsePctScaled(""), 0n);
  assert.equal(scaledPctToNumber(333300n), 33.33);
  assert.equal(formatPctScaled(333300n), "33.33%");
  assert.equal(formatPctScaled(1000000n), "100%");
  assert.equal(formatPctScaled(0n), "0%");
  assert.equal(formatPctValue(8.25), "8.25%");
  assert.equal(formatPctValue(40), "40%");
  assert.equal(formatPctValue(33.3333), "33.3333%");
  assert.equal(formatPctValue(Number.NaN), "0%");
  assert.equal(pctToCanonical(333300n), "33.33");
  assert.equal(pctToCanonical(1000000n), "100");
  assert.equal(pctToCanonical(0n), "0");
  assert.equal(pctToCanonical(333333n), "33.3333");
});

test("formatMinor formats all six currencies with proper symbols and grouping", () => {
  assert.deepEqual(CURRENCY_CODES, ["USD", "EUR", "GBP", "INR", "AUD", "CAD"]);
  for (const code of CURRENCY_CODES) {
    assert.equal(CURRENCIES[code].code, code);
  }
  assert.equal(formatMinor(123456, "USD"), "$1,234.56");
  assert.equal(formatMinor(123456, "EUR"), "€1,234.56");
  assert.equal(formatMinor(123456, "GBP"), "£1,234.56");
  assert.equal(formatMinor(12345678, "INR"), "₹1,23,456.78", "Indian digit grouping");
  assert.equal(formatMinor(123456, "AUD"), "A$1,234.56");
  assert.equal(formatMinor(123456, "CAD"), "CA$1,234.56");
  assert.equal(formatMinor(0, "USD"), "$0.00");
  assert.equal(formatMinor(-1999, "USD"), "-$19.99");
  assert.equal(formatMinor(100000000, "USD"), "$1,000,000.00");
  assert.equal(formatMinor(5, "ZZZ"), "$0.05", "unknown currency falls back to USD");
  assert.equal(formatMoney("4800", "GBP"), "£4,800.00");
  assert.equal(formatMoney("19.999", "USD"), "$20.00");
  assert.equal(formatMinorPdf(480000, "USD"), "USD 4,800.00");
  assert.equal(formatMinorPdf(12345678, "INR"), "INR 1,23,456.78");
  assert.equal(formatMinorPdf(999, "EUR"), "EUR 9.99");
  assert.equal(formatMinorPdf(100, "AUD"), "AUD 1.00");
});

test("date helpers parse ISO dates strictly and compute validity windows", () => {
  assert.equal(isIsoDate("2026-12-30"), true);
  assert.equal(isIsoDate("2026-02-30"), false, "rejects impossible calendar dates");
  assert.equal(isIsoDate("2026-13-01"), false);
  assert.equal(isIsoDate("30-12-2026"), false);
  assert.equal(isIsoDate(""), false);
  assert.equal(parseIsoDate("2026-02-29"), null, "2026 is not a leap year");
  assert.ok(parseIsoDate("2028-02-29") instanceof Date);
  assert.equal(addDaysIso("2026-12-30", 30), "2027-01-29");
  assert.equal(addDaysIso("2026-12-30", 1), "2026-12-31");
  assert.equal(addDaysIso("2026-12-30", 365), "2027-12-30");
  assert.equal(addDaysIso("bad", 30), "");
  assert.equal(formatLongDate("2026-12-30"), "30 December 2026");
  assert.equal(formatLongDate("2027-01-29"), "29 January 2027");
  assert.equal(formatLongDate("bad"), "—");
  assert.equal(validUntilIso({ date: "2026-12-30", validityDays: "30" }), "2027-01-29");
  assert.equal(validUntilIso({ date: "2026-12-30", validityDays: "9999" }), "2027-12-30", "validity clamps to 365 days");
  assert.equal(validUntilIso({ date: "2026-12-30", validityDays: "abc" }), "2027-01-29", "fallback 30 days");
  assert.equal(clampInt("", 1, 365, 30), 30);
  assert.equal(clampInt("0", 1, 365, 30), 1);
  assert.equal(clampInt("42.7", 1, 365, 30), 43);
  assert.equal(clampInt("abc", 1, 365, 30), 30);
});

/* ------------------------------------------------------------------ */
/* 3. Totals, deposit & tax math                                       */
/* ------------------------------------------------------------------ */

test("calculateTotals computes exact package, add-ons, tax, deposit and balance", () => {
  const base = createInitialState("web-design", "combined");
  const t0 = calculateTotals(base);
  assert.equal(t0.selectedTier.name, "Business Site", "recommended tier selected by default");
  assert.equal(t0.tierMinor, 480000);
  assert.equal(t0.addonsMinor, 0);
  assert.equal(t0.subtotalMinor, 480000);
  assert.equal(t0.taxMinor, 0);
  assert.equal(t0.totalMinor, 480000);
  assert.equal(t0.depositMinor, 192000, "40% deposit");
  assert.equal(t0.balanceMinor, 288000);
  assert.equal(t0.fmt.total, "$4,800.00");
  assert.equal(t0.fmt.deposit, "$1,920.00");
  assert.equal(t0.fmt.balance, "$2,880.00");
  assert.deepEqual(t0.fmt.milestones, ["$1,920.00", "$1,440.00", "$1,440.00"]);
  assert.equal(t0.milestoneValidation.valid, true);
  assert.equal(t0.milestoneAmounts.reduce((a, b) => a + b, 0), t0.totalMinor);

  const sample = createSampleState();
  const t1 = calculateTotals(sample);
  assert.equal(t1.addonCount, 2);
  assert.equal(t1.addonsMinor, 81000, "SEO Foundation 450 + Care Plan 360");
  assert.equal(t1.subtotalMinor, 561000);
  assert.equal(t1.taxMinor, 46283, "8.25% of 5610.00 = 462.825 rounds half-up to 462.83");
  assert.equal(t1.totalMinor, 607283);
  assert.equal(t1.depositMinor, 242913, "40% of 6072.83 = 2429.132 rounds to 2429.13");
  assert.equal(t1.balanceMinor, 364370);
  assert.equal(t1.fmt.total, "$6,072.83");
  assert.equal(t1.fmt.deposit, "$2,429.13");
  assert.equal(t1.fmt.balance, "$3,643.70");
  assert.deepEqual(t1.fmt.milestones, ["$2,429.13", "$1,821.85", "$1,821.85"]);
  assert.equal(t1.depositMinor + t1.balanceMinor, t1.totalMinor);
  assert.equal(t1.milestoneAmounts.reduce((a, b) => a + b, 0), t1.totalMinor);
});

test("tax and deposit math is half-up cent-safe at boundary values", () => {
  // 0.05 with 10% tax => 0.5 cent => rounds up to 1 cent
  const a = stateWith({
    tiers: [
      { id: "tier-1", name: "A", price: "0.05", timeline: "", deliverables: "", recommended: false },
      { id: "tier-2", name: "B", price: "0.05", timeline: "", deliverables: "", recommended: true },
      { id: "tier-3", name: "C", price: "1", timeline: "", deliverables: "", recommended: false },
    ],
    selectedTierId: "tier-2",
    taxPct: "10",
    depositPct: "50",
    addons: [],
    milestones: [{ id: "m1", label: "Full", pct: "100", trigger: "" }],
  });
  const ta = calculateTotals(a);
  assert.equal(ta.subtotalMinor, 5);
  assert.equal(ta.taxMinor, 1);
  assert.equal(ta.totalMinor, 6);
  assert.equal(ta.depositMinor, 3);
  assert.equal(ta.balanceMinor, 3);
  assert.equal(ta.fmt.total, "$0.06");

  // 100.01 subtotal at 18% => 18.0018 => 18 cents
  const b = stateWith({
    tiers: [
      { id: "tier-1", name: "A", price: "100.01", timeline: "", deliverables: "", recommended: false },
      { id: "tier-2", name: "B", price: "100.01", timeline: "", deliverables: "", recommended: true },
      { id: "tier-3", name: "C", price: "1", timeline: "", deliverables: "", recommended: false },
    ],
    selectedTierId: "tier-1",
    taxPct: "18",
    depositPct: "0",
    addons: [],
    milestones: [{ id: "m1", label: "Full", pct: "100", trigger: "" }],
  });
  const tb = calculateTotals(b);
  assert.equal(tb.subtotalMinor, 10001);
  assert.equal(tb.taxMinor, 1800);
  assert.equal(tb.totalMinor, 11801);
  assert.equal(tb.depositMinor, 0);
  assert.equal(tb.balanceMinor, 11801);

  // 100% deposit leaves zero balance; >100% deposit clamps to 100%
  const c = stateWith({ depositPct: "100" });
  const tc = calculateTotals(c);
  assert.equal(tc.depositMinor, tc.totalMinor);
  assert.equal(tc.balanceMinor, 0);
  const d = stateWith({ depositPct: "250", taxPct: "999" });
  const td = calculateTotals(d);
  assert.equal(td.depositPct, 100);
  assert.equal(td.taxPct, 100);
  assert.equal(td.taxMinor, td.subtotalMinor);
  assert.equal(td.totalMinor, 960000);
  assert.equal(td.depositMinor, 960000);
  assert.equal(td.balanceMinor, 0);
});

test("calculateTotals is robust against malformed state objects", () => {
  const empty = calculateTotals(null);
  assert.equal(empty.totalMinor, 0);
  assert.equal(empty.selectedTier, null);
  assert.equal(empty.fmt.total, "$0.00");

  const weird = calculateTotals({
    currency: "NOPE",
    tiers: "bad",
    addons: [{ name: "X", price: "10", selected: true }, { name: "Y", price: "-5", selected: true }, null, { price: "abc", selected: true }],
    taxPct: "abc",
    depositPct: "abc",
    milestones: "nope",
  });
  assert.equal(weird.currency, "USD");
  assert.equal(weird.selectedTier, null);
  assert.equal(weird.tierMinor, 0);
  assert.equal(weird.addonsMinor, 1000, "negative and NaN add-on prices clamp to zero");
  assert.equal(weird.totalMinor, 1000);
  assert.equal(weird.milestoneValidation.valid, false, "no milestones means invalid schedule");
  assert.equal(weird.depositMinor, 0, "unparseable deposit percent parses to zero");
});

/* ------------------------------------------------------------------ */
/* 4. Milestones                                                       */
/* ------------------------------------------------------------------ */

test("validateMilestones requires percentages to total exactly 100%", () => {
  const ok = validateMilestones([
    { label: "Deposit", pct: "40" },
    { label: "Mid", pct: "30" },
    { label: "Final", pct: "30" },
  ]);
  assert.equal(ok.valid, true);
  assert.equal(ok.totalPct, 100);
  assert.equal(ok.deltaPct, 0);
  assert.match(ok.message, /totals 100%/);

  const decimalOk = validateMilestones([
    { label: "A", pct: "33.33" },
    { label: "B", pct: "33.33" },
    { label: "C", pct: "33.34" },
  ]);
  assert.equal(decimalOk.valid, true);
  assert.equal(decimalOk.totalScaled, 1000000n);

  const under = validateMilestones([
    { label: "A", pct: "33.33" },
    { label: "B", pct: "33.33" },
    { label: "C", pct: "33.33" },
  ]);
  assert.equal(under.valid, false);
  assert.equal(under.deltaPct, -0.01);
  assert.match(under.message, /99\.99%/);
  assert.match(under.message, /0\.01% still unallocated/);

  const over = validateMilestones([
    { label: "A", pct: "50" },
    { label: "B", pct: "50" },
    { label: "C", pct: "10" },
  ]);
  assert.equal(over.valid, false);
  assert.equal(over.deltaPct, 10);
  assert.match(over.message, /110%/);
  assert.match(over.message, /10% over 100%/);

  const none = validateMilestones([]);
  assert.equal(none.valid, false);
  assert.match(none.message, /No milestones yet/);

  const unnamed = validateMilestones([{ label: "  ", pct: "100" }]);
  assert.equal(unnamed.valid, true);
  assert.equal(unnamed.issues.length, 1);
  assert.equal(unnamed.issues[0].code, "label");

  assert.equal(validateMilestones(null).valid, false);
  assert.equal(validateMilestones(undefined).valid, false);
});

test("allocateMilestones uses cumulative half-up rounding and never loses a cent", () => {
  assert.deepEqual(allocateMilestones(10000, [{ pct: "33.33" }, { pct: "33.33" }, { pct: "33.34" }]), [3333, 3333, 3334]);
  assert.deepEqual(allocateMilestones(100, [{ pct: "33.33" }, { pct: "33.33" }, { pct: "33.34" }]), [33, 34, 33]);
  assert.deepEqual(allocateMilestones(100, [{ pct: "50" }, { pct: "50" }]), [50, 50]);
  assert.deepEqual(allocateMilestones(101, [{ pct: "25" }, { pct: "25" }, { pct: "25" }, { pct: "25" }]), [25, 26, 25, 25]);
  assert.deepEqual(allocateMilestones(607283, [{ pct: "40" }, { pct: "30" }, { pct: "30" }]), [242913, 182185, 182185]);
  // Under-allocated schedules only allocate the declared share.
  const partial = allocateMilestones(10000, [{ pct: "50" }, { pct: "25" }]);
  assert.deepEqual(partial, [5000, 2500]);
  // Over-allocated schedules are capped at the total.
  const capped = allocateMilestones(10000, [{ pct: "80" }, { pct: "50" }]);
  assert.deepEqual(capped, [8000, 2000]);
  assert.deepEqual(allocateMilestones(10000, []), []);
  assert.deepEqual(allocateMilestones(0, [{ pct: "100" }]), [0]);
  for (const total of [1, 7, 99, 101, 9999, 123457]) {
    const rows = [{ pct: "33.33" }, { pct: "33.33" }, { pct: "33.34" }];
    const amounts = allocateMilestones(total, rows);
    assert.equal(amounts.reduce((a, b) => a + b, 0), total, `allocation sums to total for ${total}`);
    assert.ok(amounts.every((n) => n >= 0));
  }
});

test("canExport blocks exports on invalid milestones and reports warnings separately", () => {
  const base = createInitialState("consulting", "combined");
  const gate0 = canExport(base);
  assert.equal(gate0.ok, true, "preset state is exportable");
  assert.ok(gate0.warnings.some((w) => /Provider name is empty/.test(w)));
  assert.ok(gate0.warnings.some((w) => /Client name is empty/.test(w)));
  assert.ok(gate0.warnings.some((w) => /acceptance checkbox is unchecked/.test(w)));
  assert.equal(gate0.blockers.length, 0);

  const bad = { ...base, milestones: [{ id: "m1", label: "Deposit", pct: "60", trigger: "" }] };
  const gate1 = canExport(bad);
  assert.equal(gate1.ok, false);
  assert.equal(gate1.blockers.length, 1);
  assert.match(gate1.blockers[0], /60%/);
  assert.match(gate1.blockers[0], /40% still unallocated/);

  const over = { ...base, milestones: [{ id: "m1", label: "A", pct: "70" }, { id: "m2", label: "B", pct: "40" }] };
  assert.equal(canExport(over).ok, false);
  assert.match(canExport(over).blockers[0], /10% over 100%/);

  const empty = { ...base, milestones: [] };
  assert.equal(canExport(empty).ok, false);

  const noTier = { ...base, selectedTierId: "missing-tier" };
  const gate2 = canExport(noTier);
  assert.equal(gate2.ok, false);
  assert.ok(gate2.blockers.some((b) => /Choose one package tier/.test(b)));

  const issues = validateState({ ...base, projectTitle: "  ", signature: { ...base.signature, accepted: true } });
  assert.ok(issues.some((i) => i.code === "title" && i.severity === "warn"));
  assert.ok(!issues.some((i) => i.code === "acceptance"));
});

/* ------------------------------------------------------------------ */
/* 5. Tiers, presets, modes                                            */
/* ------------------------------------------------------------------ */

test("tier selection drives totals and ignores unknown tier ids", () => {
  const base = createInitialState("web-design", "combined");
  assert.equal(getSelectedTier(base).id, "tier-2");
  const starter = selectTier(base, "tier-1");
  assert.equal(starter.selectedTierId, "tier-1");
  assert.equal(calculateTotals(starter).tierMinor, 240000);
  assert.equal(calculateTotals(starter).fmt.total, "$2,400.00");
  const growth = selectTier(starter, "tier-3");
  assert.equal(growth.selectedTierId, "tier-3");
  assert.equal(calculateTotals(growth).tierMinor, 890000);
  const unchanged = selectTier(growth, "tier-99");
  assert.equal(unchanged.selectedTierId, "tier-3");
  assert.equal(unchanged, growth, "invalid selection returns the same state object");
  assert.equal(getSelectedTier({ tiers: base.tiers, selectedTierId: "nope" }), null);
});

test("all six industry presets are complete, balanced and distinct", () => {
  assert.equal(PRESETS.length, 6);
  assert.deepEqual(PRESETS.map((p) => p.id), ["web-design", "brand-identity", "seo-retainer", "app-development", "video-production", "consulting"]);
  const titles = new Set();
  for (const preset of PRESETS) {
    assert.ok(preset.label.length > 2);
    assert.ok(preset.desc.length > 10);
    assert.ok(preset.projectTitle.length > 4);
    titles.add(preset.projectTitle);
    assert.equal(preset.tiers.length, 3, `${preset.id} has 3 tiers`);
    assert.equal(preset.tiers.filter((t) => t.recommended).length, 1, `${preset.id} has exactly one recommended tier`);
    for (const tier of preset.tiers) {
      assert.ok(tier.name && tier.timeline && tier.price > 0);
      assert.ok(tier.deliverables.length >= 5, `${preset.id} / ${tier.name} has rich deliverables`);
    }
    assert.equal(preset.addons.length, 4);
    for (const addon of preset.addons) assert.ok(addon.name && addon.price > 0);
    const ms = validateMilestones(preset.milestones);
    assert.equal(ms.valid, true, `${preset.id} milestones total 100%`);
    assert.ok(preset.milestones.length >= 2);
    for (const key of ["problem", "objectives", "approach", "timeline"]) {
      assert.ok(preset.narrative[key].length > 80, `${preset.id} narrative.${key} is substantive`);
    }
    assert.ok(preset.clauseOverrides.scope.length > 80, `${preset.id} has a tailored scope clause`);
    assert.ok(preset.clauseOverrides.revisions.length > 80, `${preset.id} has a tailored revision clause`);
  }
  assert.equal(titles.size, 6, "every preset has a distinct project title");
  assert.equal(getPreset("does-not-exist").id, "web-design");
  assert.equal(getPreset("consulting").label, "Consulting");
});

test("applyPreset swaps scope, tiers, schedule, narrative and clause defaults while preserving identity", () => {
  let state = createSampleState();
  state = addCustomClause(state, { title: "Custom NDA Rider", body: "Custom body text." });
  const before = state.provider.company;
  const next = applyPreset(state, "app-development");
  assert.equal(next.presetId, "app-development");
  assert.equal(next.projectTitle, "Mobile App Design & Development");
  assert.equal(next.provider.company, before, "provider identity preserved");
  assert.equal(next.client.company, "Meridian Dental Group", "client identity preserved");
  assert.equal(next.currency, "USD");
  assert.equal(next.docNumber, state.docNumber);
  assert.equal(next.mode, "combined");
  assert.equal(next.tiers[1].name, "Production MVP");
  assert.equal(next.tiers[1].price, "14500");
  assert.equal(next.selectedTierId, "tier-2");
  assert.equal(next.addons.every((a) => a.selected === false), true, "add-on selections reset");
  assert.equal(validateMilestones(next.milestones).valid, true);
  assert.equal(next.milestones.length, 4);
  assert.equal(next.depositPct, "25");
  assert.match(next.narrative.problem, /onboarding customers/);
  const scope = next.clauses.find((c) => c.id === "scope");
  assert.match(scope.body, /application package selected/);
  assert.ok(next.clauses.some((c) => c.custom && c.title === "Custom NDA Rider"), "custom clauses survive preset switch");
  const totals = calculateTotals(next);
  assert.equal(totals.totalMinor, 1450000);
  assert.equal(totals.depositMinor, 362500);

  // Unknown preset falls back to Web Design
  const fallback = applyPreset(next, "unknown-preset");
  assert.equal(fallback.presetId, "web-design");
  assert.equal(fallback.tiers[1].price, "4800");
});

test("setMode applies mode-appropriate clause defaults and preserves edits and custom clauses", () => {
  let state = createInitialState("web-design", "proposal");
  const enabledIds = (s) => s.clauses.filter((c) => c.enabled).map((c) => c.id);
  const proposalOn = enabledIds(state);
  assert.ok(proposalOn.includes("scope"));
  assert.ok(proposalOn.includes("payment"));
  assert.ok(proposalOn.includes("revisions"));
  assert.ok(proposalOn.includes("portfolio"));
  assert.ok(proposalOn.includes("client-responsibilities"));
  assert.ok(proposalOn.includes("validity"));
  assert.ok(proposalOn.includes("change-requests"));
  for (const id of ["ip", "confidentiality", "termination", "governing-law", "force-majeure", "independent-contractor"]) {
    assert.ok(!proposalOn.includes(id), `${id} is off by default in proposal mode`);
  }

  // Edit a clause body + add a custom clause, then switch to contract
  state = updateClause(state, "scope", { body: "Edited scope body." });
  state = addCustomClause(state, { title: "Custom Clause", body: "Custom body." });
  const contract = setMode(state, "contract");
  assert.equal(contract.mode, "contract");
  const contractOn = enabledIds(contract);
  for (const id of ["ip", "confidentiality", "termination", "governing-law", "force-majeure", "independent-contractor", "scope", "payment"]) {
    assert.ok(contractOn.includes(id), `${id} is on in contract mode`);
  }
  assert.ok(!contractOn.includes("validity"), "validity clause is off in contract mode");
  assert.ok(contractOn.some((id) => id.startsWith("custom-")), "custom clause stays enabled");
  assert.equal(contract.clauses.find((c) => c.id === "scope").body, "Edited scope body.", "edited body preserved across mode switch");

  const combined = setMode(contract, "combined");
  assert.ok(enabledIds(combined).includes("validity"));
  assert.ok(enabledIds(combined).includes("ip"));

  const backToProposal = setMode(combined, "proposal");
  assert.ok(!enabledIds(backToProposal).includes("ip"));

  // Manual toggle then re-apply mode defaults
  const toggled = updateClause(backToProposal, "ip", { enabled: true });
  assert.ok(enabledIds(toggled).includes("ip"));
  const resetDefaults = applyClauseModeDefaults(toggled);
  assert.ok(!enabledIds(resetDefaults).includes("ip"));
  assert.equal(getMode("contract").docKind, "Service Contract");
  assert.equal(getMode("nope").id, "combined");
  assert.equal(MODES.length, 3);
});

/* ------------------------------------------------------------------ */
/* 6. Clause library                                                   */
/* ------------------------------------------------------------------ */

test("clause library contains all required real clauses with mode defaults", () => {
  assert.ok(CLAUSE_LIBRARY.length >= 13);
  const ids = CLAUSE_LIBRARY.map((c) => c.id);
  for (const required of [
    "ip",
    "payment",
    "revisions",
    "confidentiality",
    "termination",
    "governing-law",
    "force-majeure",
    "independent-contractor",
    "portfolio",
    "client-responsibilities",
  ]) {
    assert.ok(ids.includes(required), `library includes ${required}`);
  }
  assert.equal(new Set(ids).size, ids.length, "clause ids are unique");
  for (const clause of CLAUSE_LIBRARY) {
    assert.ok(clause.title.length > 5);
    assert.ok(clause.body.length > 120, `${clause.id} body is substantive`);
    assert.equal(typeof clause.defaultModes.proposal, "boolean");
    assert.equal(typeof clause.defaultModes.contract, "boolean");
    assert.equal(typeof clause.defaultModes.combined, "boolean");
  }
  assert.match(CLAUSE_LIBRARY.find((c) => c.id === "ip").title, /Intellectual Property Transfer on Full Payment/);
  assert.match(CLAUSE_LIBRARY.find((c) => c.id === "payment").body, /late fee/i);
  assert.match(CLAUSE_LIBRARY.find((c) => c.id === "revisions").body, /rounds of consolidated revisions/i);

  const contractClauses = buildLibraryClauses("web-design", "contract");
  assert.equal(contractClauses.length, CLAUSE_LIBRARY.length);
  assert.equal(contractClauses.find((c) => c.id === "ip").enabled, true);
  assert.equal(contractClauses.find((c) => c.id === "validity").enabled, false);
  assert.equal(contractClauses.every((c) => c.custom === false), true);
  assert.match(contractClauses.find((c) => c.id === "scope").body, /design, build, and launch the website package/);
});

test("clause tokens interpolate live values and custom clause helpers behave", () => {
  const state = createSampleState();
  const payment = state.clauses.find((c) => c.id === "payment");
  const rendered = renderClauseText(payment.body, state);
  assert.match(rendered, /deposit of 40% of the total contract value/);
  const validity = state.clauses.find((c) => c.id === "validity");
  const renderedValidity = renderClauseText(validity.body, state);
  assert.match(renderedValidity, /open for acceptance for 30 days/);
  assert.match(renderedValidity, /quoted in USD/);
  assert.equal(renderClauseText("Hello {{clientName}} / {{providerName}} / {{unknown}}", state), "Hello Meridian Dental Group / Northlight Studio / {{unknown}}");
  assert.equal(renderClauseText("Deposit {{depositPct}}%", { depositPct: "33.5" }), "Deposit 33.5%");
  assert.equal(renderClauseText(null, state), "");

  let s = createInitialState("web-design", "combined");
  const baseLen = s.clauses.length;
  s = addCustomClause(s, { title: "Late Pickup Fee", body: "A fee of 100 applies." });
  assert.equal(s.clauses.length, baseLen + 1);
  const custom = s.clauses[s.clauses.length - 1];
  assert.equal(custom.custom, true);
  assert.equal(custom.enabled, true);
  assert.equal(custom.title, "Late Pickup Fee");

  s = updateClause(s, custom.id, { body: "Updated custom body.", enabled: false });
  assert.equal(s.clauses[s.clauses.length - 1].body, "Updated custom body.");
  assert.equal(s.clauses[s.clauses.length - 1].enabled, false);

  // Library clauses cannot be deleted
  const beforeDelete = s;
  s = removeClause(s, "ip");
  assert.equal(s, beforeDelete, "library clause deletion is a no-op");

  s = removeClause(s, custom.id);
  assert.equal(s.clauses.length, baseLen);

  // Reset restores the preset-specific default text
  let edited = updateClause(createInitialState("brand-identity", "combined"), "scope", { body: "Tampered", title: "Tampered" });
  edited = resetClause(edited, "scope");
  const scope = edited.clauses.find((c) => c.id === "scope");
  assert.match(scope.body, /brand identity package selected/);
  assert.equal(scope.title, "Scope of Work & Deliverables");
  assert.equal(resetClause(edited, "does-not-exist"), edited);

  // Custom clauses are capped
  let many = createInitialState("web-design", "combined");
  for (let i = 0; i < 20; i++) many = addCustomClause(many, { title: `C${i}`, body: "b" });
  assert.equal(many.clauses.filter((c) => c.custom).length, 12, "custom clauses capped at 12");
});

/* ------------------------------------------------------------------ */
/* 7. Normalization, sample & JSON project files                       */
/* ------------------------------------------------------------------ */

test("normalizeState sanitizes hostile, malformed and oversized input", () => {
  const def = normalizeState(null);
  assert.equal(def.mode, "combined");
  assert.equal(def.presetId, "web-design");
  assert.equal(def.tiers.length, 3);
  assert.equal(def.clauses.length, CLAUSE_LIBRARY.length);
  assert.equal(validateMilestones(def.milestones).valid, true);
  assert.equal(isIsoDate(def.date), true);
  assert.equal(def.provider.website, "");

  const hostile = normalizeState({
    mode: "weird",
    presetId: "nope",
    currency: "XYZ",
    date: "2026-02-31",
    validityDays: "9999",
    taxPct: "250",
    depositPct: "-5",
    taxLabel: "",
    projectTitle: 12345,
    tiers: "not-an-array",
    addons: Array.from({ length: 50 }, (_, i) => ({ name: `Addon ${i}`, price: "5", selected: true })),
    milestones: Array.from({ length: 30 }, () => ({ label: "Slice", pct: "5" })),
    provider: { name: 123, company: null, email: ["x"] },
    client: "nope",
    narrative: { problem: 42 },
    clauses: [
      { id: "ip", enabled: false, body: "Custom IP body" },
      { id: "custom-a", title: "Custom One", body: "Body one", enabled: true },
      ...Array.from({ length: 30 }, (_, i) => ({ id: `extra-${i}`, title: `Extra ${i}`, body: "x" })),
    ],
    signature: { accepted: "yes", provider: { name: "P", date: "bad-date" } },
  });
  assert.equal(hostile.mode, "combined");
  assert.equal(hostile.presetId, "web-design");
  assert.equal(hostile.currency, "USD");
  assert.equal(hostile.date, def.date, "invalid date replaced with today");
  assert.equal(hostile.validityDays, "365");
  assert.equal(hostile.taxPct, "100");
  assert.equal(hostile.depositPct, "0");
  assert.equal(hostile.taxLabel, "Tax");
  assert.equal(hostile.projectTitle, "12345");
  assert.equal(hostile.tiers.length, 3);
  assert.equal(hostile.tiers[1].name, "Business Site", "non-array tiers fall back to preset");
  assert.equal(hostile.addons.length, 24, "add-ons capped at 24");
  assert.equal(hostile.milestones.length, 16, "milestones capped at 16");
  assert.equal(hostile.provider.name, "123");
  assert.equal(hostile.provider.company, "");
  assert.equal(hostile.provider.email, "x");
  assert.equal(hostile.client.company, "");
  assert.equal(hostile.narrative.problem, "42");
  const ip = hostile.clauses.find((c) => c.id === "ip");
  assert.equal(ip.enabled, false);
  assert.equal(ip.body, "Custom IP body");
  assert.equal(hostile.clauses.filter((c) => c.custom).length, 12, "custom clauses capped at 12");
  assert.equal(hostile.clauses.find((c) => c.custom).title, "Custom One");
  assert.equal(hostile.signature.accepted, true);
  assert.equal(hostile.signature.provider.date, hostile.date, "invalid signer date falls back to document date");

  // Duplicate or unknown selectedTierId falls back to the recommended tier
  const sel = normalizeState({ tiers: [{ id: "dup", name: "A" }, { id: "dup", name: "B", recommended: true }, { id: "dup", name: "C" }], selectedTierId: "dup" });
  assert.deepEqual(sel.tiers.map((t) => t.id), ["tier-1", "tier-2", "tier-3"]);
  assert.equal(sel.selectedTierId, "tier-2");

  // Empty milestones and add-ons arrays are preserved (explicit user intent)
  const emptyArrays = normalizeState({ milestones: [], addons: [] });
  assert.deepEqual(emptyArrays.milestones, []);
  assert.deepEqual(emptyArrays.addons, []);
  assert.equal(canExport(emptyArrays).ok, false);
});

test("JSON project export and import round-trips cleanly and rejects bad files", () => {
  const sample = createSampleState();
  const json = buildProjectJson(sample);
  const parsedRaw = JSON.parse(json);
  assert.equal(parsedRaw.tool, "ForgeDesk Proposal & Contract Studio");
  assert.equal(parsedRaw.formatVersion, FORMAT_VERSION);
  assert.ok(isIsoDate(parsedRaw.exportedAt.slice(0, 10)));
  assert.equal(parsedRaw.state.selectedTierId, "tier-2");
  assert.equal(parsedRaw.state.taxPct, "8.25");

  const round = parseProjectJson(json);
  assert.equal(round.ok, true);
  assert.equal(round.error, null);
  assert.deepEqual(round.state, normalizeState(sample));

  // Raw state objects (without wrapper) are accepted
  const rawState = parseProjectJson(JSON.stringify(sample));
  assert.equal(rawState.ok, true);
  assert.equal(rawState.state.projectTitle, sample.projectTitle);

  assert.equal(parseProjectJson("{bad json").ok, false);
  assert.match(parseProjectJson("{bad json").error, /^Invalid JSON/);
  assert.equal(parseProjectJson("[]").ok, false);
  assert.equal(parseProjectJson("null").ok, false);
  assert.equal(parseProjectJson('"text"').ok, false);
  assert.equal(parseProjectJson(JSON.stringify({ tool: "Some Other Tool", data: 1 })).ok, false);
  assert.equal(parseProjectJson("").ok, false);
});

test("createSampleState is complete, export-ready and mathematically consistent", () => {
  const sample = createSampleState();
  const gate = canExport(sample);
  assert.equal(gate.ok, true);
  assert.equal(gate.warnings.length, 0, "sample has no warnings");
  assert.equal(sample.provider.company, "Northlight Studio");
  assert.equal(sample.client.company, "Meridian Dental Group");
  assert.equal(sample.signature.accepted, true);
  assert.equal(sample.signature.provider.signature, "Avery Chen");
  assert.equal(sample.signature.client.signature, "Jordan Patel");
  assert.equal(sample.addons.filter((a) => a.selected).length, 2);
  assert.equal(providerDisplayName(sample), "Northlight Studio");
  assert.equal(clientDisplayName(sample), "Meridian Dental Group");
  assert.equal(providerDisplayName({}), "Your Studio");
  assert.equal(clientDisplayName({}), "Client Name");
});

/* ------------------------------------------------------------------ */
/* 8. Exports: preview HTML, standalone HTML, Markdown, summary        */
/* ------------------------------------------------------------------ */

test("preview and document HTML escape every user-controlled field", () => {
  const xss = "<script>window.__xss=1</script>";
  const img = `<img src=x onerror="window.__xss=2">`;
  const svg = `<svg onload=window.__xss=3>`;
  const state = createSampleState();
  state.projectTitle = `${xss} Project`;
  state.client.company = img;
  state.provider.name = svg;
  state.provider.address = "Line1 <b>bold</b>\nLine2";
  state.narrative.problem = `Problem ${xss}\n- Bullet ${img}`;
  state.tiers[1].name = `${xss} Tier`;
  state.tiers[1].deliverables = `${img}\n- ${svg}`;
  state.addons[1].name = `${xss} Addon`;
  state.clauses[0].body = `Clause ${xss} and ${img}`;
  state.signature.provider.signature = `${xss}`;
  state.signature.client.name = img;

  const preview = buildPreviewHtml(state);
  assert.ok(!preview.includes("<script>window.__xss"));
  assert.ok(!preview.includes("<img src=x"));
  assert.ok(!preview.includes("<svg onload"));
  assert.ok(!preview.includes("<b>bold</b>"));
  assert.ok(preview.includes("&lt;script&gt;window.__xss=1&lt;/script&gt;"));
  assert.ok(preview.includes("&lt;img src=x onerror=&quot;window.__xss=2&quot;&gt;"));
  assert.ok(preview.includes("Line1 &lt;b&gt;bold&lt;/b&gt;<br>Line2"));
  // Only tags emitted by the builder itself remain
  const allowedTags = new Set(["div", "header", "section", "h3", "p", "ul", "li", "br", "table", "colgroup", "col", "thead", "tbody", "tr", "th", "td", "strong", "span", "footer"]);
  const tags = [...preview.matchAll(/<\/?([a-zA-Z0-9]+)/g)].map((m) => m[1].toLowerCase());
  for (const tag of tags) assert.ok(allowedTags.has(tag), `unexpected tag <${tag}> in preview output`);

  // Contract-only mode omits narrative sections; proposal mode keeps them
  const contractState = setMode(createSampleState(), "contract");
  const contractHtml = buildPreviewHtml(contractState);
  assert.ok(contractHtml.includes("Scope of Deliverables"));
  assert.ok(!contractHtml.includes("Overview &amp; The Challenge"));
  assert.ok(!contractHtml.includes("Investment Packages"));
  assert.ok(!contractHtml.includes("Proposal Validity &amp; Acceptance"), "proposal-only clause is off in contract mode");
  const proposalState = setMode(createSampleState(), "proposal");
  const proposalHtml = buildPreviewHtml(proposalState);
  assert.ok(proposalHtml.includes("Investment Packages"));
  assert.ok(proposalHtml.includes("Overview &amp; The Challenge"));
  assert.ok(proposalHtml.includes("PROPOSAL"));
});

test("preview document contains every required section and reflects invalid schedules", () => {
  const sample = createSampleState();
  const html = buildPreviewHtml(sample);
  for (const needle of [
    "PROPOSAL &amp; CONTRACT",
    "Northlight Studio",
    "Meridian Dental Group",
    "Website Design &amp; Development",
    "No. PC-2026-014",
    "Valid until:",
    "Overview &amp; The Challenge",
    "Objectives &amp; Success Criteria",
    "Our Approach",
    "Timeline Summary",
    "Investment Packages",
    "Business Site",
    "Recommended",
    "Selected",
    "Optional Add-ons Included",
    "SEO Foundation",
    "Investment Summary",
    "Total contract value",
    "$6,072.83",
    "$2,429.13",
    "$3,643.70",
    "Payment Schedule",
    "Terms &amp; Conditions",
    "Intellectual Property Transfer on Full Payment",
    "Acceptance &amp; Signatures",
    "Typed Signature",
    "Avery Chen",
    "Jordan Patel",
    "Client acceptance recorded.",
    "not legal advice",
    "not cryptographic or qualified electronic signatures",
  ]) {
    assert.ok(html.includes(needle), `preview HTML includes "${needle}"`);
  }

  const broken = {
    ...sample,
    milestones: [{ id: "m1", label: "Deposit", pct: "55", trigger: "On signing" }],
    signature: { ...sample.signature, accepted: false },
  };
  const brokenHtml = buildPreviewHtml(broken);
  assert.ok(brokenHtml.includes("Schedule incomplete:"));
  assert.ok(brokenHtml.includes("45% still unallocated"));
  assert.ok(brokenHtml.includes("Awaiting Client acceptance."), "unchecked acceptance is visible in the document");
  assert.ok(!brokenHtml.includes("Client acceptance recorded."));
});

test("standalone HTML export is self-contained, print-ready and escaped", () => {
  const state = createSampleState();
  state.projectTitle = `Launch <script>window.__s=1</script> & Co`;
  const html = buildStandaloneHtml(state);
  assert.ok(html.startsWith("<!doctype html>"));
  assert.ok(html.includes('<html lang="en">'));
  assert.ok(html.includes("@media print"));
  assert.ok(html.includes("@page { size: A4;"));
  assert.ok(html.includes('id="pcPrintBtn"'));
  assert.ok(html.includes("Northlight Studio"));
  assert.ok(html.includes("Launch &lt;script&gt;window.__s=1&lt;/script&gt; &amp; Co"));
  assert.ok(!html.includes("<script>window.__s=1</script>"));
  assert.ok(!html.includes("http://"));
  assert.ok(!html.includes("https://"), "no external runtime assets or CDNs");
  assert.ok(!html.includes('rel="stylesheet"'));
  // The only <script> is the inline print helper.
  const scriptOpens = (html.match(/<script>/g) || []).length;
  assert.equal(scriptOpens, 1);
  assert.ok(html.trim().endsWith("</html>"));
});

test("Markdown export covers all sections, tables, disclaimers and escapes hostile markup", () => {
  const sample = createSampleState();
  const md = buildMarkdown(sample);
  for (const needle of [
    "# Website Design & Development",
    "**Proposal & Contract** · Prepared by **Northlight Studio** for **Meridian Dental Group**",
    "## Overview & The Challenge",
    "## Objectives & Success Criteria",
    "## Investment Packages",
    "| Package | Investment | Timeline | Status |",
    "| **Business Site** | **$4,800.00** | 4 weeks | Selected · Recommended |",
    "### Business Site",
    "- Up to 8 responsive pages",
    "## Optional Add-ons Included",
    "| SEO Foundation | $450.00 |",
    "## Investment Summary",
    "| **Total contract value** | **$6,072.83** |",
    "| Deposit due now (40%) | $2,429.13 |",
    "| Balance due (60%) | $3,643.70 |",
    "## Payment Schedule",
    "| 1 | Deposit | Due on signing to reserve the project slot | 40% | $2,429.13 |",
    "## Terms & Conditions",
    "### 1. Scope of Work & Deliverables",
    "### 3. Revision Limit",
    "## Acceptance & Signatures",
    "| Typed signature | Avery Chen | Jordan Patel |",
    "- [x] Client accepts this proposal & contract",
    "not legal advice",
    "not cryptographic or qualified electronic signatures",
  ]) {
    assert.ok(md.includes(needle), `markdown includes "${needle}"`);
  }
  assert.ok(!md.includes("Payment schedule totals"), "valid schedule adds no warning");

  // Pipes are escaped in table cells; HTML tags are neutralized everywhere
  const hostile = createSampleState();
  hostile.projectTitle = `<script>window.__m=1</script>`;
  hostile.tiers[1].name = "Pro | Plan";
  hostile.tiers[1].deliverables = "<b>Bold</b> deliverable\n- Second";
  hostile.client.company = "ACME | Co <img src=x>";
  const hmd = buildMarkdown(hostile);
  assert.ok(!hmd.includes("<script>window.__m=1</script>"));
  assert.ok(hmd.includes("&lt;script&gt;window.__m=1&lt;/script&gt;"));
  assert.ok(hmd.includes("Pro \\| Plan"), "pipe escaped inside table cells");
  assert.ok(hmd.includes("ACME | Co &lt;img src=x&gt;"), "hostile client name neutralized in prose");
  assert.ok(hmd.includes("| **Pro \\| Plan** |"), "hostile tier name escaped inside the comparison table");
  assert.ok(!hmd.includes("<b>Bold</b>"));

  // Invalid milestones add a warning blockquote and unchecked acceptance renders [ ]
  const invalid = { ...createSampleState(), milestones: [{ id: "m1", label: "Deposit", pct: "80", trigger: "" }], signature: { ...sample.signature, accepted: false } };
  const imd = buildMarkdown(invalid);
  assert.ok(imd.includes("> **Warning:** Payment schedule totals 80%"));
  assert.ok(imd.includes("- [ ] Client accepts this"));

  // Contract-only markdown skips narrative and package comparison
  const contractMd = buildMarkdown(setMode(sample, "contract"));
  assert.ok(contractMd.includes("## Scope of Deliverables"));
  assert.ok(!contractMd.includes("## Investment Packages"));
  assert.ok(!contractMd.includes("## Overview & The Challenge"));
});

test("plain-text summary reports key figures, milestone status and export readiness", () => {
  const sample = createSampleState();
  const sum = buildSummary(sample);
  for (const needle of [
    "PROJECT SUMMARY — Website Design & Development",
    "Document: Proposal & Contract · No. PC-2026-014",
    "Provider: Northlight Studio (Avery Chen)",
    "Client: Meridian Dental Group (Jordan Patel)",
    "Selected package: Business Site — $4,800.00 (4 weeks)",
    "Add-ons: SEO Foundation ($450.00), Care Plan (3 months) ($360.00)",
    "Subtotal: $5,610.00",
    "Sales Tax (8.25%): $462.83",
    "Total contract value: $6,072.83",
    "Deposit due now (40%): $2,429.13",
    "Balance due (60%): $3,643.70",
    "1. Deposit — 40% ($2,429.13) · Due on signing to reserve the project slot",
    "Milestone check: PASS — totals exactly 100%",
    "Signature status: Client acceptance checkbox confirmed",
    "Export status: Ready to export",
    "Not legal advice",
  ]) {
    assert.ok(sum.includes(needle), `summary includes "${needle}"`);
  }

  const bad = { ...sample, milestones: [{ id: "m1", label: "Deposit", pct: "70", trigger: "" }] };
  const badSum = buildSummary(bad);
  assert.ok(badSum.includes("Milestone check: FAIL"));
  assert.ok(badSum.includes("Export status: Blocked — 1 blocking issue"));
});

test("slugify and document file naming produce safe ASCII filenames", () => {
  assert.equal(slugify("Website Design & Development!"), "website-design-development");
  assert.equal(slugify("  Café   Crème — 2026  "), "cafe-creme-2026");
  assert.equal(slugify("🚀🚀🚀"), "");
  assert.equal(documentBaseName(createSampleState(), "pdf"), "proposal-contract-website-design-development.pdf");
  assert.equal(documentBaseName({ mode: "contract", projectTitle: "SEO Audit" }, "md"), "contract-seo-audit.md");
  assert.equal(documentBaseName({ mode: "proposal", projectTitle: "" }, "html"), "proposal-project.html");
});

/* ------------------------------------------------------------------ */
/* 9. PDF builder                                                      */
/* ------------------------------------------------------------------ */

test("PDF text helpers transliterate Unicode to ASCII and escape literal strings", () => {
  assert.equal(toPdfAscii("₹1,200 — €50 £20 Café ✓"), "INR 1,200 - EUR 50 GBP 20 Cafe v");
  assert.equal(toPdfAscii("Rocket 🚀 test"), "Rocket ? test");
  assert.equal(toPdfAscii("“Smart” ‘quotes’ …"), '"Smart" \'quotes\' ...');
  assert.equal(toPdfAscii("Line1\r\nLine2"), "Line1\nLine2");
  assert.equal(pdfLiteral("a (b) c\\d"), "a \\(b\\) c\\\\d");
  assert.equal(pdfLiteral("line1\nline2"), "line1 line2");
  assert.ok(measureText("Hello", 10, false) > 20 && measureText("Hello", 10, false) < 30);
  assert.ok(measureText("Hello", 10, true) > measureText("Hello", 10, false));
  const wrapped = wrapPdfText("The quick brown fox jumps over the lazy dog again and again", 80, 9, false);
  assert.ok(wrapped.length >= 3);
  for (const line of wrapped) assert.ok(measureText(line, 9, false) <= 80.5, `line fits width: ${line}`);
  assert.deepEqual(wrapPdfText("", 100, 9, false), [""]);
  const hardBreak = wrapPdfText("Supercalifragilisticexpialidocious", 30, 9, false);
  assert.ok(hardBreak.length >= 2, "long unbroken words are hard-wrapped");
  for (const line of hardBreak) assert.ok(measureText(line, 9, false) <= 30.5);
});

test("buildProposalPdf emits a structurally valid PDF for the default state", () => {
  const state = createInitialState("web-design", "combined");
  const result = buildProposalPdf(state);
  assert.ok(result.bytes instanceof Uint8Array);
  assert.ok(result.filename.endsWith(".pdf"));
  assert.match(result.filename, /^proposal-contract-[a-z0-9-]+\.pdf$/);
  assert.ok(result.pageCount >= 1);
  const { text, declaredCount } = verifyPdfStructure(result.bytes);
  assert.equal(declaredCount, result.pageCount);
  assert.equal(readPdfPageCount(result.bytes), result.pageCount);
  assert.ok(text.includes("/Title (Proposal & Contract - Website Design & Development"));
  assert.ok(text.includes("(Page 1 of "));
  assert.ok(text.includes("Business Site"));
  assert.ok(text.includes("USD 4,800.00"));
  assert.ok(text.includes("USD 1,920.00"));
  assert.ok(text.includes("USD 2,880.00"));
  assert.ok(text.includes("PREPARED FOR CLIENT NAME"));
  assert.ok(text.includes("Not legal advice"));
  // Every byte must be printable ASCII (no broken font glyphs)
  for (const b of result.bytes) assert.ok(b <= 127, "PDF output is pure ASCII");
});

test("PDF export of the sample carries full content, exact money and signature block", () => {
  const sample = createSampleState();
  const { bytes, pageCount } = buildProposalPdf(sample);
  const { text, declaredCount } = verifyPdfStructure(bytes);
  assert.equal(declaredCount, pageCount);
  assert.ok(pageCount >= 2, "sample combined document spans multiple pages");
  for (const needle of [
    "Northlight Studio",
    "Meridian Dental Group",
    "Website Design & Development",
    "PC-2026-014",
    "OVERVIEW & THE CHALLENGE",
    "INVESTMENT PACKAGES",
    "Business Site",
    "RECOMMENDED",
    "SELECTED",
    "USD 4,800.00",
    "USD 450.00",
    "USD 360.00",
    "INVESTMENT SUMMARY",
    "USD 5,610.00",
    "Sales Tax \\(8.25%\\)",
    "USD 462.83",
    "USD 6,072.83",
    "USD 2,429.13",
    "USD 3,643.70",
    "PAYMENT SCHEDULE",
    "Due on signing to reserve",
    "TERMS & CONDITIONS",
    "Intellectual Property Transfer on Full Payment",
    "not cryptographic or qualified electronic signatures",
    "ACCEPTANCE & SIGNATURES",
    "Avery Chen",
    "Jordan Patel",
    "Founder & Creative Director",
    "Client acceptance recorded.",
    "Page 1 of ",
  ]) {
    assert.ok(text.includes(needle), `PDF contains "${needle}"`);
  }
  for (let p = 1; p <= pageCount; p++) {
    assert.ok(text.includes(`(Page ${p} of ${pageCount})`), `footer present for page ${p}`);
  }
});

test("PDF builder paginates long narratives, clauses, tables and tier lists without truncation", () => {
  const state = createSampleState();
  const longPara = "This paragraph is intentionally repeated to exercise automatic pagination across multiple pages and verify that wrapped narrative text is never clipped at the bottom margin of a page. ".repeat(4).trim();
  state.narrative.problem = Array.from({ length: 14 }, (_, i) => `Paragraph ${i + 1}: ${longPara}`).join("\n\n");
  state.narrative.objectives = Array.from({ length: 30 }, (_, i) => `- Objective ${i + 1}: ${longPara.slice(0, 110)}`).join("\n");
  state.narrative.approach = Array.from({ length: 10 }, () => longPara).join("\n\n");
  state.narrative.timeline = Array.from({ length: 12 }, (_, i) => `Week ${i + 1}: ${longPara.slice(0, 120)}`).join("\n");
  state.clauses = state.clauses.map((c) => ({ ...c, enabled: true, body: `${c.body} ${longPara}` }));
  state.addons = Array.from({ length: 20 }, (_, i) => ({ id: `a-${i}`, name: `Add-on item ${i + 1} with a longer descriptive label`, price: "125.5", selected: true }));
  state.milestones = Array.from({ length: 16 }, (_, i) => ({ id: `m-${i}`, label: `Milestone ${i + 1}`, pct: "6.25", trigger: `Due on completion of phase ${i + 1}` }));
  state.tiers = state.tiers.map((t) => ({ ...t, deliverables: Array.from({ length: 22 }, (_, i) => `Deliverable ${i + 1} for ${t.name} with descriptive wording`).join("\n") }));

  const { bytes, pageCount } = buildProposalPdf(state);
  const { text, declaredCount } = verifyPdfStructure(bytes);
  assert.equal(declaredCount, pageCount);
  assert.ok(pageCount >= 6, `expected many pages, got ${pageCount}`);
  assert.ok(text.includes("(Page 1 of " + pageCount + ")"));
  assert.ok(text.includes(`(Page ${pageCount} of ${pageCount})`));
  // Tail content must survive to the final pages
  assert.ok(text.includes("ACCEPTANCE & SIGNATURES"), "signature section present");
  assert.ok(text.includes("E-signature & legal notice:"), "disclaimer present");
  assert.ok(text.includes("Add-on item 20"), "last add-on row rendered");
  assert.ok(text.includes("Milestone 16"), "last milestone row rendered");
  assert.ok(text.includes("Deliverable 22"), "last deliverable of each tier rendered");
  assert.ok(text.includes("(13.) Tj ET"), "clause number 13 rendered");
  assert.ok(text.includes("Change Requests & Additional Work"), "last clause title rendered");
  // Continuation pages carry the running header
  const contHeaders = (text.match(/\(Website Design & Development - PC-2026-014\) Tj ET/g) || []).length;
  assert.ok(contHeaders >= pageCount - 1, "every continuation page has a running header");

  const bytesOnly = buildProposalPdfBytes(state);
  assert.ok(bytesOnly instanceof Uint8Array);
  assert.ok(decodePdf(bytesOnly).startsWith("%PDF-1.4"));

  // Extremely long tier deliverable lists trigger the stacked layout fallback without clipping.
  const stacked = createSampleState();
  stacked.tiers = stacked.tiers.map((t) => ({
    ...t,
    deliverables: Array.from({ length: 42 }, (_, i) => `Deliverable ${i + 1} for ${t.name} with descriptive wording`).join("\n"),
  }));
  const stackedRes = buildProposalPdf(stacked);
  const st = decodePdf(stackedRes.bytes);
  verifyPdfStructure(stackedRes.bytes);
  assert.ok(stackedRes.pageCount >= 4);
  assert.ok(st.includes("Deliverable 42 for E-Commerce Growth with descriptive wording"), "stacked fallback keeps the final deliverable intact");
  assert.ok(st.includes("ACCEPTANCE & SIGNATURES"));
});

test("PDF builder handles contract-only, proposal-only, invalid schedule and empty tiers", () => {
  const sample = createSampleState();

  const contract = buildProposalPdf(setMode(sample, "contract"));
  const ct = decodePdf(contract.bytes);
  verifyPdfStructure(contract.bytes);
  assert.ok(ct.includes("SERVICE CONTRACT"));
  assert.ok(ct.includes("SCOPE OF DELIVERABLES"));
  assert.ok(ct.includes("USD 4,800.00"));
  assert.ok(!ct.includes("OVERVIEW & THE CHALLENGE"));
  assert.ok(!ct.includes("INVESTMENT PACKAGES"));
  assert.ok(contract.filename.startsWith("contract-"));
  // Contract mode turns the validity clause off
  assert.ok(!ct.includes("Proposal Validity & Acceptance"));

  const proposal = buildProposalPdf(setMode(sample, "proposal"));
  const pt = decodePdf(proposal.bytes);
  verifyPdfStructure(proposal.bytes);
  assert.ok(pt.includes("(PROPOSAL)"));
  assert.ok(pt.includes("INVESTMENT PACKAGES"));
  assert.ok(!pt.includes("Intellectual Property Transfer on Full Payment"));
  assert.ok(pt.includes("Proposal Validity & Acceptance"));
  assert.ok(proposal.filename.startsWith("proposal-website-design"));

  // Invalid schedule still builds a valid file with an explicit warning (UI blocks the download).
  const broken = { ...sample, milestones: [{ id: "m1", label: "Deposit", pct: "55", trigger: "On signing" }] };
  const brokenPdf = buildProposalPdf(broken);
  const bt = decodePdf(brokenPdf.bytes);
  verifyPdfStructure(brokenPdf.bytes);
  assert.ok(bt.includes("Schedule incomplete:"));
  assert.ok(bt.includes("45% still unallocated"));

  // No milestones at all
  const noMs = buildProposalPdf({ ...sample, milestones: [] });
  assert.ok(decodePdf(noMs.bytes).includes("No milestones have been defined."));
  verifyPdfStructure(noMs.bytes);

  // Missing selected tier (raw state that bypasses normalization fallback)
  const noTier = buildProposalPdf({ ...setMode(sample, "contract"), selectedTierId: "nope" });
  const nt = decodePdf(noTier.bytes);
  verifyPdfStructure(noTier.bytes);
  assert.ok(nt.includes("No package tier is selected."));
  assert.ok(nt.includes("USD 0.00"), "zero-value summary still renders cleanly");
});

test("PDF builder is injection-safe and survives hostile Unicode and symbols", () => {
  const sample = createSampleState();
  sample.projectTitle = "Evil) Tj ET (hack";
  sample.client.company = "Café ₹ € £ — ✓ 🚀 中文";
  sample.provider.name = "O'Brien & Sons (Studio) \\ Co";
  sample.clauses[0].body = "Payload ) Tj ET (x) \\ \n- bullet ) ( 🚀";
  const { bytes } = buildProposalPdf(sample);
  const { text } = verifyPdfStructure(bytes);
  assert.ok(text.includes("Evil\\) Tj ET \\(hack"), "parentheses in user text are escaped inside PDF literals");
  assert.ok(text.includes("O'Brien & Sons \\(Studio\\) \\\\ Co"));
  assert.ok(text.includes("Café INR EUR GBP - v ? ??") || text.includes("Cafe INR EUR GBP - v ? ??"), "unicode transliterated safely");
  assert.ok(text.includes("Payload \\) Tj ET \\(x\\) \\\\"));
  for (const b of bytes) assert.ok(b <= 127, "no non-ASCII bytes leak into the PDF");

  // Emoji-only and huge single-word values do not break layout
  const weird = createSampleState();
  weird.projectTitle = "🚀🚀🚀 " + "A".repeat(400);
  weird.tiers[1].name = "B".repeat(300);
  weird.tiers[1].timeline = "C".repeat(250);
  weird.tiers[1].deliverables = "D".repeat(600);
  const res = buildProposalPdf(weird);
  verifyPdfStructure(res.bytes);
  assert.ok(res.pageCount >= 1);
});
