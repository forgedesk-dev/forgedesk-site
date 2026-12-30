// Pure exact integer minor-unit tax engine for ForgeDesk GST, VAT & Sales Tax Reverse Studio.
// Zero DOM access — identical behavior in browsers and Node.js unit tests.
// All money math runs in BigInt minor units (cents / paise) and rates in 1e-4 percent units
// so values like 1.005 or 19.99 x 3 never suffer IEEE 754 drift.

import { buildDocumentPdfBytes } from "../../assets/pdf-writer.js";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const MAX_MINOR = 99_999_999_999n; // 999,999,999.99 major units
const MAX_QTY_SCALED = 1_000_000n * 10_000n; // 1,000,000.0000
const MAX_RATE_SCALED = 1_000_000n; // 100.0000%
const QTY_SCALE = 10_000n;
const RATE_DIVISOR = 1_000_000n; // percent (1e-4) -> fraction

export const DISCLAIMER =
  "Reference only. Verify current statutory rates before invoicing, filing, or remitting tax. Not tax, legal, or accounting advice.";

export const RATES_AS_OF = "December 2026";

export const CURRENCIES = {
  USD: { code: "USD", symbol: "$", pdfPrefix: "USD ", locale: "en-US", label: "USD ($)" },
  EUR: { code: "EUR", symbol: "€", pdfPrefix: "EUR ", locale: "en-IE", label: "EUR (€)" },
  GBP: { code: "GBP", symbol: "£", pdfPrefix: "GBP ", locale: "en-GB", label: "GBP (£)" },
  INR: { code: "INR", symbol: "₹", pdfPrefix: "INR ", locale: "en-IN", label: "INR (₹)" },
  AUD: { code: "AUD", symbol: "A$", pdfPrefix: "AUD ", locale: "en-AU", label: "AUD (A$)" },
  CAD: { code: "CAD", symbol: "CA$", pdfPrefix: "CAD ", locale: "en-CA", label: "CAD (CA$)" },
  AED: { code: "AED", symbol: "AED ", pdfPrefix: "AED ", locale: "en-AE", label: "AED" },
  SGD: { code: "SGD", symbol: "S$", pdfPrefix: "SGD ", locale: "en-SG", label: "SGD (S$)" },
};

export const MODES = {
  add: {
    id: "add",
    tab: "Add tax",
    label: "Add tax (exclusive → gross)",
    short: "Add tax",
    hint: "Net → Gross",
    amountLabel: "Unit amount (net, excl. tax)",
    heroLabel: "Gross total (tax-inclusive)",
  },
  remove: {
    id: "remove",
    tab: "Remove tax",
    label: "Remove tax (inclusive → net + tax)",
    short: "Remove tax",
    hint: "Gross → Net + Tax",
    amountLabel: "Unit amount (gross, incl. tax)",
    heroLabel: "Gross total paid",
  },
  reverse: {
    id: "reverse",
    tab: "Reverse from tax",
    label: "Reverse from tax amount (tax → net + gross)",
    short: "Reverse from tax",
    hint: "Tax → Net + Gross",
    amountLabel: "Tax amount",
    heroLabel: "Gross total",
  },
};

export const ROUNDING_MODES = {
  half_up: { id: "half_up", label: "Standard · half-up (2 decimals)", short: "Half-up 2 dp" },
  truncate: { id: "truncate", label: "0 decimals · truncate", short: "0 dp truncate" },
  nearest_whole: { id: "nearest_whole", label: "Nearest whole · half-up", short: "Nearest whole" },
};

export const PRESET_GROUPS = ["India GST", "Europe", "Asia-Pacific", "Middle East & Americas", "Custom"];

function makeIndiaPreset(rate, split) {
  if (rate === 0) {
    return {
      id: "in_0",
      group: "India GST",
      country: "IN",
      label: "India — GST 0% (nil rated)",
      shortLabel: "India GST 0%",
      currency: "INR",
      ratePct: 0,
      split: false,
      taxName: "IGST",
      allowsCess: true,
      allowsSplit: false,
      note: "Nil-rated or exempt supplies: no GST is charged.",
    };
  }
  const half = formatRatePct(rate / 2);
  if (split) {
    return {
      id: `in_${rate}_cgst`,
      group: "India GST",
      country: "IN",
      label: `India — GST ${rate}% (CGST ${half}% + SGST ${half}%)`,
      shortLabel: `India GST ${rate}% (CGST+SGST)`,
      currency: "INR",
      ratePct: rate,
      split: true,
      taxName: "GST",
      allowsCess: true,
      allowsSplit: true,
      note: `Intra-state supply: CGST ${half}% + SGST ${half}% split 50/50 from the ${rate}% GST.`,
    };
  }
  return {
    id: `in_${rate}_igst`,
    group: "India GST",
    country: "IN",
    label: `India — GST ${rate}% (IGST)`,
    shortLabel: `India GST ${rate}% (IGST)`,
    currency: "INR",
    ratePct: rate,
    split: false,
    taxName: "IGST",
    allowsCess: true,
    allowsSplit: true,
    note: `Inter-state supply: IGST at ${rate}% (single component, no CGST/SGST split).`,
  };
}

export const PRESETS = [
  makeIndiaPreset(0, false),
  makeIndiaPreset(5, false),
  makeIndiaPreset(5, true),
  makeIndiaPreset(12, false),
  makeIndiaPreset(12, true),
  makeIndiaPreset(18, false),
  makeIndiaPreset(18, true),
  makeIndiaPreset(28, false),
  makeIndiaPreset(28, true),
  {
    id: "uk_20",
    group: "Europe",
    country: "GB",
    label: "United Kingdom — VAT 20%",
    shortLabel: "UK VAT 20%",
    currency: "GBP",
    ratePct: 20,
    split: false,
    taxName: "VAT",
    allowsCess: false,
    allowsSplit: false,
    note: "UK standard-rate VAT. Reduced (5%) and zero rates apply to specific supplies.",
  },
  {
    id: "eu_19",
    group: "Europe",
    country: "EU",
    label: "EU / Germany — VAT 19%",
    shortLabel: "EU VAT 19%",
    currency: "EUR",
    ratePct: 19,
    split: false,
    taxName: "VAT",
    allowsCess: false,
    allowsSplit: false,
    note: "German standard VAT (Umsatzsteuer). A 7% reduced rate applies to certain goods and services.",
  },
  {
    id: "eu_20",
    group: "Europe",
    country: "EU",
    label: "EU / France — VAT 20%",
    shortLabel: "EU VAT 20%",
    currency: "EUR",
    ratePct: 20,
    split: false,
    taxName: "VAT",
    allowsCess: false,
    allowsSplit: false,
    note: "French standard VAT (TVA). Reduced rates apply to specific supplies.",
  },
  {
    id: "eu_21",
    group: "Europe",
    country: "EU",
    label: "EU / Spain — VAT 21%",
    shortLabel: "EU VAT 21%",
    currency: "EUR",
    ratePct: 21,
    split: false,
    taxName: "VAT",
    allowsCess: false,
    allowsSplit: false,
    note: "Spanish standard VAT (IVA). Reduced rates apply to specific supplies.",
  },
  {
    id: "eu_23",
    group: "Europe",
    country: "EU",
    label: "EU / Portugal — VAT 23%",
    shortLabel: "EU VAT 23%",
    currency: "EUR",
    ratePct: 23,
    split: false,
    taxName: "VAT",
    allowsCess: false,
    allowsSplit: false,
    note: "Portuguese mainland standard VAT (IVA). Reduced rates apply to specific supplies.",
  },
  {
    id: "au_10",
    group: "Asia-Pacific",
    country: "AU",
    label: "Australia — GST 10%",
    shortLabel: "Australia GST 10%",
    currency: "AUD",
    ratePct: 10,
    split: false,
    taxName: "GST",
    allowsCess: false,
    allowsSplit: false,
    note: "Australian Goods and Services Tax. GST-free and input-taxed supplies exist.",
  },
  {
    id: "sg_9",
    group: "Asia-Pacific",
    country: "SG",
    label: "Singapore — GST 9%",
    shortLabel: "Singapore GST 9%",
    currency: "SGD",
    ratePct: 9,
    split: false,
    taxName: "GST",
    allowsCess: false,
    allowsSplit: false,
    note: "Singapore Goods and Services Tax standard rate (9% since 1 Jan 2024).",
  },
  {
    id: "ae_5",
    group: "Middle East & Americas",
    country: "AE",
    label: "United Arab Emirates — VAT 5%",
    shortLabel: "UAE VAT 5%",
    currency: "AED",
    ratePct: 5,
    split: false,
    taxName: "VAT",
    allowsCess: false,
    allowsSplit: false,
    note: "UAE standard VAT rate. Zero-rated and exempt supplies exist.",
  },
  {
    id: "ca_5",
    group: "Middle East & Americas",
    country: "CA",
    label: "Canada — GST 5%",
    shortLabel: "Canada GST 5%",
    currency: "CAD",
    ratePct: 5,
    split: false,
    taxName: "GST",
    allowsCess: false,
    allowsSplit: false,
    note: "Canadian federal GST. Some provinces add PST or use HST instead.",
  },
  {
    id: "ca_13",
    group: "Middle East & Americas",
    country: "CA",
    label: "Canada — HST 13% (Ontario)",
    shortLabel: "Canada HST 13%",
    currency: "CAD",
    ratePct: 13,
    split: false,
    taxName: "HST",
    allowsCess: false,
    allowsSplit: false,
    note: "Harmonized Sales Tax at 13%, e.g. Ontario.",
  },
  {
    id: "ca_15",
    group: "Middle East & Americas",
    country: "CA",
    label: "Canada — HST 15% (Atlantic provinces)",
    shortLabel: "Canada HST 15%",
    currency: "CAD",
    ratePct: 15,
    split: false,
    taxName: "HST",
    allowsCess: false,
    allowsSplit: false,
    note: "Harmonized Sales Tax at 15%, e.g. New Brunswick, Newfoundland & Labrador, Prince Edward Island.",
  },
  {
    id: "custom",
    group: "Custom",
    country: "CUS",
    label: "Custom rate & split",
    shortLabel: "Custom rate",
    currency: null,
    ratePct: null,
    split: false,
    taxName: "Tax",
    allowsCess: true,
    allowsSplit: true,
    custom: true,
    note: "Any rate from 0% to 100%, with optional CGST + SGST split and compensation cess.",
  },
];

