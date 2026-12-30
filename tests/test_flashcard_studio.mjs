import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  GRADE_META,
  DEFAULT_EASE,
  MIN_EASE,
  BACKUP_SCHEMA,
  PDF_CARDS_PER_PAGE,
  escapeHtml,
  normalizeTags,
  normalizeDailyNewLimit,
  createEmptyDeck,
  createSampleDeck,
  SAMPLE_DECKS,
  SAMPLE_DECK_IDS,
  cloneDeck,
  normalizeNote,
  normalizeReviewCard,
  makeReviewCard,
  generateCardsForNote,
  syncCardsForNotes,
  noteCardKeys,
  cardKey,
  getCardFace,
  parseCloze,
  clozeIndices,
  hasCloze,
  renderCloze,
  plainCloze,
  reviewCard,
  predictIntervals,
  isDue,
  isMature,
  buildQueue,
  countNewStudiedToday,
  buildForecast,
  computeStats,
  formatIntervalDays,
  formatDueLabel,
  parseDelimited,
  detectDelimiter,
  parseImportText,
  validateDeckBackup,
  serializeDeckBackup,
  notesToCsv,
  escapeCsvField,
  buildPrintableCards,
  buildFlashcardsPdfBytes,
  buildPrintableHtml,
  getPdfPageCount,
  toPdfAscii,
  wrapPdfText,
  startOfUtcDay,
  addUtcDays,
  toDateKey,
} from "../site/tools/flashcard-studio/tool.js";

const NOW = new Date("2026-03-10T12:00:00.000Z");
const LATER = new Date("2026-03-12T08:30:00.000Z");
const DAY_MS = 86400000;

function isoAt(dayOffset, base = NOW) {
  return addUtcDays(startOfUtcDay(base), dayOffset).toISOString();
}

function makeCard(id, overrides = {}) {
  return normalizeReviewCard(
    {
      id,
      noteId: "note-1",
      clozeIndex: 0,
      state: "new",
      interval: 0,
      ease: DEFAULT_EASE,
      reps: 0,
      lapses: 0,
      due: null,
      ...overrides,
    },
    0,
    NOW
  );
}

/* ==================== Utilities & escaping ==================== */

test("escapeHtml neutralises every HTML metacharacter and nullish input", () => {
  const out = escapeHtml(`<img src=x onerror="globalThis.__xss=1"> & 'quote'`);
  assert.equal(out, "&lt;img src=x onerror=&quot;globalThis.__xss=1&quot;&gt; &amp; &#39;quote&#39;");
  assert.ok(!out.includes("<"));
  assert.ok(!out.includes(">"));
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(42), "42");
});

test("normalizeTags trims, lowercases, strips leading hashes, deduplicates, and caps at 12", () => {
  assert.deepEqual(normalizeTags(" Cell Biology, #Exam-1; cell biology |  "), ["cell biology", "exam-1"]);
  assert.deepEqual(normalizeTags(["#A", "a", " b ; c ", "", null]), ["a", "b", "c"]);
  const many = Array.from({ length: 20 }, (_, i) => `tag-${i}`).join(",");
  assert.equal(normalizeTags(many).length, 12);
  assert.deepEqual(normalizeTags(null), []);
});

test("normalizeDailyNewLimit clamps, rounds, and falls back to 20", () => {
  assert.equal(normalizeDailyNewLimit(undefined), 20);
  assert.equal(normalizeDailyNewLimit("not-a-number"), 20);
  assert.equal(normalizeDailyNewLimit(-5), 0);
  assert.equal(normalizeDailyNewLimit(999), 200);
  assert.equal(normalizeDailyNewLimit("15"), 15);
  assert.equal(normalizeDailyNewLimit(12.6), 13);
  assert.equal(normalizeDailyNewLimit(0), 0);
});

test("date helpers normalise UTC days and format interval and due labels", () => {
  assert.equal(toDateKey(NOW), "2026-03-10");
  assert.equal(startOfUtcDay(NOW).toISOString(), "2026-03-10T00:00:00.000Z");
  assert.equal(addUtcDays(NOW, 1).toISOString(), "2026-03-11T00:00:00.000Z");
  assert.equal(addUtcDays("2026-12-31T23:59:59Z", 1).toISOString(), "2027-01-01T00:00:00.000Z");
  assert.equal(formatIntervalDays(0), "0d");
  assert.equal(formatIntervalDays(1), "1d");
  assert.equal(formatIntervalDays(29), "29d");
  assert.equal(formatIntervalDays(30), "1mo");
  assert.equal(formatIntervalDays(45), "1.5mo");
  assert.equal(formatIntervalDays(365), "1y");
  assert.equal(formatIntervalDays(540), "1.5y");
  assert.equal(formatDueLabel(makeCard("n"), NOW), "New · not scheduled");
  assert.equal(formatDueLabel(makeCard("r", { state: "review", interval: 5, due: isoAt(-2) }), NOW), "Overdue 2d");
  assert.equal(formatDueLabel(makeCard("r", { state: "review", interval: 5, due: isoAt(0) }), NOW), "Due today");
  assert.equal(formatDueLabel(makeCard("r", { state: "review", interval: 5, due: isoAt(1) }), NOW), "Due tomorrow");
  assert.equal(formatDueLabel(makeCard("r", { state: "review", interval: 5, due: isoAt(5) }), NOW), "Due in 5d");
  assert.equal(formatDueLabel({ state: "review", due: "not-a-date" }, NOW), "Unscheduled");
});

/* ==================== Cloze engine ==================== */

test("parseCloze extracts multiple indices, answers, hints, and surrounding text", () => {
  const parsed = parseCloze("The {{c1::mitochondrion::organelle}} makes {{c2::ATP}} and {{c1::more}}.");
  assert.deepEqual(parsed.indices, [1, 2]);
  assert.equal(parsed.hasCloze, true);
  assert.deepEqual(parsed.errors, []);
  const clozes = parsed.tokens.filter((t) => t.type === "cloze");
  assert.equal(clozes.length, 3);
  assert.equal(clozes[0].index, 1);
  assert.equal(clozes[0].answer, "mitochondrion");
  assert.equal(clozes[0].hint, "organelle");
  assert.equal(clozes[1].answer, "ATP");
  assert.equal(clozes[1].hint, "");
  assert.equal(clozes[2].answer, "more");
  assert.equal(parsed.tokens[0].text, "The ");
  assert.equal(parsed.tokens[parsed.tokens.length - 1].text, ".");
});

test("parseCloze sorts out-of-order indices and supports multi-digit indices", () => {
  const parsed = parseCloze("{{c10::ten}} {{c2::two}} {{c1::one}}");
  assert.deepEqual(parsed.indices, [1, 2, 10]);
  assert.deepEqual(clozeIndices("{{c10::ten}} {{c2::two}} {{c1::one}}"), [1, 2, 10]);
  assert.equal(hasCloze("no deletions here"), false);
  assert.equal(hasCloze("{{c1::yes}}"), true);
});

test("parseCloze reports empty answers, unclosed markers, and zero indices", () => {
  const empty = parseCloze("Before {{c1::}} after");
  assert.equal(empty.errors.length, 1);
  assert.equal(empty.errors[0].code, "empty-answer");
  assert.equal(empty.errors[0].index, 1);
  assert.deepEqual(empty.indices, []);

  const unclosed = parseCloze("The {{c1::answer is missing");
  assert.ok(unclosed.errors.some((e) => e.code === "unclosed"));
  assert.deepEqual(unclosed.indices, []);

  const zero = parseCloze("{{c0::not allowed}}");
  assert.ok(zero.errors.some((e) => e.code === "unclosed"));
  assert.deepEqual(zero.indices, []);

  const mixed = parseCloze("{{c1::ok}} {{c2::}}");
  assert.deepEqual(mixed.indices, [1]);
  assert.equal(mixed.errors[0].code, "empty-answer");
});

test("renderCloze front hides only the active index, shows other indices, and respects hints", () => {
  const text = "A {{c1::alpha::Greek first}} and {{c2::beta}} and <b>{{c1::gamma}}</b>";
  const front1 = renderCloze(text, 1, "front");
  assert.match(front1, /fc-cloze-blank/);
  assert.match(front1, /data-cloze="1"/);
  assert.match(front1, /Greek first/);
  assert.match(front1, /fc-cloze-answer is-other/);
  assert.match(front1, />beta</);
  assert.ok(!front1.includes(">alpha<"));
  assert.ok(!front1.includes(">gamma<"));
  assert.match(front1, /&lt;b&gt;/);
  assert.ok(!front1.includes("<b>"));

  const front2 = renderCloze(text, 2, "front");
  assert.match(front2, />alpha</);
  assert.match(front2, />gamma</);
  assert.ok(!front2.includes(">beta<"));
  assert.match(front2, /fc-cloze-blank/);
  assert.match(front2, /data-cloze="2"/);

  const back = renderCloze(text, 1, "back");
  assert.ok(!back.includes("fc-cloze-blank"));
  assert.match(back, />alpha</);
  assert.match(back, />gamma</);
  assert.match(back, />beta</);
});

test("renderCloze defaults to the first index and escapes all hostile text", () => {
  const text = "{{c1::<img src=x onerror=globalThis.__xss=1>}} {{c2::<script>globalThis.__xss=2</script>::<b>hint</b>}}";
  const front = renderCloze(text, undefined, "front");
  assert.ok(!front.includes("<img"));
  assert.ok(!front.includes("<script>"));
  assert.ok(!front.includes("<b>hint"));
  assert.ok(!front.includes("__xss=1"), "the hidden active answer must not leak into the front");
  assert.match(front, /&lt;script&gt;globalThis\.__xss=2&lt;\/script&gt;/);
  assert.ok(!front.includes("hint"));

  const front2 = renderCloze(text, 2, "front");
  assert.ok(!front2.includes("<b>hint"));
  assert.ok(!front2.includes("<script>"));
  assert.match(front2, /&lt;b&gt;hint&lt;\/b&gt;/);
  assert.match(front2, /&lt;img src=x onerror=globalThis\.__xss=1&gt;/);

  const back = renderCloze(text, 1, "back");
  assert.ok(!back.includes("<img"));
  assert.ok(!back.includes("<script>"));
  assert.match(back, /&lt;img src=x onerror=globalThis\.__xss=1&gt;/);
  assert.match(back, /&lt;script&gt;globalThis\.__xss=2&lt;\/script&gt;/);
});

