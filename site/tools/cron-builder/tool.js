// Pure Cron Builder engine for ForgeDesk: Vixie-compatible parser (5-field + 6-field seconds),
// per-field diagnostics, deterministic plain-English description, next-run simulation with
// loop guards, 24-hour timeline + 30-day activity builders, visual-builder helpers, and
// crontab / GitHub Actions YAML / systemd OnCalendar exporters.
// Zero DOM globals: safe to import in both browser ES modules and Node.js unit tests.

export const MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DOW_ABBR = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
export const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const FIELD_ORDER_STANDARD = ["minute", "hour", "dom", "month", "dow"];
export const FIELD_ORDER_SECONDS = ["second", "minute", "hour", "dom", "month", "dow"];

export const FIELD_DEFS = {
  second: { key: "second", label: "Second", short: "SEC", min: 0, max: 59, stepMax: 59, names: null, unit: "second" },
  minute: { key: "minute", label: "Minute", short: "MIN", min: 0, max: 59, stepMax: 59, names: null, unit: "minute" },
  hour: { key: "hour", label: "Hour", short: "HOUR", min: 0, max: 23, stepMax: 23, names: null, unit: "hour" },
  dom: { key: "dom", label: "Day of month", short: "DOM", min: 1, max: 31, stepMax: 31, names: null, unit: "day" },
  month: { key: "month", label: "Month", short: "MON", min: 1, max: 12, stepMax: 12, names: MONTH_ABBR, unit: "month" },
  dow: { key: "dow", label: "Day of week", short: "DOW", min: 0, max: 6, maxInput: 7, stepMax: 7, names: DOW_ABBR, unit: "weekday" },
};

export const MACROS = {
  "@yearly": "0 0 1 1 *",
  "@annually": "0 0 1 1 *",
  "@monthly": "0 0 1 * *",
  "@weekly": "0 0 * * 0",
  "@daily": "0 0 * * *",
  "@midnight": "0 0 * * *",
  "@hourly": "0 * * * *",
};

export const MACRO_LIST = [
  { macro: "@yearly", alias: "@annually", meaning: "Once a year at midnight on January 1", expr: "0 0 1 1 *" },
  { macro: "@monthly", alias: "", meaning: "Once a month at midnight on the 1st", expr: "0 0 1 * *" },
  { macro: "@weekly", alias: "", meaning: "Once a week at midnight on Sunday", expr: "0 0 * * 0" },
  { macro: "@daily", alias: "@midnight", meaning: "Once a day at midnight", expr: "0 0 * * *" },
  { macro: "@hourly", alias: "", meaning: "Once an hour at minute 0", expr: "0 * * * *" },
];

export const PRESETS = [
  { id: "every-minute", label: "Every minute", expr: "* * * * *", category: "Frequent", note: "Runs at the start of every minute, all day." },
  { id: "every-5-min", label: "Every 5 minutes", expr: "*/5 * * * *", category: "Frequent", note: "12 runs per hour, around the clock." },
  { id: "every-10-min", label: "Every 10 minutes", expr: "*/10 * * * *", category: "Frequent", note: "Six runs per hour." },
  { id: "every-15-min", label: "Every 15 minutes", expr: "*/15 * * * *", category: "Frequent", note: "Four runs per hour." },
  { id: "hourly", label: "Every hour", expr: "0 * * * *", category: "Frequent", note: "Top of every hour (minute 0)." },
  { id: "every-10-sec", label: "Every 10 seconds", expr: "*/10 * * * * *", category: "Frequent", mode: "seconds", note: "6-field seconds mode — needs a seconds-aware scheduler." },
  { id: "business-hours", label: "Business hours (weekdays)", expr: "*/15 9-17 * * 1-5", category: "Business", note: "Every 15 minutes, 09:00–17:59, Monday to Friday." },
  { id: "weekdays-0830", label: "Weekdays at 08:30", expr: "30 8 * * 1-5", category: "Business", note: "Morning stand-up or report, Monday to Friday." },
  { id: "daily-0900", label: "Daily at 09:00", expr: "0 9 * * *", category: "Business", note: "One run every day at 09:00." },
  { id: "weekdays-noon", label: "Weekdays at noon", expr: "0 12 * * 1-5", category: "Business", note: "Midday sync, Monday to Friday." },
  { id: "weekly-monday", label: "Weekly on Monday 09:00", expr: "0 9 * * 1", category: "Calendar", note: "Monday morning digest." },
  { id: "monthly-first", label: "Monthly on the 1st", expr: "0 6 1 * *", category: "Calendar", note: "06:00 on the first day of every month." },
  { id: "first-and-15th", label: "1st & 15th at midnight", expr: "0 0 1,15 * *", category: "Calendar", note: "Payroll or invoicing twice a month." },
  { id: "quarterly", label: "Quarterly (Jan/Apr/Jul/Oct)", expr: "0 3 1 1,4,7,10 *", category: "Calendar", note: "03:00 on the first day of each quarter." },
  { id: "yearly", label: "Yearly (Jan 1)", expr: "0 0 1 1 *", category: "Calendar", note: "Midnight on January 1." },
  { id: "sunday-late", label: "Sunday at 23:30", expr: "30 23 * * 0", category: "Calendar", note: "Weekend maintenance window." },
  { id: "dom-or-dow", label: "1st of month OR Mondays", expr: "0 9 1 * 1", category: "Edge cases", note: "Shows Vixie OR logic when both day fields are restricted." },
  { id: "leap-day", label: "Leap day (Feb 29)", expr: "0 0 29 2 *", category: "Edge cases", note: "Only fires in leap years — start in 2097 to see the 8-year gap." },
  { id: "new-years-eve", label: "New Year's Eve 23:45", expr: "45 23 31 12 *", category: "Edge cases", note: "Tests the December-to-January year boundary." },
];

export const CHEAT_SHEET = {
  fields: [
    { field: "Second (6-field only)", values: "0–59", names: "—" },
    { field: "Minute", values: "0–59", names: "—" },
    { field: "Hour", values: "0–23", names: "—" },
    { field: "Day of month", values: "1–31", names: "—" },
    { field: "Month", values: "1–12", names: "JAN–DEC" },
    { field: "Day of week", values: "0–7 (0 and 7 = Sunday)", names: "SUN–SAT" },
  ],
  operators: [
    { token: "*", meaning: "Every value in the field's range." },
    { token: ",", meaning: "List: 0,15,30,45 matches any listed value." },
    { token: "-", meaning: "Range: 9-17 matches every value from 9 through 17." },
    { token: "/", meaning: "Step: */15 means every 15th value from the range start." },
  ],
};

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function pad2(n) {
  return String(Math.trunc(Math.abs(Number(n)))).padStart(2, "0");
}

