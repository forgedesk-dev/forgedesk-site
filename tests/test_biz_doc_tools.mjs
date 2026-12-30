import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateRates,
  formatMoney as formatRateMoney,
  ratesToSummaryText,
  ratesToCsv,
} from "../site/tools/freelance-rate-calculator/calc.js";

import {
  escapeHtml,
  sanitizeUrl,
  markdownToHtml,
  buildStandaloneHtml,
} from "../site/tools/markdown-studio/tool.js";

import {
  DAYS,
  generateTimeSlots,
  getPomodoroHint,
  slotKey,
  aggregateWeeklyHours,
  csvEscape,
  timetableToCsv,
} from "../site/tools/study-timetable/tool.js";

// ============================================================
// T005: Freelance Rate, Project Quote & Retainer Calculator
// ============================================================

test("calculateRates computes net gross-up, expenses, profit buffer, project quote, and retainer accurately", () => {
  const res = calculateRates({
    currency: "USD",
    targetMonthlyNet: 5000,
    taxReservePct: 20,
    monthlyExpenses: 1000,
    workingWeeksPerYear: 48,
    billableHoursPerWeek: 25,
    profitMarginPct: 20,
    projectHours: 40,
    retainerHoursPerMonth: 20,
    retainerDiscountPct: 10,
  });

  // annualNet = 60000; preTax = 60000 / 0.8 = 75000; tax = 15000
  assert.equal(res.annualNetTarget, 60000);
  assert.equal(res.annualPreTaxIncome, 75000);
  assert.equal(res.annualTaxReserve, 15000);
  assert.equal(res.annualExpenses, 12000);
  // base = 87000; gross = 87000 / 0.8 = 108750; profit = 21750
  assert.equal(res.annualBaseRevenue, 87000);
  assert.equal(res.annualGrossRevenue, 108750);
  assert.equal(res.annualProfitBuffer, 21750);
  // hours = 48 * 25 = 1200
  assert.equal(res.annualBillableHours, 1200);
  assert.equal(res.breakEvenHourlyRate, 72.5);
  assert.equal(res.recommendedHourlyRate, 90.63);
  assert.equal(res.dayRate, 725.04);
  assert.equal(res.projectQuote, 3625.2);
  assert.equal(res.retainerHourlyRate, 81.57);
  assert.equal(res.retainerMonthlyFee, 1631.4);
  assert.equal(res.retainerBelowBreakEven, false);
});

test("calculateRates clamps extreme/negative/invalid inputs safely and flags below-break-even retainers", () => {
  const edge = calculateRates({
    currency: "ZZZ",
    targetMonthlyNet: -500,
    taxReservePct: 150,
    monthlyExpenses: "not-a-number",
    workingWeeksPerYear: 0,
    billableHoursPerWeek: -10,
    profitMarginPct: 99,
    projectHours: -5,
    retainerHoursPerMonth: 20,
    retainerDiscountPct: 80,
  });

  assert.equal(edge.input.currency, "USD");
  assert.equal(edge.input.targetMonthlyNet, 0);
  assert.equal(edge.input.taxReservePct, 90);
  assert.equal(edge.input.monthlyExpenses, 0);
  assert.equal(edge.input.workingWeeksPerYear, 1);
  assert.equal(edge.input.billableHoursPerWeek, 1);
  assert.equal(edge.input.profitMarginPct, 90);
  assert.equal(edge.input.retainerDiscountPct, 50);
  assert.equal(edge.annualGrossRevenue, 0);
  assert.ok(Number.isFinite(edge.recommendedHourlyRate));

  const riskyRetainer = calculateRates({
    targetMonthlyNet: 4000,
    taxReservePct: 25,
    monthlyExpenses: 500,
    workingWeeksPerYear: 46,
    billableHoursPerWeek: 25,
    profitMarginPct: 10,
    retainerHoursPerMonth: 20,
    retainerDiscountPct: 30,
  });
  assert.equal(riskyRetainer.retainerBelowBreakEven, true);
  assert.ok(riskyRetainer.retainerMonthlyProfitAboveBreakEven < 0);
});

