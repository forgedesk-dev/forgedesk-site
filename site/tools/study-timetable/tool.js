// Pure timetable generation, goal tracking, multi-profile presets, hours aggregation,
// CSV export, and RFC 5545 iCalendar (.ics) exporter for ForgeDesk Study Timetable Studio.
// Safe to import in both browser ES modules and Node.js unit tests (zero DOM access).

export const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const ICAL_BYDAY = {
  Monday: "MO",
  Tuesday: "TU",
  Wednesday: "WE",
  Thursday: "TH",
  Friday: "FR",
  Saturday: "SA",
  Sunday: "SU",
};

export const SLOT_DURATIONS = [30, 45, 60];

// 5 print-safe editorial palettes (zero neon/purple slop).
export const THEME_ACCENTS = {
  ocean: { id: "ocean", name: "Cobalt Blue", accent: "#1d4ed8", soft: "#dbeafe", ink: "#1e3a8a" },
  emerald: { id: "emerald", name: "Forest Emerald", accent: "#047857", soft: "#d1fae5", ink: "#064e3b" },
  teal: { id: "teal", name: "Deep Teal", accent: "#0f766e", soft: "#ccfbf1", ink: "#115e59" },
  amber: { id: "amber", name: "Warm Amber", accent: "#b45309", soft: "#fef3c7", ink: "#78350f" },
  slate: { id: "slate", name: "Monochrome Slate", accent: "#334155", soft: "#e2e8f0", ink: "#0f172a" },
};

export const SUBJECT_PALETTE = [
  "#1d4ed8", "#047857", "#0f766e", "#b45309", "#be123c", "#0369a1", "#475569", "#15803d",
];

export const DEFAULT_SUBJECTS = [
  { id: "sub-math", name: "Mathematics", color: "#1d4ed8", goalHours: 4 },
  { id: "sub-cs", name: "Computer Science", color: "#0f766e", goalHours: 4 },
  { id: "sub-sci", name: "Physics / Science", color: "#047857", goalHours: 3 },
  { id: "sub-lit", name: "Writing / Reading", color: "#b45309", goalHours: 3 },
  { id: "sub-rev", name: "Active Recall & Review", color: "#be123c", goalHours: 4 },
];

export const DEFAULT_CONFIG = {
  title: "Weekly Study & Focus Timetable",
  subtitle: "Consistent blocks · Built-in breaks · Progress over perfection",
  startHour: 8,
  endHour: 18,
  slotDuration: 60,
  showPomodoroHints: true,
  includeWeekends: true,
  pageSize: "A4",
  theme: "ocean",
};

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function clampFloat(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
}

