// Pure exact integer minor-unit calculation & export engine for ForgeDesk Invoice Studio.
// Zero DOM access — safe to import identically in browsers and Node.js unit tests.

export const CURRENCIES = {
  USD: { symbol: "$", pdfPrefix: "$", locale: "en-US", label: "USD ($)" },
  INR: { symbol: "₹", pdfPrefix: "INR ", locale: "en-IN", label: "INR (₹)" },
  EUR: { symbol: "€", pdfPrefix: "EUR ", locale: "de-DE", label: "EUR (€)" },
  GBP: { symbol: "£", pdfPrefix: "GBP ", locale: "en-GB", label: "GBP (£)" },
  CAD: { symbol: "CA$", pdfPrefix: "CAD ", locale: "en-CA", label: "CAD (CA$)" },
  AUD: { symbol: "A$", pdfPrefix: "AUD ", locale: "en-AU", label: "AUD (A$)" },
};

export const TAX_PRESETS = [
  { id: "none", label: "No Tax", tax1: { enabled: false, name: "Tax", ratePct: 0 }, tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false } },
  { id: "gst18", label: "GST 18%", tax1: { enabled: true, name: "GST", ratePct: 18 }, tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false } },
  { id: "cgst_sgst", label: "CGST 9% + SGST 9%", tax1: { enabled: true, name: "CGST", ratePct: 9 }, tax2: { enabled: true, name: "SGST", ratePct: 9, compound: false } },
  { id: "vat20", label: "VAT 20%", tax1: { enabled: true, name: "VAT", ratePct: 20 }, tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false } },
  { id: "sales_825", label: "Sales Tax 8.25%", tax1: { enabled: true, name: "Sales Tax", ratePct: 8.25 }, tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false } },
  { id: "compound_qc", label: "Compound 5% + 9.975%", tax1: { enabled: true, name: "GST", ratePct: 5 }, tax2: { enabled: true, name: "QST", ratePct: 9.975, compound: true } },
];

export const PAYMENT_TERMS = [
  "Due on Receipt",
  "Net 7",
  "Net 14",
  "Net 30",
  "Net 45",
  "Net 60",
  "50% Upfront / 50% on Delivery",
];

export const ACCENT_SWATCHES = ["#1d4ed8", "#0f172a", "#047857", "#b45309", "#be123c"];

export const MAX_LOGO_BYTES = 500 * 1024; // 500 KB

const MAX_MINOR = 999_999_999_99n; // ~999 million major units
const MAX_QTY_SCALED = 1_000_000n * 10_000n; // 1,000,000.0000
const QTY_SCALE = 10_000n; // 4 decimal places for quantities
const PCT_SCALE = 1_000_000n; // 100% = 1_000_000 (supports 4 decimals, e.g. 9.975%)

function sanitizeDecimalString(value) {
  if (value === null || value === undefined) return "0";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "0";
    if (value === 0) return "0";
    return value.toFixed(6).replace(/\.?0+$/, "");
  }
  const cleaned = String(value).replace(/,/g, "").trim();
  if (!cleaned) return "0";
  const match = cleaned.match(/^-?\d*(?:\.\d*)?$/);
  if (!match) {
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return "0";
    return parsed.toFixed(6).replace(/\.?0+$/, "");
  }
  return cleaned === "-" || cleaned === "." || cleaned === "-." ? "0" : cleaned;
}

/**
 * Parse a decimal amount into exact scaled BigInt units (half-up rounding),
 * avoiding IEEE 754 drift (e.g. 0.1 + 0.2 or 19.99 * 100).
 */
function parseScaledBigInt(value, decimals, { maxScaled, allowNegative = false } = {}) {
  const s = sanitizeDecimalString(value);
  const neg = s.startsWith("-");
  if (neg && !allowNegative) return 0n;
  const abs = neg ? s.slice(1) : s;
  const [intPartRaw = "0", fracPartRaw = ""] = abs.split(".");
  const intPart = intPartRaw.replace(/\D/g, "") || "0";
  const fracDigits = fracPartRaw.replace(/\D/g, "");
  const padded = fracDigits.padEnd(decimals + 1, "0");
  const keepFrac = padded.slice(0, decimals);
  const roundDigit = Number(padded[decimals] || "0");
  let scaled = BigInt(intPart + keepFrac);
  if (roundDigit >= 5) scaled += 1n;
  if (maxScaled !== undefined && scaled > maxScaled) scaled = maxScaled;
  return neg ? -scaled : scaled;
}

