import test from "node:test";
import assert from "node:assert/strict";

import {
  CURRENCIES,
  PRESETS,
  PRESET_MAP,
  PRESET_GROUPS,
  RATE_REFERENCE,
  MODES,
  ROUNDING_MODES,
  DISCLAIMER,
  RATES_AS_OF,
  parseDecimalToScaled,
  toMinorExact,
  toMinor,
  minorToDecimalString,
  fromMinor,
  formatMinor,
  formatMinorPdf,
  formatCompactMinor,
  formatRatePct,
  formatQty,
  csvEscape,
  escapeHtml,
  divRoundHalfUp,
  roundMoney,
  allocateComponents,
  getComponentSpec,
  calculateTax,
  createDefaultState,
  normalizeState,
  stateToCalcInput,
  stateSignature,
  createHistoryEntry,
  pushHistoryEntry,
  normalizeHistory,
  calculateInvoiceLine,
  calculateInvoice,
  buildTaxCsv,
  buildTaxJson,
  buildTaxCopyText,
  buildTaxPdfPayload,
  buildTaxPdfBytes,
} from "../site/tools/tax-reverse-studio/calc.js";

const FIXED_NOW = new Date("2026-12-30T10:00:00.000Z");
const decode = (bytes) => new TextDecoder().decode(bytes);

/** Minimal RFC 4180 CSV parser used to verify exported records round-trip cleanly. */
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
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* Catalog, currencies, formatting                                     */
/* ------------------------------------------------------------------ */

test("currency table, presets and rate reference are complete", () => {
  assert.deepEqual(Object.keys(CURRENCIES), ["USD", "EUR", "GBP", "INR", "AUD", "CAD", "AED", "SGD"]);
  for (const cfg of Object.values(CURRENCIES)) {
    assert.ok(cfg.symbol.length > 0);
    assert.ok(cfg.label.length > 0);
    assert.ok(cfg.locale.length > 0);
    assert.ok(cfg.pdfPrefix.endsWith(" "));
  }

  const ids = PRESETS.map((p) => p.id);
  const required = [
    "in_0",
    "in_5_igst",
    "in_5_cgst",
    "in_12_igst",
    "in_12_cgst",
    "in_18_igst",
    "in_18_cgst",
    "in_28_igst",
    "in_28_cgst",
    "uk_20",
    "eu_19",
    "eu_20",
    "eu_21",
    "eu_23",
    "au_10",
    "ca_5",
    "ca_13",
    "ca_15",
    "ae_5",
    "sg_9",
    "custom",
  ];
  for (const id of required) assert.ok(ids.includes(id), `missing preset ${id}`);
  assert.equal(new Set(ids).size, ids.length, "preset ids must be unique");

  for (const rate of [5, 12, 18, 28]) {
    const igst = PRESET_MAP[`in_${rate}_igst`];
    const cgst = PRESET_MAP[`in_${rate}_cgst`];
    assert.equal(igst.ratePct, rate);
    assert.equal(cgst.ratePct, rate);
    assert.equal(igst.split, false);
    assert.equal(cgst.split, true);
    assert.equal(igst.currency, "INR");
    assert.equal(cgst.currency, "INR");
    assert.equal(igst.taxName, "IGST");
    assert.ok(cgst.label.includes(`CGST ${rate / 2}%`));
    assert.ok(cgst.label.includes(`SGST ${rate / 2}%`));
    assert.equal(igst.allowsCess, true);
    assert.equal(cgst.allowsCess, true);
    assert.equal(igst.allowsSplit, true);
    assert.equal(cgst.allowsSplit, true);
  }
  assert.equal(PRESET_MAP.in_0.ratePct, 0);
  assert.equal(PRESET_MAP.in_0.allowsSplit, false);
  assert.equal(PRESET_MAP.uk_20.ratePct, 20);
  assert.equal(PRESET_MAP.uk_20.currency, "GBP");
  assert.equal(PRESET_MAP.uk_20.allowsCess, false);
  assert.equal(PRESET_MAP.eu_19.currency, "EUR");
  assert.equal(PRESET_MAP.eu_23.ratePct, 23);
  assert.equal(PRESET_MAP.au_10.ratePct, 10);
  assert.equal(PRESET_MAP.ca_5.taxName, "GST");
  assert.equal(PRESET_MAP.ca_13.taxName, "HST");
  assert.equal(PRESET_MAP.ca_15.ratePct, 15);
  assert.equal(PRESET_MAP.ae_5.currency, "AED");
  assert.equal(PRESET_MAP.sg_9.currency, "SGD");
  assert.equal(PRESET_MAP.custom.custom, true);
  assert.equal(PRESET_MAP.custom.currency, null);

  for (const group of PRESET_GROUPS) {
    assert.ok(PRESETS.some((p) => p.group === group), `empty preset group ${group}`);
  }

  assert.ok(RATE_REFERENCE.length >= 10);
  for (const row of RATE_REFERENCE) {
    assert.ok(PRESET_MAP[row.presetId], `reference row points to unknown preset ${row.presetId}`);
    assert.ok(row.jurisdiction && row.tax && row.standardRate && row.note);
  }
  assert.ok(DISCLAIMER.includes("Not tax"));
  assert.equal(RATES_AS_OF, "December 2026");
  assert.equal(MODES.add.tab, "Add tax");
  assert.equal(MODES.remove.tab, "Remove tax");
  assert.equal(MODES.reverse.tab, "Reverse from tax");
  assert.equal(Object.keys(ROUNDING_MODES).length, 3);
});

test("formatMinor, formatMinorPdf and formatCompactMinor format exact amounts", () => {
  assert.equal(formatMinor(118000, "INR"), "₹1,180.00");
  assert.equal(formatMinor(118000, "USD"), "$1,180.00");
  assert.equal(formatMinor(118000, "EUR"), "€1,180.00");
  assert.equal(formatMinor(118000, "GBP"), "£1,180.00");
  assert.equal(formatMinor(118000, "AUD"), "A$1,180.00");
  assert.equal(formatMinor(118000, "CAD"), "CA$1,180.00");
  assert.equal(formatMinor(118000, "AED"), "AED 1,180.00");
  assert.equal(formatMinor(118000, "SGD"), "S$1,180.00");
  assert.equal(formatMinor(12345678, "INR"), "₹1,23,456.78");
  assert.equal(formatMinor(0, "USD"), "$0.00");
  assert.equal(formatMinor(5, "USD"), "$0.05");
  assert.equal(formatMinor(118000, "ZZZ"), "$1,180.00");
  assert.equal(formatMinor(118000n, "USD"), "$1,180.00");

  assert.equal(formatMinorPdf(118000, "INR"), "INR 1,180.00");
  assert.equal(formatMinorPdf(123456789, "EUR"), "EUR 1,234,567.89");
  assert.equal(formatMinorPdf(-500, "USD"), "-USD 5.00");

  assert.equal(formatCompactMinor(118000, "INR"), "₹1,180");
  assert.equal(formatCompactMinor(118050, "INR"), "₹1,180.50");
  const compact = formatCompactMinor(12345600, "INR");
  assert.ok(compact.startsWith("₹"));
  assert.ok(compact.length <= 8);

  assert.equal(formatRatePct(18), "18");
  assert.equal(formatRatePct(9.5), "9.5");
  assert.equal(formatRatePct(9.975), "9.975");
  assert.equal(formatQty(1), "1");
  assert.equal(formatQty(2.5), "2.5");
});

/* ------------------------------------------------------------------ */
/* Core modes: India 18% examples                                      */
/* ------------------------------------------------------------------ */

