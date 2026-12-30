// Browser UI controller for ForgeDesk Flashcard, Cloze & Spaced-Repetition Study Studio.
// All user-supplied text is escaped before insertion into HTML.

import {
  createUndoStack,
  initSlidingTabs,
  bindDropzone,
  escapeHtml,
  showToast,
  copyText,
  downloadBlob,
  initSpotlight,
} from "/assets/shell.js";
import { icon } from "/assets/icons.js";
import {
  GRADE_META,
  SAMPLE_DECKS,
  SAMPLE_DECK_IDS,
  STORE_SCHEMA,
  PDF_CARDS_PER_PAGE,
  createEmptyDeck,
  createSampleDeck,
  cloneDeck,
  normalizeNote,
  normalizeTags,
  normalizeDailyNewLimit,
  syncCardsForNotes,
  parseCloze,
  getCardFace,
  reviewCard,
  predictIntervals,
  buildQueue,
  countNewStudiedToday,
  buildForecast,
  computeStats,
  isDue,
  formatDueLabel,
  stateLabel,
  makeId,
  parseImportText,
  validateDeckBackup,
  serializeDeckBackup,
  notesToCsv,
  buildPrintableCards,
  buildFlashcardsPdfBytes,
  buildPrintableHtml,
  getPdfPageCount,
} from "./tool.js";

const STORE_KEY = "fd_flashcard_studio_v1";
const DEFAULT_SAMPLE_ID = "cell-biology";
const MAX_LIBRARY_RENDER = 200;
const PANEL_IDS = { study: "panel-study", cards: "panel-cards", io: "panel-io", progress: "panel-progress" };

const $ = (id) => document.getElementById(id);

let deck;
let settings = { shuffle: false };
let undoStack;
let tabsApi = null;
let activeTab = "study";
let session;
let editingNoteId = null;
let libraryFilters = { query: "", tag: "", state: "all" };
let importPreview = null;
let saveWarned = false;

/* ==================== Persistence ==================== */

function loadStore() {
  const fallback = (notice) => ({ deck: createSampleDeck(DEFAULT_SAMPLE_ID), settings: { shuffle: false }, notice });
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return fallback(null);
    const parsed = JSON.parse(raw);
    if (parsed && parsed.deck && typeof parsed.deck === "object") {
      const checked = validateDeckBackup({ schema: "forgedesk-flashcard-studio/v1", deck: parsed.deck }, new Date());
      if (checked.ok && checked.kind === "deck") {
        return {
          deck: checked.deck,
          settings: { shuffle: Boolean(parsed.settings && parsed.settings.shuffle) },
          notice: checked.warnings && checked.warnings.length ? "Saved deck restored with minor cleanup." : null,
        };
      }
    }
    return fallback("Saved deck could not be read — loaded the Cell Biology sample.");
  } catch {
    return fallback("Saved deck could not be read — loaded the Cell Biology sample.");
  }
}

function saveStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ schema: STORE_SCHEMA, deck, settings }));
    const t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    $("saveStatus").textContent = `Saved locally · ${t}`;
    return true;
  } catch {
    $("saveStatus").textContent = "Storage unavailable — export a backup";
    if (!saveWarned) {
      saveWarned = true;
      showToast("Browser storage is full or unavailable — your latest changes are not being saved", "warn", { duration: 4500 });
    }
    return false;
  }
}

function applyDeck(nextDeck, { history = true, resetSession = true, toast = null, toastType = "ok" } = {}) {
  deck = nextDeck;
  if (history) undoStack.push(deck);
  saveStore();
  if (resetSession) startSession({ silent: true });
  renderAll();
  if (toast) showToast(toast, toastType);
}

function restoreDeck(previous, message = "Restored previous deck") {
  applyDeck(cloneDeck(previous), { history: true, resetSession: true, toast: message, toastType: "info" });
}

function updateUndoButtons() {
  const undo = $("btnUndo");
  const redo = $("btnRedo");
  if (undo) undo.disabled = !undoStack.canUndo();
  if (redo) redo.disabled = !undoStack.canRedo();
}

function doUndo() {
  const previous = undoStack.undo();
  if (!previous) {
    showToast("Nothing to undo", "info", { duration: 1500 });
    return;
  }
  deck = previous;
  saveStore();
  startSession({ silent: true });
  renderAll();
  showToast("Undid last change", "info", { duration: 1600 });
}

function doRedo() {
  const next = undoStack.redo();
  if (!next) {
    showToast("Nothing to redo", "info", { duration: 1500 });
    return;
  }
  deck = next;
  saveStore();
  startSession({ silent: true });
  renderAll();
  showToast("Redid change", "info", { duration: 1600 });
}

/* ==================== Session state ==================== */

function createSessionState() {
  return {
    queueIds: [],
    index: 0,
    revealed: false,
    paused: false,
    started: false,
    completed: false,
    graded: 0,
    correct: 0,
    again: 0,
    startedAt: null,
    completedAt: null,
    lastGrade: null,
    emptyReason: null,
  };
}

function buildCurrentQueue(now = new Date()) {
  return buildQueue(deck.reviewCards, now, {
    dailyNewLimit: deck.dailyNewLimit,
    newStudiedToday: countNewStudiedToday(deck.reviewLog, now),
    shuffle: settings.shuffle,
  });
}

function startSession({ silent = false } = {}) {
  const now = new Date();
  const queue = buildCurrentQueue(now);
  const newStudiedToday = countNewStudiedToday(deck.reviewLog, now);
  session = createSessionState();
  session.queueIds = queue.map((card) => card.id);
  session.started = queue.length > 0;
  session.startedAt = now.toISOString();
  if (!queue.length) {
    const hasNew = deck.reviewCards.some((card) => card.state === "new");
    const remainingNew = Math.max(0, deck.dailyNewLimit - newStudiedToday);
    if (!deck.reviewCards.length) session.emptyReason = "empty-deck";
    else if (hasNew && remainingNew <= 0) session.emptyReason = "new-limit";
    else session.emptyReason = "caught-up";
  }
  if (!silent) renderStudy();
}

function getCurrentCard() {
  const id = session.queueIds[session.index];
  if (!id) return null;
  return deck.reviewCards.find((card) => card.id === id) || null;
}

function getCurrentNote(card) {
  if (!card) return null;
  return deck.notes.find((note) => note.id === card.noteId) || null;
}

function handleGrade(grade) {
  if (!session.started || session.completed || session.paused || !session.revealed) return;
  const card = getCurrentCard();
  const note = getCurrentNote(card);
  if (!card || !note) {
    startSession({ silent: true });
    renderAll();
    return;
  }
  const now = new Date();
  const updated = reviewCard(card, grade, now);
  const nextCards = deck.reviewCards.map((item) => (item.id === card.id ? updated : item));
  const logEntry = {
    id: makeId("rev"),
    cardId: card.id,
    noteId: card.noteId,
    grade,
    fromState: card.state,
    reviewedAt: now.toISOString(),
    intervalAfter: updated.interval,
    easeAfter: updated.ease,
  };
  const nextDeck = {
    ...deck,
    reviewCards: nextCards,
    reviewLog: [...deck.reviewLog, logEntry],
    updatedAt: now.toISOString(),
  };

  session.graded += 1;
  if (grade >= 3) session.correct += 1;
  if (grade === 1) session.again += 1;
  session.lastGrade = grade;
  session.index += 1;
  session.revealed = false;
  if (session.index >= session.queueIds.length) {
    session.completed = true;
    session.completedAt = now.toISOString();
    session.paused = false;
  }
  applyDeck(nextDeck, { history: true, resetSession: false });
  if (session.completed) {
    showToast(`Session complete · ${session.graded} card${session.graded === 1 ? "" : "s"} reviewed`, "ok", { duration: 2600 });
  }
}

function toggleReveal(force) {
  if (!session.started || session.completed || session.paused) return;
  const card = getCurrentCard();
  if (!card) return;
  session.revealed = typeof force === "boolean" ? force : !session.revealed;
  renderStudy();
  const cardEl = $("studyCard");
  if (cardEl) cardEl.focus({ preventScroll: true });
}

function handlePauseResume() {
  if (!session.started || session.completed) return;
  session.paused = !session.paused;
  if (session.paused) session.revealed = false;
  renderStudy();
  showToast(session.paused ? "Session paused — card hidden" : "Session resumed", "info", { duration: 1600 });
}

function handleEndSession() {
  if (!session.started) return;
  session.completed = true;
  session.completedAt = new Date().toISOString();
  session.paused = false;
  session.revealed = false;
  renderStudy();
  showToast(session.graded ? `Session ended · ${session.graded} reviewed` : "Session ended", "info", { duration: 1900 });
}

function handleRestartSession() {
  startSession({ silent: true });
  renderStudy();
  if (session.started) showToast("Started a fresh session", "info", { duration: 1800 });
  else showToast("No cards are queued right now", "info", { duration: 2000 });
}

/* ==================== Formatting helpers ==================== */

function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function statePillClass(state) {
  if (state === "new") return "fc-pill fc-pill-accent";
  if (state === "learning") return "fc-pill fc-pill-warning";
  if (state === "review") return "fc-pill fc-pill-success";
  if (state === "relearning") return "fc-pill fc-pill-danger";
  return "fc-pill";
}

function safeFilename(name) {
  const base = String(name || "flashcards")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return base || "flashcards";
}