export function toValidDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  if (typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === "string" && value.trim()) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function ordinal(n) {
  const v = Math.abs(Math.trunc(Number(n)));
  const mod100 = v % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${v}th`;
  const mod10 = v % 10;
  if (mod10 === 1) return `${v}st`;
  if (mod10 === 2) return `${v}nd`;
  if (mod10 === 3) return `${v}rd`;
  return `${v}th`;
}

export function formatList(items) {
  const arr = (items || []).map(String);
  if (arr.length === 0) return "";
  if (arr.length === 1) return arr[0];
  if (arr.length === 2) return `${arr[0]} and ${arr[1]}`;
  return `${arr.slice(0, -1).join(", ")}, and ${arr[arr.length - 1]}`;
}

function formatNumberList(nums) {
  return formatList(nums.map((n) => String(n)));
}

function shortList(vals, max = 20, fmt = String) {
  const arr = vals || [];
  const head = arr.slice(0, max).map(fmt).join(", ");
  return arr.length > max ? `${head}, … (+${arr.length - max} more)` : head;
}

function isFullSet(values, min, max) {
  if (!values || values.length !== max - min + 1) return false;
  return values[0] === min && values[values.length - 1] === max;
}

function contiguousRanges(nums) {
  const ranges = [];
  for (const n of nums) {
    if (ranges.length && n === ranges[ranges.length - 1][1] + 1) ranges[ranges.length - 1][1] = n;
    else ranges.push([n, n]);
  }
  return ranges;
}

function formatRangeOrList(nums, fmt = (v) => String(v)) {
  const ranges = contiguousRanges(nums);
  if (ranges.length === 1 && nums.length >= 3) return `${fmt(ranges[0][0])} through ${fmt(ranges[0][1])}`;
  return formatList(nums.map(fmt));
}

function starStep(raw) {
  const m = /^\*\/(\d+)$/.exec(String(raw ?? "").trim());
  if (!m) return null;
  const n = Number(m[1]);
  return n > 1 ? n : null;
}

export function formatOffset(offsetMinutes) {
  const mins = Math.round(Number(offsetMinutes) || 0);
  const sign = mins < 0 ? "-" : "+";
  const abs = Math.abs(mins);
  return `UTC${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

export function formatRelative(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "now";
  const totalSec = Math.floor(n / 1000);
  if (totalSec < 1) return "less than 1 sec";
  if (totalSec < 60) return `${totalSec} sec`;
  const days = Math.floor(totalSec / 86400);
  if (days >= 365) {
    const years = Math.floor(days / 365);
    const months = Math.floor((days % 365) / 30);
    return months > 0 ? `${years} yr ${months} mo` : `${years} yr`;
  }
  if (days > 0) {
    const hours = Math.floor((totalSec % 86400) / 3600);
    const dayLabel = `${days} day${days === 1 ? "" : "s"}`;
    return hours > 0 ? `${dayLabel} ${hours} hr` : dayLabel;
  }
  const hours = Math.floor(totalSec / 3600);
  if (hours > 0) {
    const mins = Math.floor((totalSec % 3600) / 60);
    return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs > 0 ? `${mins} min ${secs} sec` : `${mins} min`;
}

/* ------------------------------------------------------------------ */
/* Field + expression parsing                                          */
/* ------------------------------------------------------------------ */

function resolveValue(token, def) {
  const t = String(token ?? "").trim();
  if (!t) return { error: { code: "MISSING", message: `Missing value in the ${def.label.toLowerCase()} field.` } };
  if (/^\d+$/.test(t)) {
    const n = Number(t);
    const hi = def.maxInput ?? def.max;
    if (!Number.isFinite(n) || n < def.min || n > hi) {
      return { error: { code: "OUT_OF_RANGE", message: `Value ${t} is out of range for ${def.label.toLowerCase()} (${def.min}–${hi}).` } };
    }
    return { value: n };
  }
  const upper = t.toUpperCase();
  // Quartz-only tokens (L, LW, 15W, 5L) get a targeted explanation instead of a generic error.
  if (def.key === "dom" && /^\d+W$/i.test(t)) {
    return { error: { code: "QUARTZ_NEAREST", message: `Quartz-style "W" (nearest weekday) is not supported in Vixie cron. Use a plain day number.` } };
  }
  if (def.key === "dom" && /^(L|LW)$/i.test(t)) {
    return { error: { code: "QUARTZ_LAST", message: `Quartz-style "L" (last day of month) is not supported in Vixie cron. Schedule days 28–31 and check the date inside your job.` } };
  }
  if (def.key === "dow" && /^(L|\d+L)$/i.test(t)) {
    return { error: { code: "QUARTZ_LAST_DOW", message: `Quartz-style "L" (last weekday of month) is not supported in Vixie cron.` } };
  }
  if (def.names) {
    const idx = def.names.indexOf(upper);
    if (idx !== -1) return { value: def.key === "month" ? idx + 1 : idx };
    if (/^[A-Za-z]+$/.test(t)) {
      return { error: { code: "BAD_NAME", message: `Unknown ${def.unit} name "${t}". Use ${def.names[0]}–${def.names[def.names.length - 1]}.` } };
    }
    return { error: { code: "BAD_TOKEN", message: `Unexpected token "${t}" in the ${def.label.toLowerCase()} field.` } };
  }
  if (/^[A-Za-z]+$/.test(t)) {
    return { error: { code: "NOT_NUMBER", message: `"${t}" is not a number. The ${def.label.toLowerCase()} field accepts ${def.min}–${def.maxInput ?? def.max} only.` } };
  }
  return { error: { code: "BAD_TOKEN", message: `Unexpected token "${t}" in the ${def.label.toLowerCase()} field.` } };
}

/**
 * Parse a single cron field token. Returns sorted, de-duplicated canonical values
 * (weekday 7 folds into 0) plus a precise error object when invalid.
 */
export function parseField(rawInput, fieldKey) {
  const def = FIELD_DEFS[fieldKey];
  if (!def) return { key: fieldKey, raw: String(rawInput ?? ""), ok: false, values: [], error: { code: "UNKNOWN_FIELD", message: `Unknown field "${fieldKey}".` }, star: false, kind: "list", step: null };
  const raw = String(rawInput ?? "").trim();
  const base = { key: fieldKey, raw, ok: false, values: [], error: null, star: raw.startsWith("*"), kind: "list", step: null };
  const fail = (code, message) => ({ ...base, error: { code, message } });

  if (!raw) return fail("EMPTY", `The ${def.label.toLowerCase()} field is empty.`);
  if (raw.includes("?")) return fail("QUARTZ_QUESTION", `Quartz-style "?" is not part of Vixie cron — use "*" for "every".`);
  if (raw.includes("#")) return fail("QUARTZ_HASH", `Quartz-style "#" (nth weekday of month) is not supported in Vixie cron.`);
  const badChar = /[^0-9A-Za-z*,/-]/.exec(raw);
  if (badChar) return fail("BAD_CHAR", `Unexpected character "${badChar[0]}" in the ${def.label.toLowerCase()} field.`);

  const parts = raw.split(",");
  if (parts.some((p) => p === "")) return fail("EMPTY_ITEM", `Empty list item in "${raw}" — remove the extra comma.`);

  const out = new Set();
  let hasSlash = false;
  let hasDash = false;
  let itemStep = null;
  const hiLimit = def.maxInput ?? def.max;

  for (const item of parts) {
    const slashParts = item.split("/");
    if (slashParts.length > 2) return fail("STEP_SYNTAX", `Too many "/" separators in "${item}". Use at most one step.`);
    const basePart = slashParts[0];
    let step = null;
    if (slashParts.length === 2) {
      hasSlash = true;
      const stepStr = slashParts[1];
      if (stepStr === "") return fail("STEP_MISSING", `Missing step value after "/" in "${item}".`);
      if (!/^\d+$/.test(stepStr)) return fail("STEP_INVALID", `Step "${stepStr}" in "${item}" must be a whole number.`);
      step = Number(stepStr);
      if (step < 1) return fail("STEP_ZERO", `Step must be at least 1 in "${item}".`);
      if (step > def.stepMax) return fail("STEP_RANGE", `Step ${step} is too large for ${def.label.toLowerCase()} (1–${def.stepMax}).`);
      if (basePart === "") return fail("STEP_BASE_MISSING", `Missing value before "/" in "${item}".`);
    }

    let lo;
    let hi;
    if (basePart === "*") {
      lo = def.min;
      hi = hiLimit;
    } else if (basePart.includes("-")) {
      hasDash = true;
      const dashParts = basePart.split("-");
      if (dashParts.length !== 2) return fail("RANGE_SYNTAX", `Invalid range "${basePart}" in "${item}". Use start-end, for example 9-17.`);
      if (dashParts[0] === "") return fail("RANGE_START_MISSING", `Range start is missing before "-" in "${item}".`);
      if (dashParts[1] === "") return fail("RANGE_END_MISSING", `Range end is missing after "-" in "${item}".`);
      if (dashParts[0] === "*" || dashParts[1] === "*") return fail("RANGE_WILDCARD", `Wildcard "*" cannot be part of a range in "${item}".`);
      const a = resolveValue(dashParts[0], def);
      if (a.error) return { ...base, error: a.error };
      const b = resolveValue(dashParts[1], def);
      if (b.error) return { ...base, error: b.error };
      if (a.value > b.value) {
        return fail("RANGE_ORDER", `Range start ${dashParts[0]} is greater than range end ${dashParts[1]} in "${item}". Ranges must run from low to high.`);
      }
      lo = a.value;
      hi = b.value;
    } else {
      if (basePart === "") return fail("MISSING_VALUE", `Missing value in "${item}".`);
      const a = resolveValue(basePart, def);
      if (a.error) return { ...base, error: a.error };
      lo = a.value;
      hi = step !== null ? hiLimit : a.value;
    }

    const stride = step === null ? 1 : step;
    for (let v = lo; v <= hi; v += stride) {
      out.add(def.key === "dow" && v === 7 ? 0 : v);
    }
    if (parts.length === 1 && step !== null) itemStep = step;
  }

  const values = [...out].sort((a, b) => a - b);
  let kind;
  if (raw === "*") kind = "all";
  else if (hasSlash) kind = "step";
  else if (hasDash && parts.length === 1) kind = "range";
  else if (parts.length > 1) kind = "list";
  else kind = "single";

  return { ...base, ok: true, values, kind, step: hasSlash ? itemStep : null };
}

function parseMacro(raw, mode) {
  const parts = raw.split(/\s+/);
  const macro = parts[0].toLowerCase();
  if (parts.length > 1) {
    return { error: { field: "Expression", key: "expression", code: "MACRO_EXTRA", message: `Macro ${macro} must be used on its own (found extra text after it).` } };
  }
  if (macro === "@reboot") {
    return { error: { field: "Expression", key: "expression", code: "MACRO_REBOOT", message: `"@reboot" runs once when the cron daemon starts — it has no calendar schedule to preview.` } };
  }
  if (!Object.prototype.hasOwnProperty.call(MACROS, macro)) {
    return { error: { field: "Expression", key: "expression", code: "UNKNOWN_MACRO", message: `Unknown macro "${parts[0]}". Supported: @yearly, @annually, @monthly, @weekly, @daily, @midnight, @hourly.` } };
  }
  const expanded = `${mode === "seconds" ? "0 " : ""}${MACROS[macro]}`;
  return { macro, expanded };
}

/**
 * Parse a full cron expression.
 * mode: "standard" (5 fields: minute hour dom month dow) or "seconds" (6 fields, leading seconds).
 */
export function parseCron(expression, { mode = "standard" } = {}) {
  const modeNorm = mode === "seconds" ? "seconds" : "standard";
  const order = modeNorm === "seconds" ? FIELD_ORDER_SECONDS : FIELD_ORDER_STANDARD;
  const raw = String(expression ?? "").trim();
  const result = {
    ok: false,
    mode: modeNorm,
    hasSeconds: modeNorm === "seconds",
    raw,
    normalized: raw.replace(/\s+/g, " "),
    macro: null,
    fields: {},
    fieldResults: {},
    values: {},
    sets: {},
    flags: {},
    errors: [],
    error: null,
    warnings: [],
  };
  const failOut = (err) => {
    result.errors = [err];
    result.error = err.message;
    return result;
  };
  if (!raw) return failOut({ field: "Expression", key: "expression", code: "EMPTY_EXPR", message: "Enter a cron expression to build and preview." });

  let tokens;
  if (raw.startsWith("@")) {
    const m = parseMacro(raw, modeNorm);
    if (m.error) return failOut(m.error);
    result.macro = m.macro;
    result.normalized = m.expanded;
    tokens = m.expanded.split(" ");
  } else {
    tokens = raw.split(/\s+/);
    if (tokens.length !== order.length) {
      const humanOrder = modeNorm === "seconds" ? "second minute hour day month weekday" : "minute hour day month weekday";
      let msg;
      if (modeNorm === "standard" && tokens.length === 6) {
        msg = "Expected 5 fields (minute hour day month weekday) but found 6. If the first field is seconds, switch to 6-field seconds mode.";
      } else if (modeNorm === "seconds" && tokens.length === 5) {
        msg = "Expected 6 fields (second minute hour day month weekday) but found 5. Switch to standard 5-field mode or add a seconds field at the front.";
      } else {
        msg = `Expected ${order.length} fields (${humanOrder}) but found ${tokens.length}.`;
      }
      return failOut({ field: "Expression", key: "expression", code: "FIELD_COUNT", message: msg });
    }
    result.normalized = tokens.join(" ");
  }

  const errors = [];
  order.forEach((key, i) => {
    const token = tokens[i];
    result.fields[key] = token;
    const fr = parseField(token, key);
    result.fieldResults[key] = fr;
    if (!fr.ok) errors.push({ field: FIELD_DEFS[key].label, key, ...fr.error });
  });
  if (errors.length) {
    result.errors = errors;
    result.error = errors.length === 1 ? errors[0].message : `${errors[0].message} (+${errors.length - 1} more field error${errors.length - 1 === 1 ? "" : "s"})`;
    return result;
  }

  const values = {};
  const sets = {};
  order.forEach((key) => {
    const vals = result.fieldResults[key].values.slice();
    values[key] = vals;
    sets[key] = new Set(vals);
  });
  if (modeNorm === "standard") {
    values.second = [0];
    sets.second = new Set([0]);
  }

  const domRaw = result.fields.dom;
  const dowRaw = result.fields.dow;
  const domStar = domRaw.startsWith("*");
  const dowStar = dowRaw.startsWith("*");
  const domPlainStar = domRaw === "*";
  const dowPlainStar = dowRaw === "*";
  const domRestricted = !domStar;
  const dowRestricted = !dowStar;
  let dayRule;
  if (domPlainStar && dowPlainStar) dayRule = "all";
  else if (domRestricted && dowRestricted) dayRule = "or";
  else dayRule = "and";

  result.ok = true;
  result.values = values;
  result.sets = sets;
  result.flags = { domStar, dowStar, domPlainStar, dowPlainStar, domRestricted, dowRestricted, dayRule };
  result.warnings = collectWarnings(result);
  return result;
}

function collectWarnings(parsed) {
  const warnings = [];
  const f = parsed.flags;
  const doms = parsed.values.dom;
  const months = parsed.values.month;

  const impossible = detectImpossible(parsed);
  if (impossible) warnings.push({ code: "NEVER_RUNS", level: "warn", message: impossible.message });

  if (f.dayRule === "or") {
    warnings.push({
      code: "OR_RULE",
      level: "info",
      message: "Both day-of-month and day-of-week are restricted, so Vixie cron uses OR: the job runs when either field matches.",
    });
  } else if ((f.domStar && !f.domPlainStar) || (f.dowStar && !f.dowPlainStar)) {
    warnings.push({
      code: "STAR_STEP_AND",
      level: "info",
      message: "A day field starting with * (such as */2) counts as unrestricted in Vixie cron, so day-of-month and day-of-week are ANDed here.",
    });
  }

  if (doms.includes(31)) {
    warnings.push({ code: "DOM_31", level: "info", message: "Day 31 is skipped in months with only 30 days (and in February)." });
  } else if (doms.includes(30)) {
    warnings.push({ code: "DOM_30", level: "info", message: "Day 30 is skipped in February." });
  }
  if (doms.includes(29) && months.includes(2) && f.dayRule !== "or") {
    warnings.push({ code: "LEAP_DAY", level: "info", message: "February 29 exists only in leap years, so some gaps between runs can span several years." });
  }
  return warnings;
}

/**
 * Detect schedules that can never fire (for example day 31 in February with AND semantics).
 */
export function detectImpossible(parsed) {
  if (!parsed || !parsed.ok) return null;
  const maxDays = { 1: 31, 2: 29, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 };
  const months = parsed.values.month;
  const doms = parsed.values.dom;
  if (parsed.flags.dayRule === "or") return null;
  const possible = months.some((m) => doms.some((d) => d <= maxDays[m]));
  if (possible) return null;
  const monthList = formatList(months.map((m) => MONTH_NAMES[m - 1]));
  const maxAllowed = Math.max(...months.map((m) => maxDays[m]));
  const dayList = shortList(doms, 8);
  return {
    message: `This schedule can never run: ${monthList} ${months.length === 1 ? "never has" : "never have"} day${doms.length === 1 ? "" : "s"} ${dayList} (the latest possible day is ${maxAllowed}).`,
  };
}

/* ------------------------------------------------------------------ */
/* Plain-English description                                           */
/* ------------------------------------------------------------------ */

function hhmm(h, m) {
  return `${pad2(h)}:${pad2(m)}`;
}

function formatHourWindow(hours) {
  const ranges = contiguousRanges(hours);
  if (ranges.length === 1) return `${pad2(ranges[0][0])}:00–${pad2(ranges[0][1])}:59`;
  return `hours ${formatRangeOrList(hours)}`;
}

function formatHourRef(hours) {
  if (hours.length === 1) return `hour ${pad2(hours[0])}`;
  return `hours ${formatRangeOrList(hours, (h) => pad2(h))}`;
}

/**
 * Deterministic time-of-day phrase ("Every 15 minutes during 09:00–17:59", "At 09:00", ...).
 */
export function describeTime(parsed) {
  if (!parsed || !parsed.ok) return "";
  const hasSeconds = parsed.hasSeconds;
  const secs = parsed.values.second.slice().sort((a, b) => a - b);
  const mins = parsed.values.minute.slice().sort((a, b) => a - b);
  const hrs = parsed.values.hour.slice().sort((a, b) => a - b);
  const minAll = isFullSet(mins, 0, 59);
  const hourAll = isFullSet(hrs, 0, 23);
  const secAll = !hasSeconds || isFullSet(secs, 0, 59);
  const mStep = starStep(parsed.fields.minute);
  const sStep = hasSeconds ? starStep(parsed.fields.second) : null;

  if (hasSeconds && minAll && hourAll) {
    if (secAll) return "Every second";
    if (sStep) return `Every ${sStep} seconds`;
    return `At second${secs.length === 1 ? "" : "s"} ${formatNumberList(secs)} of every minute`;
  }

  let core;
  if (minAll && hourAll) {
    core = "Every minute";
  } else if (hourAll) {
    if (mStep) core = `Every ${mStep} minutes`;
    else if (mins.length === 1) core = `At minute ${mins[0]} of every hour`;
    else core = `At minutes ${formatNumberList(mins)} of every hour`;
  } else if (minAll) {
    core = `Every minute during ${formatHourWindow(hrs)}`;
  } else if (mStep) {
    core = `Every ${mStep} minutes during ${formatHourWindow(hrs)}`;
  } else if (hrs.length === 1 && mins.length === 1) {
    core = `At ${hhmm(hrs[0], mins[0])}`;
  } else if (mins.length === 1) {
    if (hrs.length <= 6) core = `At ${formatList(hrs.map((h) => hhmm(h, mins[0])))}`;
    else core = `At minute ${mins[0]} of ${formatHourRef(hrs)}`;
  } else if (hrs.length === 1) {
    core = `At ${formatList(mins.map((m) => hhmm(hrs[0], m)))}`;
  } else if (hrs.length * mins.length <= 6) {
    const times = [];
    hrs.forEach((h) => mins.forEach((m) => times.push(hhmm(h, m))));
    core = `At ${formatList(times)}`;
  } else {
    core = `At minutes ${formatNumberList(mins)} of ${formatHourRef(hrs)}`;
  }

  if (!hasSeconds) return core;

  if (secAll) {
    if (core.startsWith("Every ")) return `${core} (every second)`;
    return `Every second at ${core.slice(3)}`;
  }

  const explicitTimes = core.startsWith("At ") && !core.includes(" of ");
  if (explicitTimes && hrs.length * mins.length <= 6 && hrs.length * mins.length * secs.length <= 8) {
    const times = [];
    hrs.forEach((h) => mins.forEach((m) => secs.forEach((s) => times.push(`${hhmm(h, m)}:${pad2(s)}`))));
    return `At ${formatList(times)}`;
  }
  if (sStep) return `${core}, every ${sStep} seconds`;
  return `${core}, at second${secs.length === 1 ? "" : "s"} ${formatNumberList(secs)}`;
}

function domPhrase(parsed) {
  const raw = parsed.fields.dom;
  const vals = parsed.values.dom;
  if (isFullSet(vals, 1, 31)) return "every day of the month";
  const stepM = /^\*\/(\d+)$/.exec(raw);
  if (stepM && Number(stepM[1]) > 1) return `every ${ordinal(Number(stepM[1]))} day of the month`;
  const startM = /^(\d+)\/(\d+)$/.exec(raw);
  if (startM && Number(startM[2]) > 1) return `every ${ordinal(Number(startM[2]))} day of the month starting on the ${ordinal(Number(startM[1]))}`;
  if (vals.length === 1) return `the ${ordinal(vals[0])} of the month`;
  const rangeM = /^(\d+)-(\d+)$/.exec(raw);
  if (rangeM && Number(rangeM[2]) - Number(rangeM[1]) >= 2) return `days ${Number(rangeM[1])} through ${Number(rangeM[2])} of the month`;
  if (vals.length === 2) return `the ${ordinal(vals[0])} and ${ordinal(vals[1])} of the month`;
  return `days ${formatNumberList(vals)} of the month`;
}

function dowPhrase(parsed) {
  const vals = parsed.values.dow;
  if (vals.length === 7) return "every day of the week";
  if (vals.length === 5 && vals.join(",") === "1,2,3,4,5") return "Monday through Friday";
  if (vals.length === 2 && vals[0] === 0 && vals[1] === 6) return "Saturday and Sunday";
  const ranges = contiguousRanges(vals);
  if (ranges.length === 1 && vals.length >= 3) return `${DOW_NAMES[ranges[0][0]]} through ${DOW_NAMES[ranges[0][1]]}`;
  return formatList(vals.map((v) => DOW_NAMES[v]));
}

function describeDay(parsed) {
  const f = parsed.flags;
  const domPlain = parsed.fields.dom === "*";
  const dowPlain = parsed.fields.dow === "*";
  if (domPlain && dowPlain) return null;
  const domP = domPhrase(parsed);
  const dowP = dowPhrase(parsed);
  const domUsed = !f.domStar;
  const dowUsed = !f.dowStar;
  if (domUsed && dowUsed) {
    return `on ${domP} OR on ${dowP} (Vixie cron runs when either matches)`;
  }
  const parts = [];
  if (!domPlain) parts.push(`on ${domP}`);
  if (!dowPlain) parts.push(`on ${dowP}`);
  return parts.join(" AND ");
}

function describeMonth(parsed) {
  const vals = parsed.values.month;
  if (isFullSet(vals, 1, 12)) return null;
  const ranges = contiguousRanges(vals);
  if (ranges.length === 1 && vals.length >= 3) return `in ${MONTH_NAMES[ranges[0][0] - 1]} through ${MONTH_NAMES[ranges[0][1] - 1]}`;
  return `in ${formatList(vals.map((m) => MONTH_NAMES[m - 1]))}`;
}

/**
 * Build the deterministic plain-English description. Handles Vixie OR semantics honestly.
 */
export function describeCron(parsed) {
  if (!parsed || !parsed.ok) {
    return { text: "", time: "", day: null, month: null, dayRule: "none", notes: [] };
  }
  const time = describeTime(parsed);
  const day = describeDay(parsed);
  const month = describeMonth(parsed);
  let text = time;
  if (day && month && day.includes("(")) {
    // Keep the OR parenthetical at the end: "At 00:00 in December, on the 31st OR on Friday (…)."
    text = `${time} ${month}, ${day}.`;
  } else {
    if (day) text += `, ${day}`;
    if (month) text += ` ${month}`;
    text += ".";
  }
  return {
    text,
    time,
    day,
    month,
    dayRule: parsed.flags.dayRule,
    notes: parsed.warnings.map((w) => w.message),
  };
}

/**
 * Explain a single field token in plain English for the breakdown table.
 */
export function explainField(raw, key) {
  const def = FIELD_DEFS[key];
  if (!def) return "";
  const fr = parseField(raw, key);
  if (!fr.ok) return fr.error.message;
  const vals = fr.values;
  const full = isFullSet(vals, def.min, def.max);
  const step = starStep(raw);

  const explainList = (list, max = 20) => (list.length > max ? shortList(list, max) : formatList(list.map(String)));

  if (key === "second") {
    if (full) return "Every second";
    if (step) return `Every ${step} seconds (at ${shortList(vals, 12)})`;
    return `At second${vals.length === 1 ? "" : "s"} ${explainList(vals)}`;
  }
  if (key === "minute") {
    if (full) return "Every minute";
    if (step) return `Every ${step} minutes (at ${shortList(vals, 12)})`;
    if (vals.length === 1) return `At minute ${vals[0]} of every hour`;
    return `At minutes ${explainList(vals)} of every hour`;
  }
  if (key === "hour") {
    if (full) return "Every hour (00–23)";
    if (step) return `Every ${step} hours (at ${shortList(vals, 12, (v) => pad2(v))})`;
    if (vals.length === 1) return `Hour ${pad2(vals[0])} (${pad2(vals[0])}:00–${pad2(vals[0])}:59)`;
    return `Hours ${formatRangeOrList(vals, (v) => pad2(v))}`;
  }
  if (key === "dom") {
    if (full) return "Every day of the month";
    if (step) return `Every ${ordinal(step)} day of the month (${shortList(vals, 10, (v) => pad2(v))})`;
    const startM = /^(\d+)\/(\d+)$/.exec(fr.raw);
    if (startM) return `Every ${ordinal(Number(startM[2]))} day starting on the ${ordinal(Number(startM[1]))} (${shortList(vals, 10)})`;
    if (vals.length === 1) return `The ${ordinal(vals[0])} of the month`;
    const rangeM = /^(\d+)-(\d+)$/.exec(fr.raw);
    if (rangeM) return `Days ${Number(rangeM[1])} through ${Number(rangeM[2])} of the month`;
    return `Days ${explainList(vals, 16)} of the month`;
  }
  if (key === "month") {
    if (full) return "Every month (January–December)";
    if (step) return `Every ${ordinal(step)} month (${shortList(vals, 12, (m) => MONTH_SHORT[m - 1])})`;
    if (vals.length === 1) return `Only in ${MONTH_NAMES[vals[0] - 1]}`;
    return `Months ${formatRangeOrList(vals, (m) => MONTH_NAMES[m - 1])}`;
  }
  // dow
  if (full) return "Every day of the week (Sunday–Saturday)";
  if (step) return `Every ${ordinal(step)} day of the week (${shortList(vals, 7, (d) => DOW_SHORT[d])})`;
  if (vals.length === 1) return `Only on ${DOW_NAMES[vals[0]]}`;
  if (vals.length === 2 && vals[0] === 0 && vals[1] === 6) return "Days Saturday and Sunday";
  return `Days ${formatRangeOrList(vals, (d) => DOW_NAMES[d])}`;
}

/* ------------------------------------------------------------------ */
/* Timezone-aware date helpers                                         */
/* ------------------------------------------------------------------ */

function makeZonedDate(tz, y, mo, d, h, mi, s) {
  if (tz === "utc") return new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  const dt = new Date(y, mo - 1, d, h, mi, s);
  dt.setMilliseconds(0);
  return dt;
}

/** Build an absolute Date from wall-clock parts in UTC or browser-local time. */
export function buildZonedDate(year, month, day, hour = 0, minute = 0, second = 0, timezone = "utc") {
  return makeZonedDate(timezone === "local" ? "local" : "utc", year, month, day, hour, minute, second);
}

const ZONE_OPS = {
  utc: {
    year: (d) => d.getUTCFullYear(),
    month: (d) => d.getUTCMonth() + 1,
    day: (d) => d.getUTCDate(),
    hour: (d) => d.getUTCHours(),
    minute: (d) => d.getUTCMinutes(),
    second: (d) => d.getUTCSeconds(),
    dow: (d) => d.getUTCDay(),
    offsetMinutes: () => 0,
  },
  local: {
    year: (d) => d.getFullYear(),
    month: (d) => d.getMonth() + 1,
    day: (d) => d.getDate(),
    hour: (d) => d.getHours(),
    minute: (d) => d.getMinutes(),
    second: (d) => d.getSeconds(),
    dow: (d) => d.getDay(),
    offsetMinutes: (d) => -d.getTimezoneOffset(),
  },
};

/** Wall-clock components of a Date in UTC or browser-local time. */
export function getZonedParts(date, timezone = "utc") {
  const d = toValidDate(date);
  if (!d) return null;
  const tz = timezone === "local" ? "local" : "utc";
  const ops = ZONE_OPS[tz];
  const y = ops.year(d);
  const mo = ops.month(d);
  const day = ops.day(d);
  const h = ops.hour(d);
  const mi = ops.minute(d);
  const s = ops.second(d);
  const dow = ops.dow(d);
  const offsetMinutes = ops.offsetMinutes(d);
  return {
    year: y,
    month: mo,
    day,
    hour: h,
    minute: mi,
    second: s,
    dow,
    weekday: DOW_NAMES[dow],
    weekdayShort: DOW_SHORT[dow],
    monthName: MONTH_NAMES[mo - 1],
    monthShort: MONTH_SHORT[mo - 1],
    offsetMinutes,
    offsetLabel: formatOffset(offsetMinutes),
    dateIso: `${y}-${pad2(mo)}-${pad2(day)}`,
    timeLabel: `${pad2(h)}:${pad2(mi)}:${pad2(s)}`,
  };
}

/** Human-readable date-time string with timezone offset label. */
export function formatZonedDateTime(date, timezone = "local") {
  const p = getZonedParts(date, timezone);
  if (!p) return "";
  return `${p.weekdayShort}, ${p.day} ${p.monthShort} ${p.year}, ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)} (${p.offsetLabel})`;
}

/* ------------------------------------------------------------------ */
/* Next-run simulation                                                 */
/* ------------------------------------------------------------------ */

function findNextRun(parsed, fromMs, tz) {
  const ops = ZONE_OPS[tz];
  const hasSeconds = parsed.hasSeconds;
  const minSet = parsed.sets.minute;
  const hourSet = parsed.sets.hour;
  const domSet = parsed.sets.dom;
  const monthSet = parsed.sets.month;
  const dowSet = parsed.sets.dow;
  const secSet = parsed.sets.second;
  const dayRule = parsed.flags.dayRule;

  const stepMs = hasSeconds ? 1000 : 60000;
  const startMs = Math.floor(fromMs / stepMs) * stepMs + stepMs;
  if (!Number.isFinite(startMs)) return null;
  let cand = new Date(startMs);
  const startYear = ops.year(cand);
  const maxYear = startYear + 12;
  const MAX_ITER = 250000;

  for (let guard = 0; guard < MAX_ITER; guard++) {
    const y = ops.year(cand);
    if (y > maxYear) return null;
    const mo = ops.month(cand);
    if (!monthSet.has(mo)) {
      cand = makeZonedDate(tz, y, mo + 1, 1, 0, 0, 0);
      continue;
    }
    const d = ops.day(cand);
    const domOk = domSet.has(d);
    const dowOk = dowSet.has(ops.dow(cand));
    const dayOk = dayRule === "or" ? domOk || dowOk : dayRule === "all" ? true : domOk && dowOk;
    if (!dayOk) {
      cand = makeZonedDate(tz, y, mo, d + 1, 0, 0, 0);
      continue;
    }
    const h = ops.hour(cand);
    if (!hourSet.has(h)) {
      cand = makeZonedDate(tz, y, mo, d, h + 1, 0, 0);
      continue;
    }
    const mi = ops.minute(cand);
    if (!minSet.has(mi)) {
      cand = makeZonedDate(tz, y, mo, d, h, mi + 1, 0);
      continue;
    }
    if (hasSeconds) {
      const s = ops.second(cand);
      if (!secSet.has(s)) {
        cand = makeZonedDate(tz, y, mo, d, h, mi, s + 1);
        continue;
      }
    }
    if (cand.getTime() <= fromMs) {
      cand = new Date(cand.getTime() + stepMs);
      continue;
    }
    return cand;
  }
  return null;
}

function makeRun(date, parsed, tz, fromMs) {
  const ops = ZONE_OPS[tz];
  const offsetMinutes = ops.offsetMinutes(date);
  const y = ops.year(date);
  const mo = ops.month(date);
  const d = ops.day(date);
  const h = ops.hour(date);
  const mi = ops.minute(date);
  const s = ops.second(date);
  const dow = ops.dow(date);
  const relativeMs = date.getTime() - fromMs;
  return {
    date,
    timestamp: date.getTime(),
    iso: date.toISOString(),
    year: y,
    month: mo,
    day: d,
    hour: h,
    minute: mi,
    second: s,
    dow,
    dateIso: `${y}-${pad2(mo)}-${pad2(d)}`,
    dateLabel: `${DOW_SHORT[dow]}, ${d} ${MONTH_SHORT[mo - 1]} ${y}`,
    weekday: DOW_NAMES[dow],
    timeLabel: parsed.hasSeconds ? `${pad2(h)}:${pad2(mi)}:${pad2(s)}` : `${pad2(h)}:${pad2(mi)}`,
    offsetMinutes,
    offsetLabel: formatOffset(offsetMinutes),
    relativeMs,
    relativeText: formatRelative(relativeMs),
  };
}

/**
 * Compute the next N runs strictly after `from`, evaluated and labelled in `timezone`
 * ("utc" or "local"). Guards against impossible schedules and runaway loops.
 */
export function getNextRuns(parsed, { from = new Date(), count = 8, timezone = "utc" } = {}) {
  const tz = timezone === "local" ? "local" : "utc";
  if (!parsed || !parsed.ok) {
    return { ok: false, runs: [], error: (parsed && parsed.error) || "Invalid cron expression.", reason: null };
  }
  const fromDate = toValidDate(from);
  if (!fromDate) return { ok: false, runs: [], error: "Invalid start date/time.", reason: null };
  const n = Math.min(50, Math.max(1, Math.floor(Number(count) || 8)));
  const impossible = detectImpossible(parsed);
  if (impossible) return { ok: true, runs: [], error: null, reason: impossible.message };

  const fromMs = fromDate.getTime();
  const runs = [];
  let cursor = fromMs;
  for (let i = 0; i < n; i++) {
    const next = findNextRun(parsed, cursor, tz);
    if (!next) break;
    const ts = next.getTime();
    if (ts <= cursor) {
      cursor += parsed.hasSeconds ? 1000 : 60000;
      continue;
    }
    runs.push(makeRun(next, parsed, tz, fromMs));
    cursor = ts;
  }
  return {
    ok: true,
    runs,
    error: null,
    reason: runs.length === 0 ? "No matching run was found within the next 12 years." : null,
  };
}

function matchesDayRule(parsed, month, dom, dow) {
  if (!parsed.sets.month.has(month)) return false;
  const rule = parsed.flags.dayRule;
  if (rule === "all") return true;
  const domOk = parsed.sets.dom.has(dom);
  const dowOk = parsed.sets.dow.has(dow);
  return rule === "or" ? domOk || dowOk : domOk && dowOk;
}

/**
 * Scheduled-run counts per hour across the 24 hourly buckets starting at `from`.
 */
export function buildHourlyTimeline(parsed, { from = new Date(), timezone = "utc" } = {}) {
  const tz = timezone === "local" ? "local" : "utc";
  const fromDate = toValidDate(from);
  if (!parsed || !parsed.ok || !fromDate) return { ok: false, slots: [], total: 0, maxCount: 0, startLabel: "" };
  const ops = ZONE_OPS[tz];
  const sy = ops.year(fromDate);
  const sm = ops.month(fromDate);
  const sd = ops.day(fromDate);
  const sh = ops.hour(fromDate);
  const perMatchingMinute = parsed.hasSeconds ? parsed.values.second.length : 1;
  const slots = [];
  let total = 0;
  let maxCount = 0;
  for (let i = 0; i < 24; i++) {
    const d = makeZonedDate(tz, sy, sm, sd, sh + i, 0, 0);
    const mo = ops.month(d);
    const day = ops.day(d);
    const dow = ops.dow(d);
    const h = ops.hour(d);
    const okDay = matchesDayRule(parsed, mo, day, dow);
    const count = okDay && parsed.sets.hour.has(h) ? parsed.values.minute.length * perMatchingMinute : 0;
    total += count;
    if (count > maxCount) maxCount = count;
    slots.push({
      index: i,
      hour: h,
      label: `${pad2(h)}:00`,
      count,
      dateIso: `${ops.year(d)}-${pad2(mo)}-${pad2(day)}`,
    });
  }
  return {
    ok: true,
    slots,
    total,
    maxCount,
    startLabel: `${DOW_SHORT[ops.dow(fromDate)]} ${sd} ${MONTH_SHORT[sm - 1]} ${sy}, ${pad2(sh)}:00`,
  };
}

/**
 * Per-day scheduled run counts for the next `days` calendar days starting at `from`.
 */
export function buildActivity(parsed, { from = new Date(), timezone = "utc", days = 30 } = {}) {
  const tz = timezone === "local" ? "local" : "utc";
  const fromDate = toValidDate(from);
  if (!parsed || !parsed.ok || !fromDate) {
    return { ok: false, days: [], total: 0, maxCount: 0, perMatchingDay: 0, avgPerDay: 0, avgPerDayLabel: "0" };
  }
  const ops = ZONE_OPS[tz];
  const sy = ops.year(fromDate);
  const sm = ops.month(fromDate);
  const sd = ops.day(fromDate);
  const dayCount = Math.min(366, Math.max(1, Math.floor(Number(days) || 30)));
  const perMatchingDay = parsed.values.hour.length * parsed.values.minute.length * (parsed.hasSeconds ? parsed.values.second.length : 1);
  const list = [];
  let total = 0;
  let maxCount = 0;
  for (let i = 0; i < dayCount; i++) {
    const d = makeZonedDate(tz, sy, sm, sd + i, 0, 0, 0);
    const y = ops.year(d);
    const mo = ops.month(d);
    const day = ops.day(d);
    const dow = ops.dow(d);
    const count = matchesDayRule(parsed, mo, day, dow) ? perMatchingDay : 0;
    total += count;
    if (count > maxCount) maxCount = count;
    list.push({
      index: i,
      date: d,
      year: y,
      month: mo,
      day,
      dow,
      dateIso: `${y}-${pad2(mo)}-${pad2(day)}`,
      weekdayShort: DOW_SHORT[dow],
      monthShort: MONTH_SHORT[mo - 1],
      label: `${DOW_SHORT[dow]} ${day} ${MONTH_SHORT[mo - 1]}`,
      count,
    });
  }
  const avgPerDay = total / dayCount;
  const rounded = Math.round(avgPerDay * 10) / 10;
  return {
    ok: true,
    days: list,
    total,
    maxCount,
    perMatchingDay,
    avgPerDay,
    avgPerDayLabel: Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1),
  };
}

/**
 * Everything the UI needs for a valid parsed expression: next runs, timeline,
 * 30-day activity, stats, and the plain-English description.
 */
export function buildScheduleReport(parsed, { from = new Date(), timezone = "utc", count = 8 } = {}) {
  if (!parsed || !parsed.ok) return { ok: false, error: (parsed && parsed.error) || "Invalid cron expression." };
  const tz = timezone === "local" ? "local" : "utc";
  const next = getNextRuns(parsed, { from, count, timezone: tz });
  const activity = buildActivity(parsed, { from, timezone: tz, days: 30 });
  const timeline = buildHourlyTimeline(parsed, { from, timezone: tz });
  const description = describeCron(parsed);
  const first = next.runs[0] || null;
  const stats = {
    runsNext24h: timeline.total,
    runsNext30Days: activity.total,
    avgPerDay: activity.avgPerDay,
    avgPerDayLabel: activity.avgPerDayLabel,
    perMatchingDay: activity.perMatchingDay,
    nextRun: first,
    nextRelative: first ? first.relativeText : "—",
  };
  return {
    ok: true,
    runs: next.runs,
    reason: next.reason,
    timeline,
    activity,
    stats,
    description,
  };
}

/* ------------------------------------------------------------------ */
/* Visual builder helpers                                              */
/* ------------------------------------------------------------------ */

/**
 * Convert a builder panel state into a cron field token.
 * mode: "every" | "values" | "range" | "step"
 */
export function buildFieldExpression(key, state = {}) {
  const def = FIELD_DEFS[key];
  if (!def) return { ok: false, expr: null, error: `Unknown field "${key}".` };
  const mode = state.mode || "every";
  const norm = (v) => {
    const n = Number(v);
    return key === "dow" && n === 7 ? 0 : n;
  };
  const hi = def.max;

  if (mode === "every") return { ok: true, expr: "*", error: null };

  if (mode === "values") {
    const raw = Array.isArray(state.values) ? state.values : [];
    const arr = [...new Set(raw.map(norm).filter((n) => Number.isInteger(n) && n >= def.min && n <= hi))].sort((a, b) => a - b);
    if (!arr.length) return { ok: true, expr: "*", error: null, warning: "No values selected — field is written as * (every value)." };
    return { ok: true, expr: arr.join(","), error: null };
  }

  if (mode === "range") {
    const a = norm(state.rangeStart);
    const b = norm(state.rangeEnd);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < def.min || a > hi || b < def.min || b > hi) {
      return { ok: false, expr: null, error: `Range values must be whole numbers between ${def.min} and ${hi}.` };
    }
    if (a > b) return { ok: false, expr: null, error: `Range start (${a}) must be less than or equal to range end (${b}).` };
    return { ok: true, expr: a === b ? String(a) : `${a}-${b}`, error: null };
  }

  if (mode === "step") {
    const n = Number(state.stepN);
    if (!Number.isInteger(n) || n < 1 || n > def.stepMax) {
      return { ok: false, expr: null, error: `Step must be a whole number between 1 and ${def.stepMax}.` };
    }
    const baseRaw = state.stepBase === undefined || state.stepBase === null || state.stepBase === "" ? "*" : state.stepBase;
    let base;
    if (baseRaw === "*") {
      base = "*";
    } else {
      const b = norm(baseRaw);
      if (!Number.isInteger(b) || b < def.min || b > hi) {
        return { ok: false, expr: null, error: `Start value must be between ${def.min} and ${hi}.` };
      }
      base = String(b);
    }
    if (n === 1) return { ok: true, expr: base === "*" ? "*" : base, error: null };
    return { ok: true, expr: base === "*" ? `*/${n}` : `${base}/${n}`, error: null };
  }

  return { ok: false, expr: null, error: `Unknown builder mode "${mode}".` };
}

/**
 * Inspect a raw field token and infer the best builder mode + control values.
 */
export function parseFieldToBuilder(raw, key) {
  const def = FIELD_DEFS[key];
  const token = String(raw ?? "").trim();
  const fr = parseField(token, key);
  const hi = def.max;
  const fallback = {
    mode: "every",
    values: [],
    rangeStart: def.min,
    rangeEnd: hi,
    stepN: 2,
    stepBase: "*",
    valid: Boolean(fr.ok),
  };
  if (!token) return fallback;
  // "*" maps to the "every" mode with an empty selection, so switching to
  // "Specific values" starts clean and the first chip click writes exactly that value.
  if (token === "*") return { ...fallback, mode: "every", values: [] };

  const stepAll = /^\*\/(\d+)$/.exec(token);
  if (stepAll) {
    const n = Number(stepAll[1]);
    return {
      ...fallback,
      mode: n <= 1 ? "every" : "step",
      stepN: Math.min(Math.max(n, 1), def.stepMax),
      stepBase: "*",
      values: fr.ok ? fr.values.slice() : [],
    };
  }
  const startStep = /^([0-9A-Za-z]+)\/(\d+)$/.exec(token);
  if (startStep) {
    const n = Number(startStep[2]);
    const start = resolveValue(startStep[1], def);
    if (!start.error && n >= 1) {
      const baseVal = def.key === "dow" && start.value === 7 ? 0 : start.value;
      if (n === 1) return { ...fallback, mode: "values", values: [baseVal] };
      return { ...fallback, mode: "step", stepN: Math.min(n, def.stepMax), stepBase: baseVal, values: fr.ok ? fr.values.slice() : [] };
    }
  }
  const rangeM = /^([0-9A-Za-z]+)-([0-9A-Za-z]+)$/.exec(token);
  if (rangeM) {
    const a = resolveValue(rangeM[1], def);
    const b = resolveValue(rangeM[2], def);
    // A weekday range ending on 7 (Sunday) cannot be shown in the low-to-high range picker;
    // fall through to "values" so the resolved days stay editable.
    const endIsSeven = def.key === "dow" && b.value === 7;
    if (!a.error && !b.error && a.value <= b.value && !endIsSeven) {
      const norm = (v) => (def.key === "dow" && v === 7 ? 0 : v);
      return { ...fallback, mode: "range", rangeStart: norm(a.value), rangeEnd: norm(b.value), values: fr.ok ? fr.values.slice() : [] };
    }
  }
  if (fr.ok) return { ...fallback, mode: "values", values: fr.values.slice() };
  return fallback;
}

/**
 * Write one field token back into a full expression, keeping every other token untouched.
 * Expands macros first and recovers gracefully when the current expression is incomplete.
 */
export function replaceFieldInExpression(expr, mode, key, newToken) {
  const order = mode === "seconds" ? FIELD_ORDER_SECONDS : FIELD_ORDER_STANDARD;
  const trimmed = String(expr ?? "").trim();
  let tokens = null;
  if (trimmed.startsWith("@")) {
    const macro = trimmed.split(/\s+/)[0].toLowerCase();
    if (Object.prototype.hasOwnProperty.call(MACROS, macro)) {
      tokens = `${mode === "seconds" ? "0 " : ""}${MACROS[macro]}`.split(" ");
    }
  } else if (trimmed) {
    tokens = trimmed.split(/\s+/);
  }
  // Graceful recovery when the token count belongs to the other mode.
  if (tokens && mode === "seconds" && tokens.length === 5) tokens = ["0", ...tokens];
  else if (tokens && mode !== "seconds" && tokens.length === 6) tokens = tokens.slice(1);
  if (!tokens || tokens.length !== order.length) {
    tokens = order.map((k) => (k === "second" ? "0" : "*"));
  }
  const idx = order.indexOf(key);
  if (idx === -1) return tokens.join(" ");
  tokens[idx] = String(newToken);
  return tokens.join(" ");
}

/**
 * Convert an expression between 5-field standard mode and 6-field seconds mode.
 */
export function convertExpressionMode(expr, fromMode, toMode) {
  const src = fromMode === "seconds" ? "seconds" : "standard";
  const dst = toMode === "seconds" ? "seconds" : "standard";
  const trimmed = String(expr ?? "").trim();
  if (src === dst) return { ok: true, expr: trimmed, changed: false, warning: null };
  let tokens = null;
  if (trimmed.startsWith("@")) {
    const macro = trimmed.split(/\s+/)[0].toLowerCase();
    if (Object.prototype.hasOwnProperty.call(MACROS, macro)) {
      tokens = `${src === "seconds" ? "0 " : ""}${MACROS[macro]}`.split(" ");
    }
  } else if (trimmed) {
    tokens = trimmed.split(/\s+/);
  }
  if (!tokens) return { ok: true, expr: trimmed, changed: false, warning: null };
  if (src === "standard" && dst === "seconds") {
    if (tokens.length === 5) return { ok: true, expr: ["0", ...tokens].join(" "), changed: true, warning: null };
    return { ok: true, expr: trimmed, changed: false, warning: null };
  }
  if (tokens.length === 6) {
    const sec = tokens[0];
    const rest = tokens.slice(1).join(" ");
    const trivial = /^0+$/.test(sec);
    return {
      ok: true,
      expr: rest,
      changed: true,
      warning: trivial ? null : `Seconds field "${sec}" was removed — the standard schedule runs at second 0 of each matching minute.`,
    };
  }
  return { ok: true, expr: trimmed, changed: false, warning: null };
}

/* ------------------------------------------------------------------ */
/* Exporters                                                           */
/* ------------------------------------------------------------------ */

const DEFAULT_COMMAND = "/usr/local/bin/backup.sh >> /var/log/backup.log 2>&1";

function singleLine(text, fallback = "") {
  const s = String(text ?? "").replace(/[\r\n]+/g, " ").trim();
  return s || fallback;
}

function yamlScalar(value) {
  const s = String(value ?? "");
  if (/^[A-Za-z0-9][A-Za-z0-9 _.-]*$/.test(s)) return s;
  return `'${s.replaceAll("'", "''")}'`;
}

/**
 * Export a crontab line with a comment. Handles seconds-mode caveats and `%` escaping warnings.
 */
export function exportCrontab(parsed, { command = "", comment = "", description = "" } = {}) {
  if (!parsed || !parsed.ok) return { ok: false, text: "", warnings: [], error: "Fix the cron expression before exporting." };
  const warnings = [];
  const desc = description || describeCron(parsed).text;
  const cmt = singleLine(comment, desc);
  const cmd = singleLine(command, DEFAULT_COMMAND);
  let exprOut = parsed.normalized;

  if (parsed.hasSeconds) {
    const secOnlyZero = parsed.values.second.length === 1 && parsed.values.second[0] === 0;
    if (secOnlyZero) {
      exprOut = parsed.normalized.split(" ").slice(1).join(" ");
      warnings.push({
        code: "SECONDS_DROPPED",
        level: "info",
        message: "Leading seconds field (0) removed for classic crontab — the minute-level schedule is identical.",
      });
    } else {
      warnings.push({
        code: "SECONDS_UNSUPPORTED",
        level: "warn",
        message: "Classic Vixie/cronie crontab has no seconds field. Keep this line only on a seconds-aware scheduler (systemd timers, Quartz, or a 6-field cron daemon), or remove the seconds field.",
      });
    }
  }
  if (cmd.includes("%")) {
    warnings.push({
      code: "PERCENT_ESCAPE",
      level: "warn",
      message: "crontab turns an unescaped % in the command into a newline. Escape it as \\% (for example date +\\%F).",
    });
  }
  if (parsed.macro) {
    warnings.push({
      code: "MACRO_EXPANDED",
      level: "info",
      message: `Macro ${parsed.macro} was expanded to "${parsed.normalized}" so the line works on every cron implementation.`,
    });
  }
  const text = [`# ${cmt}`, `${exprOut} ${cmd}`].join("\n");
  return { ok: true, text, warnings, error: null, expression: exprOut };
}

/**
 * Export a GitHub Actions workflow with an `on.schedule` cron entry (always UTC, 5 fields).
 */
export function exportGitHubActionsYaml(parsed, { workflowName = "Scheduled job", command = "" } = {}) {
  if (!parsed || !parsed.ok) return { ok: false, text: "", warnings: [], error: "Fix the cron expression before exporting." };
  const warnings = [];
  let exprOut = parsed.normalized;

  if (parsed.hasSeconds) {
    exprOut = parsed.normalized.split(" ").slice(1).join(" ");
    const secOnlyZero = parsed.values.second.length === 1 && parsed.values.second[0] === 0;
    if (secOnlyZero) {
      warnings.push({
        code: "SECONDS_DROPPED",
        level: "info",
        message: "GitHub Actions schedules use 5 fields; the leading 0 seconds field was removed (same minute-level schedule).",
      });
    } else {
      warnings.push({
        code: "SECONDS_UNSUPPORTED",
        level: "warn",
        message: "GitHub Actions cron supports only 5 fields in UTC. The seconds field was dropped, so the workflow runs once at the start of each matching minute.",
      });
    }
  }

  const name = singleLine(workflowName, "Scheduled job");
  const yamlName = yamlScalar(name);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "scheduled-job";
  const cmdRaw = String(command ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim() || DEFAULT_COMMAND;
  // Keep truly empty lines empty inside the YAML block scalar (no trailing-space-only lines).
  const cmdLines = cmdRaw.split("\n").map((line) => (line === "" ? "" : `          ${line}`)).join("\n");

  const text = [
    `name: ${yamlName}`,
    "",
    "on:",
    "  schedule:",
    `    - cron: '${exprOut}'`,
    "  workflow_dispatch:",
    "",
    "jobs:",
    `  ${slug}:`,
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "      - name: Run scheduled task",
    "        run: |",
    cmdLines,
    "",
  ].join("\n");

  const probe = buildHourlyTimeline(parsed, { from: new Date(), timezone: "utc" });
  if (probe.ok && probe.total > 288) {
    warnings.push({
      code: "ACTIONS_MIN_INTERVAL",
      level: "warn",
      message: "GitHub Actions runs scheduled workflows at most once every 5 minutes; this schedule is more frequent than Actions will honor.",
    });
  }
  warnings.push({
    code: "ACTIONS_UTC",
    level: "info",
    message: "GitHub Actions cron always runs in UTC, only from the default branch, and may be delayed during high load.",
  });
  return { ok: true, text, warnings, error: null, expression: exprOut, jobId: slug };
}

function calPadList(values, fmt) {
  return values.map(fmt).join(",");
}

function calRangeOrList(values, fmt) {
  const ranges = contiguousRanges(values);
  if (ranges.length === 1 && values.length >= 3) return `${fmt(ranges[0][0])}..${fmt(ranges[0][1])}`;
  return calPadList(values, fmt);
}

function calMonth(parsed) {
  const vals = parsed.values.month;
  if (isFullSet(vals, 1, 12)) return "*";
  return calRangeOrList(vals, (v) => pad2(v));
}

function calDom(parsed) {
  if (parsed.fields.dom === "*") return "*";
  const vals = parsed.values.dom;
  if (isFullSet(vals, 1, 31)) return "*";
  return calRangeOrList(vals, (v) => pad2(v));
}

function calHour(parsed) {
  const vals = parsed.values.hour;
  if (isFullSet(vals, 0, 23)) return "*";
  const step = starStep(parsed.fields.hour);
  if (step) return `0/${step}`;
  return calRangeOrList(vals, (v) => pad2(v));
}

function calMinute(parsed) {
  const vals = parsed.values.minute;
  if (isFullSet(vals, 0, 59)) return "*";
  const step = starStep(parsed.fields.minute);
  if (step) return `0/${step}`;
  return calRangeOrList(vals, (v) => pad2(v));
}

function calSecond(parsed) {
  if (!parsed.hasSeconds) return "00";
  const vals = parsed.values.second;
  if (isFullSet(vals, 0, 59)) return "*";
  const step = starStep(parsed.fields.second);
  if (step) return `0/${step}`;
  return calRangeOrList(vals, (v) => pad2(v));
}

function calDow(parsed) {
  const vals = parsed.values.dow;
  if (vals.length === 7) return "";
  const short = vals.map((v) => DOW_SHORT[v]);
  const ranges = contiguousRanges(vals);
  if (ranges.length === 1 && vals.length >= 3) return `${DOW_SHORT[ranges[0][0]]}..${DOW_SHORT[ranges[0][1]]}`;
  return short.join(",");
}

/**
 * Approximate a cron schedule as a systemd timer (OnCalendar). Honest about differences:
 * Vixie OR day semantics are split into two OnCalendar= lines (a union in systemd).
 */
export function exportSystemdOnCalendar(parsed, { description = "" } = {}) {
  if (!parsed || !parsed.ok) return { ok: false, text: "", onCalendar: [], warnings: [], error: "Fix the cron expression before exporting." };
  const warnings = [];
  const desc = singleLine(description, describeCron(parsed).text);
  const monthPart = calMonth(parsed);
  const domPart = calDom(parsed);
  const hourPart = calHour(parsed);
  const minutePart = calMinute(parsed);
  const secondPart = calSecond(parsed);
  const timePart = `${hourPart}:${minutePart}:${secondPart}`;
  const dowPart = calDow(parsed);
  const onCalendar = [];

  if (parsed.flags.dayRule === "or") {
    onCalendar.push(`${dowPart} *-${monthPart}-* ${timePart}`);
    onCalendar.push(`*-${monthPart}-${domPart} ${timePart}`);
    warnings.push({
      code: "OR_SPLIT",
      level: "info",
      message: "Vixie OR semantics: day-of-month and day-of-week are split into two OnCalendar= lines, which systemd treats as a union.",
    });
  } else {
    const prefix = dowPart ? `${dowPart} ` : "";
    onCalendar.push(`${prefix}*-${monthPart}-${domPart} ${timePart}`);
  }

  warnings.push({
    code: "APPROX",
    level: "warn",
    message: "OnCalendar is an approximation: month-end days, DST changes and step boundaries can differ from cron. Verify on the target host with systemd-analyze calendar '<expression>'.",
  });
  warnings.push({
    code: "TZ_NOTE",
    level: "info",
    message: "systemd evaluates OnCalendar in the host's local timezone; cron uses its scheduler's timezone. Convert if your preview timezone differs.",
  });
  if (parsed.values.dom.includes(31) || parsed.values.dom.includes(30) || parsed.values.dom.includes(29)) {
    warnings.push({
      code: "MONTH_END",
      level: "info",
      message: "Days 29–31 do not exist in every month; confirm how the timer should behave in shorter months.",
    });
  }

  const text = [
    "[Unit]",
    `Description=${desc}`,
    "",
    "[Timer]",
    ...onCalendar.map((line) => `OnCalendar=${line}`),
    "Persistent=false",
    "",
    "[Install]",
    "WantedBy=timers.target",
    "",
  ].join("\n");

  return { ok: true, text, onCalendar, warnings, error: null };
}
