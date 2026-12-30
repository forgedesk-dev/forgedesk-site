// Pure calculation, SVG chart, PDF, CSV and JSON engine for ForgeDesk Loan EMI, Prepayment & Amortization Studio.
// Zero DOM access — runs identically in browsers and Node.js unit tests.

export const CURRENCIES = {
  USD: { symbol: "$", pdfPrefix: "$", locale: "en-US", decimals: 2, label: "USD ($)" },
  EUR: { symbol: "€", pdfPrefix: "EUR ", locale: "en-US", decimals: 2, label: "EUR (€)" },
  GBP: { symbol: "£", pdfPrefix: "GBP ", locale: "en-GB", decimals: 2, label: "GBP (£)" },
  INR: { symbol: "₹", pdfPrefix: "INR ", locale: "en-IN", decimals: 2, label: "INR (₹)" },
  AUD: { symbol: "A$", pdfPrefix: "AUD ", locale: "en-US", decimals: 2, label: "AUD (A$)" },
  CAD: { symbol: "CA$", pdfPrefix: "CAD ", locale: "en-US", decimals: 2, label: "CAD (CA$)" },
  JPY: { symbol: "¥", pdfPrefix: "JPY ", locale: "en-US", decimals: 0, label: "JPY (¥)" },
};

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const LIMITS = {
  maxLoan: 1_000_000_000_000,
  maxRatePct: 100,
  maxMonths: 600,
  minYear: 1970,
  maxYear: 2200,
  maxFeePct: 25,
  maxAmount: 1_000_000_000_000,
  maxOneTime: 24,
  maxScenarios: 12,
};

export const FEE_NOTE = "Total outlay = principal + interest + all upfront fees. It is a transparent cash total, not a regulatory APR, and it ignores compounding and the time value of money.";

export const PRESET_LIST = [
  { id: "home", label: "Home", hint: "30 yr · 6.5%" },
  { id: "car", label: "Car", hint: "5 yr · 7.9%" },
  { id: "personal", label: "Personal", hint: "4 yr · 11.5%" },
  { id: "education", label: "Education", hint: "10 yr · 5.25%" },
  { id: "business", label: "Business", hint: "7 yr · 8.75%" },
];

/* ------------------------------------------------------------------ */
/* Small shared utilities                                              */
/* ------------------------------------------------------------------ */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

export function roundMoney(value, decimals = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** decimals;
  return Math.round((n + Math.sign(n) * Number.EPSILON) * f) / f;
}