test("rate exports format currency, summary text, and CSV cleanly", () => {
  const res = calculateRates({ currency: "INR", targetMonthlyNet: 100000, taxReservePct: 20, monthlyExpenses: 10000 });
  assert.match(formatRateMoney(1000, "INR"), /₹/);
  const summary = ratesToSummaryText(res, "INR");
  assert.match(summary, /Currency: INR/);
  assert.match(summary, /Recommended Hourly Rate:/);
  const csv = ratesToCsv(res, "INR");
  assert.match(csv, /^Metric,Value,Unit\/Note/m);
  assert.match(csv, /Recommended Hourly Rate,/);
});

// ============================================================
// T008: Markdown to Clean HTML / Print-PDF Studio
// ============================================================

test("escapeHtml and sanitizeUrl block XSS vectors and allow only http/https/mailto", () => {
  assert.equal(escapeHtml(`<script>"alert('x')" &</script>`), "&lt;script&gt;&quot;alert(&#39;x&#39;)&quot; &amp;&lt;/script&gt;");

  assert.equal(sanitizeUrl("https://example.com/a?x=1"), "https://example.com/a?x=1");
  assert.equal(sanitizeUrl("http://example.org"), "http://example.org/");
  assert.equal(sanitizeUrl("mailto:hi@example.com"), "mailto:hi@example.com");

  assert.equal(sanitizeUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeUrl("JaVaScRiPt:alert(1)"), null);
  assert.equal(sanitizeUrl("java\tscript:alert(1)"), null);
  assert.equal(sanitizeUrl("javascript&#58;alert(1)"), null);
  assert.equal(sanitizeUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(sanitizeUrl("vbscript:msgbox(1)"), null);
  assert.equal(sanitizeUrl("//evil.example/x"), null);
});

test("markdownToHtml escapes raw script tags and neutralizes malicious links", () => {
  const md = [
    "# Title <script>alert(1)</script>",
    "",
    "Click [evil](javascript:alert(1)) or [obfuscated](java\tscript:alert(2)) or [encoded](javascript&#58;alert(3)).",
    "Also [ok](https://example.com) and [mail](mailto:test@example.com).",
    'Attr breakout [bad](https://example.com" onclick="alert(1)).',
    "<img src=x onerror=alert(1)>",
  ].join("\n");

  const html = markdownToHtml(md);
  assert.doesNotMatch(html, /<script>/i);
  assert.doesNotMatch(html, /<img/i);
  assert.doesNotMatch(html, /href\s*=\s*"javascript:/i);
  assert.doesNotMatch(html, /href\s*=\s*"java\tscript:/i);
  assert.doesNotMatch(html, /<a\b[^>]*\bon\w+\s*=/i);
  assert.equal((html.match(/<a\b/gi) || []).length, 2);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /href="https:\/\/example\.com\/" target="_blank" rel="noopener noreferrer">ok<\/a>/);
  assert.match(html, /href="mailto:test@example\.com">mail<\/a>/);
});

test("markdownToHtml renders headings, formatting, code blocks, lists, blockquotes, hr, and tables", () => {
  const md = [
    "# Resume",
    "## Experience",
    "Built **fast** and *clean* tools with `ES modules` and ~~old hacks~~.",
    "",
    "> Focus beats hustle.",
    "",
    "- Item A",
    "- [x] Done task",
    "",
    "1. First",
    "2. Second",
    "",
    "---",
    "",
    "| Skill | Level | Score |",
    "| :--- | :---: | ---: |",
    "| JS | High | 95 |",
    "",
    "```html",
    "<div class='x'>raw</div>",
    "```",
  ].join("\n");

  const html = markdownToHtml(md);
  assert.match(html, /<h1>Resume<\/h1>/);
  assert.match(html, /<h2>Experience<\/h2>/);
  assert.match(html, /<strong>fast<\/strong>/);
  assert.match(html, /<em>clean<\/em>/);
  assert.match(html, /<code>ES modules<\/code>/);
  assert.match(html, /<del>old hacks<\/del>/);
  assert.match(html, /<blockquote><p>Focus beats hustle\.<\/p><\/blockquote>/);
  assert.match(html, /<ul>.*<li>Item A<\/li>.*checked.*Done task.*<\/ul>/s);
  assert.match(html, /<ol><li>First<\/li><li>Second<\/li><\/ol>/);
  assert.match(html, /<hr \/>/);
  assert.match(html, /<table><thead><tr><th style="text-align:left">Skill<\/th><th style="text-align:center">Level<\/th><th style="text-align:right">Score<\/th><\/tr><\/thead>/);
  assert.match(html, /<pre><code class="language-html">&lt;div class=&#39;x&#39;&gt;raw&lt;\/div&gt;<\/code><\/pre>/);

  const doc = buildStandaloneHtml({ markdown: "# Hi", title: 'My <Doc>', template: "memo" });
  assert.match(doc, /<title>My &lt;Doc&gt;<\/title>/);
  assert.match(doc, /class="doc doc-memo"/);
});

// ============================================================
// T010: Weekly Study & Focus Timetable Generator
// ============================================================

test("generateTimeSlots and getPomodoroHint support 30, 45, and 60 minute intervals", () => {
  const s60 = generateTimeSlots(8, 11, 60);
  assert.equal(s60.length, 3);
  assert.equal(s60[0].label, "08:00–09:00");
  assert.equal(s60[2].label, "10:00–11:00");

  const s45 = generateTimeSlots(8, 10, 45);
  assert.equal(s45.length, 2); // 08:00-08:45, 08:45-09:30 (full slots only)
  assert.equal(s45[1].label, "08:45–09:30");

  const s30 = generateTimeSlots(22, 24, 30);
  assert.equal(s30.length, 4);
  assert.equal(s30[3].label, "23:30–24:00");

  assert.equal(getPomodoroHint(30).focusMinutes, 25);
  assert.equal(getPomodoroHint(45).focusMinutes, 35);
  assert.equal(getPomodoroHint(60).focusMinutes, 50);
});

test("aggregateWeeklyHours totals minutes, hours, and percentage share by subject", () => {
  const subjects = [
    { id: "m", name: "Math, Calc", color: "#2563eb" },
    { id: "c", name: 'CS "Core"', color: "#7c3aed" },
  ];
  const slots = generateTimeSlots(9, 12, 45); // 4 slots: 9:00, 9:45, 10:30, 11:15
  const schedule = {
    [slotKey("Monday", 9 * 60)]: "m",
    [slotKey("Monday", 9 * 60 + 45)]: "m",
    [slotKey("Tuesday", 9 * 60)]: "c",
    [slotKey("Wednesday", 9 * 60)]: "deleted-subject",
  };

  const agg = aggregateWeeklyHours(slots, schedule, subjects, DAYS.slice(0, 5));
  assert.equal(agg.assignedSlots, 3);
  assert.equal(agg.totalMinutes, 135);
  assert.equal(agg.totalHours, 2.25);

  const math = agg.bySubject.find((s) => s.id === "m");
  const cs = agg.bySubject.find((s) => s.id === "c");
  assert.equal(math.hours, 1.5);
  assert.equal(math.sharePct, 66.67);
  assert.equal(cs.hours, 0.75);
  assert.equal(cs.sharePct, 33.33);
});

test("csvEscape and timetableToCsv escape quotes, commas, and newlines accurately", () => {
  assert.equal(csvEscape("Plain"), "Plain");
  assert.equal(csvEscape('Math, "A"\nB'), '"Math, ""A""\nB"');

  const subjects = [{ id: "m", name: 'Math, "Honors"', color: "#2563eb" }];
  const schedule = { [slotKey("Monday", 9 * 60)]: "m" };
  const csv = timetableToCsv(
    { title: "Term 1, Plan", startHour: 9, endHour: 11, slotDuration: 60, includeWeekends: false, showPomodoroHints: true, pageSize: "Letter" },
    schedule,
    subjects
  );

  assert.match(csv, /Title,"Term 1, Plan"/);
  assert.match(csv, /Page Size,Letter/);
  assert.match(csv, /"Math, ""Honors"""/);
  assert.match(csv, /TOTAL,1,60,1\.00,100\.0/);
  assert.doesNotMatch(csv, /Saturday/);
});