export const PRESET_MAP = Object.fromEntries(PRESETS.map((p) => [p.id, p]));

export function getPreset(id) {
  return PRESET_MAP[id] || PRESET_MAP.custom;
}

export const RATE_REFERENCE = [
  {
    jurisdiction: "India",
    currency: "INR",
    tax: "GST",
    standardRate: "0 / 5 / 12 / 18 / 28%",
    note: "IGST for inter-state supply; CGST + SGST (half rate each) for intra-state supply. Optional compensation cess applies to select goods.",
    presetId: "in_18_igst",
  },
  {
    jurisdiction: "United Kingdom",
    currency: "GBP",
    tax: "VAT",
    standardRate: "20%",
    note: "Standard rate 20%. Reduced (5%) and zero rates apply to specific supplies.",
    presetId: "uk_20",
  },
  {
    jurisdiction: "Germany",
    currency: "EUR",
    tax: "VAT (USt)",
    standardRate: "19%",
    note: "Standard rate 19%. A 7% reduced rate applies to certain goods and services.",
    presetId: "eu_19",
  },
  {
    jurisdiction: "France",
    currency: "EUR",
    tax: "VAT (TVA)",
    standardRate: "20%",
    note: "Standard rate 20%. Reduced rates apply to specific supplies.",
    presetId: "eu_20",
  },
  {
    jurisdiction: "Spain",
    currency: "EUR",
    tax: "VAT (IVA)",
    standardRate: "21%",
    note: "Standard rate 21%. Reduced rates apply to specific supplies.",
    presetId: "eu_21",
  },
  {
    jurisdiction: "Portugal",
    currency: "EUR",
    tax: "VAT (IVA)",
    standardRate: "23%",
    note: "Mainland standard rate 23%. Reduced rates apply to specific supplies.",
    presetId: "eu_23",
  },
  {
    jurisdiction: "Australia",
    currency: "AUD",
    tax: "GST",
    standardRate: "10%",
    note: "Standard rate 10%. GST-free and input-taxed supplies exist.",
    presetId: "au_10",
  },
  {
    jurisdiction: "Canada",
    currency: "CAD",
    tax: "GST / HST",
    standardRate: "5% GST · 13% / 15% HST",
    note: "Federal GST 5%; HST 13% (e.g. Ontario) and 15% (e.g. New Brunswick, Newfoundland & Labrador, PEI). Some provinces add PST.",
    presetId: "ca_13",
  },
  {
    jurisdiction: "United Arab Emirates",
    currency: "AED",
    tax: "VAT",
    standardRate: "5%",
    note: "Standard rate 5%. Zero-rated and exempt supplies exist.",
    presetId: "ae_5",
  },
  {
    jurisdiction: "Singapore",
    currency: "SGD",
    tax: "GST",
    standardRate: "9%",
    note: "Standard rate 9% (since 1 Jan 2024). Zero-rated and exempt supplies exist.",
    presetId: "sg_9",
  },
  {
    jurisdiction: "United States",
    currency: "USD",
    tax: "Sales tax",
    standardRate: "No federal VAT",
    note: "State and local sales tax rates vary widely (roughly 0% to 10%+ combined). Choose Custom and enter your combined rate.",
    presetId: "custom",
  },
];

/* ------------------------------------------------------------------ */
/* Exact decimal / money helpers                                       */
/* ------------------------------------------------------------------ */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Parse a decimal string/number into a BigInt scaled by 10^decimals, rounding half-up
 * on the exact decimal digits (never via binary floating point).
 * Returns null for empty, NaN, Infinity, or malformed input.
 */
export function parseDecimalToScaled(value, decimals = 2) {
  if (value === null || value === undefined) return null;
  let s;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    if (Number.isInteger(value)) s = String(value);
    else s = value.toFixed(Math.min(12, Math.max(decimals + 4, 6)));
  } else {
    s = String(value).trim();
  }
  if (!s) return null;
  s = s.replace(/,/g, "").replace(/\s+/g, "");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return null;
  const neg = s.startsWith("-");
  const body = s.replace(/^[+-]/, "");
  const parts = body.split(".");
  const intRaw = parts[0] || "0";
  const fracRaw = parts[1] || "";
  const intPart = intRaw.replace(/^0+(?=\d)/, "") || "0";
  const fracDigits = fracRaw.replace(/\D/g, "");
  const padded = fracDigits.padEnd(decimals + 1, "0");
  const keep = padded.slice(0, decimals);
  const roundDigit = Number(padded[decimals] || "0");
  let scaled = BigInt(intPart + keep);
  if (roundDigit >= 5) scaled += 1n;
  return neg && scaled !== 0n ? -scaled : scaled;
}

/** Parse a money value into exact integer minor units (BigInt), or null when invalid. */
export function toMinorExact(value) {
  return parseDecimalToScaled(value, 2);
}

/** Convenience wrapper returning a Number of minor units (0 when invalid). */
export function toMinor(value) {
  const big = parseDecimalToScaled(value, 2);
  return big === null ? 0 : Number(big);
}