function cleanName(value, fallback = "Loan Scenario") {
  const cleaned = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function readNum(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return NaN;
}

export function tenureToMonths(value, unit) {
  const n = readNum(value);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  if (unit === "months") return Number.isInteger(n) ? n : NaN;
  const months = Math.round(n * 12);
  return months >= 1 ? months : NaN;
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export function addMonths(year, month, delta) {
  const total = year * 12 + (month - 1) + delta;
  const y = Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12 + 1;
  return { year: y, month: m };
}

export function formatMonthYear(year, month, short = true) {
  const names = short ? MONTH_SHORT : MONTH_NAMES;
  const idx = Math.min(11, Math.max(0, Math.round(month) - 1));
  return `${names[idx]} ${year}`;
}

export function formatDuration(months) {
  const m = Math.max(0, Math.round(Number(months) || 0));
  const y = Math.floor(m / 12);
  const rem = m % 12;
  if (y === 0) return `${rem} mo`;
  if (rem === 0) return `${y} yr`;
  return `${y} yr ${rem} mo`;
}

/* ------------------------------------------------------------------ */
/* Currency formatting                                                 */
/* ------------------------------------------------------------------ */

export function formatMoney(amount, currencyCode = "USD", { decimals } = {}) {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const d = decimals === undefined ? cfg.decimals : decimals;
  const n = Number(amount);
  const val = Number.isFinite(n) ? n : 0;
  try {
    return new Intl.NumberFormat(cfg.locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    }).format(val);
  } catch {
    return `${cfg.symbol}${val.toFixed(d)}`;
  }
}

export function formatMoneyPdf(amount, currencyCode = "USD") {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const n = Number(amount);
  const val = Number.isFinite(n) ? n : 0;
  const d = cfg.decimals;
  const abs = Math.abs(val).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${val < 0 ? "-" : ""}${cfg.pdfPrefix}${abs}`;
}

function trimZeros(s) {
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

export function formatCompactMoney(amount, currencyCode = "USD") {
  const cfg = CURRENCIES[currencyCode] || CURRENCIES.USD;
  const n = Number(amount);
  const val = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  const part = (x) => (x >= 100 ? x.toFixed(0) : x >= 10 ? trimZeros(x.toFixed(1)) : trimZeros(x.toFixed(2)));
  if (abs >= 1e9) return `${sign}${cfg.symbol}${part(abs / 1e9)}B`;
  if (abs >= 1e6) return `${sign}${cfg.symbol}${part(abs / 1e6)}M`;
  if (abs >= 999.5) return `${sign}${cfg.symbol}${part(abs / 1e3)}k`;
  if (abs >= 100) return `${sign}${cfg.symbol}${Math.round(abs)}`;
  return `${sign}${cfg.symbol}${trimZeros(abs.toFixed(2))}`;
}

/* ------------------------------------------------------------------ */
/* Presets, default and sample inputs                                  */
/* ------------------------------------------------------------------ */

function baseStart(now) {
  const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  return { startMonth: dt.getMonth() + 1, startYear: dt.getFullYear() };
}

export function getPreset(id, now = new Date(), baseCurrency = "USD") {
  const currency = CURRENCIES[baseCurrency] ? baseCurrency : "USD";
  const { startMonth, startYear } = baseStart(now);
  const common = {
    currency,
    startMonth,
    startYear,
    extraMonthly: 0,
    recurringExtraAmount: 0,
    recurringExtraEvery: 1,
    recurringExtraUnit: "years",
    oneTimePrepayments: [],
  };
  switch (id) {
    case "car":
      return { ...common, name: "New Car Loan", preset: "car", loanAmount: 32000, annualRatePct: 7.9, tenureValue: 5, tenureUnit: "years", feeMode: "flat", processingFee: 350, otherUpfrontFees: 250 };
    case "personal":
      return { ...common, name: "Personal Loan", preset: "personal", loanAmount: 15000, annualRatePct: 11.5, tenureValue: 4, tenureUnit: "years", feeMode: "percent", processingFee: 2, otherUpfrontFees: 0 };
    case "education":
      return { ...common, name: "Education Loan", preset: "education", loanAmount: 60000, annualRatePct: 5.25, tenureValue: 10, tenureUnit: "years", feeMode: "percent", processingFee: 1, otherUpfrontFees: 500 };
    case "business":
      return { ...common, name: "Business Expansion Loan", preset: "business", loanAmount: 150000, annualRatePct: 8.75, tenureValue: 7, tenureUnit: "years", feeMode: "percent", processingFee: 1.5, otherUpfrontFees: 1200 };
    case "home":
    default:
      return { ...common, name: "Home Mortgage", preset: "home", loanAmount: 400000, annualRatePct: 6.5, tenureValue: 30, tenureUnit: "years", feeMode: "percent", processingFee: 1, otherUpfrontFees: 1500 };
  }
}

export function createDefaultInput(now = new Date()) {
  return getPreset("home", now);
}

export function createSampleInput(now = new Date(), baseCurrency = "USD") {
  const home = getPreset("home", now, baseCurrency);
  return {
    ...home,
    name: "Home + Prepayment Plan (Sample)",
    preset: "sample",
    loanAmount: 350000,
    annualRatePct: 6.75,
    tenureValue: 30,
    tenureUnit: "years",
    feeMode: "percent",
    processingFee: 1,
    otherUpfrontFees: 1800,
    extraMonthly: 250,
    recurringExtraAmount: 5000,
    recurringExtraEvery: 1,
    recurringExtraUnit: "years",
    oneTimePrepayments: [
      { id: "ot-sample-1", month: 18, amount: 10000 },
      { id: "ot-sample-2", month: 36, amount: 15000 },
    ],
  };
}

export function sanitizeDraft(raw, now = new Date()) {
  const d = createDefaultInput(now);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
  const num = (v, fb) => {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0) return Number(v);
    return fb;
  };
  const str = (v, fb, max) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fb);
  const out = { ...d };
  out.name = str(raw.name, d.name, 80);
  out.preset = str(raw.preset, "custom", 24);
  out.currency = CURRENCIES[raw.currency] ? raw.currency : d.currency;
  out.loanAmount = num(raw.loanAmount, d.loanAmount);
  out.annualRatePct = num(raw.annualRatePct, d.annualRatePct);
  out.tenureValue = num(raw.tenureValue, d.tenureValue);
  out.tenureUnit = raw.tenureUnit === "months" ? "months" : "years";
  out.startMonth = Math.round(num(raw.startMonth, d.startMonth));
  out.startYear = Math.round(num(raw.startYear, d.startYear));
  out.feeMode = raw.feeMode === "flat" ? "flat" : "percent";
  out.processingFee = num(raw.processingFee, d.processingFee);
  out.otherUpfrontFees = num(raw.otherUpfrontFees, d.otherUpfrontFees);
  out.extraMonthly = num(raw.extraMonthly, d.extraMonthly);
  out.recurringExtraAmount = num(raw.recurringExtraAmount, d.recurringExtraAmount);
  out.recurringExtraEvery = num(raw.recurringExtraEvery, d.recurringExtraEvery);
  out.recurringExtraUnit = raw.recurringExtraUnit === "months" ? "months" : "years";
  out.oneTimePrepayments = (Array.isArray(raw.oneTimePrepayments) ? raw.oneTimePrepayments : [])
    .slice(0, LIMITS.maxOneTime)
    .map((it, i) => ({
      id: str(it && it.id, `ot-${i + 1}`, 40),
      month: num(it && it.month, 12),
      amount: num(it && it.amount, 0),
    }));
  return out;
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export function validateLoanInput(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const errors = [];
  const add = (field, message, code = "range") => errors.push({ field, message, code });
  const d = createDefaultInput();
  const currency = CURRENCIES[src.currency] ? src.currency : d.currency;
  const cfg = CURRENCIES[currency];
  const decimals = cfg.decimals;
  const factor = 10 ** decimals;
  const fromMinor = (minor) => minor / factor;

  // Loan amount
  const loanRaw = readNum(src.loanAmount);
  let loanMinor = 0;
  if (!Number.isFinite(loanRaw)) add("loanAmount", "Loan amount is required and must be a number.", "required");
  else if (loanRaw <= 0) add("loanAmount", "Loan amount must be greater than zero.");
  else if (loanRaw > LIMITS.maxLoan) add("loanAmount", "Loan amount cannot exceed 1,000,000,000,000.");
  else {
    loanMinor = Math.round(loanRaw * factor);
    if (loanMinor < 1) add("loanAmount", `Loan amount must be at least ${formatMoney(1 / factor, currency)}.`);
  }

  // Annual rate
  const rateRaw = readNum(src.annualRatePct);
  if (!Number.isFinite(rateRaw)) add("annualRatePct", "Annual interest rate is required and must be a number.", "required");
  else if (rateRaw < 0) add("annualRatePct", "Annual interest rate cannot be negative.");
  else if (rateRaw > LIMITS.maxRatePct) add("annualRatePct", "Annual interest rate must be 100% or less.");

  // Tenure
  const unit = src.tenureUnit === "months" ? "months" : "years";
  const tenureRaw = readNum(src.tenureValue);
  let tenureMonths = 0;
  if (!Number.isFinite(tenureRaw)) add("tenureValue", "Loan tenure is required and must be a number.", "required");
  else if (tenureRaw <= 0) add("tenureValue", "Loan tenure must be greater than zero.");
  else if (unit === "months") {
    if (!Number.isInteger(tenureRaw)) add("tenureValue", "Loan tenure in months must be a whole number.");
    else if (tenureRaw > LIMITS.maxMonths) add("tenureValue", "Loan tenure cannot exceed 600 months (50 years).");
    else tenureMonths = tenureRaw;
  } else if (tenureRaw > LIMITS.maxMonths / 12) {
    add("tenureValue", "Loan tenure cannot exceed 50 years (600 months).");
  } else {
    tenureMonths = Math.round(tenureRaw * 12);
    if (tenureMonths < 1) add("tenureValue", "Loan tenure must be at least 1 month.");
    else if (tenureMonths > LIMITS.maxMonths) add("tenureValue", "Loan tenure cannot exceed 600 months (50 years).");
  }

  // Start date
  const startMonth = readNum(src.startMonth);
  if (!Number.isFinite(startMonth)) add("startMonth", "Start month is required.", "required");
  else if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) add("startMonth", "Start month must be between January (1) and December (12).");

  const startYear = readNum(src.startYear);
  if (!Number.isFinite(startYear)) add("startYear", "Start year is required and must be a number.", "required");
  else if (!Number.isInteger(startYear) || startYear < LIMITS.minYear || startYear > LIMITS.maxYear) add("startYear", `Start year must be a whole year between ${LIMITS.minYear} and ${LIMITS.maxYear}.`);

  // Processing fee
  const feeMode = src.feeMode === "flat" ? "flat" : "percent";
  const feeRaw = readNum(src.processingFee);
  let processingFeeMinor = 0;
  if (!Number.isFinite(feeRaw)) add("processingFee", "Processing fee is required and must be a number (enter 0 for none).", "required");
  else if (feeRaw < 0) add("processingFee", "Processing fee cannot be negative.");
  else if (feeMode === "percent") {
    if (feeRaw > LIMITS.maxFeePct) add("processingFee", "Processing fee cannot exceed 25% of the loan amount.");
    else if (loanMinor >= 1) processingFeeMinor = Math.round((loanMinor * feeRaw) / 100);
  } else if (feeRaw > LIMITS.maxLoan) add("processingFee", "Processing fee cannot exceed 1,000,000,000,000.");
  else {
    processingFeeMinor = Math.round(feeRaw * factor);
    if (loanMinor >= 1 && processingFeeMinor > loanMinor) add("processingFee", "Flat processing fee cannot exceed the loan amount.");
  }

  // Other upfront fees
  const otherRaw = readNum(src.otherUpfrontFees);
  let otherMinor = 0;
  if (!Number.isFinite(otherRaw)) add("otherUpfrontFees", "Other upfront fees must be a number (enter 0 for none).", "required");
  else if (otherRaw < 0) add("otherUpfrontFees", "Other upfront fees cannot be negative.");
  else if (otherRaw > LIMITS.maxAmount) add("otherUpfrontFees", "Other upfront fees cannot exceed 1,000,000,000,000.");
  else otherMinor = Math.round(otherRaw * factor);

  // Extra monthly
  const extraRaw = readNum(src.extraMonthly);
  let extraMonthlyMinor = 0;
  if (!Number.isFinite(extraRaw)) add("extraMonthly", "Extra monthly payment must be a number (enter 0 for none).", "required");
  else if (extraRaw < 0) add("extraMonthly", "Extra monthly payment cannot be negative.");
  else if (extraRaw > LIMITS.maxAmount) add("extraMonthly", "Extra monthly payment cannot exceed 1,000,000,000,000.");
  else extraMonthlyMinor = Math.round(extraRaw * factor);

  // Recurring lump sum
  const recAmtRaw = readNum(src.recurringExtraAmount);
  let recAmtMinor = 0;
  if (!Number.isFinite(recAmtRaw)) add("recurringExtraAmount", "Recurring lump sum must be a number (enter 0 for none).", "required");
  else if (recAmtRaw < 0) add("recurringExtraAmount", "Recurring lump sum cannot be negative.");
  else if (recAmtRaw > LIMITS.maxAmount) add("recurringExtraAmount", "Recurring lump sum cannot exceed 1,000,000,000,000.");
  else recAmtMinor = Math.round(recAmtRaw * factor);

  const recUnit = src.recurringExtraUnit === "months" ? "months" : "years";
  const recEveryRaw = readNum(src.recurringExtraEvery);
  let recurringEveryMonths = 0;
  let recurringExtraEvery = recEveryRaw;
  if (recAmtRaw > 0) {
    const maxEvery = recUnit === "years" ? 50 : LIMITS.maxMonths;
    if (!Number.isFinite(recEveryRaw) || !Number.isInteger(recEveryRaw) || recEveryRaw < 1 || recEveryRaw > maxEvery) {
      add(
        "recurringExtraEvery",
        recUnit === "years"
          ? "Recurring lump sum interval must be a whole number of years between 1 and 50."
          : "Recurring lump sum interval must be a whole number of months between 1 and 600."
      );
    } else {
      recurringEveryMonths = recEveryRaw * (recUnit === "years" ? 12 : 1);
    }
  } else if (Number.isFinite(recEveryRaw) && recEveryRaw >= 1) {
    recurringExtraEvery = recEveryRaw;
  } else {
    recurringExtraEvery = recUnit === "years" ? 1 : 12;
  }

  // One-time prepayments
  const rawOneTime = Array.isArray(src.oneTimePrepayments) ? src.oneTimePrepayments.slice(0, 60) : [];
  const oneTime = [];
  rawOneTime.forEach((item, idx) => {
    const it = item && typeof item === "object" ? item : {};
    const n = idx + 1;
    const monthRaw = readNum(it.month);
    const amtRaw = readNum(it.amount);
    let okRow = true;
    if (!Number.isFinite(monthRaw) || !Number.isInteger(monthRaw)) {
      add(`oneTime[${idx}].month`, `One-time prepayment #${n}: month must be a whole number.`);
      okRow = false;
    } else if (tenureMonths >= 1 && (monthRaw < 1 || monthRaw > tenureMonths)) {
      add(`oneTime[${idx}].month`, `One-time prepayment #${n}: month must be between 1 and ${tenureMonths}.`);
      okRow = false;
    } else if (monthRaw < 1 || monthRaw > LIMITS.maxMonths) {
      add(`oneTime[${idx}].month`, `One-time prepayment #${n}: month must be between 1 and ${LIMITS.maxMonths}.`);
      okRow = false;
    }
    if (!Number.isFinite(amtRaw)) {
      add(`oneTime[${idx}].amount`, `One-time prepayment #${n}: amount must be a number (enter 0 to skip).`, "required");
      okRow = false;
    } else if (amtRaw < 0) {
      add(`oneTime[${idx}].amount`, `One-time prepayment #${n}: amount cannot be negative.`);
      okRow = false;
    } else if (amtRaw > LIMITS.maxAmount) {
      add(`oneTime[${idx}].amount`, `One-time prepayment #${n}: amount cannot exceed 1,000,000,000,000.`);
      okRow = false;
    }
    if (okRow) {
      const amountMinor = Math.round(amtRaw * factor);
      oneTime.push({
        id: typeof it.id === "string" && it.id.trim() ? it.id.trim().slice(0, 40) : `ot-${n}`,
        month: monthRaw,
        amount: fromMinor(amountMinor),
        amountMinor,
      });
    }
  });

  if (errors.length) return { ok: false, errors };

  const input = {
    name: cleanName(src.name),
    preset: typeof src.preset === "string" ? src.preset.slice(0, 24) : "custom",
    currency,
    loanAmount: fromMinor(loanMinor),
    loanAmountMinor: loanMinor,
    annualRatePct: rateRaw,
    tenureUnit: unit,
    tenureValue: tenureRaw,
    tenureMonths,
    startMonth,
    startYear,
    feeMode,
    processingFee: feeRaw,
    processingFeeMinor,
    otherUpfrontFees: fromMinor(otherMinor),
    otherUpfrontFeesMinor: otherMinor,
    extraMonthly: fromMinor(extraMonthlyMinor),
    extraMonthlyMinor,
    recurringExtraAmount: fromMinor(recAmtMinor),
    recurringExtraAmountMinor: recAmtMinor,
    recurringExtraEvery,
    recurringExtraUnit: recUnit,
    recurringEveryMonths,
    oneTimePrepayments: oneTime,
  };
  return { ok: true, errors: [], input };
}

