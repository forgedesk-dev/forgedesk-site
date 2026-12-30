import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CURRENCIES,
  PRESET_LIST,
  FEE_NOTE,
  LIMITS,
  getPreset,
  createDefaultInput,
  createSampleInput,
  sanitizeDraft,
  validateLoanInput,
  calculateLoan,
  tenureToMonths,
  addMonths,
  formatMonthYear,
  formatDuration,
  formatMoney,
  formatMoneyPdf,
  formatCompactMoney,
  escapeHtml,
  escapeXml,
  csvEscape,
  buildComparisonRows,
  buildDonutSvg,
  buildBalanceChartSvg,
  buildYearlyBarsSvg,
  loanToCsv,
  loanToSummaryText,
  loanToJsonExport,
  buildLoanPdfBytes,
} from "../site/tools/loan-emi-studio/tool.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(HERE, "../site/tools/loan-emi-studio");
const JAN_2026 = new Date(2026, 0, 15);

function baseInput(overrides = {}) {
  return {
    ...createDefaultInput(JAN_2026),
    loanAmount: 200000,
    annualRatePct: 6,
    tenureValue: 30,
    tenureUnit: "years",
    feeMode: "percent",
    processingFee: 0,
    otherUpfrontFees: 0,
    extraMonthly: 0,
    recurringExtraAmount: 0,
    recurringExtraEvery: 1,
    recurringExtraUnit: "years",
    oneTimePrepayments: [],
    startMonth: 1,
    startYear: 2026,
    ...overrides,
  };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/* ============================================================
   EMI benchmarks & standard reducing-balance math
   ============================================================ */

test("known EMI benchmarks match standard reducing-balance formula", () => {
  const a = calculateLoan(baseInput({ loanAmount: 200000, annualRatePct: 6, tenureValue: 30, tenureUnit: "years" }));
  assert.equal(a.ok, true);
  assert.equal(a.emi, 1199.1);
  assert.equal(a.emiMinor, 119910);
  assert.equal(a.actualMonths, 360);
  assert.equal(a.payoffIso, "2055-12");

  const b = calculateLoan(baseInput({ loanAmount: 100000, annualRatePct: 5, tenureValue: 15, tenureUnit: "years" }));
  assert.equal(b.ok, true);
  assert.equal(b.emi, 790.79);
  assert.equal(b.emiMinor, 79079);

  const c = calculateLoan(baseInput({ loanAmount: 500000, annualRatePct: 7.5, tenureValue: 240, tenureUnit: "months" }));
  assert.equal(c.ok, true);
  assert.equal(c.emi, 4027.97);
  assert.equal(c.actualMonths, 240);

  // Monthly rate is annual / 12
  assert.equal(a.monthlyRatePct, 0.5);
});

test("0% interest loans divide principal evenly and adjust only the final payment", () => {
  const even = calculateLoan(baseInput({ loanAmount: 12000, annualRatePct: 0, tenureValue: 12, tenureUnit: "months" }));
  assert.equal(even.ok, true);
  assert.equal(even.emi, 1000);
  assert.equal(even.totalInterest, 0);
  assert.equal(even.totalInterestMinor, 0);
  assert.equal(even.totalPaid, 12000);
  assert.equal(even.actualMonths, 12);
  assert.equal(even.rows.length, 12);
  assert.equal(even.rows[11].closingMinor, 0);
  assert.equal(even.interestSharePct, 0);

  const odd = calculateLoan(baseInput({ loanAmount: 10000, annualRatePct: 0, tenureValue: 3, tenureUnit: "months" }));
  assert.equal(odd.emi, 3333.33);
  assert.deepEqual(
    odd.rows.map((r) => r.paymentMinor),
    [333333, 333333, 333334]
  );
  assert.equal(odd.rows[2].closingMinor, 0);
  assert.equal(odd.totalPaid, 10000);
  assert.equal(odd.rows[2].note.includes("Payoff"), true);
});

test("every schedule closes at exactly zero and principal sums to the loan amount", () => {
  const cases = [
    { loanAmount: 200000, annualRatePct: 6, tenureValue: 30, tenureUnit: "years" },
    { loanAmount: 123456.78, annualRatePct: 7.25, tenureValue: 600, tenureUnit: "months" },
    { loanAmount: 999.99, annualRatePct: 19.99, tenureValue: 37, tenureUnit: "months" },
    { loanAmount: 15000, annualRatePct: 11.5, tenureValue: 4, tenureUnit: "years", extraMonthly: 75 },
    { loanAmount: 350000, annualRatePct: 6.75, tenureValue: 30, tenureUnit: "years", extraMonthly: 250, recurringExtraAmount: 5000, recurringExtraEvery: 1, recurringExtraUnit: "years" },
  ];
  for (const c of cases) {
    const res = calculateLoan(baseInput(c));
    assert.equal(res.ok, true, JSON.stringify(c));
    const last = res.rows[res.rows.length - 1];
    assert.equal(last.closingMinor, 0);
    assert.equal(last.isPayoff, true);
    assert.equal(res.rows.length, res.actualMonths);
    const sumPrincipal = res.rows.reduce((s, r) => s + r.principalMinor, 0);
    const sumExtra = res.rows.reduce((s, r) => s + r.extraMinor, 0);
    const sumInterest = res.rows.reduce((s, r) => s + r.interestMinor, 0);
    const sumPaid = res.rows.reduce((s, r) => s + r.totalPaidMinor, 0);
    assert.equal(sumPrincipal + sumExtra, res.loanAmountMinor);
    assert.equal(sumPrincipal + sumExtra, Math.round(c.loanAmount * 100));
    assert.equal(sumInterest, res.totalInterestMinor);
    assert.equal(sumPaid, res.totalPaidMinor);
    assert.equal(res.totalPaidMinor, res.loanAmountMinor + res.totalInterestMinor);
    // Only the final row may close at zero
    for (let i = 0; i < res.rows.length - 1; i++) assert.ok(res.rows[i].closingMinor > 0);
    // Each row's arithmetic is internally consistent
    for (const r of res.rows) {
      assert.equal(r.closingMinor, r.openingMinor - r.principalMinor - r.extraMinor);
      assert.equal(r.totalPaidMinor, r.paymentMinor + r.extraMinor);
      assert.equal(r.paymentMinor, r.principalMinor + r.interestMinor);
    }
  }
});

test("monthly interest is rounded to the minor unit from the opening balance", () => {
  const res = calculateLoan(baseInput({ loanAmount: 250000, annualRatePct: 6.5, tenureValue: 360, tenureUnit: "months" }));
  assert.equal(res.ok, true);
  const r = 6.5 / 1200;
  for (let i = 0; i < res.rows.length - 1; i++) {
    const row = res.rows[i];
    assert.equal(row.interestMinor, Math.round(row.openingMinor * r));
    assert.equal(row.paymentMinor, res.emiMinor);
    assert.equal(row.openingMinor, i === 0 ? res.loanAmountMinor : res.rows[i - 1].closingMinor);
  }
  // Final payment is adjusted (not a full EMI) so the balance lands on zero.
  const finalRow = res.rows[res.rows.length - 1];
  assert.equal(finalRow.closingMinor, 0);
  assert.equal(finalRow.paymentMinor, finalRow.openingMinor + finalRow.interestMinor);
  assert.notEqual(finalRow.paymentMinor, res.emiMinor);
});

test("very long tenures (600 months) work and stay exact", () => {
  const res = calculateLoan(baseInput({ loanAmount: 250000, annualRatePct: 7.25, tenureValue: 600, tenureUnit: "months" }));
  assert.equal(res.ok, true);
  assert.equal(res.rows.length, 600);
  assert.equal(res.actualMonths, 600);
  assert.equal(res.rows[599].closingMinor, 0);
  const sumP = res.rows.reduce((s, r) => s + r.principalMinor + r.extraMinor, 0);
  assert.equal(sumP, 25000000);
  assert.equal(res.yearly.length, 50);
  assert.equal(res.payoffIso, "2075-12");
});

test("JPY uses zero-decimal minor units end to end", () => {
  const res = calculateLoan(baseInput({ currency: "JPY", loanAmount: 1000000, annualRatePct: 3, tenureValue: 36, tenureUnit: "months", feeMode: "percent", processingFee: 1 }));
  assert.equal(res.ok, true);
  assert.equal(res.decimals, 0);
  assert.ok(Number.isInteger(res.emi));
  assert.equal(res.emiMinor, res.emi);
  assert.equal(res.processingFeeAmount, 10000);
  for (const row of res.rows) {
    assert.ok(Number.isInteger(row.interestMinor));
    assert.ok(Number.isInteger(row.principalMinor));
    assert.ok(Number.isInteger(row.openingMinor));
  }
  assert.equal(res.rows[res.rows.length - 1].closingMinor, 0);
  assert.equal(res.rows.reduce((s, r) => s + r.principalMinor + r.extraMinor, 0), 1000000);
  const csv = loanToCsv(res);
  assert.equal(csv.includes("1000000"), true);
  assert.equal(/\d+\.\d/.test(csv.split("\r\n")[1]), false);
  assert.equal(formatMoney(1234, "JPY").includes("."), false);
});

/* ============================================================
   Fees & total outlay
   ============================================================ */

test("processing fee (percent & flat) and other upfront fees affect outlay, not EMI", () => {
  const percent = calculateLoan(baseInput({ loanAmount: 400000, annualRatePct: 6.5, tenureValue: 30, tenureUnit: "years", feeMode: "percent", processingFee: 1, otherUpfrontFees: 1500 }));
  assert.equal(percent.ok, true);
  assert.equal(percent.emi, 2528.27);
  assert.equal(percent.processingFeeAmount, 4000);
  assert.equal(percent.processingFeeMinor, 400000);
  assert.equal(percent.otherUpfrontFees, 1500);
  assert.equal(percent.upfrontFees, 5500);
  assert.equal(percent.upfrontFeesMinor, 550000);
  assert.equal(percent.totalOutlay, percent.totalPaid + 5500);
  assert.equal(percent.totalOutlayMinor, percent.totalPaidMinor + percent.upfrontFeesMinor);
  assert.equal(percent.feeInclusiveCost, percent.totalOutlay);

  const noFees = calculateLoan(baseInput({ loanAmount: 400000, annualRatePct: 6.5, tenureValue: 30, tenureUnit: "years", processingFee: 0, otherUpfrontFees: 0 }));
  assert.equal(noFees.emi, percent.emi);
  assert.equal(noFees.totalInterest, percent.totalInterest);
  assert.equal(noFees.totalOutlay, percent.totalPaid);
  assert.equal(noFees.upfrontFees, 0);

  const flat = calculateLoan(baseInput({ feeMode: "flat", processingFee: 350, otherUpfrontFees: 250 }));
  assert.equal(flat.ok, true);
  assert.equal(flat.processingFeeAmount, 350);
  assert.equal(flat.upfrontFees, 600);
  assert.equal(flat.baseline.totalOutlay, flat.baseline.totalPaid + 600);
  assert.equal(flat.totalOutlay - flat.totalPaid, 600);
});

test("percent processing fee rounds to the currency minor unit", () => {
  const res = calculateLoan(baseInput({ loanAmount: 12345.67, feeMode: "percent", processingFee: 1.5 }));
  // 12345.67 * 1.5% = 185.18505 -> 185.19
  assert.equal(res.processingFeeAmount, 185.19);
  assert.equal(res.processingFeeMinor, 18519);
});

/* ============================================================
   Prepayments
   ============================================================ */

test("extra monthly payment cuts tenure and interest versus baseline", () => {
  const base = calculateLoan(baseInput({ loanAmount: 200000, annualRatePct: 6, tenureValue: 30, tenureUnit: "years" }));
  const prep = calculateLoan(baseInput({ loanAmount: 200000, annualRatePct: 6, tenureValue: 30, tenureUnit: "years", extraMonthly: 200 }));
  assert.equal(prep.ok, true);
  assert.equal(prep.emi, base.emi);
  assert.ok(prep.actualMonths < base.actualMonths);
  assert.equal(base.actualMonths, 360);
  assert.equal(base.baseline.months, 360);
  assert.equal(prep.monthsSaved, 360 - prep.actualMonths);
  assert.ok(prep.totalInterest < base.totalInterest);
  assert.equal(prep.baseline.totalInterest, base.totalInterest);
  assert.ok(prep.interestSaved > 0);
  assert.equal(prep.interestSavedMinor, base.totalInterestMinor - prep.totalInterestMinor);
  assert.equal(prep.hasPrepayments, true);
  // Extra is applied every month until the loan closes (the final row may close on the scheduled EMI alone)
  prep.rows.forEach((row, i) => {
    assert.equal(row.extraMinor, Math.min(20000, row.openingMinor - row.principalMinor));
    assert.equal(row.hasPrepayment, row.extraMinor > 0);
    if (i < prep.rows.length - 1) assert.equal(row.hasPrepayment, true);
  });
  assert.equal(prep.totalExtraMinor, prep.rows.reduce((s, r) => s + r.extraMinor, 0));
  // Payoff date matches start + (actualMonths - 1)
  const expected = addMonths(2026, 1, prep.actualMonths - 1);
  assert.deepEqual(prep.payoffDate, expected);
  assert.equal(prep.payoffLabel, `${formatMonthYear(expected.year, expected.month)}`);
});

test("recurring lump sums fire on the configured interval in months and years", () => {
  const yearly = calculateLoan(baseInput({ loanAmount: 300000, annualRatePct: 6, tenureValue: 360, tenureUnit: "months", recurringExtraAmount: 5000, recurringExtraEvery: 1, recurringExtraUnit: "years" }));
  assert.equal(yearly.ok, true);
  assert.equal(yearly.rows[11].extraMinor, 500000);
  assert.equal(yearly.rows[23].extraMinor, 500000);
  assert.equal(yearly.rows[0].extraMinor, 0);
  assert.equal(yearly.rows[10].extraMinor, 0);
  assert.ok(yearly.actualMonths < 360);
  assert.ok(yearly.interestSaved > 0);
  assert.equal(yearly.input.recurringEveryMonths, 12);

  const biennial = calculateLoan(baseInput({ loanAmount: 300000, annualRatePct: 6, tenureValue: 360, tenureUnit: "months", recurringExtraAmount: 5000, recurringExtraEvery: 2, recurringExtraUnit: "years" }));
  assert.equal(biennial.rows[11].extraMinor, 0);
  assert.equal(biennial.rows[23].extraMinor, 500000);
  assert.equal(biennial.input.recurringEveryMonths, 24);

  const semi = calculateLoan(baseInput({ loanAmount: 300000, annualRatePct: 6, tenureValue: 360, tenureUnit: "months", recurringExtraAmount: 1000, recurringExtraEvery: 6, recurringExtraUnit: "months" }));
  assert.equal(semi.rows[5].extraMinor, 100000);
  assert.equal(semi.rows[11].extraMinor, 100000);
  assert.equal(semi.rows[6].extraMinor, 0);
  assert.ok(semi.interestSaved > 0);
});

test("one-time prepayments apply in the exact month and combine with other extras", () => {
  const single = calculateLoan(baseInput({ loanAmount: 300000, annualRatePct: 6, tenureValue: 360, tenureUnit: "months", oneTimePrepayments: [{ id: "a", month: 12, amount: 20000 }] }));
  assert.equal(single.ok, true);
  assert.equal(single.rows[11].extraMinor, 2000000);
  assert.equal(single.rows[10].extraMinor, 0);
  assert.equal(single.rows[12].extraMinor, 0);
  assert.ok(single.monthsSaved > 0);
  assert.ok(single.interestSaved > 0);
  assert.equal(single.rows[11].note, "Extra prepayment");

  const combined = calculateLoan(baseInput({
    loanAmount: 300000, annualRatePct: 6, tenureValue: 360, tenureUnit: "months",
    extraMonthly: 100, recurringExtraAmount: 1000, recurringExtraEvery: 6, recurringExtraUnit: "months",
    oneTimePrepayments: [{ id: "a", month: 6, amount: 500 }, { id: "b", month: 6, amount: 250 }],
  }));
  assert.equal(combined.ok, true);
  // 100 + 1000 + 500 + 250 = 1850 in month 6
  assert.equal(combined.rows[5].extraMinor, 185000);
  assert.equal(combined.rows[0].extraMinor, 10000);
  assert.equal(combined.rows[11].extraMinor, 110000);

  // Zero-amount rows are ignored without changing results
  const zero = calculateLoan(baseInput({ loanAmount: 300000, annualRatePct: 6, tenureValue: 360, tenureUnit: "months", oneTimePrepayments: [{ id: "z", month: 5, amount: 0 }] }));
  const plain = calculateLoan(baseInput({ loanAmount: 300000, annualRatePct: 6, tenureValue: 360, tenureUnit: "months" }));
  assert.equal(zero.actualMonths, plain.actualMonths);
  assert.equal(zero.totalInterest, plain.totalInterest);
  assert.equal(zero.monthsSaved, 0);
  assert.equal(zero.interestSaved, 0);
  assert.equal(zero.hasPrepayments, false);
});

test("payoff-month extra larger than remaining balance is capped and closes the loan", () => {
  const res = calculateLoan(baseInput({
    loanAmount: 10000, annualRatePct: 0, tenureValue: 12, tenureUnit: "months",
    oneTimePrepayments: [{ id: "big", month: 3, amount: 50000 }],
  }));
  assert.equal(res.ok, true);
  assert.equal(res.actualMonths, 3);
  assert.equal(res.rows.length, 3);
  assert.equal(res.monthsSaved, 9);
  const last = res.rows[2];
  assert.equal(last.isPayoff, true);
  assert.equal(last.closingMinor, 0);
  // After two payments of 833.33, opening is 8333.34; EMI pays 833.33, leaving 7500.01 for the extra.
  assert.equal(last.openingMinor, 833334);
  assert.equal(last.paymentMinor, 83333);
  assert.equal(last.extraMinor, 750001);
  assert.equal(last.extra, 7500.01);
  assert.equal(last.totalPaidMinor, 833334);
  assert.equal(last.extraCapped, true);
  assert.equal(last.extraRequestedMinor, 5000000);
  assert.equal(res.cappedExtras.length, 1);
  assert.deepEqual(res.cappedExtras[0], { month: 3, requested: 50000, applied: 7500.01, unused: 42499.99 });
  assert.equal(res.totalExtra, 7500.01);
  assert.equal(res.totalPaid, 10000);
  assert.equal(res.totalInterest, 0);
  assert.equal(res.rows.reduce((s, r) => s + r.principalMinor + r.extraMinor, 0), 1000000);
  assert.equal(res.payoffIso, "2026-03");
});

test("prepayment exactly equal to remaining balance is applied in full with no unused excess", () => {
  const res = calculateLoan(baseInput({
    loanAmount: 10000, annualRatePct: 0, tenureValue: 12, tenureUnit: "months",
    oneTimePrepayments: [{ id: "exact", month: 3, amount: 7500.01 }],
  }));
  assert.equal(res.ok, true);
  assert.equal(res.actualMonths, 3);
  const last = res.rows[2];
  assert.equal(last.extraMinor, 750001);
  assert.equal(last.extraCapped, false);
  assert.equal(res.cappedExtras.length, 0);
  assert.equal(last.closingMinor, 0);
});

test("never-payoff loans return a clear error instead of an endless schedule", () => {
  const res = calculateLoan(baseInput({ loanAmount: 100000, annualRatePct: 30, tenureValue: 600, tenureUnit: "months" }));
  assert.equal(res.ok, false);
  assert.equal(res.errors.length, 1);
  assert.equal(res.errors[0].code, "never_payoff");
  assert.equal(res.errors[0].field, "tenureValue");
  assert.match(res.errors[0].message, /does not cover the first month's interest/i);
  assert.match(res.errors[0].message, /never be repaid/i);
});

/* ============================================================
   Yearly grouping, dates & comparison
   ============================================================ */

test("yearly summary groups by calendar year and reconciles with totals", () => {
  // 12 months starting Oct 2026 at 0%: 3 payments in 2026, 9 in 2027.
  const res = calculateLoan(baseInput({ loanAmount: 12000, annualRatePct: 0, tenureValue: 12, tenureUnit: "months", startMonth: 10, startYear: 2026 }));
  assert.equal(res.ok, true);
  assert.equal(res.yearly.length, 2);
  assert.equal(res.yearly[0].year, 2026);
  assert.equal(res.yearly[0].months, 3);
  assert.equal(res.yearly[0].opening, 12000);
  assert.equal(res.yearly[0].closing, 9000);
  assert.equal(res.yearly[0].firstMonthLabel, "Oct 2026");
  assert.equal(res.yearly[0].lastMonthLabel, "Dec 2026");
  assert.equal(res.yearly[0].isPayoffYear, false);
  assert.equal(res.yearly[1].year, 2027);
  assert.equal(res.yearly[1].months, 9);
  assert.equal(res.yearly[1].opening, 9000);
  assert.equal(res.yearly[1].closing, 0);
  assert.equal(res.yearly[1].isPayoffYear, true);
  assert.equal(res.payoffIso, "2027-09");

  const sample = calculateLoan(createSampleInput(JAN_2026));
  assert.equal(sample.ok, true);
  const yP = sample.yearly.reduce((s, y) => s + y.principalMinor + y.extraMinor, 0);
  const yI = sample.yearly.reduce((s, y) => s + y.interestMinor, 0);
  const yT = sample.yearly.reduce((s, y) => s + y.totalPaidMinor, 0);
  assert.equal(yP, sample.loanAmountMinor);
  assert.equal(yI, sample.totalInterestMinor);
  assert.equal(yT, sample.totalPaidMinor);
  assert.equal(sample.yearly.reduce((s, y) => s + y.months, 0), sample.actualMonths);
  assert.equal(sample.yearly[sample.yearly.length - 1].isPayoffYear, true);
  for (let i = 1; i < sample.yearly.length; i++) {
    assert.equal(sample.yearly[i].openingMinor, sample.yearly[i - 1].closingMinor);
    assert.equal(sample.yearly[i].year, sample.yearly[i - 1].year + 1);
  }
});

test("date helpers roll over years and format durations cleanly", () => {
  assert.deepEqual(addMonths(2026, 1, 0), { year: 2026, month: 1 });
  assert.deepEqual(addMonths(2026, 11, 4), { year: 2027, month: 3 });
  assert.deepEqual(addMonths(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(addMonths(2026, 1, 12), { year: 2027, month: 1 });
  assert.equal(formatMonthYear(2026, 1), "Jan 2026");
  assert.equal(formatMonthYear(2026, 12, false), "December 2026");

  // Start Nov 2026, 5 payments -> payoff Mar 2027
  const res = calculateLoan(baseInput({ loanAmount: 5000, annualRatePct: 0, tenureValue: 5, tenureUnit: "months", startMonth: 11, startYear: 2026 }));
  assert.equal(res.ok, true);
  assert.equal(res.payoffIso, "2027-03");
  assert.equal(res.payoffLabel, "Mar 2027");

  assert.equal(formatDuration(0), "0 mo");
  assert.equal(formatDuration(1), "1 mo");
  assert.equal(formatDuration(12), "1 yr");
  assert.equal(formatDuration(18), "1 yr 6 mo");
  assert.equal(formatDuration(360), "30 yr");
  assert.equal(formatDuration(34), "2 yr 10 mo");
});

test("comparison rows show baseline, prepayment scenario and signed changes", () => {
  const base = calculateLoan(baseInput());
  const rowsBase = buildComparisonRows(base);
  assert.equal(rowsBase.length, 7);
  assert.deepEqual(rowsBase.map((r) => r.key), ["emi", "months", "payoff", "interest", "totalPI", "fees", "outlay"]);
  for (const r of rowsBase) {
    assert.equal(r.delta, 0);
    assert.equal(r.changeText, "—");
    assert.equal(r.kind, "neutral");
  }

  const prep = calculateLoan(createSampleInput(JAN_2026));
  const rows = buildComparisonRows(prep);
  const months = rows.find((r) => r.key === "months");
  assert.equal(months.kind, "good");
  assert.equal(months.delta, -prep.monthsSaved);
  assert.equal(months.changeText, `−${prep.monthsSaved} mo`);
  const interest = rows.find((r) => r.key === "interest");
  assert.equal(interest.kind, "good");
  assert.equal(interest.delta, -prep.interestSaved);
  assert.ok(interest.changeText.startsWith("−$"));
  const outlay = rows.find((r) => r.key === "outlay");
  assert.equal(outlay.kind, "good");
  assert.equal(rows.find((r) => r.key === "emi").kind, "neutral");
  assert.equal(rows.find((r) => r.key === "fees").delta, 0);
});

/* ============================================================
   Validation & invalid inputs
   ============================================================ */

test("invalid, negative, NaN and out-of-range inputs return clear field errors", () => {
  const cases = [
    [{ loanAmount: -5 }, "loanAmount", /greater than zero/i],
    [{ loanAmount: 0 }, "loanAmount", /greater than zero/i],
    [{ loanAmount: NaN }, "loanAmount", /required/i],
    [{ loanAmount: "abc" }, "loanAmount", /required/i],
    [{ loanAmount: 2e12 }, "loanAmount", /cannot exceed/i],
    [{ annualRatePct: -1 }, "annualRatePct", /cannot be negative/i],
    [{ annualRatePct: 150 }, "annualRatePct", /100% or less/i],
    [{ annualRatePct: NaN }, "annualRatePct", /required/i],
    [{ tenureValue: 0 }, "tenureValue", /greater than zero/i],
    [{ tenureValue: -3 }, "tenureValue", /greater than zero/i],
    [{ tenureValue: 601, tenureUnit: "months" }, "tenureValue", /600 months/i],
    [{ tenureValue: 51, tenureUnit: "years" }, "tenureValue", /50 years/i],
    [{ tenureValue: 12.5, tenureUnit: "months" }, "tenureValue", /whole number/i],
    [{ tenureValue: NaN }, "tenureValue", /required/i],
    [{ startMonth: 13 }, "startMonth", /between January/i],
    [{ startMonth: 0 }, "startMonth", /between January/i],
    [{ startYear: 1800 }, "startYear", /between 1970 and 2200/i],
    [{ startYear: 2026.5 }, "startYear", /whole year/i],
    [{ processingFee: -1 }, "processingFee", /cannot be negative/i],
    [{ processingFee: 40, feeMode: "percent" }, "processingFee", /25%/i],
    [{ processingFee: 300000, feeMode: "flat", loanAmount: 200000 }, "processingFee", /cannot exceed the loan amount/i],
    [{ processingFee: NaN }, "processingFee", /required/i],
    [{ otherUpfrontFees: -10 }, "otherUpfrontFees", /cannot be negative/i],
    [{ extraMonthly: -50 }, "extraMonthly", /cannot be negative/i],
    [{ recurringExtraAmount: -5 }, "recurringExtraAmount", /cannot be negative/i],
    [{ recurringExtraAmount: 1000, recurringExtraEvery: 0 }, "recurringExtraEvery", /whole number of years/i],
    [{ recurringExtraAmount: 1000, recurringExtraEvery: 1.5 }, "recurringExtraEvery", /whole number of years/i],
    [{ recurringExtraAmount: 1000, recurringExtraEvery: 61, recurringExtraUnit: "years" }, "recurringExtraEvery", /between 1 and 50/i],
    [{ recurringExtraAmount: 1000, recurringExtraEvery: 0, recurringExtraUnit: "months" }, "recurringExtraEvery", /between 1 and 600/i],
    [{ oneTimePrepayments: [{ month: 0, amount: 100 }] }, "oneTime[0].month", /between 1 and 360/i],
    [{ oneTimePrepayments: [{ month: 361, amount: 100 }] }, "oneTime[0].month", /between 1 and 360/i],
    [{ oneTimePrepayments: [{ month: 2.5, amount: 100 }] }, "oneTime[0].month", /whole number/i],
    [{ oneTimePrepayments: [{ month: 5, amount: -100 }] }, "oneTime[0].amount", /cannot be negative/i],
    [{ oneTimePrepayments: [{ month: 5, amount: NaN }] }, "oneTime[0].amount", /must be a number/i],
  ];
  for (const [overrides, field, pattern] of cases) {
    const res = calculateLoan(baseInput(overrides));
    assert.equal(res.ok, false, `expected failure for ${JSON.stringify(overrides)}`);
    const err = res.errors.find((e) => e.field === field);
    assert.ok(err, `missing error for field ${field} in ${JSON.stringify(res.errors)}`);
    assert.match(err.message, pattern, `message for ${field}: ${err.message}`);
  }
});

test("validateLoanInput accepts clean input, normalizes minor units and never throws on garbage", () => {
  const good = validateLoanInput(baseInput({ loanAmount: 12345.678, name: "  My   Loan \u0000 Plan  " }));
  assert.equal(good.ok, true);
  assert.equal(good.input.loanAmountMinor, 1234568);
  assert.equal(good.input.loanAmount, 12345.68);
  assert.equal(good.input.name, "My Loan Plan");
  assert.equal(good.input.tenureMonths, 360);

  for (const garbage of [null, undefined, "abc", 42, [], {}, [1, 2, 3]]) {
    let res;
    assert.doesNotThrow(() => {
      res = calculateLoan(garbage);
    });
    assert.equal(res.ok, false);
    assert.ok(res.errors.length > 0);
  }

  // A recurring interval is ignored (and not an error) when the lump sum is zero
  const noRec = calculateLoan(baseInput({ recurringExtraAmount: 0, recurringExtraEvery: 0 }));
  assert.equal(noRec.ok, true);
});

test("tenure unit conversion and tenureToMonths boundaries", () => {
  assert.equal(tenureToMonths(30, "years"), 360);
  assert.equal(tenureToMonths(1.5, "years"), 18);
  assert.equal(tenureToMonths(0.01, "years"), NaN);
  assert.equal(tenureToMonths(12, "months"), 12);
  assert.equal(tenureToMonths(12.5, "months"), NaN);
  assert.equal(tenureToMonths(-1, "months"), NaN);
  assert.equal(tenureToMonths(NaN, "years"), NaN);
  // Fractional years round to the nearest whole month
  const res = calculateLoan(baseInput({ tenureValue: 2.5, tenureUnit: "years" }));
  assert.equal(res.tenureMonths, 30);
  assert.equal(res.actualMonths, 30);
});

/* ============================================================
   Currency formatting
   ============================================================ */

test("currency formatting covers all seven currencies with correct symbols and decimals", () => {
  assert.equal(formatMoney(1234.5, "USD"), "$1,234.50");
  assert.equal(formatMoney(1234.5, "EUR"), "€1,234.50");
  assert.equal(formatMoney(1234.5, "GBP"), "£1,234.50");
  assert.equal(formatMoney(1234.5, "INR"), "₹1,234.50");
  assert.equal(formatMoney(1234.5, "AUD"), "A$1,234.50");
  assert.equal(formatMoney(1234.5, "CAD"), "CA$1,234.50");
  assert.equal(formatMoney(1234.5, "JPY"), "¥1,235");
  assert.equal(formatMoney(1234567.5, "INR"), "₹12,34,567.50");
  assert.equal(formatMoney(1234.5, "ZZZ"), "$1,234.50");
  assert.equal(formatMoney(NaN, "USD"), "$0.00");
  assert.equal(formatMoney(1234.5, "USD", { decimals: 0 }), "$1,235");
  assert.equal(Object.keys(CURRENCIES).length, 7);
  assert.equal(CURRENCIES.JPY.decimals, 0);

  assert.equal(formatMoneyPdf(1234.5, "USD"), "$1,234.50");
  assert.equal(formatMoneyPdf(1234567.5, "INR"), "INR 1,234,567.50");
  assert.equal(formatMoneyPdf(-1234.5, "EUR"), "-EUR 1,234.50");
  assert.equal(formatMoneyPdf(1234.5, "JPY"), "JPY 1,235");
  assert.equal(formatMoneyPdf(1234.5, "ZZZ"), "$1,234.50");

  assert.equal(formatCompactMoney(999, "USD"), "$999");
  assert.equal(formatCompactMoney(1500, "USD"), "$1.5k");
  assert.equal(formatCompactMoney(12500, "USD"), "$12.5k");
  assert.equal(formatCompactMoney(1500000, "USD"), "$1.5M");
  assert.equal(formatCompactMoney(2500000000, "USD"), "$2.5B");
  assert.equal(formatCompactMoney(100000, "INR"), "₹100k");
  assert.equal(formatCompactMoney(-4500, "EUR"), "-€4.5k");
  assert.equal(formatCompactMoney(0, "USD"), "$0");
});

/* ============================================================
   CSV, summary, JSON exports
   ============================================================ */

test("CSV export is a full, parseable schedule with a reconciled totals row", () => {
  const res = calculateLoan(createSampleInput(JAN_2026));
  const csv = loanToCsv(res);
  assert.equal(csv.endsWith("\r\n"), true);
  const rows = parseCsv(csv);
  assert.equal(rows.length, res.actualMonths + 2);
  assert.equal(rows[0].length, 11);
  assert.equal(rows[0][0], "Month");
  assert.equal(rows[0][1], "Payment Date");
  assert.equal(rows[0][3], "Opening Balance (USD)");
  assert.equal(rows[0][10], "Note");
  for (const row of rows) assert.equal(row.length, 11, `bad column count in ${JSON.stringify(row)}`);
  assert.equal(rows[1][0], "1");
  assert.equal(rows[1][1], "2026-01");
  assert.equal(rows[1][2], "2026");
  // Sample plan has $250 extra monthly, so month 1 already carries an extra prepayment
  assert.equal(rows[1][7], "250.00");
  assert.equal(rows[1][9], "349448.66");
  assert.equal(rows[1][10], "Extra prepayment");
  const total = rows[rows.length - 1];
  assert.equal(total[0], "Total");
  assert.equal(total[4], res.totalScheduled.toFixed(2));
  assert.equal(total[5], res.totalInterest.toFixed(2));
  assert.equal(total[6], res.totalPrincipal.toFixed(2));
  assert.equal(total[7], res.totalExtra.toFixed(2));
  assert.equal(total[8], res.totalPaid.toFixed(2));
  assert.equal(total[9], "");
  assert.match(total[10], /Upfront fees: 5300\.00 USD; Total outlay: 554171\.40 USD/);
  assert.equal(csv.includes("NaN"), false);
  assert.equal(csv.includes("undefined"), false);
  assert.equal(csv.includes("Payoff"), true);
  // The capped prepayment row is fully escaped (its note has no raw commas breaking columns)
  const payoffRow = rows.find((r) => r[0] === String(res.actualMonths));
  assert.match(payoffRow[10], /Payoff/);
});

test("csvEscape and HTML/XML escapers neutralize hostile characters", () => {
  assert.equal(csvEscape("plain"), "plain");
  assert.equal(csvEscape('a,b"c\nd'), '"a,b""c\nd"');
  assert.equal(csvEscape("line\r\nbreak"), '"line\r\nbreak"');

  const payload = `<script>alert("x")</script> & 'quote' "dq"`;
  const html = escapeHtml(payload);
  assert.equal(html.includes("<"), false);
  assert.equal(html.includes(">"), false);
  assert.equal(html.includes('"'), false);
  assert.equal(html, "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;quote&#39; &quot;dq&quot;");
  const xml = escapeXml(`<img src=x onerror="1"> & 'a'`);
  assert.equal(xml, "&lt;img src=x onerror=&quot;1&quot;&gt; &amp; &apos;a&apos;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeXml(undefined), "");
});

test("copy summary text contains terms, results, comparison, yearly summary and fee note", () => {
  const res = calculateLoan(createSampleInput(JAN_2026));
  const text = loanToSummaryText(res);
  assert.match(text, /ForgeDesk — Loan EMI, Prepayment & Amortization Summary/);
  assert.match(text, /Scenario: Home \+ Prepayment Plan \(Sample\)/);
  assert.match(text, /Loan Amount: \$350,000\.00/);
  assert.match(text, /Monthly EMI: \$2,270\.09/);
  assert.match(text, new RegExp(`Payoff Date: ${res.payoffLabel}`));
  assert.match(text, /Months Saved vs Baseline: 180/);
  assert.match(text, /Interest Saved vs Baseline: \$268,364\.85/);
  assert.match(text, /Extra monthly payment: \$250\.00 every month/);
  assert.match(text, /Recurring lump sum: \$5,000\.00 every 1 year/);
  assert.match(text, /One-time prepayment: \$10,000\.00 in month 18/);
  assert.match(text, /BASELINE VS PREPAYMENT/);
  assert.match(text, /YEARLY SUMMARY/);
  assert.match(text, /Fee-inclusive cost note:/);
  assert.match(text, /not a regulatory APR/);
  assert.equal(text.includes(FEE_NOTE), true);
  assert.equal(text.includes("NaN"), false);
  const yearLines = res.yearly.map((y) => `${y.year} |`).filter((l) => text.includes(l));
  assert.equal(yearLines.length, res.yearly.length);

  // Baseline-only scenario reports no prepayments
  const baseText = loanToSummaryText(calculateLoan(baseInput()));
  assert.match(baseText, /None — baseline schedule only\./);
});

test("JSON export is parseable and mirrors inputs, summary, comparison, yearly and schedule", () => {
  const res = calculateLoan(createSampleInput(JAN_2026));
  const json = loanToJsonExport(res);
  const roundTrip = JSON.parse(JSON.stringify(json));
  assert.equal(roundTrip.version, 1);
  assert.equal(roundTrip.currency, "USD");
  assert.equal(roundTrip.scenarioName, "Home + Prepayment Plan (Sample)");
  assert.equal(roundTrip.inputs.loanAmount, 350000);
  assert.equal(roundTrip.inputs.annualRatePct, 6.75);
  assert.equal(roundTrip.inputs.tenureMonths, 360);
  assert.equal(roundTrip.inputs.extraMonthly, 250);
  assert.deepEqual(roundTrip.inputs.recurringLumpSum, { amount: 5000, every: 1, unit: "years", intervalMonths: 12 });
  assert.equal(roundTrip.inputs.oneTimePrepayments.length, 2);
  assert.equal(roundTrip.summary.monthlyEmi, res.emi);
  assert.equal(roundTrip.summary.payoffDate, res.payoffLabel);
  assert.equal(roundTrip.summary.totalInterest, res.totalInterest);
  assert.equal(roundTrip.summary.totalOutlay, res.totalOutlay);
  assert.equal(roundTrip.summary.monthsSaved, res.monthsSaved);
  assert.equal(roundTrip.comparison.length, 7);
  assert.equal(roundTrip.comparison[0].metric, "Monthly EMI");
  assert.equal(roundTrip.yearlySummary.length, res.yearly.length);
  assert.equal(roundTrip.schedule.length, res.actualMonths);
  assert.equal(roundTrip.schedule[0].month, 1);
  assert.equal(roundTrip.schedule[0].date, "2026-01");
  assert.equal(roundTrip.schedule[0].scheduledPayment, res.rows[0].payment);
  assert.equal(roundTrip.baseline.months, 360);
  assert.match(roundTrip.summary.feeInclusiveNote, /not a regulatory APR/);
});

/* ============================================================
   Real PDF binary
   ============================================================ */

function assertValidPdf(bytes) {
  assert.ok(bytes instanceof Uint8Array);
  const text = Buffer.from(bytes).toString("latin1");
  assert.equal(text.slice(0, 5), "%PDF-");
  assert.equal(text.slice(0, 8), "%PDF-1.4");
  assert.ok(text.endsWith("%%EOF\n"));
  assert.equal(/[^\x00-\x7F]/.test(text), false, "PDF must be pure ASCII for reliable byte offsets");

  const m = text.match(/startxref\n(\d+)\n%%EOF\n$/);
  assert.ok(m, "startxref present");
  const xrefPos = Number(m[1]);
  assert.equal(text.slice(xrefPos, xrefPos + 4), "xref");
  const section = text.slice(xrefPos);
  const header = section.match(/^xref\n0 (\d+)\n/);
  assert.ok(header, "xref header");
  const size = Number(header[1]);
  const entries = section.slice(header[0].length).split("\n");
  assert.equal(entries[0], "0000000000 65535 f ");
  for (let i = 1; i < size; i++) {
    const off = Number(entries[i].slice(0, 10));
    assert.ok(Number.isInteger(off) && off > 0, `offset for object ${i}`);
    assert.equal(text.slice(off, off + `${i} 0 obj`.length), `${i} 0 obj`, `object ${i} offset mismatch`);
  }
  assert.match(text, /\/Type \/Catalog/);
  assert.match(text, /\/Type \/Pages/);
  assert.match(text, /trailer << \/Size \d+ \/Root 1 0 R \/Info \d+ 0 R >>/);

  const pageCount = Number(text.match(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/)[1]);
  const pageObjects = text.match(/\/Type \/Page \/Parent 2 0 R/g) || [];
  assert.equal(pageObjects.length, pageCount);
  const kids = text.match(/\/Kids \[([^\]]*)\]/)[1].split(" ").filter((s) => s === "0" || s.endsWith("R") && s !== "R");
  assert.ok(kids.length > 0);
  return { text, pageCount };
}

test("PDF export is a real, structurally valid multi-page binary", () => {
  const res = calculateLoan(createSampleInput(JAN_2026));
  const bytes = buildLoanPdfBytes(res);
  const { text, pageCount } = assertValidPdf(bytes);
  assert.ok(bytes.length > 20000);
  assert.ok(pageCount >= 4, `expected multi-page report, got ${pageCount}`);
  assert.match(text, /LOAN REPORT/);
  assert.match(text, /BASELINE VS PREPAYMENT/);
  assert.match(text, /YEARLY SUMMARY/);
  assert.match(text, /FULL AMORTIZATION SCHEDULE/);
  assert.match(text, /FEE-INCLUSIVE COST NOTE/);
  assert.match(text, new RegExp(`Page 1 of ${pageCount}`));
  assert.match(text, new RegExp(`Page ${pageCount} of ${pageCount}`));
  assert.match(text, /ForgeDesk Loan Studio/);
  assert.match(text, /not a regulatory APR/);
  // Every schedule month appears in the PDF text layer
  assert.match(text, /Jan 2026/);
  assert.match(text, /Dec 2040/);
});

test("PDF stays valid with hostile scenario names, Unicode currency symbols and long tenures", () => {
  const hostileName = "Loan (Test) \\ <script>alert('x')</script> — ₹€£ ¥ emoji 🚀";
  const res = calculateLoan(baseInput({ currency: "INR", loanAmount: 5000000, annualRatePct: 8.5, tenureValue: 600, tenureUnit: "months", name: hostileName, processingFee: 1, otherUpfrontFees: 2500 }));
  assert.equal(res.ok, true);
  const bytes = buildLoanPdfBytes(res);
  const { text, pageCount } = assertValidPdf(bytes);
  assert.ok(pageCount >= 10);
  assert.equal(text.includes("<script>"), false);
  assert.equal(text.includes("INR "), true);
  // Parentheses are backslash-escaped inside PDF literal strings
  assert.equal(text.includes("\\(Test\\)"), true);
  assert.equal(text.includes("\\("), true);
  // Angle brackets inside text strings are neutralized so no tag-like text appears in the content stream
  assert.equal(text.includes("<script"), false);
  assert.equal(text.includes("<img"), false);
  assert.match(text, /\[script\]alert/);
  // 600 monthly rows must all be present
  const scheduleStart = text.indexOf("FULL AMORTIZATION SCHEDULE");
  assert.ok(scheduleStart > 0);
  assert.ok(text.includes("(600)") || text.includes(" 600 "));
  assert.match(text, /Page \d+ of \d+/);
});

test("PDF for a 0% loan with no prepayments is still multi-page and valid", () => {
  const res = calculateLoan(baseInput({ loanAmount: 12000, annualRatePct: 0, tenureValue: 12, tenureUnit: "months" }));
  const bytes = buildLoanPdfBytes(res);
  const { text, pageCount } = assertValidPdf(bytes);
  assert.equal(pageCount, 3);
  assert.match(text, /0% p\.a\./);
  assert.match(text, /None - baseline schedule only/);
  assert.match(text, /Page 3 of 3/);
});

/* ============================================================
   SVG charts
   ============================================================ */

test("donut chart is accessible, responsive and handles 0% interest", () => {
  const res = calculateLoan(createSampleInput(JAN_2026));
  const svg = buildDonutSvg(res);
  assert.match(svg, /^<svg /);
  assert.match(svg, /viewBox="0 0 220 172"/);
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="Donut chart: principal/);
  assert.match(svg, /<title>/);
  assert.equal(svg.includes("<script"), false);
  assert.equal(svg.includes("NaN"), false);
  assert.equal(svg.includes("undefined"), false);
  assert.equal((svg.match(/class="le-donut-seg"/g) || []).length, 2);
  assert.match(svg, /data-slice="principal"/);
  assert.match(svg, /data-slice="interest"/);
  assert.match(svg, /var\(--accent-solid\)/);
  assert.match(svg, /var\(--warning\)/);
  assert.match(svg, new RegExp(`${res.interestSharePct.toFixed(1)}%`));

  const zero = calculateLoan(baseInput({ loanAmount: 12000, annualRatePct: 0, tenureValue: 12, tenureUnit: "months" }));
  const zeroSvg = buildDonutSvg(zero);
  assert.equal((zeroSvg.match(/class="le-donut-seg"/g) || []).length, 1);
  assert.match(zeroSvg, /0\.0%/);
  assert.equal(zeroSvg.includes("NaN"), false);
});

test("balance-over-time chart renders baseline and prepayment series with data hooks", () => {
  const res = calculateLoan(createSampleInput(JAN_2026));
  const svg = buildBalanceChartSvg(res, { width: 571, height: 248 });
  assert.match(svg, /^<svg /);
  assert.match(svg, /viewBox="0 0 571 248"/);
  assert.match(svg, /role="img"/);
  assert.match(svg, /tabindex="0"/);
  assert.match(svg, /aria-label="Balance over time chart:/);
  assert.match(svg, /data-le-balance="1"/);
  assert.match(svg, /data-w="571"/);
  assert.match(svg, /data-maxmonths="360"/);
  assert.match(svg, /data-maxbal="350000"/);
  assert.match(svg, /class="le-cross-line"/);
  assert.match(svg, /stroke-dasharray="5 4"/);
  assert.equal((svg.match(/<path /g) || []).length >= 3, true);
  assert.equal(svg.includes("NaN"), false);
  assert.equal(svg.includes("undefined"), false);
  assert.equal(svg.includes("Infinity"), false);
  assert.match(svg, /Payoff Dec 2040/);
  assert.match(svg, /Jan 2026/);
  // The prepayment series must end at zero earlier than the baseline series
  assert.equal(res.baselineBalanceSeries.length, 361);
  assert.equal(res.balanceSeries.length, res.actualMonths + 1);
  assert.equal(res.baselineBalanceSeries[0], 350000);
  assert.equal(res.balanceSeries[res.balanceSeries.length - 1], 0);
  assert.ok(res.baselineBalanceSeries[res.actualMonths] > 0);

  // Compact/mobile variant and baseline-only loan
  const compact = buildBalanceChartSvg(res, { compact: true, width: 340, height: 232 });
  assert.match(compact, /viewBox="0 0 340 232"/);
  assert.equal(compact.includes("NaN"), false);
  assert.equal(compact.includes("undefined"), false);

  const base = calculateLoan(baseInput());
  const baseSvg = buildBalanceChartSvg(base);
  assert.match(baseSvg, /viewBox="0 0 560 248"/);
  assert.match(baseSvg, /Paid off Dec 2055/);
  assert.equal(baseSvg.includes("NaN"), false);
});

test("yearly stacked bar chart includes principal, extra and interest segments", () => {
  const res = calculateLoan(createSampleInput(JAN_2026));
  const svg = buildYearlyBarsSvg(res, { width: 571, height: 248 });
  assert.match(svg, /^<svg /);
  assert.match(svg, /viewBox="0 0 571 248"/);
  assert.match(svg, /role="img"/);
  assert.match(svg, /aria-label="Yearly stacked bar chart from 2026 to 2040/);
  assert.equal((svg.match(/class="le-bar-group"/g) || []).length, res.yearly.length);
  assert.equal((svg.match(/class="le-seg-principal"/g) || []).length, res.yearly.length);
  assert.equal((svg.match(/class="le-seg-extra"/g) || []).length, res.yearly.length);
  assert.equal((svg.match(/class="le-seg-interest"/g) || []).length, res.yearly.length);
  assert.match(svg, /var\(--accent-solid\)/);
  assert.match(svg, /var\(--success\)/);
  assert.match(svg, /var\(--warning\)/);
  assert.match(svg, /data-year="2026"/);
  assert.equal(svg.includes("NaN"), false);
  assert.equal(svg.includes("undefined"), false);
  assert.equal(svg.includes("<script"), false);

  const base = calculateLoan(baseInput());
  const baseSvg = buildYearlyBarsSvg(base, { compact: true, width: 340, height: 232 });
  assert.match(baseSvg, /viewBox="0 0 340 232"/);
  assert.equal((baseSvg.match(/class="le-seg-extra"/g) || []).length, 0);
  assert.equal((baseSvg.match(/class="le-bar-group"/g) || []).length, 30);
  assert.equal(baseSvg.includes("NaN"), false);
  assert.equal(baseSvg.includes("undefined"), false);
});

/* ============================================================
   Presets, sample & draft sanitisation
   ============================================================ */

test("all five presets and the sample load valid, self-consistent plans", () => {
  assert.equal(PRESET_LIST.length, 5);
  const now = new Date(2026, 8, 20); // Sep 2026
  for (const p of PRESET_LIST) {
    const input = getPreset(p.id, now);
    assert.equal(input.preset, p.id);
    assert.equal(input.startMonth, 9);
    assert.equal(input.startYear, 2026);
    const res = calculateLoan(input);
    assert.equal(res.ok, true, `preset ${p.id} should calculate`);
    assert.ok(res.actualMonths > 0);
    assert.equal(res.rows[res.rows.length - 1].closingMinor, 0);
  }
  const inrCar = getPreset("car", now, "INR");
  assert.equal(inrCar.currency, "INR");
  assert.equal(getPreset("car", now, "ZZZ").currency, "USD");

  const def = createDefaultInput(JAN_2026);
  const defRes = calculateLoan(def);
  assert.equal(defRes.ok, true);
  assert.equal(defRes.emi, 2528.27);
  assert.equal(defRes.upfrontFees, 5500);
  assert.equal(defRes.monthsSaved, 0);
  assert.equal(defRes.hasPrepayments, false);

  const sample = createSampleInput(JAN_2026);
  const sRes = calculateLoan(sample);
  assert.equal(sRes.ok, true);
  assert.equal(sRes.hasPrepayments, true);
  assert.equal(sample.oneTimePrepayments.length, 2);
  assert.ok(sRes.monthsSaved > 0);
  assert.ok(sRes.interestSaved > 100000);
  assert.ok(sRes.cappedExtras.length >= 1, "sample should demonstrate payoff-month capping");
  assert.equal(sRes.cappedExtras[0].month, sRes.actualMonths);
  assert.ok(sRes.cappedExtras[0].unused > 0);
});

test("sanitizeDraft repairs corrupt or hostile stored drafts without throwing", () => {
  const fallback = sanitizeDraft(null, JAN_2026);
  assert.equal(fallback.loanAmount, 400000);
  assert.equal(fallback.tenureUnit, "years");
  assert.equal(fallback.currency, "USD");
  assert.equal(sanitizeDraft("garbage", JAN_2026).loanAmount, 400000);
  assert.equal(sanitizeDraft([1, 2, 3], JAN_2026).loanAmount, 400000);
  assert.equal(calculateLoan(fallback).ok, true);

  const repaired = sanitizeDraft({
    name: "  <b>My Plan</b>  ",
    currency: "XYZ",
    loanAmount: "not-a-number",
    annualRatePct: 9.5,
    tenureValue: 24,
    tenureUnit: "months",
    startMonth: "7",
    startYear: 2028,
    feeMode: "flat",
    processingFee: 500,
    otherUpfrontFees: null,
    extraMonthly: -20,
    recurringExtraAmount: 1200,
    recurringExtraEvery: 3,
    recurringExtraUnit: "months",
    oneTimePrepayments: Array.from({ length: 40 }, (_, i) => ({ month: i + 1, amount: 100 })),
  }, JAN_2026);
  assert.equal(repaired.name, "<b>My Plan</b>");
  assert.equal(repaired.currency, "USD");
  assert.equal(repaired.loanAmount, 400000);
  assert.equal(repaired.annualRatePct, 9.5);
  assert.equal(repaired.tenureValue, 24);
  assert.equal(repaired.tenureUnit, "months");
  assert.equal(repaired.startMonth, 7);
  assert.equal(repaired.startYear, 2028);
  assert.equal(repaired.feeMode, "flat");
  assert.equal(repaired.processingFee, 500);
  assert.equal(repaired.otherUpfrontFees, 1500);
  assert.equal(repaired.extraMonthly, 0);
  assert.equal(repaired.oneTimePrepayments.length, LIMITS.maxOneTime);
  assert.equal(repaired.recurringExtraUnit, "months");
  assert.equal(calculateLoan(repaired).ok, true);
});

test("hostile scenario names stay inert in summary text and JSON export", () => {
  const evil = `<img src=x onerror="alert('xss')"> & "quotes"`;
  const res = calculateLoan(baseInput({ name: evil }));
  assert.equal(res.ok, true);
  const json = loanToJsonExport(res);
  assert.equal(json.scenarioName, evil);
  const parsed = JSON.parse(JSON.stringify(json));
  assert.equal(parsed.scenarioName, evil);
  const summary = loanToSummaryText(res);
  assert.equal(summary.includes(`Scenario: ${evil}`), true);
  // HTML escaping is what the UI applies before injecting the name
  assert.equal(escapeHtml(evil).includes("<img"), false);
  // PDF escapes/transliterates but remains structurally valid
  const { text } = assertValidPdf(buildLoanPdfBytes(res));
  assert.equal(text.includes("<img"), false);
  // Charts never interpolate the free-text scenario name
  assert.equal(buildDonutSvg(res).includes("onerror"), false);
  assert.equal(buildBalanceChartSvg(res).includes("onerror"), false);
  assert.equal(buildYearlyBarsSvg(res).includes("onerror"), false);
});

/* ============================================================
   Static page contract, shell contract & banned substrings
   ============================================================ */

test("index.html satisfies the ForgeDesk shell contract and contains zero banned substrings", () => {
  const html = fs.readFileSync(path.join(SITE_DIR, "index.html"), "utf8");
  const js = fs.readFileSync(path.join(SITE_DIR, "tool.js"), "utf8");

  // Shell contract
  const headerPos = html.indexOf('<div id="fd-header-slot"></div>');
  const mainPos = html.indexOf('<main class="fd-container fd-wb-main">');
  const footerPos = html.indexOf('<div id="fd-footer-slot"></div>');
  assert.ok(headerPos > 0 && mainPos > headerPos && footerPos > mainPos, "header/main/footer slot order");
  assert.match(html, /<link rel="stylesheet" href="\/assets\/styles\.css" \/>/);
  assert.match(html, /import \{ initShell, createUndoStack, initSlidingTabs, escapeHtml \} from "\/assets\/shell\.js";/);
  assert.match(html, /import \{ icon \} from "\/assets\/icons\.js";/);
  assert.match(html, /initShell\(\{ toolSlug: "loan-emi-studio" \}\)/);
  assert.match(html, /els\.heroIcon\.innerHTML = icon\("bank", "fd-icon-lg"\)/);
  assert.match(html, /<link rel="canonical" href="https:\/\/forgedesk-7pd\.pages\.dev\/tools\/loan-emi-studio\/" \/>/);
  assert.match(html, /<title>Loan \/ EMI &amp; Prepayment Studio — Amortization, Charts &amp; PDF \| ForgeDesk<\/title>/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /property="og:url" content="https:\/\/forgedesk-7pd\.pages\.dev\/tools\/loan-emi-studio\/"/);
  assert.match(html, /"@type": "SoftwareApplication"/);
  assert.match(html, /"@type": "FAQPage"/);
  assert.match(html, /<h1>Loan EMI, Prepayment &amp; Amortization Studio<\/h1>/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "exactly one H1");
  assert.match(html, /class="fd-pro-banner[^"]*"/);
  assert.match(html, /Multi-Currency Finance &amp; Profit Dashboard — \$19/);
  assert.match(html, /href="\/pricing\/"/);
  assert.match(html, /<section class="fd-container" style="padding-top:32px"><div id="fd-related-slot"><\/div><\/section>/);
  assert.equal(/<script[^>]+src=/.test(html), false, "no external runtime scripts");
  assert.equal(/https?:\/\/[^"'\s]+\.(js|mjs)/.test(html), false, "no CDN runtime scripts");

  // JSON-LD blocks must be valid JSON
  const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(ldBlocks.length, 1);
  const ld = JSON.parse(ldBlocks[0][1]);
  assert.equal(ld["@graph"].length, 2);
  assert.equal(ld["@graph"][1].mainEntity.length, 5);

  // No inline event handler attributes
  assert.equal(/\son(click|input|change|load|error|submit)=/i.test(html), false);

  // Banned substrings — never present anywhere in the shipped files
  const banned = ["TODO", "FIXME", "Lorem ipsum", "console.log(", "alert(", "prompt(", "confirm("];
  for (const needle of banned) {
    assert.equal(html.includes(needle), false, `index.html must not contain ${needle}`);
    assert.equal(js.includes(needle), false, `tool.js must not contain ${needle}`);
  }
});