/** Convert integer minor units to an exact decimal string like "1234.56". */
export function minorToDecimalString(minor) {
  let big;
  if (typeof minor === "bigint") big = minor;
  else {
    const n = Number(minor);
    big = BigInt(Number.isFinite(n) ? Math.round(n) : 0);
  }
  const neg = big < 0n;
  const abs = neg ? -big : big;
  return `${neg ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

/** Convert integer minor units to a JS number via the exact decimal string. */
export function fromMinor(minor) {
  return Number(minorToDecimalString(minor));
}

/** Format integer minor units as currency using exact grouping and the currency's symbol. */
export function formatMinor(minor, currencyCode = "USD") {
  const cfg = CURRENCIES[currencyCode] || CURRENCIES.USD;
  const big = typeof minor === "bigint" ? minor : BigInt(Number.isFinite(Number(minor)) ? Math.round(Number(minor)) : 0);
  const neg = big < 0n;
  const abs = neg ? -big : big;
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  let grouped;
  try {
    grouped = new Intl.NumberFormat(cfg.locale, { maximumFractionDigits: 0 }).format(Number(whole));
  } catch {
    grouped = whole.toString();
  }
  return `${neg ? "-" : ""}${cfg.symbol}${grouped}.${frac}`;
}

/** ASCII-clean money formatter for standard Helvetica PDF Type1 fonts. */
export function formatMinorPdf(minor, currencyCode = "USD") {
  const cfg = CURRENCIES[currencyCode] || CURRENCIES.USD;
  const big = typeof minor === "bigint" ? minor : BigInt(Number.isFinite(Number(minor)) ? Math.round(Number(minor)) : 0);
  const neg = big < 0n;
  const abs = neg ? -big : big;
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  let grouped;
  try {
    grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Number(whole));
  } catch {
    grouped = whole.toString();
  }
  return `${neg ? "-" : ""}${cfg.pdfPrefix}${grouped}.${frac}`;
}

/** Compact amount for donut centers: exact under 100k, compact notation above. */
export function formatCompactMinor(minor, currencyCode = "USD") {
  const cfg = CURRENCIES[currencyCode] || CURRENCIES.USD;
  const big = typeof minor === "bigint" ? minor : BigInt(Number.isFinite(Number(minor)) ? Math.round(Number(minor)) : 0);
  const neg = big < 0n;
  const abs = neg ? -big : big;
  if (abs < 100_000_00n) {
    const full = formatMinor(abs, currencyCode);
    return `${neg ? "-" : ""}${full.endsWith(".00") ? full.slice(0, -3) : full}`;
  }
  const val = fromMinor(abs);
  try {
    const compact = new Intl.NumberFormat(cfg.locale, { notation: "compact", maximumFractionDigits: 1 }).format(val);
    return `${neg ? "-" : ""}${cfg.symbol}${compact}`;
  } catch {
    return formatMinor(big, currencyCode);
  }
}

export function formatRatePct(ratePct) {
  const n = Number(ratePct);
  if (!Number.isFinite(n)) return "0";
  return String(Math.round(n * 10000) / 10000);
}

export function formatQty(qty) {
  const n = Number(qty);
  if (!Number.isFinite(n)) return "0";
  return String(Math.round(n * 10000) / 10000);
}

export function csvEscape(value) {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

/* ------------------------------------------------------------------ */
/* Rounding & allocation                                               */
/* ------------------------------------------------------------------ */

/** Half-up division for BigInt (rounds ties away from zero). */
export function divRoundHalfUp(numerator, denominator) {
  if (denominator === 0n) throw new RangeError("Division by zero");
  const neg = numerator < 0n !== denominator < 0n;
  const a = numerator < 0n ? -numerator : numerator;
  const b = denominator < 0n ? -denominator : denominator;
  const q = a / b;
  const r = a % b;
  const rounded = r * 2n >= b ? q + 1n : q;
  return neg ? -rounded : rounded;
}

/**
 * Apply a rounding mode to an integer minor-unit BigInt.
 * - half_up: unchanged (already exact minor units, half-up at parse time)
 * - truncate: 0 decimals, truncate toward zero
 * - nearest_whole: 0 decimals, half-up to the nearest whole currency unit
 */
export function roundMoney(minor, mode = "half_up") {
  const v = typeof minor === "bigint" ? minor : BigInt(Number.isFinite(Number(minor)) ? Math.round(Number(minor)) : 0);
  if (mode === "truncate") return (v / 100n) * 100n;
  if (mode === "nearest_whole") return divRoundHalfUp(v, 100n) * 100n;
  return v;
}

function applyPct(minorBig, rateScaledBig) {
  return divRoundHalfUp(minorBig * rateScaledBig, RATE_DIVISOR);
}

function mulQty(minorBig, qtyScaledBig) {
  return divRoundHalfUp(minorBig * qtyScaledBig, QTY_SCALE);
}

/**
 * Allocate a total tax amount across weighted components using exact integer
 * allocation: every component except the last is rounded half-up from its
 * proportional share, and the last component receives the exact remainder.
 * The returned BigInts always sum exactly to totalMinor.
 */
export function allocateComponents(totalMinor, weights = [1, 1]) {
  const total = typeof totalMinor === "bigint" ? totalMinor : BigInt(Math.round(Number(totalMinor) || 0));
  const ws = (Array.isArray(weights) && weights.length ? weights : [1]).map((w) => {
    const b = typeof w === "bigint" ? w : BigInt(Math.round(Number(w) || 0));
    return b < 0n ? 0n : b;
  });
  const sumW = ws.reduce((a, b) => a + b, 0n);
  if (total === 0n || sumW === 0n) return ws.map(() => 0n);
  const out = [];
  let allocated = 0n;
  for (let i = 0; i < ws.length; i++) {
    if (i === ws.length - 1) {
      out.push(total - allocated);
    } else {
      const share = divRoundHalfUp(total * ws[i], sumW);
      out.push(share);
      allocated += share;
    }
  }
  return out;
}

export function getComponentSpec(preset, { ratePct = 0, split = false } = {}) {
  const r = Number(ratePct) || 0;
  if (split) {
    return [
      { key: "cgst", name: "CGST", ratePct: r / 2 },
      { key: "sgst", name: "SGST", ratePct: r / 2 },
    ];
  }
  const name = preset && !preset.custom ? preset.taxName : "Tax";
  return [{ key: "tax", name, ratePct: r }];
}

/* ------------------------------------------------------------------ */
/* Core single calculation                                             */
/* ------------------------------------------------------------------ */

function isBlank(v) {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

function emptyResult(ctx, errors) {
  const modeInfo = MODES[ctx.mode];
  return {
    ok: false,
    errors,
    mode: ctx.mode,
    modeLabel: modeInfo.label,
    modeShort: modeInfo.short,
    hint: modeInfo.hint,
    heroLabel: modeInfo.heroLabel,
    presetId: ctx.presetId,
    presetLabel: ctx.preset.label,
    presetShort: ctx.preset.shortLabel,
    presetCountry: ctx.preset.country,
    currency: ctx.currency,
    currencySymbol: CURRENCIES[ctx.currency].symbol,
    rounding: ctx.rounding,
    roundingLabel: ROUNDING_MODES[ctx.rounding].label,
    ratePct: 0,
    cessPct: 0,
    combinedRatePct: 0,
    split: ctx.split,
    taxName: ctx.split ? "GST" : ctx.preset.custom ? "Tax" : ctx.preset.taxName,
    allowsCess: ctx.allowsCess,
    allowsSplit: ctx.allowsSplit,
    amountMinor: 0,
    qty: 1,
    qtyText: "1",
    lineBaseMinor: 0,
    enteredMinor: 0,
    grossAfterDiscountMinor: 0,
    discountType: "none",
    discountMinor: 0,
    discountPct: 0,
    discountValueMinor: 0,
    netMinor: 0,
    taxableMinor: 0,
    mainTaxMinor: 0,
    cessMinor: 0,
    taxMinor: 0,
    totalTaxMinor: 0,
    additionalMinor: 0,
    grossMinor: 0,
    net: 0,
    tax: 0,
    gross: 0,
    additional: 0,
    effectiveTaxRatePct: 0,
    taxSharePct: 0,
    components: [],
    steps: [],
    formula: { title: modeInfo.label, lines: [] },
    summaryLine: "",
  };
}

/**
 * Calculate tax in one of three modes using exact BigInt minor units.
 * Returns { ok, errors, ...result } — never throws on hostile input.
 */
export function calculateTax(rawInput = {}) {
  const src = rawInput && typeof rawInput === "object" ? rawInput : {};
  const mode = ["add", "remove", "reverse"].includes(src.mode) ? src.mode : "add";
  const modeInfo = MODES[mode];
  const presetId = PRESET_MAP[src.presetId] ? src.presetId : "custom";
  const preset = PRESET_MAP[presetId];
  const currency = CURRENCIES[src.currency] ? src.currency : preset.currency || "USD";
  const rounding = ROUNDING_MODES[src.rounding] ? src.rounding : "half_up";
  const allowsCess = Boolean(preset.allowsCess);
  const allowsSplit = Boolean(preset.allowsSplit);
  const split = allowsSplit ? (src.split === undefined ? Boolean(preset.split) : Boolean(src.split)) : false;
  const ctx = { mode, presetId, preset, currency, rounding, split, allowsCess, allowsSplit };

  const rateInput = src.ratePct !== undefined ? src.ratePct : preset.ratePct !== null && preset.ratePct !== undefined ? preset.ratePct : "";
  const cessInput = allowsCess ? (src.cessPct !== undefined ? src.cessPct : 0) : 0;
  const amountInput = src.amount !== undefined ? src.amount : "";
  const qtyInput = src.qty !== undefined ? src.qty : 1;
  const discountType = mode === "reverse" ? "none" : ["none", "pct", "flat"].includes(src.discountType) ? src.discountType : "none";
  const discountInput = src.discountValue !== undefined ? src.discountValue : 0;
  const additionalInput = src.additional !== undefined ? src.additional : 0;

  const errors = [];
  const addError = (msg) => {
    if (!errors.includes(msg)) errors.push(msg);
  };

  // Amount
  let amountMinor = null;
  if (isBlank(amountInput)) addError(mode === "reverse" ? "Enter the tax amount." : "Enter an amount.");
  else {
    amountMinor = toMinorExact(amountInput);
    if (amountMinor === null) addError(mode === "reverse" ? "Tax amount must be a valid number." : "Amount must be a valid number.");
    else if (amountMinor < 0n) addError(mode === "reverse" ? "Tax amount cannot be negative." : "Amount cannot be negative.");
    else if (amountMinor > MAX_MINOR) addError("Amount is too large (maximum 999,999,999.99).");
  }

  // Rate
  let rateScaled = null;
  if (isBlank(rateInput)) addError("Enter a tax rate.");
  else {
    rateScaled = parseDecimalToScaled(rateInput, 4);
    if (rateScaled === null) addError("Tax rate must be a valid number.");
    else if (rateScaled < 0n || rateScaled > MAX_RATE_SCALED) addError("Tax rate must be between 0% and 100%.");
  }

  // Cess
  let cessScaled = 0n;
  if (allowsCess && !isBlank(cessInput)) {
    const c = parseDecimalToScaled(cessInput, 4);
    if (c === null || c < 0n || c > MAX_RATE_SCALED) addError("Cess rate must be between 0% and 100%.");
    else cessScaled = c;
  }

  // Quantity (not used in reverse mode)
  let qtyScaled = QTY_SCALE;
  if (mode !== "reverse") {
    if (isBlank(qtyInput)) addError("Enter a quantity.");
    else {
      const q = parseDecimalToScaled(qtyInput, 4);
      if (q === null) addError("Quantity must be a valid number.");
      else if (q <= 0n) addError("Quantity must be greater than 0.");
      else if (q > MAX_QTY_SCALED) addError("Quantity is too large (maximum 1,000,000).");
      else qtyScaled = q;
    }
  }

  // Discount (not used in reverse mode)
  let discountPctScaled = 0n;
  let discountFlatMinor = 0n;
  if (discountType !== "none") {
    if (isBlank(discountInput)) addError(discountType === "pct" ? "Enter a discount percentage." : "Enter a discount amount.");
    else if (discountType === "pct") {
      const d = parseDecimalToScaled(discountInput, 4);
      if (d === null || d < 0n || d > MAX_RATE_SCALED) addError("Discount percentage must be between 0% and 100%.");
      else discountPctScaled = d;
    } else {
      const d = toMinorExact(discountInput);
      if (d === null) addError("Discount amount must be a valid number.");
      else if (d < 0n) addError("Discount amount cannot be negative.");
      else if (d > MAX_MINOR) addError("Discount amount is too large.");
      else discountFlatMinor = d;
    }
  }

  // Additional charges (post-tax, never taxed)
  let additionalMinor = 0n;
  if (!isBlank(additionalInput)) {
    const a = toMinorExact(additionalInput);
    if (a === null) addError("Additional charges must be a valid number.");
    else if (a < 0n) addError("Additional charges cannot be negative.");
    else if (a > MAX_MINOR) addError("Additional charges are too large.");
    else additionalMinor = a;
  }

  // Reverse mode needs a positive combined rate
  if (mode === "reverse" && rateScaled !== null && rateScaled >= 0n && rateScaled <= MAX_RATE_SCALED && rateScaled + cessScaled === 0n) {
    addError("Tax rate must be above 0% to reverse from a tax amount.");
  }

  if (errors.length > 0) return emptyResult(ctx, errors);

  const combined = rateScaled + cessScaled;
  const rateNum = Number(rateScaled) / 10000;
  const cessNum = Number(cessScaled) / 10000;
  const combinedNum = Number(combined) / 10000;
  const rateText = formatRatePct(rateNum);
  const cessText = formatRatePct(cessNum);
  const combinedText = formatRatePct(combinedNum);
  const qtyNum = Number(qtyScaled) / 10000;
  const qtyText = formatQty(qtyNum);
  const fmt = (m) => formatMinor(m, currency);

  let lineBase = 0n;
  let entered = 0n;
  let grossAfterDiscount = 0n;
  let discount = 0n;
  let net = 0n;
  let mainTax = 0n;
  let cess = 0n;
  let tax = 0n;
  let additional = 0n;
  let gross = 0n;

  if (mode === "add") {
    lineBase = roundMoney(mulQty(amountMinor, qtyScaled), rounding);
    if (discountType === "pct") discount = roundMoney(applyPct(lineBase, discountPctScaled), rounding);
    else if (discountType === "flat") discount = roundMoney(discountFlatMinor > lineBase ? lineBase : discountFlatMinor, rounding);
    if (discount > lineBase) discount = lineBase;
    net = lineBase - discount;
    mainTax = roundMoney(applyPct(net, rateScaled), rounding);
    cess = roundMoney(applyPct(net, cessScaled), rounding);
    tax = mainTax + cess;
    additional = roundMoney(additionalMinor, rounding);
    gross = net + tax + additional;
    entered = lineBase;
    grossAfterDiscount = net;
  } else if (mode === "remove") {
    entered = roundMoney(mulQty(amountMinor, qtyScaled), rounding);
    lineBase = entered;
    if (discountType === "pct") discount = roundMoney(applyPct(entered, discountPctScaled), rounding);
    else if (discountType === "flat") discount = roundMoney(discountFlatMinor > entered ? entered : discountFlatMinor, rounding);
    if (discount > entered) discount = entered;
    grossAfterDiscount = entered - discount;
    if (combined === 0n) {
      net = grossAfterDiscount;
      mainTax = 0n;
      cess = 0n;
      tax = 0n;
    } else {
      net = roundMoney(divRoundHalfUp(grossAfterDiscount * RATE_DIVISOR, RATE_DIVISOR + combined), rounding);
      if (net > grossAfterDiscount) net = grossAfterDiscount;
      if (net < 0n) net = 0n;
      tax = grossAfterDiscount - net;
      mainTax = roundMoney(divRoundHalfUp(tax * rateScaled, combined), rounding);
      if (mainTax > tax) mainTax = tax;
      if (mainTax < 0n) mainTax = 0n;
      cess = tax - mainTax;
    }
    additional = roundMoney(additionalMinor, rounding);
    gross = grossAfterDiscount + additional;
  } else {
    tax = roundMoney(amountMinor, rounding);
    net = roundMoney(divRoundHalfUp(tax * RATE_DIVISOR, combined), rounding);
    mainTax = roundMoney(divRoundHalfUp(tax * rateScaled, combined), rounding);
    if (mainTax > tax) mainTax = tax;
    if (mainTax < 0n) mainTax = 0n;
    cess = tax - mainTax;
    additional = roundMoney(additionalMinor, rounding);
    gross = net + tax + additional;
    lineBase = net;
    entered = tax;
    grossAfterDiscount = net;
  }

  // Tax components: split main tax exactly, cess appended separately
  const spec = getComponentSpec(preset, { ratePct: rateNum, split });
  const shares = allocateComponents(mainTax, spec.map(() => 1));
  const components = spec.map((s, i) => ({
    key: s.key,
    name: s.name,
    ratePct: s.ratePct,
    amountMinor: Number(shares[i]),
    amount: fromMinor(shares[i]),
  }));
  if (cess > 0n) {
    components.push({
      key: "cess",
      name: "Compensation Cess",
      ratePct: cessNum,
      amountMinor: Number(cess),
      amount: fromMinor(cess),
    });
  }

  const taxName = split ? "GST" : preset.custom ? "Tax" : preset.taxName;
  const discountLabel =
    discountType === "pct" ? `Discount (${formatRatePct(Number(discountPctScaled) / 10000)}%)` : "Flat discount";

  const steps = [];
  const pushStep = (label, detail, amountMinor, kind) => {
    steps.push({ label, detail, amountMinor: Number(amountMinor), kind });
  };

  const componentDetail = (c) => {
    if (split && (c.key === "cgst" || c.key === "sgst")) {
      return `Half of the ${rateText}% GST, allocated so components sum exactly to total tax`;
    }
    if (c.key === "cess") return `Compensation cess at ${cessText}% of the taxable value`;
    if (mode === "add") return `Applied to taxable value at ${rateText}%`;
    if (mode === "remove") return `Extracted from inclusive gross at ${rateText}%`;
    return `Derived from the known tax at ${rateText}%`;
  };

  const discountDetail =
    discountType === "pct"
      ? `${formatRatePct(Number(discountPctScaled) / 10000)}% of ${fmt(mode === "add" ? lineBase : entered)} ${mode === "add" ? "deducted before tax" : "deducted from gross; net and tax reduce proportionally"}`
      : mode === "add"
        ? "Flat discount deducted before tax"
        : "Flat discount deducted from gross; net and tax reduce proportionally";

  const addAdditionalStep = () => {
    if (additional > 0n) pushStep("Additional charges", "Added after tax (not taxed)", additional, "additional");
  };

  const divisorText = formatRatePct((1_000_000 + Number(combined)) / 10000);

  if (mode === "add") {
    if (discount > 0n) {
      pushStep("Line base", `Unit amount ${fmt(amountMinor)} × qty ${qtyText}`, lineBase, "base");
      pushStep(discountLabel, discountDetail, -discount, "discount");
      pushStep("Taxable value (net)", "Exclusive base after discount", net, "subtotal");
    } else {
      pushStep("Taxable value (net)", `Unit amount ${fmt(amountMinor)} × qty ${qtyText}`, net, "base");
    }
    components.forEach((c) => pushStep(`${c.name} @ ${formatRatePct(c.ratePct)}%`, componentDetail(c), c.amountMinor, "tax"));
    addAdditionalStep();
    pushStep("Gross total", "Taxable value + total tax + additional charges", gross, "total");
  } else if (mode === "remove") {
    pushStep("Gross entered", `Inclusive unit amount ${fmt(amountMinor)} × qty ${qtyText}`, entered, "base");
    if (discount > 0n) {
      pushStep(discountLabel, discountDetail, -discount, "discount");
      pushStep("Discounted gross", "Inclusive gross after discount", grossAfterDiscount, "subtotal");
    }
    pushStep("Net (excl. tax)", `${fmt(grossAfterDiscount)} × 100 ÷ ${divisorText}`, net, "subtotal");
    components.forEach((c) => pushStep(`${c.name} @ ${formatRatePct(c.ratePct)}%`, componentDetail(c), c.amountMinor, "tax"));
    addAdditionalStep();
    pushStep("Gross total", "Discounted gross + additional charges", gross, "total");
  } else {
    const basis = cess > 0n ? `Known tax at ${rateText}% + ${cessText}% cess (${combinedText}% combined)` : `Known tax at ${rateText}%`;
    pushStep("Tax amount entered", basis, tax, "base");
    pushStep("Net (excl. tax)", `${fmt(tax)} × 100 ÷ ${combinedText}`, net, "subtotal");
    components.forEach((c) => pushStep(`${c.name} @ ${formatRatePct(c.ratePct)}%`, componentDetail(c), c.amountMinor, "tax"));
    addAdditionalStep();
    pushStep("Gross total", "Net + total tax + additional charges", gross, "total");
  }

  // Formula explanation
  let formula;
  if (mode === "add") {
    formula = {
      title: "Add tax — exclusive to inclusive",
      lines: [
        {
          label: "Taxable value",
          text:
            discount > 0n
              ? `${fmt(lineBase)} − ${fmt(discount)} discount = ${fmt(net)}`
              : `${fmt(amountMinor)} × ${qtyText} = ${fmt(net)}`,
        },
        {
          label: "Total tax",
          text: `${fmt(net)} × ${rateText}%${cess > 0n ? ` + ${cessText}% cess` : ""} = ${fmt(tax)}`,
        },
        {
          label: "Gross total",
          text: `${fmt(net)} + ${fmt(tax)}${additional > 0n ? ` + ${fmt(additional)} charges` : ""} = ${fmt(gross)}`,
        },
      ],
    };
  } else if (mode === "remove") {
    formula = {
      title: "Remove tax — inclusive to net + tax",
      lines: [
        {
          label: "Gross after discount",
          text: `${fmt(entered)}${discount > 0n ? ` − ${fmt(discount)} discount` : ""} = ${fmt(grossAfterDiscount)}`,
        },
        {
          label: "Net (excl. tax)",
          text: `${fmt(grossAfterDiscount)} × 100 ÷ ${divisorText}${cess > 0n ? " (rate + cess)" : ""} = ${fmt(net)}`,
        },
        { label: "Total tax", text: `${fmt(grossAfterDiscount)} − ${fmt(net)} = ${fmt(tax)}` },
        {
          label: "Gross total",
          text: `${fmt(grossAfterDiscount)}${additional > 0n ? ` + ${fmt(additional)} charges` : ""} = ${fmt(gross)}`,
        },
      ],
    };
  } else {
    formula = {
      title: "Reverse from tax — tax to net + gross",
      lines: [
        {
          label: "Net (excl. tax)",
          text: `${fmt(tax)} × 100 ÷ ${combinedText}${cess > 0n ? " (rate + cess)" : ""} = ${fmt(net)}`,
        },
        {
          label: "Gross total",
          text: `${fmt(net)} + ${fmt(tax)}${additional > 0n ? ` + ${fmt(additional)} charges` : ""} = ${fmt(gross)}`,
        },
      ],
    };
  }

  const summaryLine = `${modeInfo.short} · ${preset.shortLabel} · Net ${fmt(net)} + Tax ${fmt(tax)}${
    additional > 0n ? ` + Charges ${fmt(additional)}` : ""
  } = Gross ${fmt(gross)}`;

  const effectiveTaxRatePct = net > 0n ? Math.round((Number(tax) / Number(net)) * 100 * 100) / 100 : 0;
  const taxSharePct = gross > 0n ? Math.round((Number(tax) / Number(gross)) * 100 * 100) / 100 : 0;

  return {
    ok: true,
    errors: [],
    mode,
    modeLabel: modeInfo.label,
    modeShort: modeInfo.short,
    hint: modeInfo.hint,
    heroLabel: modeInfo.heroLabel,
    presetId,
    presetLabel: preset.label,
    presetShort: preset.shortLabel,
    presetCountry: preset.country,
    currency,
    currencySymbol: CURRENCIES[currency].symbol,
    rounding,
    roundingLabel: ROUNDING_MODES[rounding].label,
    ratePct: rateNum,
    cessPct: cessNum,
    combinedRatePct: combinedNum,
    split,
    taxName,
    allowsCess,
    allowsSplit,
    amountMinor: Number(amountMinor),
    qty: qtyNum,
    qtyText,
    lineBaseMinor: Number(lineBase),
    enteredMinor: Number(entered),
    grossAfterDiscountMinor: Number(grossAfterDiscount),
    discountType,
    discountMinor: Number(discount),
    discountPct: Number(discountPctScaled) / 10000,
    discountValueMinor: discountType === "pct" ? (Number(discountPctScaled) / 10000) : Number(discountFlatMinor),
    netMinor: Number(net),
    taxableMinor: Number(net),
    mainTaxMinor: Number(mainTax),
    cessMinor: Number(cess),
    taxMinor: Number(tax),
    totalTaxMinor: Number(tax),
    additionalMinor: Number(additional),
    grossMinor: Number(gross),
    net: fromMinor(net),
    tax: fromMinor(tax),
    gross: fromMinor(gross),
    additional: fromMinor(additional),
    effectiveTaxRatePct,
    taxSharePct,
    components,
    steps,
    formula,
    summaryLine,
  };
}

/* ------------------------------------------------------------------ */
/* Multi-line invoice / receipt splitter                               */
/* ------------------------------------------------------------------ */

export function makeLineId() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `ln-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `ln-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Calculate one invoice line. Exclusive lines add tax on top of qty × unit price;
 * inclusive lines extract net and tax from the tax-inclusive line total.
 */
export function calculateInvoiceLine(line, { rounding = "half_up" } = {}) {
  const src = line && typeof line === "object" ? line : {};
  const id = typeof src.id === "string" && src.id ? src.id : "";
  const description = String(src.description ?? "").trim();
  const priceMode = src.priceMode === "inclusive" ? "inclusive" : "exclusive";
  const mode = ROUNDING_MODES[rounding] ? rounding : "half_up";
  const errors = [];

  const qtyBig = parseDecimalToScaled(src.qty, 4);
  const unitBig = toMinorExact(src.unitPrice);
  const rateBig = parseDecimalToScaled(src.ratePct, 4);

  if (qtyBig === null) errors.push("Quantity must be a valid number.");
  else if (qtyBig <= 0n) errors.push("Quantity must be greater than 0.");
  else if (qtyBig > MAX_QTY_SCALED) errors.push("Quantity is too large.");

  if (unitBig === null) errors.push("Unit price must be a valid number.");
  else if (unitBig < 0n) errors.push("Unit price cannot be negative.");
  else if (unitBig > MAX_MINOR) errors.push("Unit price is too large.");

  if (rateBig === null) errors.push("Tax rate must be a valid number.");
  else if (rateBig < 0n || rateBig > MAX_RATE_SCALED) errors.push("Tax rate must be between 0% and 100%.");

  if (errors.length > 0) {
    return {
      id,
      description,
      valid: false,
      errors,
      error: errors[0],
      priceMode,
      qty: 0,
      qtyText: "",
      unitPriceMinor: 0,
      ratePct: 0,
      netMinor: 0,
      taxMinor: 0,
      grossMinor: 0,
    };
  }

  const base = roundMoney(mulQty(unitBig, qtyBig), mode);
  let net;
  let tax;
  let grossLine;
  if (priceMode === "exclusive") {
    net = base;
    tax = roundMoney(applyPct(net, rateBig), mode);
    grossLine = net + tax;
  } else {
    grossLine = base;
    net = rateBig === 0n ? grossLine : roundMoney(divRoundHalfUp(grossLine * RATE_DIVISOR, RATE_DIVISOR + rateBig), mode);
    if (net > grossLine) net = grossLine;
    if (net < 0n) net = 0n;
    tax = grossLine - net;
  }

  return {
    id,
    description,
    valid: true,
    errors: [],
    error: "",
    priceMode,
    qty: Number(qtyBig) / 10000,
    qtyText: formatQty(Number(qtyBig) / 10000),
    unitPriceMinor: Number(unitBig),
    ratePct: Number(rateBig) / 10000,
    netMinor: Number(net),
    taxMinor: Number(tax),
    grossMinor: Number(grossLine),
  };
}

export function calculateInvoice(rawLines, opts = {}) {
  const arr = Array.isArray(rawLines) ? rawLines : [];
  const lines = arr.map((l, i) => {
    const res = calculateInvoiceLine(l, opts);
    return { ...res, id: res.id || `line-${i + 1}` };
  });
  let taxableMinor = 0;
  let taxMinor = 0;
  let grossMinor = 0;
  const groupMap = new Map();
  for (const l of lines) {
    if (!l.valid) continue;
    taxableMinor += l.netMinor;
    taxMinor += l.taxMinor;
    grossMinor += l.grossMinor;
    const g = groupMap.get(l.ratePct) || { ratePct: l.ratePct, netMinor: 0, taxMinor: 0, grossMinor: 0, count: 0 };
    g.netMinor += l.netMinor;
    g.taxMinor += l.taxMinor;
    g.grossMinor += l.grossMinor;
    g.count += 1;
    groupMap.set(l.ratePct, g);
  }
  const validCount = lines.filter((l) => l.valid).length;
  const hasErrors = lines.some((l) => !l.valid);
  return {
    ok: !hasErrors,
    hasErrors,
    lines,
    rateGroups: [...groupMap.values()].sort((a, b) => b.ratePct - a.ratePct),
    totals: {
      taxableMinor,
      taxMinor,
      grossMinor,
      count: lines.length,
      validCount,
    },
  };
}

/* ------------------------------------------------------------------ */
/* State, draft normalization & history                                */
/* ------------------------------------------------------------------ */

export function createDefaultState() {
  return {
    mode: "add",
    presetId: "in_18_igst",
    currency: "INR",
    ratePct: "18",
    cessPct: "0",
    split: false,
    amount: "10000",
    qty: "1",
    discountType: "none",
    discountValue: "0",
    additional: "0",
    rounding: "half_up",
    lines: [
      {
        id: "ln-demo-1",
        description: "Consulting services (exclusive)",
        qty: "1",
        unitPrice: "10000",
        ratePct: "18",
        priceMode: "exclusive",
      },
      {
        id: "ln-demo-2",
        description: "Support retainer (tax-inclusive)",
        qty: "1",
        unitPrice: "5900",
        ratePct: "18",
        priceMode: "inclusive",
      },
    ],
  };
}

const NUM_INPUT_RE = /^-?(?:\d+\.?\d*|\.\d+)$/;

function cleanNumInput(value, fallback) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value).slice(0, 24);
  if (typeof value === "string") {
    const s = value.trim().slice(0, 24);
    if (NUM_INPUT_RE.test(s)) return s;
  }
  return String(fallback);
}

export function normalizeState(raw) {
  const base = createDefaultState();
  const src = raw && typeof raw === "object" ? raw : {};
  const mode = ["add", "remove", "reverse"].includes(src.mode) ? src.mode : base.mode;
  const presetId = PRESET_MAP[src.presetId] ? src.presetId : base.presetId;
  const preset = PRESET_MAP[presetId];
  const currency = CURRENCIES[src.currency] ? src.currency : preset.currency || base.currency;
  const rounding = ROUNDING_MODES[src.rounding] ? src.rounding : base.rounding;
  const discountType = ["none", "pct", "flat"].includes(src.discountType) ? src.discountType : "none";
  const split = !preset.allowsSplit ? false : preset.custom ? Boolean(src.split) : Boolean(preset.split);
  const rateFallback = preset.ratePct !== null && preset.ratePct !== undefined ? preset.ratePct : 18;

  let lines;
  if (Array.isArray(src.lines)) {
    lines = src.lines.slice(0, 60).map((l, i) => ({
      id: typeof l?.id === "string" && l.id.trim() ? l.id.trim().slice(0, 40) : `ln-${i + 1}`,
      description: String(l?.description ?? "").slice(0, 160),
      qty: cleanNumInput(l?.qty, "1"),
      unitPrice: cleanNumInput(l?.unitPrice, "0"),
      ratePct: cleanNumInput(l?.ratePct, "0"),
      priceMode: l?.priceMode === "inclusive" ? "inclusive" : "exclusive",
    }));
  } else {
    lines = base.lines.map((l) => ({ ...l }));
  }

  return {
    mode,
    presetId,
    currency,
    ratePct: cleanNumInput(src.ratePct, rateFallback),
    cessPct: cleanNumInput(src.cessPct, "0"),
    split,
    amount: cleanNumInput(src.amount, base.amount),
    qty: cleanNumInput(src.qty, base.qty),
    discountType,
    discountValue: cleanNumInput(src.discountValue, "0"),
    additional: cleanNumInput(src.additional, "0"),
    rounding,
    lines,
  };
}

export function stateToCalcInput(state) {
  const s = state || {};
  return {
    mode: s.mode,
    presetId: s.presetId,
    currency: s.currency,
    ratePct: s.ratePct,
    cessPct: s.cessPct,
    split: s.split,
    amount: s.amount,
    qty: s.qty,
    discountType: s.discountType,
    discountValue: s.discountValue,
    additional: s.additional,
    rounding: s.rounding,
  };
}

export function stateSignature(state) {
  const s = state || {};
  return [
    s.mode || "add",
    s.presetId || "custom",
    s.currency || "USD",
    cleanNumInput(s.ratePct, ""),
    cleanNumInput(s.cessPct, "0"),
    s.split ? "1" : "0",
    cleanNumInput(s.amount, ""),
    cleanNumInput(s.qty, "1"),
    s.discountType || "none",
    cleanNumInput(s.discountValue, "0"),
    cleanNumInput(s.additional, "0"),
    s.rounding || "half_up",
  ].join("|");
}

export function createHistoryEntry(state, calc, now = new Date()) {
  const s = state || {};
  const snap = {
    mode: s.mode,
    presetId: s.presetId,
    currency: s.currency,
    ratePct: String(s.ratePct ?? ""),
    cessPct: String(s.cessPct ?? "0"),
    split: Boolean(s.split),
    amount: String(s.amount ?? ""),
    qty: String(s.qty ?? "1"),
    discountType: s.discountType || "none",
    discountValue: String(s.discountValue ?? "0"),
    additional: String(s.additional ?? "0"),
    rounding: s.rounding || "half_up",
  };
  const ts = now instanceof Date ? now : new Date(now);
  const stamp = Number.isFinite(ts.getTime()) ? ts : new Date();
  return {
    id: `h-${stamp.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: stamp.toISOString(),
    signature: stateSignature(snap),
    title: `${calc?.modeShort || MODES.add.short} · ${calc?.presetShort || "Custom rate"}`,
    summary: String(calc?.summaryLine || ""),
    state: snap,
  };
}