test("plainCloze mirrors front and back behaviour for printable output", () => {
  const text = "A {{c1::alpha::first}} and {{c2::beta}}.";
  assert.equal(plainCloze(text, 1, "front"), "A [first] and beta.");
  assert.equal(plainCloze(text, 2, "front"), "A alpha and [____].");
  assert.equal(plainCloze("A {{c1::alpha}} and {{c2::beta}}.", 1, "back"), "A alpha and beta.");
  assert.equal(plainCloze("Plain text", 0, "front"), "Plain text");
});

/* ==================== Cards, faces & reconciliation ==================== */

test("getCardFace builds front/back HTML and plain text for cloze cards", () => {
  const note = { id: "n1", front: "{{c1::Alpha}} then {{c2::Beta}}", back: "Extra {{c1::note}}", tags: ["t"] };
  const face1 = getCardFace(note, { noteId: "n1", clozeIndex: 1 });
  assert.equal(face1.isCloze, true);
  assert.equal(face1.activeIndex, 1);
  assert.equal(face1.frontText, "[____] then Beta");
  assert.equal(face1.backText, "Alpha then Beta\n\nExtra note");
  assert.ok(!face1.frontHtml.includes(">Alpha<"));
  assert.match(face1.frontHtml, />Beta</);
  assert.match(face1.backHtml, />Alpha</);
  assert.match(face1.backHtml, /fc-card-back-note/);
  assert.match(face1.backHtml, /Extra/);

  const face2 = getCardFace(note, { noteId: "n1", clozeIndex: 2 });
  assert.equal(face2.frontText, "Alpha then [____]");
  assert.equal(face2.backText, "Alpha then Beta\n\nExtra note");

  const basic = getCardFace({ id: "n2", front: "Q?", back: "A!", tags: [] }, { noteId: "n2", clozeIndex: 0 });
  assert.equal(basic.isCloze, false);
  assert.equal(basic.frontText, "Q?");
  assert.equal(basic.backText, "Q?\n\nA!");
  assert.equal(basic.frontHtml, "Q?");
  assert.match(basic.backHtml, /^Q\?<span class="fc-card-back-note">A!<\/span>$/);
});

test("getCardFace falls back to the first cloze index when a card index is stale", () => {
  const note = { id: "n1", front: "{{c2::Two}} only", back: "", tags: [] };
  const face = getCardFace(note, { noteId: "n1", clozeIndex: 0 });
  assert.equal(face.activeIndex, 2);
  assert.equal(face.frontText, "[____] only");
});

test("noteCardKeys and generateCardsForNote create one card per cloze index or one basic card", () => {
  assert.deepEqual(noteCardKeys({ front: "{{c2::B}} {{c1::A}}" }), [1, 2]);
  assert.deepEqual(noteCardKeys({ front: "Plain question" }), [0]);
  const generated = generateCardsForNote({ id: "n1", front: "{{c2::B}} {{c1::A}}" }, NOW);
  assert.equal(generated.length, 2);
  assert.deepEqual(generated.map((c) => c.clozeIndex), [1, 2]);
  assert.equal(generated[0].id, "n1::c1");
  assert.equal(generated[1].id, "n1::c2");
  assert.equal(generated[0].state, "new");
  assert.equal(generated[0].ease, DEFAULT_EASE);
  assert.equal(generated[0].due, null);
  const basic = generateCardsForNote({ id: "n2", front: "Q" }, NOW);
  assert.equal(basic.length, 1);
  assert.equal(basic[0].id, "n2::basic");
  assert.equal(basic[0].clozeIndex, 0);
});

test("syncCardsForNotes preserves scheduling for surviving indices and creates/removes cards on edits", () => {
  const notesV1 = [
    { id: "n1", front: "{{c1::A}} {{c2::B}} {{c3::C}}", back: "", tags: [] },
    { id: "n2", front: "Basic Q", back: "Basic A", tags: [] },
  ];
  let cards = syncCardsForNotes(notesV1, [], NOW);
  assert.deepEqual(cards.map(cardKey), ["n1::1", "n1::2", "n1::3", "n2::0"]);
  cards[0] = { ...cards[0], state: "review", interval: 12, ease: 2.7, reps: 3, lapses: 1, due: isoAt(5), lastReviewed: NOW.toISOString() };
  cards[1] = { ...cards[1], state: "learning", interval: 1, ease: 2.3, reps: 0, lapses: 2, due: isoAt(1), lastReviewed: NOW.toISOString() };
  cards[3] = { ...cards[3], state: "review", interval: 25, ease: 2.5, reps: 4, lapses: 0, due: isoAt(20), lastReviewed: NOW.toISOString() };

  const notesV2 = [
    { id: "n1", front: "{{c1::A changed}} {{c2::B}} {{c4::D}}", back: "", tags: [] },
    { id: "n2", front: "Basic Q", back: "Basic A", tags: [] },
  ];
  const next = syncCardsForNotes(notesV2, cards, NOW);
  assert.deepEqual(next.map(cardKey), ["n1::1", "n1::2", "n1::4", "n2::0"]);
  const c1 = next.find((c) => cardKey(c) === "n1::1");
  assert.equal(c1.state, "review");
  assert.equal(c1.interval, 12);
  assert.equal(c1.ease, 2.7);
  assert.equal(c1.lapses, 1);
  assert.equal(c1.due, isoAt(5));
  assert.equal(next.find((c) => cardKey(c) === "n1::2").lapses, 2);
  const c4 = next.find((c) => cardKey(c) === "n1::4");
  assert.equal(c4.state, "new");
  assert.equal(c4.interval, 0);
  assert.equal(next.find((c) => cardKey(c) === "n2::0").interval, 25);
});

test("normalizeReviewCard enforces state invariants and ease floor", () => {
  const fresh = normalizeReviewCard({ state: "review", interval: 5, reps: 3, lapses: 4, due: isoAt(2), ease: 0.4 }, 0, NOW);
  assert.equal(fresh.ease, MIN_EASE);
  assert.equal(fresh.interval, 5);
  assert.equal(fresh.state, "review");
  const reset = normalizeReviewCard({ state: "new", interval: 9, reps: 4, lapses: 3, due: isoAt(2), ease: 2.2 }, 0, NOW);
  assert.equal(reset.state, "new");
  assert.equal(reset.interval, 0);
  assert.equal(reset.reps, 0);
  assert.equal(reset.lapses, 0);
  assert.equal(reset.due, null);
  const unscheduled = normalizeReviewCard({ state: "learning", interval: 2, ease: 2.5, noteId: "n1" }, 0, NOW);
  assert.equal(unscheduled.due, isoAt(2));
});

/* ==================== SM-2 inspired scheduler ==================== */

test("reviewCard Again on a new card resets to 1 day, increments lapses, lowers ease, and enters Learning", () => {
  const fresh = makeCard("n1::c1", { state: "new" });
  const next = reviewCard(fresh, 1, NOW);
  assert.equal(next.state, "learning");
  assert.equal(next.interval, 1);
  assert.equal(next.reps, 0);
  assert.equal(next.lapses, 1);
  assert.equal(next.ease, 2.3);
  assert.equal(next.due, "2026-03-11T00:00:00.000Z");
  assert.equal(next.lastReviewed, NOW.toISOString());
  assert.equal(fresh.state, "new", "input card must not be mutated");
  assert.equal(fresh.interval, 0);
  assert.equal(fresh.lapses, 0);
  assert.equal(fresh.due, null);
});

test("reviewCard first and second successful recalls follow 1 day, then 6 days (3 for Easy)", () => {
  const fresh = makeCard("c");
  const good1 = reviewCard(fresh, 3, NOW);
  assert.equal(good1.state, "learning");
  assert.equal(good1.interval, 1);
  assert.equal(good1.reps, 1);
  assert.equal(good1.ease, 2.5);
  assert.equal(good1.due, isoAt(1));

  const good2 = reviewCard(good1, 3, LATER);
  assert.equal(good2.state, "review");
  assert.equal(good2.interval, 6);
  assert.equal(good2.reps, 2);
  assert.equal(good2.ease, 2.5);
  assert.equal(good2.due, isoAt(6, LATER));

  const hard1 = reviewCard(fresh, 2, NOW);
  assert.equal(hard1.state, "learning");
  assert.equal(hard1.interval, 1);
  assert.equal(hard1.ease, 2.35);
  const hard2 = reviewCard(hard1, 2, NOW);
  assert.equal(hard2.state, "review");
  assert.equal(hard2.interval, 6);
  assert.equal(hard2.ease, 2.2);

  const easy1 = reviewCard(fresh, 4, NOW);
  assert.equal(easy1.state, "learning");
  assert.equal(easy1.interval, 1);
  assert.equal(easy1.ease, 2.65);
  const easy2 = reviewCard(easy1, 4, LATER);
  assert.equal(easy2.state, "review");
  assert.equal(easy2.interval, 3);
  assert.equal(easy2.reps, 2);
  assert.equal(easy2.ease, 2.8);
  assert.equal(easy2.due, isoAt(3, LATER));
});