function divRoundHalfUp(numerator, denominator) {
  const neg = numerator < 0n;
  const abs = neg ? -numerator : numerator;
  const q = abs / denominator;
  const r = abs % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return neg ? -rounded : rounded;
}

/** Convert a major-unit amount (number or string) to exact integer minor units (cents/paise). */
export function toMinorUnits(value) {
  return Number(parseScaledBigInt(value, 2, { maxScaled: MAX_MINOR, allowNegative: false }));
}

/** Convert integer minor units to an exact decimal string like "1234.56". */
export function minorToDecimalString(minor) {
  const val = BigInt(Math.round(Number.isFinite(Number(minor)) ? Number(minor) : 0));
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const whole = abs / 100n;
  const frac = String(abs % 100n).padStart(2, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

/** Convert integer minor units to a major-unit JS number derived from exact decimal string. */
export function fromMinorUnits(minor) {
  return Number(minorToDecimalString(minor));
}

function mulQtyByMinor(qtyScaledBig, rateMinorBig) {
  return divRoundHalfUp(qtyScaledBig * rateMinorBig, QTY_SCALE);
}

function applyPercentToMinor(amountMinorBig, pctScaledBig) {
  return divRoundHalfUp(amountMinorBig * pctScaledBig, PCT_SCALE);
}

export function clampPct(value, max = 100) {
  const n = Number(sanitizeDecimalString(value));
  if (!Number.isFinite(n)) return 0;
  return Math.min(max, Math.max(0, n));
}

export function makeItemId(seed = "") {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID().slice(0, 8);
  }
  return `it-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}${seed}`;
}

export function createDefaultInvoiceState() {
  const now = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  const due = new Date(now.getTime() + 14 * 86400000);
  return {
    invoiceNumber: "INV-2026-001",
    poNumber: "",
    date: iso(now),
    dueDate: iso(due),
    paymentTerms: "Net 14",
    currency: "USD",
    template: "swiss",
    accentHex: "#1d4ed8",
    logoDataUrl: "",
    fromName: "Northstar Design Studio\n440 Congress Ave, Suite 300\nAustin, TX 78701\nbilling@northstarstudio.example",
    clientName: "Ledgerline Software Inc.\nAttn: Accounts Payable\n210 Market Street\nap@ledgerline.example",
    discountMode: "global", // "global" | "line"
    globalDiscountType: "pct", // "pct" | "flat"
    globalDiscountValue: 0,
    taxPreset: "none",
    tax1: { enabled: true, name: "Tax / GST", ratePct: 0 },
    tax2: { enabled: false, name: "State / SGST", ratePct: 0, compound: false },
    notes: "Please reference the invoice number on your bank transfer or ACH payment. Late balances accrue 1.5% monthly interest after the due date.",
    items: [
      { id: "item-1", description: "Product Design System & Token Architecture", qty: 18, rate: 120, discountType: "pct", discountValue: 0 },
      { id: "item-2", description: "Interactive Prototype & Usability Validation", qty: 8, rate: 110, discountType: "pct", discountValue: 0 },
      { id: "item-3", description: "Engineering Handoff & Accessibility QA", qty: 4, rate: 95, discountType: "pct", discountValue: 0 },
    ],
  };
}

export const DEFAULT_INVOICE_STATE = createDefaultInvoiceState();

export function isValidHexColor(hex) {
  return typeof hex === "string" && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

/**
 * Strictly validate an uploaded logo image data URL (PNG, JPEG, or WebP only).
 * Blocks SVG/HTML payloads to prevent embedded script execution.
 */
export function isValidLogoDataUrl(url, maxBytes = MAX_LOGO_BYTES) {
  if (!url) return true;
  if (typeof url !== "string") return false;
  const match = url.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return false;
  const b64 = match[2];
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  const approxBytes = Math.floor((b64.length * 3) / 4) - padding;
  return approxBytes > 0 && approxBytes <= maxBytes;
}

export function reorderItems(items, fromIndex, toIndex) {
  if (!Array.isArray(items)) return [];
  const next = items.slice();
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= next.length ||
    toIndex >= next.length ||
    fromIndex === toIndex
  ) {
    return next;
  }
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

function normalizeTaxObj(raw, fallbackName, includeCompound = false) {
  const src = raw && typeof raw === "object" ? raw : {};
  const obj = {
    enabled: Boolean(src.enabled),
    name: String(src.name ?? fallbackName).trim().slice(0, 32) || fallbackName,
    ratePct: clampPct(src.ratePct ?? 0, 100),
  };
  if (includeCompound) obj.compound = Boolean(src.compound);
  return obj;
}

export function normalizeInvoiceState(raw = {}) {
  const base = createDefaultInvoiceState();
  const src = raw && typeof raw === "object" ? raw : {};
  const currency = CURRENCIES[src.currency] ? src.currency : base.currency;
  const template = src.template === "slate" ? "slate" : "swiss";
  const accentHex = isValidHexColor(src.accentHex) ? src.accentHex.trim().toLowerCase() : base.accentHex;
  const discountMode = src.discountMode === "line" ? "line" : "global";
  const globalDiscountType = src.globalDiscountType === "flat" ? "flat" : "pct";
  const logoDataUrl =
    typeof src.logoDataUrl === "string" && src.logoDataUrl && isValidLogoDataUrl(src.logoDataUrl)
      ? src.logoDataUrl
      : "";

  const rawItems = Array.isArray(src.items) && src.items.length > 0 ? src.items : base.items;
  const items = rawItems.slice(0, 100).map((it, idx) => ({
    id: typeof it?.id === "string" && it.id.trim() ? it.id.trim().slice(0, 32) : `item-${idx + 1}`,
    description: String(it?.description ?? "").slice(0, 300),
    qty: Number(sanitizeDecimalString(it?.qty ?? 0)) >= 0 ? Math.min(1_000_000, Math.max(0, Number(sanitizeDecimalString(it?.qty ?? 0)))) : 0,
    rate: fromMinorUnits(toMinorUnits(it?.rate ?? 0)),
    discountType: it?.discountType === "flat" ? "flat" : "pct",
    discountValue: Math.max(0, Number(sanitizeDecimalString(it?.discountValue ?? 0)) || 0),
  }));

  const tax1 = src.tax1
    ? normalizeTaxObj(src.tax1, "Tax", false)
    : src.taxPercent !== undefined
      ? { enabled: true, name: "Tax", ratePct: clampPct(src.taxPercent, 100) }
      : base.tax1;
  const tax2 = src.tax2 ? normalizeTaxObj(src.tax2, "Tax 2", true) : base.tax2;

  return {
    invoiceNumber: String(src.invoiceNumber ?? base.invoiceNumber).slice(0, 64),
    poNumber: String(src.poNumber ?? "").slice(0, 64),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(src.date || "")) ? String(src.date) : base.date,
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(src.dueDate || "")) ? String(src.dueDate) : base.dueDate,
    paymentTerms: String(src.paymentTerms ?? base.paymentTerms).slice(0, 64),
    currency,
    template,
    accentHex,
    logoDataUrl,
    fromName: String(src.fromName ?? base.fromName).slice(0, 600),
    clientName: String(src.clientName ?? base.clientName).slice(0, 600),
    discountMode,
    globalDiscountType,
    globalDiscountValue: Math.max(
      0,
      Number(sanitizeDecimalString(src.globalDiscountValue ?? src.discountPercent ?? 0)) || 0
    ),
    taxPreset: typeof src.taxPreset === "string" ? src.taxPreset.slice(0, 32) : "custom",
    tax1,
    tax2,
    notes: String(src.notes ?? base.notes).slice(0, 1200),
    items,
  };
}

