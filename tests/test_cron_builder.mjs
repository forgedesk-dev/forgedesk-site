import test from "node:test";
import assert from "node:assert/strict";

import {
  FIELD_DEFS,
  FIELD_ORDER_STANDARD,
  FIELD_ORDER_SECONDS,
  MONTH_ABBR,
  DOW_ABBR,
  MACROS,
  MACRO_LIST,
  PRESETS,
  CHEAT_SHEET,
  escapeHtml,
  ordinal,
  formatList,
  formatOffset,
  formatRelative,
  formatZonedDateTime,
  getZonedParts,
  buildZonedDate,
  parseField,
  parseCron,
  detectImpossible,
  describeCron,
  describeTime,
  explainField,
  getNextRuns,
  buildHourlyTimeline,
  buildActivity,
  buildScheduleReport,
  buildFieldExpression,
  parseFieldToBuilder,
  replaceFieldInExpression,
  convertExpressionMode,
  exportCrontab,
  exportGitHubActionsYaml,
  exportSystemdOnCalendar,
} from "../site/tools/cron-builder/tool.js";

const STD = { mode: "standard" };
const SEC = { mode: "seconds" };

const runsIso = (expr, opts = {}) => {
  const parsed = parseCron(expr, { mode: opts.mode || "standard" });
  assert.equal(parsed.ok, true, `expected valid expression: ${expr}`);
  const res = getNextRuns(parsed, {
    from: opts.from || "2027-01-04T09:07:00Z",
    count: opts.count || 5,
    timezone: opts.timezone || "utc",
  });
  assert.equal(res.ok, true);
  return res.runs.map((r) => r.iso);
};

// ===================== Parsing: valid expressions =====================

