import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  toMinorUnits,
  minorToDecimalString,
  fromMinorUnits,
  calculateInvoice,
  invoiceToCsv,
  csvEscape,
  reorderItems,
  isValidLogoDataUrl,
  normalizeInvoiceState,
  buildInvoicePdfPayload,
  formatMinorPdf,
  MAX_LOGO_BYTES,
} from "../site/tools/invoice-calculator/calc.js";

import {
  calculateRates,
  buildUtilizationCurveData,
  buildRevenueBreakdownSvg,
  buildUtilizationCurveSvg,
  compareScenarios,
  ratesToCsv,
  ratesToSummaryText,
  ratesToQuotePdfPayload,
} from "../site/tools/freelance-rate-calculator/calc.js";

import {
  sanitizeUrl,
  slugifyHeading,
  extractHeadings,
  buildTocHtml,
  getDocumentStats,
  highlightCode,
  markdownToHtml,
  buildStandaloneHtml,
} from "../site/tools/markdown-studio/tool.js";

import { buildDocumentPdfBytes } from "../site/assets/pdf-writer.js";

/* ================= INVOICE STUDIO ================= */
describe("Invoice Studio — exact integer minor-unit math", () => {
  it("eliminates 0.1 + 0.2 IEEE 754 floating-point drift", () => {
    const calc = calculateInvoice({
      items: [
        { description: "A", qty: 1, rate: "0.10" },
        { description: "B", qty: 1, rate: "0.20" },
      ],
      discountMode: "global",
      globalDiscountType: "pct",
      globalDiscountValue: 0,
      tax1: { enabled: false, name: "Tax", ratePct: 0 },
      tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false },
    });
    assert.equal(calc.subtotalMinor, 30);
    assert.equal(calc.totalMinor, 30);
    assert.equal(minorToDecimalString(calc.totalMinor), "0.30");
    assert.equal(calc.total, 0.3);
  });

  it("handles fractional quantities & half-up rounding accurately", () => {
    assert.equal(toMinorUnits("19.99"), 1999);
    assert.equal(toMinorUnits("0.005"), 1);
    assert.equal(toMinorUnits("1,234.564"), 123456);
    assert.equal(toMinorUnits("1,234.565"), 123457);
    assert.equal(fromMinorUnits(2999), 29.99);

    const calc = calculateInvoice({
      items: [{ description: "Consult", qty: "1.5", rate: "19.99" }], // 29.985 -> 29.99
      tax1: { enabled: false, name: "Tax", ratePct: 0 },
      tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false },
    });
    assert.equal(calc.subtotalMinor, 2999);
    assert.equal(calc.total, 29.99);
  });

  it("supports per-line percentage and flat discounts clamped safely", () => {
    const calc = calculateInvoice({
      discountMode: "line",
      items: [
        { description: "Design", qty: 1, rate: 1000, discountType: "pct", discountValue: 10 }, // -100 -> 900
        { description: "QA", qty: 1, rate: 200, discountType: "flat", discountValue: 50 }, // -50 -> 150
        { description: "Tiny", qty: 1, rate: 10, discountType: "flat", discountValue: 999 }, // clamped -10 -> 0
      ],
      tax1: { enabled: true, name: "GST", ratePct: 18 },
      tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false },
    });
    assert.equal(calc.subtotalMinor, 121000);
    assert.equal(calc.lineDiscountMinor, 16000);
    assert.equal(calc.taxableSubtotalMinor, 105000);
    assert.equal(calc.tax1Minor, 18900); // 18% of 1050 = 189
    assert.equal(calc.totalMinor, 123900);
  });

  it("supports global flat discount and parallel vs compound dual taxes", () => {
    // Parallel CGST 9% + SGST 9%
    const parallel = calculateInvoice({
      discountMode: "global",
      globalDiscountType: "flat",
      globalDiscountValue: 100,
      items: [{ description: "Build", qty: 1, rate: 1100 }],
      tax1: { enabled: true, name: "CGST", ratePct: 9 },
      tax2: { enabled: true, name: "SGST", ratePct: 9, compound: false },
    });
    assert.equal(parallel.taxableSubtotalMinor, 100000);
    assert.equal(parallel.tax1Minor, 9000);
    assert.equal(parallel.tax2Minor, 9000);
    assert.equal(parallel.totalMinor, 118000);

    // Compound Quebec-style GST 5% + QST 9.975% on (1000 + 50 = 1050)
    const compound = calculateInvoice({
      discountMode: "global",
      globalDiscountType: "pct",
      globalDiscountValue: 0,
      items: [{ description: "Advisory", qty: 1, rate: 1000 }],
      tax1: { enabled: true, name: "GST", ratePct: 5 },
      tax2: { enabled: true, name: "QST", ratePct: 9.975, compound: true },
    });
    assert.equal(compound.tax1Minor, 5000); // $50.00
    assert.equal(compound.tax2Minor, 10474); // 1050 * 0.09975 = 104.7375 -> 104.74
    assert.equal(compound.totalMinor, 115474);
  });

  it("reorders line items safely without mutating input array", () => {
    const src = ["a", "b", "c"];
    assert.deepEqual(reorderItems(src, 0, 2), ["b", "c", "a"]);
    assert.deepEqual(reorderItems(src, 2, 0), ["c", "a", "b"]);
    assert.deepEqual(reorderItems(src, -1, 1), ["a", "b", "c"]);
    assert.deepEqual(src, ["a", "b", "c"]);
  });

  it("escapes CSV properly and validates logo data URLs (blocks SVG/oversize)", () => {
    assert.equal(csvEscape('A, "B"\nC'), '"A, ""B""\nC"');
    const state = normalizeInvoiceState({
      invoiceNumber: 'INV, "01"',
      currency: "INR",
      fromName: "Studio\nMumbai",
      clientName: "Client, Co.",
      items: [{ description: 'Design "v2", Final', qty: 2, rate: 500 }],
      tax1: { enabled: true, name: "GST", ratePct: 18 },
    });
    const calc = calculateInvoice(state);
    const csv = invoiceToCsv(state, calc);
    assert.ok(csv.includes('"INV, ""01"""'));
    assert.ok(csv.includes('"Design ""v2"", Final"'));
    assert.ok(csv.includes("1180.00"));

    // Logo security checks
    const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    assert.equal(isValidLogoDataUrl(tinyPng), true);
    assert.equal(isValidLogoDataUrl("data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Lz48L3N2Zz4="), false);
    const oversize = "data:image/png;base64," + "A".repeat(Math.ceil((MAX_LOGO_BYTES * 4) / 3) + 100);
    assert.equal(isValidLogoDataUrl(oversize), false);
    assert.equal(normalizeInvoiceState({ logoDataUrl: "data:image/svg+xml;base64,PHN2Zz4=" }).logoDataUrl, "");
  });

  it("generates real valid binary %PDF-1.4 bytes with ASCII-safe currency", () => {
    const state = normalizeInvoiceState({
      invoiceNumber: "INV-2026-999",
      currency: "INR",
      items: [{ description: "Fullstack Architecture", qty: 10, rate: 4500 }],
      tax1: { enabled: true, name: "GST", ratePct: 18 },
    });
    const calc = calculateInvoice(state);
    assert.equal(formatMinorPdf(123456, "INR"), "INR 1,234.56");
    assert.ok(!formatMinorPdf(123456, "INR").includes("\u00A0"));

    const payload = buildInvoicePdfPayload(state, calc);
    const bytes = buildDocumentPdfBytes(payload);
    assert.ok(bytes instanceof Uint8Array);
    assert.ok(bytes.length > 800);
    const text = new TextDecoder().decode(bytes);
    assert.ok(text.startsWith("%PDF-1.4\n"));
    assert.ok(text.includes("INV-2026-999"));
    assert.ok(text.includes("INR 53,100.00"));
    assert.ok(text.includes("%%EOF"));
    assert.ok(!text.includes("?"));
  });

  it("supports legacy positional calculateInvoice(items, discPct, taxPct)", () => {
    const res = calculateInvoice([{ description: "X", qty: 2, rate: 100 }], 10, 18);
    assert.equal(res.subtotal, 200);
    assert.equal(res.discountAmount, 20);
    assert.equal(res.taxAmount, 32.4);
    assert.equal(res.total, 212.4);
  });
});