test("reviewCard Review-state intervals apply ease and Hard/Good/Easy modifiers", () => {
  const base = makeCard("r", { state: "review", interval: 10, ease: 2.5, reps: 3, lapses: 1, due: isoAt(0) });

  const again = reviewCard(base, 1, NOW);
  assert.equal(again.state, "relearning");
  assert.equal(again.interval, 1);
  assert.equal(again.ease, 2.3);
  assert.equal(again.reps, 0);
  assert.equal(again.lapses, 2);
  assert.equal(again.due, isoAt(1));

  const hard = reviewCard(base, 2, NOW);
  assert.equal(hard.state, "review");
  assert.equal(hard.ease, 2.35);
  assert.equal(hard.interval, 19);
  assert.equal(hard.reps, 4);
  assert.equal(hard.lapses, 1);
  assert.equal(hard.due, isoAt(19));

  const good = reviewCard(base, 3, NOW);
  assert.equal(good.state, "review");
  assert.equal(good.ease, 2.5);
  assert.equal(good.interval, 25);
  assert.equal(good.reps, 4);
  assert.equal(good.lapses, 1);
  assert.equal(good.due, isoAt(25));

  const easy = reviewCard(base, 4, NOW);
  assert.equal(easy.state, "review");
  assert.equal(easy.ease, 2.65);
  assert.equal(easy.interval, 34);
  assert.equal(easy.reps, 4);
  assert.equal(easy.lapses, 1);
  assert.equal(easy.due, isoAt(34));
});

test("reviewCard enforces the 1.30 ease floor across repeated Again and Hard grades", () => {
  let card = makeCard("floor", { state: "review", interval: 8, ease: 1.35, reps: 2, lapses: 0, due: isoAt(0) });
  card = reviewCard(card, 1, NOW);
  assert.equal(card.ease, 1.3);
  assert.equal(card.lapses, 1);
  card = reviewCard(card, 1, NOW);
  assert.equal(card.ease, 1.3);
  assert.equal(card.lapses, 2);
  assert.equal(card.state, "relearning");
  card = reviewCard(card, 2, NOW);
  assert.equal(card.ease, 1.3);
  assert.equal(card.state, "relearning");
  assert.equal(card.interval, 1);
  assert.equal(card.reps, 1);
  card = reviewCard(card, 2, NOW);
  assert.equal(card.ease, 1.3);
  assert.equal(card.state, "review");
  assert.equal(card.interval, 6);
  assert.equal(card.reps, 2);

  const easy = reviewCard(makeCard("rise", { state: "review", interval: 4, ease: 1.3, reps: 2, due: isoAt(0) }), 4, NOW);
  assert.equal(easy.ease, 1.45);
  assert.equal(easy.interval, Math.round(4 * 1.45 * 1.3));
});

test("reviewCard relearning rebuilds through 1 day and 6 days (3 for Easy) before returning to Review", () => {
  const review = makeCard("rel", { state: "review", interval: 30, ease: 2.5, reps: 5, lapses: 1, due: isoAt(0) });
  const lapsed = reviewCard(review, 1, NOW);
  assert.equal(lapsed.state, "relearning");
  assert.equal(lapsed.reps, 0);
  assert.equal(lapsed.lapses, 2);
  assert.equal(lapsed.interval, 1);

  const step1 = reviewCard(lapsed, 3, NOW);
  assert.equal(step1.state, "relearning");
  assert.equal(step1.interval, 1);
  assert.equal(step1.reps, 1);
  const step2 = reviewCard(step1, 3, NOW);
  assert.equal(step2.state, "review");
  assert.equal(step2.interval, 6);
  assert.equal(step2.reps, 2);

  const step1Easy = reviewCard(lapsed, 4, NOW);
  const step2Easy = reviewCard(step1Easy, 4, NOW);
  assert.equal(step2Easy.state, "review");
  assert.equal(step2Easy.interval, 3);
  assert.equal(step2Easy.ease, 2.6);

  const relearnAgain = reviewCard(lapsed, 1, NOW);
  assert.equal(relearnAgain.state, "relearning");
  assert.equal(relearnAgain.lapses, 3);
  assert.equal(relearnAgain.reps, 0);
  assert.equal(relearnAgain.interval, 1);
});

test("reviewCard produces deterministic UTC-midnight due dates for any time on the same day", () => {
  const card = makeCard("det", { state: "review", interval: 5, ease: 2.5, reps: 2, due: isoAt(0) });
  const morning = reviewCard(card, 3, new Date("2026-03-10T00:01:00.000Z"));
  const night = reviewCard(card, 3, new Date("2026-03-10T23:59:59.000Z"));
  assert.equal(morning.due, "2026-03-23T00:00:00.000Z");
  assert.equal(night.due, morning.due);
  const nextDay = reviewCard(card, 3, new Date("2026-03-11T00:00:00.000Z"));
  assert.equal(nextDay.due, "2026-03-24T00:00:00.000Z");
  assert.equal(morning.lastReviewed, "2026-03-10T00:01:00.000Z");
  assert.equal(night.lastReviewed, "2026-03-10T23:59:59.000Z");
});

test("reviewCard validates grades and dates", () => {
  const card = makeCard("x");
  assert.throws(() => reviewCard(card, 0, NOW), RangeError);
  assert.throws(() => reviewCard(card, 5, NOW), RangeError);
  assert.throws(() => reviewCard(card, 2.5, NOW), RangeError);
  assert.throws(() => reviewCard(card, "good", NOW), RangeError);
  assert.throws(() => reviewCard(card, 3, "not-a-date"), TypeError);
});

test("predictIntervals returns four consistent predictions with labels", () => {
  const fresh = makeCard("p");
  const freshPred = predictIntervals(fresh, NOW);
  assert.equal(freshPred.length, 4);
  assert.deepEqual(freshPred.map((p) => p.label), ["Again", "Hard", "Good", "Easy"]);
  assert.deepEqual(freshPred.map((p) => p.interval), [1, 1, 1, 1]);
  assert.deepEqual(freshPred.map((p) => p.intervalLabel), ["1d", "1d", "1d", "1d"]);
  assert.deepEqual(GRADE_META.map((g) => g.grade), [1, 2, 3, 4]);

  const review = makeCard("r", { state: "review", interval: 10, ease: 2.5, reps: 3, due: isoAt(0) });
  const reviewPred = predictIntervals(review, NOW);
  assert.deepEqual(reviewPred.map((p) => p.interval), [1, 19, 25, 34]);
  assert.deepEqual(reviewPred.map((p) => p.intervalLabel), ["1d", "19d", "25d", "1.1mo"]);
  for (const pred of reviewPred) {
    const direct = reviewCard(review, pred.grade, NOW);
    assert.equal(pred.interval, direct.interval);
    assert.equal(pred.due, direct.due);
    assert.equal(pred.ease, direct.ease);
    assert.equal(pred.state, direct.state);
  }
});

test("isDue and isMature use boundary-safe comparisons", () => {
  const due = makeCard("d", { state: "review", interval: 1, due: isoAt(0) });
  assert.equal(isDue(due, NOW), true);
  assert.equal(isDue(due, new Date(due.due)), true);
  assert.equal(isDue(due, new Date(new Date(due.due).getTime() - 1)), false);
  assert.equal(isDue(makeCard("n", { state: "new", due: isoAt(-2) }), NOW), false);
  assert.equal(isDue(makeCard("x", { state: "review", due: null }), NOW), false);
  assert.equal(isMature(makeCard("m", { state: "review", interval: 21 })), true);
  assert.equal(isMature(makeCard("m", { state: "review", interval: 20 })), false);
  assert.equal(isMature(makeCard("m", { state: "learning", interval: 30 })), false);
});

/* ==================== Queue selection & new-card limit ==================== */

test("buildQueue orders due reviews earliest-overdue first, then limited new cards", () => {
  const cards = [
    makeCard("new-1", { noteId: "n1", state: "new" }),
    makeCard("future", { state: "review", interval: 5, due: isoAt(2) }),
    makeCard("overdue-a", { state: "review", interval: 5, due: isoAt(-5) }),
    makeCard("due-today", { state: "learning", interval: 1, due: isoAt(0) }),
    makeCard("new-2", { noteId: "n2", state: "new" }),
    makeCard("overdue-b", { state: "relearning", interval: 1, due: isoAt(-2) }),
    makeCard("new-3", { noteId: "n3", state: "new" }),
    makeCard("new-4", { noteId: "n4", state: "new" }),
    makeCard("new-5", { noteId: "n5", state: "new" }),
  ];
  const queue = buildQueue(cards, NOW, { dailyNewLimit: 3 });
  assert.deepEqual(queue.map((c) => c.id), ["overdue-a", "overdue-b", "due-today", "new-1", "new-2", "new-3"]);
  assert.ok(!queue.some((c) => c.id === "future"));
  assert.ok(queue.slice(0, 3).every((c) => c.state !== "new"));
  assert.ok(queue.slice(3).every((c) => c.state === "new"));
});

test("buildQueue respects daily new limit, already-studied new cards, zero limit, and numeric options", () => {
  const cards = [
    makeCard("due", { state: "review", interval: 2, due: isoAt(-1) }),
    ...Array.from({ length: 6 }, (_, i) => makeCard(`new-${i + 1}`, { noteId: `n${i + 1}`, state: "new" })),
  ];
  assert.deepEqual(buildQueue(cards, NOW, { dailyNewLimit: 2 }).map((c) => c.id), ["due", "new-1", "new-2"]);
  assert.deepEqual(buildQueue(cards, NOW, { dailyNewLimit: 3, newStudiedToday: 2 }).map((c) => c.id), ["due", "new-1"]);
  assert.deepEqual(buildQueue(cards, NOW, { dailyNewLimit: 3, newStudiedToday: 5 }).map((c) => c.id), ["due"]);
  assert.deepEqual(buildQueue(cards, NOW, { dailyNewLimit: 0 }).map((c) => c.id), ["due"]);
  assert.deepEqual(buildQueue(cards, NOW, 4).map((c) => c.id), ["due", "new-1", "new-2", "new-3", "new-4"]);
  assert.deepEqual(buildQueue(cards, NOW).length, 7, "default limit of 20 admits all six new cards");
  assert.deepEqual(buildQueue([], NOW, { dailyNewLimit: 20 }), []);
});