function isValidHistoryEntry(entry) {
  return Boolean(
    entry &&
      typeof entry === "object" &&
      typeof entry.id === "string" &&
      entry.id &&
      typeof entry.savedAt === "string" &&
      entry.savedAt &&
      entry.state &&
      typeof entry.state === "object" &&
      typeof entry.title === "string" &&
      typeof entry.summary === "string"
  );
}

export function normalizeHistory(raw, max = 10) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    if (!isValidHistoryEntry(entry)) continue;
    const sig = typeof entry.signature === "string" && entry.signature ? entry.signature : stateSignature(entry.state);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({
      ...entry,
      signature: sig,
      title: String(entry.title).slice(0, 120),
      summary: String(entry.summary).slice(0, 260),
    });
    if (out.length >= max) break;
  }
  return out;
}

export function pushHistoryEntry(history, entry, max = 10) {
  if (!isValidHistoryEntry(entry)) return normalizeHistory(history, max);
  const sig = typeof entry.signature === "string" && entry.signature ? entry.signature : stateSignature(entry.state);
  const rest = normalizeHistory(history, 50).filter((e) => (e.signature || stateSignature(e.state)) !== sig);
  return normalizeHistory([{ ...entry, signature: sig }, ...rest], max);
}

/* ------------------------------------------------------------------ */
/* Export builders (CSV / JSON / copy text / PDF)                      */
/* ------------------------------------------------------------------ */