/* ================= RATE & QUOTE STUDIO ================= */
describe("Rate & Quote Studio — economics, quotes, retainer & SVG", () => {
  it("computes PTO, holidays, utilization, itemized expenses & rates accurately", () => {
    const res = calculateRates({
      currency: "USD",
      incomeMode: "annual",
      targetNetIncome: 60000,
      savingsPct: 0,
      taxReservePct: 25, // pre-tax = 80,000
      profitMarginPct: 20, // gross = (80,000 + 10,000) / 0.8 = 112,500
      workDaysPerWeek: 5, // 260 scheduled days
      hoursPerDay: 8,
      ptoDays: 20,
      sickDays: 5,
      publicHolidays: 10, // 225 work days * 8 = 1800 hrs
      nonBillablePct: 50, // 900 billable hrs/yr
      expenses: [{ id: "e1", label: "SaaS", amount: 10000, cycle: "annual" }],
      projectHours: 100,
    });

    assert.equal(res.workingDaysPerYear, 225);
    assert.equal(res.annualBillableHours, 900);
    assert.equal(res.utilizationPct, 50);
    assert.equal(res.annualTaxReserve, 20000);
    assert.equal(res.annualBaseRevenue, 90000);
    assert.equal(res.annualGrossRevenue, 112500);
    assert.equal(res.breakEvenHourlyRate, 100);
    assert.equal(res.recommendedHourlyRate, 125);
    assert.equal(res.dailyRate, 1000);
    assert.equal(res.monthlyRate, 9375);
  });

  it("handles retirement/savings reserve and monthly income mode", () => {
    const res = calculateRates({
      incomeMode: "monthly",
      targetNetIncome: 5000, // 60k annual net
      savingsPct: 10, // +6k savings = 66k personal need
      taxReservePct: 25, // 66k / 0.75 = 88k pre-tax
      profitMarginPct: 0,
      expenses: [],
    });
    assert.equal(res.annualNetTarget, 60000);
    assert.equal(res.annualSavingsReserve, 6000);
    assert.equal(res.annualTaxReserve, 22000);
    assert.equal(res.annualBaseRevenue, 88000);
  });

  it("builds 3-tier quotes and detects retainer break-even danger", () => {
    const res = calculateRates({
      profitMarginPct: 15,
      retainerHoursPerMonth: 20,
      retainerDiscountPct: 25, // > 15% max safe discount!
    });
    assert.equal(res.quoteTiers.length, 3);
    assert.ok(res.quoteTiers[0].price < res.quoteTiers[1].price);
    assert.ok(res.quoteTiers[1].price < res.quoteTiers[2].price);
    assert.equal(res.retainerBelowBreakEven, true);
    assert.equal(res.retainerDangerLevel, "danger");
    assert.ok(res.retainerMonthlyProfitAboveBreakEven < 0);
    assert.ok(Math.abs(res.maxSafeDiscountPct - 15) < 0.2);
  });

  it("produces SVG charts, utilization curve, scenario diffs, CSV & Quote PDF", () => {
    const a = calculateRates({ targetNetIncome: 60000 });
    const b = calculateRates({ targetNetIncome: 90000 });
    const diffs = compareScenarios(a, b);
    assert.ok(diffs.find((d) => d.label === "Required Hourly").delta > 0);

    const curve = buildUtilizationCurveData(a.input);
    assert.equal(curve.length, 13); // 30..90 step 5
    assert.ok(curve[0].recommendedHourlyRate > curve[curve.length - 1].recommendedHourlyRate);

    const barSvg = buildRevenueBreakdownSvg(a, "USD");
    const curveSvg = buildUtilizationCurveSvg(a.input, "USD");
    assert.ok(barSvg.startsWith("<svg") && barSvg.includes("rc-seg"));
    assert.ok(curveSvg.startsWith("<svg") && curveSvg.includes("rc-curve-dot"));

    const txt = ratesToSummaryText(a, "USD");
    const csv = ratesToCsv(a, "USD");
    assert.ok(txt.includes("3-Tier Project Quote"));
    assert.ok(csv.includes("Recommended Hourly Rate"));

    const pdfBytes = buildDocumentPdfBytes(ratesToQuotePdfPayload(a));
    const pdfStr = new TextDecoder().decode(pdfBytes);
    assert.ok(pdfStr.startsWith("%PDF-1.4\n"));
    assert.ok(pdfStr.includes("PROPOSAL"));
  });
});

