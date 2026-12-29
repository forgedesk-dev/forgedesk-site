// Pure calculation and export helpers for ForgeDesk Freelance Invoice & Tax Calculator.
// Safe to import in both browser ES modules and Node.js unit tests.

export const CURRENCIES = {
  USD: { symbol: "$", locale: "en-US" },
  INR: { symbol: "₹", locale: "en-IN" },
  EUR: { symbol: "€", locale: "de-DE" },
  GBP: { symbol: "£", locale: "en-GB" },
  CAD: { symbol: "CA$", locale: "en-CA" },
  AUD: { symbol: "A$", locale: "en-AU" },
};

function safeNum(value, min = 0, max = 1_000_000_000) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function calculateInvoice(items = [], discountPercent = 0, taxPercent = 0) {
  const normalizedItems = items.map((item) => {
    const qty = safeNum(item.qty, 0, 1_000_000);
    const rate = safeNum(item.rate, 0, 100_000_000);
    const amount = roundMoney(qty * rate);
    return {
      description: String(item.description ?? "").trim(),
      qty,
      rate,
      amount,
    };
  });

  const subtotal = roundMoney(normalizedItems.reduce((sum, it) => sum + it.amount, 0));
  const clampedDiscount = safeNum(discountPercent, 0, 100);
  const clampedTax = safeNum(taxPercent, 0, 100);
  const discountAmount = roundMoney(subtotal * (clampedDiscount / 100));
  const taxableSubtotal = roundMoney(Math.max(0, subtotal - discountAmount));
  const taxAmount = roundMoney(taxableSubtotal * (clampedTax / 100));
  const total = roundMoney(taxableSubtotal + taxAmount);

  return {
    items: normalizedItems,
    subtotal,
    discountPercent: clampedDiscount,
    discountAmount,
    taxableSubtotal,
    taxPercent: clampedTax,
    taxAmount,
    total,
  };
}

export function formatMoney(amount, currencyCode = "USD") {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  try {
    return new Intl.NumberFormat(cfg.locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(roundMoney(amount));
  } catch {
    return `${cfg.symbol}${roundMoney(amount).toFixed(2)}`;
  }
}

export function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function invoiceToCsv(meta, calc) {
  const lines = [];
  lines.push(["Invoice Number", csvEscape(meta.invoiceNumber || "")].join(","));
  lines.push(["Date", csvEscape(meta.date || "")].join(","));
  lines.push(["Due Date", csvEscape(meta.dueDate || "")].join(","));
  lines.push(["From", csvEscape(meta.fromName || "")].join(","));
  lines.push(["Bill To", csvEscape(meta.clientName || "")].join(","));
  lines.push(["Currency", csvEscape(meta.currency || "USD")].join(","));
  lines.push("");
  lines.push(["Description", "Quantity", "Rate", "Amount"].join(","));
  for (const it of calc.items) {
    lines.push([csvEscape(it.description), it.qty, it.rate.toFixed(2), it.amount.toFixed(2)].join(","));
  }
  lines.push("");
  lines.push(["Subtotal", "", "", calc.subtotal.toFixed(2)].join(","));
  lines.push([`Discount (${calc.discountPercent}%)`, "", "", (-calc.discountAmount).toFixed(2)].join(","));
  lines.push([`Tax (${calc.taxPercent}%)`, "", "", calc.taxAmount.toFixed(2)].join(","));
  lines.push(["Total", "", "", calc.total.toFixed(2)].join(","));
  return lines.join("\n") + "\n";
}