export function normalizeHexColor(color, fallback = "#1d4ed8") {
  const s = String(color ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

export function contrastInkForHex(hex) {
  const c = normalizeHexColor(hex, "#1d4ed8").slice(1);
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.45 ? "#09090b" : "#ffffff";
}

export function normalizeConfig(raw = {}) {
  const d = DEFAULT_CONFIG;
  const startHour = clampInt(raw.startHour ?? d.startHour, 0, 22, d.startHour);
  const endHour = clampInt(raw.endHour ?? d.endHour, startHour + 1, 24, Math.max(startHour + 1, d.endHour));
  const durRaw = Number(raw.slotDuration ?? d.slotDuration);
  const slotDuration = SLOT_DURATIONS.includes(durRaw) ? durRaw : d.slotDuration;
  const pageSize = raw.pageSize === "Letter" ? "Letter" : "A4";
  const theme = THEME_ACCENTS[raw.theme] ? raw.theme : d.theme;
  return {
    title: String(raw.title ?? d.title).trim().slice(0, 120) || d.title,
    subtitle: String(raw.subtitle ?? d.subtitle).trim().slice(0, 180),
    startHour,
    endHour,
    slotDuration,
    showPomodoroHints: Boolean(raw.showPomodoroHints ?? d.showPomodoroHints),
    includeWeekends: Boolean(raw.includeWeekends ?? d.includeWeekends),
    pageSize,
    theme,
  };
}

export function normalizeSubject(raw = {}, idx = 0) {
  return {
    id: String(raw.id || `sub-${idx}-${Date.now().toString(36)}`).replace(/[^\w-]/g, "").slice(0, 64) || `sub-${idx}`,
    name: String(raw.name ?? "Untitled").trim().slice(0, 60) || "Untitled",
    color: normalizeHexColor(raw.color, SUBJECT_PALETTE[idx % SUBJECT_PALETTE.length]),
    goalHours: clampFloat(raw.goalHours ?? 0, 0, 80, 0),
  };
}

export function formatTime(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatEndTime(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins === 1440) return "24:00";
  return formatTime(mins);
}

export function formatCountdown(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function generateTimeSlots(startHour = 8, endHour = 18, slotDuration = 60) {
  const s = clampInt(startHour, 0, 22, 8);
  const e = clampInt(endHour, s + 1, 24, Math.max(s + 1, 18));
  const dur = SLOT_DURATIONS.includes(Number(slotDuration)) ? Number(slotDuration) : 60;

  const startMin = s * 60;
  const endMin = e * 60;
  const slots = [];
  let cur = startMin;
  let idx = 0;

  while (cur + dur <= endMin) {
    const next = cur + dur;
    slots.push({
      index: idx,
      startMinutes: cur,
      endMinutes: next,
      label: `${formatTime(cur)}–${formatEndTime(next)}`,
      durationMinutes: dur,
    });
    cur = next;
    idx++;
  }
  return slots;
}

export function getPomodoroHint(slotDuration = 60) {
  const dur = Number(slotDuration);
  if (dur === 30) {
    return { focusMinutes: 25, breakMinutes: 5, cycles: 1, label: "25m focus / 5m break" };
  }
  if (dur === 45) {
    return { focusMinutes: 35, breakMinutes: 10, cycles: 1, label: "35m focus / 10m break" };
  }
  return { focusMinutes: 50, breakMinutes: 10, cycles: 1, label: "50m focus / 10m break (or 2×25/5)" };
}

export function slotKey(day, startMinutes) {
  return `${day}|${startMinutes}`;
}

export function roundHours(hours) {
  return Math.round((Number(hours) + Number.EPSILON) * 100) / 100;
}

export function aggregateWeeklyHours(slots = [], schedule = {}, subjects = [], activeDays = DAYS) {
  const subjectMap = new Map();
  for (const sub of subjects) {
    if (!sub || !sub.id) continue;
    subjectMap.set(sub.id, {
      id: sub.id,
      name: String(sub.name || "Untitled").trim() || "Untitled",
      color: normalizeHexColor(sub.color),
      goalHours: clampFloat(sub.goalHours ?? 0, 0, 80, 0),
      slotCount: 0,
      minutes: 0,
      hours: 0,
      sharePct: 0,
      goalPct: 0,
      goalBarPct: 0,
      goalMet: false,
    });
  }

  let totalMinutes = 0;
  let assignedSlots = 0;
  let totalSlots = 0;
  const dayMinutes = new Map(activeDays.map((d) => [d, 0]));

  for (const slot of slots) {
    for (const day of activeDays) {
      totalSlots++;
      const subId = schedule[slotKey(day, slot.startMinutes)];
      if (!subId) continue;
      const entry = subjectMap.get(subId);
      if (!entry) continue;
      entry.slotCount += 1;
      entry.minutes += slot.durationMinutes;
      totalMinutes += slot.durationMinutes;
      assignedSlots += 1;
      dayMinutes.set(day, (dayMinutes.get(day) || 0) + slot.durationMinutes);
    }
  }

  let totalGoalHours = 0;
  const bySubject = Array.from(subjectMap.values()).map((entry) => {
    const hours = roundHours(entry.minutes / 60);
    totalGoalHours += entry.goalHours;
    const goalPct = entry.goalHours > 0 ? roundHours((hours / entry.goalHours) * 100) : 0;
    return {
      ...entry,
      hours,
      sharePct: totalMinutes > 0 ? roundHours((entry.minutes / totalMinutes) * 100) : 0,
      goalPct,
      goalBarPct: Math.min(100, goalPct),
      goalMet: entry.goalHours > 0 && hours >= entry.goalHours,
    };
  });

  const byDay = activeDays.map((day) => ({
    day,
    short: day.slice(0, 3),
    minutes: dayMinutes.get(day) || 0,
    hours: roundHours((dayMinutes.get(day) || 0) / 60),
  }));

  return {
    totalSlots,
    assignedSlots,
    unassignedSlots: Math.max(0, totalSlots - assignedSlots),
    totalMinutes,
    totalHours: roundHours(totalMinutes / 60),
    totalGoalHours: roundHours(totalGoalHours),
    bySubject,
    byDay,
  };
}

export function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function timetableToCsv(rawConfig = {}, schedule = {}, subjects = []) {
  const config = normalizeConfig(rawConfig);
  const activeDays = config.includeWeekends ? DAYS : DAYS.slice(0, 5);
  const slots = generateTimeSlots(config.startHour, config.endHour, config.slotDuration);
  const pomo = getPomodoroHint(config.slotDuration);
  const subjectNameById = new Map(subjects.map((s) => [s.id, String(s.name || "Untitled")]));
  const summary = aggregateWeeklyHours(slots, schedule, subjects, activeDays);

  const lines = [];
  lines.push(["Title", csvEscape(config.title)].join(","));
  lines.push(["Page Size", csvEscape(config.pageSize)].join(","));
  lines.push(["Slot Duration", `${config.slotDuration} min`].join(","));
  if (config.showPomodoroHints) {
    lines.push(["Pomodoro Guide", csvEscape(pomo.label)].join(","));
  }
  lines.push("");

  const header = ["Time Slot"];
  if (config.showPomodoroHints) header.push("Focus / Break");
  for (const d of activeDays) header.push(d);
  lines.push(header.map(csvEscape).join(","));

  for (const slot of slots) {
    const row = [slot.label];
    if (config.showPomodoroHints) row.push(pomo.label);
    for (const d of activeDays) {
      const sid = schedule[slotKey(d, slot.startMinutes)];
      row.push(sid ? subjectNameById.get(sid) || "" : "");
    }
    lines.push(row.map(csvEscape).join(","));
  }

  lines.push("");
  lines.push(["Subject", "Blocks", "Minutes", "Weekly Hours", "Share (%)", "Goal Hours"].join(","));
  for (const item of summary.bySubject) {
    lines.push(
      [
        csvEscape(item.name),
        item.slotCount,
        item.minutes,
        item.hours.toFixed(2),
        item.sharePct.toFixed(1),
        item.goalHours.toFixed(2),
      ].join(",")
    );
  }
  lines.push(
    [
      "TOTAL",
      summary.assignedSlots,
      summary.totalMinutes,
      summary.totalHours.toFixed(2),
      summary.totalMinutes > 0 ? "100.0" : "0.0",
      summary.totalGoalHours.toFixed(2),
    ].join(",")
  );

  return lines.join("\n") + "\n";
}

/* ==================== RFC 5545 iCalendar (.ics) Exporter ==================== */

function icsEscape(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function foldIcsLine(line) {
  if (line.length <= 75) return line;
  const parts = [];
  let i = 0;
  parts.push(line.slice(0, 75));
  i = 75;
  while (i < line.length) {
    parts.push(" " + line.slice(i, i + 74));
    i += 74;
  }
  return parts.join("\r\n");
}

function formatIcsLocalDateTime(baseMonday, dayOffset, totalMinutes) {
  const dt = new Date(Date.UTC(baseMonday.getUTCFullYear(), baseMonday.getUTCMonth(), baseMonday.getUTCDate() + dayOffset));
  const extraDays = Math.floor(totalMinutes / 1440);
  if (extraDays > 0) dt.setUTCDate(dt.getUTCDate() + extraDays);
  const minsInDay = totalMinutes % 1440;
  const hh = String(Math.floor(minsInDay / 60)).padStart(2, "0");
  const mm = String(minsInDay % 60).padStart(2, "0");
  const yyyy = String(dt.getUTCFullYear()).padStart(4, "0");
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yyyy}${mo}${dd}T${hh}${mm}00`;
}

function formatIcsUtcStamp(dateObj = new Date()) {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function resolveMonday(weekStartDate) {
  if (typeof weekStartDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(weekStartDate)) {
    const [y, m, d] = weekStartDate.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const now = new Date();
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = utc.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? 1 : day === 1 ? 0 : 8 - day;
  utc.setUTCDate(utc.getUTCDate() + offsetToMonday);
  return utc;
}

/**
 * Merge consecutive same-subject blocks on each day into RFC 5545 recurring VEVENTs.
 */
export function timetableToIcs(rawConfig = {}, schedule = {}, subjects = [], options = {}) {
  const config = normalizeConfig(rawConfig);
  const activeDays = config.includeWeekends ? DAYS : DAYS.slice(0, 5);
  const slots = generateTimeSlots(config.startHour, config.endHour, config.slotDuration);
  const pomo = getPomodoroHint(config.slotDuration);
  const subById = new Map(subjects.map((s) => [s.id, normalizeSubject(s)]));
  const baseMonday = resolveMonday(options.weekStartDate);
  const dtStamp = formatIcsUtcStamp(options.now || new Date());

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ForgeDesk//Study Timetable Studio//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    foldIcsLine(`X-WR-CALNAME:${icsEscape(config.title)}`),
  ];

  activeDays.forEach((day, dayIndex) => {
    const dayOffset = DAYS.indexOf(day);
    let run = null;

    const flushRun = () => {
      if (!run) return;
      const sub = subById.get(run.subjectId);
      if (sub) {
        const uid = `fd-${day.toLowerCase()}-${run.startMinutes}-${run.endMinutes}-${sub.id}@forgedesk.local`;
        const descParts = [`Study block from ${config.title}`];
        if (config.showPomodoroHints) descParts.push(`Focus guide: ${pomo.label}`);
        if (sub.goalHours > 0) descParts.push(`Weekly goal: ${sub.goalHours} hrs`);
        lines.push("BEGIN:VEVENT");
        lines.push(foldIcsLine(`UID:${uid}`));
        lines.push(`DTSTAMP:${dtStamp}`);
        lines.push(`DTSTART:${formatIcsLocalDateTime(baseMonday, dayOffset >= 0 ? dayOffset : dayIndex, run.startMinutes)}`);
        lines.push(`DTEND:${formatIcsLocalDateTime(baseMonday, dayOffset >= 0 ? dayOffset : dayIndex, run.endMinutes)}`);
        lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${ICAL_BYDAY[day]}`);
        lines.push(foldIcsLine(`SUMMARY:${icsEscape(sub.name)}`));
        lines.push(foldIcsLine(`DESCRIPTION:${icsEscape(descParts.join(" · "))}`));
        lines.push("CATEGORIES:Study,Focus");
        lines.push("END:VEVENT");
      }
      run = null;
    };

    for (const slot of slots) {
      const sid = schedule[slotKey(day, slot.startMinutes)];
      if (sid && subById.has(sid)) {
        if (run && run.subjectId === sid && run.endMinutes === slot.startMinutes) {
          run.endMinutes = slot.endMinutes;
        } else {
          flushRun();
          run = { subjectId: sid, startMinutes: slot.startMinutes, endMinutes: slot.endMinutes };
        }
      } else {
        flushRun();
      }
    }
    flushRun();
  });

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/* ==================== Presets & Safe JSON Import ==================== */