/* ================= MARKDOWN STUDIO ================= */
describe("Markdown Resume & Doc Studio — XSS safety, GFM, TOC & templates", () => {
  it("blocks hostile XSS URL schemes and HTML entity obfuscations", () => {
    assert.equal(sanitizeUrl("https://example.com/ok"), "https://example.com/ok");
    assert.equal(sanitizeUrl("mailto:hi@example.com"), "mailto:hi@example.com");
    assert.equal(sanitizeUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeUrl("JAVASCRIPT:alert(1)"), null);
    assert.equal(sanitizeUrl("java\tscript:alert(1)"), null);
    assert.equal(sanitizeUrl("&#x6a;avascript:alert(1)"), null);
    assert.equal(sanitizeUrl("&amp;#x6a;avascript:alert(1)"), null);
    assert.equal(sanitizeUrl("java&colon;script:alert(1)"), null);
    assert.equal(sanitizeUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(sanitizeUrl("vbscript:msgbox(1)"), null);
    assert.equal(sanitizeUrl("//evil.example/steal"), null);
  });

  it("escapes raw HTML tags, scripts, event handlers & images", () => {
    const hostile = [
      '<script>alert("xss")</script>',
      '<img src=x onerror=alert(1) />',
      '[Click](javascript:alert(1))',
      '[Obfuscated](&#x6a;&#x61;&#x76;&#x61;&#x73;&#x63;&#x72;&#x69;&#x70;&#x74;&#x3a;alert(1))',
      '![Tracker](https://evil.example/pixel.png" onerror="alert(1))',
      '```html\n<script>alert(2)</script>\n```',
    ].join("\n\n");

    const html = markdownToHtml(hostile);
    assert.ok(!/<script\b/i.test(html));
    assert.ok(!/<img\b/i.test(html));
    assert.ok(!/<a\b[^>]*href=["']?(?:javascript|data|vbscript):/i.test(html));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes("&lt;img src=x onerror=alert(1) /&gt;"));
    assert.ok(html.includes('<span class="img-alt">[Image: Tracker]</span>'));
  });

  it("renders tables with alignment, tasks, nested lists, callouts & syntax highlighting", () => {
    const md = [
      "# Engineering Spec",
      "> [!WARNING]",
      "> Freeze schema before migration.",
      "",
      "## Rollout",
      "| Col A | Col B | Col C |",
      "| :--- | :---: | ---: |",
      "| One | Two | 300 |",
      "",
      "- [x] Shipped",
      "  - [ ] Verify edge",
      "",
      "```js",
      "const total = 42; // answer",
      "```",
    ].join("\n");

    const html = markdownToHtml(md, { includeToc: true, syntaxHighlight: true });
    assert.ok(html.includes("callout-warning"));
    assert.ok(html.includes("text-align:center"));
    assert.ok(html.includes("text-align:right"));
    assert.ok(html.includes('type="checkbox" disabled checked'));
    assert.ok(html.includes("tok-kw"));
    assert.ok(html.includes("tok-num"));
    assert.ok(html.includes("tok-com"));
  });

  it("generates deduplicated heading slugs, TOC, stats & 3 standalone templates", () => {
    const md = "# Title\n\n## Overview\n\n### Details\n\n## Overview\n\nSome words here.";
    const headings = extractHeadings(md);
    assert.deepEqual(
      headings.map((h) => h.id),
      ["title", "overview", "details", "overview-1"]
    );
    assert.equal(slugifyHeading("API & Auth (`v2`)!"), "api-auth-v2");

    const toc = buildTocHtml(headings);
    assert.ok(toc.includes('href="#overview"'));
    assert.ok(toc.includes('href="#overview-1"'));

    const stats = getDocumentStats(md);
    assert.equal(stats.headingsCount, 4);
    assert.ok(stats.words >= 8);
    assert.equal(stats.readingTimeMin, 1);

    // Syntax highlighter escapes angle brackets safely
    assert.ok(!highlightCode("<script>x</script>", "html").includes("<script>"));

    // All 3 standalone templates build clean offline HTML with custom print rules
    ["resume", "executive", "memo"].forEach((tpl) => {
      const out = buildStandaloneHtml({
        markdown: md,
        title: `Test <${tpl}>`,
        template: tpl,
        accentHex: "#047857",
        fontScale: 1.05,
        marginPreset: "compact",
        pageSize: "Letter",
        includeToc: true,
      });
      assert.ok(out.startsWith("<!doctype html>"));
      assert.ok(out.includes(`doc-${tpl}`));
      assert.ok(out.includes("size: letter; margin: 10mm;"));
      assert.ok(out.includes("--accent: #047857;"));
      assert.ok(out.includes(`&lt;${tpl}&gt;`));
      assert.ok(out.includes("doc-toc"));
    });
  });
});