test("India 18% IGST add, remove and reverse examples", () => {
  const add = calculateTax({ presetId: "in_18_igst", amount: "1000" });
  assert.equal(add.ok, true);
  assert.equal(add.errors.length, 0);
  assert.equal(add.ratePct, 18);
  assert.equal(add.cessPct, 0);
  assert.equal(add.netMinor, 100000);
  assert.equal(add.mainTaxMinor, 18000);
  assert.equal(add.taxMinor, 18000);
  assert.equal(add.grossMinor, 118000);
  assert.equal(add.net, 1000);
  assert.equal(add.tax, 180);
  assert.equal(add.gross, 1180);
  assert.deepEqual(add.components, [{ key: "tax", name: "IGST", ratePct: 18, amountMinor: 18000, amount: 180 }]);
  assert.equal(add.formula.lines.length, 3);
  assert.equal(add.formula.lines[0].label, "Taxable value");
  assert.equal(add.formula.lines[0].text, "₹1,000.00 × 1 = ₹1,000.00");
  assert.equal(add.formula.lines[1].text, "₹1,000.00 × 18% = ₹180.00");
  assert.equal(add.formula.lines[2].text, "₹1,000.00 + ₹180.00 = ₹1,180.00");
  assert.equal(add.steps.length, 3);
  assert.equal(add.steps[0].label, "Taxable value (net)");
  assert.equal(add.steps[1].label, "IGST @ 18%");
  assert.equal(add.steps[1].amountMinor, 18000);
  assert.equal(add.steps[2].kind, "total");
  assert.equal(add.steps[2].amountMinor, 118000);
  assert.ok(add.summaryLine.includes("Gross ₹1,180.00"));
  assert.equal(add.heroLabel, "Gross total (tax-inclusive)");

  const addLarge = calculateTax({ presetId: "in_18_igst", amount: "10000" });
  assert.equal(addLarge.taxMinor, 180000);
  assert.equal(addLarge.grossMinor, 1180000);
  assert.equal(formatMinor(addLarge.grossMinor, "INR"), "₹11,800.00");

  const remove = calculateTax({ mode: "remove", presetId: "in_18_igst", amount: "1180" });
  assert.equal(remove.ok, true);
  assert.equal(remove.netMinor, 100000);
  assert.equal(remove.taxMinor, 18000);
  assert.equal(remove.grossMinor, 118000);
  assert.equal(remove.components[0].amountMinor, 18000);
  assert.equal(remove.formula.lines.length, 4);
  assert.equal(remove.formula.lines[1].label, "Net (excl. tax)");
  assert.equal(remove.formula.lines[1].text, "₹1,180.00 × 100 ÷ 118 = ₹1,000.00");
  assert.equal(remove.steps[0].label, "Gross entered");
  assert.equal(remove.steps[remove.steps.length - 1].kind, "total");

  const removeLarge = calculateTax({ mode: "remove", presetId: "in_18_igst", amount: "11800" });
  assert.equal(removeLarge.netMinor, 1000000);
  assert.equal(removeLarge.taxMinor, 180000);
  assert.equal(removeLarge.grossMinor, 1180000);

  const reverse = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "180" });
  assert.equal(reverse.ok, true);
  assert.equal(reverse.netMinor, 100000);
  assert.equal(reverse.taxMinor, 18000);
  assert.equal(reverse.grossMinor, 118000);
  assert.equal(reverse.formula.lines.length, 2);
  assert.equal(reverse.formula.lines[0].text, "₹180.00 × 100 ÷ 18 = ₹1,000.00");
  assert.equal(reverse.steps[0].label, "Tax amount entered");
  assert.equal(reverse.steps[1].label, "Net (excl. tax)");

  const reverseLarge = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "1800" });
  assert.equal(reverseLarge.netMinor, 1000000);
  assert.equal(reverseLarge.taxMinor, 180000);
  assert.equal(reverseLarge.grossMinor, 1180000);
});

test("inclusive and exclusive round trips hold across rates and amounts", () => {
  const presets = [
    "in_5_igst",
    "in_12_igst",
    "in_18_igst",
    "in_28_igst",
    "uk_20",
    "eu_19",
    "eu_20",
    "eu_21",
    "eu_23",
    "au_10",
    "ca_13",
    "ca_15",
    "ae_5",
  ];
  const amounts = ["100", "999.99", "1234.56", "0.01", "17.5", "49.95"];
  for (const presetId of presets) {
    for (const amount of amounts) {
      const add = calculateTax({ presetId, amount });
      assert.equal(add.ok, true, `${presetId} ${amount}`);
      assert.equal(add.netMinor + add.taxMinor, add.grossMinor, "add identity");

      const grossStr = minorToDecimalString(add.grossMinor);
      const removed = calculateTax({ mode: "remove", presetId, amount: grossStr });
      assert.equal(removed.ok, true);
      assert.equal(removed.netMinor, add.netMinor, `round trip net ${presetId} ${amount}`);
      assert.equal(removed.taxMinor, add.taxMinor, `round trip tax ${presetId} ${amount}`);
      assert.equal(removed.grossMinor, add.grossMinor, `round trip gross ${presetId} ${amount}`);

      const addedBack = calculateTax({ presetId, amount: minorToDecimalString(removed.netMinor) });
      assert.equal(addedBack.netMinor, add.netMinor);
      assert.ok(Math.abs(addedBack.grossMinor - add.grossMinor) <= 1, "remove -> add stays within one minor unit");
      assert.equal(addedBack.netMinor + addedBack.taxMinor, addedBack.grossMinor);
    }
  }
});

/* ------------------------------------------------------------------ */
/* CGST / SGST split and exact allocation                              */
/* ------------------------------------------------------------------ */

test("CGST and SGST split allocates exactly, including odd rates and remainders", () => {
  const standard = calculateTax({ presetId: "in_18_cgst", amount: "1000" });
  assert.equal(standard.ok, true);
  assert.equal(standard.split, true);
  assert.equal(standard.taxMinor, 18000);
  assert.deepEqual(
    standard.components.map((c) => [c.name, c.ratePct, c.amountMinor]),
    [
      ["CGST", 9, 9000],
      ["SGST", 9, 9000],
    ]
  );
  assert.equal(standard.components.reduce((s, c) => s + c.amountMinor, 0), standard.taxMinor);
  assert.ok(standard.steps.some((s) => s.label === "CGST @ 9%"));
  assert.ok(standard.steps.some((s) => s.label === "SGST @ 9%"));

  const odd = calculateTax({ presetId: "in_5_cgst", amount: "333.33" });
  assert.equal(odd.ok, true);
  assert.equal(odd.netMinor, 33333);
  assert.equal(odd.taxMinor, 1667);
  assert.equal(odd.components[0].ratePct, 2.5);
  assert.equal(odd.components[1].ratePct, 2.5);
  assert.equal(odd.components[0].amountMinor, 834);
  assert.equal(odd.components[1].amountMinor, 833);
  assert.equal(odd.components[0].amountMinor + odd.components[1].amountMinor, odd.taxMinor);

  const tiny = calculateTax({ presetId: "in_12_cgst", amount: "0.10" });
  assert.equal(tiny.taxMinor, 1);
  assert.equal(tiny.components[0].amountMinor, 1);
  assert.equal(tiny.components[1].amountMinor, 0);
  assert.equal(tiny.components[0].amountMinor + tiny.components[1].amountMinor, 1);

  const customSplit = calculateTax({ presetId: "custom", ratePct: "7.5", amount: "99.99", split: true, currency: "USD" });
  assert.equal(customSplit.ok, true);
  assert.equal(customSplit.netMinor, 9999);
  assert.equal(customSplit.taxMinor, 750);
  assert.deepEqual(
    customSplit.components.map((c) => [c.name, c.ratePct, c.amountMinor]),
    [
      ["CGST", 3.75, 375],
      ["SGST", 3.75, 375],
    ]
  );

  const halfTie = calculateTax({ presetId: "custom", ratePct: "1", amount: "0.50", split: true, currency: "USD" });
  assert.equal(halfTie.netMinor, 50);
  assert.equal(halfTie.taxMinor, 1);
  assert.equal(halfTie.components[0].amountMinor, 1);
  assert.equal(halfTie.components[1].amountMinor, 0);

  // Exhaustive small-amount sweep: components always sum and never differ by more than one minor unit
  for (let minor = 1; minor <= 60; minor++) {
    const res = calculateTax({ presetId: "in_5_cgst", amount: minorToDecimalString(minor) });
    const [a, b] = res.components;
    assert.equal(a.amountMinor + b.amountMinor, res.taxMinor, `sum for ${minor}`);
    assert.ok(Math.abs(a.amountMinor - b.amountMinor) <= 1, `balance for ${minor}`);
  }

  // Remove and reverse modes split identically
  const removeSplit = calculateTax({ mode: "remove", presetId: "in_18_cgst", amount: "1180" });
  assert.equal(removeSplit.netMinor, 100000);
  assert.equal(removeSplit.components[0].amountMinor, 9000);
  assert.equal(removeSplit.components[1].amountMinor, 9000);
  assert.equal(removeSplit.components[0].amountMinor + removeSplit.components[1].amountMinor, removeSplit.taxMinor);

  const reverseSplit = calculateTax({ mode: "reverse", presetId: "in_18_cgst", amount: "180" });
  assert.equal(reverseSplit.netMinor, 100000);
  assert.equal(reverseSplit.components[0].amountMinor, 9000);
  assert.equal(reverseSplit.components[1].amountMinor, 9000);
});

