// Pure logic for ForgeDesk Flashcard, Cloze & Spaced-Repetition Study Studio.
// Zero DOM access: safe to import in browser ES modules and Node.js unit tests.

export const CARD_STATES = ["new", "learning", "review", "relearning"];
export const DEFAULT_EASE = 2.5;
export const MIN_EASE = 1.3;
export const DEFAULT_DAILY_NEW_LIMIT = 20;
export const MAX_DAILY_NEW_LIMIT = 200;
export const MATURE_INTERVAL_DAYS = 21;
export const BACKUP_SCHEMA = "forgedesk-flashcard-studio/v1";
export const STORE_SCHEMA = "forgedesk-flashcard-studio-store/v1";
export const PDF_CARDS_PER_PAGE = 8;
export const MAX_TEXT_LENGTH = 8000;
export const MAX_TAGS = 12;

export const GRADE_META = [
  { grade: 1, id: "again", label: "Again", key: "1", hint: "Reset to 1 day · lapse +1" },
  { grade: 2, id: "hard", label: "Hard", key: "2", hint: "Shorter step · ease −0.15" },
  { grade: 3, id: "good", label: "Good", key: "3", hint: "Standard step · ease held" },
  { grade: 4, id: "easy", label: "Easy", key: "4", hint: "Bonus interval · ease +0.15" },
];