test("buildQueue ties on due date keep original card order", () => {
  const cards = [
    makeCard("z", { state: "review", interval: 2, due: isoAt(0) }),
    makeCard("a", { state: "review", interval: 2, due: isoAt(0) }),
    makeCard("m", { state: "review", interval: 2, due: isoAt(-1) }),
  ];
  assert.deepEqual(buildQueue(cards, NOW, { dailyNewLimit: 0 }).map((c) => c.id), ["m", "z", "a"]);
});

test("buildQueue shuffle preserves due-before-new grouping and selected card sets", () => {
  const cards = [
    makeCard("new-1", { noteId: "n1", state: "new" }),
    makeCard("due-1", { state: "review", interval: 2, due: isoAt(-4) }),
    makeCard("new-2", { noteId: "n2", state: "new" }),
    makeCard("due-2", { state: "review", interval: 2, due: isoAt(-1) }),
    makeCard("new-3", { noteId: "n3", state: "new" }),
    makeCard("due-3", { state: "learning", interval: 1, due: isoAt(0) }),
    makeCard("new-4", { noteId: "n4", state: "new" }),
  ];
  let seed = 123456789;
  const rng = () => {
    seed = (1103515245 * seed + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const queue = buildQueue(cards, NOW, { dailyNewLimit: 2, shuffle: true, rng });
  assert.equal(queue.length, 5);
  assert.deepEqual(new Set(queue.slice(0, 3).map((c) => c.id)), new Set(["due-1", "due-2", "due-3"]));
  assert.deepEqual(new Set(queue.slice(3).map((c) => c.id)), new Set(["new-1", "new-2"]));
  assert.ok(queue.slice(0, 3).every((c) => c.state !== "new"));
  assert.ok(queue.slice(3).every((c) => c.state === "new"));
});

test("countNewStudiedToday counts only new-card introductions from the same UTC day", () => {
  const log = [
    { fromState: "new", reviewedAt: "2026-03-10T01:00:00.000Z" },
    { fromState: "new", reviewedAt: "2026-03-10T23:59:59.000Z" },
    { fromState: "learning", reviewedAt: "2026-03-10T12:00:00.000Z" },
    { fromState: "new", reviewedAt: "2026-03-09T23:59:59.000Z" },
    { fromState: "review", reviewedAt: "2026-03-10T12:00:00.000Z" },
    { fromState: "new", reviewedAt: "not-a-date" },
    null,
  ];
  assert.equal(countNewStudiedToday(log, NOW), 2);
  assert.equal(countNewStudiedToday([], NOW), 0);
});

/* ==================== Forecast & statistics ==================== */

test("buildForecast buckets overdue into Today and counts seven UTC days", () => {
  const cards = [
    makeCard("overdue", { state: "review", interval: 5, due: isoAt(-9) }),
    makeCard("today", { state: "review", interval: 5, due: isoAt(0) }),
    makeCard("tomorrow", { state: "learning", interval: 1, due: isoAt(1) }),
    makeCard("plus2", { state: "relearning", interval: 1, due: isoAt(2) }),
    makeCard("plus6", { state: "review", interval: 5, due: isoAt(6) }),
    makeCard("plus7", { state: "review", interval: 5, due: isoAt(7) }),
    makeCard("new", { state: "new" }),
  ];
  const forecast = buildForecast(cards, NOW, 7);
  assert.equal(forecast.length, 7);
  assert.deepEqual(forecast.map((b) => b.count), [2, 1, 1, 0, 0, 0, 1]);
  assert.equal(forecast[0].overdue, 1);
  assert.equal(forecast[0].isToday, true);
  assert.equal(forecast[0].label, "Today");
  assert.equal(forecast[0].key, "2026-03-10");
  assert.equal(forecast[0].weekday, "Tue");
  assert.equal(forecast[0].shortDate, "Mar 10");
  assert.equal(forecast[1].label, "Tomorrow");
  assert.equal(forecast[1].weekday, "Wed");
  assert.equal(forecast[2].label, "Thu");
  assert.equal(forecast[2].weekday, "Thu");
  assert.equal(forecast[6].key, "2026-03-16");
  assert.equal(forecast[6].label, "Mon");
  assert.equal(forecast.reduce((s, b) => s + b.count, 0), 5);
});

test("buildForecast handles empty decks, custom lengths, and invalid due dates", () => {
  const empty = buildForecast([], NOW, 7);
  assert.equal(empty.length, 7);
  assert.ok(empty.every((b) => b.count === 0 && b.overdue === 0));
  assert.equal(buildForecast([], NOW, 1).length, 1);
  assert.equal(buildForecast([], NOW, 31).length, 31);
  assert.equal(buildForecast([], NOW, 0).length, 1);
  const invalid = buildForecast([{ id: "bad", state: "review", due: "nope" }, { id: "none", state: "learning", due: null }], NOW, 7);
  assert.equal(invalid.reduce((s, b) => s + b.count, 0), 0);
});

test("computeStats reports counts, due today, mature, average ease, lapses, and retention", () => {
  const notes = Array.from({ length: 5 }, (_, i) => ({ id: `n${i + 1}`, front: "F", back: "B", tags: [] }));
  const cards = [
    makeCard("c1", { noteId: "n1", state: "new" }),
    makeCard("c2", { noteId: "n2", state: "learning", interval: 1, ease: 2.3, lapses: 1, reps: 0, due: isoAt(1) }),
    makeCard("c3", { noteId: "n3", state: "review", interval: 25, ease: 2.6, lapses: 0, reps: 4, due: isoAt(-1) }),
    makeCard("c4", { noteId: "n4", state: "review", interval: 10, ease: 2.2, lapses: 2, reps: 2, due: isoAt(0) }),
    makeCard("c5", { noteId: "n5", state: "relearning", interval: 1, ease: 1.3, lapses: 3, reps: 0, due: isoAt(2) }),
  ];
  const log = [
    { grade: 1 }, { grade: 2 }, { grade: 3 }, { grade: 4 }, { grade: 4 }, { grade: 3 },
    { grade: 9 }, { grade: "bad" }, null,
  ];
  const stats = computeStats(notes, cards, log, NOW);
  assert.equal(stats.totalNotes, 5);
  assert.equal(stats.totalCards, 5);
  assert.equal(stats.new, 1);
  assert.equal(stats.learning, 1);
  assert.equal(stats.review, 2);
  assert.equal(stats.relearning, 1);
  assert.equal(stats.dueToday, 2);
  assert.equal(stats.mature, 1);
  assert.equal(stats.lapses, 6);
  assert.equal(stats.avgEase, 2.1);
  assert.equal(stats.totalReviews, 6);
  assert.deepEqual(stats.reviewsByGrade, { 1: 1, 2: 1, 3: 2, 4: 2 });
  assert.equal(stats.retention, 0.6667);
  assert.equal(stats.retentionPct, 66.7);
});

test("computeStats returns null ease and retention when nothing has been reviewed", () => {
  const fresh = computeStats([], [makeCard("n", { state: "new" })], [], NOW);
  assert.equal(fresh.avgEase, null);
  assert.equal(fresh.retention, null);
  assert.equal(fresh.retentionPct, null);
  assert.equal(fresh.totalReviews, 0);
  assert.equal(fresh.dueToday, 0);
  const empty = computeStats([], [], [], NOW);
  assert.equal(empty.totalNotes, 0);
  assert.equal(empty.avgEase, null);
  assert.equal(empty.retention, null);
});

/* ==================== CSV / TSV / JSON import & export ==================== */

test("parseDelimited handles quoted commas, escaped quotes, quoted newlines, CRLF, BOM, and trailing newlines", () => {
  const src = '\uFEFFfront,back,tags\r\n"Hello, world","Line one\nLine two",a;b\r\n"Quote ""inside""","Back",c\r\n';
  const parsed = parseDelimited(src);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.delimiter, ",");
  assert.equal(parsed.records.length, 3);
  assert.deepEqual(parsed.rows, [
    ["front", "back", "tags"],
    ["Hello, world", "Line one\nLine two", "a;b"],
    ["Quote \"inside\"", "Back", "c"],
  ]);
  assert.equal(parsed.records[1].line, 2);
  assert.equal(parsed.records[2].line, 4);
});

test("parseDelimited handles TSV, tabs inside quoted fields, trailing delimiters, and empty fields", () => {
  const tsv = 'Front\tBack\tTags\n"Tab\tinside"\tAnswer\ttag1\nNoBack\t\t\n';
  const parsed = parseDelimited(tsv, { delimiter: "\t" });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.delimiter, "\t");
  assert.deepEqual(parsed.rows, [
    ["Front", "Back", "Tags"],
    ["Tab\tinside", "Answer", "tag1"],
    ["NoBack", "", ""],
  ]);
  const trailing = parseDelimited("a,b,\n");
  assert.deepEqual(trailing.rows, [["a", "b", ""]]);
  const noTrailing = parseDelimited("a,b");
  assert.deepEqual(noTrailing.rows, [["a", "b"]]);
  const quotedEmpty = parseDelimited('""\n');
  assert.deepEqual(quotedEmpty.rows, [[""]]);
});

test("detectDelimiter ignores delimiters inside quotes and defaults to comma", () => {
  assert.equal(detectDelimiter('"a,b,c"\td\te'), "\t");
  assert.equal(detectDelimiter('"a\tb",c,d'), ",");
  assert.equal(detectDelimiter("one,two\nthree\tfour"), ",");
  assert.equal(detectDelimiter("single-column"), ",");
  assert.equal(detectDelimiter(""), ",");
});

test("parseDelimited reports malformed input with line and column details", () => {
  const unclosed = parseDelimited('a,"b\nc');
  assert.equal(unclosed.ok, false);
  assert.equal(unclosed.errors[0].line, 1);
  assert.equal(unclosed.errors[0].column, 3);
  assert.match(unclosed.errors[0].message, /Unclosed quoted field/);
  assert.deepEqual(unclosed.rows, []);

  const afterQuote = parseDelimited('"a"x,b');
  assert.equal(afterQuote.ok, false);
  assert.match(afterQuote.errors[0].message, /Unexpected character/);
  assert.equal(afterQuote.errors[0].line, 1);
  assert.equal(afterQuote.errors[0].column, 4);

  const empty = parseDelimited("");
  assert.equal(empty.ok, false);
  assert.match(empty.errors[0].message, /Input is empty/);
});