test("allocateComponents, divRoundHalfUp and roundMoney behave deterministically", () => {
  assert.deepEqual(allocateComponents(101n, [1n, 1n]), [51n, 50n]);
  assert.deepEqual(allocateComponents(1n, [1, 1]), [1n, 0n]);
  assert.deepEqual(allocateComponents(0n, [1, 1]), [0n, 0n]);
  assert.deepEqual(allocateComponents(7n, [0, 0]), [0n, 0n]);
  const three = allocateComponents(100n, [1, 1, 1]);
  assert.equal(three.reduce((s, v) => s + v, 0n), 100n);
  assert.equal(three.length, 3);
  const weighted = allocateComponents(1000n, [1, 3]);
  assert.deepEqual(weighted, [250n, 750n]);
  assert.equal(weighted[0] + weighted[1], 1000n);

  assert.equal(divRoundHalfUp(5n, 2n), 3n);
  assert.equal(divRoundHalfUp(4n, 2n), 2n);
  assert.equal(divRoundHalfUp(1n, 3n), 0n);
  assert.equal(divRoundHalfUp(2n, 3n), 1n);
  assert.equal(divRoundHalfUp(-5n, 2n), -3n);

  assert.equal(roundMoney(10050, "half_up"), 10050n);
  assert.equal(roundMoney(10050, "truncate"), 10000n);
  assert.equal(roundMoney(10050, "nearest_whole"), 10100n);
  assert.equal(roundMoney(10049, "nearest_whole"), 10000n);
  assert.equal(roundMoney(10049, "truncate"), 10000n);
  assert.equal(roundMoney(0, "nearest_whole"), 0n);

  assert.deepEqual(getComponentSpec(PRESET_MAP.in_18_igst, { ratePct: 18, split: false }), [
    { key: "tax", name: "IGST", ratePct: 18 },
  ]);
  assert.deepEqual(getComponentSpec(PRESET_MAP.in_18_cgst, { ratePct: 18, split: true }), [
    { key: "cgst", name: "CGST", ratePct: 9 },
    { key: "sgst", name: "SGST", ratePct: 9 },
  ]);
});

/* ------------------------------------------------------------------ */
/* Compensation cess                                                   */
/* ------------------------------------------------------------------ */

test("compensation cess applies on the taxable value for India presets and in all modes", () => {
  const add = calculateTax({ presetId: "in_18_igst", amount: "1000", cessPct: "12" });
  assert.equal(add.ok, true);
  assert.equal(add.cessPct, 12);
  assert.equal(add.combinedRatePct, 30);
  assert.equal(add.mainTaxMinor, 18000);
  assert.equal(add.cessMinor, 12000);
  assert.equal(add.taxMinor, 30000);
  assert.equal(add.grossMinor, 130000);
  assert.deepEqual(
    add.components.map((c) => [c.name, c.ratePct, c.amountMinor]),
    [
      ["IGST", 18, 18000],
      ["Compensation Cess", 12, 12000],
    ]
  );
  assert.equal(add.components.reduce((s, c) => s + c.amountMinor, 0), add.taxMinor);

  const splitAdd = calculateTax({ presetId: "in_18_cgst", amount: "1000", cessPct: "12" });
  assert.deepEqual(
    splitAdd.components.map((c) => [c.name, c.ratePct, c.amountMinor]),
    [
      ["CGST", 9, 9000],
      ["SGST", 9, 9000],
      ["Compensation Cess", 12, 12000],
    ]
  );
  assert.equal(splitAdd.components.reduce((s, c) => s + c.amountMinor, 0), splitAdd.taxMinor);
  assert.equal(splitAdd.taxMinor, 30000);

  const remove = calculateTax({ mode: "remove", presetId: "in_18_igst", amount: "1300", cessPct: "12" });
  assert.equal(remove.ok, true);
  assert.equal(remove.netMinor, 100000);
  assert.equal(remove.mainTaxMinor, 18000);
  assert.equal(remove.cessMinor, 12000);
  assert.equal(remove.taxMinor, 30000);
  assert.equal(remove.grossMinor, 130000);
  assert.equal(remove.components[0].amountMinor + remove.components[1].amountMinor, remove.taxMinor);

  const reverse = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "300", cessPct: "12" });
  assert.equal(reverse.ok, true);
  assert.equal(reverse.netMinor, 100000);
  assert.equal(reverse.mainTaxMinor, 18000);
  assert.equal(reverse.cessMinor, 12000);
  assert.equal(reverse.taxMinor, 30000);
  assert.equal(reverse.grossMinor, 130000);

  const nonIndia = calculateTax({ presetId: "uk_20", amount: "1000", cessPct: "12" });
  assert.equal(nonIndia.ok, true);
  assert.equal(nonIndia.cessPct, 0);
  assert.equal(nonIndia.cessMinor, 0);
  assert.equal(nonIndia.taxMinor, 20000);
  assert.equal(nonIndia.components.length, 1);
  assert.equal(nonIndia.components[0].name, "VAT");

  const customCess = calculateTax({ presetId: "custom", ratePct: "10", cessPct: "5", amount: "1000", currency: "USD" });
  assert.equal(customCess.ok, true);
  assert.equal(customCess.mainTaxMinor, 10000);
  assert.equal(customCess.cessMinor, 5000);
  assert.equal(customCess.taxMinor, 15000);
  assert.deepEqual(
    customCess.components.map((c) => [c.name, c.amountMinor]),
    [
      ["Tax", 10000],
      ["Compensation Cess", 5000],
    ]
  );

  const reverseOnlyCess = calculateTax({ mode: "reverse", presetId: "in_0", amount: "120", cessPct: "12" });
  assert.equal(reverseOnlyCess.ok, true);
  assert.equal(reverseOnlyCess.netMinor, 100000);
  assert.equal(reverseOnlyCess.mainTaxMinor, 0);
  assert.equal(reverseOnlyCess.cessMinor, 12000);
  assert.equal(reverseOnlyCess.grossMinor, 112000);
  assert.equal(reverseOnlyCess.components.reduce((s, c) => s + c.amountMinor, 0), reverseOnlyCess.taxMinor);
});

/* ------------------------------------------------------------------ */
/* Discounts and additional charges                                    */
/* ------------------------------------------------------------------ */

test("discounts apply before tax in add mode and proportionally in remove mode", () => {
  const pctAdd = calculateTax({
    presetId: "in_18_igst",
    amount: "1000",
    qty: "2",
    discountType: "pct",
    discountValue: "10",
  });
  assert.equal(pctAdd.ok, true);
  assert.equal(pctAdd.lineBaseMinor, 200000);
  assert.equal(pctAdd.discountMinor, 20000);
  assert.equal(pctAdd.netMinor, 180000);
  assert.equal(pctAdd.taxMinor, 32400);
  assert.equal(pctAdd.grossMinor, 212400);
  assert.equal(pctAdd.steps[0].label, "Line base");
  assert.equal(pctAdd.steps[1].kind, "discount");
  assert.equal(pctAdd.steps[1].amountMinor, -20000);
  assert.equal(pctAdd.steps[2].label, "Taxable value (net)");
  assert.ok(pctAdd.formula.lines[0].text.includes("discount"));

  const flatAdd = calculateTax({
    presetId: "in_18_igst",
    amount: "1000",
    qty: "2",
    discountType: "flat",
    discountValue: "150.50",
  });
  assert.equal(flatAdd.lineBaseMinor, 200000);
  assert.equal(flatAdd.discountMinor, 15050);
  assert.equal(flatAdd.netMinor, 184950);
  assert.equal(flatAdd.taxMinor, 33291);
  assert.equal(flatAdd.grossMinor, 218241);

  const cappedFlat = calculateTax({
    presetId: "in_18_igst",
    amount: "100",
    discountType: "flat",
    discountValue: "500",
  });
  assert.equal(cappedFlat.ok, true);
  assert.equal(cappedFlat.discountMinor, 10000);
  assert.equal(cappedFlat.netMinor, 0);
  assert.equal(cappedFlat.taxMinor, 0);
  assert.equal(cappedFlat.grossMinor, 0);

  const fullPct = calculateTax({ presetId: "in_18_igst", amount: "100", discountType: "pct", discountValue: "100" });
  assert.equal(fullPct.ok, true);
  assert.equal(fullPct.netMinor, 0);
  assert.equal(fullPct.taxMinor, 0);
  assert.equal(fullPct.grossMinor, 0);

  const pctRemove = calculateTax({
    mode: "remove",
    presetId: "in_18_igst",
    amount: "1180",
    discountType: "pct",
    discountValue: "10",
  });
  assert.equal(pctRemove.ok, true);
  assert.equal(pctRemove.enteredMinor, 118000);
  assert.equal(pctRemove.discountMinor, 11800);
  assert.equal(pctRemove.grossAfterDiscountMinor, 106200);
  assert.equal(pctRemove.netMinor, 90000);
  assert.equal(pctRemove.taxMinor, 16200);
  assert.equal(pctRemove.grossMinor, 106200);
  assert.equal(pctRemove.steps[1].kind, "discount");
  assert.equal(pctRemove.steps[2].label, "Discounted gross");
  assert.equal(pctRemove.steps[2].amountMinor, 106200);

  const flatRemove = calculateTax({
    mode: "remove",
    presetId: "in_18_igst",
    amount: "1180",
    discountType: "flat",
    discountValue: "118",
  });
  assert.equal(flatRemove.discountMinor, 11800);
  assert.equal(flatRemove.netMinor, 90000);
  assert.equal(flatRemove.taxMinor, 16200);
  assert.equal(flatRemove.grossMinor, 106200);

  const removeQty = calculateTax({ mode: "remove", presetId: "in_18_igst", amount: "590", qty: "2" });
  assert.equal(removeQty.enteredMinor, 118000);
  assert.equal(removeQty.netMinor, 100000);
  assert.equal(removeQty.taxMinor, 18000);
  assert.equal(removeQty.grossMinor, 118000);

  // Additional charges are added after tax and never taxed
  const addWithCharges = calculateTax({ presetId: "in_18_igst", amount: "1000", additional: "50" });
  assert.equal(addWithCharges.taxMinor, 18000);
  assert.equal(addWithCharges.additionalMinor, 5000);
  assert.equal(addWithCharges.grossMinor, 123000);
  assert.equal(addWithCharges.steps[addWithCharges.steps.length - 2].kind, "additional");

  const removeWithCharges = calculateTax({ mode: "remove", presetId: "in_18_igst", amount: "1180", additional: "50" });
  assert.equal(removeWithCharges.netMinor, 100000);
  assert.equal(removeWithCharges.taxMinor, 18000);
  assert.equal(removeWithCharges.grossMinor, 123000);

  const reverseWithCharges = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "180", additional: "20" });
  assert.equal(reverseWithCharges.netMinor, 100000);
  assert.equal(reverseWithCharges.taxMinor, 18000);
  assert.equal(reverseWithCharges.additionalMinor, 2000);
  assert.equal(reverseWithCharges.grossMinor, 120000);
});