/**
 * Compute invoice totals using exact integer minor units (BigInt arithmetic).
 * Supports both full state object `calculateInvoice(state)` and positional
 * `(items, discountPct, taxPct)` calls.
 */
export function calculateInvoice(stateOrItems = {}, legacyDiscountPct = 0, legacyTaxPct = 0) {
  let cfg;
  if (Array.isArray(stateOrItems)) {
    cfg = {
      discountMode: "global",
      globalDiscountType: "pct",
      globalDiscountValue: legacyDiscountPct,
      tax1: { enabled: true, name: "Tax", ratePct: legacyTaxPct },
      tax2: { enabled: false, name: "Tax 2", ratePct: 0, compound: false },
      items: stateOrItems,
    };
  } else {
    cfg = stateOrItems || {};
  }

  const discountMode = cfg.discountMode === "line" ? "line" : "global";
  const rawItems = Array.isArray(cfg.items) ? cfg.items : [];

  let grossSubtotalMinor = 0n;
  let totalLineDiscountMinor = 0n;

  const items = rawItems.map((item, idx) => {
    const qtyScaled = parseScaledBigInt(item?.qty ?? 0, 4, { maxScaled: MAX_QTY_SCALED });
    const rateMinor = parseScaledBigInt(item?.rate ?? 0, 2, { maxScaled: MAX_MINOR });
    const grossMinor = mulQtyByMinor(qtyScaled, rateMinor);

    let lineDiscountMinor = 0n;
    const dType = item?.discountType === "flat" ? "flat" : "pct";
    const dValRaw = item?.discountValue ?? 0;

    if (discountMode === "line") {
      if (dType === "flat") {
        lineDiscountMinor = parseScaledBigInt(dValRaw, 2, { maxScaled: grossMinor });
      } else {
        const pctScaled = parseScaledBigInt(clampPct(dValRaw, 100), 4, { maxScaled: PCT_SCALE });
        lineDiscountMinor = applyPercentToMinor(grossMinor, pctScaled);
      }
      if (lineDiscountMinor > grossMinor) lineDiscountMinor = grossMinor;
    }

    const netMinor = grossMinor - lineDiscountMinor;
    grossSubtotalMinor += grossMinor;
    totalLineDiscountMinor += lineDiscountMinor;

    return {
      id: item?.id || `item-${idx + 1}`,
      description: String(item?.description ?? "").trim(),
      qty: Number(qtyScaled) / 10_000,
      rateMinor: Number(rateMinor),
      rate: fromMinorUnits(Number(rateMinor)),
      discountType: dType,
      discountValue: dType === "pct" ? clampPct(dValRaw, 100) : fromMinorUnits(Number(parseScaledBigInt(dValRaw, 2, { maxScaled: MAX_MINOR }))),
      grossMinor: Number(grossMinor),
      grossAmount: fromMinorUnits(Number(grossMinor)),
      discountMinor: Number(lineDiscountMinor),
      discountAmount: fromMinorUnits(Number(lineDiscountMinor)),
      amountMinor: Number(netMinor),
      amount: fromMinorUnits(Number(netMinor)),
    };
  });

  // Subtotal before global discount
  const subtotalMinor = discountMode === "line" ? grossSubtotalMinor : grossSubtotalMinor;
  const afterLineDiscountMinor = grossSubtotalMinor - totalLineDiscountMinor;

  let globalDiscountMinor = 0n;
  const gType = cfg.globalDiscountType === "flat" ? "flat" : "pct";
  const gVal = cfg.globalDiscountValue ?? 0;
  let globalDiscountPctApplied = 0;

  if (discountMode === "global") {
    if (gType === "flat") {
      globalDiscountMinor = parseScaledBigInt(gVal, 2, { maxScaled: afterLineDiscountMinor });
    } else {
      globalDiscountPctApplied = clampPct(gVal, 100);
      const pctScaled = parseScaledBigInt(globalDiscountPctApplied, 4, { maxScaled: PCT_SCALE });
      globalDiscountMinor = applyPercentToMinor(afterLineDiscountMinor, pctScaled);
    }
    if (globalDiscountMinor > afterLineDiscountMinor) globalDiscountMinor = afterLineDiscountMinor;
  }

  const discountAmountMinor = totalLineDiscountMinor + globalDiscountMinor;
  const taxableSubtotalMinor = grossSubtotalMinor - discountAmountMinor;

  const t1 = normalizeTaxObj(cfg.tax1, "Tax", false);
  const t2 = normalizeTaxObj(cfg.tax2, "Tax 2", true);

  let tax1Minor = 0n;
  if (t1.enabled && t1.ratePct > 0) {
    const t1Pct = parseScaledBigInt(t1.ratePct, 4, { maxScaled: PCT_SCALE });
    tax1Minor = applyPercentToMinor(taxableSubtotalMinor, t1Pct);
  }

  let tax2Minor = 0n;
  if (t2.enabled && t2.ratePct > 0) {
    const t2Base = t2.compound ? taxableSubtotalMinor + tax1Minor : taxableSubtotalMinor;
    const t2Pct = parseScaledBigInt(t2.ratePct, 4, { maxScaled: PCT_SCALE });
    tax2Minor = applyPercentToMinor(t2Base, t2Pct);
  }

  const taxAmountMinor = tax1Minor + tax2Minor;
  const totalMinor = taxableSubtotalMinor + taxAmountMinor;

  return {
    items,
    discountMode,
    globalDiscountType: gType,
    discountPercent: globalDiscountPctApplied,
    grossSubtotalMinor: Number(grossSubtotalMinor),
    subtotalMinor: Number(subtotalMinor),
    lineDiscountMinor: Number(totalLineDiscountMinor),
    globalDiscountMinor: Number(globalDiscountMinor),
    discountAmountMinor: Number(discountAmountMinor),
    taxableSubtotalMinor: Number(taxableSubtotalMinor),
    tax1: { ...t1, amountMinor: Number(tax1Minor), amount: fromMinorUnits(Number(tax1Minor)) },
    tax2: { ...t2, amountMinor: Number(tax2Minor), amount: fromMinorUnits(Number(tax2Minor)) },
    tax1Minor: Number(tax1Minor),
    tax2Minor: Number(tax2Minor),
    taxAmountMinor: Number(taxAmountMinor),
    totalMinor: Number(totalMinor),
    // Exact major-unit decimals (never drifted floats)
    subtotal: fromMinorUnits(Number(subtotalMinor)),
    discountAmount: fromMinorUnits(Number(discountAmountMinor)),
    taxableSubtotal: fromMinorUnits(Number(taxableSubtotalMinor)),
    tax1Amount: fromMinorUnits(Number(tax1Minor)),
    tax2Amount: fromMinorUnits(Number(tax2Minor)),
    taxAmount: fromMinorUnits(Number(taxAmountMinor)),
    total: fromMinorUnits(Number(totalMinor)),
    taxPercent: t1.enabled ? t1.ratePct : 0,
  };
}