const STATE_LABELS = {
  new: "New",
  learning: "Learning",
  review: "Review",
  relearning: "Relearning",
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* ==================== Small shared utilities ==================== */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

let idCounter = 0;

export function makeId(prefix = "fc") {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function sanitizeId(raw, fallback = "") {
  const cleaned = String(raw ?? "").trim().replace(/[^A-Za-z0-9_:-]/g, "-").replace(/-+/g, "-").slice(0, 90);
  return cleaned || fallback;
}

export function toValidDate(value, label = "date") {
  const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  if (Number.isNaN(d.getTime())) throw new TypeError(`Invalid ${label}.`);
  return d;
}

export function normalizeIsoOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function startOfUtcDay(value) {
  const d = toValidDate(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function addUtcDays(value, days) {
  const d = startOfUtcDay(value);
  d.setUTCDate(d.getUTCDate() + Math.trunc(Number(days) || 0));
  return d;
}

export function toDateKey(value) {
  const d = toValidDate(value);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function normalizeTags(input) {
  let parts = [];
  if (Array.isArray(input)) parts = input.flatMap((v) => String(v ?? "").split(/[,;|]/));
  else parts = String(input ?? "").split(/[,;|]/);
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const tag = part.trim().replace(/^#+/, "").replace(/\s+/g, " ").toLowerCase().slice(0, 30);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export function normalizeDailyNewLimit(value) {
  return clampInt(value ?? DEFAULT_DAILY_NEW_LIMIT, 0, MAX_DAILY_NEW_LIMIT, DEFAULT_DAILY_NEW_LIMIT);
}

export function stateLabel(state) {
  return STATE_LABELS[state] || "New";
}

export function formatIntervalDays(days) {
  const d = Math.max(0, Math.round(Number(days) || 0));
  if (d < 30) return `${d}d`;
  if (d < 365) {
    const months = d / 30;
    return `${months >= 10 ? Math.round(months) : Math.round(months * 10) / 10}mo`;
  }
  const years = d / 365;
  return `${years >= 10 ? Math.round(years) : Math.round(years * 10) / 10}y`;
}

export function formatDueLabel(card, now = new Date()) {
  if (!card || card.state === "new") return "New · not scheduled";
  const due = card.due ? new Date(card.due) : null;
  if (!due || Number.isNaN(due.getTime())) return "Unscheduled";
  const diff = Math.round((startOfUtcDay(due).getTime() - startOfUtcDay(now).getTime()) / 86400000);
  if (diff < 0) return `Overdue ${Math.abs(diff)}d`;
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  return `Due in ${diff}d`;
}

/* ==================== Cloze engine ==================== */

const CLOZE_RE = /\{\{c([1-9]\d*)::([\s\S]*?)\}\}/g;

/**
 * Parse {{cN::answer}} and {{cN::answer::hint}} deletions.
 * Returns ordered text/cloze tokens, unique sorted indices, and syntax errors.
 */
export function parseCloze(text) {
  const src = String(text ?? "");
  const tokens = [];
  const indices = new Set();
  const errors = [];
  let last = 0;
  let match;
  CLOZE_RE.lastIndex = 0;

  while ((match = CLOZE_RE.exec(src)) !== null) {
    if (match.index > last) tokens.push({ type: "text", text: src.slice(last, match.index) });
    const index = Number(match[1]);
    const body = match[2];
    const sep = body.indexOf("::");
    let answer = sep === -1 ? body : body.slice(0, sep);
    let hint = sep === -1 ? "" : body.slice(sep + 2);
    answer = answer.trim();
    hint = hint.trim().replace(/\s+/g, " ");
    if (!answer) {
      errors.push({
        code: "empty-answer",
        index,
        message: `Cloze c${index} has an empty answer. Put text between the double colons and the closing braces.`,
      });
    } else {
      tokens.push({ type: "cloze", index, answer, hint, raw: match[0] });
      indices.add(index);
    }
    last = CLOZE_RE.lastIndex;
  }
  if (last < src.length) tokens.push({ type: "text", text: src.slice(last) });

  const leftover = tokens.filter((t) => t.type === "text").map((t) => t.text).join("");
  if (/\{\{c\d*::?/.test(leftover)) {
    errors.push({
      code: "unclosed",
      message: "Unclosed or malformed cloze found. Use {{c1::answer}} or {{c1::answer::hint}} with a positive index.",
    });
  }

  return {
    tokens,
    indices: [...indices].sort((a, b) => a - b),
    errors,
    hasCloze: indices.size > 0,
  };
}

export function clozeIndices(text) {
  return parseCloze(text).indices;
}

export function hasCloze(text) {
  return clozeIndices(text).length > 0;
}

function normalizeActiveIndex(activeIndex, indices) {
  if (activeIndex === null || activeIndex === undefined || activeIndex === "") {
    return indices[0] ?? 0;
  }
  const n = Number(activeIndex);
  return Number.isFinite(n) ? n : (indices[0] ?? 0);
}

/**
 * Render cloze HTML.
 * mode "front": the active index is blanked (hint shown when present); other indices show answers.
 * mode "back": every cloze is revealed.
 */
export function renderCloze(text, activeIndex, mode = "front") {
  const parsed = parseCloze(text);
  const active = normalizeActiveIndex(activeIndex, parsed.indices);
  const revealAll = mode === "back";
  let html = "";

  for (const token of parsed.tokens) {
    if (token.type === "text") {
      html += escapeHtml(token.text).replace(/\r?\n/g, "<br>");
      continue;
    }
    if (revealAll || token.index !== active) {
      const cls = revealAll ? "fc-cloze-answer" : "fc-cloze-answer is-other";
      html += `<span class="${cls}" data-cloze="${token.index}">${escapeHtml(token.answer)}</span>`;
    } else {
      const hintHtml = token.hint ? `<span class="fc-cloze-hint">${escapeHtml(token.hint)}</span>` : "";
      const aria = token.hint ? `Cloze hidden. Hint: ${escapeHtml(token.hint)}` : "Cloze hidden";
      html += `<span class="fc-cloze-blank${token.hint ? " has-hint" : ""}" data-cloze="${token.index}" aria-label="${aria}"><span class="fc-cloze-mask">[ ... ]</span>${hintHtml}</span>`;
    }
  }
  return html;
}

/**
 * Plain-text cloze rendering for PDF / printable HTML.
 * Active cloze becomes "[____]" or "[hint]"; other indices show answers on the front; all show on the back.
 */
export function plainCloze(text, activeIndex, mode = "front") {
  const parsed = parseCloze(text);
  const active = normalizeActiveIndex(activeIndex, parsed.indices);
  const revealAll = mode === "back";
  let out = "";
  for (const token of parsed.tokens) {
    if (token.type === "text") {
      out += token.text;
    } else if (revealAll || token.index !== active) {
      out += token.answer;
    } else {
      out += token.hint ? `[${token.hint}]` : "[____]";
    }
  }
  return out;
}

/* ==================== Notes, review cards & faces ==================== */

export function normalizeNote(raw = {}, idx = 0, now = new Date()) {
  const nowIso = toValidDate(now).toISOString();
  const front = String(raw.front ?? "").trim().slice(0, MAX_TEXT_LENGTH);
  const back = String(raw.back ?? "").trim().slice(0, MAX_TEXT_LENGTH);
  return {
    id: sanitizeId(raw.id, `note-${idx + 1}`),
    front,
    back,
    tags: normalizeTags(raw.tags),
    createdAt: normalizeIsoOrNull(raw.createdAt) || nowIso,
    updatedAt: normalizeIsoOrNull(raw.updatedAt) || nowIso,
  };
}

export function createEmptyDeck(name = "Untitled Deck", now = new Date()) {
  const nowIso = toValidDate(now).toISOString();
  return {
    id: makeId("deck"),
    name: String(name || "Untitled Deck").trim().slice(0, 80) || "Untitled Deck",
    sampleId: null,
    dailyNewLimit: DEFAULT_DAILY_NEW_LIMIT,
    notes: [],
    reviewCards: [],
    reviewLog: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function cloneDeck(deck) {
  return JSON.parse(JSON.stringify(deck));
}

export function cardKey(card) {
  return `${card.noteId}::${card.clozeIndex}`;
}

export function normalizeReviewCard(raw = {}, idx = 0, now = new Date()) {
  const nowDate = toValidDate(now);
  let state = CARD_STATES.includes(raw.state) ? raw.state : "new";
  let interval = Math.max(0, Math.round(Number(raw.interval) || 0));
  let reps = Math.max(0, Math.round(Number(raw.reps) || 0));
  let lapses = Math.max(0, Math.round(Number(raw.lapses) || 0));
  const rawEase = Number(raw.ease);
  const ease = round2(Math.max(MIN_EASE, Number.isFinite(rawEase) && rawEase > 0 ? rawEase : DEFAULT_EASE));
  let due = normalizeIsoOrNull(raw.due);
  const lastReviewed = normalizeIsoOrNull(raw.lastReviewed);

  if (state === "new") {
    interval = 0;
    reps = 0;
    lapses = 0;
    due = null;
  } else {
    if (due) {
      due = startOfUtcDay(due).toISOString();
    } else {
      due = addUtcDays(nowDate, Math.max(1, interval)).toISOString();
    }
    if (interval < 1) interval = 1;
  }

  return {
    id: sanitizeId(raw.id, `card-${idx + 1}`),
    noteId: sanitizeId(raw.noteId, `note-${idx + 1}`),
    clozeIndex: Number.isInteger(Number(raw.clozeIndex)) && Number(raw.clozeIndex) >= 0 ? Number(raw.clozeIndex) : 0,
    state,
    interval,
    ease,
    reps,
    lapses,
    due,
    lastReviewed,
    createdAt: normalizeIsoOrNull(raw.createdAt) || nowDate.toISOString(),
    updatedAt: normalizeIsoOrNull(raw.updatedAt) || nowDate.toISOString(),
  };
}

export function makeReviewCard(noteId, clozeIndex = 0, overrides = {}, now = new Date()) {
  const idx = Number.isInteger(Number(clozeIndex)) && Number(clozeIndex) > 0 ? Number(clozeIndex) : 0;
  const baseId = `${noteId}::${idx > 0 ? `c${idx}` : "basic"}`;
  return normalizeReviewCard(
    {
      state: "new",
      interval: 0,
      ease: DEFAULT_EASE,
      reps: 0,
      lapses: 0,
      due: null,
      lastReviewed: null,
      createdAt: toValidDate(now).toISOString(),
      ...overrides,
      id: overrides.id || baseId,
      noteId,
      clozeIndex: idx,
    },
    0,
    now
  );
}

/** Review-card keys generated by one note: one per cloze index, or one basic card. */
export function noteCardKeys(note) {
  const parsed = parseCloze(note.front);
  return parsed.indices.length ? parsed.indices : [0];
}

export function generateCardsForNote(note, now = new Date()) {
  return noteCardKeys(note).map((idx) => makeReviewCard(note.id, idx, {}, now));
}

/**
 * Reconcile generated review cards with notes while preserving scheduling state
 * for surviving noteId + clozeIndex pairs.
 */
export function syncCardsForNotes(notes = [], existingCards = [], now = new Date()) {
  const existing = new Map();
  for (const raw of existingCards || []) {
    if (!raw || typeof raw !== "object") continue;
    const key = `${raw.noteId}::${Number(raw.clozeIndex) || 0}`;
    if (!existing.has(key)) existing.set(key, raw);
  }
  const out = [];
  let seq = 0;
  for (const note of notes || []) {
    if (!note || !note.id) continue;
    const keys = noteCardKeys(note);
    for (const idx of keys) {
      const key = `${note.id}::${idx}`;
      const prev = existing.get(key);
      if (prev) {
        out.push(
          normalizeReviewCard(
            {
              ...prev,
              id: prev.id || `${note.id}::${idx > 0 ? `c${idx}` : "basic"}`,
              noteId: note.id,
              clozeIndex: idx,
            },
            seq,
            now
          )
        );
      } else {
        out.push(makeReviewCard(note.id, idx, {}, now));
      }
      seq += 1;
    }
  }
  return out;
}

export function getCardFace(note, card) {
  const parsed = parseCloze(note.front);
  const requested = Number(card?.clozeIndex) || 0;
  const active = parsed.indices.includes(requested) ? requested : (parsed.indices[0] ?? 0);
  const frontHtml = renderCloze(note.front, active, "front");
  const backMainHtml = renderCloze(note.front, active, "back");
  const backExtraHtml = note.back ? renderCloze(note.back, active, "back") : "";
  const backHtml = backExtraHtml
    ? `${backMainHtml}<span class="fc-card-back-note">${backExtraHtml}</span>`
    : backMainHtml;

  const frontText = plainCloze(note.front, active, "front");
  const backMainText = plainCloze(note.front, active, "back");
  const backExtraText = note.back ? plainCloze(note.back, active, "back") : "";
  const backText = backExtraText ? `${backMainText}\n\n${backExtraText}` : backMainText;

  return {
    activeIndex: active,
    indices: parsed.indices,
    isCloze: parsed.indices.length > 0,
    frontHtml,
    backHtml,
    frontText,
    backText,
  };
}

/* ==================== SM-2 inspired scheduler ==================== */

export function easeDeltaForGrade(grade) {
  const g = normalizeGrade(grade);
  if (g === 1) return -0.2;
  if (g === 2) return -0.15;
  if (g === 4) return 0.15;
  return 0;
}

export function intervalModifierForGrade(grade) {
  const g = normalizeGrade(grade);
  if (g === 2) return 0.8;
  if (g === 4) return 1.3;
  return 1;
}

export function normalizeGrade(grade) {
  const n = Number(grade);
  if (!Number.isInteger(n) || n < 1 || n > 4) {
    throw new RangeError("Grade must be an integer from 1 (Again) to 4 (Easy).");
  }
  return n;
}

/**
 * Apply one grade to a review card without mutating the input.
 * Again: interval = 1 day, lapses + 1, ease - 0.20, reps = 0; review -> relearning.
 * First success: 1 day. Second success: 6 days (3 for Easy). Later: interval * ease * modifier.
 * Ease floor: 1.30. Due dates land at 00:00 UTC of the target calendar day.
 */
export function reviewCard(card, grade, now = new Date()) {
  const g = normalizeGrade(grade);
  const nowDate = toValidDate(now);
  const base = normalizeReviewCard(card, 0, nowDate);
  const priorState = base.state;
  const priorEase = Math.max(MIN_EASE, base.ease);
  const priorInterval = Math.max(0, base.interval);
  const priorReps = Math.max(0, base.reps);
  const priorLapses = Math.max(0, base.lapses);
  const today = startOfUtcDay(nowDate);
  const reviewedIso = nowDate.toISOString();

  let state;
  let interval;
  let ease;
  let reps;
  let lapses = priorLapses;

  if (g === 1) {
    ease = round2(Math.max(MIN_EASE, priorEase - 0.2));
    interval = 1;
    reps = 0;
    lapses = priorLapses + 1;
    state = priorState === "review" || priorState === "relearning" ? "relearning" : "learning";
  } else {
    ease = round2(Math.max(MIN_EASE, priorEase + easeDeltaForGrade(g)));
    reps = priorReps + 1;

    if (priorState === "new" || priorState === "learning" || priorState === "relearning") {
      if (reps === 1) {
        interval = 1;
        state = priorState === "relearning" ? "relearning" : "learning";
      } else {
        interval = g === 4 ? 3 : 6;
        state = "review";
      }
    } else {
      interval = Math.max(1, Math.round(Math.max(1, priorInterval) * ease * intervalModifierForGrade(g)));
      state = "review";
    }
  }

  const due = addUtcDays(today, interval).toISOString();
  return {
    ...base,
    state,
    interval,
    ease,
    reps,
    lapses,
    due,
    lastReviewed: reviewedIso,
    updatedAt: reviewedIso,
  };
}

/** Predicted next interval for each grade, computed by actually applying the scheduler. */
export function predictIntervals(card, now = new Date()) {
  return GRADE_META.map((meta) => {
    const next = reviewCard(card, meta.grade, now);
    return {
      grade: meta.grade,
      id: meta.id,
      label: meta.label,
      interval: next.interval,
      intervalLabel: formatIntervalDays(next.interval),
      due: next.due,
      ease: next.ease,
      state: next.state,
      stateLabel: stateLabel(next.state),
    };
  });
}

export function isDue(card, now = new Date()) {
  if (!card || card.state === "new" || !card.due) return false;
  const due = new Date(card.due);
  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() <= toValidDate(now).getTime();
}

export function isMature(card) {
  return Boolean(card && card.state === "review" && card.interval >= MATURE_INTERVAL_DAYS);
}

function shuffleWithRng(list, rng) {
  const arr = [...list];
  const random = typeof rng === "function" ? rng : Math.random;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.max(0, Math.floor(random() * (i + 1))));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Build a study queue: due reviews (earliest due first, so overdue cards lead) followed by
 * new cards up to the remaining daily allowance. Shuffle only reorders within those groups.
 */
export function buildQueue(cards = [], now = new Date(), options = {}) {
  const opts = typeof options === "number" ? { dailyNewLimit: options } : (options || {});
  const nowDate = toValidDate(now);
  const dailyNewLimit = normalizeDailyNewLimit(opts.dailyNewLimit ?? DEFAULT_DAILY_NEW_LIMIT);
  const newStudiedToday = clampInt(opts.newStudiedToday ?? 0, 0, 1000000, 0);
  const allowance = Math.max(0, dailyNewLimit - newStudiedToday);

  const due = [];
  const fresh = [];
  (cards || []).forEach((card, idx) => {
    if (!card) return;
    if (card.state === "new") {
      fresh.push({ card, idx });
    } else if (isDue(card, nowDate)) {
      due.push({ card, idx, dueMs: new Date(card.due).getTime() });
    }
  });

  due.sort((a, b) => (a.dueMs - b.dueMs) || (a.idx - b.idx));
  let dueCards = due.map((x) => x.card);
  let newCards = fresh.slice(0, allowance).map((x) => x.card);

  if (opts.shuffle) {
    dueCards = shuffleWithRng(dueCards, opts.rng);
    newCards = shuffleWithRng(newCards, opts.rng);
  }
  return [...dueCards, ...newCards];
}

export function countNewStudiedToday(reviewLog = [], now = new Date()) {
  const todayKey = toDateKey(now);
  let count = 0;
  for (const entry of reviewLog || []) {
    if (!entry || entry.fromState !== "new") continue;
    const d = new Date(entry.reviewedAt);
    if (Number.isNaN(d.getTime())) continue;
    if (toDateKey(d) === todayKey) count += 1;
  }
  return count;
}

/* ==================== Forecast & dashboard statistics ==================== */

export function buildForecast(cards = [], now = new Date(), days = 7) {
  const nowDate = toValidDate(now);
  const countDays = clampInt(days, 1, 31, 7);
  const today = startOfUtcDay(nowDate);
  const buckets = [];
  for (let i = 0; i < countDays; i++) {
    const d = addUtcDays(today, i);
    buckets.push({
      key: toDateKey(d),
      date: d.toISOString(),
      weekday: WEEKDAYS[d.getUTCDay()],
      shortDate: `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`,
      label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : WEEKDAYS[d.getUTCDay()],
      count: 0,
      overdue: 0,
      isToday: i === 0,
    });
  }

  for (const card of cards || []) {
    if (!card || card.state === "new" || !card.due) continue;
    const due = new Date(card.due);
    if (Number.isNaN(due.getTime())) continue;
    const diff = Math.floor((startOfUtcDay(due).getTime() - today.getTime()) / 86400000);
    if (diff < 0) {
      buckets[0].count += 1;
      buckets[0].overdue += 1;
    } else if (diff < countDays) {
      buckets[diff].count += 1;
    }
  }
  return buckets;
}

export function computeStats(notes = [], cards = [], reviewLog = [], now = new Date()) {
  const nowDate = toValidDate(now);
  const stats = {
    totalNotes: (notes || []).length,
    totalCards: (cards || []).length,
    new: 0,
    learning: 0,
    review: 0,
    relearning: 0,
    dueToday: 0,
    mature: 0,
    avgEase: null,
    lapses: 0,
    totalReviews: 0,
    reviewsByGrade: { 1: 0, 2: 0, 3: 0, 4: 0 },
    retention: null,
    retentionPct: null,
  };

  let easeSum = 0;
  let easeCount = 0;
  for (const card of cards || []) {
    if (!card) continue;
    const state = CARD_STATES.includes(card.state) ? card.state : "new";
    stats[state] += 1;
    if (isDue(card, nowDate)) stats.dueToday += 1;
    if (isMature(card)) stats.mature += 1;
    stats.lapses += Math.max(0, Math.round(Number(card.lapses) || 0));
    const reviewed = state !== "new" || (Number(card.reps) || 0) > 0 || (Number(card.lapses) || 0) > 0;
    if (reviewed) {
      const e = Number(card.ease);
      easeSum += Number.isFinite(e) && e > 0 ? Math.max(MIN_EASE, e) : DEFAULT_EASE;
      easeCount += 1;
    }
  }

  stats.avgEase = easeCount ? round2(easeSum / easeCount) : null;

  let recalled = 0;
  for (const entry of reviewLog || []) {
    if (!entry) continue;
    const grade = Number(entry.grade);
    if (![1, 2, 3, 4].includes(grade)) continue;
    stats.totalReviews += 1;
    stats.reviewsByGrade[grade] += 1;
    if (grade >= 3) recalled += 1;
  }
  if (stats.totalReviews > 0) {
    stats.retention = Math.round((recalled / stats.totalReviews) * 10000) / 10000;
    stats.retentionPct = Math.round((recalled / stats.totalReviews) * 1000) / 10;
  }
  return stats;
}

/* ==================== CSV / TSV / JSON import & export ==================== */

export function escapeCsvField(value) {
  const s = String(value ?? "");
  return /[",\r\n\t]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function notesToCsv(notes = []) {
  const lines = ["Front,Back,Tags"];
  for (const note of notes || []) {
    lines.push(
      [
        escapeCsvField(note.front ?? ""),
        escapeCsvField(note.back ?? ""),
        escapeCsvField(normalizeTags(note.tags).join("; ")),
      ].join(",")
    );
  }
  return lines.join("\r\n") + "\r\n";
}

export function detectDelimiter(text) {
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  let inQuotes = false;
  let tabs = 0;
  let commas = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') {
      if (inQuotes && src[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === "\t") tabs += 1;
      else if (ch === ",") commas += 1;
      else if (ch === "\n" || ch === "\r") break;
    }
  }
  return tabs > commas ? "\t" : ",";
}

/**
 * RFC-4180-style delimited parser with quoted fields, escaped quotes,
 * quoted newlines, CRLF/LF/CR handling, and line/column diagnostics.
 */
export function parseDelimited(text, options = {}) {
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  let delimiter = options.delimiter;
  if (delimiter === "tsv" || delimiter === "\\t") delimiter = "\t";
  if (delimiter !== "\t" && delimiter !== ",") delimiter = detectDelimiter(src);

  const errors = [];
  const records = [];
  if (!src.length) {
    return { ok: false, delimiter, records, rows: [], errors: [{ message: "Input is empty.", line: 1, column: 1 }] };
  }

  let i = 0;
  let line = 1;
  let col = 1;
  let rowStartLine = 1;
  let row = [];
  let field = "";
  let inQuotes = false;
  let quoteClosed = false;
  let quoteStartLine = 1;
  let quoteStartCol = 1;

  const pushField = () => {
    row.push(field);
    field = "";
    quoteClosed = false;
  };
  const pushRow = () => {
    pushField();
    records.push({ cells: row, line: rowStartLine });
    row = [];
  };

  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          col += 2;
        } else {
          inQuotes = false;
          quoteClosed = true;
          i += 1;
          col += 1;
        }
      } else {
        field += ch;
        i += 1;
        if (ch === "\n") {
          line += 1;
          col = 1;
        } else {
          col += 1;
        }
      }
      continue;
    }

    if (quoteClosed) {
      if (ch === delimiter) {
        pushField();
        i += 1;
        col += 1;
        continue;
      }
      if (ch === "\r" || ch === "\n") {
        pushRow();
        if (ch === "\r" && src[i + 1] === "\n") i += 2;
        else i += 1;
        line += 1;
        col = 1;
        rowStartLine = line;
        continue;
      }
      if (ch === " " || (ch === "\t" && delimiter !== "\t")) {
        i += 1;
        col += 1;
        continue;
      }
      errors.push({
        message: `Unexpected character "${ch}" after a closing quote.`,
        line,
        column: col,
      });
      i += 1;
      col += 1;
      continue;
    }

    if (ch === '"' && field === "") {
      inQuotes = true;
      quoteStartLine = line;
      quoteStartCol = col;
      i += 1;
      col += 1;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      i += 1;
      col += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      pushRow();
      if (ch === "\r" && src[i + 1] === "\n") i += 2;
      else i += 1;
      line += 1;
      col = 1;
      rowStartLine = line;
      continue;
    }
    field += ch;
    i += 1;
    col += 1;
  }

  if (inQuotes) {
    errors.push({
      message: `Unclosed quoted field starting at line ${quoteStartLine}, column ${quoteStartCol}.`,
      line: quoteStartLine,
      column: quoteStartCol,
    });
  } else if (field !== "" || row.length > 0 || quoteClosed) {
    pushRow();
  }

  return { ok: errors.length === 0, delimiter, records, rows: records.map((r) => r.cells), errors };
}

const HEADER_ALIASES = new Map([
  ["front", "front"], ["question", "front"], ["term", "front"], ["prompt", "front"],
  ["back", "back"], ["answer", "back"], ["definition", "back"], ["response", "back"],
  ["tags", "tags"], ["tag", "tags"], ["topics", "tags"], ["topic", "tags"],
]);

function headerAlias(cell) {
  const key = String(cell ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  return HEADER_ALIASES.get(key) || null;
}

function validateNotesArray(rawNotes, nowIso) {
  const errors = [];
  const notes = [];
  if (!Array.isArray(rawNotes)) {
    return { errors: ["Backup is missing a notes array."], notes: [] };
  }
  const seenIds = new Set();
  rawNotes.forEach((raw, idx) => {
    const label = `Note ${idx + 1}`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`${label}: expected an object with front and back text.`);
      return;
    }
    const front = String(raw.front ?? "").trim();
    const back = String(raw.back ?? "").trim();
    if (!front) {
      errors.push(`${label}: front text is required.`);
      return;
    }
    if (front.length > MAX_TEXT_LENGTH || back.length > MAX_TEXT_LENGTH) {
      errors.push(`${label}: text exceeds the ${MAX_TEXT_LENGTH.toLocaleString("en-US")} character limit.`);
      return;
    }
    const parsedFront = parseCloze(front);
    if (parsedFront.errors.length) {
      errors.push(`${label}: ${parsedFront.errors[0].message}`);
      return;
    }
    if (!back && !parsedFront.indices.length) {
      errors.push(`${label}: back text is required for a basic card (or use cloze syntax in front).`);
      return;
    }
    const parsedBack = parseCloze(back);
    if (parsedBack.errors.length) {
      errors.push(`${label}: back cloze syntax is invalid — ${parsedBack.errors[0].message}`);
      return;
    }
    let id = raw.id ? sanitizeId(raw.id, "") : "";
    if (!id || seenIds.has(id)) id = makeId("note");
    seenIds.add(id);
    notes.push({
      id,
      front,
      back,
      tags: normalizeTags(raw.tags),
      createdAt: normalizeIsoOrNull(raw.createdAt) || nowIso,
      updatedAt: normalizeIsoOrNull(raw.updatedAt) || nowIso,
    });
  });
  return { errors, notes };
}

/**
 * Validate a JSON backup, a bare deck object, or a notes-only array.
 * Returns { ok, kind, deck?, notes?, errors?, warnings }.
 */
export function validateDeckBackup(raw, now = new Date()) {
  const nowDate = toValidDate(now);
  const nowIso = nowDate.toISOString();
  const warnings = [];

  if (Array.isArray(raw)) {
    const res = validateNotesArray(raw, nowIso);
    if (res.errors.length) {
      return { ok: false, error: res.errors[0], errors: res.errors, warnings };
    }
    return { ok: true, kind: "notes", notes: res.notes, warnings };
  }
  if (!raw || typeof raw !== "object") {
    const message = "Invalid JSON backup — expected a deck object or an array of notes.";
    return { ok: false, error: message, errors: [message], warnings };
  }
  if (raw.schema !== undefined && (typeof raw.schema !== "string" || !raw.schema.startsWith("forgedesk-flashcard-studio/"))) {
    const message = "Unsupported backup schema. Expected forgedesk-flashcard-studio/v1.";
    return { ok: false, error: message, errors: [message], warnings };
  }

  const hasDeckWrapper = raw.deck && typeof raw.deck === "object" && !Array.isArray(raw.deck);
  const source = hasDeckWrapper ? raw.deck : raw;
  if (!Array.isArray(source.notes)) {
    const message = "Invalid backup — missing a notes array.";
    return { ok: false, error: message, errors: [message], warnings };
  }

  const notesRes = validateNotesArray(source.notes, nowIso);
  if (notesRes.errors.length) {
    return { ok: false, error: notesRes.errors[0], errors: notesRes.errors, warnings };
  }

  const validNoteIds = new Set(notesRes.notes.map((n) => n.id));
  const existingByKey = new Map();
  if (Array.isArray(source.reviewCards)) {
    source.reviewCards.forEach((rawCard, idx) => {
      if (!rawCard || typeof rawCard !== "object" || Array.isArray(rawCard)) {
        warnings.push(`Skipped review card ${idx + 1}: expected an object.`);
        return;
      }
      const card = normalizeReviewCard(rawCard, idx, nowDate);
      if (!validNoteIds.has(card.noteId)) {
        warnings.push(`Skipped review card ${idx + 1}: its note does not exist.`);
        return;
      }
      const key = cardKey(card);
      if (existingByKey.has(key)) {
        warnings.push(`Skipped duplicate review card ${idx + 1}.`);
        return;
      }
      existingByKey.set(key, card);
    });
  } else {
    warnings.push("Backup had no review cards; fresh review cards were generated from the notes.");
  }

  const beforeCount = existingByKey.size;
  const reviewCards = syncCardsForNotes(notesRes.notes, [...existingByKey.values()], nowDate);
  if (reviewCards.length > beforeCount && beforeCount > 0) {
    warnings.push(`${reviewCards.length - beforeCount} missing review card(s) were regenerated from notes.`);
  }

  const reviewLog = [];
  if (Array.isArray(source.reviewLog)) {
    source.reviewLog.forEach((entry, idx) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        warnings.push(`Skipped review log entry ${idx + 1}: expected an object.`);
        return;
      }
      const grade = Number(entry.grade);
      if (![1, 2, 3, 4].includes(grade)) {
        warnings.push(`Skipped review log entry ${idx + 1}: grade must be 1–4.`);
        return;
      }
      const reviewedAt = normalizeIsoOrNull(entry.reviewedAt);
      if (!reviewedAt) {
        warnings.push(`Skipped review log entry ${idx + 1}: invalid timestamp.`);
        return;
      }
      reviewLog.push({
        id: sanitizeId(entry.id, `log-${idx + 1}`),
        cardId: sanitizeId(entry.cardId, "card"),
        noteId: sanitizeId(entry.noteId, "note"),
        grade,
        fromState: CARD_STATES.includes(entry.fromState) ? entry.fromState : "review",
        reviewedAt,
        intervalAfter: Math.max(0, Math.round(Number(entry.intervalAfter) || 0)),
        easeAfter: round2(Math.max(MIN_EASE, Number(entry.easeAfter) || DEFAULT_EASE)),
      });
    });
  }

  const deck = {
    id: sanitizeId(source.id, makeId("deck")),
    name: String(source.name ?? "Imported Deck").trim().slice(0, 80) || "Imported Deck",
    sampleId: SAMPLE_DECK_IDS.includes(source.sampleId) ? source.sampleId : null,
    dailyNewLimit: normalizeDailyNewLimit(source.dailyNewLimit),
    notes: notesRes.notes,
    reviewCards,
    reviewLog,
    createdAt: normalizeIsoOrNull(source.createdAt) || nowIso,
    updatedAt: normalizeIsoOrNull(source.updatedAt) || nowIso,
  };

  return { ok: true, kind: "deck", deck, notes: deck.notes, warnings };
}

export function serializeDeckBackup(deck, now = new Date()) {
  const exportedAt = toValidDate(now).toISOString();
  const safeDeck = {
    id: sanitizeId(deck?.id, makeId("deck")),
    name: String(deck?.name ?? "Untitled Deck").trim().slice(0, 80) || "Untitled Deck",
    sampleId: SAMPLE_DECK_IDS.includes(deck?.sampleId) ? deck.sampleId : null,
    dailyNewLimit: normalizeDailyNewLimit(deck?.dailyNewLimit),
    notes: (deck?.notes || []).map((n) => ({
      id: n.id,
      front: n.front,
      back: n.back,
      tags: normalizeTags(n.tags),
      createdAt: n.createdAt || exportedAt,
      updatedAt: n.updatedAt || exportedAt,
    })),
    reviewCards: (deck?.reviewCards || []).map((c) => ({
      id: c.id,
      noteId: c.noteId,
      clozeIndex: c.clozeIndex,
      state: c.state,
      interval: c.interval,
      ease: c.ease,
      reps: c.reps,
      lapses: c.lapses,
      due: c.due,
      lastReviewed: c.lastReviewed,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })),
    reviewLog: (deck?.reviewLog || []).map((e) => ({
      id: e.id,
      cardId: e.cardId,
      noteId: e.noteId,
      grade: e.grade,
      fromState: e.fromState,
      reviewedAt: e.reviewedAt,
      intervalAfter: e.intervalAfter,
      easeAfter: e.easeAfter,
    })),
    createdAt: deck?.createdAt || exportedAt,
    updatedAt: deck?.updatedAt || exportedAt,
  };
  return JSON.stringify({ schema: BACKUP_SCHEMA, exportedAt, deck: safeDeck }, null, 2) + "\n";
}

/**
 * Parse CSV, TSV, or JSON import text.
 * JSON can be a full backup, a deck object, or a notes array.
 */
export function parseImportText(text, format = "auto") {
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  const trimmed = src.trim();
  if (!trimmed) {
    return { ok: false, format: "auto", errors: [{ message: "Import text is empty. Paste CSV, TSV, or JSON first." }], warnings: [], notes: [] };
  }

  let actual = String(format || "auto").toLowerCase();
  if (actual === "auto") {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) actual = "json";
    else actual = detectDelimiter(src) === "\t" ? "tsv" : "csv";
  }

  if (actual === "json") {
    let raw;
    try {
      raw = JSON.parse(trimmed);
    } catch (err) {
      const msg = String(err?.message || "Invalid JSON.");
      const posMatch = /position (\d+)/i.exec(msg);
      let line = 1;
      let column = 1;
      if (posMatch) {
        const pos = Math.max(0, Math.min(src.length, Number(posMatch[1])));
        const before = src.slice(0, pos);
        line = before.split("\n").length;
        column = pos - before.lastIndexOf("\n");
      }
      const message = `Invalid JSON: ${msg}`;
      return { ok: false, format: "json", errors: [{ message, line, column }], warnings: [], notes: [] };
    }
    const validated = validateDeckBackup(raw);
    if (!validated.ok) {
      const rawErrors = validated.errors && validated.errors.length ? validated.errors : [validated.error || "Invalid backup."];
      const errors = rawErrors.map((item) => (typeof item === "string" ? { message: item } : item));
      return { ok: false, format: "json", errors, warnings: validated.warnings || [], notes: [] };
    }
    return {
      ok: true,
      format: "json",
      kind: validated.kind,
      deck: validated.deck || null,
      notes: validated.notes || [],
      errors: [],
      warnings: validated.warnings || [],
    };
  }

  if (actual !== "csv" && actual !== "tsv") {
    return { ok: false, format: actual, errors: [{ message: `Unsupported format "${actual}". Use CSV, TSV, or JSON.` }], warnings: [], notes: [] };
  }

  const delimiter = actual === "tsv" ? "\t" : ",";
  const parsed = parseDelimited(src, { delimiter });
  const base = { format: actual, delimiter, headerDetected: false, notes: [], warnings: [] };
  if (!parsed.ok) {
    return { ...base, ok: false, errors: parsed.errors };
  }

  const records = parsed.records.filter((rec) => rec.cells.some((cell) => String(cell).trim() !== ""));
  if (!records.length) {
    return { ...base, ok: false, errors: [{ message: "No card rows were found. Add a front and back column.", line: 1, column: 1 }] };
  }

  const firstAliases = records[0].cells.map(headerAlias);
  const hasFrontAlias = firstAliases.includes("front");
  const hasBackAlias = firstAliases.includes("back");
  let headerDetected = false;
  let colMap = { front: 0, back: 1, tags: 2 };
  let dataRecords = records;

  if (hasFrontAlias || hasBackAlias) {
    if (!hasFrontAlias || !hasBackAlias) {
      return {
        ...base,
        ok: false,
        headerDetected: true,
        errors: [{ message: "Header row must include both 'front' and 'back' columns (tags is optional).", line: records[0].line, column: 1 }],
      };
    }
    headerDetected = true;
    colMap = {
      front: firstAliases.indexOf("front"),
      back: firstAliases.indexOf("back"),
      tags: firstAliases.indexOf("tags"),
    };
    dataRecords = records.slice(1);
  }

  const notes = [];
  const errors = [];
  dataRecords.forEach((rec, idx) => {
    const cells = rec.cells;
    const line = rec.line;
    const rowLabel = `Row ${idx + 1} (line ${line})`;
    const front = String(cells[colMap.front] ?? "").trim();
    const back = String(cells[colMap.back] ?? "").trim();
    const tagRaw = colMap.tags >= 0 ? String(cells[colMap.tags] ?? "") : "";

    if (cells.length <= colMap.back) {
      errors.push({ message: `${rowLabel}: missing back column. Expected at least front and back fields.`, line, column: cells.length + 1, row: idx + 1 });
      return;
    }
    if (!headerDetected && cells.length > 3 && cells.slice(3).some((cell) => String(cell).trim() !== "")) {
      errors.push({
        message: `${rowLabel}: found ${cells.length} columns. Headerless rows accept at most front, back, tags — quote fields containing commas or add a header row.`,
        line,
        column: 4,
        row: idx + 1,
      });
      return;
    }
    if (!front) {
      errors.push({ message: `${rowLabel}: front text is empty.`, line, column: colMap.front + 1, row: idx + 1 });
      return;
    }
    if (front.length > MAX_TEXT_LENGTH || back.length > MAX_TEXT_LENGTH) {
      errors.push({ message: `${rowLabel}: text exceeds the ${MAX_TEXT_LENGTH.toLocaleString("en-US")} character limit.`, line, column: 1, row: idx + 1 });
      return;
    }
    const parsedFront = parseCloze(front);
    if (parsedFront.errors.length) {
      errors.push({ message: `${rowLabel}: ${parsedFront.errors[0].message}`, line, column: colMap.front + 1, row: idx + 1 });
      return;
    }
    if (!back && !parsedFront.indices.length) {
      errors.push({
        message: `${rowLabel}: back text is empty. Add an answer or use cloze syntax such as {{c1::answer}} in the front.`,
        line,
        column: colMap.back + 1,
        row: idx + 1,
      });
      return;
    }
    const parsedBack = parseCloze(back);
    if (parsedBack.errors.length) {
      errors.push({ message: `${rowLabel}: back cloze syntax is invalid — ${parsedBack.errors[0].message}`, line, column: colMap.back + 1, row: idx + 1 });
      return;
    }
    notes.push({ front, back, tags: normalizeTags(tagRaw) });
  });

  if (!notes.length && !errors.length) {
    errors.push({ message: "No card rows were found after the header.", line: records[0].line, column: 1 });
  }

  return {
    ...base,
    ok: errors.length === 0,
    headerDetected,
    notes,
    errors,
    rowCount: dataRecords.length,
  };
}

export const parseDeckImport = parseImportText;

/* ==================== Printable PDF & HTML exports ==================== */

export function buildPrintableCards(notes = [], cards = []) {
  const noteById = new Map((notes || []).map((n) => [n.id, n]));
  const out = [];
  for (const card of cards || []) {
    const note = noteById.get(card.noteId);
    if (!note) continue;
    const face = getCardFace(note, card);
    out.push({
      number: out.length + 1,
      noteId: note.id,
      clozeIndex: face.activeIndex,
      isCloze: face.isCloze,
      frontText: face.frontText,
      backText: face.backText,
      tags: normalizeTags(note.tags),
    });
  }
  return out;
}

export function getPdfPageCount(cardCount) {
  const n = Math.max(0, Math.round(Number(cardCount) || 0));
  if (n === 0) return 1;
  return Math.ceil(n / PDF_CARDS_PER_PAGE) * 2;
}

const PDF_PAGE_W = 595.28;
const PDF_PAGE_H = 841.89;

const PDF_ASCII_MAP = {
  "\u2018": "'", "\u2019": "'", "\u201A": "'", "\u201C": '"', "\u201D": '"', "\u201E": '"',
  "\u2013": "-", "\u2014": "-", "\u2212": "-", "\u2026": "...", "\u2022": "*", "\u00B7": "-",
  "\u2192": "->", "\u2190": "<-", "\u2194": "<->", "\u21D2": "=>", "\u2264": "<=", "\u2265": ">=",
  "\u2260": "!=", "\u00D7": "x", "\u00F7": "/", "\u00B1": "+/-", "\u00B0": " deg", "\u00B5": "u",
  "\u20B9": "INR ", "\u20AC": "EUR ", "\u00A3": "GBP ", "\u00A5": "JPY ", "\u00A9": "(c)", "\u00AE": "(R)",
  "\u00BF": "?", "\u00A1": "!", "\u00AB": '"', "\u00BB": '"',
  "\u03B1": "alpha", "\u03B2": "beta", "\u03B3": "gamma", "\u03B4": "delta", "\u03B5": "epsilon",
  "\u03B8": "theta", "\u03BB": "lambda", "\u03BC": "mu", "\u03C0": "pi", "\u03C3": "sigma", "\u03C9": "omega",
  "\u0394": "Delta", "\u03A9": "Omega", "\u00A0": " ", "\t": "    ",
};

export function toPdfAscii(value) {
  let s = String(value ?? "").replace(/\r\n?/g, "\n");
  try {
    s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  } catch {
    /* keep original characters if normalization is unavailable */
  }
  s = s.replace(/[^\x20-\x7E\n]/g, (ch) => PDF_ASCII_MAP[ch] ?? "?");
  return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
}

function pdfEscape(value) {
  return toPdfAscii(value).replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function rgb(hex) {
  const clean = String(hex || "#1d4ed8").replace("#", "");
  const n = parseInt(clean.length === 6 ? clean : "1d4ed8", 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function fmtRgb(arr) {
  return arr.map((v) => v.toFixed(3)).join(" ");
}

export function wrapPdfText(text, maxChars, maxLines = Infinity) {
  const limit = Math.max(4, Math.floor(Number(maxChars) || 40));
  const paragraphs = String(text ?? "").split(/\n/);
  const lines = [];
  let overflow = false;
  const pushLine = (ln) => {
    if (lines.length < maxLines) lines.push(ln);
    else overflow = true;
  };
  const pushWrappedParagraph = (para) => {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      pushLine("");
      return;
    }
    let current = "";
    for (const word of words) {
      let w = word;
      if (w.length > limit) {
        if (current) {
          pushLine(current);
          current = "";
        }
        while (w.length > limit) {
          pushLine(w.slice(0, limit));
          w = w.slice(limit);
        }
        current = w;
        continue;
      }
      if (!current) current = w;
      else if (current.length + 1 + w.length <= limit) current += " " + w;
      else {
        pushLine(current);
        current = w;
      }
    }
    if (current) pushLine(current);
  };

  for (const para of paragraphs) pushWrappedParagraph(para);
  if (!lines.length) lines.push("");

  if (Number.isFinite(maxLines) && overflow) {
    const cut = lines.slice(0, Math.max(1, maxLines));
    let last = cut[cut.length - 1];
    if (last.length > limit - 3) last = last.slice(0, Math.max(1, limit - 3));
    cut[cut.length - 1] = last.replace(/\s+$/, "") + "...";
    return cut;
  }
  return lines;
}

function padNumber(n, width = 2) {
  return String(n).padStart(width, "0");
}

/**
 * Build a real, multi-page A4 vector PDF of cut-out flashcards.
 * 2 x 4 dashed cards per page. Fronts print first, then matching backs in the same order.
 */
export function buildFlashcardsPdfBytes({ deckName = "Flashcards", cards = [], exportedAt = new Date() } = {}) {
  const safeCards = (cards || []).map((c, idx) => ({
    number: idx + 1,
    frontText: String(c?.frontText ?? c?.front ?? ""),
    backText: String(c?.backText ?? c?.back ?? ""),
    tags: normalizeTags(c?.tags),
  }));
  const deckLabel = toPdfAscii(String(deckName || "Flashcards").trim() || "Flashcards").replace(/\s+/g, " ").slice(0, 40);
  const exported = toValidDate(exportedAt);
  const exportDate = `${exported.getUTCFullYear()}-${padNumber(exported.getUTCMonth() + 1)}-${padNumber(exported.getUTCDate())}`;
  const totalCards = safeCards.length;
  const frontPages = totalCards === 0 ? 0 : Math.ceil(totalCards / PDF_CARDS_PER_PAGE);
  const totalPages = totalCards === 0 ? 1 : frontPages * 2;

  const accent = rgb("#1d4ed8");
  const ink = [0.04, 0.04, 0.05];
  const muted = [0.38, 0.38, 0.43];
  const border = [0.82, 0.82, 0.85];
  const dash = [0.45, 0.45, 0.50];

  const marginX = 34;
  const gap = 9;
  const cols = 2;
  const rows = 4;
  const cellW = (PDF_PAGE_W - marginX * 2 - gap * (cols - 1)) / cols;
  const cellH = 178.2;
  const gridTop = PDF_PAGE_H - 66;
  const footerLineY = 38;

  const pageStreams = [];

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
    const ops = [];
    const text = (str, x, y, size = 10, font = "F1", color = ink, align = "left") => {
      const safe = pdfEscape(str);
      let drawX = x;
      if (align === "right") drawX = x - safe.length * size * (font === "F2" ? 0.55 : 0.52);
      else if (align === "center") drawX = x - safe.length * size * (font === "F2" ? 0.275 : 0.26);
      ops.push(`BT /${font} ${size} Tf ${fmtRgb(color)} rg 1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm (${safe}) Tj ET`);
    };
    const solidRect = (x, y, w, h, fill, stroke = null, lw = 0.6) => {
      ops.push("q");
      ops.push(`${lw} w`);
      if (fill) ops.push(`${fmtRgb(fill)} rg`);
      if (stroke) ops.push(`${fmtRgb(stroke)} RG`);
      ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill && stroke ? "B" : fill ? "f" : "S"}`);
      ops.push("Q");
    };
    const dashedRect = (x, y, w, h, stroke, lw = 0.8) => {
      ops.push(`q ${lw} w ${fmtRgb(stroke)} RG [3.5 2.5] 0 d ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`);
    };
    const solidLine = (x1, y1, x2, y2, stroke = border, lw = 0.5) => {
      ops.push(`q ${lw} w ${fmtRgb(stroke)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
    };

    // Top accent rule and header
    solidRect(0, PDF_PAGE_H - 5, PDF_PAGE_W, 5, accent);
    text("FORGEDESK  /  FLASHCARD STUDIO", marginX, PDF_PAGE_H - 26, 6.8, "F2", muted);
    text(deckLabel, marginX, PDF_PAGE_H - 42, 13, "F2", ink);

    if (totalCards === 0) {
      text("FRONT & BACK", PDF_PAGE_W - marginX, PDF_PAGE_H - 28, 7.5, "F2", muted, "right");
      text("Empty deck", PDF_PAGE_W - marginX, PDF_PAGE_H - 42, 9, "F1", muted, "right");
      solidLine(marginX, gridTop + 4, PDF_PAGE_W - marginX, gridTop + 4, border, 0.6);
      text("No review cards to print yet.", PDF_PAGE_W / 2, PDF_PAGE_H / 2 + 12, 17, "F2", ink, "center");
      text("Add or import notes in Flashcard Studio, then export this PDF again.", PDF_PAGE_W / 2, PDF_PAGE_H / 2 - 8, 9.5, "F1", muted, "center");
    } else {
      const isBack = pageIndex >= frontPages;
      const side = isBack ? "back" : "front";
      const sidePage = isBack ? pageIndex - frontPages : pageIndex;
      const sideLabel = isBack ? "BACK SIDES" : "FRONT SIDES";
      const startNo = sidePage * PDF_CARDS_PER_PAGE + 1;
      const endNo = Math.min(totalCards, startNo + PDF_CARDS_PER_PAGE - 1);

      text(sideLabel, PDF_PAGE_W - marginX, PDF_PAGE_H - 28, 8.5, "F2", accent, "right");
      text(`Cards ${padNumber(startNo)}–${padNumber(endNo)} of ${padNumber(totalCards)}  |  ${exportDate}`, PDF_PAGE_W - marginX, PDF_PAGE_H - 42, 7, "F1", muted, "right");
      solidLine(marginX, gridTop + 4, PDF_PAGE_W - marginX, gridTop + 4, border, 0.6);

      for (let slot = 0; slot < PDF_CARDS_PER_PAGE; slot++) {
        const cardIdx = sidePage * PDF_CARDS_PER_PAGE + slot;
        if (cardIdx >= totalCards) break;
        const card = safeCards[cardIdx];
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const x = marginX + col * (cellW + gap);
        const y = gridTop - (row + 1) * cellH - row * gap;

        dashedRect(x, y, cellW, cellH, dash, 0.8);

        const label = `CARD ${padNumber(card.number)}  /  ${isBack ? "BACK" : "FRONT"}`;
        text(label, x + 11, y + cellH - 15, 6.8, "F2", isBack ? accent : muted);
        const tagLine = toPdfAscii(card.tags.join(", ")).slice(0, 30);
        if (tagLine) text(tagLine, x + cellW - 11, y + cellH - 15, 6.2, "F1", muted, "right");

        const fontSize = isBack ? 9.4 : 10.6;
        const lineHeight = fontSize * 1.34;
        const innerW = cellW - 24;
        const maxChars = Math.max(12, Math.floor(innerW / (fontSize * (isBack ? 0.51 : 0.54))));
        const maxLines = Math.max(3, Math.floor((cellH - 34) / lineHeight));
        const rawText = isBack ? (card.backText || "(no back text)") : card.frontText;
        const lines = wrapPdfText(toPdfAscii(rawText), maxChars, maxLines);

        const contentTop = y + cellH - 26;
        const contentBottom = y + 12;
        const available = contentTop - contentBottom;
        const blockH = lines.length * lineHeight;
        const topPad = Math.max(0, (available - blockH) / 2);
        let baseline = contentTop - topPad - fontSize * 0.82;

        lines.forEach((line, lineIdx) => {
          if (line !== "") {
            text(line, x + 12, baseline - lineIdx * lineHeight, fontSize, isBack ? "F1" : "F2", isBack ? [0.16, 0.16, 0.18] : ink);
          }
        });
      }
    }

    // Footer
    solidLine(marginX, footerLineY, PDF_PAGE_W - marginX, footerLineY, border, 0.5);
    text("Cut along dashed lines. Fronts print first; matching backs follow in the same card order.", marginX, 24, 6.9, "F1", muted);
    text(`Page ${pageIndex + 1} of ${totalPages}`, PDF_PAGE_W - marginX, 24, 7.5, "F2", muted, "right");

    pageStreams.push(ops.join("\n") + "\n");
  }

  // Build PDF objects: 1 Catalog, 2 Pages, 3 F1, 4 F2, then Page + Contents pairs.
  const encoder = new TextEncoder();
  const objects = [];
  const pageObjNumbers = [];
  for (let p = 0; p < totalPages; p++) pageObjNumbers.push(5 + p * 2);

  objects.push(`1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj`);
  objects.push(`2 0 obj << /Type /Pages /Kids [${pageObjNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${totalPages} >> endobj`);
  objects.push(`3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`);
  objects.push(`4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj`);

  for (let p = 0; p < totalPages; p++) {
    const pageObj = 5 + p * 2;
    const contentObj = pageObj + 1;
    const stream = pageStreams[p];
    const streamLen = encoder.encode(stream).length;
    objects.push(
      `${pageObj} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_W} ${PDF_PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObj} 0 R >> endobj`
    );
    objects.push(`${contentObj} 0 obj << /Length ${streamLen} >>\nstream\n${stream}endstream\nendobj`);
  }

  let out = "%PDF-1.4\n%ForgeDesk Flashcards\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(out).length);
    out += obj + "\n";
  }
  const xrefPos = encoder.encode(out).length;
  out += `xref\n0 ${objects.length + 1}\n`;
  out += `0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return encoder.encode(out);
}

/**
 * Self-contained printable HTML with A4 cut-out sheets.
 * Fronts and matching backs are paginated in the same 2 x 4 order as the PDF.
 */
export function buildPrintableHtml({ deckName = "Flashcards", cards = [], exportedAt = new Date() } = {}) {
  const safeDeck = String(deckName || "Flashcards").trim() || "Flashcards";
  const safeCards = (cards || []).map((c, idx) => ({
    number: idx + 1,
    frontText: String(c?.frontText ?? c?.front ?? ""),
    backText: String(c?.backText ?? c?.back ?? ""),
    tags: normalizeTags(c?.tags),
  }));
  const exported = toValidDate(exportedAt);
  const exportDate = `${exported.getUTCFullYear()}-${padNumber(exported.getUTCMonth() + 1)}-${padNumber(exported.getUTCDate())}`;
  const total = safeCards.length;
  const chunks = [];
  for (let i = 0; i < total; i += PDF_CARDS_PER_PAGE) chunks.push({ start: i, items: safeCards.slice(i, i + PDF_CARDS_PER_PAGE) });
  const totalSheets = total === 0 ? 1 : chunks.length * 2;

  const renderSheet = (side, chunk, sidePageIndex) => {
    const sheetNo = side === "front" ? sidePageIndex + 1 : chunks.length + sidePageIndex + 1;
    const startNo = chunk ? chunk.start + 1 : 0;
    const endNo = chunk ? chunk.start + chunk.items.length : 0;
    const cardsHtml = chunk
      ? chunk.items
          .map((card) => {
            const tags = card.tags.length ? `<span class="card-tags">${escapeHtml(card.tags.join(" · "))}</span>` : "";
            const body = side === "back" ? escapeHtml(card.backText || "(no back text)").replace(/\n/g, "<br>") : escapeHtml(card.frontText).replace(/\n/g, "<br>");
            return `<article class="cut-card ${side}">
  <div class="card-head"><span class="card-label">Card ${padNumber(card.number)} · ${side === "back" ? "Back" : "Front"}</span>${tags}</div>
  <div class="card-body">${body}</div>
</article>`;
          })
          .join("\n")
      : `<div class="empty-sheet"><h2>No review cards to print yet</h2><p>Add or import notes in Flashcard Studio, then export this printable sheet again.</p></div>`;

    return `<section class="sheet">
  <header class="sheet-head">
    <div><span class="eyebrow">ForgeDesk / Flashcard Studio</span><h1>${escapeHtml(safeDeck)}</h1></div>
    <div class="sheet-meta"><strong>${side === "back" ? "BACK SIDES" : "FRONT SIDES"}</strong><span>${total === 0 ? "Empty deck" : `Cards ${padNumber(startNo)}–${padNumber(endNo)} of ${padNumber(total)}`} · ${exportDate}</span></div>
  </header>
  <div class="cut-grid">${cardsHtml}</div>
  <footer class="sheet-foot"><span>Cut along dashed lines. Fronts print first; matching backs follow in the same card order.</span><span>Sheet ${sheetNo} of ${totalSheets}</span></footer>
</section>`;
  };

  let sheetsHtml = "";
  if (total === 0) {
    sheetsHtml = renderSheet("front", null, 0);
  } else {
    chunks.forEach((chunk, idx) => {
      sheetsHtml += renderSheet("front", chunk, idx) + "\n";
    });
    chunks.forEach((chunk, idx) => {
      sheetsHtml += renderSheet("back", chunk, idx) + "\n";
    });
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(safeDeck)} — Printable Flashcards</title>
<style>
  :root { color-scheme: light; --ink: #111114; --muted: #52525b; --line: #d4d4d8; --cut: #52525b; --accent: #1d4ed8; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { background: #e4e4e7; color: var(--ink); font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .print-bar { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding: 12px 20px; background: #111114; color: #fff; }
  .print-bar strong { display: block; font-size: 14px; letter-spacing: -0.01em; }
  .print-bar span { display: block; font-size: 12px; color: #d4d4d8; }
  .print-bar button { height: 36px; padding: 0 16px; border: 0; border-radius: 8px; background: #fff; color: #111114; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .sheets { display: flex; flex-direction: column; align-items: center; gap: 22px; padding: 22px 12px 36px; }
  .sheet { width: 210mm; min-height: 297mm; padding: 11mm 11mm 9mm; background: #fff; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14); display: flex; flex-direction: column; }
  .sheet-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; padding-bottom: 3mm; border-bottom: 0.6mm solid var(--accent); margin-bottom: 4mm; }
  .eyebrow { display: block; font-family: "JetBrains Mono", Consolas, monospace; font-size: 7.5pt; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); margin-bottom: 1mm; }
  .sheet-head h1 { margin: 0; font-size: 15pt; line-height: 1.15; letter-spacing: -0.02em; }
  .sheet-meta { text-align: right; }
  .sheet-meta strong { display: block; font-size: 8.5pt; letter-spacing: 0.06em; color: var(--accent); }
  .sheet-meta span { display: block; font-size: 7.5pt; color: var(--muted); margin-top: 0.8mm; }
  .cut-grid { flex: 1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(4, minmax(0, 1fr)); gap: 3mm; min-height: 250mm; }
  .cut-card { position: relative; display: flex; flex-direction: column; min-height: 0; padding: 8mm 5.5mm 4.5mm; border: 0.5mm dashed var(--cut); border-radius: 2.4mm; background: #fff; overflow: hidden; break-inside: avoid; }
  .card-head { position: absolute; top: 2.6mm; left: 5.5mm; right: 5.5mm; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-family: "JetBrains Mono", Consolas, monospace; font-size: 6.6pt; letter-spacing: 0.04em; color: var(--muted); text-transform: uppercase; }
  .cut-card.back .card-label { color: var(--accent); }
  .card-tags { max-width: 52%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-transform: none; letter-spacing: 0; }
  .card-body { flex: 1; display: flex; align-items: center; justify-content: center; text-align: center; overflow-wrap: anywhere; word-break: break-word; }
  .cut-card.front .card-body { font-size: 12.5pt; font-weight: 700; line-height: 1.38; letter-spacing: -0.015em; }
  .cut-card.back .card-body { font-size: 10pt; font-weight: 500; line-height: 1.48; color: #27272a; }
  .sheet-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 2.6mm; margin-top: 3mm; border-top: 0.3mm solid var(--line); font-size: 7.2pt; color: var(--muted); }
  .empty-sheet { grid-column: 1 / -1; grid-row: 1 / -1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 20mm; }
  .empty-sheet h2 { margin: 0 0 3mm; font-size: 18pt; letter-spacing: -0.02em; }
  .empty-sheet p { margin: 0; font-size: 10pt; color: var(--muted); max-width: 100mm; }
  @page { size: A4 portrait; margin: 0; }
  @media print {
    body { background: #fff; }
    .no-print { display: none !important; }
    .sheets { display: block; padding: 0; }
    .sheet { width: 210mm; height: 297mm; min-height: 0; margin: 0; padding: 11mm 11mm 9mm; box-shadow: none; break-after: page; page-break-after: always; overflow: hidden; }
    .sheet:last-child { break-after: auto; page-break-after: auto; }
    .cut-grid { min-height: 0; height: 252mm; }
  }
</style>
</head>
<body>
<div class="print-bar no-print">
  <div><strong>Printable Flashcards · ${escapeHtml(safeDeck)}</strong><span>${total} card${total === 1 ? "" : "s"} · ${totalSheets} A4 sheet${totalSheets === 1 ? "" : "s"} · fronts first, then matching backs</span></div>
  <button type="button" id="printBtn">Print / Save as PDF</button>
</div>
<main class="sheets">
${sheetsHtml}
</main>
<script>
  (function () {
    var btn = document.getElementById("printBtn");
    if (btn) btn.addEventListener("click", function () { window.print(); });
  })();
</script>
</body>
</html>
`;
}

/* ==================== Sample decks ==================== */

function sNote(id, front, back, tags) {
  return { id, front, back, tags };
}

const SAMPLE_DEFS = {
  "cell-biology": {
    name: "Cell Biology",
    description: "Cloze-rich organelle, membrane, junction, and cell-cycle review.",
    notes: [
      sNote("cell-01", "The {{c1::mitochondrion::organelle}} is the main site of {{c2::ATP synthesis via oxidative phosphorylation}}.", "Mitochondria have a double membrane; the inner membrane folds into cristae to increase surface area.", ["cell-biology", "organelles"]),
      sNote("cell-02", "Ribosomes are composed of {{c1::rRNA and proteins}} and catalyse {{c2::peptide bond formation}} during translation.", "Ribosomes are not membrane-bound; they exist free in the cytosol or bound to the rough endoplasmic reticulum.", ["cell-biology", "translation"]),
      sNote("cell-03", "The {{c1::nucleolus}} is the site of {{c2::rRNA transcription and ribosome subunit assembly}}.", "It is a dense, non-membrane-bound region inside the nucleus.", ["nucleus", "organelles"]),
      sNote("cell-04", "Lysosomes contain {{c1::hydrolytic enzymes}} that digest {{c2::macromolecules, worn-out organelles, and engulfed material}}.", "Their acidic lumen (about pH 4.5–5.0) is maintained by membrane proton pumps.", ["organelles", "digestion"]),
      sNote("cell-05", "The Golgi apparatus modifies proteins received from the {{c1::endoplasmic reticulum}} and packages them into {{c2::vesicles}}.", "The cis face receives transport vesicles; the trans face ships them onward.", ["organelles", "secretion"]),
      sNote("cell-06", "Tight junctions are formed mainly by {{c1::claudins and occludins}} and function to {{c2::seal the paracellular space}}.", "They create a selective barrier between neighbouring epithelial cells.", ["junctions", "epithelium"]),
      sNote("cell-07", "Desmosomes anchor adjacent cells by linking {{c1::cadherins}} to intracellular {{c2::intermediate filaments}} such as keratin.", "They provide mechanical strength in tissues exposed to stretching, such as skin and heart muscle.", ["junctions", "cytoskeleton"]),
      sNote("cell-08", "Gap junctions are channels built from {{c1::connexins}} that allow direct {{c2::cytoplasmic communication}} between neighbouring cells.", "Ions and small molecules can pass directly from one cytosol to the next.", ["junctions", "communication"]),
      sNote("cell-09", "What is the fundamental difference between prokaryotic and eukaryotic cells?", "Prokaryotic cells lack a membrane-bound nucleus and membrane-bound organelles; eukaryotic cells compartmentalize these structures.", ["cell-types"]),
      sNote("cell-10", "The cell membrane is a {{c1::phospholipid bilayer}} made of {{c2::amphipathic}} lipids arranged tail-to-tail.", "The hydrophilic heads face the aqueous solutions on both sides; the hydrophobic tails face inward.", ["membrane"]),
      sNote("cell-11", "In the fluid-mosaic model, membrane proteins can {{c1::diffuse laterally}} within the bilayer, while cholesterol modulates {{c2::membrane fluidity}}.", "Cholesterol buffers fluidity: it restrains movement at warm temperatures and prevents tight packing in the cold.", ["membrane"]),
      sNote("cell-12", "Facilitated diffusion moves solutes {{c1::down their concentration gradient}} through {{c2::channel or carrier proteins}} without ATP input.", "It is passive transport, so no metabolic energy is spent by the cell.", ["transport"]),
      sNote("cell-13", "The sodium-potassium pump exports {{c1::3 Na+ ions}} and imports {{c2::2 K+ ions}} per ATP hydrolysed.", "Both ions move against their electrochemical gradients, making the pump electrogenic.", ["transport", "pumps"]),
      sNote("cell-14", "During prophase of mitosis, chromatin condenses into visible {{c1::chromosomes}}, and the {{c2::nuclear envelope}} begins to break down.", "The mitotic spindle starts to assemble from microtubules outside the nucleus.", ["cell-cycle", "mitosis"]),
      sNote("cell-15", "Cytokinesis in animal cells proceeds by a contractile ring of {{c1::actin and myosin}} forming a {{c2::cleavage furrow}}.", "Plant cells instead build a cell plate from Golgi-derived vesicles.", ["cell-cycle", "cytokinesis"]),
      sNote("cell-16", "What is apoptosis and how does it differ from necrosis?", "Apoptosis is programmed, ATP-dependent cell death with intact membranes and no inflammation; necrosis is uncontrolled lysis that triggers inflammation.", ["cell-death"]),
    ],
  },
  "spanish-essentials": {
    name: "Spanish Essentials",
    description: "High-frequency greetings, core verbs, and everyday grammar patterns.",
    notes: [
      sNote("es-01", "How do you say “hello” in Spanish?", "Hola.", ["greetings", "a1"]),
      sNote("es-02", "«Buenos días» means {{c1::good morning}}.", "Use it until around midday; «buenas tardes» covers the afternoon and early evening.", ["greetings", "a1"]),
      sNote("es-03", "«I am well, thank you» in Spanish is {{c1::Estoy bien, gracias}}.", "A natural follow-up is «¿Y tú?» (and you?).", ["phrases", "a1"]),
      sNote("es-04", "Conjugate «ser» in the present tense for yo, tú, él/ella, nosotros, vosotros, ellos/ellas.", "soy, eres, es, somos, sois, son.", ["grammar", "verbs"]),
      sNote("es-05", "Conjugate «ir» in the present tense for yo, tú, él/ella, nosotros, vosotros, ellos/ellas.", "voy, vas, va, vamos, vais, van.", ["grammar", "verbs"]),
      sNote("es-06", "The Spanish word for «book» is {{c1::el libro}}, and «library» is {{c2::la biblioteca}}.", "Notice that «biblioteca» is not a false friend for a bookshop; «librería» means bookshop.", ["vocabulary", "a1"]),
      sNote("es-07", "To ask «What time is it?» in Spanish, say {{c1::¿Qué hora es?}}.", "Reply with «Es la una» for one o'clock and «Son las dos» for two o'clock.", ["phrases", "time"]),
      sNote("es-08", "When is «por» generally used versus «para»?", "«Por» expresses cause, duration, exchange, and movement through; «para» expresses purpose, destination, deadline, and recipient.", ["grammar", "prepositions"]),
      sNote("es-09", "The preterite stem of «tener» for «yo» is {{c1::tuv-}}, giving {{c2::tuve}}.", "Other irregular preterite stems include «estuv-», «pud-», and «pus-».", ["grammar", "preterite"]),
      sNote("es-10", "«Me gusta el café» means {{c1::I like coffee}}; grammatically, the coffee is the {{c2::subject}} of the sentence.", "The person is expressed by an indirect object pronoun such as «me», «te», or «le».", ["grammar", "gustar"]),
      sNote("es-11", "What is the difference between «estar» and «ser»?", "«Ser» describes identity, origin, and inherent traits; «estar» describes states, locations, and temporary conditions.", ["grammar", "verbs"]),
      sNote("es-12", "The plural of «el lápiz» is {{c1::los lápices}}.", "A final «z» changes to «c» before adding «-es».", ["nouns", "plural"]),
      sNote("es-13", "«Ayer» means {{c1::yesterday}}, while «mañana» can mean {{c2::tomorrow or morning}}.", "«Pasado mañana» means the day after tomorrow.", ["time", "vocabulary"]),
      sNote("es-14", "Translate: «Nos vemos a las ocho.»", "See you at eight.", ["phrases", "a1"]),
      sNote("es-15", "The present subjunctive ending for «hablar» in the «yo» form is {{c1::hable}}.", "Regular -ar verbs use -e endings in the present subjunctive: hable, hables, hable, hablemos, habléis, hablen.", ["grammar", "subjunctive"]),
      sNote("es-16", "«Hay» comes from the verb {{c1::haber}} and means {{c2::there is / there are}}.", "Use «hay» for both singular and plural when asking what exists or is present.", ["grammar", "verbs"]),
    ],
  },
  "javascript-runtime": {
    name: "JavaScript Runtime",
    description: "Event loop, closures, promises, prototypes, and language quirks.",
    notes: [
      sNote("js-01", "What is the difference between the call stack and the task queue?", "The call stack executes synchronous frames one at a time; the task queue holds macrotasks that wait until the stack is empty before running.", ["event-loop", "runtime"]),
      sNote("js-02", "The event loop moves callbacks from the {{c1::macrotask queue}} only after the {{c2::call stack}} is empty.", "Rendering can happen between macrotasks when the browser decides a frame is due.", ["event-loop", "runtime"]),
      sNote("js-03", "Promise callbacks run as {{c1::microtasks}}, which are drained {{c2::after each macrotask and before the next render}}.", "A microtask that queues more microtasks keeps the current drain going until the queue is empty.", ["promises", "microtasks"]),
      sNote("js-04", "What does «let» do differently from «var» with respect to scope?", "«Let» is block-scoped and creates a temporal dead zone until initialization; «var» is function-scoped and hoisted as undefined.", ["language", "scope"]),
      sNote("js-05", "A closure keeps a reference to its {{c1::lexical environment}} even after the outer function has {{c2::returned}}.", "Closures capture bindings, not snapshots, so later mutations of a captured variable are visible.", ["closures", "scope"]),
      sNote("js-06", "In JavaScript, «this» inside a regular function depends on the {{c1::call site}}, while an arrow function inherits «this» from its {{c2::enclosing lexical scope}}.", "Arrow functions cannot be used as constructors because they do not have their own «this» binding.", ["this", "functions"]),
      sNote("js-07", "What is the prototype chain used for?", "Property lookup: if an object lacks a property, JavaScript searches its prototype, then that prototype's prototype, until null.", ["objects", "prototypes"]),
      sNote("js-08", "«typeof null» returns {{c1::\"object\"}} because of a historical {{c2::implementation quirk}} in the language.", "Use «value === null» for an exact null check.", ["types", "quirks"]),
      sNote("js-09", "What does «Object.freeze» prevent?", "It prevents adding, removing, or reassigning own properties and makes them non-configurable; nested objects are not frozen automatically.", ["objects", "immutability"]),
      sNote("js-10", "A module loaded with «import» is evaluated {{c1::once}} and its exports are {{c2::live bindings}}.", "Importing the same module from several files shares one module instance.", ["modules"]),
      sNote("js-11", "The three states of a Promise are {{c1::pending}}, {{c2::fulfilled}}, and {{c3::rejected}}.", "A Promise settles only once; later calls to resolve or reject are ignored.", ["promises"]),
      sNote("js-12", "Why does «[10, 9, 1].sort()» return «[1, 10, 9]»?", "Default sort converts elements to strings and compares UTF-16 code units, so «10» comes before «9» unless a comparator is supplied.", ["arrays", "quirks"]),
      sNote("js-13", "An async function always returns a {{c1::Promise}}, and «await» pauses only the {{c2::async function}}, not the whole thread.", "Code after an «await» resumes as a microtask when the awaited value settles.", ["async", "promises"]),
      sNote("js-14", "In a browser, a timer callback is scheduled through the {{c1::Web APIs}} and then queued for the {{c2::event loop}}.", "The delay is a minimum wait, not a guarantee, because the callback still waits for an empty call stack.", ["event-loop", "browser"]),
      sNote("js-15", "The «queueMicrotask» API enqueues a callback on the {{c1::microtask queue}} without creating a new {{c2::Promise}}.", "Microtasks run before the next macrotask and before the browser paints.", ["microtasks", "async"]),
      sNote("js-16", "What is the temporal dead zone?", "The period between entering a block scope and the initialization of a «let» or «const» binding, during which accessing it throws a ReferenceError.", ["language", "scope"]),
    ],
  },
};

export const SAMPLE_DECK_IDS = Object.keys(SAMPLE_DEFS);

export const SAMPLE_DECKS = SAMPLE_DECK_IDS.map((id) => ({
  id,
  name: SAMPLE_DEFS[id].name,
  description: SAMPLE_DEFS[id].description,
  noteCount: SAMPLE_DEFS[id].notes.length,
}));

export function createSampleDeck(sampleId = "cell-biology", now = new Date()) {
  const def = SAMPLE_DEFS[sampleId] || SAMPLE_DEFS["cell-biology"];
  const actualId = SAMPLE_DEFS[sampleId] ? sampleId : "cell-biology";
  const nowDate = toValidDate(now);
  const nowIso = nowDate.toISOString();
  const notes = def.notes.map((n, idx) => normalizeNote({ ...n, tags: [...n.tags], createdAt: nowIso, updatedAt: nowIso }, idx, nowDate));
  const reviewCards = syncCardsForNotes(notes, [], nowDate);
  return {
    id: `sample-${actualId}`,
    name: def.name,
    sampleId: actualId,
    dailyNewLimit: DEFAULT_DAILY_NEW_LIMIT,
    notes,
    reviewCards,
    reviewLog: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
