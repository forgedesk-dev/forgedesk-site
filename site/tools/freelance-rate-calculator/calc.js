// Pure calculation, SVG chart, and export engine for ForgeDesk Rate & Quote Studio.
// Zero DOM access — safe to import identically in browsers and Node.js unit tests.

export const CURRENCIES = {
  USD: { symbol: "$", pdfPrefix: "$", locale: "en-US", label: "USD ($)" },
  INR: { symbol: "₹", pdfPrefix: "INR ", locale: "en-IN", label: "INR (₹)" },
  EUR: { symbol: "€", pdfPrefix: "EUR ", locale: "de-DE", label: "EUR (€)" },
  GBP: { symbol: "£", pdfPrefix: "GBP ", locale: "en-GB", label: "GBP (£)" },
  CAD: { symbol: "CA$", pdfPrefix: "CAD ", locale: "en-CA", label: "CAD (CA$)" },
  AUD: { symbol: "A$", pdfPrefix: "AUD ", locale: "en-AU", label: "AUD (A$)" },
};

export function createDefaultExpenses() {
  return [
    { id: "exp-1", label: "Software, Cloud & SaaS Tools", amount: 180, cycle: "monthly" },
    { id: "exp-2", label: "Health / Liability Insurance", amount: 320, cycle: "monthly" },
    { id: "exp-3", label: "Accounting, Bookkeeping & Legal", amount: 1800, cycle: "annual" },
    { id: "exp-4", label: "Hardware & Equipment Reserve", amount: 1200, cycle: "annual" },
    { id: "exp-5", label: "Internet, Phone & Coworking", amount: 120, cycle: "monthly" },
  ];
}

export function createDefaultTiers() {
  return [
    {
      id: "good",
      name: "Good — Essential",
      subtitle: "Core deliverable & clean handoff",
      hoursMultiplier: 0.85,
      valueMultiplier: 1.0,
      scope: "Discovery call & brief\nCore design/build deliverable\n1 round of revisions",
    },
    {
      id: "better",
      name: "Better — Recommended",
      subtitle: "Full scope with QA & polish",
      hoursMultiplier: 1.0,
      valueMultiplier: 1.25,
      scope: "Full discovery & strategy sprint\nComplete build + responsive QA\n2 revision rounds + documentation",
    },
    {
      id: "best",
      name: "Best — Priority Partner",
      subtitle: "Accelerated delivery & support",
      hoursMultiplier: 1.2,
      valueMultiplier: 1.6,
      scope: "Expedited priority timeline\nFull build, analytics & optimization\n30-day post-launch support window",
    },
  ];
}

export const DEFAULT_RATE_INPUT = {
  currency: "USD",
  incomeMode: "annual", // "annual" | "monthly"
  targetNetIncome: 72000,
  taxReservePct: 26,
  savingsPct: 12,
  profitMarginPct: 15,
  workDaysPerWeek: 5,
  hoursPerDay: 8,
  ptoDays: 20,
  sickDays: 5,
  publicHolidays: 10,
  nonBillablePct: 35, // effective billable utilization = 65%
  expenses: createDefaultExpenses(),
  quoteTitle: "Website Redesign & Launch",
  clientName: "Acme Corp",
  projectHours: 60,
  tiers: createDefaultTiers(),
  retainerHoursPerMonth: 24,
  retainerDiscountPct: 10,
};

function safeNum(value, min = 0, max = 1_000_000_000) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function roundMoney(value) {
  if (!Number.isFinite(Number(value))) return 0;
  return Math.round((Number(value) + Math.sign(value) * Number.EPSILON) * 100) / 100;
}