/* ------------------------------------------------------------------ */
/* Core amortization engine                                            */
/* ------------------------------------------------------------------ */

function runSchedule({ principalMinor, monthlyRate, months, emiMinor, extrasFn, startYear, startMonth, decimals }) {
  const factor = 10 ** decimals;
  const fromMinor = (v) => v / factor;
  const rows = [];
  const cappedExtras = [];
  let opening = principalMinor;
  let totalInterest = 0;
  let totalScheduled = 0;
  let totalExtra = 0;

  for (let m = 1; m <= months && opening > 0; m++) {
    const interest = monthlyRate === 0 ? 0 : Math.round(opening * monthlyRate);
    let payment;
    let principal;
    if (m === months) {
      principal = opening;
      payment = principal + interest;
    } else {
      payment = emiMinor;
      principal = payment - interest;
      if (principal <= 0) return { error: "never_payoff" };
      if (principal >= opening) {
        principal = opening;
        payment = principal + interest;
      }
    }
    const afterScheduled = opening - principal;
    const requested = Math.max(0, Math.round(Number(extrasFn(m)) || 0));
    const extra = Math.min(requested, afterScheduled);
    const unused = requested - extra;
    if (unused > 0) {
      cappedExtras.push({ month: m, requestedMinor: requested, appliedMinor: extra, unusedMinor: unused });
    }
    const closing = afterScheduled - extra;
    const totalPaid = payment + extra;
    const dt = addMonths(startYear, startMonth, m - 1);
    const isPayoff = closing === 0;
    const hasPrepayment = extra > 0;
    let note = "";
    if (isPayoff) note = hasPrepayment ? "Payoff — extra prepayment applied" : "Payoff — final payment adjusted";
    else if (hasPrepayment) note = "Extra prepayment";

    rows.push({
      month: m,
      year: dt.year,
      monthOfYear: dt.month,
      dateLabel: `${MONTH_SHORT[dt.month - 1]} ${dt.year}`,
      dateIso: `${dt.year}-${String(dt.month).padStart(2, "0")}`,
      opening: fromMinor(opening),
      payment: fromMinor(payment),
      interest: fromMinor(interest),
      principal: fromMinor(principal),
      extra: fromMinor(extra),
      extraRequested: fromMinor(requested),
      totalPaid: fromMinor(totalPaid),
      closing: fromMinor(closing),
      openingMinor: opening,
      paymentMinor: payment,
      interestMinor: interest,
      principalMinor: principal,
      extraMinor: extra,
      extraRequestedMinor: requested,
      totalPaidMinor: totalPaid,
      closingMinor: closing,
      isPayoff,
      hasPrepayment,
      extraCapped: unused > 0,
      note,
    });
    totalInterest += interest;
    totalScheduled += payment;
    totalExtra += extra;
    opening = closing;
  }
  return { rows, cappedExtras, totalInterest, totalScheduled, totalExtra, months: rows.length };
}

function groupYearly(rows, decimals) {
  const factor = 10 ** decimals;
  const fromMinor = (v) => v / factor;
  const groups = [];
  let cur = null;
  for (const row of rows) {
    if (!cur || cur.year !== row.year) {
      cur = {
        year: row.year,
        months: 0,
        openingMinor: row.openingMinor,
        principalMinor: 0,
        extraMinor: 0,
        interestMinor: 0,
        paymentMinor: 0,
        totalPaidMinor: 0,
        closingMinor: row.closingMinor,
        hasPrepayment: false,
        isPayoffYear: false,
        firstMonthLabel: row.dateLabel,
        lastMonthLabel: row.dateLabel,
      };
      groups.push(cur);
    }
    cur.months += 1;
    cur.principalMinor += row.principalMinor;
    cur.extraMinor += row.extraMinor;
    cur.interestMinor += row.interestMinor;
    cur.paymentMinor += row.paymentMinor;
    cur.totalPaidMinor += row.totalPaidMinor;
    cur.closingMinor = row.closingMinor;
    cur.lastMonthLabel = row.dateLabel;
    if (row.hasPrepayment) cur.hasPrepayment = true;
    if (row.isPayoff) cur.isPayoffYear = true;
  }
  return groups.map((g) => ({
    year: g.year,
    months: g.months,
    opening: fromMinor(g.openingMinor),
    principal: fromMinor(g.principalMinor),
    extra: fromMinor(g.extraMinor),
    interest: fromMinor(g.interestMinor),
    payment: fromMinor(g.paymentMinor),
    totalPaid: fromMinor(g.totalPaidMinor),
    closing: fromMinor(g.closingMinor),
    openingMinor: g.openingMinor,
    principalMinor: g.principalMinor,
    extraMinor: g.extraMinor,
    interestMinor: g.interestMinor,
    paymentMinor: g.paymentMinor,
    totalPaidMinor: g.totalPaidMinor,
    closingMinor: g.closingMinor,
    hasPrepayment: g.hasPrepayment,
    isPayoffYear: g.isPayoffYear,
    firstMonthLabel: g.firstMonthLabel,
    lastMonthLabel: g.lastMonthLabel,
  }));
}

