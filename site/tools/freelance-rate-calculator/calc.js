// Pure calculation and export helpers for ForgeDesk Freelance Rate, Project Quote & Retainer Profit Calculator.
// Safe to import in both browser ES modules and Node.js unit tests.

export const CURRENCIES = {
  USD: { symbol: "$", locale: "en-US" },
  INR: { symbol: "₹", locale: "en-IN" },
  EUR: { symbol: "€", locale: "de-DE" },
  GBP: { symbol: "£", locale: "en-GB" },
  CAD: { symbol: "CA$", locale: "en-CA" },
  AUD: { symbol: "A$", locale: "en-AU" },
};

export const DEFAULT_RATE_INPUT = {
  currency: "USD",
  targetMonthlyNet: 5000,
  taxReservePct: 25,
  monthlyExpenses: 600,
  workingWeeksPerYear: 46,
  billableHoursPerWeek: 25,
  profitMarginPct: 15,
  projectHours: 40,
  retainerHoursPerMonth: 20,
  retainerDiscountPct: 10,
};

function safeNum(value, min = 0, max = 1_000_000_000) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount, currencyCode = "USD") {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const val = Number.isFinite(Number(amount)) ? roundMoney(amount) : 0;
  try {
    return new Intl.NumberFormat(cfg.locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(val);
  } catch {
    return `${cfg.symbol}${val.toFixed(2)}`;
  }
}

export function normalizeRateInput(raw = {}) {
  const d = DEFAULT_RATE_INPUT;
  const currency = CURRENCIES[raw.currency] ? raw.currency : d.currency;
  return {
    currency,
    targetMonthlyNet: safeNum(raw.targetMonthlyNet ?? d.targetMonthlyNet, 0, 100_000_000),
    taxReservePct: safeNum(raw.taxReservePct ?? d.taxReservePct, 0, 90),
    monthlyExpenses: safeNum(raw.monthlyExpenses ?? d.monthlyExpenses, 0, 100_000_000),
    workingWeeksPerYear: safeNum(raw.workingWeeksPerYear ?? d.workingWeeksPerYear, 1, 52),
    billableHoursPerWeek: safeNum(raw.billableHoursPerWeek ?? d.billableHoursPerWeek, 1, 100),
    profitMarginPct: safeNum(raw.profitMarginPct ?? d.profitMarginPct, 0, 90),
    projectHours: safeNum(raw.projectHours ?? d.projectHours, 0, 10_000),
    retainerHoursPerMonth: safeNum(raw.retainerHoursPerMonth ?? d.retainerHoursPerMonth, 0, 400),
    retainerDiscountPct: safeNum(raw.retainerDiscountPct ?? d.retainerDiscountPct, 0, 50),
  };
}

export function calculateRates(rawInput = {}) {
  const input = normalizeRateInput(rawInput);

  const annualNetTarget = roundMoney(input.targetMonthlyNet * 12);
  const annualExpenses = roundMoney(input.monthlyExpenses * 12);

  // Gross up net target so that after setting aside taxReservePct, target net remains.
  const annualPreTaxIncomeRaw = annualNetTarget / (1 - input.taxReservePct / 100);
  const annualPreTaxIncome = roundMoney(annualPreTaxIncomeRaw);
  const annualTaxReserve = roundMoney(annualPreTaxIncome - annualNetTarget);

  const annualBaseRevenue = roundMoney(annualPreTaxIncome + annualExpenses);

  // Apply profit margin as a share of gross revenue: Revenue = Base / (1 - margin).
  const annualGrossRevenueRaw = (annualPreTaxIncomeRaw + annualExpenses) / (1 - input.profitMarginPct / 100);
  const annualGrossRevenue = roundMoney(annualGrossRevenueRaw);
  const annualProfitBuffer = roundMoney(Math.max(0, annualGrossRevenue - annualBaseRevenue));

  const annualBillableHours = roundMoney(input.workingWeeksPerYear * input.billableHoursPerWeek);
  const monthlyBillableHours = roundMoney(annualBillableHours / 12);

  const breakEvenHourlyRate = roundMoney(annualBaseRevenue / annualBillableHours);
  const recommendedHourlyRate = roundMoney(annualGrossRevenueRaw / annualBillableHours);
  const dayRate = roundMoney(recommendedHourlyRate * 8);
  const monthlyRevenueTarget = roundMoney(annualGrossRevenue / 12);
  const effectiveNetPerHour = roundMoney(annualNetTarget / annualBillableHours);

  // Project quote math
  const projectQuote = roundMoney(input.projectHours * recommendedHourlyRate);
  const projectTightEstimate = roundMoney(projectQuote * 0.9);
  const projectBufferedEstimate = roundMoney(projectQuote * 1.2);
  const projectEstimatedProfit = roundMoney(input.projectHours * (recommendedHourlyRate - breakEvenHourlyRate));

  // Optional retainer math
  const retainerHourlyRate = roundMoney(recommendedHourlyRate * (1 - input.retainerDiscountPct / 100));
  const retainerMonthlyStandard = roundMoney(input.retainerHoursPerMonth * recommendedHourlyRate);
  const retainerMonthlyFee = roundMoney(input.retainerHoursPerMonth * retainerHourlyRate);
  const retainerMonthlyDiscount = roundMoney(retainerMonthlyStandard - retainerMonthlyFee);
  const retainerAnnualFee = roundMoney(retainerMonthlyFee * 12);
  const retainerShareOfTargetPct =
    annualGrossRevenue > 0 ? roundMoney((retainerAnnualFee / annualGrossRevenue) * 100) : 0;
  const retainerMonthlyProfitAboveBreakEven = roundMoney(
    (retainerHourlyRate - breakEvenHourlyRate) * input.retainerHoursPerMonth
  );
  const retainerBelowBreakEven =
    input.retainerHoursPerMonth > 0 && retainerHourlyRate < breakEvenHourlyRate;

  return {
    input,
    annualNetTarget,
    annualTaxReserve,
    annualPreTaxIncome,
    annualExpenses,
    annualBaseRevenue,
    annualProfitBuffer,
    annualGrossRevenue,
    annualBillableHours,
    monthlyBillableHours,
    monthlyRevenueTarget,
    breakEvenHourlyRate,
    recommendedHourlyRate,
    dayRate,
    effectiveNetPerHour,
    projectQuote,
    projectTightEstimate,
    projectBufferedEstimate,
    projectEstimatedProfit,
    retainerHourlyRate,
    retainerMonthlyStandard,
    retainerMonthlyFee,
    retainerMonthlyDiscount,
    retainerAnnualFee,
    retainerShareOfTargetPct,
    retainerMonthlyProfitAboveBreakEven,
    retainerBelowBreakEven,
  };
}

export function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function ratesToSummaryText(result, currencyCode) {
  const cur = CURRENCIES[currencyCode] ? currencyCode : result.input.currency;
  const m = (v) => formatMoney(v, cur);
  const inp = result.input;
  const lines = [
    "ForgeDesk — Freelance Rate, Project Quote & Retainer Summary",
    "============================================================",
    `Currency: ${cur}`,
    `Target Monthly Net Income: ${m(inp.targetMonthlyNet)}`,
    `Tax Reserve: ${inp.taxReservePct}% (${m(result.annualTaxReserve)}/yr)`,
    `Monthly Business Expenses: ${m(inp.monthlyExpenses)} (${m(result.annualExpenses)}/yr)`,
    `Profit Margin Buffer: ${inp.profitMarginPct}% (${m(result.annualProfitBuffer)}/yr)`,
    `Schedule: ${inp.workingWeeksPerYear} weeks/yr × ${inp.billableHoursPerWeek} billable hrs/wk = ${result.annualBillableHours} hrs/yr`,
    "",
    "Recommended Rates",
    "-----------------",
    `Break-Even Hourly Rate: ${m(result.breakEvenHourlyRate)}/hr`,
    `Recommended Hourly Rate: ${m(result.recommendedHourlyRate)}/hr`,
    `Day Rate (8 billable hrs): ${m(result.dayRate)}/day`,
    `Annual Revenue Target: ${m(result.annualGrossRevenue)} (${m(result.monthlyRevenueTarget)}/mo)`,
    `Effective Net per Billable Hour: ${m(result.effectiveNetPerHour)}/hr`,
    "",
    `Project Quote (${inp.projectHours} hrs)`,
    "-----------------",
    `Base Quote: ${m(result.projectQuote)}`,
    `Range (-10% to +20% buffer): ${m(result.projectTightEstimate)} – ${m(result.projectBufferedEstimate)}`,
    `Built-in Profit Buffer: ${m(result.projectEstimatedProfit)}`,
  ];

  if (inp.retainerHoursPerMonth > 0) {
    lines.push(
      "",
      `Monthly Retainer (${inp.retainerHoursPerMonth} hrs/mo, ${inp.retainerDiscountPct}% discount)`,
      "-------------------------------------------",
      `Effective Retainer Rate: ${m(result.retainerHourlyRate)}/hr`,
      `Monthly Retainer Fee: ${m(result.retainerMonthlyFee)} (saves client ${m(result.retainerMonthlyDiscount)}/mo)`,
      `Annual Retainer Value: ${m(result.retainerAnnualFee)} (${result.retainerShareOfTargetPct}% of annual target)`,
      `Margin vs. Break-Even: ${m(result.retainerMonthlyProfitAboveBreakEven)}/mo${result.retainerBelowBreakEven ? " [WARNING: below break-even]" : ""}`
    );
  }

  lines.push("", "Estimates only — consult a qualified accountant for local tax rules.");
  return lines.join("\n") + "\n";
}

export function ratesToCsv(result, currencyCode) {
  const cur = CURRENCIES[currencyCode] ? currencyCode : result.input.currency;
  const inp = result.input;
  const rows = [
    ["Metric", "Value", "Unit/Note"],
    ["Currency", cur, "ISO 4217"],
    ["Target Monthly Net Income", inp.targetMonthlyNet.toFixed(2), cur],
    ["Tax Reserve", inp.taxReservePct, "%"],
    ["Monthly Business Expenses", inp.monthlyExpenses.toFixed(2), cur],
    ["Profit Margin Buffer", inp.profitMarginPct, "%"],
    ["Working Weeks per Year", inp.workingWeeksPerYear, "weeks"],
    ["Billable Hours per Week", inp.billableHoursPerWeek, "hours"],
    ["Annual Billable Hours", result.annualBillableHours, "hours"],
    ["Annual Net Target", result.annualNetTarget.toFixed(2), cur],
    ["Annual Tax Reserve", result.annualTaxReserve.toFixed(2), cur],
    ["Annual Expenses", result.annualExpenses.toFixed(2), cur],
    ["Annual Profit Buffer", result.annualProfitBuffer.toFixed(2), cur],
    ["Annual Revenue Target", result.annualGrossRevenue.toFixed(2), cur],
    ["Monthly Revenue Target", result.monthlyRevenueTarget.toFixed(2), cur],
    ["Break-Even Hourly Rate", result.breakEvenHourlyRate.toFixed(2), `${cur}/hr`],
    ["Recommended Hourly Rate", result.recommendedHourlyRate.toFixed(2), `${cur}/hr`],
    ["Day Rate (8 hrs)", result.dayRate.toFixed(2), `${cur}/day`],
    ["Project Hours", inp.projectHours, "hours"],
    ["Project Base Quote", result.projectQuote.toFixed(2), cur],
    ["Project Tight (-10%)", result.projectTightEstimate.toFixed(2), cur],
    ["Project Buffered (+20%)", result.projectBufferedEstimate.toFixed(2), cur],
    ["Retainer Hours per Month", inp.retainerHoursPerMonth, "hours"],
    ["Retainer Discount", inp.retainerDiscountPct, "%"],
    ["Retainer Hourly Rate", result.retainerHourlyRate.toFixed(2), `${cur}/hr`],
    ["Retainer Monthly Fee", result.retainerMonthlyFee.toFixed(2), cur],
    ["Retainer Annual Value", result.retainerAnnualFee.toFixed(2), cur],
    ["Retainer Share of Target", result.retainerShareOfTargetPct, "%"],
    ["Retainer Margin vs Break-Even", result.retainerMonthlyProfitAboveBreakEven.toFixed(2), `${cur}/mo`],
  ];
  return rows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n";
}