function truncateText(text, max) {
  const s = String(text ?? "");
  return s.length > max ? s.slice(0, Math.max(1, max - 1)) + "…" : s;
}

/* ==================== Rendering: shell pieces ==================== */

function renderSamplePills() {
  const wrap = $("samplePills");
  if (!wrap) return;
  wrap.innerHTML = SAMPLE_DECKS.map((sample) => {
    const active = deck.sampleId === sample.id;
    return `<button type="button" class="fc-sample-pill${active ? " is-active" : ""}" data-sample-id="${escapeHtml(sample.id)}" title="Load ${escapeHtml(sample.name)} sample · ${sample.noteCount} notes" aria-pressed="${active ? "true" : "false"}">${escapeHtml(sample.name)}</button>`;
  }).join("");
  const reset = $("btnResetSample");
  if (reset) reset.disabled = !deck.sampleId;
}

function renderTabsMeta() {
  const now = new Date();
  const newStudiedToday = countNewStudiedToday(deck.reviewLog, now);
  const queued = buildQueue(deck.reviewCards, now, {
    dailyNewLimit: deck.dailyNewLimit,
    newStudiedToday,
  }).length;
  const studyCount = $("tabStudyCount");
  const cardsCount = $("tabCardsCount");
  const meta = $("tabbarMeta");
  if (studyCount) studyCount.textContent = String(queued);
  if (cardsCount) cardsCount.textContent = String(deck.notes.length);
  if (meta) meta.textContent = `${queued} queued now · ${deck.reviewCards.length} review card${deck.reviewCards.length === 1 ? "" : "s"}`;
}

function updateLimitExplain(limit, now = new Date()) {
  const studied = countNewStudiedToday(deck.reviewLog, now);
  const remaining = Math.max(0, limit - studied);
  const explain = $("limitExplain");
  if (explain) {
    explain.innerHTML = `New cards are admitted only after due reviews. Today you have studied <strong>${studied}</strong> new card${studied === 1 ? "" : "s"}, leaving <strong>${remaining}</strong> new slot${remaining === 1 ? "" : "s"} at a limit of ${limit}.`;
  }
}

/* ==================== Rendering: study ==================== */

function emptyStudyHtml(now) {
  if (session.emptyReason === "empty-deck") {
    return `<div class="fc-state-card" data-state="empty-deck">
      <span class="fc-state-icon">${icon("cards", "fd-icon-lg")}</span>
      <h3>Your deck is empty</h3>
      <p>Add your first note in Cards &amp; Notes, import a CSV or JSON backup, or load a sample deck to explore multi-index cloze scheduling.</p>
      <div class="fc-state-actions">
        <button type="button" class="fd-btn fd-btn-primary" data-action="cards">${icon("plus", "fd-icon-sm")} Add a note</button>
        <button type="button" class="fd-btn" data-sample="cell-biology">Load Cell Biology sample</button>
      </div>
    </div>`;
  }
  if (session.emptyReason === "new-limit") {
    const studied = countNewStudiedToday(deck.reviewLog, now);
    const limitCopy = deck.dailyNewLimit === 0
      ? "The daily new-card limit is currently 0, so only due reviews would be queued."
      : `You have introduced ${studied} of ${deck.dailyNewLimit} new cards today, and no reviews are due right now.`;
    return `<div class="fc-state-card" data-state="new-limit">
      <span class="fc-state-icon">${icon("clock", "fd-icon-lg")}</span>
      <h3>Daily new-card limit reached</h3>
      <p>${escapeHtml(limitCopy)} Raise the daily limit in Progress or come back tomorrow — your existing schedule is saved.</p>
      <div class="fc-state-actions">
        <button type="button" class="fd-btn fd-btn-primary" data-action="progress">Adjust daily limit</button>
        <button type="button" class="fd-btn" data-action="restart">Restart session</button>
      </div>
    </div>`;
  }
  const nextDue = deck.reviewCards
    .filter((card) => card.state !== "new" && card.due)
    .map((card) => new Date(card.due).getTime())
    .filter((ms) => Number.isFinite(ms) && ms > now.getTime())
    .sort((a, b) => a - b)[0];
  const nextCopy = nextDue
    ? ` The next scheduled review is ${formatDueLabel({ state: "review", due: new Date(nextDue).toISOString() }, now).toLowerCase()}.`
    : "";
  return `<div class="fc-state-card" data-state="caught-up">
    <span class="fc-state-icon">${icon("check", "fd-icon-lg")}</span>
    <h3>All caught up</h3>
    <p>No cards are due right now and no new cards are waiting in today’s allowance.${escapeHtml(nextCopy)}</p>
    <div class="fc-state-actions">
      <button type="button" class="fd-btn fd-btn-primary" data-action="cards">${icon("plus", "fd-icon-sm")} Add more notes</button>
      <button type="button" class="fd-btn" data-action="progress">Open progress</button>
    </div>
  </div>`;
}

function completedStudyHtml() {
  const acc = session.graded ? Math.round((session.correct / session.graded) * 100) : 0;
  const started = session.startedAt ? new Date(session.startedAt).getTime() : 0;
  const ended = session.completedAt ? new Date(session.completedAt).getTime() : started;
  const elapsed = started && ended ? Math.max(0, Math.round((ended - started) / 1000)) : 0;
  return `<div class="fc-state-card" data-state="completed">
    <span class="fc-state-icon">${icon("check", "fd-icon-lg")}</span>
    <h3>${session.graded ? "Session complete" : "Session ended"}</h3>
    <p>${session.graded
      ? `You reviewed ${session.graded} card${session.graded === 1 ? "" : "s"} with ${acc}% recall (Good + Easy). The next reviews are already scheduled.`
      : "No cards were graded in this session, so your deck and schedule are unchanged."}</p>
    <div class="fc-summary-grid">
      <div><span>Reviewed</span><strong>${session.graded}</strong></div>
      <div><span>Recalled</span><strong>${session.correct}</strong></div>
      <div><span>Again</span><strong>${session.again}</strong></div>
      <div><span>Accuracy</span><strong>${session.graded ? `${acc}%` : "—"}</strong></div>
    </div>
    <p class="fc-small" style="margin-top:2px">Time on task: ${escapeHtml(formatDuration(elapsed))}</p>
    <div class="fc-state-actions">
      <button type="button" class="fd-btn fd-btn-primary" data-action="restart">${icon("rotateCw", "fd-icon-sm")} Start new session</button>
      <button type="button" class="fd-btn" data-action="progress">View progress</button>
      <button type="button" class="fd-btn" data-action="cards">Open cards</button>
    </div>
  </div>`;
}

function pausedStudyHtml() {
  return `<div class="fc-state-card" data-state="paused">
    <span class="fc-state-icon">${icon("pause", "fd-icon-lg")}</span>
    <h3>Session paused</h3>
    <p>The card is hidden so you can step away without spoiling the answer. Resume whenever you are ready.</p>
    <div class="fc-state-actions">
      <button type="button" class="fd-btn fd-btn-primary" data-action="resume">${icon("play", "fd-icon-sm")} Resume session</button>
      <button type="button" class="fd-btn" data-action="end">End session</button>
    </div>
  </div>`;
}

function renderForecastSvg(forecast) {
  const W = 520;
  const H = 210;
  const left = 22;
  const right = 18;
  const top = 28;
  const bottom = 44;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const baseY = top + plotH;
  const max = Math.max(1, ...forecast.map((b) => b.count));
  const total = forecast.reduce((sum, b) => sum + b.count, 0);
  const aria = `7-day review forecast: ${forecast.map((b) => `${b.label} ${b.count} due`).join(", ")}.`;

  const grid = [0, 0.5, 1].map((f) => {
    const y = baseY - f * plotH;
    return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${W - right}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1" ${f === 0 ? "" : 'stroke-dasharray="3 4"'} />`;
  }).join("");

  const bars = forecast.map((b, i) => {
    const colW = plotW / forecast.length;
    const barW = Math.min(36, colW * 0.5);
    const x = left + i * colW + (colW - barW) / 2;
    const h = b.count > 0 ? Math.max(5, (b.count / max) * plotH) : 2;
    const y = baseY - h;
    const fill = b.isToday ? "var(--accent-solid)" : b.count > 0 ? "var(--accent)" : "var(--border-strong)";
    const opacity = !b.isToday && b.count > 0 ? "0.72" : "1";
    const title = `${b.label} (${b.shortDate}): ${b.count} due${b.overdue ? `, including ${b.overdue} overdue` : ""}`;
    const countFill = b.count > 0 ? "var(--text)" : "var(--text-muted)";
    return `<g>
      <title>${escapeHtml(title)}</title>
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="${fill}" opacity="${opacity}" />
      <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${countFill}">${b.count}</text>
      <text x="${(x + barW / 2).toFixed(1)}" y="${(baseY + 17).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="${b.isToday ? "700" : "500"}" fill="${b.isToday ? "var(--accent)" : "var(--text-secondary)"}">${escapeHtml(b.label)}</text>
      <text x="${(x + barW / 2).toFixed(1)}" y="${(baseY + 31).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="var(--text-muted)">${escapeHtml(b.shortDate)}</text>
    </g>`;
  }).join("");

  const empty = total === 0
    ? `<text x="${(W / 2).toFixed(1)}" y="${(top + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="12" fill="var(--text-muted)">No scheduled reviews in the next 7 days</text>`
    : "";

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(aria)}">${grid}${bars}${empty}</svg>`;
}