export function formatMinor(minor, currencyCode = "USD") {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const val = fromMinorUnits(minor);
  try {
    return new Intl.NumberFormat(cfg.locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(val);
  } catch {
    return `${cfg.symbol}${minorToDecimalString(minor)}`;
  }
}

export function formatMoney(amount, currencyCode = "USD") {
  const s = sanitizeDecimalString(amount);
  const neg = s.startsWith("-");
  const minor = parseScaledBigInt(neg ? s.slice(1) : s, 2, { maxScaled: MAX_MINOR });
  return formatMinor(Number(neg ? -minor : minor), currencyCode);
}

/** ASCII-clean money formatter suitable for standard Helvetica PDF Type1 fonts (no NBSP '?'). */
export function formatMinorPdf(minor, currencyCode = "USD") {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const val = fromMinorUnits(minor);
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val < 0 ? "-" : ""}${cfg.pdfPrefix}${formatted}`;
}

export function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function invoiceToCsv(state, calc) {
  const lines = [];
  lines.push(["Invoice Number", csvEscape(state.invoiceNumber || "")].join(","));
  lines.push(["PO Number", csvEscape(state.poNumber || "")].join(","));
  lines.push(["Issue Date", csvEscape(state.date || "")].join(","));
  lines.push(["Due Date", csvEscape(state.dueDate || "")].join(","));
  lines.push(["Payment Terms", csvEscape(state.paymentTerms || "")].join(","));
  lines.push(["From", csvEscape(state.fromName || "")].join(","));
  lines.push(["Bill To", csvEscape(state.clientName || "")].join(","));
  lines.push(["Currency", csvEscape(state.currency || "USD")].join(","));
  lines.push(["Discount Mode", csvEscape(calc.discountMode || "global")].join(","));
  lines.push("");

  if (calc.discountMode === "line") {
    lines.push(["Description", "Quantity", "Rate", "Gross", "Discount", "Amount"].join(","));
    for (const it of calc.items) {
      lines.push(
        [
          csvEscape(it.description),
          it.qty,
          minorToDecimalString(it.rateMinor),
          minorToDecimalString(it.grossMinor),
          minorToDecimalString(it.discountMinor),
          minorToDecimalString(it.amountMinor),
        ].join(",")
      );
    }
  } else {
    lines.push(["Description", "Quantity", "Rate", "Amount"].join(","));
    for (const it of calc.items) {
      lines.push(
        [
          csvEscape(it.description),
          it.qty,
          minorToDecimalString(it.rateMinor),
          minorToDecimalString(it.amountMinor),
        ].join(",")
      );
    }
  }

  lines.push("");
  lines.push(["Subtotal", minorToDecimalString(calc.subtotalMinor)].join(","));
  if (calc.discountAmountMinor > 0) {
    const label =
      calc.discountMode === "line"
        ? "Line Discounts"
        : calc.globalDiscountType === "flat"
          ? "Discount (Flat)"
          : `Discount (${calc.discountPercent}%)`;
    lines.push([csvEscape(label), `-${minorToDecimalString(calc.discountAmountMinor)}`].join(","));
    lines.push(["Taxable Subtotal", minorToDecimalString(calc.taxableSubtotalMinor)].join(","));
  }
  if (calc.tax1.enabled && calc.tax1.ratePct > 0) {
    lines.push([csvEscape(`${calc.tax1.name} (${calc.tax1.ratePct}%)`), minorToDecimalString(calc.tax1Minor)].join(","));
  }
  if (calc.tax2.enabled && calc.tax2.ratePct > 0) {
    const tag = calc.tax2.compound ? " compound" : "";
    lines.push([csvEscape(`${calc.tax2.name} (${calc.tax2.ratePct}%${tag})`), minorToDecimalString(calc.tax2Minor)].join(","));
  }
  lines.push(["Total Due", minorToDecimalString(calc.totalMinor)].join(","));
  return lines.join("\n") + "\n";
}

/** Build a clean payload for `buildDocumentPdfBytes` from `/assets/pdf-writer.js`. */
export function buildInvoicePdfPayload(state, calc) {
  const cur = CURRENCIES[state.currency] ? state.currency : "USD";
  const fromLines = String(state.fromName || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const clientLines = String(state.clientName || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const brand = fromLines[0] || "Invoice";

  const metaRows = [["Invoice #", state.invoiceNumber || "INV-001"]];
  if (state.poNumber) metaRows.push(["PO #", state.poNumber]);
  metaRows.push(["Issue Date", state.date || ""]);
  metaRows.push(["Due Date", state.dueDate || ""]);
  if (state.paymentTerms) metaRows.push(["Terms", state.paymentTerms]);
  metaRows.push(["Currency", cur]);

  const rows = calc.items.map((it) => {
    let desc = it.description || "Service / Deliverable";
    if (calc.discountMode === "line" && it.discountMinor > 0) {
      desc += ` (disc. -${formatMinorPdf(it.discountMinor, cur)})`;
    }
    return {
      description: desc,
      qty: String(it.qty),
      rate: formatMinorPdf(it.rateMinor, cur),
      amount: formatMinorPdf(it.amountMinor, cur),
    };
  });

  const totals = [["Subtotal", formatMinorPdf(calc.subtotalMinor, cur), false]];
  if (calc.discountAmountMinor > 0) {
    const label =
      calc.discountMode === "line"
        ? "Discounts"
        : calc.globalDiscountType === "flat"
          ? "Discount (Flat)"
          : `Discount (${calc.discountPercent}%)`;
    totals.push([label, `-${formatMinorPdf(calc.discountAmountMinor, cur)}`, false]);
    totals.push(["Taxable Subtotal", formatMinorPdf(calc.taxableSubtotalMinor, cur), false]);
  }
  if (calc.tax1.enabled && calc.tax1.ratePct > 0) {
    totals.push([`${calc.tax1.name} (${calc.tax1.ratePct}%)`, formatMinorPdf(calc.tax1Minor, cur), false]);
  }
  if (calc.tax2.enabled && calc.tax2.ratePct > 0) {
    totals.push([`${calc.tax2.name} (${calc.tax2.ratePct}%${calc.tax2.compound ? " comp." : ""})`, formatMinorPdf(calc.tax2Minor, cur), false]);
  }
  totals.push(["TOTAL DUE", formatMinorPdf(calc.totalMinor, cur), true]);

  return {
    brand,
    title: "INVOICE",
    accentHex: isValidHexColor(state.accentHex) ? state.accentHex : "#1d4ed8",
    metaRows,
    leftBlock: { heading: "FROM", lines: fromLines.length ? fromLines : ["(Sender details)"] },
    rightBlock: { heading: "BILL TO", lines: clientLines.length ? clientLines : ["(Client details)"] },
    tableHeaders: ["Description", "Qty", "Rate", "Amount"],
    rows,
    totals,
    notes: state.notes || "",
    footer: "Generated locally with ForgeDesk Invoice Studio - Private, zero-upload browser utility.",
  };
}