export function buildSampleSchedule(subjects = DEFAULT_SUBJECTS) {
  const s = (idx) => subjects[idx]?.id || "";
  const m = {};
  const set = (day, hour, idx) => {
    const id = s(idx);
    if (id) m[slotKey(day, hour * 60)] = id;
  };
  set("Monday", 9, 0); set("Monday", 10, 0); set("Monday", 13, 1); set("Monday", 15, 3);
  set("Tuesday", 9, 2); set("Tuesday", 10, 2); set("Tuesday", 13, 0); set("Tuesday", 16, 4);
  set("Wednesday", 9, 1); set("Wednesday", 10, 1); set("Wednesday", 14, 2); set("Wednesday", 16, 3);
  set("Thursday", 9, 0); set("Thursday", 11, 2); set("Thursday", 14, 1); set("Thursday", 16, 4);
  set("Friday", 9, 3); set("Friday", 10, 3); set("Friday", 13, 4); set("Friday", 14, 4);
  set("Saturday", 10, 4); set("Saturday", 11, 0);
  return m;
}

export function createPresetTimetable(presetId = "exam-sprint") {
  if (presetId === "deep-work") {
    const subjects = [
      { id: "sub-build", name: "Deep Build / Coding", color: "#1d4ed8", goalHours: 14 },
      { id: "sub-arch", name: "Architecture & Specs", color: "#0f766e", goalHours: 5 },
      { id: "sub-review", name: "Code Review & PRs", color: "#047857", goalHours: 5 },
      { id: "sub-admin", name: "Email & Meetings", color: "#475569", goalHours: 4 },
      { id: "sub-learn", name: "Reading & Research", color: "#b45309", goalHours: 3 },
    ];
    const schedule = {};
    const set = (day, h, sid) => { schedule[slotKey(day, h * 60)] = sid; };
    ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].forEach((d, idx) => {
      set(d, 9, "sub-build");
      set(d, 10, "sub-build");
      set(d, 11, idx % 2 === 0 ? "sub-arch" : "sub-build");
      set(d, 13, "sub-review");
      set(d, 14, idx === 4 ? "sub-learn" : "sub-build");
      set(d, 15, "sub-admin");
      if (idx === 1 || idx === 3) set(d, 16, "sub-learn");
    });
    return {
      id: "prof-deep-work",
      name: "Deep Work Week",
      config: {
        ...DEFAULT_CONFIG,
        title: "Deep Work Engineering Week",
        subtitle: "Morning maker blocks · Batched reviews · Protected focus",
        startHour: 9,
        endHour: 17,
        slotDuration: 60,
        includeWeekends: false,
        theme: "teal",
      },
      subjects,
      schedule,
    };
  }

  if (presetId === "blank") {
    const subjects = DEFAULT_SUBJECTS.map((s) => ({ ...s }));
    return {
      id: `prof-${Date.now().toString(36)}`,
      name: "New Timetable",
      config: { ...DEFAULT_CONFIG, title: "My Weekly Timetable" },
      subjects,
      schedule: {},
    };
  }

  // Default: Exam Sprint
  const subjects = DEFAULT_SUBJECTS.map((s) => ({ ...s }));
  return {
    id: "prof-exam-sprint",
    name: "Exam Sprint",
    config: { ...DEFAULT_CONFIG, title: "Exam Sprint Weekly Timetable" },
    subjects,
    schedule: buildSampleSchedule(subjects),
  };
}

export function validateTimetableImport(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid JSON — expected a timetable object." };
  }
  const source = raw.timetable && typeof raw.timetable === "object" ? raw.timetable : raw;
  const subjects = Array.isArray(source.subjects) && source.subjects.length > 0
    ? source.subjects.slice(0, 30).map((s, idx) => normalizeSubject(s, idx))
    : DEFAULT_SUBJECTS.map((s) => ({ ...s }));
  const validIds = new Set(subjects.map((s) => s.id));
  const schedule = {};
  if (source.schedule && typeof source.schedule === "object" && !Array.isArray(source.schedule)) {
    for (const [k, v] of Object.entries(source.schedule)) {
      const [day, minStr] = k.split("|");
      const min = Number(minStr);
      if (DAYS.includes(day) && Number.isInteger(min) && min >= 0 && min < 1440 && validIds.has(String(v))) {
        schedule[slotKey(day, min)] = String(v);
      }
    }
  }
  return {
    ok: true,
    name: String(source.name || source.config?.title || "Imported Timetable").trim().slice(0, 60) || "Imported Timetable",
    config: normalizeConfig(source.config || {}),
    subjects,
    schedule,
  };
}