function renderMiniForecast(forecast) {
  const wrap = $("studyForecastMini");
  const peak = $("studyForecastPeak");
  if (!wrap) return;
  const max = Math.max(1, ...forecast.map((b) => b.count));
  const total = forecast.reduce((sum, b) => sum + b.count, 0);
  if (peak) peak.textContent = total === 0 ? "Clear week" : `Peak ${max}/day`;
  wrap.innerHTML = forecast.map((b) => {
    const pct = b.count > 0 ? Math.max(8, Math.round((b.count / max) * 100)) : 0;
    const label = b.isToday ? "Today" : b.weekday;
    const title = `${b.label}: ${b.count} due${b.overdue ? ` (${b.overdue} overdue)` : ""}`;
    return `<div class="fc-mini-col${b.isToday ? " is-today" : ""}" title="${escapeHtml(title)}">
      <div class="fc-mini-track"><div class="fc-mini-bar" style="height:${pct}%"></div></div>
      <span class="fc-mini-lbl">${escapeHtml(label)}</span>
    </div>`;
  }).join("");
}

function renderStudy() {
  const now = new Date();
  const stats = computeStats(deck.notes, deck.reviewCards, deck.reviewLog, now);
  const forecast = buildForecast(deck.reviewCards, now, 7);
  const total = session.queueIds.length;
  const done = Math.min(session.index, total);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const fill = $("sessionProgressFill");
  const bar = $("sessionProgressBar");
  const label = $("sessionProgressLabel");
  if (fill) fill.style.width = `${pct}%`;
  if (bar) bar.setAttribute("aria-valuenow", String(pct));
  if (label) label.textContent = total > 0 ? `${done} / ${total} reviewed` : "No cards queued";

  const heading = $("studyHeading");
  if (heading) {
    heading.textContent = session.paused
      ? "Session paused"
      : session.completed
        ? "Session complete"
        : session.started
          ? `Card ${Math.min(done + 1, total)} of ${total}`
          : "Ready when you are";
  }
  const deckPill = $("studyDeckPill");
  if (deckPill) deckPill.textContent = deck.name;
  const shufflePill = $("studyShufflePill");
  if (shufflePill) shufflePill.textContent = settings.shuffle ? "Shuffled within groups" : "Overdue first, then new";

  const reviewedEl = $("sessReviewed");
  const againEl = $("sessAgain");
  const accEl = $("sessAccuracy");
  const leftEl = $("sessLeft");
  if (reviewedEl) reviewedEl.textContent = String(session.graded);
  if (againEl) againEl.textContent = String(session.again);
  if (accEl) accEl.textContent = session.graded ? `${Math.round((session.correct / session.graded) * 100)}%` : "—";
  if (leftEl) leftEl.textContent = String(Math.max(0, total - done));

  const pauseBtn = $("btnPauseResume");
  if (pauseBtn) {
    pauseBtn.disabled = !session.started || session.completed;
    pauseBtn.textContent = session.paused ? "Resume" : "Pause";
  }
  const restartBtn = $("btnRestartSession");
  if (restartBtn) restartBtn.disabled = deck.reviewCards.length === 0;
  const endBtn = $("btnEndSession");
  if (endBtn) endBtn.disabled = !session.started || session.completed;
  const shuffleToggle = $("shuffleToggle");
  if (shuffleToggle) shuffleToggle.checked = Boolean(settings.shuffle);
  const limitInput = $("dailyNewLimitInput");
  if (limitInput) limitInput.value = String(deck.dailyNewLimit);

  const stage = $("studyStage");
  const controls = $("studyControls");
  if (!stage || !controls) return;

  if (session.paused && session.started && !session.completed) {
    stage.innerHTML = pausedStudyHtml();
    controls.innerHTML = "";
  } else if (session.completed) {
    stage.innerHTML = completedStudyHtml();
    controls.innerHTML = "";
  } else if (!session.started) {
    stage.innerHTML = emptyStudyHtml(now);
    controls.innerHTML = "";
  } else {
    const card = getCurrentCard();
    const note = getCurrentNote(card);
    if (!card || !note) {
      startSession({ silent: true });
      renderStudy();
      return;
    }
    const face = getCardFace(note, card);
    const revealed = session.revealed;
    const cardNo = String(done + 1).padStart(2, "0");
    const totalNo = String(total).padStart(2, "0");
    const tagsHtml = note.tags.length
      ? `<span class="fc-card-tags">${note.tags.slice(0, 5).map((tag) => `<span class="fc-tag">${escapeHtml(tag)}</span>`).join("")}</span>`
      : "";
    const clozeBadge = face.isCloze
      ? `<span class="fc-pill">Cloze c${face.activeIndex}</span>`
      : `<span class="fc-pill">Basic card</span>`;
    const stateBadge = `<span class="${statePillClass(card.state)}">${escapeHtml(stateLabel(card.state))}</span>`;
    const dueText = formatDueLabel(card, now);
    const aria = revealed
      ? "Flashcard answer revealed. Click or press Space to hide the answer."
      : "Flashcard front. Click or press Space to reveal the answer.";
    const frontLabel = face.isCloze ? `FRONT · CLOZE c${face.activeIndex}` : "FRONT · QUESTION";

    stage.innerHTML = `<button type="button" class="fc-flashcard${revealed ? " is-revealed" : ""}" id="studyCard" aria-label="${escapeHtml(aria)}" aria-expanded="${revealed ? "true" : "false"}">
      <span class="fc-card-top">
        <span class="fc-card-index">CARD ${cardNo} / ${totalNo}</span>
        <span class="fc-card-badges">${stateBadge}${clozeBadge}</span>
      </span>
      ${tagsHtml}
      <span class="fc-card-face fc-card-front">
        <span class="fc-face-label">${escapeHtml(frontLabel)}</span>
        <span class="fc-card-content">${face.frontHtml}</span>
        ${revealed ? "" : `<span class="fc-reveal-cue">Click the card or press Space to reveal</span>`}
      </span>
      ${revealed
        ? `<span class="fc-card-divider" aria-hidden="true"></span>
           <span class="fc-card-face fc-card-back">
             <span class="fc-face-label">BACK · ANSWER REVEALED</span>
             <span class="fc-card-content">${face.backHtml}</span>
           </span>`
        : ""}
    </button>`;

    const predictions = predictIntervals(card, now);
    const byGrade = new Map(predictions.map((p) => [p.grade, p]));
    const gradeButtons = GRADE_META.map((meta) => {
      const pred = byGrade.get(meta.grade);
      const daysLabel = pred.interval === 1 ? "1 day" : `${pred.interval} days`;
      return `<button type="button" class="fc-grade-btn fc-grade-${meta.id}" data-grade="${meta.grade}" ${revealed ? "" : "disabled"} aria-label="${escapeHtml(meta.label)}: predicted next interval ${escapeHtml(pred.intervalLabel)}. ${escapeHtml(meta.hint)}">
        <span class="fc-grade-top"><kbd class="fd-kbd">${meta.grade}</kbd><strong>${escapeHtml(meta.label)}</strong><span class="fc-grade-interval" title="Predicted next interval: ${escapeHtml(daysLabel)}">${escapeHtml(pred.intervalLabel)}</span></span>
        <span class="fc-grade-sub">${escapeHtml(meta.hint)}</span>
      </button>`;
    }).join("");

    controls.innerHTML = `<button type="button" class="fd-btn fd-btn-primary fc-show-btn" id="btnShowAnswer">
        <span class="fc-show-btn-main">${icon("eye", "fd-icon-sm")} ${revealed ? "Hide answer" : "Show answer"}</span>
        <kbd class="fd-kbd">Space</kbd>
      </button>
      <div class="fc-grade-grid" role="group" aria-label="Grade your recall after revealing the answer">${gradeButtons}</div>`;
  }

  const mini = $("studyMiniStats");
  if (mini) {
    const retention = stats.retention === null ? "—" : `${stats.retentionPct.toFixed(1)}%`;
    mini.innerHTML = `
      <div class="fc-mini-stat"><span>Due today</span><strong>${stats.dueToday}</strong></div>
      <div class="fc-mini-stat"><span>New cards</span><strong>${stats.new}</strong></div>
      <div class="fc-mini-stat"><span>Mature</span><strong>${stats.mature}</strong></div>
      <div class="fc-mini-stat"><span>Retention</span><strong>${escapeHtml(retention)}</strong></div>`;
  }
  renderMiniForecast(forecast);
}

/* ==================== Rendering: note editor & preview ==================== */