test("parseImportText detects headers, reorders columns, and maps question/answer aliases", () => {
  const csv = "Front,Back,Tags\nWhat is ATP?,Energy currency,biology; exam\n\"The {{c1::nucleus}} stores DNA\",,organelles";
  const parsed = parseImportText(csv, "auto");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.format, "csv");
  assert.equal(parsed.headerDetected, true);
  assert.equal(parsed.notes.length, 2);
  assert.deepEqual(parsed.notes[0], { front: "What is ATP?", back: "Energy currency", tags: ["biology", "exam"] });
  assert.deepEqual(parsed.notes[1], { front: "The {{c1::nucleus}} stores DNA", back: "", tags: ["organelles"] });

  const reordered = parseImportText("Back,Tags,Front\nAnswer,tag,Question\nSecond,,First {{c1::cloze}}");
  assert.equal(reordered.ok, true);
  assert.equal(reordered.headerDetected, true);
  assert.deepEqual(reordered.notes, [
    { front: "Question", back: "Answer", tags: ["tag"] },
    { front: "First {{c1::cloze}}", back: "Second", tags: [] },
  ]);

  const aliases = parseImportText("Question,Answer,Extra\nQ1,A1,ignored\nQ2,A2,also ignored");
  assert.equal(aliases.ok, true);
  assert.equal(aliases.headerDetected, true);
  assert.deepEqual(aliases.notes, [
    { front: "Q1", back: "A1", tags: [] },
    { front: "Q2", back: "A2", tags: [] },
  ]);
});

test("parseImportText handles headerless rows, quoted commas and newlines, and comma-separated tags", () => {
  const csv = '"The {{c1::A, B}} cell","Line 1\nLine 2","cell, biology"\nPlain front,Plain back,tag1;tag2';
  const parsed = parseImportText(csv);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.headerDetected, false);
  assert.equal(parsed.notes.length, 2);
  assert.equal(parsed.notes[0].front, "The {{c1::A, B}} cell");
  assert.equal(parsed.notes[0].back, "Line 1\nLine 2");
  assert.deepEqual(parsed.notes[0].tags, ["cell", "biology"]);
  assert.deepEqual(parsed.notes[1].tags, ["tag1", "tag2"]);
});

test("parseImportText imports TSV with and without a header", () => {
  const tsv = "Front\tBack\tTags\nHola\tHello\tgreeting; a1\n\"The {{c1::libro}} is here\"\t\tvocab";
  const parsed = parseImportText(tsv, "auto");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.format, "tsv");
  assert.equal(parsed.delimiter, "\t");
  assert.equal(parsed.headerDetected, true);
  assert.equal(parsed.notes.length, 2);
  assert.deepEqual(parsed.notes[1], { front: "The {{c1::libro}} is here", back: "", tags: ["vocab"] });

  const headerless = parseImportText("Q1\tA1\ttag\nQ2\tA2\t", "tsv");
  assert.equal(headerless.ok, true);
  assert.equal(headerless.headerDetected, false);
  assert.deepEqual(headerless.notes[1], { front: "Q2", back: "A2", tags: [] });
});

test("parseImportText gives clear errors for malformed delimited data", () => {
  const missingBackHeader = parseImportText("Front,Tags\nQuestion,tag");
  assert.equal(missingBackHeader.ok, false);
  assert.match(missingBackHeader.errors[0].message, /Header row must include both 'front' and 'back'/);

  const missingBack = parseImportText("Front,Back,Tags\nQuestion,,tag");
  assert.equal(missingBack.ok, false);
  assert.match(missingBack.errors[0].message, /Row 1 \(line 2\): back text is empty/);

  const missingFront = parseImportText(",Some answer,tag");
  assert.equal(missingFront.ok, false);
  assert.match(missingFront.errors[0].message, /front text is empty/);

  const extraColumn = parseImportText("What is this,Some answer,tag,unexpected");
  assert.equal(extraColumn.ok, false);
  assert.match(extraColumn.errors[0].message, /Headerless rows accept at most front, back, tags/);

  const onlyOneColumn = parseImportText("Question only");
  assert.equal(onlyOneColumn.ok, false);
  assert.match(onlyOneColumn.errors[0].message, /missing back column/);

  const unclosed = parseImportText('Question,Answer\n"Unclosed,Answer');
  assert.equal(unclosed.ok, false);
  assert.match(unclosed.errors[0].message, /Unclosed quoted field/);

  const empty = parseImportText("   ");
  assert.equal(empty.ok, false);
  assert.match(empty.errors[0].message, /Import text is empty/);

  const headerOnly = parseImportText("Front,Back,Tags");
  assert.equal(headerOnly.ok, false);
  assert.match(headerOnly.errors[0].message, /No card rows were found/);

  const badCloze = parseImportText("The {{c1::}} answer,Some answer,tag");
  assert.equal(badCloze.ok, false);
  assert.match(badCloze.errors[0].message, /empty answer/);

  const badBackCloze = parseImportText("Some question,Back {{c1::oops,tag");
  assert.equal(badBackCloze.ok, false);
  assert.match(badBackCloze.errors[0].message, /back cloze syntax is invalid/);

  const unsupported = parseImportText("a,b", "xml");
  assert.equal(unsupported.ok, false);
  assert.match(unsupported.errors[0].message, /Unsupported format/);
});

test("notesToCsv and escapeCsvField quote commas, quotes, tabs, and newlines and round-trip cleanly", () => {
  assert.equal(escapeCsvField("plain"), "plain");
  assert.equal(escapeCsvField('a"b'), '"a""b"');
  assert.equal(escapeCsvField("a,b"), '"a,b"');
  assert.equal(escapeCsvField("a\nb"), '"a\nb"');
  assert.equal(escapeCsvField("a\tb"), '"a\tb"');

  const notes = [
    { front: 'Say "hello", then {{c1::wave}}', back: "Line 1\nLine 2", tags: ["greeting", "a1"] },
    { front: "Plain question", back: "Plain answer", tags: ["tag"] },
    { front: "The {{c1::nucleus}} stores DNA", back: "", tags: [] },
  ];
  const csv = notesToCsv(notes);
  assert.ok(csv.startsWith("Front,Back,Tags\r\n"));
  assert.ok(csv.endsWith("\r\n"));
  assert.match(csv, /"Say ""hello"", then \{\{c1::wave\}\}"/);
  const round = parseImportText(csv, "auto");
  assert.equal(round.ok, true);
  assert.equal(round.headerDetected, true);
  assert.deepEqual(round.notes, notes);
});

test("JSON backup serialization and validation round-trip notes, schedule state, and review log", () => {
  const sample = createSampleDeck("spanish-essentials", NOW);
  const firstCard = sample.reviewCards[0];
  const secondCard = sample.reviewCards[1];
  sample.reviewCards[0] = reviewCard(firstCard, 3, NOW);
  sample.reviewCards[1] = reviewCard(secondCard, 1, NOW);
  sample.reviewLog = [
    { id: "rev-1", cardId: firstCard.id, noteId: firstCard.noteId, grade: 3, fromState: "new", reviewedAt: NOW.toISOString(), intervalAfter: 1, easeAfter: 2.5 },
    { id: "rev-2", cardId: secondCard.id, noteId: secondCard.noteId, grade: 1, fromState: "new", reviewedAt: NOW.toISOString(), intervalAfter: 1, easeAfter: 2.3 },
  ];
  sample.name = "Spanish <b>Backup</b>";
  const json = serializeDeckBackup(sample, NOW);
  const raw = JSON.parse(json);
  assert.equal(raw.schema, BACKUP_SCHEMA);
  assert.equal(raw.exportedAt, NOW.toISOString());
  assert.equal(raw.deck.name, "Spanish <b>Backup</b>");

  const checked = validateDeckBackup(raw, NOW);
  assert.equal(checked.ok, true);
  assert.equal(checked.kind, "deck");
  assert.equal(checked.warnings.length, 0);
  assert.equal(checked.deck.name, "Spanish <b>Backup</b>");
  assert.equal(checked.deck.notes.length, sample.notes.length);
  assert.equal(checked.deck.reviewCards.length, sample.reviewCards.length);
  assert.equal(checked.deck.reviewLog.length, 2);
  assert.equal(checked.deck.reviewCards[0].state, "learning");
  assert.equal(checked.deck.reviewCards[0].due, "2026-03-11T00:00:00.000Z");
  assert.equal(checked.deck.reviewCards[1].lapses, 1);
  assert.equal(checked.deck.reviewCards[1].ease, 2.3);
  assert.equal(serializeDeckBackup(checked.deck, NOW), json);
});