function toIso(now) {
  const d = now instanceof Date ? now : new Date(now);
  return Number.isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString();
}

function safePdfText(str) {
  return String(str ?? "")
    .replaceAll("→", "->")
    .replaceAll("×", "x")
    .replaceAll("÷", "/")
    .replaceAll("−", "-")
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replaceAll("·", "-");
}

export function buildTaxCsv(state, calc, invoiceCalc, now = new Date()) {
  const c = calc || {};
  const cur = CURRENCIES[c.currency] ? c.currency : "USD";
  const inv = invoiceCalc || {
    lines: [],
    totals: { taxableMinor: 0, taxMinor: 0, grossMinor: 0, count: 0, validCount: 0 },
  };
  const rows = [];
  const addRow = (...cells) => rows.push(cells.map(csvEscape).join(","));

  addRow("ForgeDesk Tax Reverse Studio", "Tax Calculation Breakdown");
  addRow("Generated", toIso(now));
  addRow("Mode", c.modeLabel || "");
  addRow("Preset", c.presetLabel || "");
  addRow("Currency", cur);
  addRow("Tax rate (%)", formatRatePct(c.ratePct || 0));
  addRow("Cess rate (%)", formatRatePct(c.cessPct || 0));
  addRow("Combined rate (%)", formatRatePct(c.combinedRatePct || 0));
  addRow("Rounding", c.roundingLabel || "");
  if (c.mode !== "reverse") {
    addRow("Quantity", c.qtyText || "1");
    addRow("Discount type", c.discountType || "none");
    if (c.discountType === "pct") addRow("Discount (%)", formatRatePct(c.discountPct || 0));
    else if (c.discountType === "flat") addRow("Discount amount", minorToDecimalString(c.discountMinor || 0));
  }
  addRow("Additional charges (post-tax)", minorToDecimalString(c.additionalMinor || 0));
  rows.push("");

  if (c.ok) {
    addRow("Formula", "Working");
    (c.formula?.lines || []).forEach((l) => addRow(l.label, l.text));
    rows.push("");
    addRow("Step", "Detail", `Amount (${cur})`);
    (c.steps || []).forEach((s, i) => addRow(`${i + 1}. ${s.label}`, s.detail, minorToDecimalString(s.amountMinor)));
    rows.push("");
    addRow("Tax component", "Rate (%)", `Amount (${cur})`);
    (c.components || []).forEach((comp) => addRow(comp.name, formatRatePct(comp.ratePct), minorToDecimalString(comp.amountMinor)));
    rows.push("");
    addRow("Net / taxable", minorToDecimalString(c.netMinor || 0));
    addRow("Total tax", minorToDecimalString(c.taxMinor || 0));
    addRow("Additional charges", minorToDecimalString(c.additionalMinor || 0));
    addRow("Gross total", minorToDecimalString(c.grossMinor || 0));
  } else {
    addRow("Validation errors", (c.errors || []).join(" | "));
  }

  rows.push("");
  addRow("Multi-line invoice");
  addRow(
    "Line",
    "Description",
    "Qty",
    "Unit price",
    "Price mode",
    "Tax rate (%)",
    `Net (${cur})`,
    `Tax (${cur})`,
    `Gross (${cur})`,
    "Status"
  );
  (inv.lines || []).forEach((l, i) => {
    addRow(
      i + 1,
      l.description,
      l.qtyText || "",
      minorToDecimalString(l.unitPriceMinor),
      l.priceMode,
      formatRatePct(l.ratePct),
      minorToDecimalString(l.netMinor),
      minorToDecimalString(l.taxMinor),
      minorToDecimalString(l.grossMinor),
      l.valid ? "OK" : l.error || "Invalid"
    );
  });
  addRow(
    "",
    "Invoice totals",
    "",
    "",
    "",
    "",
    minorToDecimalString(inv.totals.taxableMinor),
    minorToDecimalString(inv.totals.taxMinor),
    minorToDecimalString(inv.totals.grossMinor),
    ""
  );
  rows.push("");
  addRow("Note", `${DISCLAIMER} Rates as of ${RATES_AS_OF}.`);
  return rows.join("\n") + "\n";
}