test("parseCron expands wildcard standard expression to full field sets", () => {
  const p = parseCron("* * * * *", STD);
  assert.equal(p.ok, true);
  assert.equal(p.error, null);
  assert.equal(p.errors.length, 0);
  assert.equal(p.mode, "standard");
  assert.equal(p.hasSeconds, false);
  assert.equal(p.normalized, "* * * * *");
  assert.deepEqual(p.values.minute, Array.from({ length: 60 }, (_, i) => i));
  assert.deepEqual(p.values.hour, Array.from({ length: 24 }, (_, i) => i));
  assert.deepEqual(p.values.dom, Array.from({ length: 31 }, (_, i) => i + 1));
  assert.deepEqual(p.values.month, Array.from({ length: 12 }, (_, i) => i + 1));
  assert.deepEqual(p.values.dow, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(p.values.second, [0]);
  assert.equal(p.flags.dayRule, "all");
  assert.equal(p.flags.domPlainStar, true);
  assert.equal(p.flags.dowPlainStar, true);
});

test("parseCron handles lists, ranges, and steps", () => {
  const p = parseCron("0,15,30,45 9-17 * * 1-5", STD);
  assert.equal(p.ok, true);
  assert.deepEqual(p.values.minute, [0, 15, 30, 45]);
  assert.deepEqual(p.values.hour, [9, 10, 11, 12, 13, 14, 15, 16, 17]);
  assert.deepEqual(p.values.dow, [1, 2, 3, 4, 5]);
  assert.equal(p.flags.dayRule, "and");

  assert.deepEqual(parseField("*/15", "minute").values, [0, 15, 30, 45]);
  assert.deepEqual(parseField("5-30/5", "minute").values, [5, 10, 15, 20, 25, 30]);
  assert.deepEqual(parseField("5/15", "minute").values, [5, 20, 35, 50]);
  assert.deepEqual(parseField("*/2", "hour").values, [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22]);
  assert.deepEqual(parseField("1,3-5,10-11/2", "dom").values, [1, 3, 4, 5, 10]);
  assert.deepEqual(parseField("01,05,09", "month").values, [1, 5, 9]);
  assert.deepEqual(parseField("1-7", "dow").values, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(parseField("5-7", "dow").values, [0, 5, 6]);
  assert.deepEqual(parseField("*/2", "dow").values, [0, 2, 4, 6]);
  assert.deepEqual(parseField("FRI/2", "dow").values, [0, 5]);
});

test("parseCron accepts month and weekday names case-insensitively", () => {
  const lower = parseCron("0 9 * jan-mar mon-fri", STD);
  assert.equal(lower.ok, true);
  assert.deepEqual(lower.values.month, [1, 2, 3]);
  assert.deepEqual(lower.values.dow, [1, 2, 3, 4, 5]);

  const mixed = parseCron("0 9 * * MoN,WeD,FrI", STD);
  assert.equal(mixed.ok, true);
  assert.deepEqual(mixed.values.dow, [1, 3, 5]);

  const monthList = parseCron("0 3 1 JAN,APR,JUL,OCT *", STD);
  assert.equal(monthList.ok, true);
  assert.deepEqual(monthList.values.month, [1, 4, 7, 10]);
  assert.equal(monthList.normalized, "0 3 1 JAN,APR,JUL,OCT *");

  const namedRange = parseField("SEP-DEC", "month");
  assert.equal(namedRange.ok, true);
  assert.deepEqual(namedRange.values, [9, 10, 11, 12]);

  assert.deepEqual(parseField("sun", "dow").values, [0]);
  assert.deepEqual(parseField("SAT", "dow").values, [6]);
  assert.deepEqual(parseField("7", "dow").values, [0]);
  assert.deepEqual(parseField("0", "dow").values, [0]);
  assert.deepEqual(parseField("SUN,7", "dow").values, [0]);
  assert.equal(MONTH_ABBR.length, 12);
  assert.equal(DOW_ABBR.length, 7);
});

test("parseCron normalizes whitespace and preserves named tokens", () => {
  const p = parseCron("   0   9   *   *   MON-FRI   ", STD);
  assert.equal(p.ok, true);
  assert.equal(p.normalized, "0 9 * * MON-FRI");
  assert.deepEqual(p.fields, { minute: "0", hour: "9", dom: "*", month: "*", dow: "MON-FRI" });
  assert.deepEqual(Object.keys(p.fieldResults), FIELD_ORDER_STANDARD);
});

test("parseCron seconds mode parses six fields with leading seconds", () => {
  const p = parseCron("*/10 0,30 9-17 * * 1-5", SEC);
  assert.equal(p.ok, true);
  assert.equal(p.hasSeconds, true);
  assert.equal(p.mode, "seconds");
  assert.deepEqual(Object.keys(p.fields), FIELD_ORDER_SECONDS);
  assert.deepEqual(p.values.second, [0, 10, 20, 30, 40, 50]);
  assert.deepEqual(p.values.minute, [0, 30]);
  assert.deepEqual(p.values.hour, [9, 10, 11, 12, 13, 14, 15, 16, 17]);
  assert.deepEqual(p.values.dow, [1, 2, 3, 4, 5]);

  const everySecond = parseCron("* * * * * *", SEC);
  assert.equal(everySecond.ok, true);
  assert.equal(everySecond.values.second.length, 60);
});

// ===================== Parsing: invalid expressions =====================

test("parseField rejects out-of-range values per field with precise messages", () => {
  const cases = [
    ["60", "minute", "Value 60 is out of range for minute (0–59)."],
    ["-1", "minute", 'Range start is missing before "-" in "-1".'],
    ["60", "second", "Value 60 is out of range for second (0–59)."],
    ["24", "hour", "Value 24 is out of range for hour (0–23)."],
    ["0", "dom", "Value 0 is out of range for day of month (1–31)."],
    ["32", "dom", "Value 32 is out of range for day of month (1–31)."],
    ["0", "month", "Value 0 is out of range for month (1–12)."],
    ["13", "month", "Value 13 is out of range for month (1–12)."],
    ["8", "dow", "Value 8 is out of range for day of week (0–7)."],
  ];
  for (const [token, field, message] of cases) {
    const fr = parseField(token, field);
    assert.equal(fr.ok, false, `${token} in ${field} should fail`);
    assert.equal(fr.error.message, message);
    assert.deepEqual(fr.values, []);
  }
  assert.equal(parseField("32", "dom").error.code, "OUT_OF_RANGE");
  assert.equal(parseField("8", "dow").error.code, "OUT_OF_RANGE");
});

test("parseField rejects malformed ranges, steps, lists, and characters", () => {
  const codeOf = (token, field) => parseField(token, field).error.code;

  assert.equal(codeOf("*/0", "minute"), "STEP_ZERO");
  assert.equal(codeOf("*/", "minute"), "STEP_MISSING");
  assert.equal(codeOf("/5", "minute"), "STEP_BASE_MISSING");
  assert.equal(codeOf("*/abc", "minute"), "STEP_INVALID");
  assert.equal(codeOf("*/60", "minute"), "STEP_RANGE");
  assert.equal(codeOf("*/24", "hour"), "STEP_RANGE");
  assert.equal(codeOf("*/8", "dow"), "STEP_RANGE");
  assert.equal(codeOf("*/13", "month"), "STEP_RANGE");
  assert.equal(parseField("*/12", "month").ok, true);
  assert.deepEqual(parseField("*/12", "month").values, [1]);
  assert.equal(codeOf("*/1/2", "minute"), "STEP_SYNTAX");

  assert.equal(codeOf("5-", "hour"), "RANGE_END_MISSING");
  assert.equal(codeOf("-5", "hour"), "RANGE_START_MISSING");
  assert.equal(codeOf("1-2-3", "hour"), "RANGE_SYNTAX");
  assert.equal(codeOf("17-9", "hour"), "RANGE_ORDER");
  assert.equal(codeOf("*-5", "hour"), "RANGE_WILDCARD");
  assert.equal(codeOf("5-*", "hour"), "RANGE_WILDCARD");

  assert.equal(codeOf("1,,2", "minute"), "EMPTY_ITEM");
  assert.equal(codeOf("1,", "minute"), "EMPTY_ITEM");
  assert.equal(codeOf(",1", "minute"), "EMPTY_ITEM");
  assert.equal(codeOf("", "minute"), "EMPTY");
  assert.equal(codeOf("5a", "minute"), "BAD_TOKEN");
  assert.equal(codeOf("abc", "minute"), "NOT_NUMBER");
  assert.equal(codeOf("5$", "minute"), "BAD_CHAR");
  assert.equal(codeOf("1@2", "minute"), "BAD_CHAR");

  assert.equal(codeOf("JANUARY", "month"), "BAD_NAME");
  assert.equal(codeOf("MONDAY", "dow"), "BAD_NAME");
  assert.equal(codeOf("FOO", "month"), "BAD_NAME");
  assert.equal(codeOf("JAN", "minute"), "NOT_NUMBER");
  assert.equal(parseField("5-10", "month").ok, true);
  assert.equal(codeOf("DEC-JAN", "month"), "RANGE_ORDER");
  assert.equal(codeOf("FRI-MON", "dow"), "RANGE_ORDER");
});

test("parseField rejects Quartz-only tokens with helpful diagnostics", () => {
  const q = parseField("?", "dom");
  assert.equal(q.ok, false);
  assert.equal(q.error.code, "QUARTZ_QUESTION");
  assert.match(q.error.message, /use "\*" for "every"/);

  const hash = parseField("1#2", "dow");
  assert.equal(hash.ok, false);
  assert.equal(hash.error.code, "QUARTZ_HASH");
  assert.match(hash.error.message, /not supported in Vixie cron/);

  const last = parseField("L", "dom");
  assert.equal(last.ok, false);
  assert.equal(last.error.code, "QUARTZ_LAST");
  assert.match(last.error.message, /last day of month/);

  const near = parseField("15W", "dom");
  assert.equal(near.ok, false);
  assert.equal(near.error.code, "QUARTZ_NEAREST");

  const lastDow = parseField("5L", "dow");
  assert.equal(lastDow.ok, false);
  assert.equal(lastDow.error.code, "QUARTZ_LAST_DOW");

  assert.equal(parseCron("0 0 ? * *", STD).ok, false);
  assert.equal(parseCron("0 0 * * 1#2", STD).ok, false);
});

test("parseCron reports field-count errors with mode-switch hints", () => {
  const short = parseCron("0 9 * *", STD);
  assert.equal(short.ok, false);
  assert.equal(short.errors.length, 1);
  assert.equal(short.errors[0].code, "FIELD_COUNT");
  assert.equal(short.errors[0].field, "Expression");
  assert.equal(short.error, "Expected 5 fields (minute hour day month weekday) but found 4.");

  const sixStd = parseCron("0 0 9 * * *", STD);
  assert.equal(sixStd.ok, false);
  assert.match(sixStd.error, /found 6/);
  assert.match(sixStd.error, /6-field seconds mode/);

  const fiveSec = parseCron("0 9 * * *", SEC);
  assert.equal(fiveSec.ok, false);
  assert.match(fiveSec.error, /found 5/);
  assert.match(fiveSec.error, /standard 5-field mode/);

  const seven = parseCron("0 0 9 * * * *", SEC);
  assert.equal(seven.ok, false);
  assert.match(seven.error, /found 7/);

  const empty = parseCron("   ", STD);
  assert.equal(empty.ok, false);
  assert.equal(empty.errors[0].code, "EMPTY_EXPR");
  assert.equal(parseCron(null, STD).ok, false);
  assert.equal(parseCron(undefined, STD).ok, false);
});

test("parseCron collects multiple per-field errors at once", () => {
  const p = parseCron("61 25 * * *", STD);
  assert.equal(p.ok, false);
  assert.equal(p.errors.length, 2);
  assert.equal(p.errors[0].field, "Minute");
  assert.equal(p.errors[0].key, "minute");
  assert.equal(p.errors[1].field, "Hour");
  assert.equal(p.errors[1].key, "hour");
  assert.equal(p.errors[0].message, "Value 61 is out of range for minute (0–59).");
  assert.equal(p.error, "Value 61 is out of range for minute (0–59). (+1 more field error)");

  const p3 = parseCron("0 12 32 13 9", STD);
  assert.equal(p3.errors.length, 3);
  assert.deepEqual(p3.errors.map((e) => e.key), ["dom", "month", "dow"]);
  assert.match(p3.error, /\+2 more field errors/);

  const badSec = parseCron("75 0 9 * * *", SEC);
  assert.equal(badSec.ok, false);
  assert.equal(badSec.errors[0].field, "Second");
  assert.equal(badSec.errors[0].code, "OUT_OF_RANGE");
  assert.equal(badSec.fieldResults.second.ok, false);
});

// ===================== Macros =====================

test("cron macros expand in both modes and reject invalid usage", () => {
  const daily = parseCron("@daily", STD);
  assert.equal(daily.ok, true);
  assert.equal(daily.macro, "@daily");
  assert.equal(daily.normalized, "0 0 * * *");
  assert.deepEqual(daily.fields, { minute: "0", hour: "0", dom: "*", month: "*", dow: "*" });

  assert.equal(parseCron("@midnight", STD).normalized, "0 0 * * *");
  assert.equal(parseCron("@hourly", STD).normalized, "0 * * * *");
  assert.equal(parseCron("@weekly", STD).normalized, "0 0 * * 0");
  assert.equal(parseCron("@monthly", STD).normalized, "0 0 1 * *");
  assert.equal(parseCron("@yearly", STD).normalized, "0 0 1 1 *");
  assert.equal(parseCron("@annually", STD).normalized, "0 0 1 1 *");
  assert.equal(parseCron("@DAILY", STD).macro, "@daily");
  assert.equal(parseCron("@daily", SEC).normalized, "0 0 0 * * *");
  assert.deepEqual(parseCron("@daily", SEC).fields, { second: "0", minute: "0", hour: "0", dom: "*", month: "*", dow: "*" });

  const reboot = parseCron("@reboot", STD);
  assert.equal(reboot.ok, false);
  assert.equal(reboot.errors[0].code, "MACRO_REBOOT");
  assert.match(reboot.error, /no calendar schedule to preview/);

  const unknown = parseCron("@fortnightly", STD);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.errors[0].code, "UNKNOWN_MACRO");
  assert.match(unknown.error, /Unknown macro "@fortnightly"/);

  const extra = parseCron("@daily extra", STD);
  assert.equal(extra.ok, false);
  assert.equal(extra.errors[0].code, "MACRO_EXTRA");

  assert.equal(Object.keys(MACROS).length, 7);
  assert.equal(MACRO_LIST.length, 5);
});

// ===================== Vixie DOM/DOW semantics =====================

test("Vixie day rule: both day fields restricted => OR, otherwise AND", () => {
  const or = parseCron("0 9 1 * 1", STD);
  assert.equal(or.flags.dayRule, "or");
  assert.equal(or.flags.domRestricted, true);
  assert.equal(or.flags.dowRestricted, true);
  assert.equal(or.warnings.some((w) => w.code === "OR_RULE"), true);

  const domOnly = parseCron("0 9 1 * *", STD);
  assert.equal(domOnly.flags.dayRule, "and");
  assert.equal(domOnly.warnings.some((w) => w.code === "OR_RULE"), false);

  const dowOnly = parseCron("0 9 * * 1", STD);
  assert.equal(dowOnly.flags.dayRule, "and");

  const bothStar = parseCron("0 9 * * *", STD);
  assert.equal(bothStar.flags.dayRule, "all");

  const orList = parseCron("0 9 1,15 * MON-FRI", STD);
  assert.equal(orList.flags.dayRule, "or");

  const orNames = parseCron("0 9 1 * MON", STD);
  assert.equal(orNames.flags.dayRule, "or");
});

test("Vixie quirk: a day field starting with * (e.g. */2) counts as unrestricted for the day rule", () => {
  const starStepDom = parseCron("0 9 */2 * 1", STD);
  assert.equal(starStepDom.ok, true);
  assert.equal(starStepDom.flags.domStar, true);
  assert.equal(starStepDom.flags.domPlainStar, false);
  assert.equal(starStepDom.flags.domRestricted, false);
  assert.equal(starStepDom.flags.dayRule, "and");
  assert.equal(starStepDom.warnings.some((w) => w.code === "STAR_STEP_AND"), true);

  const starStepDow = parseCron("0 9 1 * */2", STD);
  assert.equal(starStepDow.flags.dowStar, true);
  assert.equal(starStepDow.flags.dayRule, "and");
  assert.equal(starStepDow.warnings.some((w) => w.code === "STAR_STEP_AND"), true);

  const listIsRestricted = parseCron("0 9 1,3 * 1", STD);
  assert.equal(listIsRestricted.flags.dayRule, "or");

  const bothStarStep = parseCron("0 9 */2 * */2", STD);
  assert.equal(bothStarStep.flags.dayRule, "and");
});

test("OR semantics run on the 1st of the month even when it is not a Monday", () => {
  const runs = runsIso("0 9 1 * 1", { from: "2026-12-31T00:00:00Z", count: 5 });
  // 2027-01-01 is a Friday: it runs because day-of-month = 1 (OR), then every Monday.
  assert.deepEqual(runs, [
    "2027-01-01T09:00:00.000Z",
    "2027-01-04T09:00:00.000Z",
    "2027-01-11T09:00:00.000Z",
    "2027-01-18T09:00:00.000Z",
    "2027-01-25T09:00:00.000Z",
  ]);
  const parsed = parseCron("0 9 1 * 1", STD);
  const all = getNextRuns(parsed, { from: "2026-12-31T00:00:00Z", count: 8, timezone: "utc" }).runs;
  assert.equal(all[5].iso, "2027-02-01T09:00:00.000Z"); // Monday AND the 1st coincide
  assert.equal(all[5].weekday, "Monday");
});

test("star-step AND quirk matches only odd-day Mondays for 0 9 */2 * 1", () => {
  const runs = runsIso("0 9 */2 * 1", { from: "2027-01-01T00:00:00Z", count: 4 });
  // Jan 4 is a Monday but even (skipped); Jan 11, Jan 25, Feb 1, Feb 15 are odd-day Mondays.
  assert.deepEqual(runs, [
    "2027-01-11T09:00:00.000Z",
    "2027-01-25T09:00:00.000Z",
    "2027-02-01T09:00:00.000Z",
    "2027-02-15T09:00:00.000Z",
  ]);
});

// ===================== Next-run sequences =====================

test("next runs for business-hours preset skip nights and weekends", () => {
  const parsed = parseCron("*/15 9-17 * * 1-5", STD);
  const res = getNextRuns(parsed, { from: "2027-01-04T09:07:00Z", count: 5, timezone: "utc" });
  assert.deepEqual(res.runs.map((r) => r.iso), [
    "2027-01-04T09:15:00.000Z",
    "2027-01-04T09:30:00.000Z",
    "2027-01-04T09:45:00.000Z",
    "2027-01-04T10:00:00.000Z",
    "2027-01-04T10:15:00.000Z",
  ]);
  assert.equal(res.runs[0].dateLabel, "Mon, 4 Jan 2027");
  assert.equal(res.runs[0].timeLabel, "09:15");
  assert.equal(res.runs[0].weekday, "Monday");
  assert.equal(res.runs[0].offsetLabel, "UTC+00:00");
  assert.equal(res.runs[0].offsetMinutes, 0);
  assert.equal(res.runs[0].relativeText, "8 min");
  assert.equal(res.runs[0].relativeMs, 8 * 60 * 1000);

  // Friday 17:46 -> next run is Monday 09:00.
  const friday = getNextRuns(parsed, { from: "2027-01-08T17:46:00Z", count: 2, timezone: "utc" });
  assert.deepEqual(friday.runs.map((r) => r.iso), ["2027-01-11T09:00:00.000Z", "2027-01-11T09:15:00.000Z"]);
  assert.equal(friday.runs[0].relativeText, "2 days 15 hr");
});

test("next runs are strictly after the start instant", () => {
  assert.deepEqual(runsIso("0 9 * * *", { from: "2027-01-04T09:00:00Z", count: 2 }), [
    "2027-01-05T09:00:00.000Z",
    "2027-01-06T09:00:00.000Z",
  ]);
  assert.deepEqual(runsIso("0 9 * * *", { from: "2027-01-04T08:59:59Z", count: 1 }), ["2027-01-04T09:00:00.000Z"]);
  const first = getNextRuns(parseCron("0 9 * * *", STD), { from: "2027-01-04T08:00:00Z", count: 1, timezone: "utc" }).runs[0];
  assert.equal(first.relativeText, "1 hr");
});

test("next runs honor count options 5, 8, and 12", () => {
  for (const count of [5, 8, 12]) {
    const parsed = parseCron("*/15 9-17 * * 1-5", STD);
    const res = getNextRuns(parsed, { from: "2027-01-04T09:07:00Z", count, timezone: "utc" });
    assert.equal(res.runs.length, count);
    for (let i = 1; i < res.runs.length; i++) {
      assert.ok(res.runs[i].timestamp > res.runs[i - 1].timestamp);
    }
  }
});

test("Sunday accepts both 0 and 7 with identical schedules", () => {
  const zero = runsIso("0 9 * * 0", { from: "2027-01-04T00:00:00Z", count: 3 });
  const seven = runsIso("0 9 * * 7", { from: "2027-01-04T00:00:00Z", count: 3 });
  assert.deepEqual(zero, seven);
  assert.deepEqual(zero, ["2027-01-10T09:00:00.000Z", "2027-01-17T09:00:00.000Z", "2027-01-24T09:00:00.000Z"]);
});

test("leap-day schedules jump across leap years including the 2100 century gap", () => {
  assert.deepEqual(runsIso("0 0 29 2 *", { from: "2026-01-01T00:00:00Z", count: 3 }), [
    "2028-02-29T00:00:00.000Z",
    "2032-02-29T00:00:00.000Z",
    "2036-02-29T00:00:00.000Z",
  ]);
  // 2096 is a leap year, 2100 is not (divisible by 100, not 400) -> next leap day is 2104.
  assert.deepEqual(runsIso("0 0 29 2 *", { from: "2097-03-01T00:00:00Z", count: 2 }), [
    "2104-02-29T00:00:00.000Z",
    "2108-02-29T00:00:00.000Z",
  ]);
  const gap = getNextRuns(parseCron("0 0 29 2 *", STD), { from: "2097-03-01T00:00:00Z", count: 1, timezone: "utc" }).runs[0];
  // 2097-03-01 -> 2104-02-29 is 2,555 days, i.e. exactly 7 calendar years.
  assert.equal(gap.relativeText, "7 yr");
  const parsed = parseCron("0 0 29 2 *", STD);
  assert.equal(parsed.warnings.some((w) => w.code === "LEAP_DAY"), true);
});

test("year boundary and month-end skips behave correctly", () => {
  assert.deepEqual(runsIso("0 0 1 1 *", { from: "2026-12-31T23:59:00Z", count: 2 }), [
    "2027-01-01T00:00:00.000Z",
    "2028-01-01T00:00:00.000Z",
  ]);
  assert.deepEqual(runsIso("45 23 31 12 *", { from: "2026-12-31T23:46:00Z", count: 2 }), [
    "2027-12-31T23:45:00.000Z",
    "2028-12-31T23:45:00.000Z",
  ]);
  // Day 31 skips February (and April, June, September, November).
  assert.deepEqual(runsIso("0 0 31 * *", { from: "2027-01-31T00:00:00Z", count: 3 }), [
    "2027-03-31T00:00:00.000Z",
    "2027-05-31T00:00:00.000Z",
    "2027-07-31T00:00:00.000Z",
  ]);
  assert.deepEqual(runsIso("0 0 30 * *", { from: "2027-01-30T00:00:00Z", count: 3 }), [
    "2027-03-30T00:00:00.000Z",
    "2027-04-30T00:00:00.000Z",
    "2027-05-30T00:00:00.000Z",
  ]);
  // Quarterly preset crosses into the next year after October.
  assert.deepEqual(runsIso("0 3 1 1,4,7,10 *", { from: "2027-10-01T03:00:00Z", count: 3 }), [
    "2028-01-01T03:00:00.000Z",
    "2028-04-01T03:00:00.000Z",
    "2028-07-01T03:00:00.000Z",
  ]);
  // December 31 OR Fridays: every Friday plus the 31st (which is also a Friday in 2027).
  const orNewYear = runsIso("0 0 31 12 5", { from: "2027-12-01T00:00:00Z", count: 5 });
  assert.deepEqual(orNewYear, [
    "2027-12-03T00:00:00.000Z",
    "2027-12-10T00:00:00.000Z",
    "2027-12-17T00:00:00.000Z",
    "2027-12-24T00:00:00.000Z",
    "2027-12-31T00:00:00.000Z",
  ]);
  // In 2028 December 31 is a Sunday, so the 31st fires independently of the Friday cadence.
  const orNextYear = runsIso("0 0 31 12 5", { from: "2028-11-30T23:00:00Z", count: 6 });
  assert.deepEqual(orNextYear, [
    "2028-12-01T00:00:00.000Z", // Friday the 1st
    "2028-12-08T00:00:00.000Z",
    "2028-12-15T00:00:00.000Z",
    "2028-12-22T00:00:00.000Z",
    "2028-12-29T00:00:00.000Z",
    "2028-12-31T00:00:00.000Z", // Sunday the 31st still runs (OR)
  ]);
});

test("impossible schedules are detected and return no runs", () => {
  const feb31 = parseCron("0 0 31 2 *", STD);
  assert.equal(feb31.ok, true);
  assert.equal(feb31.warnings.some((w) => w.code === "NEVER_RUNS"), true);
  assert.match(detectImpossible(feb31).message, /February never has day 31 \(the latest possible day is 29\)/);

  const res = getNextRuns(feb31, { from: "2027-01-01T00:00:00Z", count: 5, timezone: "utc" });
  assert.equal(res.ok, true);
  assert.deepEqual(res.runs, []);
  assert.match(res.reason, /can never run/);

  const apr31 = parseCron("0 0 31 4,6 *", STD);
  assert.match(detectImpossible(apr31).message, /April and June never have day 31/);

  const feb30 = parseCron("0 0 30,31 2 *", STD);
  assert.match(detectImpossible(feb30).message, /February never has days 30, 31/);

  // OR semantics keeps a February schedule alive through its weekday field.
  const orAlive = parseCron("0 0 31 2 1", STD);
  assert.equal(detectImpossible(orAlive), null);
  assert.deepEqual(runsIso("0 0 31 2 1", { from: "2027-02-01T00:00:00Z", count: 2 }), [
    "2027-02-08T00:00:00.000Z",
    "2027-02-15T00:00:00.000Z",
  ]);

  // Valid day 29 in February is possible (leap years).
  assert.equal(detectImpossible(parseCron("0 0 29 2 *", STD)), null);
});

test("seconds mode simulates sub-minute schedules", () => {
  assert.deepEqual(runsIso("*/10 * * * * *", { mode: "seconds", from: "2027-01-04T09:07:03Z", count: 4 }), [
    "2027-01-04T09:07:10.000Z",
    "2027-01-04T09:07:20.000Z",
    "2027-01-04T09:07:30.000Z",
    "2027-01-04T09:07:40.000Z",
  ]);
  assert.deepEqual(runsIso("30 15 10 * * *", { mode: "seconds", from: "2027-01-04T09:00:00Z", count: 2 }), [
    "2027-01-04T10:15:30.000Z",
    "2027-01-05T10:15:30.000Z",
  ]);
  const parsed = parseCron("30 15 10 * * *", SEC);
  const run = getNextRuns(parsed, { from: "2027-01-04T09:00:00Z", count: 1, timezone: "utc" }).runs[0];
  assert.equal(run.timeLabel, "10:15:30");
  assert.equal(run.second, 30);
  assert.equal(run.relativeText, "1 hr 15 min");

  assert.deepEqual(runsIso("* * * * * *", { mode: "seconds", from: "2027-01-04T09:07:03Z", count: 3 }), [
    "2027-01-04T09:07:04.000Z",
    "2027-01-04T09:07:05.000Z",
    "2027-01-04T09:07:06.000Z",
  ]);
});

test("getNextRuns validates inputs and clamps counts", () => {
  const bad = parseCron("not a cron", STD);
  const res = getNextRuns(bad, { from: "2027-01-01T00:00:00Z", count: 5, timezone: "utc" });
  assert.equal(res.ok, false);
  assert.deepEqual(res.runs, []);
  assert.equal(res.error, bad.error);

  const parsed = parseCron("*/15 * * * *", STD);
  const badFrom = getNextRuns(parsed, { from: "not-a-date", count: 3, timezone: "utc" });
  assert.equal(badFrom.ok, false);
  assert.equal(badFrom.error, "Invalid start date/time.");

  const clampedLow = getNextRuns(parsed, { from: "2027-01-04T09:07:00Z", count: 0, timezone: "utc" });
  assert.equal(clampedLow.runs.length, 8); // 0 falls back to the default of 8
  const clampedHigh = getNextRuns(parsed, { from: "2027-01-04T09:07:00Z", count: 500, timezone: "utc" });
  assert.equal(clampedHigh.runs.length, 50);
  const isoString = getNextRuns(parsed, { from: "2027-01-04T09:07:00Z", count: 1, timezone: "utc" });
  const isoNumber = getNextRuns(parsed, { from: Date.parse("2027-01-04T09:07:00Z"), count: 1, timezone: "utc" });
  assert.equal(isoString.runs[0].iso, isoNumber.runs[0].iso);
  assert.equal(isoString.runs[0].iso, "2027-01-04T09:15:00.000Z");
});

// ===================== UTC / local handling =====================

test("formatOffset and getZonedParts produce deterministic labels", () => {
  assert.equal(formatOffset(0), "UTC+00:00");
  assert.equal(formatOffset(330), "UTC+05:30");
  assert.equal(formatOffset(-300), "UTC-05:00");
  assert.equal(formatOffset(345), "UTC+05:45");
  assert.equal(formatOffset(-210), "UTC-03:30");

  const d = new Date("2027-01-04T09:07:05.000Z");
  const u = getZonedParts(d, "utc");
  assert.equal(u.year, 2027);
  assert.equal(u.month, 1);
  assert.equal(u.day, 4);
  assert.equal(u.hour, 9);
  assert.equal(u.minute, 7);
  assert.equal(u.second, 5);
  assert.equal(u.dow, 1);
  assert.equal(u.weekday, "Monday");
  assert.equal(u.weekdayShort, "Mon");
  assert.equal(u.monthName, "January");
  assert.equal(u.monthShort, "Jan");
  assert.equal(u.dateIso, "2027-01-04");
  assert.equal(u.offsetLabel, "UTC+00:00");
  assert.equal(formatZonedDateTime(d, "utc"), "Mon, 4 Jan 2027, 09:07:05 (UTC+00:00)");
  assert.equal(formatZonedDateTime("not-a-date", "utc"), "");
  assert.equal(getZonedParts("nope", "utc"), null);

  const built = buildZonedDate(2027, 1, 4, 9, 15, 0, "utc");
  assert.equal(built.toISOString(), "2027-01-04T09:15:00.000Z");
});

test("formatRelative covers seconds, minutes, hours, days, and years", () => {
  assert.equal(formatRelative(0), "now");
  assert.equal(formatRelative(-5000), "now");
  assert.equal(formatRelative(500), "less than 1 sec");
  assert.equal(formatRelative(45 * 1000), "45 sec");
  assert.equal(formatRelative(4 * 60 * 1000), "4 min");
  assert.equal(formatRelative((4 * 60 + 30) * 1000), "4 min 30 sec");
  assert.equal(formatRelative(60 * 60 * 1000), "1 hr");
  assert.equal(formatRelative((2 * 3600 + 15 * 60) * 1000), "2 hr 15 min");
  assert.equal(formatRelative(24 * 3600 * 1000), "1 day");
  assert.equal(formatRelative((24 + 4) * 3600 * 1000), "1 day 4 hr");
  assert.equal(formatRelative(3 * 24 * 3600 * 1000), "3 days");
  assert.equal(formatRelative(400 * 24 * 3600 * 1000), "1 yr 1 mo");
  assert.equal(formatRelative(800 * 24 * 3600 * 1000), "2 yr 2 mo");
});

test("local timezone simulation keeps the local wall-clock schedule and offset labels", () => {
  const parsed = parseCron("0 9 * * *", STD);
  const from = new Date("2027-01-04T00:00:00Z");
  const res = getNextRuns(parsed, { from, count: 5, timezone: "local" });
  assert.equal(res.ok, true);
  assert.equal(res.runs.length, 5);
  let prev = from.getTime();
  for (const run of res.runs) {
    assert.ok(run.timestamp > prev);
    prev = run.timestamp;
    assert.equal(run.hour, 9);
    assert.equal(run.minute, 0);
    const parts = getZonedParts(run.date, "local");
    assert.equal(parts.hour, 9);
    assert.equal(parts.minute, 0);
    assert.equal(run.offsetLabel, parts.offsetLabel);
    assert.equal(run.offsetLabel, formatOffset(-run.date.getTimezoneOffset()));
    assert.equal(run.dateLabel, `${parts.weekdayShort}, ${parts.day} ${parts.monthShort} ${parts.year}`);
  }
  // Local and UTC evaluation describe the same absolute instants in this setup? Only when offset is fixed;
  // instead verify the local run is exactly at local 09:00 on consecutive days.
  const dayDiff = Math.round((res.runs[1].timestamp - res.runs[0].timestamp) / 3600000);
  assert.ok(dayDiff === 24 || dayDiff === 23 || dayDiff === 25, `unexpected day gap ${dayDiff}h`);
});

test("local activity and timeline counts stay consistent", () => {
  const parsed = parseCron("0 9 * * *", STD);
  const from = new Date("2027-01-04T00:00:00Z");
  const activity = buildActivity(parsed, { from, timezone: "local", days: 30 });
  assert.equal(activity.ok, true);
  assert.equal(activity.days.length, 30);
  assert.equal(activity.total, 30);
  assert.equal(activity.perMatchingDay, 1);
  assert.equal(activity.avgPerDayLabel, "1");
  const timeline = buildHourlyTimeline(parsed, { from, timezone: "local" });
  assert.equal(timeline.slots.length, 24);
  assert.ok(timeline.total >= 1 && timeline.total <= 2);
  assert.equal(timeline.total, timeline.slots.reduce((sum, s) => sum + s.count, 0));
});

// ===================== Descriptions =====================

test("describeCron produces deterministic plain-English descriptions", () => {
  const cases = [
    ["* * * * *", "Every minute."],
    ["*/5 * * * *", "Every 5 minutes."],
    ["*/15 * * * *", "Every 15 minutes."],
    ["0 * * * *", "At minute 0 of every hour."],
    ["*/15 9-17 * * 1-5", "Every 15 minutes during 09:00–17:59, on Monday through Friday."],
    ["30 8 * * 1-5", "At 08:30, on Monday through Friday."],
    ["0 9 * * *", "At 09:00."],
    ["0 9 * * 1", "At 09:00, on Monday."],
    ["0 6 1 * *", "At 06:00, on the 1st of the month."],
    ["0 3 1 1,4,7,10 *", "At 03:00, on the 1st of the month in January, April, July, and October."],
    ["0 0 1 1 *", "At 00:00, on the 1st of the month in January."],
    ["30 23 * * 0", "At 23:30, on Sunday."],
    ["0 0 29 2 *", "At 00:00, on the 29th of the month in February."],
    ["0 9 * * 1,3,5", "At 09:00, on Monday, Wednesday, and Friday."],
    ["0 0 * * 6,0", "At 00:00, on Saturday and Sunday."],
    ["0 9 * * 1-7", "At 09:00, on every day of the week."],
    ["0 9 * * MON-FRI", "At 09:00, on Monday through Friday."],
    ["0 9-17 * * *", "At minute 0 of hours 09 through 17."],
    ["0,30 9-17 * * *", "At minutes 0 and 30 of hours 09 through 17."],
    ["0 9,12,18 * * *", "At 09:00, 12:00, and 18:00."],
    ["*/15 9 * * *", "Every 15 minutes during 09:00–09:59."],
    ["*/10 9,13 * * *", "Every 10 minutes during hours 9 and 13."],
    ["* 9-17 * * *", "Every minute during 09:00–17:59."],
    ["0 0 1,15 * *", "At 00:00, on the 1st and 15th of the month."],
    ["0 0 1-5 * *", "At 00:00, on days 1 through 5 of the month."],
    ["0 0 */2 * *", "At 00:00, on every 2nd day of the month."],
    ["0 0 * 3-5 *", "At 00:00 in March through May."],
    ["0 0 31 12 5", "At 00:00 in December, on the 31st of the month OR on Friday (Vixie cron runs when either matches)."],
    ["@daily", "At 00:00."],
    ["@weekly", "At 00:00, on Sunday."],
  ];
  for (const [expr, expected] of cases) {
    const parsed = parseCron(expr, STD);
    assert.equal(parsed.ok, true, expr);
    assert.equal(describeCron(parsed).text, expected, expr);
  }
});

test("descriptions phrase Vixie OR and star-step AND honestly", () => {
  const or = describeCron(parseCron("0 9 1 * 1", STD));
  assert.equal(or.text, "At 09:00, on the 1st of the month OR on Monday (Vixie cron runs when either matches).");
  assert.equal(or.dayRule, "or");
  assert.equal(or.notes.some((n) => n.includes("Vixie cron uses OR")), true);

  const andQuirk = describeCron(parseCron("0 9 */2 * 1", STD));
  assert.equal(andQuirk.text, "At 09:00, on every 2nd day of the month AND on Monday.");
  assert.equal(andQuirk.dayRule, "and");
  assert.equal(andQuirk.notes.some((n) => n.includes("counts as unrestricted in Vixie cron")), true);

  const orLong = describeCron(parseCron("0 9 1,15 * MON-FRI", STD));
  assert.equal(orLong.text, "At 09:00, on the 1st and 15th of the month OR on Monday through Friday (Vixie cron runs when either matches).");

  const dom31 = describeCron(parseCron("0 0 31 * *", STD));
  assert.equal(dom31.notes.some((n) => n.includes("Day 31 is skipped")), true);

  const invalid = describeCron(parseCron("nope", STD));
  assert.equal(invalid.text, "");
  assert.deepEqual(invalid.notes, []);
});

test("describeTime handles seconds mode phrasing", () => {
  const cases = [
    ["* * * * * *", "Every second"],
    ["*/10 * * * * *", "Every 10 seconds"],
    ["0 * * * * *", "At second 0 of every minute"],
    ["0,30 * * * * *", "At seconds 0 and 30 of every minute"],
    ["0 30 9 * * *", "At 09:30:00"],
    ["0 0 9 * * *", "At 09:00:00"],
    ["0 0,30 9 * * *", "At 09:00:00 and 09:30:00"],
    ["30 */15 9-17 * * 1-5", "Every 15 minutes during 09:00–17:59, at second 30"],
    ["0,30 */15 9-17 * * 1-5", "Every 15 minutes during 09:00–17:59, at seconds 0 and 30"],
    ["* 0 9 * * *", "Every second at 09:00"],
    ["* */15 * * * *", "Every 15 minutes (every second)"],
    ["0 */15 * * * *", "Every 15 minutes, at second 0"],
    ["30 9 * * * *", "At minute 9 of every hour, at second 30"],
  ];
  for (const [expr, expected] of cases) {
    const parsed = parseCron(expr, SEC);
    assert.equal(parsed.ok, true, expr);
    assert.equal(describeTime(parsed), expected, expr);
  }
  const full = describeCron(parseCron("30 */15 9-17 * * 1-5", SEC));
  assert.equal(full.text, "Every 15 minutes during 09:00–17:59, at second 30, on Monday through Friday.");
});

test("explainField explains each field type in plain English", () => {
  assert.equal(explainField("*", "minute"), "Every minute");
  assert.equal(explainField("*/15", "minute"), "Every 15 minutes (at 0, 15, 30, 45)");
  assert.equal(explainField("5", "minute"), "At minute 5 of every hour");
  assert.equal(explainField("0,30", "minute"), "At minutes 0 and 30 of every hour");
  assert.equal(explainField("*", "hour"), "Every hour (00–23)");
  assert.equal(explainField("9-17", "hour"), "Hours 09 through 17");
  assert.equal(explainField("9", "hour"), "Hour 09 (09:00–09:59)");
  assert.equal(explainField("9,12,18", "hour"), "Hours 09, 12, and 18");
  assert.equal(explainField("*/2", "hour"), "Every 2 hours (at 00, 02, 04, 06, 08, 10, 12, 14, 16, 18, 20, 22)");
  assert.equal(explainField("*", "dom"), "Every day of the month");
  assert.equal(explainField("1", "dom"), "The 1st of the month");
  assert.equal(explainField("1,15", "dom"), "Days 1 and 15 of the month");
  assert.equal(explainField("1-5", "dom"), "Days 1 through 5 of the month");
  assert.equal(explainField("*/2", "dom"), "Every 2nd day of the month (01, 03, 05, 07, 09, 11, 13, 15, 17, 19, … (+6 more))");
  assert.equal(explainField("5/10", "dom"), "Every 10th day starting on the 5th (5, 15, 25)");
  assert.equal(explainField("*", "month"), "Every month (January–December)");
  assert.equal(explainField("1", "month"), "Only in January");
  assert.equal(explainField("1,4,7,10", "month"), "Months January, April, July, and October");
  assert.equal(explainField("JAN-MAR", "month"), "Months January through March");
  assert.equal(explainField("*/3", "month"), "Every 3rd month (Jan, Apr, Jul, Oct)");
  assert.equal(explainField("*", "dow"), "Every day of the week (Sunday–Saturday)");
  assert.equal(explainField("1", "dow"), "Only on Monday");
  assert.equal(explainField("1-5", "dow"), "Days Monday through Friday");
  assert.equal(explainField("1,3,5", "dow"), "Days Monday, Wednesday, and Friday");
  assert.equal(explainField("6,0", "dow"), "Days Saturday and Sunday");
  assert.equal(explainField("*/2", "dow"), "Every 2nd day of the week (Sun, Tue, Thu, Sat)");
  assert.equal(explainField("*/10", "second"), "Every 10 seconds (at 0, 10, 20, 30, 40, 50)");
  assert.equal(explainField("0", "second"), "At second 0");
  assert.match(explainField("99", "minute"), /out of range/);
});

// ===================== Timeline & activity =====================

test("24-hour timeline buckets runs per hour", () => {
  const parsed = parseCron("*/15 9-17 * * 1-5", STD);
  const tl = buildHourlyTimeline(parsed, { from: "2027-01-04T08:30:00Z", timezone: "utc" });
  assert.equal(tl.ok, true);
  assert.equal(tl.slots.length, 24);
  assert.equal(tl.total, 36); // 9 hours * 4 runs
  assert.equal(tl.maxCount, 4);
  assert.equal(tl.slots[0].label, "08:00");
  assert.equal(tl.slots[0].count, 0);
  for (let i = 1; i <= 9; i++) {
    assert.equal(tl.slots[i].label, `${String(8 + i).padStart(2, "0")}:00`);
    assert.equal(tl.slots[i].count, 4);
  }
  for (let i = 10; i < 24; i++) assert.equal(tl.slots[i].count, 0);
  assert.equal(tl.slots.reduce((s, x) => s + x.count, 0), tl.total);

  // Saturday has no business-hour runs in the next 24 hours.
  const weekend = buildHourlyTimeline(parsed, { from: "2027-01-09T08:00:00Z", timezone: "utc" });
  assert.equal(weekend.total, 0);
  assert.equal(weekend.maxCount, 0);
});

test("24-hour timeline counts dense schedules without enumerating every run", () => {
  const everyMinute = buildHourlyTimeline(parseCron("* * * * *", STD), { from: "2027-01-04T00:00:00Z", timezone: "utc" });
  assert.equal(everyMinute.total, 1440);
  assert.equal(everyMinute.maxCount, 60);

  const everySecond = buildHourlyTimeline(parseCron("* * * * * *", SEC), { from: "2027-01-04T00:00:00Z", timezone: "utc" });
  assert.equal(everySecond.total, 86400);
  assert.equal(everySecond.maxCount, 3600);

  const secStep = buildHourlyTimeline(parseCron("*/10 * * * * *", SEC), { from: "2027-01-04T00:00:00Z", timezone: "utc" });
  assert.equal(secStep.total, 8640);
  assert.equal(secStep.maxCount, 360);
});

test("30-day activity counts weekdays, month boundaries, and dense schedules", () => {
  const parsed = parseCron("*/15 9-17 * * 1-5", STD);
  const act = buildActivity(parsed, { from: "2027-01-04T08:30:00Z", timezone: "utc", days: 30 });
  assert.equal(act.ok, true);
  assert.equal(act.days.length, 30);
  assert.equal(act.days[0].dateIso, "2027-01-04");
  assert.equal(act.days[29].dateIso, "2027-02-02");
  assert.equal(act.perMatchingDay, 36);
  assert.equal(act.total, 792); // 22 weekdays * 36 runs
  assert.equal(act.maxCount, 36);
  assert.equal(act.avgPerDayLabel, "26.4");
  assert.equal(act.days[0].count, 36);
  assert.equal(act.days[5].count, 0); // Saturday 9 Jan
  assert.equal(act.days[6].count, 0); // Sunday 10 Jan
  assert.equal(act.days[7].count, 36); // Monday 11 Jan
  assert.equal(act.days.reduce((s, d) => s + d.count, 0), act.total);

  const dense = buildActivity(parseCron("* * * * *", STD), { from: "2027-01-04T00:00:00Z", timezone: "utc", days: 30 });
  assert.equal(dense.total, 43200);
  assert.equal(dense.perMatchingDay, 1440);
  assert.equal(dense.avgPerDayLabel, "1440");

  const leap = buildActivity(parseCron("0 0 29 2 *", STD), { from: "2027-01-01T00:00:00Z", timezone: "utc", days: 30 });
  assert.equal(leap.total, 0);

  const leapWindow = buildActivity(parseCron("0 0 29 2 *", STD), { from: "2028-02-01T00:00:00Z", timezone: "utc", days: 30 });
  assert.equal(leapWindow.total, 1);
  assert.equal(leapWindow.days.find((d) => d.dateIso === "2028-02-29").count, 1);
  assert.equal(leapWindow.avgPerDayLabel, "0");

  const orRule = buildActivity(parseCron("0 9 1 * 1", STD), { from: "2027-01-01T00:00:00Z", timezone: "utc", days: 31 });
  // January 2027: Mondays 4, 11, 18, 25 plus the 1st = 5 matching days.
  assert.equal(orRule.total, 5);

  const sec = buildActivity(parseCron("*/10 * * * * *", SEC), { from: "2027-01-04T00:00:00Z", timezone: "utc", days: 30 });
  assert.equal(sec.perMatchingDay, 8640);
  assert.equal(sec.total, 8640 * 30);
});

test("buildScheduleReport bundles runs, timeline, activity, stats, and description", () => {
  const parsed = parseCron("*/15 9-17 * * 1-5", STD);
  const rep = buildScheduleReport(parsed, { from: "2027-01-04T08:30:00Z", timezone: "utc", count: 8 });
  assert.equal(rep.ok, true);
  assert.equal(rep.runs.length, 8);
  assert.equal(rep.stats.runsNext24h, 36);
  assert.equal(rep.stats.runsNext30Days, 792);
  assert.equal(rep.stats.avgPerDayLabel, "26.4");
  assert.equal(rep.stats.perMatchingDay, 36);
  assert.equal(rep.stats.nextRun.iso, "2027-01-04T09:00:00.000Z");
  assert.equal(rep.stats.nextRelative, "30 min");
  assert.equal(rep.description.text, "Every 15 minutes during 09:00–17:59, on Monday through Friday.");
  assert.equal(rep.timeline.total, 36);
  assert.equal(rep.activity.total, 792);

  const bad = buildScheduleReport(parseCron("bad", STD), {});
  assert.equal(bad.ok, false);
  assert.ok(bad.error.length > 0);
});

// ===================== Builder helpers =====================

test("buildFieldExpression converts builder state into cron tokens", () => {
  assert.equal(buildFieldExpression("minute", { mode: "every" }).expr, "*");
  assert.equal(buildFieldExpression("minute", { mode: "values", values: [30, 0, 15, 15] }).expr, "0,15,30");
  assert.equal(buildFieldExpression("minute", { mode: "values", values: [7, 99, -1, 3.5] }).expr, "7");
  const emptyValues = buildFieldExpression("hour", { mode: "values", values: [] });
  assert.equal(emptyValues.ok, true);
  assert.equal(emptyValues.expr, "*");
  assert.match(emptyValues.warning, /No values selected/);

  assert.equal(buildFieldExpression("hour", { mode: "range", rangeStart: 9, rangeEnd: 17 }).expr, "9-17");
  assert.equal(buildFieldExpression("hour", { mode: "range", rangeStart: 5, rangeEnd: 5 }).expr, "5");
  const badRange = buildFieldExpression("hour", { mode: "range", rangeStart: 17, rangeEnd: 9 });
  assert.equal(badRange.ok, false);
  assert.match(badRange.error, /must be less than or equal/);
  const outRange = buildFieldExpression("hour", { mode: "range", rangeStart: 0, rangeEnd: 24 });
  assert.equal(outRange.ok, false);

  assert.equal(buildFieldExpression("minute", { mode: "step", stepN: 15, stepBase: "*" }).expr, "*/15");
  assert.equal(buildFieldExpression("minute", { mode: "step", stepN: 1, stepBase: "*" }).expr, "*");
  assert.equal(buildFieldExpression("minute", { mode: "step", stepN: 2, stepBase: 5 }).expr, "5/2");
  assert.equal(buildFieldExpression("minute", { mode: "step", stepN: 1, stepBase: 5 }).expr, "5");
  assert.equal(buildFieldExpression("dow", { mode: "step", stepN: 2, stepBase: 7 }).expr, "0/2");
  assert.equal(buildFieldExpression("dow", { mode: "values", values: [7, 1] }).expr, "0,1");
  assert.equal(buildFieldExpression("dow", { mode: "range", rangeStart: 1, rangeEnd: 5 }).expr, "1-5");
  assert.equal(buildFieldExpression("month", { mode: "range", rangeStart: 1, rangeEnd: 12 }).expr, "1-12");
  assert.equal(buildFieldExpression("minute", { mode: "step", stepN: 0, stepBase: "*" }).ok, false);
  assert.equal(buildFieldExpression("minute", { mode: "step", stepN: 60, stepBase: "*" }).ok, false);
  assert.equal(buildFieldExpression("hour", { mode: "step", stepN: 2.5, stepBase: "*" }).ok, false);
  assert.equal(buildFieldExpression("unknown", { mode: "every" }).ok, false);
});

test("parseFieldToBuilder infers modes from raw tokens", () => {
  assert.equal(parseFieldToBuilder("*", "minute").mode, "every");
  const stepAll = parseFieldToBuilder("*/15", "minute");
  assert.equal(stepAll.mode, "step");
  assert.equal(stepAll.stepN, 15);
  assert.equal(stepAll.stepBase, "*");

  const stepFrom = parseFieldToBuilder("5/2", "dow");
  assert.equal(stepFrom.mode, "step");
  assert.equal(stepFrom.stepN, 2);
  assert.equal(stepFrom.stepBase, 5);

  const range = parseFieldToBuilder("9-17", "hour");
  assert.equal(range.mode, "range");
  assert.equal(range.rangeStart, 9);
  assert.equal(range.rangeEnd, 17);

  const namedRange = parseFieldToBuilder("MON-FRI", "dow");
  assert.equal(namedRange.mode, "range");
  assert.equal(namedRange.rangeStart, 1);
  assert.equal(namedRange.rangeEnd, 5);

  const list = parseFieldToBuilder("1,3,5", "dow");
  assert.equal(list.mode, "values");
  assert.deepEqual(list.values, [1, 3, 5]);

  const complex = parseFieldToBuilder("1-5,10", "dom");
  assert.equal(complex.mode, "values");
  assert.deepEqual(complex.values, [1, 2, 3, 4, 5, 10]);

  const sundayEnd = parseFieldToBuilder("5-7", "dow");
  assert.equal(sundayEnd.mode, "values");
  assert.deepEqual(sundayEnd.values, [0, 5, 6]);

  const single = parseFieldToBuilder("7", "dow");
  assert.equal(single.mode, "values");
  assert.deepEqual(single.values, [0]);

  const stepOne = parseFieldToBuilder("*/1", "minute");
  assert.equal(stepOne.mode, "every");

  const invalid = parseFieldToBuilder("bogus", "minute");
  assert.equal(invalid.valid, false);
  assert.equal(invalid.mode, "every");

  assert.equal(parseFieldToBuilder("", "hour").mode, "every");
});

test("replaceFieldInExpression writes a single field back without touching the rest", () => {
  assert.equal(replaceFieldInExpression("*/15 9-17 * * 1-5", "standard", "minute", "0,30"), "0,30 9-17 * * 1-5");
  assert.equal(replaceFieldInExpression("*/15 9-17 * * 1-5", "standard", "dow", "1,3,5"), "*/15 9-17 * * 1,3,5");
  assert.equal(replaceFieldInExpression("*/15 9-17 * * 1-5", "standard", "month", "1-6"), "*/15 9-17 * 1-6 1-5");
  assert.equal(replaceFieldInExpression("0 9 * * *", "seconds", "second", "*/10"), "*/10 0 9 * * *");
  assert.equal(replaceFieldInExpression("@daily", "standard", "hour", "8"), "0 8 * * *");
  assert.equal(replaceFieldInExpression("@daily", "seconds", "second", "30"), "30 0 0 * * *");
  // Incomplete expressions recover to a full default field set with the edited field applied.
  assert.equal(replaceFieldInExpression("0 9 *", "standard", "minute", "5"), "5 * * * *");
  assert.equal(replaceFieldInExpression("", "standard", "hour", "6"), "* 6 * * *");
  assert.equal(replaceFieldInExpression("0 9 * * *", "standard", "second", "5"), "0 9 * * *");
});

test("convertExpressionMode converts between 5-field and 6-field forms", () => {
  const up = convertExpressionMode("*/15 9-17 * * 1-5", "standard", "seconds");
  assert.equal(up.expr, "0 */15 9-17 * * 1-5");
  assert.equal(up.changed, true);
  assert.equal(up.warning, null);

  const down = convertExpressionMode("0 */15 9-17 * * 1-5", "seconds", "standard");
  assert.equal(down.expr, "*/15 9-17 * * 1-5");
  assert.equal(down.changed, true);
  assert.equal(down.warning, null);

  const downLoud = convertExpressionMode("*/10 * * * * *", "seconds", "standard");
  assert.equal(downLoud.expr, "* * * * *");
  assert.match(downLoud.warning, /Seconds field "\*\/10" was removed/);

  const macroUp = convertExpressionMode("@daily", "standard", "seconds");
  assert.equal(macroUp.expr, "0 0 0 * * *");

  const same = convertExpressionMode("0 9 * * *", "standard", "standard");
  assert.equal(same.expr, "0 9 * * *");
  assert.equal(same.changed, false);

  // Mismatched token counts are left untouched instead of being corrupted.
  const untouched = convertExpressionMode("0 9 * *", "standard", "seconds");
  assert.equal(untouched.expr, "0 9 * *");
  assert.equal(untouched.changed, false);
});

// ===================== Exports =====================

test("exportCrontab produces a commented line with sanitized command and comment", () => {
  const parsed = parseCron("*/15 9-17 * * 1-5", STD);
  const res = exportCrontab(parsed, { command: "/opt/jobs/sync.sh --quiet", comment: "Weekday sync" });
  assert.equal(res.ok, true);
  assert.equal(res.text, "# Weekday sync\n*/15 9-17 * * 1-5 /opt/jobs/sync.sh --quiet");
  assert.equal(res.expression, "*/15 9-17 * * 1-5");

  const defaults = exportCrontab(parsed, {});
  assert.equal(defaults.ok, true);
  assert.match(defaults.text, /^# Every 15 minutes during 09:00–17:59, on Monday through Friday\.\n\*\/15 9-17 \* \* 1-5 \/usr\/local\/bin\/backup\.sh/);

  const multiline = exportCrontab(parsed, { command: "echo one\necho two", comment: "line1\nline2" });
  assert.equal(multiline.text, "# line1 line2\n*/15 9-17 * * 1-5 echo one echo two");
  assert.equal(multiline.text.split("\n").length, 2);

  const percent = exportCrontab(parsed, { command: "date +%F >> /tmp/d.log" });
  assert.equal(percent.warnings.some((w) => w.code === "PERCENT_ESCAPE" && w.level === "warn"), true);

  const trivialSec = exportCrontab(parseCron("0 */15 9-17 * * 1-5", SEC), { command: "job" });
  assert.equal(trivialSec.expression, "*/15 9-17 * * 1-5");
  assert.equal(trivialSec.text.endsWith("\n*/15 9-17 * * 1-5 job"), true);
  assert.equal(trivialSec.warnings.some((w) => w.code === "SECONDS_DROPPED"), true);

  const loudSec = exportCrontab(parseCron("*/10 * * * * *", SEC), { command: "job" });
  assert.equal(loudSec.expression, "*/10 * * * * *");
  assert.equal(loudSec.text.endsWith("\n*/10 * * * * * job"), true);
  assert.equal(loudSec.warnings.some((w) => w.code === "SECONDS_UNSUPPORTED" && w.level === "warn"), true);

  const macro = exportCrontab(parseCron("@daily", STD), { command: "job" });
  assert.equal(macro.text.endsWith("\n0 0 * * * job"), true);
  assert.equal(macro.warnings.some((w) => w.code === "MACRO_EXPANDED"), true);

  const bad = exportCrontab(parseCron("nope", STD), {});
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.warnings, []);
});

test("exportGitHubActionsYaml builds a valid schedule workflow with UTC notes", () => {
  const parsed = parseCron("*/15 9-17 * * 1-5", STD);
  const res = exportGitHubActionsYaml(parsed, { workflowName: "Nightly backup", command: "npm run backup" });
  assert.equal(res.ok, true);
  assert.equal(res.expression, "*/15 9-17 * * 1-5");
  assert.equal(res.jobId, "nightly-backup");
  assert.match(res.text, /^name: Nightly backup\n/);
  assert.match(res.text, /\non:\n  schedule:\n    - cron: '\*\/15 9-17 \* \* 1-5'\n  workflow_dispatch:\n/);
  assert.match(res.text, /\njobs:\n  nightly-backup:\n    runs-on: ubuntu-latest\n/);
  assert.match(res.text, /        run: \|\n          npm run backup\n$/);
  assert.equal(res.warnings.some((w) => w.code === "ACTIONS_UTC"), true);
  assert.equal(res.warnings.some((w) => w.code === "ACTIONS_MIN_INTERVAL"), false);

  // Seconds-only-zero is dropped silently with an info note.
  const secZero = exportGitHubActionsYaml(parseCron("0 30 8 * * 1-5", SEC), { command: "job" });
  assert.equal(secZero.expression, "30 8 * * 1-5");
  assert.match(secZero.text, /- cron: '30 8 \* \* 1-5'/);
  assert.equal(secZero.warnings.some((w) => w.code === "SECONDS_DROPPED"), true);

  // Non-trivial seconds are dropped with a warning and the 5-field equivalent is emitted.
  const secLoud = exportGitHubActionsYaml(parseCron("*/10 * * * * *", SEC), { command: "job" });
  assert.equal(secLoud.expression, "* * * * *");
  assert.equal(secLoud.warnings.some((w) => w.code === "SECONDS_UNSUPPORTED" && w.level === "warn"), true);
  // Every minute is more frequent than the Actions 5-minute floor.
  assert.equal(secLoud.warnings.some((w) => w.code === "ACTIONS_MIN_INTERVAL"), true);

  // Exactly every 5 minutes is allowed by Actions.
  const fiveMin = exportGitHubActionsYaml(parseCron("*/5 * * * *", STD), { command: "job" });
  assert.equal(fiveMin.warnings.some((w) => w.code === "ACTIONS_MIN_INTERVAL"), false);

  const everyMinute = exportGitHubActionsYaml(parseCron("* * * * *", STD), { command: "job" });
  assert.equal(everyMinute.warnings.some((w) => w.code === "ACTIONS_MIN_INTERVAL"), true);
});

test("exportGitHubActionsYaml quotes hostile workflow names and preserves command lines", () => {
  const parsed = parseCron("0 9 * * *", STD);
  const res = exportGitHubActionsYaml(parsed, {
    workflowName: "Nightly: 'backup' <img src=x>",
    command: "echo one\necho two\n\necho three",
  });
  assert.equal(res.ok, true);
  assert.match(res.text, /^name: 'Nightly: ''backup'' <img src=x>'\n/);
  assert.match(res.text, /\n  nightly-backup-img-src-x:\n/);
  assert.match(res.text, /        run: \|\n          echo one\n          echo two\n\n          echo three\n$/);

  const defaults = exportGitHubActionsYaml(parsed, {});
  assert.match(defaults.text, /^name: Scheduled job\n/);
  assert.match(defaults.text, /\n  scheduled-job:\n/);

  const fallbackName = exportGitHubActionsYaml(parsed, { workflowName: "***" });
  assert.equal(fallbackName.jobId, "scheduled-job");
  assert.equal(fallbackName.text.startsWith("name: '***'\n"), true);

  const bad = exportGitHubActionsYaml(parseCron("0 9 * *", STD), {});
  assert.equal(bad.ok, false);
  assert.equal(bad.text, "");
});

test("exportSystemdOnCalendar approximates schedules and splits Vixie OR rules", () => {
  const cal = (expr, mode = "standard") => exportSystemdOnCalendar(parseCron(expr, { mode }), {});

  assert.deepEqual(cal("*/15 9-17 * * 1-5").onCalendar, ["Mon..Fri *-*-* 09..17:0/15:00"]);
  assert.deepEqual(cal("0 9 * * *").onCalendar, ["*-*-* 09:00:00"]);
  assert.deepEqual(cal("0 6 1 * *").onCalendar, ["*-*-01 06:00:00"]);
  assert.deepEqual(cal("0 3 1 1,4,7,10 *").onCalendar, ["*-01,04,07,10-01 03:00:00"]);
  assert.deepEqual(cal("0 0 1 1 *").onCalendar, ["*-01-01 00:00:00"]);
  assert.deepEqual(cal("* * * * *").onCalendar, ["*-*-* *:*:00"]);
  assert.deepEqual(cal("30 23 * * 0").onCalendar, ["Sun *-*-* 23:30:00"]);
  assert.deepEqual(cal("0 0 29 2 *").onCalendar, ["*-02-29 00:00:00"]);
  assert.deepEqual(cal("0 0 1,15 * *").onCalendar, ["*-*-01,15 00:00:00"]);
  assert.deepEqual(cal("0 0 * * 1,3,5").onCalendar, ["Mon,Wed,Fri *-*-* 00:00:00"]);
  assert.deepEqual(cal("0 9-17 * * *").onCalendar, ["*-*-* 09..17:00:00"]);
  assert.deepEqual(cal("0 */2 * * *").onCalendar, ["*-*-* 0/2:00:00"]);
  assert.deepEqual(cal("*/15 * * * *").onCalendar, ["*-*-* *:0/15:00"]);
  assert.deepEqual(cal("0 0 * * *").onCalendar, ["*-*-* 00:00:00"]);
  assert.deepEqual(cal("0 0 */2 * *").onCalendar, ["*-*-01,03,05,07,09,11,13,15,17,19,21,23,25,27,29,31 00:00:00"]);

  // Seconds mode maps natively to Hour:Minute:Second.
  assert.deepEqual(cal("*/10 * * * * *", "seconds").onCalendar, ["*-*-* *:*:0/10"]);
  assert.deepEqual(cal("30 0 9 * * *", "seconds").onCalendar, ["*-*-* 09:00:30"]);
  assert.deepEqual(cal("0 */15 9-17 * * 1-5", "seconds").onCalendar, ["Mon..Fri *-*-* 09..17:0/15:00"]);

  // OR semantics become two OnCalendar= lines (a union in systemd).
  const orRes = cal("0 9 1 * 1");
  assert.deepEqual(orRes.onCalendar, ["Mon *-*-* 09:00:00", "*-*-01 09:00:00"]);
  assert.equal(orRes.warnings.some((w) => w.code === "OR_SPLIT"), true);
  assert.match(orRes.text, /OnCalendar=Mon \*-\*-\* 09:00:00\nOnCalendar=\*-\*-01 09:00:00/);

  const res = cal("*/15 9-17 * * 1-5");
  assert.equal(res.ok, true);
  assert.match(res.text, /^\[Unit\]\nDescription=Every 15 minutes during 09:00–17:59, on Monday through Friday\.\n\n\[Timer\]\nOnCalendar=Mon\.\.Fri \*-\*-\* 09\.\.17:0\/15:00\nPersistent=false\n\n\[Install\]\nWantedBy=timers\.target\n$/);
  assert.equal(res.warnings.some((w) => w.code === "APPROX" && w.level === "warn"), true);
  assert.equal(res.warnings.some((w) => w.code === "TZ_NOTE"), true);

  const dom31 = cal("0 0 31 * *");
  assert.equal(dom31.warnings.some((w) => w.code === "MONTH_END"), true);
  const dom1 = cal("0 0 1 * *");
  assert.equal(dom1.warnings.some((w) => w.code === "MONTH_END"), false);

  const customDesc = exportSystemdOnCalendar(parseCron("0 9 * * *", STD), { description: "Nightly\nreport" });
  assert.match(customDesc.text, /\nDescription=Nightly report\n/);

  const bad = exportSystemdOnCalendar(parseCron("bad", STD), {});
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.onCalendar, []);
});