test("parseImportText handles JSON backups, bare decks, notes arrays, and malformed JSON", () => {
  const sample = createSampleDeck("javascript-runtime", NOW);
  const backupText = serializeDeckBackup(sample, NOW);
  const auto = parseImportText(backupText, "auto");
  assert.equal(auto.ok, true);
  assert.equal(auto.format, "json");
  assert.equal(auto.kind, "deck");
  assert.equal(auto.deck.name, "JavaScript Runtime");
  assert.equal(auto.notes.length, sample.notes.length);
  assert.equal(auto.errors.length, 0);

  const bareDeck = parseImportText(JSON.stringify({ name: "Bare", notes: [{ front: "Q", back: "A", tags: ["x"] }] }), "json");
  assert.equal(bareDeck.ok, true);
  assert.equal(bareDeck.kind, "deck");
  assert.equal(bareDeck.deck.name, "Bare");
  assert.equal(bareDeck.deck.reviewCards.length, 1);
  assert.ok(bareDeck.warnings.some((w) => /fresh review cards/.test(w)));

  const notesArray = parseImportText(JSON.stringify([{ front: "{{c1::A}} {{c2::B}}", back: "", tags: "x, y" }]), "auto");
  assert.equal(notesArray.ok, true);
  assert.equal(notesArray.kind, "notes");
  assert.equal(notesArray.deck, null);
  assert.equal(notesArray.notes.length, 1);
  assert.equal(notesArray.notes[0].front, "{{c1::A}} {{c2::B}}");
  assert.equal(notesArray.notes[0].back, "");
  assert.deepEqual(notesArray.notes[0].tags, ["x", "y"]);
  assert.ok(notesArray.notes[0].id);

  const malformed = parseImportText('{"deck": {"notes": [}', "auto");
  assert.equal(malformed.ok, false);
  assert.match(malformed.errors[0].message, /Invalid JSON/);
  assert.ok(malformed.errors[0].line >= 1);
  assert.ok(malformed.errors[0].column >= 1);

  const wrongShape = parseImportText('{"hello":"world"}', "json");
  assert.equal(wrongShape.ok, false);
  assert.match(wrongShape.errors[0].message, /missing a notes array/);

  const badSchema = parseImportText(JSON.stringify({ schema: "other/v1", deck: { notes: [] } }), "json");
  assert.equal(badSchema.ok, false);
  assert.match(badSchema.errors[0].message, /Unsupported backup schema/);

  const csvAsJson = parseImportText("Front,Back\nQ,A", "json");
  assert.equal(csvAsJson.ok, false);
  assert.match(csvAsJson.errors[0].message, /Invalid JSON/);
});

test("validateDeckBackup rejects malformed notes, bad cards, and hostile shapes with clear errors", () => {
  assert.equal(validateDeckBackup(null).ok, false);
  assert.equal(validateDeckBackup("text").ok, false);
  assert.equal(validateDeckBackup({ schema: "forgedesk-flashcard-studio/v1" }).ok, false);
  assert.equal(validateDeckBackup({ schema: "forgedesk-flashcard-studio/v1", deck: { notes: "not-array" } }).ok, false);

  const noFront = validateDeckBackup({ notes: [{ front: "", back: "A" }] });
  assert.equal(noFront.ok, false);
  assert.match(noFront.errors[0], /front text is required/);

  const basicNoBack = validateDeckBackup({ notes: [{ front: "Q", back: "" }] });
  assert.equal(basicNoBack.ok, false);
  assert.match(basicNoBack.errors[0], /back text is required/);

  const badCloze = validateDeckBackup({ notes: [{ front: "Q {{c1::}}", back: "" }] });
  assert.equal(badCloze.ok, false);
  assert.match(badCloze.errors[0], /empty answer/);

  const tooLong = validateDeckBackup({ notes: [{ front: "x".repeat(8001), back: "A" }] });
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.errors[0], /character limit/);

  const notObject = validateDeckBackup([{ front: "Q", back: "A" }, "bad"]).ok;
  assert.equal(notObject, false);

  const notesOnly = validateDeckBackup([{ front: "Q", back: "A", tags: "a;b" }], NOW);
  assert.equal(notesOnly.ok, true);
  assert.equal(notesOnly.kind, "notes");
  assert.equal(notesOnly.notes.length, 1);
  assert.deepEqual(notesOnly.notes[0].tags, ["a", "b"]);
});

test("validateDeckBackup skips orphan/duplicate cards and bad log entries with warnings while regenerating missing cards", () => {
  const raw = {
    deck: {
      name: "  Cleanup Deck  ",
      dailyNewLimit: 500,
      notes: [
        { id: "n1", front: "{{c1::A}} {{c2::B}}", back: "", tags: ["x"] },
        { id: "n2", front: "Basic", back: "Answer", tags: [] },
      ],
      reviewCards: [
        { id: "n1::c1", noteId: "n1", clozeIndex: 1, state: "review", interval: 9, ease: 2.4, reps: 2, lapses: 1, due: "2026-03-20T14:00:00.000Z" },
        { id: "n1::c1", noteId: "n1", clozeIndex: 1, state: "new" },
        { id: "orphan", noteId: "missing", clozeIndex: 1, state: "review" },
        { id: "stale", noteId: "n1", clozeIndex: 9, state: "review", interval: 4 },
        "bad-card",
      ],
      reviewLog: [
        { id: "ok", cardId: "n1::c1", noteId: "n1", grade: 4, fromState: "new", reviewedAt: NOW.toISOString(), intervalAfter: 1, easeAfter: 2.65 },
        { id: "bad-grade", grade: 8, reviewedAt: NOW.toISOString() },
        { id: "bad-date", grade: 3, reviewedAt: "never" },
        "bad-log",
      ],
    },
  };
  const res = validateDeckBackup(raw, NOW);
  assert.equal(res.ok, true);
  assert.equal(res.kind, "deck");
  assert.equal(res.deck.name, "Cleanup Deck");
  assert.equal(res.deck.dailyNewLimit, 200);
  assert.equal(res.deck.reviewCards.length, 3);
  assert.deepEqual(res.deck.reviewCards.map(cardKey), ["n1::1", "n1::2", "n2::0"]);
  const kept = res.deck.reviewCards[0];
  assert.equal(kept.state, "review");
  assert.equal(kept.interval, 9);
  assert.equal(kept.ease, 2.4);
  assert.equal(kept.due, "2026-03-20T00:00:00.000Z");
  assert.equal(res.deck.reviewCards[1].state, "new");
  assert.equal(res.deck.reviewCards[2].state, "new");
  assert.equal(res.deck.reviewLog.length, 1);
  assert.equal(res.deck.reviewLog[0].grade, 4);
  assert.ok(res.warnings.some((w) => /duplicate review card/i.test(w)));
  assert.ok(res.warnings.some((w) => /note does not exist/i.test(w)));
  assert.ok(res.warnings.some((w) => /grade must be 1–4/i.test(w)));
  assert.ok(res.warnings.some((w) => /invalid timestamp/i.test(w)));
  assert.ok(res.warnings.some((w) => /missing review card/i.test(w)));
});

test("validateDeckBackup preserves hostile text as data for safe escaping downstream", () => {
  const hostile = `<img src=x onerror="globalThis.__xss=1"> & <script>globalThis.__xss=2</script>`;
  const res = validateDeckBackup({ notes: [{ front: `{{c1::${hostile}}}`, back: hostile, tags: [`<b>tag</b>`] }] }, NOW);
  assert.equal(res.ok, true);
  assert.equal(res.notes[0].back, hostile);
  assert.equal(res.notes[0].tags[0], "<b>tag</b>");
  assert.equal(JSON.stringify(res).includes("__xss"), true);
});

/* ==================== Printable cards, PDF & HTML ==================== */

test("buildPrintableCards expands cloze notes in review-card order with hidden active clozes", () => {
  const notes = [
    { id: "n1", front: "{{c1::Alpha::first}} and {{c2::Beta}}", back: "Extra", tags: ["t1"] },
    { id: "n2", front: "Basic Q", back: "Basic A", tags: ["t2"] },
  ];
  const cards = [
    makeCard("n1::c1", { noteId: "n1", clozeIndex: 1 }),
    makeCard("n2::basic", { noteId: "n2", clozeIndex: 0 }),
    makeCard("n1::c2", { noteId: "n1", clozeIndex: 2 }),
    makeCard("missing", { noteId: "missing", clozeIndex: 0 }),
  ];
  const printable = buildPrintableCards(notes, cards);
  assert.equal(printable.length, 3);
  assert.deepEqual(printable.map((c) => c.number), [1, 2, 3]);
  assert.equal(printable[0].frontText, "[first] and Beta");
  assert.equal(printable[0].backText, "Alpha and Beta\n\nExtra");
  assert.equal(printable[1].frontText, "Basic Q");
  assert.equal(printable[1].backText, "Basic Q\n\nBasic A");
  assert.equal(printable[2].frontText, "Alpha and [____]");
  assert.deepEqual(printable[0].tags, ["t1"]);
});

test("getPdfPageCount calculates front and back pages per eight-card sheet", () => {
  assert.equal(PDF_CARDS_PER_PAGE, 8);
  assert.equal(getPdfPageCount(0), 1);
  assert.equal(getPdfPageCount(1), 2);
  assert.equal(getPdfPageCount(8), 2);
  assert.equal(getPdfPageCount(9), 4);
  assert.equal(getPdfPageCount(16), 4);
  assert.equal(getPdfPageCount(17), 6);
  assert.equal(getPdfPageCount(30), 8);
  assert.equal(getPdfPageCount(-3), 1);
});

test("buildFlashcardsPdfBytes emits a valid multi-page PDF with fronts before matching backs", () => {
  const sample = createSampleDeck("cell-biology", NOW);
  const cards = buildPrintableCards(sample.notes, sample.reviewCards);
  assert.equal(cards.length, 30);
  const bytes = buildFlashcardsPdfBytes({ deckName: sample.name, cards, exportedAt: NOW });
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 10000);
  const text = new TextDecoder("latin1").decode(bytes);
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.endsWith("%%EOF\n"));
  assert.match(text, /\/Type \/Catalog/);
  assert.match(text, /\/Type \/Pages/);
  assert.match(text, /\/Count 8/);
  assert.equal((text.match(/\/Type \/Page\b/g) || []).length, 8);
  assert.match(text, /\/BaseFont \/Helvetica\b/);
  assert.match(text, /\/BaseFont \/Helvetica-Bold\b/);
  assert.match(text, /\[3\.5 2\.5\] 0 d/);
  assert.match(text, /Page 1 of 8/);
  assert.match(text, /Page 8 of 8/);
  assert.match(text, /FRONT SIDES/);
  assert.match(text, /BACK SIDES/);
  assert.match(text, /Cards 01-08 of 30/);
  assert.ok(text.indexOf("FRONT SIDES") < text.indexOf("BACK SIDES"));
  assert.match(text, /CARD 01  \/  FRONT/);
  assert.match(text, /CARD 01  \/  BACK/);
  assert.ok(text.indexOf("CARD 01  /  FRONT") < text.indexOf("CARD 01  /  BACK"));
  assert.match(text, /startxref/);
  assert.match(text, /xref\n0 21\n/);
  assert.ok(!text.includes("NaN"));
  assert.ok(!text.includes("undefined"));
});