test("reverse from tax ignores quantity and discount inputs and rounds net half-up", () => {
  const reverse = calculateTax({
    mode: "reverse",
    presetId: "in_18_igst",
    amount: "180",
    qty: "0",
    discountType: "pct",
    discountValue: "250",
  });
  assert.equal(reverse.ok, true);
  assert.equal(reverse.netMinor, 100000);
  assert.equal(reverse.taxMinor, 18000);
  assert.equal(reverse.grossMinor, 118000);
  assert.equal(reverse.qty, 1);
  assert.equal(reverse.discountType, "none");
  assert.equal(reverse.discountMinor, 0);

  const rounded = calculateTax({ mode: "reverse", presetId: "in_12_igst", amount: "100" });
  assert.equal(rounded.ok, true);
  assert.equal(rounded.netMinor, 83333);
  assert.equal(rounded.taxMinor, 10000);
  assert.equal(rounded.grossMinor, 93333);
  assert.equal(rounded.netMinor + rounded.taxMinor, rounded.grossMinor);

  const split = calculateTax({ mode: "reverse", presetId: "in_18_cgst", amount: "180" });
  assert.equal(split.components[0].amountMinor, 9000);
  assert.equal(split.components[1].amountMinor, 9000);
  assert.equal(split.components[0].amountMinor + split.components[1].amountMinor, split.taxMinor);
});

/* ------------------------------------------------------------------ */
/* Precision, rounding modes, boundaries                               */
/* ------------------------------------------------------------------ */

test("integer minor-unit parsing eliminates 1.005-style floating-point errors", () => {
  assert.equal(parseDecimalToScaled("1.005", 2), 101n);
  assert.equal(parseDecimalToScaled(1.005, 2), 101n);
  assert.equal(parseDecimalToScaled("1.004", 2), 100n);
  assert.equal(parseDecimalToScaled("2.675", 2), 268n);
  assert.equal(parseDecimalToScaled("0.005", 2), 1n);
  assert.equal(parseDecimalToScaled("19.99", 2), 1999n);
  assert.equal(parseDecimalToScaled("18", 4), 180000n);
  assert.equal(parseDecimalToScaled("9.975", 4), 99750n);
  assert.equal(parseDecimalToScaled("0.0001", 4), 1n);
  assert.equal(parseDecimalToScaled("1,234.56", 2), 123456n);
  assert.equal(parseDecimalToScaled(".5", 2), 50n);
  assert.equal(parseDecimalToScaled("5.", 2), 500n);
  assert.equal(parseDecimalToScaled(" 12.5 ", 2), 1250n);
  assert.equal(parseDecimalToScaled("-0.005", 2), -1n);
  assert.equal(parseDecimalToScaled("+2.50", 2), 250n);

  for (const bad of ["", "   ", "abc", "1.2.3", "1e3", "Infinity", "NaN", "12abc", "--5", null, undefined, NaN, Infinity, -Infinity]) {
    assert.equal(parseDecimalToScaled(bad, 2), null, `expected null for ${String(bad)}`);
  }

  assert.equal(toMinor("1.005"), 101);
  assert.equal(toMinor(1.005), 101);
  assert.equal(toMinor("2.675"), 268);
  assert.equal(toMinor("abc"), 0);
  assert.equal(toMinorExact("0.005"), 1n);
  assert.equal(toMinorExact("nope"), null);

  // Classic binary floating-point traps
  assert.equal(toMinor("0.1") + toMinor("0.2"), toMinor("0.3"));
  assert.equal(toMinor("19.99") * 3, toMinor("59.97"));
  assert.equal(toMinor("1.10") + toMinor("2.20"), 330);
  assert.equal(minorToDecimalString(101), "1.01");
  assert.equal(minorToDecimalString(-5), "-0.05");
  assert.equal(minorToDecimalString(0), "0.00");
  assert.equal(fromMinor(123456), 1234.56);

  const add = calculateTax({ presetId: "custom", ratePct: "18", amount: "1.005", currency: "USD" });
  assert.equal(add.ok, true);
  assert.equal(add.netMinor, 101);
  assert.equal(add.taxMinor, 18);
  assert.equal(add.grossMinor, 119);
  assert.equal(formatMinor(add.grossMinor, "USD"), "$1.19");
});

test("rounding modes produce whole-unit outputs while keeping exact identities", () => {
  const nearest = calculateTax({ presetId: "in_18_igst", amount: "1000.50", rounding: "nearest_whole" });
  assert.equal(nearest.ok, true);
  assert.equal(nearest.netMinor, 100100);
  assert.equal(nearest.taxMinor, 18000);
  assert.equal(nearest.grossMinor, 118100);
  assert.equal(nearest.netMinor % 100, 0);
  assert.equal(nearest.taxMinor % 100, 0);
  assert.equal(nearest.grossMinor % 100, 0);
  assert.equal(nearest.netMinor + nearest.taxMinor, nearest.grossMinor);

  const trunc = calculateTax({ presetId: "in_18_igst", amount: "1000.99", rounding: "truncate" });
  assert.equal(trunc.ok, true);
  assert.equal(trunc.netMinor, 100000);
  assert.equal(trunc.taxMinor, 18000);
  assert.equal(trunc.grossMinor, 118000);
  assert.equal(trunc.netMinor % 100, 0);

  const removeNearest = calculateTax({ mode: "remove", presetId: "in_18_igst", amount: "1180.49", rounding: "nearest_whole" });
  assert.equal(removeNearest.ok, true);
  assert.equal(removeNearest.netMinor, 100000);
  assert.equal(removeNearest.taxMinor, 18000);
  assert.equal(removeNearest.grossMinor, 118000);

  const removeTrunc = calculateTax({ mode: "remove", presetId: "in_18_igst", amount: "1180.99", rounding: "truncate" });
  assert.equal(removeTrunc.netMinor, 100000);
  assert.equal(removeTrunc.taxMinor, 18000);
  assert.equal(removeTrunc.grossMinor, 118000);

  const reverseNearest = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "180.40", rounding: "nearest_whole" });
  assert.equal(reverseNearest.ok, true);
  assert.equal(reverseNearest.taxMinor, 18000);
  assert.equal(reverseNearest.netMinor, 100000);
  assert.equal(reverseNearest.grossMinor, 118000);

  // Identities hold for every mode and rounding option on awkward inputs
  for (const rounding of ["half_up", "truncate", "nearest_whole"]) {
    for (const mode of ["add", "remove", "reverse"]) {
      const res = calculateTax({
        mode,
        presetId: "in_18_cgst",
        amount: mode === "reverse" ? "177.77" : "1234.57",
        qty: "1",
        discountType: mode === "reverse" ? "none" : "pct",
        discountValue: mode === "reverse" ? "0" : "7.5",
        additional: "12.34",
        rounding,
      });
      assert.equal(res.ok, true, `${mode} ${rounding}`);
      assert.equal(res.netMinor + res.taxMinor + res.additionalMinor, res.grossMinor, `identity ${mode} ${rounding}`);
      assert.equal(res.components.reduce((s, c) => s + c.amountMinor, 0), res.taxMinor, `components ${mode} ${rounding}`);
      if (rounding !== "half_up") {
        assert.equal(res.netMinor % 100, 0, `net whole ${mode} ${rounding}`);
        assert.equal(res.taxMinor % 100, 0, `tax whole ${mode} ${rounding}`);
        assert.equal(res.grossMinor % 100, 0, `gross whole ${mode} ${rounding}`);
        assert.equal(res.additionalMinor % 100, 0, `additional whole ${mode} ${rounding}`);
      }
    }
  }
});

