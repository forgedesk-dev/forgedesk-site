import test from "node:test";
import assert from "node:assert/strict";
import { calculateInvoice, csvEscape, formatMoney, invoiceToCsv } from "../site/tools/invoice-calculator/calc.js";

test("calculateInvoice computes subtotal, discount, tax, and total accurately", () => {
  const res = calculateInvoice(
    [
      { description: "Design", qty: 10, rate: 50 },
      { description: "QA", qty: 2, rate: 50 },
    ],
    10,
    18
  );
  assert.equal(res.subtotal, 600);
  assert.equal(res.discountAmount, 60);
  assert.equal(res.taxableSubtotal, 540);
  assert.equal(res.taxAmount, 97.2);
  assert.equal(res.total, 637.2);
});

test("calculateInvoice clamps negative and invalid inputs safely", () => {
  const res = calculateInvoice([{ description: "Edge", qty: -5, rate: "abc" }], 150, -10);
  assert.equal(res.subtotal, 0);
  assert.equal(res.discountPercent, 100);
  assert.equal(res.taxPercent, 0);
  assert.equal(res.total, 0);
});

test("csvEscape properly quotes commas, quotes, and newlines", () => {
  assert.equal(csvEscape('Simple'), 'Simple');
  assert.equal(csvEscape('Web, "Pro"\nPack'), '"Web, ""Pro""\nPack"');
});

test("invoiceToCsv exports valid header and totals", () => {
  const calc = calculateInvoice([{ description: 'Item, A', qty: 2, rate: 25 }], 0, 10);
  const csv = invoiceToCsv(
    { invoiceNumber: "INV-1", date: "2026-12-30", dueDate: "2027-01-13", currency: "USD", fromName: "ForgeDesk", clientName: "Acme" },
    calc
  );
  assert.match(csv, /"Item, A",2,25\.00,50\.00/);
  assert.match(csv, /Tax \(10%\),,,5\.00/);
  assert.match(csv, /Total,,,55\.00/);
});

test("formatMoney handles supported currencies and unknown fallback", () => {
  assert.match(formatMoney(1234.5, "USD"), /1,234\.50/);
  assert.match(formatMoney(1000, "INR"), /₹/);
  assert.match(formatMoney(99.9, "ZZZ"), /\$99\.90/);
});