export function calculateLoan(raw = {}) {
  const v = validateLoanInput(raw);
  if (!v.ok) return { ok: false, errors: v.errors };
  const input = v.input;
  const cfg = CURRENCIES[input.currency];
  const decimals = cfg.decimals;
  const factor = 10 ** decimals;
  const fromMinor = (m) => m / factor;

  const P = input.loanAmountMinor;
  const n = input.tenureMonths;
  const r = input.annualRatePct / 1200;

  // Exact reducing-balance EMI, rounded to the currency's minor unit.
  let emiExact;
  if (r === 0) emiExact = P / n;
  else emiExact = (P * r) / (1 - Math.pow(1 + r, -n));
  let emiMinor = Math.round(emiExact);
  if (emiMinor < 1) emiMinor = 1;

  // Guard: EMI must cover at least the first month's interest.
  if (r > 0) {
    const firstInterest = Math.round(P * r);
    if (emiMinor <= firstInterest) {
      return {
        ok: false,
        errors: [
          {
            field: "tenureValue",
            code: "never_payoff",
            message: `At ${input.annualRatePct}% over ${n} months, the monthly EMI of ${formatMoney(fromMinor(emiMinor), input.currency)} does not cover the first month's interest of ${formatMoney(fromMinor(firstInterest), input.currency)}, so this loan would never be repaid. Reduce the tenure or the interest rate.`,
          },
        ],
      };
    }
  }

  // Prepayment schedule map.
  const oneTimeMap = new Map();
  for (const p of input.oneTimePrepayments) {
    if (p.amountMinor > 0) oneTimeMap.set(p.month, (oneTimeMap.get(p.month) || 0) + p.amountMinor);
  }
  const extrasFn = (m) => {
    let e = input.extraMonthlyMinor;
    if (input.recurringExtraAmountMinor > 0 && input.recurringEveryMonths > 0 && m % input.recurringEveryMonths === 0) {
      e += input.recurringExtraAmountMinor;
    }
    e += oneTimeMap.get(m) || 0;
    return e;
  };

  const main = runSchedule({
    principalMinor: P,
    monthlyRate: r,
    months: n,
    emiMinor,
    extrasFn,
    startYear: input.startYear,
    startMonth: input.startMonth,
    decimals,
  });
  if (main.error === "never_payoff") {
    return {
      ok: false,
      errors: [
        {
          field: "tenureValue",
          code: "never_payoff",
          message: `At ${input.annualRatePct}% over ${n} months, the scheduled EMI does not cover monthly interest, so this loan would never be repaid. Reduce the tenure or the interest rate.`,
        },
      ],
    };
  }

  const base = runSchedule({
    principalMinor: P,
    monthlyRate: r,
    months: n,
    emiMinor,
    extrasFn: () => 0,
    startYear: input.startYear,
    startMonth: input.startMonth,
    decimals,
  });

  const rows = main.rows;
  const yearly = groupYearly(rows, decimals);
  const lastRow = rows[rows.length - 1];
  const baseLast = base.rows[base.rows.length - 1];

  const totalInterestMinor = main.totalInterest;
  const totalScheduledMinor = main.totalScheduled;
  const totalExtraMinor = main.totalExtra;
  const totalPaidMinor = totalScheduledMinor + totalExtraMinor;
  const processingFeeMinor = input.processingFeeMinor;
  const otherUpfrontFeesMinor = input.otherUpfrontFeesMinor;
  const upfrontFeesMinor = processingFeeMinor + otherUpfrontFeesMinor;
  const totalOutlayMinor = totalPaidMinor + upfrontFeesMinor;

  const baseTotalPaidMinor = base.totalScheduled + base.totalExtra;
  const baseTotalOutlayMinor = baseTotalPaidMinor + upfrontFeesMinor;

  const monthsSaved = Math.max(0, base.months - main.months);
  const interestSavedMinor = Math.max(0, base.totalInterest - totalInterestMinor);

  const baselineBalanceSeries = [fromMinor(P), ...base.rows.map((row) => row.closing)];
  const balanceSeries = [fromMinor(P), ...rows.map((row) => row.closing)];

  const totalPaid = fromMinor(totalPaidMinor);
  const interestSharePct = totalPaid > 0 ? (fromMinor(totalInterestMinor) / totalPaid) * 100 : 0;

  return {
    ok: true,
    input,
    currency: input.currency,
    decimals,
    loanAmount: fromMinor(P),
    loanAmountMinor: P,
    annualRatePct: input.annualRatePct,
    monthlyRatePct: input.annualRatePct / 12,
    tenureMonths: n,
    start: { year: input.startYear, month: input.startMonth },
    emi: fromMinor(emiMinor),
    emiMinor,
    firstInterest: r > 0 ? fromMinor(Math.round(P * r)) : 0,
    rows,
    yearly,
    cappedExtras: main.cappedExtras.map((c) => ({
      month: c.month,
      requested: fromMinor(c.requestedMinor),
      applied: fromMinor(c.appliedMinor),
      unused: fromMinor(c.unusedMinor),
    })),
    actualMonths: main.months,
    payoffDate: { year: lastRow.year, month: lastRow.monthOfYear },
    payoffLabel: lastRow.dateLabel,
    payoffIso: lastRow.dateIso,
    totalInterest: fromMinor(totalInterestMinor),
    totalInterestMinor,
    totalScheduled: fromMinor(totalScheduledMinor),
    totalScheduledMinor,
    totalExtra: fromMinor(totalExtraMinor),
    totalExtraMinor,
    totalPrincipal: fromMinor(P),
    totalPrincipalMinor: P,
    totalPaid,
    totalPaidMinor,
    processingFeeAmount: fromMinor(processingFeeMinor),
    processingFeeMinor,
    otherUpfrontFees: fromMinor(otherUpfrontFeesMinor),
    otherUpfrontFeesMinor,
    upfrontFees: fromMinor(upfrontFeesMinor),
    upfrontFeesMinor,
    totalOutlay: fromMinor(totalOutlayMinor),
    totalOutlayMinor,
    feeInclusiveCost: fromMinor(totalOutlayMinor),
    baseline: {
      months: base.months,
      payoffDate: { year: baseLast.year, month: baseLast.monthOfYear },
      payoffLabel: baseLast.dateLabel,
      payoffIso: baseLast.dateIso,
      totalInterest: fromMinor(base.totalInterest),
      totalInterestMinor: base.totalInterest,
      totalScheduledMinor: base.totalScheduled,
      totalExtraMinor: base.totalExtra,
      totalPaid: fromMinor(baseTotalPaidMinor),
      totalPaidMinor: baseTotalPaidMinor,
      totalOutlay: fromMinor(baseTotalOutlayMinor),
      totalOutlayMinor: baseTotalOutlayMinor,
    },
    monthsSaved,
    interestSaved: fromMinor(interestSavedMinor),
    interestSavedMinor,
    hasPrepayments: totalExtraMinor > 0,
    interestSharePct,
    baselineBalanceSeries,
    balanceSeries,
  };
}

/* ------------------------------------------------------------------ */
/* Comparison, summary, CSV, JSON                                      */
/* ------------------------------------------------------------------ */