test("buildFlashcardsPdfBytes paginates nine cards into two front pages then two matching back pages", () => {
  const cards = Array.from({ length: 9 }, (_, i) => ({
    frontText: `Front number ${i + 1}`,
    backText: `Back number ${i + 1}`,
    tags: ["demo"],
  }));
  const bytes = buildFlashcardsPdfBytes({ deckName: "Nine <Cards> & Co", cards, exportedAt: NOW });
  const text = new TextDecoder("latin1").decode(bytes);
  assert.match(text, /\/Count 4/);
  assert.equal((text.match(/\/Type \/Page\b/g) || []).length, 4);
  assert.match(text, /Page 4 of 4/);
  assert.match(text, /CARD 09  \/  FRONT/);
  assert.match(text, /CARD 09  \/  BACK/);
  const positions = [
    "Cards 01-08 of 09",
    "Cards 09-09 of 09",
  ].map((needle) => text.indexOf(needle));
  assert.ok(positions.every((p) => p > 0));
  assert.ok(positions[0] < positions[1]);
  const front9 = text.indexOf("CARD 09  /  FRONT");
  const back1 = text.indexOf("CARD 01  /  BACK");
  const back9 = text.indexOf("CARD 09  /  BACK");
  assert.ok(front9 > 0 && back1 > front9 && back9 > back1);
});

test("buildFlashcardsPdfBytes escapes PDF strings and transliterates non-ASCII text", () => {
  const bytes = buildFlashcardsPdfBytes({
    deckName: "Español — ¿Qué tal?",
    cards: [{ frontText: "Use (a) and \\ slash — «sí»", backText: "Café → 5 × 2" }],
    exportedAt: NOW,
  });
  const text = new TextDecoder("latin1").decode(bytes);
  assert.ok(text.includes("(Espanol - ?Que tal?) Tj"));
  assert.ok(text.includes('(Use \\(a\\) and \\\\ slash - "si") Tj'));
  assert.ok(text.includes("(Cafe -> 5 x 2) Tj"));
  for (let i = 0; i < bytes.length; i++) {
    assert.ok(bytes[i] >= 0 && bytes[i] <= 255);
  }
});

test("buildFlashcardsPdfBytes handles empty decks, long text, and special characters without breaking the file", () => {
  const empty = buildFlashcardsPdfBytes({ deckName: "Empty", cards: [], exportedAt: NOW });
  const emptyText = new TextDecoder("latin1").decode(empty);
  assert.ok(emptyText.startsWith("%PDF-1.4"));
  assert.match(emptyText, /\/Count 1/);
  assert.match(emptyText, /No review cards to print yet\./);
  assert.match(emptyText, /Page 1 of 1/);

  const long = buildFlashcardsPdfBytes({
    deckName: "Long " + "word ".repeat(40),
    cards: [{ frontText: "A".repeat(1200), backText: "Line one\n\n" + "longword".repeat(80) + "\nEnd", tags: ["a", "b"] }],
    exportedAt: NOW,
  });
  const longText = new TextDecoder("latin1").decode(long);
  assert.ok(longText.startsWith("%PDF-1.4"));
  assert.ok(longText.endsWith("%%EOF\n"));
  assert.match(longText, /Page 2 of 2/);
  assert.ok(longText.includes("..."));
});

test("wrapPdfText and toPdfAscii handle wrapping, truncation, and Unicode", () => {
  assert.deepEqual(wrapPdfText("one two three four", 7), ["one two", "three", "four"]);
  assert.deepEqual(wrapPdfText("supercalifragilistic", 6), ["superc", "alifra", "gilist", "ic"]);
  assert.deepEqual(wrapPdfText("line one\n\nline three", 20), ["line one", "", "line three"]);
  const truncated = wrapPdfText("one two three four five six", 7, 2);
  assert.equal(truncated.length, 2);
  assert.ok(truncated[1].endsWith("..."));
  assert.ok(truncated.every((line) => line.length <= 7));
  assert.deepEqual(wrapPdfText("", 10), [""]);
  assert.equal(toPdfAscii("¿Qué hora es? — «sí»"), '?Que hora es? - "si"');
  assert.equal(toPdfAscii("Café ₹500 → 5 × 2"), "Cafe INR 500 -> 5 x 2");
  assert.match(toPdfAscii("α + β = π"), /alpha \+ beta = pi/);
  assert.equal(/[^\x20-\x7E\n]/.test(toPdfAscii("日本語 😀")), false);
});