// ===================== Security / escaping =====================

test("escapeHtml neutralizes every HTML-significant character", () => {
  assert.equal(escapeHtml(`<script>window.pwned = 1</script>`), "&lt;script&gt;window.pwned = 1&lt;/script&gt;");
  assert.equal(escapeHtml(`<img src=x onerror="window.pwned=1">`), "&lt;img src=x onerror=&quot;window.pwned=1&quot;&gt;");
  assert.equal(escapeHtml(`Tom & Jerry's "quote"`), "Tom &amp; Jerry&#39;s &quot;quote&quot;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(0), "0");
  assert.equal(escapeHtml(`<a href="javascript:window.pwned=1">x</a>`).includes("<"), false);
});

test("hostile markup in expressions and export options never leaks into output", () => {
  const hostile = parseCron(`<script>window.pwned=1</script> * * * *`, STD);
  assert.equal(hostile.ok, false);
  assert.equal(hostile.error.includes("<script>"), false);
  assert.match(hostile.error, /Unexpected character/);
  assert.equal(hostile.normalized.includes("<script>"), true); // raw echo only; UI must escape it

  const hostile2 = parseCron("0 9 * * <img>", STD);
  assert.equal(hostile2.ok, false);
  assert.match(hostile2.error, /Unexpected character/);

  const ok = parseCron("0 9 * * *", STD);
  const crontab = exportCrontab(ok, { comment: "hi <script> & 'x'", command: "echo <b>ok</b>" });
  assert.equal(crontab.text, "# hi <script> & 'x'\n0 9 * * * echo <b>ok</b>");
  const yaml = exportGitHubActionsYaml(ok, { workflowName: "a\nb: <script>", command: "echo <b>ok</b>" });
  assert.equal(yaml.text.startsWith("name: 'a b: <script>'\n"), true);
  assert.equal(yaml.text.includes("\n  a-b-script:\n"), true);
  const systemd = exportSystemdOnCalendar(ok, { description: "x\n[Service]\nExecStart=/bin/evil" });
  assert.equal(systemd.text.includes("\n[Service]"), false);
  assert.match(systemd.text, /\nDescription=x \[Service\] ExecStart=\/bin\/evil\n/);
});

// ===================== Presets, cheat sheet, small helpers =====================

test("every preset parses in its mode, has a description, and produces at least one run", () => {
  assert.ok(PRESETS.length >= 16);
  const ids = new Set(PRESETS.map((p) => p.id));
  assert.equal(ids.size, PRESETS.length);

  for (const preset of PRESETS) {
    const mode = preset.mode === "seconds" ? "seconds" : "standard";
    const parsed = parseCron(preset.expr, { mode });
    assert.equal(parsed.ok, true, `${preset.id}: ${parsed.error}`);
    assert.ok(describeCron(parsed).text.length > 5, preset.id);
    const runs = getNextRuns(parsed, { from: "2027-01-04T00:00:00Z", count: 3, timezone: "utc" });
    assert.equal(runs.ok, true, preset.id);
    assert.ok(runs.runs.length >= 1, `${preset.id} should have upcoming runs`);
    assert.ok(preset.label.length > 0 && preset.note.length > 0 && preset.category.length > 0);
  }
});

test("required presets are present with exact expressions", () => {
  const byId = Object.fromEntries(PRESETS.map((p) => [p.id, p]));
  assert.equal(byId["every-minute"].expr, "* * * * *");
  assert.equal(byId["every-5-min"].expr, "*/5 * * * *");
  assert.equal(byId["every-15-min"].expr, "*/15 * * * *");
  assert.equal(byId.hourly.expr, "0 * * * *");
  assert.equal(byId["business-hours"].expr, "*/15 9-17 * * 1-5");
  assert.equal(byId["daily-0900"].expr, "0 9 * * *");
  assert.equal(byId["weekdays-0830"].expr, "30 8 * * 1-5");
  assert.equal(byId["weekly-monday"].expr, "0 9 * * 1");
  assert.equal(byId["monthly-first"].expr, "0 6 1 * *");
  assert.equal(byId.quarterly.expr, "0 3 1 1,4,7,10 *");
  assert.equal(byId.yearly.expr, "0 0 1 1 *");
  assert.equal(byId["every-10-sec"].mode, "seconds");
  assert.equal(byId["every-10-sec"].expr, "*/10 * * * * *");
  assert.equal(byId["dom-or-dow"].expr, "0 9 1 * 1");
  assert.equal(byId["leap-day"].expr, "0 0 29 2 *");
});

test("cheat sheet data covers all six fields and four operators", () => {
  assert.equal(CHEAT_SHEET.fields.length, 6);
  assert.equal(CHEAT_SHEET.operators.length, 4);
  assert.deepEqual(CHEAT_SHEET.operators.map((o) => o.token), ["*", ",", "-", "/"]);
  assert.equal(FIELD_DEFS.dow.max, 6);
  assert.equal(FIELD_DEFS.dow.maxInput, 7);
  assert.equal(FIELD_DEFS.month.min, 1);
  assert.equal(FIELD_DEFS.month.max, 12);
});

test("ordinal and formatList helpers handle edge cases", () => {
  assert.equal(ordinal(1), "1st");
  assert.equal(ordinal(2), "2nd");
  assert.equal(ordinal(3), "3rd");
  assert.equal(ordinal(4), "4th");
  assert.equal(ordinal(11), "11th");
  assert.equal(ordinal(12), "12th");
  assert.equal(ordinal(13), "13th");
  assert.equal(ordinal(21), "21st");
  assert.equal(ordinal(22), "22nd");
  assert.equal(ordinal(23), "23rd");
  assert.equal(ordinal(31), "31st");
  assert.equal(ordinal(111), "111th");
  assert.equal(formatList([]), "");
  assert.equal(formatList(["a"]), "a");
  assert.equal(formatList(["a", "b"]), "a and b");
  assert.equal(formatList(["a", "b", "c"]), "a, b, and c");
});