export function buildComparisonRows(result) {
  const cur = result.input.currency;
  const m = (v) => formatMoney(v, cur);
  const base = result.baseline;
  const moneyRow = (key, label, baseVal, scenVal, costMetric) => {
    const delta = roundMoney(scenVal - baseVal, result.decimals);
    const kind = delta === 0 ? "neutral" : costMetric ? (delta < 0 ? "good" : "bad") : "neutral";
    const changeText = delta === 0 ? "—" : `${delta > 0 ? "+" : "−"}${m(Math.abs(delta))}`;
    return { key, label, baselineText: m(baseVal), scenarioText: m(scenVal), changeText, delta, kind };
  };
  const monthRow = (key, label, baseMonths, scenMonths) => {
    const delta = scenMonths - baseMonths;
    const kind = delta === 0 ? "neutral" : delta < 0 ? "good" : "bad";
    const changeText = delta === 0 ? "—" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} mo`;
    return { key, label, baselineText: `${baseMonths} mo`, scenarioText: `${scenMonths} mo`, changeText, delta, kind };
  };
  return [
    { key: "emi", label: "Monthly EMI", baselineText: m(result.emi), scenarioText: m(result.emi), changeText: "—", delta: 0, kind: "neutral" },
    monthRow("months", "Scheduled Payments", base.months, result.actualMonths),
    { key: "payoff", label: "Payoff Date", baselineText: base.payoffLabel, scenarioText: result.payoffLabel, changeText: result.monthsSaved > 0 ? `−${result.monthsSaved} mo` : "—", delta: result.actualMonths - base.months, kind: result.monthsSaved > 0 ? "good" : "neutral" },
    moneyRow("interest", "Total Interest", base.totalInterest, result.totalInterest, true),
    moneyRow("totalPI", "Total Principal + Interest", base.totalPaid, result.totalPaid, true),
    { key: "fees", label: "Upfront Fees", baselineText: m(result.upfrontFees), scenarioText: m(result.upfrontFees), changeText: "—", delta: 0, kind: "neutral" },
    moneyRow("outlay", "Total Outlay", base.totalOutlay, result.totalOutlay, true),
  ];
}

function prepaymentPlanLines(result) {
  const inp = result.input;
  const m = (v) => formatMoney(v, inp.currency);
  const lines = [];
  if (inp.extraMonthly > 0) lines.push(`Extra monthly payment: ${m(inp.extraMonthly)} every month`);
  if (inp.recurringExtraAmount > 0) {
    const every = inp.recurringExtraEvery;
    const unit = inp.recurringExtraUnit === "years" ? (every === 1 ? "year" : "years") : (every === 1 ? "month" : "months");
    lines.push(`Recurring lump sum: ${m(inp.recurringExtraAmount)} every ${every} ${unit}`);
  }
  inp.oneTimePrepayments.filter((p) => p.amount > 0).forEach((p) => {
    lines.push(`One-time prepayment: ${m(p.amount)} in month ${p.month}`);
  });
  return lines;
}

export function loanToSummaryText(result) {
  const r = result;
  const inp = r.input;
  const cur = inp.currency;
  const m = (v) => formatMoney(v, cur);
  const lines = [
    "ForgeDesk — Loan EMI, Prepayment & Amortization Summary",
    "=======================================================",
    `Scenario: ${inp.name}`,
    `Currency: ${cur}`,
    `Generated: ${new Date().toISOString().slice(0, 10)}`,
    "",
    "LOAN TERMS",
    "----------",
    `Loan Amount: ${m(r.loanAmount)}`,
    `Annual Interest Rate: ${inp.annualRatePct}% (monthly ${r.monthlyRatePct.toFixed(4)}%)`,
    `Original Tenure: ${r.tenureMonths} months (${formatDuration(r.tenureMonths)})`,
    `Loan Start: ${MONTH_NAMES[inp.startMonth - 1]} ${inp.startYear}`,
    `Monthly EMI: ${m(r.emi)}`,
    "",
    "UPFRONT FEES",
    "------------",
    `Processing Fee (${inp.feeMode === "percent" ? `${inp.processingFee}%` : "flat"}): ${m(r.processingFeeAmount)}`,
    `Other Upfront Fees: ${m(r.otherUpfrontFees)}`,
    `Total Upfront Fees: ${m(r.upfrontFees)}`,
    "",
    "RESULT WITH PREPAYMENTS",
    "-----------------------",
    `Payoff Date: ${r.payoffLabel} (${r.actualMonths} payments, ${formatDuration(r.actualMonths)})`,
    `Total Interest: ${m(r.totalInterest)}`,
    `Total Principal + Interest: ${m(r.totalPaid)}`,
    `Total Outlay (incl. upfront fees): ${m(r.totalOutlay)}`,
    `Months Saved vs Baseline: ${r.monthsSaved} (${formatDuration(r.monthsSaved)})`,
    `Interest Saved vs Baseline: ${m(r.interestSaved)}`,
    "",
    "PREPAYMENT PLAN",
    "---------------",
    ...(prepaymentPlanLines(r).length ? prepaymentPlanLines(r) : ["None — baseline schedule only."]),
    "",
    "BASELINE VS PREPAYMENT",
    "----------------------",
    ...buildComparisonRows(r).map((row) => `${row.label}: ${row.baselineText} → ${row.scenarioText} (${row.changeText})`),
    "",
    "YEARLY SUMMARY",
    "--------------",
    "Year | Principal | Extra | Interest | Total Paid | Closing Balance",
    ...r.yearly.map((y) => `${y.year} | ${m(y.principal)} | ${m(y.extra)} | ${m(y.interest)} | ${m(y.totalPaid)} | ${m(y.closing)}`),
    "",
    `Fee-inclusive cost note: ${FEE_NOTE}`,
  ];
  return lines.join("\n") + "\n";
}

export function loanToCsv(result) {
  const r = result;
  const cur = r.input.currency;
  const d = r.decimals;
  const factor = 10 ** d;
  const f = (minor) => (minor / factor).toFixed(d);
  const header = [
    "Month", "Payment Date", "Year",
    `Opening Balance (${cur})`, `Scheduled Payment (${cur})`, `Interest (${cur})`, `Principal (${cur})`,
    `Extra Prepayment (${cur})`, `Total Paid (${cur})`, `Closing Balance (${cur})`, "Note",
  ];
  const lines = [header.map(csvEscape).join(",")];
  for (const row of r.rows) {
    lines.push([
      row.month, row.dateIso, row.year,
      f(row.openingMinor), f(row.paymentMinor), f(row.interestMinor), f(row.principalMinor),
      f(row.extraMinor), f(row.totalPaidMinor), f(row.closingMinor), row.note,
    ].map(csvEscape).join(","));
  }
  lines.push([
    "Total", "", "",
    "", f(r.totalScheduledMinor), f(r.totalInterestMinor), f(r.totalPrincipalMinor),
    f(r.totalExtraMinor), f(r.totalPaidMinor), "",
    `Upfront fees: ${f(r.upfrontFeesMinor)} ${cur}; Total outlay: ${f(r.totalOutlayMinor)} ${cur}`,
  ].map(csvEscape).join(","));
  return lines.join("\r\n") + "\r\n";
}

export function loanToJsonExport(result) {
  const r = result;
  const inp = r.input;
  return {
    generator: "ForgeDesk Loan EMI, Prepayment & Amortization Studio",
    version: 1,
    exportedAt: new Date().toISOString(),
    scenarioName: inp.name,
    currency: inp.currency,
    inputs: {
      loanAmount: r.loanAmount,
      annualRatePct: inp.annualRatePct,
      tenureMonths: r.tenureMonths,
      tenureValue: inp.tenureValue,
      tenureUnit: inp.tenureUnit,
      startMonth: inp.startMonth,
      startYear: inp.startYear,
      processingFeeMode: inp.feeMode,
      processingFee: inp.processingFee,
      processingFeeAmount: r.processingFeeAmount,
      otherUpfrontFees: r.otherUpfrontFees,
      extraMonthly: inp.extraMonthly,
      recurringLumpSum: {
        amount: inp.recurringExtraAmount,
        every: inp.recurringExtraEvery,
        unit: inp.recurringExtraUnit,
        intervalMonths: inp.recurringEveryMonths,
      },
      oneTimePrepayments: inp.oneTimePrepayments.filter((p) => p.amount > 0).map((p) => ({ month: p.month, amount: p.amount })),
    },
    summary: {
      monthlyEmi: r.emi,
      payoffDate: r.payoffLabel,
      payoffIso: r.payoffIso,
      actualMonths: r.actualMonths,
      totalInterest: r.totalInterest,
      totalPrincipalPlusInterest: r.totalPaid,
      upfrontFees: r.upfrontFees,
      totalOutlay: r.totalOutlay,
      interestSaved: r.interestSaved,
      monthsSaved: r.monthsSaved,
      feeInclusiveNote: FEE_NOTE,
    },
    comparison: buildComparisonRows(r).map((row) => ({ metric: row.label, baseline: row.baselineText, withPrepayments: row.scenarioText, change: row.changeText })),
    baseline: {
      months: r.baseline.months,
      payoffDate: r.baseline.payoffLabel,
      totalInterest: r.baseline.totalInterest,
      totalPrincipalPlusInterest: r.baseline.totalPaid,
      totalOutlay: r.baseline.totalOutlay,
    },
    yearlySummary: r.yearly.map((y) => ({
      year: y.year,
      months: y.months,
      openingBalance: y.opening,
      principal: y.principal,
      extraPrepayment: y.extra,
      interest: y.interest,
      totalPaid: y.totalPaid,
      closingBalance: y.closing,
      hasPrepayment: y.hasPrepayment,
      isPayoffYear: y.isPayoffYear,
    })),
    schedule: r.rows.map((row) => ({
      month: row.month,
      date: row.dateIso,
      openingBalance: row.opening,
      scheduledPayment: row.payment,
      interest: row.interest,
      principal: row.principal,
      extraPrepayment: row.extra,
      totalPaid: row.totalPaid,
      closingBalance: row.closing,
      event: row.note,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* SVG charts                                                          */
/* ------------------------------------------------------------------ */

function pickMonthStep(maxMonths, maxTicks) {
  const candidates = [1, 2, 3, 6, 12, 24, 36, 60, 120, 180, 240, 300];
  for (const c of candidates) {
    if (Math.floor(maxMonths / c) + 1 <= maxTicks) return c;
  }
  return 600;
}

function niceCeil(value) {
  const v = Number(value);
  if (!Number.isFinite(v) || v <= 0) return 1;
  const exp = Math.floor(Math.log10(v));
  const base = 10 ** exp;
  const f = v / base;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const pick = steps.find((s) => f <= s + 1e-9) || 10;
  return pick * base;
}

export function buildDonutSvg(result) {
  const cur = result.input.currency;
  const principal = result.loanAmount;
  const interest = result.totalInterest;
  const total = principal + interest;
  const safeTotal = total > 0 ? total : 1;
  const interestPct = total > 0 ? (interest / total) * 100 : 0;
  const principalPct = 100 - interestPct;
  const CX = 110;
  const CY = 86;
  const R = 58;
  const SW = 24;
  const C = 2 * Math.PI * R;
  const pLen = (principal / safeTotal) * C;
  const iLen = (interest / safeTotal) * C;
  const gap = interest > 0 && principal > 0 ? 2.6 : 0;
  const pDraw = Math.max(0, pLen - gap);
  const iDraw = Math.max(0, iLen - gap);
  const pTitle = `Principal: ${formatMoney(principal, cur)} (${principalPct.toFixed(1)}%)`;
  const iTitle = `Interest: ${formatMoney(interest, cur)} (${interestPct.toFixed(1)}%)`;
  const aria = `Donut chart: principal ${formatMoney(principal, cur)} versus interest ${formatMoney(interest, cur)} over ${formatDuration(result.actualMonths)} of payments. Interest is ${interestPct.toFixed(1)} percent of the total.`;
  const segs = [];
  segs.push(
    `<circle class="le-donut-seg" data-slice="principal" cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--accent-solid)" stroke-width="${SW}" stroke-dasharray="${pDraw.toFixed(2)} ${(C - pDraw).toFixed(2)}" stroke-dashoffset="0" transform="rotate(-90 ${CX} ${CY})"><title>${escapeXml(pTitle)}</title></circle>`
  );
  if (iDraw > 0) {
    segs.push(
      `<circle class="le-donut-seg" data-slice="interest" cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--warning)" stroke-width="${SW}" stroke-dasharray="${iDraw.toFixed(2)} ${(C - iDraw).toFixed(2)}" stroke-dashoffset="${(-pLen).toFixed(2)}" transform="rotate(-90 ${CX} ${CY})"><title>${escapeXml(iTitle)}</title></circle>`
    );
  }
  return `<svg class="le-chart-svg le-donut-svg" viewBox="0 0 220 172" role="img" aria-label="${escapeXml(aria)}">
    <title>${escapeXml(aria)}</title>
    <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="currentColor" stroke-opacity="0.08" stroke-width="${SW}" />
    ${segs.join("")}
    <text x="${CX}" y="${CY - 5}" text-anchor="middle" font-size="23" font-weight="700" fill="currentColor" font-family="Inter, Segoe UI, sans-serif">${interestPct.toFixed(1)}%</text>
    <text x="${CX}" y="${CY + 12}" text-anchor="middle" font-size="10" fill="currentColor" opacity="0.66" font-family="Inter, Segoe UI, sans-serif">interest share</text>
    <text x="${CX}" y="${CY + 28}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="0.6" font-family="JetBrains Mono, ui-monospace, monospace">of ${escapeXml(formatCompactMoney(total, cur))}</text>
  </svg>`;
}