test("buildPrintableHtml escapes all user text and lays out fronts before matching backs", () => {
  const cards = Array.from({ length: 9 }, (_, i) => ({
    frontText: i === 0 ? `<img src=x onerror="globalThis.__xss=1"> Front ${i + 1}` : `Front ${i + 1}`,
    backText: i === 0 ? `A & B "quoted" <script>globalThis.__xss=2</script>` : `Back ${i + 1}`,
    tags: i === 0 ? [`<b>tag</b>`] : ["demo"],
  }));
  const html = buildPrintableHtml({
    deckName: `"><script>globalThis.__xss=3</script>`,
    cards,
    exportedAt: NOW,
  });
  assert.ok(html.startsWith("<!doctype html>"));
  assert.match(html, /@page \{ size: A4 portrait; margin: 0; \}/);
  assert.match(html, /border: 0\.5mm dashed/);
  assert.match(html, /id="printBtn"/);
  assert.ok(!html.includes("<script>globalThis.__xss=3</script>"));
  assert.ok(!html.includes("<img src=x onerror"));
  assert.ok(!html.includes("<script>globalThis.__xss=2</script>"));
  assert.ok(!html.includes("<b>tag</b>"));
  assert.ok(html.includes("&lt;script&gt;globalThis.__xss=3&lt;/script&gt;"));
  assert.ok(html.includes("&lt;img src=x onerror=&quot;globalThis.__xss=1&quot;&gt; Front 1"));
  assert.ok(html.includes("A &amp; B &quot;quoted&quot; &lt;script&gt;globalThis.__xss=2&lt;/script&gt;"));
  assert.ok(html.includes("&lt;b&gt;tag&lt;/b&gt;"));
  assert.ok(!/<link\b/i.test(html));
  assert.ok(!/src="https?:/i.test(html));

  const markers = [
    "Card 01 · Front",
    "Card 08 · Front",
    "Card 09 · Front",
    "Card 01 · Back",
    "Card 08 · Back",
    "Card 09 · Back",
  ].map((marker) => html.indexOf(marker));
  assert.ok(markers.every((pos) => pos > 0));
  assert.deepEqual([...markers].sort((a, b) => a - b), markers);
  assert.match(html, /Sheet 1 of 4/);
  assert.match(html, /Sheet 4 of 4/);
  assert.match(html, /FRONT SIDES/);
  assert.match(html, /BACK SIDES/);
});

test("buildPrintableHtml handles an empty deck with a clear sheet", () => {
  const html = buildPrintableHtml({ deckName: "Empty & Safe", cards: [], exportedAt: NOW });
  assert.match(html, /No review cards to print yet/);
  assert.match(html, /Sheet 1 of 1/);
  assert.match(html, /Empty &amp; Safe/);
  assert.match(html, /Empty deck/);
});

/* ==================== Sample decks ==================== */

test("sample decks each provide 12 to 18 high-quality notes with cloze coverage", () => {
  assert.equal(SAMPLE_DECKS.length, 3);
  assert.deepEqual(SAMPLE_DECKS.map((d) => d.name), ["Cell Biology", "Spanish Essentials", "JavaScript Runtime"]);
  assert.deepEqual(SAMPLE_DECK_IDS, ["cell-biology", "spanish-essentials", "javascript-runtime"]);

  for (const meta of SAMPLE_DECKS) {
    const deck = createSampleDeck(meta.id, NOW);
    assert.equal(deck.sampleId, meta.id);
    assert.equal(deck.name, meta.name);
    assert.equal(deck.dailyNewLimit, 20);
    assert.ok(deck.notes.length >= 12 && deck.notes.length <= 18, `${meta.name} should have 12-18 notes`);
    assert.equal(deck.notes.length, meta.noteCount);
    assert.deepEqual(deck.reviewLog, []);
    const ids = new Set(deck.notes.map((n) => n.id));
    assert.equal(ids.size, deck.notes.length, "note IDs must be unique");
    const cardIds = new Set(deck.reviewCards.map((c) => c.id));
    assert.equal(cardIds.size, deck.reviewCards.length, "review card IDs must be unique");
    let expectedCards = 0;
    let clozeNotes = 0;
    for (const note of deck.notes) {
      assert.ok(note.front.trim().length > 0);
      const parsed = parseCloze(note.front);
      assert.deepEqual(parsed.errors, [], `cloze syntax must be valid in ${note.id}`);
      if (parsed.indices.length) {
        clozeNotes += 1;
        expectedCards += parsed.indices.length;
      } else {
        expectedCards += 1;
        assert.ok(note.back.trim().length > 0, `basic note ${note.id} needs a back`);
      }
      assert.ok(note.tags.length > 0, `note ${note.id} should have tags`);
    }
    assert.equal(deck.reviewCards.length, expectedCards);
    assert.ok(clozeNotes >= 8, `${meta.name} should include cloze notes`);
    assert.ok(deck.reviewCards.every((c) => c.state === "new" && c.interval === 0 && c.ease === DEFAULT_EASE && c.due === null));
  }

  const cell = createSampleDeck("cell-biology", NOW);
  const multi = cell.notes.filter((n) => clozeIndices(n.front).length >= 2);
  assert.ok(multi.length >= 8, "Cell Biology should be cloze-rich with multiple indices");
  assert.ok(cell.reviewCards.length > cell.notes.length);
  assert.match(cell.notes[0].front, /\{\{c1::/);
});

test("createSampleDeck falls back safely and returns independent clones", () => {
  const fallback = createSampleDeck("unknown-deck", NOW);
  assert.equal(fallback.sampleId, "cell-biology");
  assert.equal(fallback.name, "Cell Biology");
  const a = createSampleDeck("spanish-essentials", NOW);
  a.notes[0].front = "mutated";
  a.reviewCards[0].state = "review";
  const b = createSampleDeck("spanish-essentials", NOW);
  assert.notEqual(b.notes[0].front, "mutated");
  assert.equal(b.reviewCards[0].state, "new");
  assert.equal(cloneDeck(b).notes[0].front, b.notes[0].front);
  assert.notEqual(cloneDeck(b).notes[0], b.notes[0]);
});

test("createEmptyDeck and normalizeNote produce safe defaults", () => {
  const empty = createEmptyDeck("  My Deck  ", NOW);
  assert.equal(empty.name, "My Deck");
  assert.equal(empty.dailyNewLimit, 20);
  assert.deepEqual(empty.notes, []);
  assert.deepEqual(empty.reviewCards, []);
  assert.deepEqual(empty.reviewLog, []);
  assert.equal(empty.sampleId, null);
  assert.equal(createEmptyDeck("   ", NOW).name, "Untitled Deck");

  const note = normalizeNote({ id: "bad id!!", front: "  Q  ", back: "  A  ", tags: "x, y" }, 0, NOW);
  assert.equal(note.id, "bad-id-");
  assert.equal(note.front, "Q");
  assert.equal(note.back, "A");
  assert.deepEqual(note.tags, ["x", "y"]);
  assert.equal(note.createdAt, NOW.toISOString());
});

test("full study loop updates card state, review log, stats, and queue deterministically", () => {
  let deck = createEmptyDeck("Loop Deck", NOW);
  deck.notes = [normalizeNote({ id: "n1", front: "{{c1::Alpha}} and {{c2::Beta}}", back: "Extra", tags: ["t"] }, 0, NOW)];
  deck.reviewCards = syncCardsForNotes(deck.notes, [], NOW);
  assert.equal(deck.reviewCards.length, 2);

  let queue = buildQueue(deck.reviewCards, NOW, { dailyNewLimit: 1, newStudiedToday: 0 });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, "n1::c1");

  const now1 = new Date("2026-03-10T09:00:00.000Z");
  const updated1 = reviewCard(queue[0], 1, now1);
  deck.reviewCards = deck.reviewCards.map((c) => (c.id === updated1.id ? updated1 : c));
  deck.reviewLog.push({ id: "r1", cardId: updated1.id, noteId: "n1", grade: 1, fromState: "new", reviewedAt: now1.toISOString(), intervalAfter: updated1.interval, easeAfter: updated1.ease });

  queue = buildQueue(deck.reviewCards, now1, { dailyNewLimit: 1, newStudiedToday: countNewStudiedToday(deck.reviewLog, now1) });
  assert.equal(queue.length, 0, "daily new limit consumed and the lapsed card is due tomorrow");

  const tomorrow = new Date("2026-03-11T09:00:00.000Z");
  queue = buildQueue(deck.reviewCards, tomorrow, { dailyNewLimit: 1, newStudiedToday: countNewStudiedToday(deck.reviewLog, tomorrow) });
  assert.equal(queue.length, 2);
  assert.equal(queue[0].id, "n1::c1");
  assert.equal(queue[1].id, "n1::c2");

  const updated2 = reviewCard(queue[0], 3, tomorrow);
  deck.reviewCards = deck.reviewCards.map((c) => (c.id === updated2.id ? updated2 : c));
  deck.reviewLog.push({ id: "r2", cardId: updated2.id, noteId: "n1", grade: 3, fromState: "learning", reviewedAt: tomorrow.toISOString(), intervalAfter: updated2.interval, easeAfter: updated2.ease });
  assert.equal(updated2.state, "learning");
  assert.equal(updated2.interval, 1);
  assert.equal(updated2.reps, 1);

  const stats = computeStats(deck.notes, deck.reviewCards, deck.reviewLog, tomorrow);
  assert.equal(stats.totalNotes, 1);
  assert.equal(stats.totalCards, 2);
  assert.equal(stats.new, 1);
  assert.equal(stats.learning, 1);
  assert.equal(stats.dueToday, 0, "the graded card is scheduled for the next day, not the same day");
  assert.equal(stats.totalReviews, 2);
  assert.equal(stats.retentionPct, 50);
  assert.equal(stats.avgEase, 2.3);
  const forecast = buildForecast(deck.reviewCards, tomorrow, 7);
  assert.equal(forecast[0].count, 0);
  assert.equal(forecast[0].overdue, 0);
  assert.equal(forecast[1].count, 1);
});

/* ==================== Static shell contract & anti-slop scan ==================== */

const TOOL_DIR = new URL("../site/tools/flashcard-studio/", import.meta.url);
const INDEX_PATH = fileURLToPath(new URL("index.html", TOOL_DIR));
const APP_PATH = fileURLToPath(new URL("app.js", TOOL_DIR));
const TOOL_PATH = fileURLToPath(new URL("tool.js", TOOL_DIR));
const BANNED = ["TODO", "FIXME", "Lorem ipsum", "console.log(", "alert(", "prompt(", "confirm("];

test("flashcard-studio source files contain none of the hard-banned substrings", () => {
  for (const path of [INDEX_PATH, APP_PATH, TOOL_PATH]) {
    const text = readFileSync(path, "utf8");
    for (const needle of BANNED) {
      assert.equal(text.includes(needle), false, `${path} must not contain ${needle}`);
    }
  }
});

test("index.html satisfies the ForgeDesk shell, SEO, metadata, pricing, and related-slot contract", () => {
  const html = readFileSync(INDEX_PATH, "utf8");
  assert.match(html, /<title>Flashcard &amp; Spaced-Repetition Studio — Cloze, SM-2 &amp; Printable PDF \| ForgeDesk<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/forgedesk-7pd\.pages\.dev\/tools\/flashcard-studio\/" \/>/);
  assert.match(html, /<meta property="og:title"/);
  assert.match(html, /<meta property="og:description"/);
  assert.match(html, /<meta property="og:type" content="website"/);
  assert.match(html, /<meta property="og:url" content="https:\/\/forgedesk-7pd\.pages\.dev\/tools\/flashcard-studio\/"/);
  assert.match(html, /<meta name="description"/);
  assert.match(html, /<link rel="stylesheet" href="\/assets\/styles\.css" \/>/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(html, /<h1>Flashcard, Cloze &amp; Spaced-Repetition Study Studio<\/h1>/);
  assert.match(html, /<div id="fd-header-slot"><\/div>/);
  assert.match(html, /<main class="fd-container fd-wb-main">/);
  assert.match(html, /<div id="fd-footer-slot"><\/div>/);
  assert.ok(html.indexOf('id="fd-header-slot"') < html.indexOf("<main"));
  assert.ok(html.indexOf("</main>") < html.indexOf('id="fd-footer-slot"'));
  assert.match(html, /import \{ initShell \} from "\/assets\/shell\.js";/);
  assert.match(html, /import \{ icon \} from "\/assets\/icons\.js";/);
  assert.match(html, /import \{ initFlashcardStudio \} from "\.\/app\.js";/);
  assert.match(html, /initShell\(\{ toolSlug: "flashcard-studio" \}\)/);
  assert.match(html, /getElementById\("heroIcon"\)\.innerHTML = icon\("cards", "fd-icon-lg"\)/);
  assert.match(html, /<section class="fd-container" style="padding-top:32px"><div id="fd-related-slot"><\/div><\/section>/);
  assert.match(html, /class="fd-pro-banner fd-mt-24 no-print"/);
  assert.match(html, /href="\/pricing\/"/);
  assert.match(html, /Study &amp; Focus Planner Pack \(\$9\)/);
  assert.match(html, /Planned · not on sale yet/);
  assert.ok(!/<script[^>]+src=/.test(html), "no external runtime script tags");
  assert.ok(!/fonts\.googleapis|fonts\.gstatic|cdn\./i.test(html), "no external CDN or font links");
  assert.ok(!/https?:\/\//.test(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, "").replace(/<link rel="canonical"[^>]*>/, "").replace(/<meta property="og:url"[^>]*>/, "")), "no external runtime URLs outside metadata");
});

test("index.html JSON-LD parses and contains SoftwareApplication and FAQPage", () => {
  const html = readFileSync(INDEX_PATH, "utf8");
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match);
  const data = JSON.parse(match[1]);
  assert.equal(data["@context"], "https://schema.org");
  const types = data["@graph"].map((node) => node["@type"]);
  assert.ok(types.includes("SoftwareApplication"));
  assert.ok(types.includes("FAQPage"));
  const faq = data["@graph"].find((node) => node["@type"] === "FAQPage");
  assert.ok(faq.mainEntity.length >= 6);
  const visibleFaqCount = (html.match(/<details>/g) || []).length;
  assert.equal(faq.mainEntity.length, visibleFaqCount);
  for (const entry of faq.mainEntity) {
    assert.ok(entry.name && entry.acceptedAnswer.text);
  }
  const app = data["@graph"].find((node) => node["@type"] === "SoftwareApplication");
  assert.equal(app.offers.price, "0");
  assert.equal(app.url, "https://forgedesk-7pd.pages.dev/tools/flashcard-studio/");
});

test("app.js and index.html wiring references every interactive element id", () => {
  const html = readFileSync(INDEX_PATH, "utf8");
  const app = readFileSync(APP_PATH, "utf8");
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const referenced = new Set([...app.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]));
  const dynamicIds = new Set(["studyCard"]);
  for (const id of referenced) {
    assert.ok(ids.has(id) || dynamicIds.has(id), `app.js references #${id} which must exist in index.html or be rendered dynamically`);
  }
  for (const required of ["heroIcon", "fcTabs", "studyStage", "studyControls", "noteForm", "importDropzone", "importText", "btnExportPdf", "forecastChart", "fd-related-slot"]) {
    assert.ok(ids.has(required), `index.html must include #${required}`);
  }
});