export function buildTaxJson(state, calc, invoiceCalc, now = new Date()) {
  const raw = JSON.stringify(
    {
      tool: "tax-reverse-studio",
      version: 1,
      generatedAt: toIso(now),
      disclaimer: DISCLAIMER,
      ratesAsOf: RATES_AS_OF,
      state: state || null,
      result: calc || null,
      invoice: invoiceCalc || null,
    },
    null,
    2
  );
  // Escape HTML-significant characters so the JSON can never break out of an inline script context.
  // The escapes are valid JSON and JSON.parse restores the exact original strings.
  return raw.replace(/[<>&\u2028\u2029]/g, (ch) => {
    if (ch === "<") return "\\u003c";
    if (ch === ">") return "\\u003e";
    if (ch === "&") return "\\u0026";
    if (ch === "\u2028") return "\\u2028";
    return "\\u2029";
  });
}

export function buildTaxCopyText(state, calc, invoiceCalc, now = new Date()) {
  const c = calc || {};
  const cur = c.currency || "USD";
  const inv = invoiceCalc || {
    lines: [],
    totals: { taxableMinor: 0, taxMinor: 0, grossMinor: 0, count: 0, validCount: 0 },
  };
  const out = [];
  out.push(`GST, VAT & Sales Tax Reverse Studio — ${c.modeLabel || "Tax calculation"}`);
  out.push(`Preset: ${c.presetLabel || "Custom"} · Currency: ${cur} · Rounding: ${c.roundingLabel || "Standard"}`);
  out.push(`Generated: ${toIso(now)}`);
  out.push("");

  if (!c.ok) {
    out.push("Calculation could not be completed:");
    (c.errors || []).forEach((e) => out.push(`- ${e}`));
    return out.join("\n");
  }

  out.push("FORMULA");
  (c.formula?.lines || []).forEach((l) => out.push(`${l.label}: ${l.text}`));
  out.push("");
  out.push("STEP-BY-STEP BREAKDOWN");
  (c.steps || []).forEach((s, i) => {
    const amt = formatMinor(s.amountMinor, cur);
    out.push(`${i + 1}. ${s.label} — ${s.detail} = ${amt}`);
  });
  out.push("");
  out.push("TAX COMPONENTS");
  (c.components || []).forEach((comp) => {
    out.push(`- ${comp.name} @ ${formatRatePct(comp.ratePct)}%: ${formatMinor(comp.amountMinor, cur)}`);
  });
  out.push("");
  out.push(`Net / taxable: ${formatMinor(c.netMinor, cur)}`);
  out.push(`Total tax: ${formatMinor(c.taxMinor, cur)}`);
  out.push(`Additional charges: ${formatMinor(c.additionalMinor, cur)}`);
  out.push(`Gross total: ${formatMinor(c.grossMinor, cur)}`);
  out.push("");
  out.push(`MULTI-LINE INVOICE (${inv.totals.count} line${inv.totals.count === 1 ? "" : "s"})`);
  if (!inv.lines.length) {
    out.push("(no invoice lines)");
  } else {
    inv.lines.forEach((l, i) => {
      if (l.valid) {
        out.push(
          `${i + 1}. ${l.description || "Item"} — ${l.qtyText} × ${formatMinor(l.unitPriceMinor, cur)} ${
            l.priceMode === "inclusive" ? "incl." : "excl."
          } ${formatRatePct(l.ratePct)}% → Net ${formatMinor(l.netMinor, cur)}, Tax ${formatMinor(l.taxMinor, cur)}, Gross ${formatMinor(
            l.grossMinor,
            cur
          )}`
        );
      } else {
        out.push(`${i + 1}. ${l.description || "Item"} — INVALID: ${l.error}`);
      }
    });
  }
  out.push(
    `Invoice totals: Taxable ${formatMinor(inv.totals.taxableMinor, cur)} · Tax ${formatMinor(inv.totals.taxMinor, cur)} · Gross ${formatMinor(
      inv.totals.grossMinor,
      cur
    )}`
  );
  out.push("");
  out.push(`Rates as of ${RATES_AS_OF} — for reference only. Verify current statutory rates. Not tax advice.`);
  return out.join("\n");
}