export function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatMoney(amount, currencyCode = "USD", { decimals = 2 } = {}) {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const val = Number.isFinite(Number(amount)) ? roundMoney(amount) : 0;
  try {
    return new Intl.NumberFormat(cfg.locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(val);
  } catch {
    return `${cfg.symbol}${val.toFixed(decimals)}`;
  }
}

export function formatMoneyPdf(amount, currencyCode = "USD") {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const val = Number.isFinite(Number(amount)) ? roundMoney(amount) : 0;
  const formatted = Math.abs(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val < 0 ? "-" : ""}${cfg.pdfPrefix}${formatted}`;
}

export function formatCompactMoney(amount, currencyCode = "USD") {
  const code = CURRENCIES[currencyCode] ? currencyCode : "USD";
  const cfg = CURRENCIES[code];
  const val = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${cfg.symbol}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${cfg.symbol}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  return `${sign}${cfg.symbol}${Math.round(abs)}`;
}

export function normalizeRateInput(raw = {}) {
  const d = DEFAULT_RATE_INPUT;
  const src = raw && typeof raw === "object" ? raw : {};
  const currency = CURRENCIES[src.currency] ? src.currency : d.currency;
  const incomeMode = src.incomeMode === "monthly" ? "monthly" : "annual";

  // Backward support if legacy targetMonthlyNet provided without targetNetIncome
  let targetNetIncome = src.targetNetIncome;
  if (targetNetIncome === undefined && src.targetMonthlyNet !== undefined) {
    targetNetIncome = incomeMode === "annual" ? Number(src.targetMonthlyNet) * 12 : Number(src.targetMonthlyNet);
  }

  const rawExpenses = Array.isArray(src.expenses) ? src.expenses : d.expenses;
  const expenses = rawExpenses.slice(0, 60).map((e, i) => ({
    id: typeof e?.id === "string" && e.id.trim() ? e.id.trim().slice(0, 32) : `exp-${i + 1}`,
    label: String(e?.label ?? "Expense").trim().slice(0, 80) || "Expense",
    amount: safeNum(e?.amount ?? 0, 0, 100_000_000),
    cycle: e?.cycle === "annual" ? "annual" : "monthly",
  }));

  const defaultTiers = createDefaultTiers();
  const rawTiers = Array.isArray(src.tiers) && src.tiers.length === 3 ? src.tiers : defaultTiers;
  const tiers = rawTiers.map((t, i) => ({
    id: defaultTiers[i].id,
    name: String(t?.name ?? defaultTiers[i].name).trim().slice(0, 48) || defaultTiers[i].name,
    subtitle: String(t?.subtitle ?? defaultTiers[i].subtitle).trim().slice(0, 96),
    hoursMultiplier: safeNum(t?.hoursMultiplier ?? defaultTiers[i].hoursMultiplier, 0.25, 5),
    valueMultiplier: safeNum(t?.valueMultiplier ?? defaultTiers[i].valueMultiplier, 0.5, 5),
    scope: String(t?.scope ?? defaultTiers[i].scope).slice(0, 600),
  }));

  return {
    currency,
    incomeMode,
    targetNetIncome: safeNum(targetNetIncome ?? d.targetNetIncome, 0, 500_000_000),
    taxReservePct: safeNum(src.taxReservePct ?? d.taxReservePct, 0, 85),
    savingsPct: safeNum(src.savingsPct ?? d.savingsPct, 0, 50),
    profitMarginPct: safeNum(src.profitMarginPct ?? d.profitMarginPct, 0, 80),
    workDaysPerWeek: safeNum(src.workDaysPerWeek ?? d.workDaysPerWeek, 1, 7),
    hoursPerDay: safeNum(src.hoursPerDay ?? d.hoursPerDay, 1, 16),
    ptoDays: safeNum(src.ptoDays ?? d.ptoDays, 0, 200),
    sickDays: safeNum(src.sickDays ?? d.sickDays, 0, 100),
    publicHolidays: safeNum(src.publicHolidays ?? d.publicHolidays, 0, 60),
    nonBillablePct: safeNum(src.nonBillablePct ?? d.nonBillablePct, 0, 85),
    expenses,
    quoteTitle: String(src.quoteTitle ?? d.quoteTitle).slice(0, 100),
    clientName: String(src.clientName ?? d.clientName).slice(0, 100),
    projectHours: safeNum(src.projectHours ?? d.projectHours, 1, 10_000),
    tiers,
    retainerHoursPerMonth: safeNum(src.retainerHoursPerMonth ?? d.retainerHoursPerMonth, 0, 400),
    retainerDiscountPct: safeNum(src.retainerDiscountPct ?? d.retainerDiscountPct, 0, 60),
  };
}

export function calculateRates(rawInput = {}) {
  const input = normalizeRateInput(rawInput);

  const annualNetTarget = roundMoney(
    input.incomeMode === "monthly" ? input.targetNetIncome * 12 : input.targetNetIncome
  );
  const monthlyNetTarget = roundMoney(annualNetTarget / 12);

  // Itemized business expenses
  const itemizedExpenses = input.expenses.map((e) => {
    const annual = roundMoney(e.cycle === "annual" ? e.amount : e.amount * 12);
    const monthly = roundMoney(annual / 12);
    return { ...e, annual, monthly };
  });
  const annualExpenses = roundMoney(itemizedExpenses.reduce((s, e) => s + e.annual, 0));
  const monthlyExpenses = roundMoney(annualExpenses / 12);

  // Retirement / Savings reserve stacked cleanly with net target before tax gross-up
  const annualSavingsReserve = roundMoney(annualNetTarget * (input.savingsPct / 100));
  const annualPersonalNeed = annualNetTarget + annualSavingsReserve;
  const annualPreTaxRaw = annualPersonalNeed / (1 - input.taxReservePct / 100);
  const annualPreTaxIncome = roundMoney(annualPreTaxRaw);
  const annualTaxReserve = roundMoney(Math.max(0, annualPreTaxIncome - annualPersonalNeed));

  // Break-even covers Net + Savings + Taxes + Business Expenses
  const annualBaseRevenue = roundMoney(annualPreTaxIncome + annualExpenses);

  // Gross revenue adds business profit margin as a true share of gross revenue
  const annualGrossRaw = (annualPreTaxRaw + annualExpenses) / (1 - input.profitMarginPct / 100);
  const annualGrossRevenue = roundMoney(annualGrossRaw);
  const annualProfitBuffer = roundMoney(Math.max(0, annualGrossRevenue - annualBaseRevenue));

  // Time & utilization economics
  const totalScheduledDays = roundMoney(52 * input.workDaysPerWeek);
  const totalOffDays = roundMoney(input.ptoDays + input.sickDays + input.publicHolidays);
  const workingDaysPerYear = Math.max(1, roundMoney(totalScheduledDays - totalOffDays));
  const workingWeeksPerYear = roundMoney(workingDaysPerYear / input.workDaysPerWeek);
  const totalWorkingHours = roundMoney(workingDaysPerYear * input.hoursPerDay);
  const utilizationPct = roundMoney(100 - input.nonBillablePct);
  const annualBillableHours = Math.max(1, roundMoney(totalWorkingHours * (utilizationPct / 100)));
  const monthlyBillableHours = roundMoney(annualBillableHours / 12);
  const billableHoursPerWeek = roundMoney(annualBillableHours / 52);
  const billableHoursPerWorkWeek = roundMoney(annualBillableHours / workingWeeksPerYear);

  // Required rates across all cadences
  const breakEvenHourlyRate = roundMoney(annualBaseRevenue / annualBillableHours);
  const recommendedHourlyRate = roundMoney(annualGrossRaw / annualBillableHours);
  const dailyRate = roundMoney(recommendedHourlyRate * 8);
  const weeklyRate = roundMoney(annualGrossRevenue / workingWeeksPerYear);
  const monthlyRate = roundMoney(annualGrossRevenue / 12);
  const effectiveNetPerHour = roundMoney(annualNetTarget / annualBillableHours);

  // 3-Tier Value-Based Quote Builder
  const quoteTiers = input.tiers.map((tier) => {
    const estimatedHours = roundMoney(input.projectHours * tier.hoursMultiplier);
    const baseCost = roundMoney(estimatedHours * breakEvenHourlyRate);
    const price = roundMoney(estimatedHours * recommendedHourlyRate * tier.valueMultiplier);
    const effectiveHourly = estimatedHours > 0 ? roundMoney(price / estimatedHours) : 0;
    const profit = roundMoney(price - baseCost);
    const marginPct = price > 0 ? roundMoney((profit / price) * 100) : 0;
    const scopeLines = tier.scope.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    return {
      ...tier,
      estimatedHours,
      baseCost,
      price,
      effectiveHourly,
      profit,
      marginPct,
      scopeLines,
    };
  });

  // Retainer Profitability Simulator
  const retainerHourlyRate = roundMoney(recommendedHourlyRate * (1 - input.retainerDiscountPct / 100));
  const retainerStandardMonthly = roundMoney(input.retainerHoursPerMonth * recommendedHourlyRate);
  const retainerMonthlyFee = roundMoney(input.retainerHoursPerMonth * retainerHourlyRate);
  const retainerMonthlyDiscount = roundMoney(retainerStandardMonthly - retainerMonthlyFee);
  const retainerAnnualFee = roundMoney(retainerMonthlyFee * 12);
  const retainerShareOfTargetPct =
    annualGrossRevenue > 0 ? roundMoney((retainerAnnualFee / annualGrossRevenue) * 100) : 0;
  const retainerMonthlyProfitAboveBreakEven = roundMoney(
    (retainerHourlyRate - breakEvenHourlyRate) * input.retainerHoursPerMonth
  );
  const maxSafeDiscountPct =
    recommendedHourlyRate > 0
      ? roundMoney(Math.max(0, ((recommendedHourlyRate - breakEvenHourlyRate) / recommendedHourlyRate) * 100))
      : 0;
  const retainerBelowBreakEven =
    input.retainerHoursPerMonth > 0 && retainerHourlyRate < breakEvenHourlyRate;
  const retainerDangerLevel =
    input.retainerHoursPerMonth <= 0
      ? "idle"
      : retainerHourlyRate < breakEvenHourlyRate
        ? "danger"
        : retainerHourlyRate < breakEvenHourlyRate * 1.1
          ? "caution"
          : "healthy";

  const breakdownSegments = [
    { id: "net", label: "Net Take-Home", color: "#047857", amount: annualNetTarget },
    { id: "savings", label: "Savings / Ret.", color: "#0f766e", amount: annualSavingsReserve },
    { id: "tax", label: "Tax Reserve", color: "#d97706", amount: annualTaxReserve },
    { id: "expenses", label: "Expenses", color: "#1d4ed8", amount: annualExpenses },
    { id: "profit", label: "Profit Buffer", color: "#475569", amount: annualProfitBuffer },
  ].map((seg) => ({
    ...seg,
    pct: annualGrossRevenue > 0 ? roundMoney((seg.amount / annualGrossRevenue) * 100) : 0,
  }));

  return {
    input,
    itemizedExpenses,
    annualNetTarget,
    monthlyNetTarget,
    annualSavingsReserve,
    annualTaxReserve,
    annualPreTaxIncome,
    annualExpenses,
    monthlyExpenses,
    annualBaseRevenue,
    annualProfitBuffer,
    annualGrossRevenue,
    totalScheduledDays,
    totalOffDays,
    workingDaysPerYear,
    workingWeeksPerYear,
    totalWorkingHours,
    utilizationPct,
    annualBillableHours,
    monthlyBillableHours,
    billableHoursPerWeek,
    billableHoursPerWorkWeek,
    breakEvenHourlyRate,
    recommendedHourlyRate,
    dailyRate,
    weeklyRate,
    monthlyRate,
    effectiveNetPerHour,
    quoteTiers,
    retainerHourlyRate,
    retainerStandardMonthly,
    retainerMonthlyFee,
    retainerMonthlyDiscount,
    retainerAnnualFee,
    retainerShareOfTargetPct,
    retainerMonthlyProfitAboveBreakEven,
    maxSafeDiscountPct,
    retainerBelowBreakEven,
    retainerDangerLevel,
    breakdownSegments,
  };
}

/** Generate utilization sensitivity points (30% to 90% in 5% steps). */
export function buildUtilizationCurveData(rawInput = {}) {
  const base = normalizeRateInput(rawInput);
  const points = [];
  for (let util = 30; util <= 90; util += 5) {
    const res = calculateRates({ ...base, nonBillablePct: 100 - util });
    points.push({
      utilizationPct: util,
      annualBillableHours: res.annualBillableHours,
      recommendedHourlyRate: res.recommendedHourlyRate,
      breakEvenHourlyRate: res.breakEvenHourlyRate,
    });
  }
  return points;
}

/** Pure SVG Stacked Horizontal Revenue Breakdown Chart. */
export function buildRevenueBreakdownSvg(result, currencyCode = "USD") {
  const cur = CURRENCIES[currencyCode] ? currencyCode : result.input.currency;
  const W = 520;
  const H = 68;
  const barY = 14;
  const barH = 28;
  const total = Math.max(1, result.annualGrossRevenue);

  let x = 0;
  const rects = [];
  result.breakdownSegments.forEach((seg) => {
    if (seg.amount <= 0) return;
    const w = (seg.amount / total) * W;
    const title = `${seg.label}: ${formatMoney(seg.amount, cur, { decimals: 0 })} (${seg.pct.toFixed(1)}%)`;
    rects.push(
      `<rect class="rc-seg" data-seg-id="${seg.id}" x="${x.toFixed(2)}" y="${barY}" width="${Math.max(0, w).toFixed(2)}" height="${barH}" fill="${seg.color}"><title>${escapeXml(title)}</title></rect>`
    );
    x += w;
  });

  const ticks = [0, 25, 50, 75, 100].map((pct) => {
    const tx = (pct / 100) * W;
    const anchor = pct === 0 ? "start" : pct === 100 ? "end" : "middle";
    return `<text x="${tx.toFixed(1)}" y="${barY + barH + 17}" text-anchor="${anchor}" fill="currentColor" opacity="0.58" font-size="10" font-family="JetBrains Mono, ui-monospace, monospace">${pct}%</text>`;
  });

  return `<svg class="rc-breakdown-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Stacked annual revenue breakdown bar" preserveAspectRatio="xMidYMid meet">
    <defs><clipPath id="rcBarClip"><rect x="0" y="${barY}" width="${W}" height="${barH}" rx="7" /></clipPath></defs>
    <rect x="0" y="${barY}" width="${W}" height="${barH}" rx="7" fill="currentColor" opacity="0.08" />
    <g clip-path="url(#rcBarClip)">${rects.join("")}</g>
    ${ticks.join("")}
  </svg>`;
}

/** Pure SVG Utilization Sensitivity Curve (Hourly Rate & Break-Even vs Utilization %). */
export function buildUtilizationCurveSvg(rawInput = {}, currencyCode = "USD") {
  const cur = CURRENCIES[currencyCode] ? currencyCode : rawInput.currency || "USD";
  const currentRes = calculateRates(rawInput);
  const pts = buildUtilizationCurveData(rawInput);
  const W = 520;
  const H = 224;
  const padL = 58;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxRate = Math.max(10, ...pts.map((p) => p.recommendedHourlyRate)) * 1.12;
  const xFor = (util) => padL + ((util - 30) / 60) * plotW;
  const yFor = (rate) => padT + plotH - (Math.min(maxRate, Math.max(0, rate)) / maxRate) * plotH;

  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const val = (maxRate * i) / 4;
    const y = yFor(val);
    gridLines.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-opacity="0.11" stroke-dasharray="${i === 0 ? "none" : "3 3"}" />`,
      `<text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="currentColor" opacity="0.62" font-size="10" font-family="JetBrains Mono, ui-monospace, monospace">${escapeXml(formatCompactMoney(val, cur))}</text>`
    );
  }

  const xLabels = [30, 45, 60, 75, 90].map((u) => {
    const x = xFor(u);
    return `<text x="${x.toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="currentColor" opacity="0.62" font-size="10" font-family="JetBrains Mono, ui-monospace, monospace">${u}%</text>`;
  });

  const recPath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xFor(p.utilizationPct).toFixed(1)},${yFor(p.recommendedHourlyRate).toFixed(1)}`)
    .join(" ");
  const bePath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xFor(p.utilizationPct).toFixed(1)},${yFor(p.breakEvenHourlyRate).toFixed(1)}`)
    .join(" ");
  const areaPath = `${recPath} L${xFor(90).toFixed(1)},${(padT + plotH).toFixed(1)} L${xFor(30).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const clampedUtil = Math.min(90, Math.max(30, currentRes.utilizationPct));
  const curX = xFor(clampedUtil);
  const curY = yFor(currentRes.recommendedHourlyRate);

  const dots = pts
    .map((p) => {
      const tip = `${p.utilizationPct}% utilization (${p.annualBillableHours} hrs/yr): ${formatMoney(p.recommendedHourlyRate, cur)}/hr target · ${formatMoney(p.breakEvenHourlyRate, cur)}/hr break-even`;
      return `<circle class="rc-curve-dot" cx="${xFor(p.utilizationPct).toFixed(1)}" cy="${yFor(p.recommendedHourlyRate).toFixed(1)}" r="4" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.5" data-util="${p.utilizationPct}" data-rate="${p.recommendedHourlyRate}" data-be="${p.breakEvenHourlyRate}" data-hrs="${p.annualBillableHours}"><title>${escapeXml(tip)}</title></circle>`;
    })
    .join("");

  return `<svg class="rc-curve-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hourly rate sensitivity curve across 30% to 90% billable utilization">
    <title>Utilization Sensitivity Curve</title>
    ${gridLines.join("")}
    ${xLabels.join("")}
    <path d="${areaPath}" fill="#1d4ed8" fill-opacity="0.08" />
    <path d="${bePath}" fill="none" stroke="#d97706" stroke-width="1.8" stroke-dasharray="5 4" stroke-linejoin="round" />
    <path d="${recPath}" fill="none" stroke="#1d4ed8" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
    <line x1="${curX.toFixed(1)}" y1="${padT}" x2="${curX.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" stroke="#047857" stroke-width="1.4" stroke-dasharray="3 3" />
    <circle cx="${curX.toFixed(1)}" cy="${curY.toFixed(1)}" r="6" fill="#047857" stroke="#ffffff" stroke-width="2">
      <title>${escapeXml(`Current ${currentRes.utilizationPct}%: ${formatMoney(currentRes.recommendedHourlyRate, cur)}/hr`)}</title>
    </circle>
    ${dots}
    <text x="${padL + plotW / 2}" y="${H - 1}" text-anchor="middle" fill="currentColor" opacity="0.5" font-size="9.5" font-family="Inter, sans-serif">Billable Utilization % (Hours Billed / Total Work Hours)</text>
  </svg>`;
}