test("zero rate, 100% rate and basis-point precision boundaries work", () => {
  const zero = calculateTax({ presetId: "in_0", amount: "5000" });
  assert.equal(zero.ok, true);
  assert.equal(zero.ratePct, 0);
  assert.equal(zero.taxMinor, 0);
  assert.equal(zero.grossMinor, 500000);
  assert.equal(zero.components.length, 1);
  assert.equal(zero.components[0].amountMinor, 0);
  assert.equal(zero.components[0].ratePct, 0);

  const customZero = calculateTax({ presetId: "custom", ratePct: "0", amount: "100", currency: "USD" });
  assert.equal(customZero.ok, true);
  assert.equal(customZero.taxMinor, 0);
  assert.equal(customZero.grossMinor, 10000);

  const customHundred = calculateTax({ presetId: "custom", ratePct: "100", amount: "100", currency: "USD" });
  assert.equal(customHundred.ok, true);
  assert.equal(customHundred.netMinor, 10000);
  assert.equal(customHundred.taxMinor, 10000);
  assert.equal(customHundred.grossMinor, 20000);
  assert.equal(customHundred.effectiveTaxRatePct, 100);

  const removeHundred = calculateTax({ mode: "remove", presetId: "custom", ratePct: "100", amount: "200", currency: "USD" });
  assert.equal(removeHundred.netMinor, 10000);
  assert.equal(removeHundred.taxMinor, 10000);
  assert.equal(removeHundred.grossMinor, 20000);

  const reverseHundred = calculateTax({ mode: "reverse", presetId: "custom", ratePct: "100", amount: "100", currency: "USD" });
  assert.equal(reverseHundred.netMinor, 10000);
  assert.equal(reverseHundred.taxMinor, 10000);
  assert.equal(reverseHundred.grossMinor, 20000);

  const basisPoint = calculateTax({ presetId: "custom", ratePct: "0.0001", amount: "10000", currency: "USD" });
  assert.equal(basisPoint.ok, true);
  assert.equal(basisPoint.taxMinor, 1);
  assert.equal(basisPoint.grossMinor, 1000001);

  const precision = calculateTax({ presetId: "custom", ratePct: "9.975", amount: "10000", currency: "USD" });
  assert.equal(precision.ok, true);
  assert.equal(precision.taxMinor, 99750);
  assert.equal(precision.grossMinor, 1099750);
});

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

test("validation rejects negatives, NaN, empty values, oversized inputs and rates above 100", () => {
  const negAmount = calculateTax({ presetId: "in_18_igst", amount: "-5" });
  assert.equal(negAmount.ok, false);
  assert.ok(negAmount.errors.includes("Amount cannot be negative."));
  assert.equal(negAmount.netMinor, 0);
  assert.deepEqual(negAmount.components, []);
  assert.deepEqual(negAmount.steps, []);

  const nanAmount = calculateTax({ presetId: "in_18_igst", amount: "abc" });
  assert.equal(nanAmount.ok, false);
  assert.ok(nanAmount.errors.includes("Amount must be a valid number."));

  const emptyAmount = calculateTax({ presetId: "in_18_igst", amount: "" });
  assert.equal(emptyAmount.ok, false);
  assert.ok(emptyAmount.errors.includes("Enter an amount."));

  const hugeAmount = calculateTax({ presetId: "in_18_igst", amount: "9999999999999" });
  assert.equal(hugeAmount.ok, false);
  assert.ok(hugeAmount.errors.some((e) => e.includes("too large")));

  const highRate = calculateTax({ presetId: "custom", ratePct: "101", amount: "100", currency: "USD" });
  assert.equal(highRate.ok, false);
  assert.ok(highRate.errors.includes("Tax rate must be between 0% and 100%."));

  const negRate = calculateTax({ presetId: "custom", ratePct: "-1", amount: "100", currency: "USD" });
  assert.equal(negRate.ok, false);
  assert.ok(negRate.errors.includes("Tax rate must be between 0% and 100%."));

  const nanRate = calculateTax({ presetId: "custom", ratePct: "abc", amount: "100", currency: "USD" });
  assert.equal(nanRate.ok, false);
  assert.ok(nanRate.errors.includes("Tax rate must be a valid number."));

  const emptyCustomRate = calculateTax({ presetId: "custom", amount: "100", currency: "USD" });
  assert.equal(emptyCustomRate.ok, false);
  assert.ok(emptyCustomRate.errors.includes("Enter a tax rate."));

  const zeroQty = calculateTax({ presetId: "in_18_igst", amount: "100", qty: "0" });
  assert.equal(zeroQty.ok, false);
  assert.ok(zeroQty.errors.includes("Quantity must be greater than 0."));

  const negQty = calculateTax({ presetId: "in_18_igst", amount: "100", qty: "-2" });
  assert.equal(negQty.ok, false);
  assert.ok(negQty.errors.includes("Quantity must be greater than 0."));

  const nanQty = calculateTax({ presetId: "in_18_igst", amount: "100", qty: "abc" });
  assert.equal(nanQty.ok, false);
  assert.ok(nanQty.errors.includes("Quantity must be a valid number."));

  const badPctDiscount = calculateTax({ presetId: "in_18_igst", amount: "100", discountType: "pct", discountValue: "101" });
  assert.equal(badPctDiscount.ok, false);
  assert.ok(badPctDiscount.errors.includes("Discount percentage must be between 0% and 100%."));

  const badFlatDiscount = calculateTax({ presetId: "in_18_igst", amount: "100", discountType: "flat", discountValue: "-5" });
  assert.equal(badFlatDiscount.ok, false);
  assert.ok(badFlatDiscount.errors.includes("Discount amount cannot be negative."));

  const nanFlatDiscount = calculateTax({ presetId: "in_18_igst", amount: "100", discountType: "flat", discountValue: "abc" });
  assert.equal(nanFlatDiscount.ok, false);
  assert.ok(nanFlatDiscount.errors.includes("Discount amount must be a valid number."));

  const emptyDiscount = calculateTax({ presetId: "in_18_igst", amount: "100", discountType: "pct", discountValue: "" });
  assert.equal(emptyDiscount.ok, false);
  assert.ok(emptyDiscount.errors.includes("Enter a discount percentage."));

  const negAdditional = calculateTax({ presetId: "in_18_igst", amount: "100", additional: "-1" });
  assert.equal(negAdditional.ok, false);
  assert.ok(negAdditional.errors.includes("Additional charges cannot be negative."));

  const nanAdditional = calculateTax({ presetId: "in_18_igst", amount: "100", additional: "abc" });
  assert.equal(nanAdditional.ok, false);
  assert.ok(nanAdditional.errors.includes("Additional charges must be a valid number."));

  const highCess = calculateTax({ presetId: "in_18_igst", amount: "100", cessPct: "101" });
  assert.equal(highCess.ok, false);
  assert.ok(highCess.errors.includes("Cess rate must be between 0% and 100%."));

  const negCess = calculateTax({ presetId: "in_18_igst", amount: "100", cessPct: "-3" });
  assert.equal(negCess.ok, false);
  assert.ok(negCess.errors.includes("Cess rate must be between 0% and 100%."));

  const nanCess = calculateTax({ presetId: "in_18_igst", amount: "100", cessPct: "abc" });
  assert.equal(nanCess.ok, false);
  assert.ok(nanCess.errors.includes("Cess rate must be between 0% and 100%."));

  const reverseZeroRate = calculateTax({ mode: "reverse", presetId: "in_0", amount: "100" });
  assert.equal(reverseZeroRate.ok, false);
  assert.ok(reverseZeroRate.errors.includes("Tax rate must be above 0% to reverse from a tax amount."));

  const reverseEmpty = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "" });
  assert.equal(reverseEmpty.ok, false);
  assert.ok(reverseEmpty.errors.includes("Enter the tax amount."));

  const reverseNegative = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "-20" });
  assert.equal(reverseNegative.ok, false);
  assert.ok(reverseNegative.errors.includes("Tax amount cannot be negative."));

  const reverseNan = calculateTax({ mode: "reverse", presetId: "in_18_igst", amount: "NaN" });
  assert.equal(reverseNan.ok, false);
  assert.ok(reverseNan.errors.includes("Tax amount must be a valid number."));

  const emptyObject = calculateTax({});
  assert.equal(emptyObject.ok, false);
  assert.ok(emptyObject.errors.length >= 2);

  const multipleErrors = calculateTax({ presetId: "in_18_igst", amount: "-1", qty: "0", discountType: "pct", discountValue: "200" });
  assert.equal(multipleErrors.ok, false);
  assert.ok(multipleErrors.errors.length >= 3);
});

/* ------------------------------------------------------------------ */
/* Multi-line invoice builder                                          */
/* ------------------------------------------------------------------ */