export function buildBalanceChartSvg(result, opts = {}) {
  const compact = opts.compact === undefined ? false : Boolean(opts.compact);
  const W = Number(opts.width) > 200 ? Number(opts.width) : compact ? 380 : 560;
  const H = Number(opts.height) > 160 ? Number(opts.height) : compact ? 232 : 248;
  const padL = compact ? 46 : 58;
  const padR = compact ? 12 : 16;
  const padT = 18;
  const padB = compact ? 30 : 32;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const cur = result.input.currency;
  const maxMonths = Math.max(1, result.baseline.months);
  const maxBal = Math.max(result.loanAmount, 1e-9);
  const xFor = (m) => padL + (Math.min(maxMonths, Math.max(0, m)) / maxMonths) * plotW;
  const yFor = (b) => padT + plotH - (Math.min(maxBal, Math.max(0, b)) / maxBal) * plotH;
  const fs = compact ? 9.5 : 10.5;

  const grid = [];
  for (let i = 0; i <= 4; i++) {
    const val = (maxBal * i) / 4;
    const yy = yFor(val);
    grid.push(`<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}" stroke="currentColor" stroke-opacity="${i === 0 ? 0.28 : 0.1}" stroke-dasharray="${i === 0 ? "none" : "3 3"}" />`);
    grid.push(`<text x="${padL - 6}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" fill="currentColor" opacity="0.66" font-size="${fs}" font-family="JetBrains Mono, ui-monospace, monospace">${escapeXml(formatCompactMoney(val, cur))}</text>`);
  }

  const maxTicks = Math.max(3, Math.floor(W / 78));
  const step = pickMonthStep(maxMonths, maxTicks);
  const xTicks = [];
  for (let m = 0; m <= maxMonths; m += step) {
    const dt = addMonths(result.input.startYear, result.input.startMonth, m);
    const xx = xFor(m);
    const anchor = m === 0 ? "start" : xFor(maxMonths) - xx < 26 ? "end" : "middle";
    const label = compact ? `${MONTH_SHORT[dt.month - 1]} '${String(dt.year).slice(2)}` : `${MONTH_SHORT[dt.month - 1]} ${dt.year}`;
    xTicks.push(`<text x="${xx.toFixed(1)}" y="${H - 10}" text-anchor="${anchor}" fill="currentColor" opacity="0.66" font-size="${fs}" font-family="JetBrains Mono, ui-monospace, monospace">${escapeXml(label)}</text>`);
  }

  const baseSeries = result.baselineBalanceSeries;
  const prepSeries = result.balanceSeries;
  const linePath = (series) => series.map((b, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(b).toFixed(1)}`).join(" ");
  const basePath = linePath(baseSeries);
  const prepPath = linePath(prepSeries);
  const prepArea = `${prepPath} L${xFor(prepSeries.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} L${padL},${(padT + plotH).toFixed(1)} Z`;
  const payoffX = xFor(result.actualMonths);
  const hasSavings = result.actualMonths < maxMonths;
  const payoffLabel = hasSavings ? `Payoff ${result.payoffLabel}` : `Paid off ${result.payoffLabel}`;
  const anchorEnd = payoffX > W - padR - 74;
  const labelAnchor = anchorEnd ? "end" : "middle";
  const labelX = anchorEnd ? payoffX - 6 : payoffX;
  const payoffMark = `<line x1="${payoffX.toFixed(1)}" y1="${padT}" x2="${payoffX.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" stroke="var(--success)" stroke-width="1.4" stroke-dasharray="3 3" opacity="0.9" />
    <circle cx="${payoffX.toFixed(1)}" cy="${yFor(0).toFixed(1)}" r="5" fill="var(--success)" stroke="var(--surface)" stroke-width="2"><title>${escapeXml(`Paid off ${result.payoffLabel} after ${result.actualMonths} payments`)}</title></circle>
    <text x="${labelX.toFixed(1)}" y="${(padT + 9).toFixed(1)}" text-anchor="${labelAnchor}" fill="var(--success)" font-size="${fs}" font-weight="700" font-family="Inter, Segoe UI, sans-serif">${escapeXml(payoffLabel)}</text>`;

  const cross = `<line class="le-cross-line" x1="${padL}" y1="${padT}" x2="${padL}" y2="${(padT + plotH).toFixed(1)}" stroke="currentColor" stroke-opacity="0.4" stroke-width="1" stroke-dasharray="3 3" visibility="hidden" />
    <circle class="le-cross-dot le-cross-base" cx="${padL}" cy="${(padT + plotH).toFixed(1)}" r="4" fill="var(--text-muted)" stroke="var(--surface)" stroke-width="1.5" visibility="hidden" />
    <circle class="le-cross-dot le-cross-prep" cx="${padL}" cy="${(padT + plotH).toFixed(1)}" r="4.5" fill="var(--accent-solid)" stroke="var(--surface)" stroke-width="1.5" visibility="hidden" />`;

  const aria = `Balance over time chart: baseline balance reaches zero in ${result.baseline.months} months (${result.baseline.payoffLabel}); with prepayments the loan is paid off in ${result.actualMonths} months (${result.payoffLabel}), saving ${formatMoney(result.interestSaved, cur)} in interest.`;

  return `<svg class="le-chart-svg le-balance-svg" viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${escapeXml(aria)}" data-le-balance="1" data-w="${W}" data-h="${H}" data-padl="${padL}" data-plotw="${plotW.toFixed(2)}" data-padt="${padT}" data-ploth="${plotH}" data-maxmonths="${maxMonths}" data-maxbal="${maxBal}">
    <title>${escapeXml(aria)}</title>
    ${grid.join("")}
    ${xTicks.join("")}
    <path d="${prepArea}" fill="var(--accent-solid)" fill-opacity="0.1" />
    <path d="${basePath}" fill="none" stroke="currentColor" stroke-opacity="0.48" stroke-width="1.8" stroke-dasharray="5 4" stroke-linejoin="round" />
    <path d="${prepPath}" fill="none" stroke="var(--accent-solid)" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />
    ${payoffMark}
    ${cross}
  </svg>`;
}

export function buildYearlyBarsSvg(result, opts = {}) {
  const compact = opts.compact === undefined ? false : Boolean(opts.compact);
  const W = Number(opts.width) > 200 ? Number(opts.width) : compact ? 380 : 560;
  const H = Number(opts.height) > 160 ? Number(opts.height) : compact ? 232 : 248;
  const padL = compact ? 46 : 58;
  const padR = compact ? 10 : 14;
  const padT = 16;
  const padB = compact ? 30 : 32;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const cur = result.input.currency;
  const factor = 10 ** result.decimals;
  const years = result.yearly;
  const n = Math.max(1, years.length);
  const hasExtra = years.some((y) => y.extraMinor > 0);
  const maxTotal = Math.max(1, ...years.map((y) => y.totalPaidMinor / factor));
  const niceMax = niceCeil(maxTotal * 1.04);
  const yFor = (minor) => padT + plotH - (minor / factor / niceMax) * plotH;
  const fs = compact ? 9.5 : 10.5;

  const grid = [];
  for (let i = 0; i <= 4; i++) {
    const val = (niceMax * i) / 4;
    const yy = padT + plotH - (i / 4) * plotH;
    grid.push(`<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}" stroke="currentColor" stroke-opacity="${i === 0 ? 0.28 : 0.1}" stroke-dasharray="${i === 0 ? "none" : "3 3"}" />`);
    grid.push(`<text x="${padL - 6}" y="${(yy + 3.5).toFixed(1)}" text-anchor="end" fill="currentColor" opacity="0.66" font-size="${fs}" font-family="JetBrains Mono, ui-monospace, monospace">${escapeXml(formatCompactMoney(val, cur))}</text>`);
  }

  const slot = plotW / n;
  const barW = Math.max(1.6, Math.min(compact ? 18 : 26, slot * 0.62));
  const maxLabels = Math.max(3, Math.floor(W / 72));
  const labelEvery = Math.max(1, Math.ceil(n / maxLabels));
  const labelIdx = new Set();
  for (let i = 0; i < n; i += labelEvery) labelIdx.add(i);
  const lastLabeled = Math.max(...labelIdx);
  if (n - 1 - lastLabeled >= Math.max(1, Math.ceil(labelEvery * 0.6))) labelIdx.add(n - 1);

  const bars = [];
  const labels = [];
  years.forEach((y, i) => {
    const slotX = padL + i * slot;
    const x = slotX + (slot - barW) / 2;
    const segs = [];
    let acc = 0;
    const pushSeg = (cls, valMinor, color) => {
      if (valMinor <= 0) return;
      const yBot = yFor(acc);
      const yTop = yFor(acc + valMinor);
      const rawH = Math.max(0.9, yBot - yTop);
      const inset = rawH > 2.4 ? 0.6 : 0;
      segs.push(`<rect class="${cls}" x="${x.toFixed(2)}" y="${(yTop + inset).toFixed(2)}" width="${barW.toFixed(2)}" height="${Math.max(0.8, rawH - inset * 2).toFixed(2)}" fill="${color}" />`);
      acc += valMinor;
    };
    pushSeg("le-seg-principal", y.principalMinor, "var(--accent-solid)");
    if (hasExtra) pushSeg("le-seg-extra", y.extraMinor, "var(--success)");
    pushSeg("le-seg-interest", y.interestMinor, "var(--warning)");
    const tip = `${y.year}: Principal ${formatMoney(y.principal, cur)} · Extra ${formatMoney(y.extra, cur)} · Interest ${formatMoney(y.interest, cur)} · Total paid ${formatMoney(y.totalPaid, cur)} · Closing ${formatMoney(y.closing, cur)}`;
    bars.push(`<g class="le-bar-group" data-year="${y.year}"><title>${escapeXml(tip)}</title>${segs.join("")}<rect class="le-bar-hit" x="${slotX.toFixed(2)}" y="${padT}" width="${slot.toFixed(2)}" height="${plotH}" fill="transparent" /></g>`);
    if (labelIdx.has(i)) {
      labels.push(`<text x="${(slotX + slot / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="currentColor" opacity="0.66" font-size="${fs}" font-family="JetBrains Mono, ui-monospace, monospace">${y.year}</text>`);
    }
  });

  const aria = `Yearly stacked bar chart from ${years[0]?.year ?? ""} to ${years[years.length - 1]?.year ?? ""}: principal ${formatMoney(result.loanAmount, cur)}, extra prepayments ${formatMoney(result.totalExtra, cur)}, and interest ${formatMoney(result.totalInterest, cur)}.`;
  return `<svg class="le-chart-svg le-yearly-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(aria)}" data-le-yearly="1">
    <title>${escapeXml(aria)}</title>
    ${grid.join("")}
    ${labels.join("")}
    ${bars.join("")}
  </svg>`;
}