export function compareScenarios(resA, resB) {
  const row = (label, valA, valB, kind = "money") => ({
    label,
    valA,
    valB,
    delta: roundMoney(valB - valA),
    kind,
  });
  return [
    row("Required Hourly", resA.recommendedHourlyRate, resB.recommendedHourlyRate, "money"),
    row("Break-Even Hourly", resA.breakEvenHourlyRate, resB.breakEvenHourlyRate, "money"),
    row("Daily Rate (8h)", resA.dailyRate, resB.dailyRate, "money"),
    row("Monthly Gross", resA.monthlyRate, resB.monthlyRate, "money"),
    row("Annual Gross", resA.annualGrossRevenue, resB.annualGrossRevenue, "money"),
    row("Annual Expenses", resA.annualExpenses, resB.annualExpenses, "money"),
    row("Billable Hours / Yr", resA.annualBillableHours, resB.annualBillableHours, "hours"),
    row("Utilization", resA.utilizationPct, resB.utilizationPct, "pct"),
    row("Better Tier Quote", resA.quoteTiers[1]?.price || 0, resB.quoteTiers[1]?.price || 0, "money"),
    row("Retainer Monthly", resA.retainerMonthlyFee, resB.retainerMonthlyFee, "money"),
  ];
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
    `ForgeDesk — Rate & Quote Proposal Summary (${inp.quoteTitle || "Engagement"})`,
    "======================================================================",
    `Client: ${inp.clientName || "—"}`,
    `Currency: ${cur}`,
    `Target Net Take-Home: ${m(result.annualNetTarget)}/yr (${m(result.monthlyNetTarget)}/mo)`,
    `Savings / Retirement: ${inp.savingsPct}% (${m(result.annualSavingsReserve)}/yr)`,
    `Tax Reserve: ${inp.taxReservePct}% (${m(result.annualTaxReserve)}/yr)`,
    `Business Expenses: ${m(result.annualExpenses)}/yr (${m(result.monthlyExpenses)}/mo)`,
    `Profit Margin Buffer: ${inp.profitMarginPct}% (${m(result.annualProfitBuffer)}/yr)`,
    `Capacity: ${result.workingDaysPerYear} work days (${inp.ptoDays} PTO + ${inp.sickDays} sick + ${inp.publicHolidays} holidays off) · ${result.utilizationPct}% billable = ${result.annualBillableHours} hrs/yr`,
    "",
    "Required Rates",
    "--------------",
    `Hourly Rate: ${m(result.recommendedHourlyRate)}/hr (Break-even floor: ${m(result.breakEvenHourlyRate)}/hr)`,
    `Daily Rate (8h): ${m(result.dailyRate)}/day`,
    `Weekly Rate: ${m(result.weeklyRate)}/wk`,
    `Monthly Gross: ${m(result.monthlyRate)}/mo`,
    `Annual Gross: ${m(result.annualGrossRevenue)}/yr`,
    "",
    `3-Tier Project Quote (${inp.projectHours} base hrs)`,
    "--------------------------------------------",
    ...result.quoteTiers.map(
      (t) => `${t.name}: ${m(t.price)} (${t.estimatedHours} hrs · ${m(t.effectiveHourly)}/hr eff. · ${t.marginPct}% margin)`
    ),
  ];

  if (inp.retainerHoursPerMonth > 0) {
    lines.push(
      "",
      `Monthly Retainer (${inp.retainerHoursPerMonth} hrs/mo, ${inp.retainerDiscountPct}% discount)`,
      "---------------------------------------------------",
      `Retainer Fee: ${m(result.retainerMonthlyFee)}/mo (${m(result.retainerHourlyRate)}/hr)`,
      `Annual Value: ${m(result.retainerAnnualFee)}/yr (${result.retainerShareOfTargetPct}% of annual target)`,
      `Margin vs Break-Even: ${m(result.retainerMonthlyProfitAboveBreakEven)}/mo · Max safe discount: ${result.maxSafeDiscountPct}%${result.retainerBelowBreakEven ? " [WARNING: BELOW BREAK-EVEN]" : ""}`
    );
  }
  return lines.join("\n") + "\n";
}