test("multi-line invoice calculator handles mixed inclusive/exclusive lines and totals", () => {
  const lines = [
    { id: "a", description: "Dev work", qty: "2", unitPrice: "1000", ratePct: "18", priceMode: "exclusive" },
    { id: "b", description: "Retainer", qty: "1", unitPrice: "590", ratePct: "18", priceMode: "inclusive" },
    { id: "c", description: "Book", qty: "3", unitPrice: "112", ratePct: "12", priceMode: "inclusive" },
    { id: "d", description: "Exempt", qty: "1", unitPrice: "500", ratePct: "0", priceMode: "exclusive" },
  ];
  const inv = calculateInvoice(lines, { rounding: "half_up" });
  assert.equal(inv.ok, true);
  assert.equal(inv.hasErrors, false);
  assert.equal(inv.lines.length, 4);
  assert.deepEqual(
    inv.lines.map((l) => [l.netMinor, l.taxMinor, l.grossMinor]),
    [
      [200000, 36000, 236000],
      [50000, 9000, 59000],
      [30000, 3600, 33600],
      [50000, 0, 50000],
    ]
  );
  assert.deepEqual(inv.totals, { taxableMinor: 330000, taxMinor: 48600, grossMinor: 378600, count: 4, validCount: 4 });
  assert.equal(inv.totals.taxableMinor + inv.totals.taxMinor, inv.totals.grossMinor);
  assert.equal(
    inv.lines.reduce((s, l) => s + l.grossMinor, 0),
    inv.totals.grossMinor
  );
  assert.deepEqual(
    inv.rateGroups.map((g) => [g.ratePct, g.count, g.netMinor, g.taxMinor]),
    [
      [18, 2, 250000, 45000],
      [12, 1, 30000, 3600],
      [0, 1, 50000, 0],
    ]
  );

  const fractional = calculateInvoiceLine({ description: "Half day", qty: "1.5", unitPrice: "99.99", ratePct: "18", priceMode: "exclusive" });
  assert.equal(fractional.valid, true);
  assert.equal(fractional.netMinor, 14999);
  assert.equal(fractional.taxMinor, 2700);
  assert.equal(fractional.grossMinor, 17699);
  assert.equal(fractional.qty, 1.5);

  const empty = calculateInvoice([], {});
  assert.equal(empty.ok, true);
  assert.equal(empty.hasErrors, false);
  assert.deepEqual(empty.totals, { taxableMinor: 0, taxMinor: 0, grossMinor: 0, count: 0, validCount: 0 });
  assert.deepEqual(empty.rateGroups, []);

  const notArray = calculateInvoice(null, {});
  assert.equal(notArray.totals.count, 0);
});

test("multi-line invoice validation flags invalid rows and excludes them from totals", () => {
  const lines = [
    { id: "ok", description: "Valid", qty: "1", unitPrice: "100", ratePct: "18", priceMode: "exclusive" },
    { id: "zero-qty", description: "Zero qty", qty: "0", unitPrice: "100", ratePct: "18", priceMode: "exclusive" },
    { id: "neg-price", description: "Negative", qty: "1", unitPrice: "-5", ratePct: "18", priceMode: "exclusive" },
    { id: "high-rate", description: "High rate", qty: "1", unitPrice: "100", ratePct: "150", priceMode: "exclusive" },
    { id: "nan-price", description: "NaN price", qty: "1", unitPrice: "abc", ratePct: "18", priceMode: "exclusive" },
    { id: "ok2", description: "Inclusive", qty: "2", unitPrice: "59", ratePct: "18", priceMode: "inclusive" },
  ];
  const inv = calculateInvoice(lines, {});
  assert.equal(inv.ok, false);
  assert.equal(inv.hasErrors, true);
  assert.equal(inv.totals.count, 6);
  assert.equal(inv.totals.validCount, 2);

  assert.equal(inv.lines[0].valid, true);
  assert.equal(inv.lines[1].valid, false);
  assert.ok(inv.lines[1].errors.includes("Quantity must be greater than 0."));
  assert.equal(inv.lines[1].grossMinor, 0);
  assert.equal(inv.lines[2].valid, false);
  assert.ok(inv.lines[2].errors.includes("Unit price cannot be negative."));
  assert.equal(inv.lines[3].valid, false);
  assert.ok(inv.lines[3].errors.includes("Tax rate must be between 0% and 100%."));
  assert.equal(inv.lines[4].valid, false);
  assert.ok(inv.lines[4].errors.includes("Unit price must be a valid number."));
  assert.equal(inv.lines[5].valid, true);
  assert.equal(inv.lines[5].grossMinor, 11800);
  assert.equal(inv.lines[5].netMinor, 10000);
  assert.equal(inv.lines[5].taxMinor, 1800);

  assert.equal(inv.totals.taxableMinor, 20000);
  assert.equal(inv.totals.taxMinor, 3600);
  assert.equal(inv.totals.grossMinor, 23600);
  assert.equal(inv.totals.taxableMinor + inv.totals.taxMinor, inv.totals.grossMinor);
  assert.equal(inv.rateGroups.length, 1);
  assert.equal(inv.rateGroups[0].count, 2);

  const nanLine = calculateInvoiceLine({ qty: "abc", unitPrice: "abc", ratePct: "abc" });
  assert.equal(nanLine.valid, false);
  assert.ok(nanLine.errors.length >= 3);
  assert.equal(nanLine.error, "Quantity must be a valid number.");
});

test("multi-line invoice respects rounding modes", () => {
  const excl = calculateInvoiceLine({ description: "Excl", qty: "1", unitPrice: "100.49", ratePct: "18", priceMode: "exclusive" }, { rounding: "nearest_whole" });
  assert.equal(excl.valid, true);
  assert.equal(excl.netMinor, 10000);
  assert.equal(excl.taxMinor, 1800);
  assert.equal(excl.grossMinor, 11800);

  const incl = calculateInvoiceLine({ description: "Incl", qty: "1", unitPrice: "118.49", ratePct: "18", priceMode: "inclusive" }, { rounding: "nearest_whole" });
  assert.equal(incl.valid, true);
  assert.equal(incl.grossMinor, 11800);
  assert.equal(incl.netMinor, 10000);
  assert.equal(incl.taxMinor, 1800);

  const trunc = calculateInvoiceLine({ description: "Trunc", qty: "1", unitPrice: "100.99", ratePct: "18", priceMode: "exclusive" }, { rounding: "truncate" });
  assert.equal(trunc.netMinor, 10000);
  assert.equal(trunc.taxMinor, 1800);
  assert.equal(trunc.grossMinor, 11800);

  const inv = calculateInvoice(
    [
      { description: "A", qty: "1", unitPrice: "100.49", ratePct: "18", priceMode: "exclusive" },
      { description: "B", qty: "1", unitPrice: "118.49", ratePct: "18", priceMode: "inclusive" },
    ],
    { rounding: "nearest_whole" }
  );
  assert.equal(inv.totals.taxableMinor, 20000);
  assert.equal(inv.totals.taxMinor, 3600);
  assert.equal(inv.totals.grossMinor, 23600);
});

/* ------------------------------------------------------------------ */
/* State normalization and history                                     */
/* ------------------------------------------------------------------ */

test("state normalization sanitizes drafts and defaults calculate cleanly", () => {
  const base = createDefaultState();
  assert.equal(base.mode, "add");
  assert.equal(base.presetId, "in_18_igst");
  assert.equal(base.currency, "INR");
  assert.equal(base.amount, "10000");
  assert.equal(base.lines.length, 2);
  assert.equal(base.lines[0].priceMode, "exclusive");
  assert.equal(base.lines[1].priceMode, "inclusive");

  const baseCalc = calculateTax(stateToCalcInput(base));
  assert.equal(baseCalc.ok, true);
  assert.equal(baseCalc.netMinor, 1000000);
  assert.equal(baseCalc.taxMinor, 180000);
  assert.equal(baseCalc.grossMinor, 1180000);

  const baseInv = calculateInvoice(base.lines, { rounding: base.rounding });
  assert.equal(baseInv.ok, true);
  assert.deepEqual(baseInv.totals, { taxableMinor: 1500000, taxMinor: 270000, grossMinor: 1770000, count: 2, validCount: 2 });

  const normalizedEmpty = normalizeState({});
  assert.deepEqual(normalizedEmpty, createDefaultState());

  const garbage = normalizeState({
    mode: "bogus",
    presetId: "nope",
    currency: "ZZZ",
    ratePct: "abc",
    amount: "-5",
    qty: "0",
    discountType: "weird",
    rounding: "nope",
    split: true,
    lines: "nope",
  });
  assert.equal(garbage.mode, "add");
  assert.equal(garbage.presetId, "in_18_igst");
  assert.equal(garbage.currency, "INR");
  assert.equal(garbage.ratePct, "18");
  assert.equal(garbage.amount, "-5");
  assert.equal(garbage.qty, "0");
  assert.equal(garbage.discountType, "none");
  assert.equal(garbage.rounding, "half_up");
  assert.equal(garbage.split, false);
  assert.equal(garbage.lines.length, 2);

  const cgst = normalizeState({ presetId: "in_18_cgst", split: false, lines: [] });
  assert.equal(cgst.split, true, "split presets are authoritative");
  assert.deepEqual(cgst.lines, [], "an explicitly empty invoice is preserved");

  const customSplit = normalizeState({ presetId: "custom", currency: "USD", ratePct: "7.5", split: true, lines: [] });
  assert.equal(customSplit.split, true);
  assert.equal(customSplit.currency, "USD");
  assert.equal(customSplit.ratePct, "7.5");

  const longDesc = "x".repeat(400);
  const manyLines = Array.from({ length: 80 }, (_, i) => ({
    id: `id-${i}`,
    description: longDesc,
    qty: "1",
    unitPrice: "10",
    ratePct: "18",
    priceMode: i % 2 ? "inclusive" : "weird",
  }));
  const clamped = normalizeState({ lines: manyLines });
  assert.equal(clamped.lines.length, 60);
  assert.equal(clamped.lines[0].description.length, 160);
  assert.equal(clamped.lines[0].priceMode, "exclusive");
  assert.equal(clamped.lines[1].priceMode, "inclusive");

  assert.equal(stateSignature(base), stateSignature(normalizeState(base)));
  assert.notEqual(stateSignature(base), stateSignature({ ...base, amount: "10001" }));
  assert.notEqual(stateSignature(base), stateSignature({ ...base, mode: "remove" }));
});