export function buildTaxPdfPayload(state, calc, invoiceCalc, now = new Date()) {
  const c = calc || {};
  const cur = CURRENCIES[c.currency] ? c.currency : "USD";
  const inv = invoiceCalc || { lines: [], totals: { taxableMinor: 0, taxMinor: 0, grossMinor: 0, count: 0, validCount: 0 } };
  const pdfMoney = (m) => formatMinorPdf(m, cur);
  const dateStr = toIso(now).slice(0, 10);
  const rateLabel = `${formatRatePct(c.ratePct || 0)}%${(c.cessPct || 0) > 0 ? ` + ${formatRatePct(c.cessPct)}% cess` : ""}`;

  const metaRows = [
    ["Mode", safePdfText(c.modeLabel || "")],
    ["Preset", safePdfText(c.presetShort || "")],
    ["Rate", rateLabel],
    ["Rounding", safePdfText(c.roundingLabel || "")],
    ["Currency", cur],
    ["Date", dateStr],
  ];

  const leftLines = c.ok
    ? [
        `Net / taxable: ${pdfMoney(c.netMinor)}`,
        `Total tax: ${pdfMoney(c.taxMinor)}`,
        `Additional charges: ${pdfMoney(c.additionalMinor)}`,
        `Gross total: ${pdfMoney(c.grossMinor)}`,
        `Effective tax on net: ${(c.effectiveTaxRatePct || 0).toFixed(2)}%`,
      ]
    : ["Calculation could not be completed.", ...(c.errors || []).slice(0, 3).map((e) => safePdfText(e).slice(0, 46))];

  const rightLines = [];
  (c.components || []).forEach((comp) => {
    rightLines.push(`${safePdfText(comp.name)} ${formatRatePct(comp.ratePct)}%: ${pdfMoney(comp.amountMinor)}`);
  });
  if (inv.lines.length > 0) {
    rightLines.push(`Invoice lines: ${inv.totals.count}`);
    rightLines.push(`Invoice gross: ${pdfMoney(inv.totals.grossMinor)}`);
  }
  if (!rightLines.length) rightLines.push("No tax components");

  const hasInvoice = inv.lines.length > 0;
  let tableHeaders;
  let rows;
  let totals;

  if (hasInvoice) {
    tableHeaders = ["Invoice line", "Qty", "Unit price", "Line gross"];
    const cap = 12;
    rows = inv.lines.slice(0, cap).map((l, i) => ({
      description: `${i + 1}. ${l.description || "Item"} [${l.priceMode === "inclusive" ? "incl." : "excl."} ${formatRatePct(l.ratePct)}%]${
        l.valid ? "" : " - INVALID"
      }`,
      qty: l.valid ? l.qtyText : "-",
      rate: l.valid ? pdfMoney(l.unitPriceMinor) : "-",
      amount: l.valid ? pdfMoney(l.grossMinor) : "-",
    }));
    if (inv.lines.length > cap) {
      rows.push({
        description: `... plus ${inv.lines.length - cap} more lines (see CSV/JSON export)`,
        qty: "",
        rate: "",
        amount: "",
      });
    }
    totals = [
      ["Invoice taxable", pdfMoney(inv.totals.taxableMinor), false],
      ["Invoice tax", pdfMoney(inv.totals.taxMinor), false],
      ["INVOICE GROSS", pdfMoney(inv.totals.grossMinor), true],
    ];
  } else {
    tableHeaders = ["Breakdown step", "Qty", "Rate", "Amount"];
    const cap = 9;
    rows = (c.steps || []).slice(0, cap).map((s) => ({
      description: `${safePdfText(s.label)} - ${safePdfText(s.detail)}`,
      qty: "",
      rate: "",
      amount: s.amountMinor < 0 ? `-${pdfMoney(-s.amountMinor)}` : pdfMoney(s.amountMinor),
    }));
    if ((c.steps || []).length > cap) {
      rows.push({
        description: `... plus ${c.steps.length - cap} more steps (see CSV/JSON export)`,
        qty: "",
        rate: "",
        amount: "",
      });
    }
    totals = [
      ["Net / taxable", pdfMoney(c.netMinor || 0), false],
      ["Total tax", pdfMoney(c.taxMinor || 0), false],
      ["Additional charges", pdfMoney(c.additionalMinor || 0), false],
      ["GROSS TOTAL", pdfMoney(c.grossMinor || 0), true],
    ];
  }

  return {
    brand: "ForgeDesk Tax Reverse Studio",
    title: "TAX STATEMENT",
    accentHex: "#1d4ed8",
    metaRows,
    leftBlock: { heading: "CALCULATOR SUMMARY", lines: leftLines },
    rightBlock: { heading: "TAX COMPONENTS", lines: rightLines.slice(0, 6) },
    tableHeaders,
    rows,
    totals,
    notes: `Rates as of ${RATES_AS_OF} for reference only. Verify current statutory rates before invoicing or filing. Not tax advice. Generated locally in your browser - no data left this device.`,
    footer: "ForgeDesk Tax Reverse Studio - Private, zero-upload browser utility. Not tax advice.",
  };
}

export function buildTaxPdfBytes(state, calc, invoiceCalc, now = new Date()) {
  return buildDocumentPdfBytes(buildTaxPdfPayload(state, calc, invoiceCalc, now));
}