export function ratesToCsv(result, currencyCode) {
  const cur = CURRENCIES[currencyCode] ? currencyCode : result.input.currency;
  const rows = [
    ["Metric", "Value", "Unit / Note"],
    ["Currency", cur, "ISO 4217"],
    ["Annual Net Target", result.annualNetTarget.toFixed(2), cur],
    ["Annual Savings / Retirement", result.annualSavingsReserve.toFixed(2), `${result.input.savingsPct}%`],
    ["Annual Tax Reserve", result.annualTaxReserve.toFixed(2), `${result.input.taxReservePct}%`],
    ["Annual Business Expenses", result.annualExpenses.toFixed(2), cur],
    ["Annual Profit Buffer", result.annualProfitBuffer.toFixed(2), `${result.input.profitMarginPct}%`],
    ["Annual Gross Revenue", result.annualGrossRevenue.toFixed(2), cur],
    ["Working Days / Year", result.workingDaysPerYear, "days"],
    ["Utilization", result.utilizationPct, "%"],
    ["Annual Billable Hours", result.annualBillableHours, "hours"],
    ["Break-Even Hourly Rate", result.breakEvenHourlyRate.toFixed(2), `${cur}/hr`],
    ["Recommended Hourly Rate", result.recommendedHourlyRate.toFixed(2), `${cur}/hr`],
    ["Daily Rate (8h)", result.dailyRate.toFixed(2), `${cur}/day`],
    ["Weekly Rate", result.weeklyRate.toFixed(2), `${cur}/wk`],
    ["Monthly Gross Target", result.monthlyRate.toFixed(2), `${cur}/mo`],
    ...result.quoteTiers.map((t) => [`Quote — ${t.name}`, t.price.toFixed(2), `${t.estimatedHours} hrs / ${t.marginPct}% margin`]),
    ["Retainer Monthly Fee", result.retainerMonthlyFee.toFixed(2), `${result.input.retainerHoursPerMonth} hrs @ ${result.input.retainerDiscountPct}% off`],
    ["Retainer Hourly Rate", result.retainerHourlyRate.toFixed(2), `${cur}/hr`],
    ["Max Safe Retainer Discount", result.maxSafeDiscountPct, "%"],
  ];
  return rows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n";
}