test("history helpers keep the last 10 calculations, dedupe and filter invalid entries", () => {
  const state = createDefaultState();
  const calc = calculateTax(stateToCalcInput(state));
  const entry = createHistoryEntry(state, calc, FIXED_NOW);
  assert.equal(entry.savedAt, "2026-12-30T10:00:00.000Z");
  assert.ok(entry.id.startsWith("h-"));
  assert.ok(entry.title.includes("Add tax"));
  assert.ok(entry.title.includes("India GST 18%"));
  assert.ok(entry.summary.includes("Gross ₹11,800.00"));
  assert.equal(entry.signature, stateSignature(entry.state));
  assert.equal(entry.state.amount, "10000");
  assert.equal(entry.state.lines, undefined, "history snapshots stay calculator-focused");

  let history = [];
  for (let i = 1; i <= 12; i++) {
    const s = { ...state, amount: String(i * 100) };
    const c = calculateTax(stateToCalcInput(s));
    history = pushHistoryEntry(history, createHistoryEntry(s, c, new Date(FIXED_NOW.getTime() + i * 1000)), 10);
  }
  assert.equal(history.length, 10);
  assert.equal(history[0].state.amount, "1200");
  assert.equal(history[9].state.amount, "300");
  assert.ok(!history.some((h) => h.state.amount === "100" || h.state.amount === "200"));

  const again = createHistoryEntry({ ...state, amount: "1200" }, calc, new Date(FIXED_NOW.getTime() + 99999));
  const deduped = pushHistoryEntry(history, again, 10);
  assert.equal(deduped.length, 10);
  assert.equal(deduped[0].id, again.id);
  assert.equal(deduped[0].savedAt, again.savedAt);
  assert.equal(deduped[0].state.amount, "1200");

  const normalized = normalizeHistory(
    [null, {}, { id: "x" }, entry, { ...entry, id: "dup" }, { ...entry, id: "other", signature: "custom-sig", state: { ...entry.state, amount: "500" } }],
    10
  );
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].id, entry.id);
  assert.equal(normalized[1].id, "other");

  assert.deepEqual(normalizeHistory("nope"), []);
  assert.deepEqual(pushHistoryEntry("nope", null, 10), []);
  assert.equal(pushHistoryEntry(history, entry, 10).length, 10);
});

/* ------------------------------------------------------------------ */
/* Export builders                                                     */
/* ------------------------------------------------------------------ */

function buildFixture() {
  const state = createDefaultState();
  state.lines[0].description = 'Widget "Pro", 2-pack\n=HYPERLINK("http://evil.example","x")';
  const calc = calculateTax(stateToCalcInput(state));
  const inv = calculateInvoice(state.lines, { rounding: state.rounding });
  return { state, calc, inv };
}