/* ------------------------------------------------------------------ */
/* Real paginated PDF 1.4 binary report                                */
/* ------------------------------------------------------------------ */

const PDF_W = 595.28;
const PDF_H = 841.89;

function pdfEscape(value) {
  const map = {
    "₹": "INR ", "€": "EUR ", "£": "GBP ", "¥": "JPY ", "—": "-", "–": "-", "−": "-",
    "•": "*", "“": '"', "”": '"', "‘": "'", "’": "'", "×": "x", "≤": "<=", "≥": ">=",
    "→": "->", "…": "...", "\u00a0": " ", "·": "-", "\t": " ", "<": "[", ">": "]",
  };
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[^\x20-\x7E]|[<>]/g, (ch) => map[ch] || "?")
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function wrapText(text, maxChars) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export function buildLoanPdfBytes(result) {
  const r = result;
  const inp = r.input;
  const cur = inp.currency;
  const money = (v) => formatMoneyPdf(v, cur);
  const today = new Date().toISOString().slice(0, 10);

  const ACCENT = [0.114, 0.306, 0.847];
  const INK = [0.035, 0.035, 0.043];
  const MUTED = [0.36, 0.36, 0.4];
  const BORDER = [0.87, 0.87, 0.89];
  const SUBTLE = [0.957, 0.957, 0.961];
  const SUCCESS = [0.024, 0.373, 0.275];

  const M = 42;
  const W = PDF_W;
  const CW = W - M * 2;
  const pages = [];
  let ops = [];

  const newPage = () => {
    ops = [];
    pages.push(ops);
  };
  const rgb = (c) => c.map((v) => v.toFixed(3)).join(" ");
  const text = (str, x, y, size = 9, font = "F1", color = INK, align = "left") => {
    const raw = String(str ?? "");
    const safe = pdfEscape(raw);
    const k = font === "F3" ? 0.6 : font === "F2" ? 0.56 : 0.52;
    let drawX = x;
    if (align === "right") drawX = x - raw.length * size * k;
    else if (align === "center") drawX = x - (raw.length * size * k) / 2;
    ops.push(`BT /${font} ${size} Tf ${rgb(color)} rg 1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm (${safe}) Tj ET`);
  };
  const rect = (x, y, w, h, fill = null, stroke = null, lw = 0.6) => {
    ops.push("q", `${lw} w`);
    if (fill) ops.push(`${rgb(fill)} rg`);
    if (stroke) ops.push(`${rgb(stroke)} RG`);
    ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill && stroke ? "B" : fill ? "f" : "S"}`, "Q");
  };
  const line = (x1, y1, x2, y2, stroke = BORDER, lw = 0.6) => {
    ops.push(`q ${lw} w ${rgb(stroke)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
  };

  /* ---------------- Page 1: Executive summary ---------------- */
  newPage();
  rect(0, PDF_H - 8, W, 8, ACCENT, null);
  text("ForgeDesk Loan Studio", M, PDF_H - 48, 15, "F2", INK);
  text("Loan EMI, Prepayment & Amortization Report", M, PDF_H - 61, 8.5, "F1", MUTED);
  text("LOAN REPORT", W - M, PDF_H - 48, 17, "F2", ACCENT, "right");
  text(`Generated ${today}`, W - M, PDF_H - 61, 8.5, "F1", MUTED, "right");
  line(M, PDF_H - 70, W - M, PDF_H - 70, BORDER, 0.6);

  let y = PDF_H - 90;
  text(inp.name, M, y, 12, "F2", INK);
  y -= 14;
  text(
    `Currency ${cur}  |  Start ${MONTH_SHORT[inp.startMonth - 1]} ${inp.startYear}  |  ${r.tenureMonths} months (${formatDuration(r.tenureMonths)})  |  ${inp.annualRatePct}% p.a.`,
    M, y, 8.8, "F1", MUTED
  );
  y -= 16;

  // KPI cards (3 x 2)
  const kpis = [
    ["MONTHLY EMI", money(r.emi), ACCENT],
    ["TOTAL INTEREST", money(r.totalInterest), INK],
    ["TOTAL OUTLAY (INCL. FEES)", money(r.totalOutlay), INK],
    ["PAYOFF DATE", `${r.payoffLabel} (${r.actualMonths} mo)`, INK],
    ["MONTHS SAVED VS BASELINE", r.monthsSaved > 0 ? `${r.monthsSaved} mo (${formatDuration(r.monthsSaved)})` : "None", r.monthsSaved > 0 ? SUCCESS : INK],
    ["INTEREST SAVED VS BASELINE", r.interestSaved > 0 ? money(r.interestSaved) : money(0), r.interestSaved > 0 ? SUCCESS : INK],
  ];
  const cardW = (CW - 16) / 3;
  const cardH = 44;
  kpis.forEach((k, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = M + col * (cardW + 8);
    const cy = y - row * (cardH + 8) - cardH;
    rect(x, cy, cardW, cardH, SUBTLE, BORDER, 0.5);
    text(k[0], x + 9, cy + cardH - 13, 6.4, "F2", MUTED);
    text(k[1], x + 9, cy + 13, 11.5, "F2", k[2]);
  });
  y -= 2 * (cardH + 8) + 8;

  const sectionTitle = (title) => {
    text(title, M, y, 7.6, "F2", ACCENT);
    y -= 5;
    line(M, y, W - M, y, BORDER, 0.5);
    y -= 13;
  };

  sectionTitle("LOAN INPUTS & ASSUMPTIONS");
  const colW = (CW - 22) / 2;
  const rightX = M + colW + 22;
  const kv = (label, value, x, yy, bold = false) => {
    text(label, x, yy, 8.5, "F1", MUTED);
    text(value, x + colW, yy, 8.5, bold ? "F2" : "F1", INK, "right");
  };
  const activeOneTime = inp.oneTimePrepayments.filter((p) => p.amount > 0);
  const oneTimeTotal = activeOneTime.reduce((s, p) => s + p.amountMinor, 0) / 10 ** r.decimals;
  const leftRows = [
    ["Loan Amount", money(r.loanAmount)],
    ["Annual Interest Rate", `${inp.annualRatePct}% p.a.`],
    ["Monthly Rate", `${r.monthlyRatePct.toFixed(4)}%`],
    ["Loan Tenure", `${r.tenureMonths} months (${formatDuration(r.tenureMonths)})`],
    ["Loan Start", `${MONTH_NAMES[inp.startMonth - 1]} ${inp.startYear}`],
    ["Payoff Date", `${r.payoffLabel} (${r.actualMonths} payments)`],
  ];
  const rightRows = [
    ["Processing Fee", `${inp.feeMode === "percent" ? `${inp.processingFee}%` : "Flat"} - ${money(r.processingFeeAmount)}`],
    ["Other Upfront Fees", money(r.otherUpfrontFees)],
    ["Total Upfront Fees", money(r.upfrontFees)],
    ["Extra Monthly Payment", money(inp.extraMonthly)],
    ["Recurring Lump Sum", inp.recurringExtraAmount > 0 ? `${money(inp.recurringExtraAmount)} every ${inp.recurringExtraEvery} ${inp.recurringExtraUnit === "years" ? (inp.recurringExtraEvery === 1 ? "year" : "years") : (inp.recurringExtraEvery === 1 ? "month" : "months")}` : "None"],
    ["One-Time Prepayments", activeOneTime.length ? `${activeOneTime.length} scheduled - ${money(oneTimeTotal)}` : "None"],
  ];
  leftRows.forEach((row, i) => kv(row[0], row[1], M, y - i * 13));
  rightRows.forEach((row, i) => kv(row[0], row[1], rightX, y - i * 13, i === 2));
  y -= 6 * 13 + 8;

  sectionTitle("BASELINE VS PREPAYMENT");
  const cmp = buildComparisonRows(r);
  const cMetricX = M + 8;
  const cBaseX = M + 262;
  const cScenX = M + 412;
  const cChangeX = W - M - 8;
  rect(M, y - 5, CW, 18, SUBTLE, BORDER, 0.4);
  text("METRIC", cMetricX, y, 6.6, "F2", MUTED);
  text("BASELINE", cBaseX, y, 6.6, "F2", MUTED, "right");
  text("WITH PREPAYMENTS", cScenX, y, 6.6, "F2", MUTED, "right");
  text("CHANGE", cChangeX, y, 6.6, "F2", MUTED, "right");
  y -= 18;
  cmp.forEach((row, i) => {
    if (i % 2 === 1) rect(M, y - 4.5, CW, 14.5, SUBTLE, null);
    text(row.label, cMetricX, y, 8.3, "F1", INK);
    text(row.baselineText, cBaseX, y, 8.3, "F3", MUTED, "right");
    text(row.scenarioText, cScenX, y, 8.3, "F3", INK, "right");
    text(row.changeText, cChangeX, y, 8.3, "F3", row.kind === "good" ? SUCCESS : MUTED, "right");
    y -= 14.5;
  });
  y -= 10;

  const planLines = prepaymentPlanLines(r);
  sectionTitle("PREPAYMENT PLAN");
  if (!planLines.length) {
    text("None - baseline schedule only. Add extra monthly, recurring or one-time prepayments to see savings.", M, y, 8.3, "F1", MUTED);
    y -= 13;
  } else {
    const shown = planLines.slice(0, 8);
    shown.forEach((ln) => {
      text(`- ${ln}`, M, y, 8.3, "F1", INK);
      y -= 12.5;
    });
    if (planLines.length > 8) {
      text(`... and ${planLines.length - 8} more prepayments (see full schedule).`, M, y, 8.3, "F1", MUTED);
      y -= 12.5;
    }
  }
  y -= 6;

  // Fee-inclusive cost note box
  const noteLines = wrapText(`FEE-INCLUSIVE COST NOTE: ${FEE_NOTE}`, 102);
  const noteH = noteLines.length * 10.5 + 18;
  if (y - noteH < 62) {
    newPage();
    y = PDF_H - M;
  }
  rect(M, y - noteH + 8, CW, noteH, SUBTLE, BORDER, 0.4);
  noteLines.forEach((ln, i) => {
    text(ln, M + 9, y - 2 - i * 10.5, 7.6, i === 0 ? "F2" : "F1", i === 0 ? ACCENT : MUTED);
  });

  /* ---------------- Yearly summary table ---------------- */
  const yCols = [
    { key: "year", label: "YEAR", x: M + 8, align: "left", font: "F2" },
    { key: "months", label: "MO", x: M + 58, align: "right", font: "F3" },
    { key: "opening", label: "OPENING", x: M + 134, align: "right", font: "F3" },
    { key: "principal", label: "PRINCIPAL", x: M + 208, align: "right", font: "F3" },
    { key: "extra", label: "EXTRA", x: M + 280, align: "right", font: "F3" },
    { key: "interest", label: "INTEREST", x: M + 354, align: "right", font: "F3" },
    { key: "totalPaid", label: "TOTAL PAID", x: M + 430, align: "right", font: "F3" },
    { key: "closing", label: "CLOSING", x: W - M - 8, align: "right", font: "F3" },
  ];
  const drawYearlyHeader = () => {
    rect(M, y - 5, CW, 17, SUBTLE, BORDER, 0.4);
    yCols.forEach((c) => text(c.label, c.x, y, 6.3, "F2", MUTED, c.align === "right" ? "right" : "left"));
    y -= 17;
  };
  const startYearlyPage = (continued) => {
    newPage();
    y = PDF_H - M;
    text(continued ? "YEARLY SUMMARY (CONTINUED)" : "YEARLY SUMMARY", M, y, 10, "F2", ACCENT);
    y -= 8;
    line(M, y, W - M, y, BORDER, 0.5);
    y -= 15;
    drawYearlyHeader();
  };
  startYearlyPage(false);
  r.yearly.forEach((yr) => {
    if (y - 15 < 60) startYearlyPage(true);
    text(String(yr.year), yCols[0].x, y, 7.6, "F2", INK);
    text(String(yr.months), yCols[1].x, y, 7.2, "F3", MUTED, "right");
    text(money(yr.opening), yCols[2].x, y, 7.2, "F3", INK, "right");
    text(money(yr.principal), yCols[3].x, y, 7.2, "F3", INK, "right");
    text(money(yr.extra), yCols[4].x, y, 7.2, "F3", yr.extra > 0 ? SUCCESS : INK, "right");
    text(money(yr.interest), yCols[5].x, y, 7.2, "F3", INK, "right");
    text(money(yr.totalPaid), yCols[6].x, y, 7.2, "F3", INK, "right");
    text(money(yr.closing), yCols[7].x, y, 7.2, "F3", INK, "right");
    y -= 14.5;
  });
  if (y - 18 < 60) startYearlyPage(true);
  line(M, y + 6, W - M, y + 6, BORDER, 0.5);
  text("TOTAL", yCols[0].x, y - 4, 7.6, "F2", INK);
  text(String(r.actualMonths), yCols[1].x, y - 4, 7.4, "F3", INK, "right");
  text(money(r.loanAmount), yCols[2].x, y - 4, 7.4, "F3", INK, "right");
  text(money(r.totalPrincipal - r.totalExtra), yCols[3].x, y - 4, 7.4, "F3", INK, "right");
  text(money(r.totalExtra), yCols[4].x, y - 4, 7.4, "F3", INK, "right");
  text(money(r.totalInterest), yCols[5].x, y - 4, 7.4, "F3", INK, "right");
  text(money(r.totalPaid), yCols[6].x, y - 4, 7.4, "F3", ACCENT, "right");
  text(money(0), yCols[7].x, y - 4, 7.4, "F3", INK, "right");

  /* ---------------- Full amortization schedule ---------------- */
  const sCols = [
    { key: "month", label: "#", x: M + 8, align: "left" },
    { key: "date", label: "DATE", x: M + 28, align: "left" },
    { key: "opening", label: "OPENING", x: M + 142, align: "right" },
    { key: "payment", label: "EMI", x: M + 204, align: "right" },
    { key: "interest", label: "INTEREST", x: M + 258, align: "right" },
    { key: "principal", label: "PRINCIPAL", x: M + 320, align: "right" },
    { key: "extra", label: "EXTRA", x: M + 378, align: "right" },
    { key: "totalPaid", label: "TOTAL PAID", x: M + 440, align: "right" },
    { key: "closing", label: "CLOSING", x: W - M - 8, align: "right" },
  ];
  const startSchedulePage = (continued) => {
    newPage();
    y = PDF_H - M;
    text(continued ? "FULL AMORTIZATION SCHEDULE (CONTINUED)" : "FULL AMORTIZATION SCHEDULE", M, y, 10, "F2", ACCENT);
    y -= 8;
    line(M, y, W - M, y, BORDER, 0.5);
    y -= 15;
    rect(M, y - 5, CW, 16, SUBTLE, BORDER, 0.4);
    sCols.forEach((c) => text(c.label, c.x, y, 6.2, "F2", MUTED, c.align === "right" ? "right" : "left"));
    y -= 16;
  };
  startSchedulePage(false);
  const rowH = 12.4;
  r.rows.forEach((row) => {
    if (y - rowH < 58) startSchedulePage(true);
    if (row.isPayoff) rect(M, y - 3.4, CW, rowH, [0.93, 0.95, 1.0], null);
    const color = row.isPayoff ? ACCENT : INK;
    text(String(row.month), sCols[0].x, y, 6.9, "F3", row.isPayoff ? ACCENT : MUTED);
    text(row.dateLabel, sCols[1].x, y, 6.9, "F3", color);
    text(money(row.opening), sCols[2].x, y, 6.9, "F3", color, "right");
    text(money(row.payment), sCols[3].x, y, 6.9, "F3", color, "right");
    text(money(row.interest), sCols[4].x, y, 6.9, "F3", color, "right");
    text(money(row.principal), sCols[5].x, y, 6.9, "F3", color, "right");
    text(money(row.extra), sCols[6].x, y, 6.9, "F3", row.extra > 0 ? SUCCESS : MUTED, "right");
    text(money(row.totalPaid), sCols[7].x, y, 6.9, row.isPayoff ? "F2" : "F3", color, "right");
    text(money(row.closing), sCols[8].x, y, 6.9, row.isPayoff ? "F2" : "F3", color, "right");
    y -= rowH;
  });

  /* ---------------- Footers ---------------- */
  const pageCount = pages.length;
  pages.forEach((pOps, idx) => {
    const prev = ops;
    ops = pOps;
    line(M, 44, W - M, 44, BORDER, 0.5);
    text("Generated locally with ForgeDesk Loan Studio - estimates only, not financial advice.", M, 31, 7.2, "F1", MUTED);
    text(`Page ${idx + 1} of ${pageCount}`, W - M, 31, 7.2, "F1", MUTED, "right");
    ops = prev;
  });

  /* ---------------- PDF object assembly ---------------- */
  const encoder = new TextEncoder();
  const kids = [];
  for (let i = 0; i < pageCount; i++) kids.push(`${6 + i * 2} 0 R`);
  const objects = [];
  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj");
  objects.push(`2 0 obj << /Type /Pages /Kids [${kids.join(" ")}] /Count ${pageCount} >> endobj`);
  objects.push("3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj");
  objects.push("4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> endobj");
  objects.push("5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >> endobj");
  pages.forEach((pOps, i) => {
    const stream = pOps.join("\n") + "\n";
    const len = encoder.encode(stream).length;
    objects.push(
      `${6 + i * 2} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_W} ${PDF_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${7 + i * 2} 0 R >> endobj`
    );
    objects.push(`${7 + i * 2} 0 obj << /Length ${len} >>\nstream\n${stream}endstream\nendobj`);
  });
  const infoNum = 6 + pageCount * 2;
  objects.push(
    `${infoNum} 0 obj << /Title (${pdfEscape(`Loan EMI & Prepayment Report - ${inp.name}`)}) /Producer (ForgeDesk Loan Studio) /Creator (ForgeDesk) >> endobj`
  );

  let out = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(out).length);
    out += obj + "\n";
  }
  const xrefPos = encoder.encode(out).length;
  out += `xref\n0 ${infoNum + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= infoNum; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer << /Size ${infoNum + 1} /Root 1 0 R /Info ${infoNum} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return encoder.encode(out);
}