export function ratesToQuotePdfPayload(result) {
  const cur = result.input.currency;
  const inp = result.input;
  const today = new Date().toISOString().slice(0, 10);
  const validUntil = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

  const rows = result.quoteTiers.map((t) => ({
    description: `${t.name} - ${t.subtitle || t.scopeLines[0] || "Project package"}`,
    qty: `${t.estimatedHours}h`,
    rate: `${formatMoneyPdf(t.effectiveHourly, cur)}/h`,
    amount: formatMoneyPdf(t.price, cur),
  }));

  if (inp.retainerHoursPerMonth > 0) {
    rows.push({
      description: `Optional Monthly Retainer (${inp.retainerDiscountPct}% discount)`,
      qty: `${inp.retainerHoursPerMonth}h/mo`,
      rate: `${formatMoneyPdf(result.retainerHourlyRate, cur)}/h`,
      amount: formatMoneyPdf(result.retainerMonthlyFee, cur),
    });
  }

  return {
    brand: "ForgeDesk Quote",
    title: "PROPOSAL",
    accentHex: "#1d4ed8",
    metaRows: [
      ["Project", inp.quoteTitle || "Engagement"],
      ["Date", today],
      ["Valid Until", validUntil],
      ["Currency", cur],
    ],
    leftBlock: {
      heading: "PRICING BASIS",
      lines: [
        `Hourly Rate: ${formatMoneyPdf(result.recommendedHourlyRate, cur)}/hr`,
        `Day Rate (8h): ${formatMoneyPdf(result.dailyRate, cur)}`,
        `Weekly Rate: ${formatMoneyPdf(result.weeklyRate, cur)}`,
        `Break-Even Floor: ${formatMoneyPdf(result.breakEvenHourlyRate, cur)}/hr`,
        `Utilization: ${result.utilizationPct}% (${result.annualBillableHours} hrs/yr)`,
      ],
    },
    rightBlock: {
      heading: "PREPARED FOR",
      lines: [
        inp.clientName || "Prospective Client",
        inp.quoteTitle || "Project Scope",
        `Base Estimate: ${inp.projectHours} hrs`,
      ],
    },
    tableHeaders: ["Package / Option", "Est. Hrs", "Eff. Rate", "Fee"],
    rows,
    totals: [
      ["Annual Expenses", formatMoneyPdf(result.annualExpenses, cur), false],
      ["Annual Target Gross", formatMoneyPdf(result.annualGrossRevenue, cur), false],
      ["RECOMMENDED TIER", formatMoneyPdf(result.quoteTiers[1]?.price || 0, cur), true],
    ],
    notes: "Rates account for tax reserves, retirement savings, unpaid time off, business expenses, and profit buffer. Valid for 30 days from date of issue.",
    footer: "Generated locally with ForgeDesk Rate & Quote Studio - Zero uploads.",
  };
}