test("CSV builder emits structured rows and escapes quotes, newlines and formula prefixes", () => {
  const { state, calc, inv } = buildFixture();
  const csv = buildTaxCsv(state, calc, inv, FIXED_NOW);
  assert.equal(typeof csv, "string");
  assert.ok(csv.endsWith("\n"));
  assert.ok(csv.includes("ForgeDesk Tax Reverse Studio,Tax Calculation Breakdown"));
  assert.ok(csv.includes("Generated,2026-12-30T10:00:00.000Z"));
  assert.ok(csv.includes("Mode,Add tax (exclusive → gross)"));
  assert.ok(csv.includes("Currency,INR"));
  assert.ok(csv.includes("Tax rate (%),18"));
  assert.ok(csv.includes("Rounding,Standard · half-up (2 decimals)"));
  assert.ok(csv.includes("Formula,Working"));
  assert.ok(csv.includes("Step,Detail,Amount (INR)"));
  assert.ok(csv.includes("Tax component,Rate (%),Amount (INR)"));
  assert.ok(csv.includes("IGST,18,1800.00"));
  assert.ok(csv.includes("Net / taxable,10000.00"));
  assert.ok(csv.includes("Total tax,1800.00"));
  assert.ok(csv.includes("Gross total,11800.00"));
  assert.ok(csv.includes("Line,Description,Qty,Unit price,Price mode,Tax rate (%),Net (INR),Tax (INR),Gross (INR),Status"));
  assert.ok(csv.includes(",Invoice totals,,,,,15000.00,2700.00,17700.00,"));
  assert.ok(csv.includes("Rates as of December 2026"));
  assert.ok(csv.includes("Not tax, legal, or accounting advice"));

  // Hostile description: quotes doubled and the embedded newline stays inside one quoted cell
  assert.ok(csv.includes('""Pro""'));
  assert.ok(csv.includes('=HYPERLINK(""http://evil.example"",""x"")'));
  assert.equal(
    csvEscape(state.lines[0].description),
    '"Widget ""Pro"", 2-pack\n=HYPERLINK(""http://evil.example"",""x"")"'
  );
  const records = parseCsv(csv);
  assert.ok(records.length > 20);
  for (const rec of records) {
    assert.ok(!/^[=+\-@]/.test(rec[0] || ""), `record starts with formula trigger: ${rec[0]}`);
  }
  const widgetRow = records.find((rec) => rec[0] === "1" && rec[1].startsWith("Widget"));
  assert.ok(widgetRow, "invoice line 1 record should exist");
  assert.equal(widgetRow[1], state.lines[0].description, "quoted description round-trips exactly");
  assert.equal(widgetRow[2], "1");
  assert.equal(widgetRow[3], "10000.00");
  assert.equal(widgetRow[4], "exclusive");
  assert.equal(widgetRow[5], "18");
  assert.equal(widgetRow[6], "10000.00");
  assert.equal(widgetRow[7], "1800.00");
  assert.equal(widgetRow[8], "11800.00");
  assert.equal(widgetRow[9], "OK");
  const grossRow = records.find((rec) => rec[0] === "Gross total" && rec[1] === "11800.00");
  assert.deepEqual(grossRow, ["Gross total", "11800.00"]);
  const formulaGrossRow = records.find((rec) => rec[0] === "Gross total" && rec[1].includes("₹"));
  assert.deepEqual(formulaGrossRow, ["Gross total", "₹10,000.00 + ₹1,800.00 = ₹11,800.00"]);
  const igstRow = records.find((rec) => rec[0] === "IGST");
  assert.deepEqual(igstRow, ["IGST", "18", "1800.00"]);

  // Direct escape checks
  assert.equal(csvEscape("plain"), "plain");
  assert.equal(csvEscape('a "b", c'), '"a ""b"", c"');
  assert.equal(csvEscape("line1\nline2"), '"line1\nline2"');
  assert.equal(csvEscape("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(csvEscape("+1234"), "'+1234");
  assert.equal(csvEscape("-50% off"), "'-50% off");
  assert.equal(csvEscape("@user"), "'@user");
  assert.equal(csvEscape("safe - dash"), "safe - dash");

  // Invalid calculation still produces a valid CSV with the error row
  const invalid = calculateTax({ presetId: "in_18_igst", amount: "-1" });
  const csvInvalid = buildTaxCsv(state, invalid, inv, FIXED_NOW);
  assert.ok(csvInvalid.includes("Validation errors,Amount cannot be negative."));
  assert.ok(csvInvalid.includes("Multi-line invoice"));
});

test("JSON and copy-text builders produce complete, parseable exports", () => {
  const { state, calc, inv } = buildFixture();
  const json = buildTaxJson(state, calc, inv, FIXED_NOW);
  const parsed = JSON.parse(json);
  assert.equal(parsed.tool, "tax-reverse-studio");
  assert.equal(parsed.version, 1);
  assert.equal(parsed.generatedAt, "2026-12-30T10:00:00.000Z");
  assert.ok(parsed.disclaimer.includes("Not tax"));
  assert.equal(parsed.ratesAsOf, "December 2026");
  assert.equal(parsed.state.amount, "10000");
  assert.equal(parsed.result.ok, true);
  assert.equal(parsed.result.grossMinor, 1180000);
  assert.equal(parsed.invoice.totals.grossMinor, 1770000);
  assert.equal(parsed.invoice.lines[0].description, state.lines[0].description);
  assert.equal(typeof parsed.result.netMinor, "number");

  const hostilePayload = '</script><img src=x onerror="globalThis.__xss=1">';
  const hostileState = {
    ...state,
    lines: [{ id: "h", description: hostilePayload, qty: "1", unitPrice: "10", ratePct: "18", priceMode: "exclusive" }],
  };
  const hostileJson = buildTaxJson(hostileState, calc, calculateInvoice(hostileState.lines, {}), FIXED_NOW);
  const hostileParsed = JSON.parse(hostileJson);
  assert.equal(hostileParsed.invoice.lines[0].description, hostilePayload);
  assert.ok(!hostileJson.includes("</script>"));

  const copy = buildTaxCopyText(state, calc, inv, FIXED_NOW);
  assert.ok(copy.includes("GST, VAT & Sales Tax Reverse Studio — Add tax (exclusive → gross)"));
  assert.ok(copy.includes("FORMULA"));
  assert.ok(copy.includes("Taxable value: ₹10,000.00 × 1 = ₹10,000.00"));
  assert.ok(copy.includes("STEP-BY-STEP BREAKDOWN"));
  assert.ok(copy.includes("IGST @ 18%: ₹1,800.00"));
  assert.ok(copy.includes("TAX COMPONENTS"));
  assert.ok(copy.includes("Net / taxable: ₹10,000.00"));
  assert.ok(copy.includes("Gross total: ₹11,800.00"));
  assert.ok(copy.includes("MULTI-LINE INVOICE (2 lines)"));
  assert.ok(copy.includes("Invoice totals: Taxable ₹15,000.00 · Tax ₹2,700.00 · Gross ₹17,700.00"));
  assert.ok(copy.includes("Rates as of December 2026"));
  assert.ok(copy.includes("Not tax advice"));

  const emptyInv = calculateInvoice([], {});
  const copyEmpty = buildTaxCopyText(state, calc, emptyInv, FIXED_NOW);
  assert.ok(copyEmpty.includes("(no invoice lines)"));

  const invalid = calculateTax({ presetId: "in_18_igst", amount: "abc" });
  const copyInvalid = buildTaxCopyText(state, invalid, inv, FIXED_NOW);
  assert.ok(copyInvalid.includes("Calculation could not be completed:"));
  assert.ok(copyInvalid.includes("- Amount must be a valid number."));
});

test("PDF builder produces real %PDF bytes for invoice, steps and hostile inputs", () => {
  const { state, calc, inv } = buildFixture();
  const payload = buildTaxPdfPayload(state, calc, inv, FIXED_NOW);
  assert.equal(payload.title, "TAX STATEMENT");
  assert.equal(payload.tableHeaders[0], "Invoice line");
  assert.equal(payload.rows.length, 2);
  assert.equal(payload.totals[payload.totals.length - 1][2], true);
  assert.equal(payload.metaRows.length, 6);

  const bytes = buildTaxPdfBytes(state, calc, inv, FIXED_NOW);
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 1500);
  const text = decode(bytes);
  assert.equal(text.slice(0, 5), "%PDF-");
  assert.ok(text.includes("%%EOF"));
  assert.ok(text.includes("xref"));
  assert.ok(text.includes("/Type /Catalog"));
  assert.ok(text.includes("ForgeDesk Tax Reverse Studio"));
  assert.ok(text.includes("TAX STATEMENT"));
  assert.ok(text.includes("INVOICE GROSS"));
  assert.ok(text.includes("Rates as of December 2026"));
  assert.ok(text.includes("Not tax advice"));

  // Without invoice lines, the breakdown steps populate the table
  const emptyInv = calculateInvoice([], {});
  const stepBytes = buildTaxPdfBytes(state, calc, emptyInv, FIXED_NOW);
  const stepText = decode(stepBytes);
  assert.equal(stepText.slice(0, 5), "%PDF-");
  assert.ok(stepText.includes("%%EOF"));
  assert.ok(stepText.includes("GROSS TOTAL"));
  assert.ok(stepText.includes("Breakdown step"));
  assert.ok(stepText.includes("Net / taxable"));

  // Long invoice truncates cleanly in the PDF and notes the remainder
  const many = Array.from({ length: 30 }, (_, i) => ({
    id: `m-${i}`,
    description: `Consulting sprint deliverable ${i + 1}`,
    qty: "1",
    unitPrice: "100",
    ratePct: "18",
    priceMode: "exclusive",
  }));
  const manyInv = calculateInvoice(many, {});
  const manyText = decode(buildTaxPdfBytes(state, calc, manyInv, FIXED_NOW));
  assert.equal(manyText.slice(0, 5), "%PDF-");
  assert.ok(manyText.includes("more lines"));
  assert.ok(manyText.includes("%%EOF"));

  // Hostile characters: parentheses, backslashes, Unicode, long words
  const hostileState = {
    ...state,
    lines: [
      {
        id: "h1",
        description: 'Café (50%) \\ refund — "special" <b>bold</b> ₹ € £ 😀 ' + "A".repeat(80),
        qty: "1",
        unitPrice: "1234.56",
        ratePct: "18",
        priceMode: "exclusive",
      },
    ],
  };
  const hostileInv = calculateInvoice(hostileState.lines, {});
  const hostileBytes = buildTaxPdfBytes(hostileState, calc, hostileInv, FIXED_NOW);
  const hostileText = decode(hostileBytes);
  assert.equal(hostileText.slice(0, 5), "%PDF-");
  assert.ok(hostileText.includes("%%EOF"));
  assert.ok(hostileText.includes("Caf"));
  assert.ok(hostileText.length > 1500);

  // Structural checks on the PDF object table
  const xrefIndex = hostileText.lastIndexOf("startxref");
  assert.ok(xrefIndex > 0);
  const xrefPos = Number(hostileText.slice(xrefIndex + 9).trim().split(/\s+/)[0]);
  assert.ok(xrefPos > 0 && xrefPos < hostileBytes.length);
  assert.equal(hostileText.slice(xrefPos, xrefPos + 4), "xref");
});

/* ------------------------------------------------------------------ */
/* XSS escaping                                                        */
/* ------------------------------------------------------------------ */

test("escapeHtml and export helpers neutralize hostile markup", () => {
  const scriptPayload = "<script>globalThis.__xss=1</script>";
  assert.equal(escapeHtml(scriptPayload), "&lt;script&gt;globalThis.__xss=1&lt;/script&gt;");
  assert.equal(escapeHtml('<img src=x onerror="globalThis.__xss=1">'), "&lt;img src=x onerror=&quot;globalThis.__xss=1&quot;&gt;");
  assert.equal(escapeHtml("Tom & Jerry's <b>\"deal\"</b>"), "Tom &amp; Jerry&#39;s &lt;b&gt;&quot;deal&quot;&lt;/b&gt;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(0), "0");
  assert.equal(escapeHtml("</textarea><svg onload=1>"), "&lt;/textarea&gt;&lt;svg onload=1&gt;");

  const payload = '"><svg onload=globalThis.__xss=1>';
  const escaped = escapeHtml(payload);
  assert.ok(!escaped.includes("<"));
  assert.ok(!escaped.includes(">"));
  assert.ok(escaped.includes("&lt;svg"));
  assert.ok(escaped.includes("&quot;&gt;"));

  const line = calculateInvoiceLine({
    id: "x",
    description: payload,
    qty: "1",
    unitPrice: "10",
    ratePct: "18",
    priceMode: "exclusive",
  });
  assert.equal(line.valid, true);
  assert.equal(line.description, payload, "data layer keeps the raw description");
  assert.ok(!escapeHtml(line.description).includes("<svg"));

  const state = { ...createDefaultState(), lines: [{ id: "x", description: payload, qty: "1", unitPrice: "10", ratePct: "18", priceMode: "exclusive" }] };
  const calc = calculateTax(stateToCalcInput(state));
  const inv = calculateInvoice(state.lines, {});
  const csv = buildTaxCsv(state, calc, inv, FIXED_NOW);
  const escapedCsvCell = csvEscape(payload);
  assert.ok(escapedCsvCell.startsWith('"""'));
  assert.ok(escapedCsvCell.endsWith('"'));
  assert.ok(escapedCsvCell.includes("><svg onload=globalThis.__xss=1>"));
  assert.ok(csv.includes(escapedCsvCell));
  const json = JSON.parse(buildTaxJson(state, calc, inv, FIXED_NOW));
  assert.equal(json.invoice.lines[0].description, payload);
  const pdfText = decode(buildTaxPdfBytes(state, calc, inv, FIXED_NOW));
  assert.equal(pdfText.slice(0, 5), "%PDF-");
  assert.ok(pdfText.includes("%%EOF"));
});