function renderEditorPreview() {
  const frontEl = $("noteFront");
  const backEl = $("noteBack");
  const tagsEl = $("noteTags");
  if (!frontEl || !backEl || !tagsEl) return;
  const front = frontEl.value;
  const back = backEl.value;
  const tags = normalizeTags(tagsEl.value);
  const parsed = parseCloze(front);
  const parsedBack = parseCloze(back);
  const count = parsed.indices.length || 1;
  const pill = $("previewCountPill");
  if (pill) pill.textContent = `${count} review card${count === 1 ? "" : "s"}`;

  const status = $("editorStatus");
  const preview = $("editorPreview");
  if (!status || !preview) return;

  const errors = [];
  parsed.errors.forEach((e) => errors.push(e.message));
  parsedBack.errors.forEach((e) => errors.push(`Back cloze syntax: ${e.message}`));

  if (!front.trim() && !back.trim()) {
    status.className = "fd-status fd-mt-12";
    status.textContent = "Type a front and back, or use cloze syntax like {{c1::answer}} to generate cards.";
  } else if (!front.trim()) {
    status.className = "fd-status warn fd-mt-12";
    status.textContent = "Add front text before saving this note.";
  } else if (errors.length) {
    status.className = "fd-status err fd-mt-12";
    status.textContent = errors[0];
  } else if (!parsed.indices.length && !back.trim()) {
    status.className = "fd-status warn fd-mt-12";
    status.textContent = "Add a back answer, or wrap key terms in {{c1::...}} cloze syntax.";
  } else if (parsed.indices.length) {
    status.className = "fd-status ok fd-mt-12";
    status.textContent = `Valid cloze note · ${parsed.indices.length} review card${parsed.indices.length === 1 ? "" : "s"} generated (${parsed.indices.map((i) => `c${i}`).join(", ")}).`;
  } else {
    status.className = "fd-status ok fd-mt-12";
    status.textContent = "Valid basic note · 1 review card generated.";
  }

  if (!front.trim()) {
    preview.innerHTML = `<div class="fc-preview-empty">Start typing a front to preview the generated card. Each distinct cloze index becomes a separate review card.</div>`;
    return;
  }

  const active = parsed.indices[0] ?? 0;
  const pseudoNote = { id: "preview", front, back, tags };
  const pseudoCard = { noteId: "preview", clozeIndex: active };
  const face = getCardFace(pseudoNote, pseudoCard);
  const tagsHtml = tags.length
    ? `<div class="fc-preview-tags">${tags.map((tag) => `<span class="fc-tag">${escapeHtml(tag)}</span>`).join("")}</div>`
    : "";
  const multiNote = parsed.indices.length > 1
    ? `<div class="fc-small-note" style="margin-top:8px">Showing c${active} of ${parsed.indices.length} generated cards. Other indices (${parsed.indices.filter((i) => i !== active).map((i) => `c${i}`).join(", ")}) appear as answers on this card.</div>`
    : "";
  preview.innerHTML = `<div class="fc-preview-card">
      <span class="fc-preview-label">Front · ${parsed.indices.length ? `cloze c${active}` : "basic card"}</span>
      <div class="fc-preview-front">${face.frontHtml}</div>
    </div>
    <div class="fc-preview-card">
      <span class="fc-preview-label">Back · revealed</span>
      <div class="fc-preview-back" style="border-top:0;padding-top:4px;margin-top:4px;color:var(--text)">${face.backHtml}</div>
      ${tagsHtml}
    </div>${multiNote}`;
}

function resetEditor() {
  editingNoteId = null;
  const form = $("noteForm");
  if (form) form.reset();
  const heading = $("editorHeading");
  if (heading) heading.textContent = "Add a note";
  const modePill = $("editorModePill");
  if (modePill) modePill.textContent = "New note";
  const save = $("btnSaveNote");
  if (save) save.textContent = "Add note";
  const cancel = $("btnCancelEdit");
  if (cancel) cancel.hidden = true;
  renderEditorPreview();
  renderLibrary();
}

function startEditNote(id) {
  const note = deck.notes.find((item) => item.id === id);
  if (!note) return;
  editingNoteId = id;
  $("noteFront").value = note.front;
  $("noteBack").value = note.back;
  $("noteTags").value = note.tags.join(", ");
  $("editorHeading").textContent = "Edit note";
  $("editorModePill").textContent = "Editing note";
  $("btnSaveNote").textContent = "Save changes";
  $("btnCancelEdit").hidden = false;
  switchTab("cards");
  renderEditorPreview();
  renderLibrary();
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const panel = document.querySelector(".fc-editor-panel");
  if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  $("noteFront").focus({ preventScroll: true });
}

