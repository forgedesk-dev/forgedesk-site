// Pure timetable generation, hours aggregation, and CSV export helpers for ForgeDesk Study Timetable.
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

export const SLOT_DURATIONS = [30, 45, 60];

export const THEME_ACCENTS = {
  ocean: { id: "ocean", name: "Ocean Blue", accent: "#2563eb", soft: "#dbeafe", ink: "#1e3a8a" },
  emerald: { id: "emerald", name: "Emerald", accent: "#059669", soft: "#d1fae5", ink: "#065f46" },
  violet: { id: "violet", name: "Violet", accent: "#7c3aed", soft: "#ede9fe", ink: "#5b21b6" },
  amber: { id: "amber", name: "Amber", accent: "#d97706", soft: "#fef3c7", ink: "#92400e" },
  slate: { id: "slate", name: "Monochrome Slate", accent: "#334155", soft: "#e2e8f0", ink: "#0f172a" },
};

export const DEFAULT_SUBJECTS = [
  { id: "sub-math", name: "Mathematics", color: "#2563eb" },
  { id: "sub-cs", name: "Computer Science", color: "#7c3aed" },
  { id: "sub-sci", name: "Physics / Science", color: "#059669" },
  { id: "sub-lit", name: "Writing / Reading", color: "#d97706" },
  { id: "sub-rev", name: "Active Recall & Review", color: "#e11d48" },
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

export function normalizeHexColor(color, fallback = "#2563eb") {
  const s = String(color ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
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
      slotCount: 0,
      minutes: 0,
      hours: 0,
      sharePct: 0,
    });
  }

  let totalMinutes = 0;
  let assignedSlots = 0;
  let totalSlots = 0;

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
    }
  }

  const bySubject = Array.from(subjectMap.values()).map((entry) => ({
    ...entry,
    hours: roundHours(entry.minutes / 60),
    sharePct: totalMinutes > 0 ? roundHours((entry.minutes / totalMinutes) * 100) : 0,
  }));

  return {
    totalSlots,
    assignedSlots,
    unassignedSlots: Math.max(0, totalSlots - assignedSlots),
    totalMinutes,
    totalHours: roundHours(totalMinutes / 60),
    bySubject,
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
  lines.push(["Subject", "Blocks", "Minutes", "Weekly Hours", "Share (%)"].join(","));
  for (const item of summary.bySubject) {
    lines.push(
      [
        csvEscape(item.name),
        item.slotCount,
        item.minutes,
        item.hours.toFixed(2),
        item.sharePct.toFixed(1),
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
    ].join(",")
  );

  return lines.join("\n") + "\n";
}

export function buildSampleSchedule(subjects = DEFAULT_SUBJECTS) {
  const s = (idx) => subjects[idx]?.id || "";
  const m = {};
  const set = (day, hour, idx) => {
    const id = s(idx);
    if (id) m[slotKey(day, hour * 60)] = id;
  };
  // Balanced weekday + light weekend plan
  set("Monday", 9, 0); set("Monday", 10, 0); set("Monday", 13, 1); set("Monday", 15, 3);
  set("Tuesday", 9, 2); set("Tuesday", 10, 2); set("Tuesday", 13, 0); set("Tuesday", 16, 4);
  set("Wednesday", 9, 1); set("Wednesday", 10, 1); set("Wednesday", 14, 2); set("Wednesday", 16, 3);
  set("Thursday", 9, 0); set("Thursday", 11, 2); set("Thursday", 14, 1); set("Thursday", 16, 4);
  set("Friday", 9, 3); set("Friday", 10, 3); set("Friday", 13, 4); set("Friday", 14, 4);
  set("Saturday", 10, 4); set("Saturday", 11, 0);
  return m;
}