function insertCloze(kind) {
  const ta = $("noteFront");
  if (!ta) return;
  const start = ta.selectionStart ?? ta.value.length;
  const end = ta.selectionEnd ?? start;
  const selected = ta.value.slice(start, end).trim().replaceAll("}}", "}").replaceAll("::", ":");
  const before = ta.value.slice(0, start);
  const after = ta.value.slice(end);
  const parsed = parseCloze(ta.value);
  const nextIdx = parsed.indices.length ? Math.max(...parsed.indices) + 1 : 1;
  let insertText;
  let selectStart;
  let selectEnd;
  if (kind === "hint") {
    const answer = selected || "answer";
    insertText = `{{c${nextIdx}::${answer}::hint}}`;
    const answerOffset = insertText.indexOf("::") + 2;
    if (selected) {
      selectStart = before.length + answerOffset;
      selectEnd = selectStart + answer.length;
    } else {
      selectStart = before.length + insertText.indexOf("hint");
      selectEnd = selectStart + 4;
    }
  } else {
    const answer = selected || "answer";
    insertText = `{{c${nextIdx}::${answer}}}`;
    const answerOffset = insertText.indexOf("::") + 2;
    selectStart = before.length + answerOffset;
    selectEnd = selectStart + answer.length;
  }
  ta.value = before + insertText + after;
  ta.focus();
  ta.setSelectionRange(selectStart, selectEnd);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

function editorError(message, focusEl) {
  const status = $("editorStatus");
  if (status) {
    status.className = "fd-status err fd-mt-12";
    status.textContent = message;
  }
  if (focusEl) focusEl.focus();
  showToast(message, "err", { duration: 3200 });
}

function handleSaveNote(event) {
  if (event) event.preventDefault();
  const front = $("noteFront").value.trim();
  const back = $("noteBack").value.trim();
  const tags = normalizeTags($("noteTags").value);
  if (!front) {
    editorError("Front text is required.", $("noteFront"));
    return;
  }
  const parsedFront = parseCloze(front);
  if (parsedFront.errors.length) {
    editorError(parsedFront.errors[0].message, $("noteFront"));
    return;
  }
  const parsedBack = parseCloze(back);
  if (parsedBack.errors.length) {
    editorError(`Back cloze syntax: ${parsedBack.errors[0].message}`, $("noteBack"));
    return;
  }
  if (!parsedFront.indices.length && !back) {
    editorError("Add a back answer, or wrap key terms in {{c1::...}} cloze syntax.", $("noteBack"));
    return;
  }

  const nowIso = new Date().toISOString();
  let nextNotes;
  let wasEditing = false;
  if (editingNoteId) {
    const existing = deck.notes.find((note) => note.id === editingNoteId);
    if (!existing) {
      resetEditor();
      return;
    }
    wasEditing = true;
    nextNotes = deck.notes.map((note) => (note.id === editingNoteId ? { ...note, front, back, tags, updatedAt: nowIso } : note));
  } else {
    const newNote = normalizeNote({ id: makeId("note"), front, back, tags, createdAt: nowIso, updatedAt: nowIso }, deck.notes.length);
    nextNotes = [...deck.notes, newNote];
  }

  const nextCards = syncCardsForNotes(nextNotes, deck.reviewCards);
  const nextDeck = { ...deck, notes: nextNotes, reviewCards: nextCards, updatedAt: nowIso };
  const cardCount = parsedFront.indices.length || 1;
  applyDeck(nextDeck, { history: true, resetSession: true });
  resetEditor();
  showToast(
    wasEditing
      ? `Note updated · ${cardCount} review card${cardCount === 1 ? "" : "s"} in sync`
      : `Added note · ${cardCount} review card${cardCount === 1 ? "" : "s"} generated`,
    "ok",
    { duration: 2200 }
  );
}

function handleDeleteNote(id) {
  const note = deck.notes.find((item) => item.id === id);
  if (!note) return;
  const previous = cloneDeck(deck);
  const nowIso = new Date().toISOString();
  const nextNotes = deck.notes.filter((item) => item.id !== id);
  const nextCards = deck.reviewCards.filter((card) => card.noteId !== id);
  const nextDeck = { ...deck, notes: nextNotes, reviewCards: nextCards, updatedAt: nowIso };
  if (editingNoteId === id) resetEditor();
  if (libraryFilters.tag && !nextNotes.some((item) => item.tags.includes(libraryFilters.tag))) libraryFilters.tag = "";
  applyDeck(nextDeck, { history: true, resetSession: true });
  showToast(`Deleted “${truncateText(note.front, 34)}”`, "info", {
    actionLabel: "Undo",
    onAction: () => restoreDeck(previous, "Restored deleted note"),
    duration: 6500,
  });
}

/* ==================== Rendering: library ==================== */

function clearLibraryFilters() {
  libraryFilters = { query: "", tag: "", state: "all" };
  const search = $("librarySearch");
  const state = $("libraryStateFilter");
  if (search) search.value = "";
  if (state) state.value = "all";
  renderLibrary();
}

function renderLibrary() {
  const list = $("noteList");
  const tagFilter = $("tagFilter");
  const countPill = $("libraryCountPill");
  if (!list || !tagFilter) return;
  const now = new Date();
  const tags = new Map();
  for (const note of deck.notes) {
    for (const tag of note.tags) tags.set(tag, (tags.get(tag) || 0) + 1);
  }
  if (libraryFilters.tag && !tags.has(libraryFilters.tag)) libraryFilters.tag = "";
  const sortedTags = [...tags.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  tagFilter.innerHTML = `<button type="button" class="fc-tag-chip${libraryFilters.tag === "" ? " is-active" : ""}" data-tag="" aria-pressed="${libraryFilters.tag === "" ? "true" : "false"}">All tags <span class="fc-tag-count">${deck.notes.length}</span></button>` +
    sortedTags.map(([tag, count]) => `<button type="button" class="fc-tag-chip${libraryFilters.tag === tag ? " is-active" : ""}" data-tag="${escapeHtml(tag)}" aria-pressed="${libraryFilters.tag === tag ? "true" : "false"}">#${escapeHtml(tag)} <span class="fc-tag-count">${count}</span></button>`).join("");

  const query = libraryFilters.query.trim().toLowerCase();
  const filtered = [];
  deck.notes.forEach((note, originalIndex) => {
    const cards = deck.reviewCards.filter((card) => card.noteId === note.id);
    const haystack = `${note.front} ${note.back} ${note.tags.join(" ")}`.toLowerCase();
    if (query && !haystack.includes(query)) return;
    if (libraryFilters.tag && !note.tags.includes(libraryFilters.tag)) return;
    if (libraryFilters.state !== "all") {
      const wanted = libraryFilters.state;
      const matches = wanted === "due" ? cards.some((card) => isDue(card, now)) : cards.some((card) => card.state === wanted);
      if (!matches) return;
    }
    filtered.push({ note, originalIndex, cards });
  });

  if (countPill) countPill.textContent = `${filtered.length}/${deck.notes.length} notes · ${deck.reviewCards.length} cards`;

  if (!deck.notes.length) {
    list.innerHTML = `<div class="fc-empty-list">
      <strong style="color:var(--text)">No notes in this deck yet</strong>
      <span>Write a note in the editor, import a CSV or JSON file, or load a sample deck to see cloze cards in action.</span>
      <div class="fc-state-actions">
        <button type="button" class="fd-btn fd-btn-sm fd-btn-primary" data-action="cards">Add a note</button>
        <button type="button" class="fd-btn fd-btn-sm" data-action="sample" data-sample="cell-biology">Load Cell Biology sample</button>
      </div>
    </div>`;
    return;
  }

  if (!filtered.length) {
    list.innerHTML = `<div class="fc-empty-list">
      <strong style="color:var(--text)">No notes match these filters</strong>
      <span>Try a different search term, tag, or card state.</span>
      <button type="button" class="fd-btn fd-btn-sm" data-action="clear-filters">Clear filters</button>
    </div>`;
    return;
  }

  const shown = filtered.slice(0, MAX_LIBRARY_RENDER);
  const html = shown.map(({ note, originalIndex, cards }) => {
    const editing = editingNoteId === note.id;
    const cardChips = cards.map((card) => {
      const clozeLabel = card.clozeIndex ? `c${card.clozeIndex}` : "basic";
      const title = `${clozeLabel}: ${stateLabel(card.state)}, ease ${Number(card.ease).toFixed(2)}, interval ${card.interval}d, lapses ${card.lapses}`;
      return `<span class="fc-card-chip state-${escapeHtml(card.state)}" title="${escapeHtml(title)}"><span class="fc-cloze-idx">${escapeHtml(clozeLabel)}</span><span class="fc-dot"></span>${escapeHtml(stateLabel(card.state))}</span>`;
    }).join("");
    const dueLabel = cards.map((card) => formatDueLabel(card, now)).find((text) => text !== "New · not scheduled") || "Not scheduled yet";
    const tagChips = note.tags.slice(0, 4).map((tag) => `<span class="fc-tag">#${escapeHtml(tag)}</span>`).join("") +
      (note.tags.length > 4 ? `<span class="fc-tag">+${note.tags.length - 4}</span>` : "");
    const backPreview = note.back || (parseCloze(note.front).indices.length ? "Cloze note · answers revealed on back" : "");
    return `<article class="fc-note-item${editing ? " is-editing" : ""}" data-note-id="${escapeHtml(note.id)}">
      <div class="fc-note-top">
        <span class="fc-note-num">${String(originalIndex + 1).padStart(2, "0")}</span>
        <div class="fc-note-text">
          <div class="fc-note-front">${escapeHtml(note.front)}</div>
          <div class="fc-note-back">${escapeHtml(backPreview)}</div>
        </div>
        <div class="fc-note-actions">
          <button type="button" class="fd-btn fd-btn-sm" data-action="edit" data-id="${escapeHtml(note.id)}" aria-label="Edit note ${originalIndex + 1}" title="Edit note">${icon("penTool", "fd-icon-sm")} <span class="fc-edit-label">Edit</span></button>
          <button type="button" class="fd-icon-btn fc-icon-btn-sm" data-action="delete" data-id="${escapeHtml(note.id)}" aria-label="Delete note ${originalIndex + 1}" title="Delete note">${icon("trash", "fd-icon-sm")}</button>
        </div>
      </div>
      <div class="fc-note-meta">
        ${tagChips}
        ${cardChips}
        <span class="fc-due-text">${escapeHtml(dueLabel)}</span>
      </div>
    </article>`;
  }).join("");
  const more = filtered.length > shown.length
    ? `<div class="fc-list-more">Showing first ${shown.length} of ${filtered.length} matching notes — refine the search or tag filter to narrow the list.</div>`
    : "";
  list.innerHTML = html + more;
}

/* ==================== Rendering: progress dashboard ==================== */

function renderProgress() {
  const now = new Date();
  const stats = computeStats(deck.notes, deck.reviewCards, deck.reviewLog, now);
  const forecast = buildForecast(deck.reviewCards, now, 7);
  const totalForecast = forecast.reduce((sum, bucket) => sum + bucket.count, 0);
  const kpiGrid = $("kpiGrid");
  if (!kpiGrid) return;

  const avgEase = stats.avgEase === null ? "—" : stats.avgEase.toFixed(2);
  const retention = stats.retention === null ? "—" : `${stats.retentionPct.toFixed(1)}%`;
  const kpis = [
    { label: "Total notes", value: stats.totalNotes, sub: "source notes in this deck" },
    { label: "Review cards", value: stats.totalCards, sub: "cloze indices + basic cards" },
    { label: "New", value: stats.new, sub: "not studied yet" },
    { label: "Due today", value: stats.dueToday, sub: "includes overdue reviews", accent: stats.dueToday > 0 },
    { label: "Learning", value: stats.learning, sub: "1–6 day steps" },
    { label: "Relearning", value: stats.relearning, sub: "recovering after a lapse" },
    { label: "Review", value: stats.review, sub: "graduated cards" },
    { label: "Mature", value: stats.mature, sub: "interval ≥ 21 days" },
    { label: "Average ease", value: avgEase, sub: "reviewed cards · floor 1.30" },
    { label: "Lapses", value: stats.lapses, sub: "Again presses across cards" },
    { label: "Retention", value: retention, sub: "Good + Easy ÷ all reviews", accent: stats.retention !== null && stats.retention >= 0.8 },
    { label: "Reviews logged", value: stats.totalReviews, sub: "all graded attempts" },
  ];
  kpiGrid.innerHTML = kpis.map((kpi) => `<div class="fc-kpi${kpi.accent ? " is-accent" : ""}">
      <div class="fc-kpi-label">${escapeHtml(kpi.label)}</div>
      <div class="fc-kpi-value">${escapeHtml(String(kpi.value))}</div>
      <div class="fc-kpi-sub">${escapeHtml(kpi.sub)}</div>
    </div>`).join("");

  const deckPill = $("progressDeckPill");
  if (deckPill) deckPill.textContent = `${deck.notes.length} note${deck.notes.length === 1 ? "" : "s"} · ${deck.reviewCards.length} card${deck.reviewCards.length === 1 ? "" : "s"}`;
  const forecastPill = $("forecastTotalPill");
  if (forecastPill) {
    forecastPill.textContent = `${totalForecast} due in 7d`;
    forecastPill.className = `fc-pill tabular${totalForecast > 0 ? " fc-pill-accent" : ""}`;
  }
  const forecastChart = $("forecastChart");
  if (forecastChart) forecastChart.innerHTML = renderForecastSvg(forecast);
  const forecastNote = $("forecastNote");
  if (forecastNote) {
    const overdue = forecast[0].overdue;
    forecastNote.textContent = overdue > 0
      ? `Overdue reviews are folded into Today (${overdue} overdue now). New cards have no due date; they enter the queue only when a daily new-card slot is free.`
      : "Each bar counts scheduled review, learning, and relearning cards due that day (UTC calendar days). New cards are unscheduled and enter the queue when a daily new-card slot is free.";
  }

  const retentionPill = $("retentionPill");
  if (retentionPill) {
    retentionPill.textContent = stats.retention === null ? "No reviews yet" : `${stats.retentionPct.toFixed(1)}% retention`;
    retentionPill.className = `fc-pill tabular${stats.retention === null ? "" : stats.retention >= 0.8 ? " fc-pill-success" : stats.retention < 0.6 ? " fc-pill-warning" : " fc-pill-accent"}`;
  }
  const gradeMix = $("gradeMix");
  if (gradeMix) {
    const labels = { 1: "Again", 2: "Hard", 3: "Good", 4: "Easy" };
    const colors = { 1: "var(--danger)", 2: "var(--warning)", 3: "var(--success)", 4: "var(--accent)" };
    gradeMix.innerHTML = [1, 2, 3, 4].map((grade) => {
      const count = stats.reviewsByGrade[grade];
      const pct = stats.totalReviews > 0 ? (count / stats.totalReviews) * 100 : 0;
      return `<div class="fc-grade-row">
        <span class="fc-grade-name"><span class="fc-grade-swatch" style="background:${colors[grade]}"></span>${labels[grade]}</span>
        <div class="fc-grade-bar-track"><div class="fc-grade-bar-fill" style="width:${pct.toFixed(1)}%;background:${colors[grade]}"></div></div>
        <span class="fc-grade-val">${count} · ${pct.toFixed(0)}%</span>
      </div>`;
    }).join("");
  }

  const limitPill = $("limitValuePill");
  if (limitPill) limitPill.textContent = `${deck.dailyNewLimit} / day`;
  const range = $("dailyNewLimitRange");
  if (range) range.value = String(deck.dailyNewLimit);
  updateLimitExplain(deck.dailyNewLimit, now);
  const facts = $("schedulerFacts");
  if (facts) {
    facts.innerHTML = `
      <div><span>Again</span><span>Interval → 1 day · ease −0.20 · lapses +1 · reps reset to 0</span></div>
      <div><span>Hard</span><span>Ease −0.15 · after graduation: interval × ease × 0.8</span></div>
      <div><span>Good</span><span>Ease held · after graduation: interval × ease</span></div>
      <div><span>Easy</span><span>Ease +0.15 · after graduation: interval × ease × 1.3</span></div>
      <div><span>Steps</span><span>First success 1 day · second success 6 days (3 for Easy) · ease floor 1.30</span></div>`;
  }
}

/* ==================== Rendering: import / export ==================== */

function renderImportExportSummary() {
  const printable = buildPrintableCards(deck.notes, deck.reviewCards);
  const n = printable.length;
  const frontPages = n === 0 ? 0 : Math.ceil(n / PDF_CARDS_PER_PAGE);
  const sheets = n === 0 ? 1 : frontPages * 2;
  const pages = getPdfPageCount(n);
  const set = (id, text) => {
    const el = $(id);
    if (el) el.textContent = text;
  };
  set("exportCardCountPill", `${n} card${n === 1 ? "" : "s"}`);
  set("pdfPageEstimate", n === 0 ? "1 page · empty notice" : `${pages} pages · ${frontPages} front + ${frontPages} back`);
  set("htmlSheetEstimate", `${sheets} A4 sheet${sheets === 1 ? "" : "s"}${n === 0 ? " · empty notice" : ""}`);
  set("csvRowEstimate", `${deck.notes.length} note${deck.notes.length === 1 ? "" : "s"}`);
  set("jsonBackupEstimate", `${deck.notes.length} notes · ${deck.reviewCards.length} cards · ${deck.reviewLog.length} reviews`);
  const note = $("exportSummaryNote");
  if (note) {
    note.textContent = `Exports include all ${n} generated review card${n === 1 ? "" : "s"}: cloze notes expand into one card per cloze index. The PDF prints front pages first, then matching back pages in the same order.`;
  }
  const empty = n === 0;
  ["btnExportPdf", "btnExportHtml", "btnOpenPrintView", "btnQuickPdf"].forEach((id) => {
    const el = $(id);
    if (el) el.disabled = empty;
  });
  const quick = $("btnQuickPdf");
  if (quick) quick.title = empty ? "Add cards before exporting a PDF" : "Download a printable A4 PDF of all review cards";
}

function renderImportPreview(res) {
  const result = $("importResult");
  const commit = $("btnCommitImport");
  if (!result || !commit) return;
  if (!res) {
    result.innerHTML = "";
    commit.disabled = true;
    commit.textContent = "Import cards";
    return;
  }

  const warnings = res.warnings && res.warnings.length
    ? `<ul class="fc-warning-list">${res.warnings.slice(0, 5).map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>`
    : "";

  if (!res.ok) {
    const errors = res.errors && res.errors.length ? res.errors : [{ message: "Import failed." }];
    result.innerHTML = `<div class="fd-status err">
      <span style="display:inline-flex;flex-shrink:0">${icon("alert", "fd-icon-sm")}</span>
      <div><strong>Could not import yet — fix these issues:</strong>
        <ul class="fc-error-list">${errors.slice(0, 8).map((e) => `<li>${escapeHtml(e.message)}</li>`).join("")}</ul>
        ${warnings}
      </div>
    </div>`;
    commit.disabled = true;
    commit.textContent = "Import cards";
    return;
  }

  const notes = res.notes || [];
  const mode = $("importMode") ? $("importMode").value : "append";
  let summary;
  if (res.format === "json" && res.kind === "deck") {
    summary = `Valid backup: “${res.deck.name}” · ${res.deck.notes.length} notes · ${res.deck.reviewCards.length} review cards · ${res.deck.reviewLog.length} logged reviews.`;
  } else if (res.format === "json") {
    summary = `Valid notes array: ${notes.length} note${notes.length === 1 ? "" : "s"}. Review cards will be generated fresh.`;
  } else {
    summary = `Parsed ${notes.length} note${notes.length === 1 ? "" : "s"} from ${String(res.format).toUpperCase()} · delimiter: ${res.delimiter === "\t" ? "tab" : "comma"} · ${res.headerDetected ? "header row detected" : "no header (front, back, tags)"}.`;
  }

  const rows = notes.slice(0, 8).map((note, idx) => {
    const cloze = parseCloze(note.front).indices;
    const tags = note.tags && note.tags.length
      ? note.tags.map((tag) => `<span class="fc-tag">#${escapeHtml(tag)}</span>`).join(" ")
      : `<span class="fd-muted">—</span>`;
    return `<tr>
      <td class="mono">${idx + 1}</td>
      <td>${escapeHtml(note.front)}</td>
      <td>${escapeHtml(note.back) || `<span class="fd-muted">Cloze back</span>`}</td>
      <td>${tags}</td>
      <td class="mono">${cloze.length ? cloze.map((i) => `c${i}`).join(", ") : "basic"}</td>
    </tr>`;
  }).join("");

  const table = notes.length
    ? `<div class="fd-table-wrap fc-preview-scroll">
        <table class="fd-table" aria-label="Import preview">
          <thead><tr><th style="width:34px">#</th><th>Front</th><th>Back</th><th style="width:120px">Tags</th><th style="width:72px">Cards</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${notes.length > 8 ? `<div class="fc-small-note" style="margin-top:6px">Showing first 8 of ${notes.length} notes.</div>` : ""}`
    : "";

  result.innerHTML = `<div class="fd-status ok">
      <span style="display:inline-flex;flex-shrink:0">${icon("check", "fd-icon-sm")}</span>
      <div><strong>${escapeHtml(summary)}</strong>${warnings}</div>
    </div>${table}`;

  const canRestoreEmpty = res.format === "json" && res.kind === "deck" && mode === "replace";
  const canCommit = notes.length > 0 || canRestoreEmpty;
  if (res.format === "json" && res.kind === "deck" && mode === "replace") {
    commit.textContent = notes.length ? `Restore backup · ${notes.length} notes` : "Restore empty deck";
  } else if (mode === "replace") {
    commit.textContent = `Replace with ${notes.length} note${notes.length === 1 ? "" : "s"}`;
  } else {
    commit.textContent = `Append ${notes.length} note${notes.length === 1 ? "" : "s"}`;
  }
  commit.disabled = !canCommit;
}

function runImportPreview() {
  const text = $("importText").value;
  const format = $("importFormat").value;
  const res = parseImportText(text, format);
  importPreview = res;
  renderImportPreview(res);
  return res;
}

function clearImportArea() {
  importPreview = null;
  const text = $("importText");
  if (text) text.value = "";
  const file = $("importFile");
  if (file) file.value = "";
  renderImportPreview(null);
}

async function handleImportFile(file) {
  if (!file) return;
  const ext = (String(file.name || "").split(".").pop() || "").toLowerCase();
  if (!["csv", "tsv", "txt", "json"].includes(ext)) {
    showToast("Unsupported file type — use .csv, .tsv, .txt, or .json", "err");
    return;
  }
  try {
    const text = await file.text();
    if (text.length > 2100000) {
      showToast("File is too large to import (2 MB maximum)", "err");
      return;
    }
    $("importText").value = text;
    if (ext === "json") $("importFormat").value = "json";
    else if (ext === "tsv") $("importFormat").value = "tsv";
    else if (ext === "csv") $("importFormat").value = "csv";
    else $("importFormat").value = "auto";
    const res = runImportPreview();
    showToast(res.ok ? `Loaded ${file.name} — review the preview, then import` : `Loaded ${file.name} — fix the reported issues`, res.ok ? "info" : "warn", { duration: 2800 });
  } catch {
    showToast("Could not read that file — try pasting its text instead", "err");
  }
}

function commitImport() {
  if (!importPreview || !importPreview.ok) return;
  const res = importPreview;
  const mode = $("importMode").value;
  const previous = cloneDeck(deck);
  const nowIso = new Date().toISOString();

  if (res.format === "json" && res.kind === "deck" && mode === "replace") {
    const nextDeck = cloneDeck(res.deck);
    nextDeck.updatedAt = nowIso;
    applyDeck(nextDeck, { history: true, resetSession: true });
    resetEditor();
    clearLibraryFilters();
    clearImportArea();
    showToast(`Restored backup “${nextDeck.name}” · ${nextDeck.notes.length} note${nextDeck.notes.length === 1 ? "" : "s"}`, "ok", {
      actionLabel: "Undo",
      onAction: () => restoreDeck(previous, "Restored previous deck"),
      duration: 6500,
    });
    return;
  }

  const incoming = res.notes || [];
  if (!incoming.length) {
    showToast("Nothing to import — this file has no notes", "warn");
    return;
  }
  const fresh = incoming.map((note, idx) =>
    normalizeNote(
      {
        id: makeId("note"),
        front: note.front,
        back: note.back,
        tags: note.tags,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      deck.notes.length + idx
    )
  );

  let nextDeck;
  if (mode === "replace") {
    const nextNotes = fresh;
    const nextCards = syncCardsForNotes(nextNotes, []);
    nextDeck = {
      ...deck,
      name: res.format === "json" && res.kind === "notes" ? "Imported Notes" : "Imported Deck",
      sampleId: null,
      notes: nextNotes,
      reviewCards: nextCards,
      reviewLog: [],
      updatedAt: nowIso,
    };
  } else {
    const nextNotes = [...deck.notes, ...fresh];
    const nextCards = syncCardsForNotes(nextNotes, deck.reviewCards);
    nextDeck = {
      ...deck,
      notes: nextNotes,
      reviewCards: nextCards,
      updatedAt: nowIso,
    };
  }

  applyDeck(nextDeck, { history: true, resetSession: true });
  resetEditor();
  clearLibraryFilters();
  clearImportArea();
  const verb = mode === "replace" ? "Replaced deck with" : "Added";
  showToast(`${verb} ${fresh.length} note${fresh.length === 1 ? "" : "s"}${mode === "replace" ? "" : " with fresh review cards"}`, "ok", {
    actionLabel: "Undo",
    onAction: () => restoreDeck(previous, "Restored previous deck"),
    duration: 6500,
  });
}

/* ==================== Export actions ==================== */

function currentPrintableCards() {
  return buildPrintableCards(deck.notes, deck.reviewCards);
}

function handleExportPdf() {
  const cards = currentPrintableCards();
  if (!cards.length) {
    showToast("Add at least one note before exporting a PDF", "warn");
    return;
  }
  const bytes = buildFlashcardsPdfBytes({ deckName: deck.name, cards, exportedAt: new Date() });
  const filename = `${safeFilename(deck.name)}-flashcards.pdf`;
  downloadBlob(filename, new Blob([bytes], { type: "application/pdf" }));
  showToast(`Downloaded ${filename} · ${cards.length} card${cards.length === 1 ? "" : "s"} · ${getPdfPageCount(cards.length)} pages`, "ok", { duration: 3200 });
}

function handleExportHtml() {
  const cards = currentPrintableCards();
  if (!cards.length) {
    showToast("Add at least one note before exporting printable HTML", "warn");
    return;
  }
  const html = buildPrintableHtml({ deckName: deck.name, cards, exportedAt: new Date() });
  const filename = `${safeFilename(deck.name)}-printable-flashcards.html`;
  downloadBlob(filename, new Blob([html], { type: "text/html;charset=utf-8" }));
  showToast(`Downloaded ${filename}`, "ok", { duration: 2400 });
}

function handleOpenPrintView() {
  const cards = currentPrintableCards();
  if (!cards.length) {
    showToast("Add at least one note before opening a print view", "warn");
    return;
  }
  const html = buildPrintableHtml({ deckName: deck.name, cards, exportedAt: new Date() });
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    URL.revokeObjectURL(url);
    showToast("Pop-up blocked — use Download HTML instead", "warn", { duration: 3000 });
    return;
  }
  showToast("Opened printable view in a new tab — use its Print button", "info", { duration: 2600 });
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function handleExportCsv() {
  const csv = notesToCsv(deck.notes);
  const filename = `${safeFilename(deck.name)}-notes.csv`;
  downloadBlob(filename, new Blob([csv], { type: "text/csv;charset=utf-8" }));
  showToast(`Downloaded ${filename} · ${deck.notes.length} note${deck.notes.length === 1 ? "" : "s"}`, "ok", { duration: 2400 });
}

function handleCopyCsv() {
  const csv = notesToCsv(deck.notes);
  copyText(csv, `Copied CSV for ${deck.notes.length} note${deck.notes.length === 1 ? "" : "s"}`);
}

function handleExportJson() {
  const json = serializeDeckBackup(deck, new Date());
  const filename = `${safeFilename(deck.name)}-backup.json`;
  downloadBlob(filename, new Blob([json], { type: "application/json;charset=utf-8" }));
  showToast(`Downloaded ${filename} · full deck backup`, "ok", { duration: 2400 });
}

/* ==================== Deck & sample actions ==================== */

function loadSampleDeck(sampleId) {
  const id = SAMPLE_DECK_IDS.includes(sampleId) ? sampleId : DEFAULT_SAMPLE_ID;
  const previous = cloneDeck(deck);
  const nextDeck = createSampleDeck(id);
  applyDeck(nextDeck, { history: true, resetSession: true });
  resetEditor();
  clearLibraryFilters();
  showToast(`Loaded “${nextDeck.name}” sample · ${nextDeck.notes.length} notes`, "ok", {
    actionLabel: "Undo",
    onAction: () => restoreDeck(previous, "Restored previous deck"),
    duration: 6000,
  });
}

function createNewEmptyDeck() {
  const previous = cloneDeck(deck);
  const nextDeck = createEmptyDeck("Untitled Deck");
  applyDeck(nextDeck, { history: true, resetSession: true });
  resetEditor();
  clearLibraryFilters();
  switchTab("cards");
  $("noteFront").focus();
  showToast("Created an empty deck — add your first note", "ok", {
    actionLabel: "Undo",
    onAction: () => restoreDeck(previous, "Restored previous deck"),
    duration: 6000,
  });
}

function commitDailyLimit(raw) {
  const value = normalizeDailyNewLimit(raw);
  const input = $("dailyNewLimitInput");
  const range = $("dailyNewLimitRange");
  if (input) input.value = String(value);
  if (range) range.value = String(value);
  if (value === deck.dailyNewLimit) {
    renderStudy();
    renderProgress();
    return;
  }
  const nextDeck = { ...deck, dailyNewLimit: value, updatedAt: new Date().toISOString() };
  applyDeck(nextDeck, { history: true, resetSession: true });
  showToast(`Daily new-card limit set to ${value}`, "ok", { duration: 1800 });
}

/* ==================== Tabs ==================== */

function setupTabs() {
  const tabbar = $("fcTabs");
  if (!tabbar) return;
  tabsApi = initSlidingTabs(tabbar, (tabId) => {
    if (!PANEL_IDS[tabId]) return;
    activeTab = tabId;
    Object.entries(PANEL_IDS).forEach(([id, panelId]) => {
      const panel = $(panelId);
      if (!panel) return;
      const on = id === tabId;
      panel.hidden = !on;
      if (on) {
        panel.classList.remove("fc-panel-swap");
        void panel.offsetWidth;
        panel.classList.add("fc-panel-swap");
      }
    });
    tabbar.querySelectorAll('[role="tab"]').forEach((tab) => {
      const selected = tab.dataset.tab === tabId;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.tabIndex = selected ? 0 : -1;
      tab.classList.toggle("is-active", selected);
    });
    if (tabId === "study") renderStudy();
    else if (tabId === "cards") renderLibrary();
    else if (tabId === "io") renderImportExportSummary();
    else if (tabId === "progress") renderProgress();
    requestAnimationFrame(() => tabsApi && tabsApi.refresh());
  });

  tabbar.addEventListener("keydown", (event) => {
    const tabs = [...tabbar.querySelectorAll('[role="tab"]')];
    const current = tabs.indexOf(document.activeElement);
    if (current === -1) return;
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const target = tabs[next];
    target.focus();
    tabsApi.activateById(target.dataset.tab);
  });
}

function switchTab(tabId) {
  if (!PANEL_IDS[tabId]) return;
  if (tabsApi) tabsApi.activateById(tabId);
  else activeTab = tabId;
}

/* ==================== Related fallback ==================== */

function renderRelatedFallback() {
  const slot = $("fd-related-slot");
  if (!slot || slot.children.length) return;
  const related = [
    { href: "/tools/study-timetable/", icon: "calendar", title: "Study & Focus Timetable", desc: "Paint a weekly study grid, run a Pomodoro timer, and export .ics or PDF." },
    { href: "/tools/csv-converter/", icon: "table", title: "CSV Studio", desc: "Clean, sort, dedupe, and convert CSV card exports." },
    { href: "/tools/markdown-studio/", icon: "fileText", title: "Markdown Resume & Docs", desc: "Turn revision notes into clean, printable documents." },
    { href: "/tools/json-formatter/", icon: "braces", title: "JSON / TS Studio", desc: "Inspect and validate exported deck backups." },
  ];
  slot.innerHTML = `<h2 style="font-size:17px;letter-spacing:-0.02em;margin:0 0 12px">Related Utilities</h2>
    <div class="fd-related-grid">${related.map((item) => `<a class="fd-related-card fd-spotlight" href="${item.href}">
      <div class="fd-row" style="gap:8px">
        <span class="fd-tool-icon-tile" style="width:28px;height:28px;border-radius:7px">${icon(item.icon, "fd-icon-sm")}</span>
        <strong style="font-size:14px">${escapeHtml(item.title)}</strong>
      </div>
      <p>${escapeHtml(item.desc)}</p>
    </a>`).join("")}</div>`;
  initSpotlight(slot);
}

/* ==================== Event binding ==================== */

function bindEvents() {
  const deckNameInput = $("deckNameInput");
  deckNameInput.addEventListener("input", () => {
    const value = deckNameInput.value.trim() || "Untitled Deck";
    $("studyDeckPill").textContent = value;
    $("progressDeckPill").textContent = `${deck.notes.length} note${deck.notes.length === 1 ? "" : "s"} · ${deck.reviewCards.length} card${deck.reviewCards.length === 1 ? "" : "s"}`;
  });
  deckNameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      deckNameInput.blur();
    }
  });
  deckNameInput.addEventListener("change", () => {
    const value = deckNameInput.value.trim().slice(0, 80) || "Untitled Deck";
    deckNameInput.value = value;
    if (value === deck.name) {
      $("studyDeckPill").textContent = value;
      return;
    }
    const nextDeck = { ...deck, name: value, updatedAt: new Date().toISOString() };
    applyDeck(nextDeck, { history: true, resetSession: false, toast: `Renamed deck to “${value}”`, toastType: "info" });
  });

  $("samplePills").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-sample-id]");
    if (btn) loadSampleDeck(btn.dataset.sampleId);
  });
  $("btnResetSample").addEventListener("click", () => {
    if (deck.sampleId) loadSampleDeck(deck.sampleId);
    else showToast("This is a custom deck — choose a sample above to start fresh", "info", { duration: 2200 });
  });
  $("btnNewDeck").addEventListener("click", createNewEmptyDeck);
  $("btnUndo").addEventListener("click", doUndo);
  $("btnRedo").addEventListener("click", doRedo);

  $("btnStudyNow").addEventListener("click", () => {
    if (!session.started || session.completed) startSession({ silent: true });
    else if (session.paused) session.paused = false;
    switchTab("study");
    renderStudy();
  });
  $("btnQuickPdf").addEventListener("click", handleExportPdf);

  $("btnPauseResume").addEventListener("click", handlePauseResume);
  $("btnRestartSession").addEventListener("click", handleRestartSession);
  $("btnEndSession").addEventListener("click", handleEndSession);
  $("btnOpenProgress").addEventListener("click", () => switchTab("progress"));
  $("shuffleToggle").addEventListener("change", (event) => {
    settings.shuffle = Boolean(event.target.checked);
    saveStore();
    startSession({ silent: true });
    renderAll();
    showToast(settings.shuffle ? "Shuffle on — due reviews still come before new cards" : "Shuffle off — earliest overdue first", "info", { duration: 2200 });
  });
  $("dailyNewLimitInput").addEventListener("change", (event) => commitDailyLimit(event.target.value));
  $("dailyNewLimitRange").addEventListener("input", (event) => {
    const value = normalizeDailyNewLimit(event.target.value);
    $("dailyNewLimitInput").value = String(value);
    $("limitValuePill").textContent = `${value} / day`;
    updateLimitExplain(value, new Date());
  });
  $("dailyNewLimitRange").addEventListener("change", (event) => commitDailyLimit(event.target.value));

  $("studyStage").addEventListener("click", (event) => {
    const actionBtn = event.target.closest("[data-action]");
    if (actionBtn) {
      const action = actionBtn.dataset.action;
      if (action === "restart") handleRestartSession();
      else if (action === "resume") handlePauseResume();
      else if (action === "end") handleEndSession();
      else if (action === "progress") switchTab("progress");
      else if (action === "cards") {
        switchTab("cards");
        $("noteFront").focus();
      }
      return;
    }
    const sampleBtn = event.target.closest("[data-sample]");
    if (sampleBtn) {
      loadSampleDeck(sampleBtn.dataset.sample);
      return;
    }
    if (event.target.closest("#studyCard")) toggleReveal();
  });
  $("studyControls").addEventListener("click", (event) => {
    if (event.target.closest("#btnShowAnswer")) {
      toggleReveal();
      return;
    }
    const gradeBtn = event.target.closest("[data-grade]");
    if (gradeBtn && !gradeBtn.disabled) handleGrade(Number(gradeBtn.dataset.grade));
  });

  $("noteForm").addEventListener("submit", handleSaveNote);
  $("btnInsertCloze").addEventListener("click", () => insertCloze("cloze"));
  $("btnInsertHint").addEventListener("click", () => insertCloze("hint"));
  $("noteFront").addEventListener("input", renderEditorPreview);
  $("noteBack").addEventListener("input", renderEditorPreview);
  $("noteTags").addEventListener("input", renderEditorPreview);
  $("btnCancelEdit").addEventListener("click", resetEditor);
  $("btnClearEditor").addEventListener("click", resetEditor);

  $("librarySearch").addEventListener("input", (event) => {
    libraryFilters.query = event.target.value;
    renderLibrary();
  });
  $("libraryStateFilter").addEventListener("change", (event) => {
    libraryFilters.state = event.target.value;
    renderLibrary();
  });
  $("btnClearFilters").addEventListener("click", clearLibraryFilters);
  $("tagFilter").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-tag]");
    if (!btn) return;
    libraryFilters.tag = btn.dataset.tag;
    renderLibrary();
  });
  $("noteList").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === "edit") startEditNote(btn.dataset.id);
    else if (action === "delete") handleDeleteNote(btn.dataset.id);
    else if (action === "cards") {
      switchTab("cards");
      $("noteFront").focus();
    } else if (action === "clear-filters") clearLibraryFilters();
    else if (action === "sample") loadSampleDeck(btn.dataset.sample || DEFAULT_SAMPLE_ID);
  });

  $("btnParseImport").addEventListener("click", () => {
    const res = runImportPreview();
    if (!res.ok) showToast("Import preview found issues — see details below", "warn", { duration: 2400 });
    else showToast(`Preview ready · ${res.notes.length} note${res.notes.length === 1 ? "" : "s"}`, "ok", { duration: 1800 });
  });
  $("btnCommitImport").addEventListener("click", commitImport);
  $("btnClearImport").addEventListener("click", () => {
    clearImportArea();
    showToast("Cleared import area", "info", { duration: 1500 });
  });
  $("importFormat").addEventListener("change", () => {
    if ($("importText").value.trim()) runImportPreview();
    else renderImportPreview(null);
  });
  $("importMode").addEventListener("change", () => {
    if (importPreview) renderImportPreview(importPreview);
  });
  bindDropzone($("importDropzone"), (files) => handleImportFile(files[0]), { maxBytes: 2 * 1024 * 1024 });

  $("btnExportPdf").addEventListener("click", handleExportPdf);
  $("btnExportHtml").addEventListener("click", handleExportHtml);
  $("btnOpenPrintView").addEventListener("click", handleOpenPrintView);
  $("btnExportCsv").addEventListener("click", handleExportCsv);
  $("btnCopyCsv").addEventListener("click", handleCopyCsv);
  $("btnExportJson").addEventListener("click", handleExportJson);

  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const tag = (target && target.tagName ? target.tagName : "").toLowerCase();
    const isTyping = tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable);
    const mod = event.metaKey || event.ctrlKey;

    if (mod && event.key.toLowerCase() === "z" && !isTyping) {
      event.preventDefault();
      if (event.shiftKey) doRedo();
      else doUndo();
      return;
    }
    if (activeTab !== "study" || !session.started || session.paused || session.completed) return;
    if (mod || event.altKey || isTyping) return;

    const buttonLike = tag === "button" || tag === "a" || tag === "summary" || (target && target.closest && target.closest("button, a, summary"));
    if (event.key === " " || event.key === "Enter") {
      if (buttonLike) return;
      event.preventDefault();
      toggleReveal();
      return;
    }
    if (event.key === "1" || event.key === "2" || event.key === "3" || event.key === "4") {
      event.preventDefault();
      if (session.revealed) handleGrade(Number(event.key));
      else showToast("Reveal the answer before grading", "info", { duration: 1500 });
    }
  });
}

/* ==================== Initialization ==================== */

export function initFlashcardStudio({ shell } = {}) {
  const loaded = loadStore();
  deck = loaded.deck;
  settings = loaded.settings;
  undoStack = createUndoStack(deck, 80);
  session = createSessionState();

  $("studyNowIcon").innerHTML = icon("play", "fd-icon-sm");
  $("quickPdfIcon").innerHTML = icon("printer", "fd-icon-sm");
  $("btnUndo").innerHTML = `${icon("undo", "fd-icon-sm")} Undo`;
  $("btnRedo").innerHTML = `${icon("redo", "fd-icon-sm")} Redo`;
  $("dropIcon").innerHTML = icon("upload", "fd-icon-lg");
  $("exportIconPdf").innerHTML = icon("printer", "fd-icon-sm");
  $("exportIconHtml").innerHTML = icon("fileText", "fd-icon-sm");
  $("exportIconCsv").innerHTML = icon("table", "fd-icon-sm");
  $("exportIconJson").innerHTML = icon("download", "fd-icon-sm");

  setupTabs();
  bindEvents();
  startSession({ silent: true });
  renderAll();
  renderRelatedFallback();
  if (loaded.notice) showToast(loaded.notice, "warn", { duration: 4200 });
  return { getDeck: () => deck, getSession: () => session, shell };
}

function renderAll() {
  const deckNameInput = $("deckNameInput");
  if (deckNameInput && document.activeElement !== deckNameInput && deckNameInput.value !== deck.name) {
    deckNameInput.value = deck.name;
  }
  renderSamplePills();
  renderTabsMeta();
  renderStudy();
  renderLibrary();
  renderEditorPreview();
  renderImportExportSummary();
  renderProgress();
  updateUndoButtons();
}
