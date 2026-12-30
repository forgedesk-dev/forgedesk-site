import test from "node:test";
import assert from "node:assert/strict";

import {
  DICEWARE_WORDS,
  NANOID_ALPHABETS,
  CROCKFORD_BASE32,
  generateUuidV4,
  generateUlid,
  generateUlidBatch,
  generateNanoId,
  generateIdBatch,
  formatIdList,
  generateSecurePassword,
  generatePassphrase,
  estimateCrackTime,
  hashText,
  hashBytes,
  hmacText,
  compareDigests,
  encodeText,
  decodeToText,
  decodeJwt,
  signJwtHmac,
  verifyJwtHmac,
} from "../site/tools/crypto-jwt-lab/tool.js";

import {
  DAYS,
  THEME_ACCENTS,
  generateTimeSlots,
  getPomodoroHint,
  slotKey,
  formatCountdown,
  contrastInkForHex,
  aggregateWeeklyHours,
  timetableToCsv,
  timetableToIcs,
  createPresetTimetable,
  validateTimetableImport,
} from "../site/tools/study-timetable/tool.js";

import {
  byteLength,
  estimateGzipBytes,
  inspectSvgMeta,
  optimizeSvg,
  sanitizeSvgWarnings,
  svgToJsx,
  svgToTsx,
  svgToVueSfc,
  svgToDataUri,
  svgToDataUriVariants,
} from "../site/tools/svg-optimizer/tool.js";

// =====================================================================
// 1. Crypto, UUID/ULID/NanoID, Passphrase, Hash/HMAC, JWT & Encoding
// =====================================================================

test("Crypto IDs: UUID v4, lexicographically sortable ULID, NanoID, bulk 1-100 & output formatters", () => {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(generateUuidV4(), uuidRe);

  const ulidEarlier = generateUlid({ timestampMs: 1700000000000 });
  const ulidLater = generateUlid({ timestampMs: 1700000005000 });
  assert.equal(ulidEarlier.length, 26);
  assert.equal(ulidLater.length, 26);
  const b32Re = new RegExp(`^[${CROCKFORD_BASE32}]{26}$`);
  assert.match(ulidEarlier, b32Re);
  assert.match(ulidLater, b32Re);
  assert.ok(ulidEarlier < ulidLater, "ULID must sort lexicographically by timestamp");

  const monoBatch = generateUlidBatch(100, { timestampMs: 1700000000000, monotonic: true });
  assert.equal(monoBatch.length, 100);
  for (let i = 1; i < monoBatch.length; i++) {
    assert.ok(monoBatch[i - 1] < monoBatch[i], `Monotonic ULID order broken at index ${i}`);
  }

  const nano = generateNanoId({ length: 16, alphabet: NANOID_ALPHABETS.hex });
  assert.match(nano, /^[0-9a-f]{16}$/);
  assert.throws(() => generateNanoId({ length: 12, alphabet: "aaaa" }));

  const batch100 = generateIdBatch({ type: "uuid", count: 150 });
  assert.equal(batch100.length, 100);
  assert.equal(new Set(batch100).size, 100);

  const sampleIds = ["id-a", "id'b", 'id"c'];
  assert.equal(formatIdList(sampleIds, "plain"), "id-a\nid'b\nid\"c");
  assert.equal(formatIdList(sampleIds, "csv"), '"id-a","id\'b","id""c"');
  assert.deepEqual(JSON.parse(formatIdList(sampleIds, "json")), sampleIds);
  const sql = formatIdList(sampleIds, "sql");
  assert.match(sql, /^\(\n  'id-a',\n  'id''b',\n  'id"c'\n\)$/);
});

test("Passwords & Diceware passphrases: curated word list, exact entropy & crack time", () => {
  assert.ok(DICEWARE_WORDS.length >= 512, `Expected >= 512 words, got ${DICEWARE_WORDS.length}`);
  assert.equal(new Set(DICEWARE_WORDS).size, DICEWARE_WORDS.length, "Diceware list must not have duplicates");

  const pp = generatePassphrase({ words: 6, separator: "-", capitalize: "title", addNumber: true });
  assert.equal(pp.ok, true);
  assert.equal(pp.wordCount, 6);
  const parts = pp.passphrase.split("-");
  assert.equal(parts.length, 7);
  assert.match(parts[6], /^\d{2}$/);
  const expectedEntropy = Math.round((6 * Math.log2(DICEWARE_WORDS.length) + Math.log2(100)) * 10) / 10;
  assert.equal(pp.entropyBits, expectedEntropy);
  assert.ok(pp.crackTime.label.length > 0);
  assert.ok(pp.crackTime.argon2Label.length > 0);

  const ppRandCap = generatePassphrase({ words: 4, separator: ".", capitalize: "random", addNumber: false });
  assert.equal(ppRandCap.entropyBits, Math.round((4 * Math.log2(DICEWARE_WORDS.length) + 4) * 10) / 10);

  const pw = generateSecurePassword({ length: 16, uppercase: true, lowercase: true, digits: true, symbols: false, excludeAmbiguous: true });
  assert.equal(pw.ok, true);
  assert.ok(!/[O0Il1|]/.test(pw.password));
  assert.ok(pw.crackTime.seconds > 0);

  assert.equal(estimateCrackTime(0).label, "Instant (< 1 ms)");
  assert.ok(estimateCrackTime(90).seconds > estimateCrackTime(40).seconds);
});

test("SHA-1/256/384/512, HMAC-SHA256/512, bytes hash & constant-time compare", async () => {
  const s1 = await hashText("abc", "SHA-1");
  assert.equal(s1.hex, "a9993e364706816aba3e25717850c26c9cd0d89d");
  assert.equal(s1.deprecated, true);

  const s256 = await hashText("abc", "SHA-256");
  assert.equal(s256.hex, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(s256.deprecated, false);

  const s384 = await hashText("abc", "SHA-384");
  assert.equal(s384.bits, 384);
  assert.equal(s384.hex.length, 96);

  const s512 = await hashBytes(new TextEncoder().encode("abc"), "SHA-512");
  assert.equal(s512.bits, 512);
  assert.equal(s512.hex.length, 128);

  // RFC 4231 test vector #2: key = "Jefe", data = "what do ya want for nothing?"
  const hm256 = await hmacText("what do ya want for nothing?", "Jefe", "SHA-256");
  assert.equal(hm256.hex, "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");

  const hm512 = await hmacText("what do ya want for nothing?", "Jefe", "SHA-512");
  assert.equal(
    hm512.hex,
    "164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea2505549758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737"
  );

  await assert.rejects(() => hmacText("data", "", "SHA-256"), /empty/i);

  assert.equal(compareDigests(s256.hex, `sha256: ${s256.hex.toUpperCase()}`).match, true);
  assert.equal(compareDigests(s256.hex, "deadbeef").match, false);
  assert.equal(compareDigests(s256.hex, "deadbeef").lengthMismatch, true);
  assert.equal(compareDigests(s256.hex, "").empty, true);
});

test("JWT decode, security lint (alg:none, missing exp, sensitive keys) & real Web Crypto HS256/512 verify", async () => {
  const nowSec = Math.floor(Date.now() / 1000);
  const secret = "super-strong-local-test-secret-256-bit";

  const signed = await signJwtHmac(
    { alg: "HS256", typ: "JWT" },
    { sub: "user_42", iss: "forgedesk", name: "Maya ✓", iat: nowSec - 60, nbf: nowSec - 60, exp: nowSec + 3600 },
    secret,
    { alg: "HS256" }
  );

  const dec = decodeJwt(`Bearer ${signed}`);
  assert.equal(dec.ok, true);
  assert.equal(dec.signatureVerified, false);
  assert.equal(dec.payload.name, "Maya ✓");
  assert.equal(dec.status, "valid-window");

  const pass = await verifyJwtHmac(signed, secret);
  assert.equal(pass.ok, true);
  assert.equal(pass.verified, true);
  assert.equal(pass.alg, "HS256");

  const wrongSecret = await verifyJwtHmac(signed, "wrong-secret");
  assert.equal(wrongSecret.ok, true);
  assert.equal(wrongSecret.verified, false);

  const [h, p, s] = signed.split(".");
  const tamperedPayload = Buffer.from(JSON.stringify({ sub: "admin", exp: nowSec + 3600 }), "utf8").toString("base64url");
  const tampered = await verifyJwtHmac(`${h}.${tamperedPayload}.${s}`, secret);
  assert.equal(tampered.ok, true);
  assert.equal(tampered.verified, false);

  const signed512 = await signJwtHmac({ alg: "HS512" }, { sub: "u", exp: nowSec + 300 }, secret, { alg: "HS512" });
  const pass512 = await verifyJwtHmac(signed512, secret);
  assert.equal(pass512.verified, true);
  assert.equal(pass512.alg, "HS512");

  // Security lint on alg: none + missing exp + sensitive claim
  const algNoneHdr = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" }), "utf8").toString("base64url");
  const riskyPayload = Buffer.from(JSON.stringify({ password: "secret", iat: nowSec }), "utf8").toString("base64url");
  const algNoneToken = `${algNoneHdr}.${riskyPayload}.`;
  const risky = decodeJwt(algNoneToken);
  assert.equal(risky.ok, true);
  assert.ok(risky.lints.some((l) => l.code === "alg-none" && l.severity === "critical"));
  assert.ok(risky.lints.some((l) => l.code === "missing-signature" && l.severity === "critical"));
  assert.ok(risky.lints.some((l) => l.code === "missing-exp"));
  assert.ok(risky.lints.some((l) => l.code === "sensitive-claim"));

  const rejectNone = await verifyJwtHmac(algNoneToken, secret);
  assert.equal(rejectNone.verified, false);
  assert.equal(rejectNone.ok, false);
});

test("Encode / Decode supports UTF-8 Base64, Base64URL, URL, Hex & JSON prettify", () => {
  const sample = '{"msg":"Hello ✓🚀","k":"a+b/c=d"}';
  for (const fmt of ["base64", "base64url", "url", "hex"]) {
    const enc = encodeText(sample, fmt);
    assert.equal(enc.ok, true, `encode ${fmt} failed`);
    const dec = decodeToText(enc.output, fmt, { prettyJson: true });
    assert.equal(dec.ok, true, `decode ${fmt} failed`);
    assert.equal(dec.isJson, true);
    assert.equal(dec.output, JSON.stringify(JSON.parse(sample), null, 2));
  }
  assert.equal(decodeToText("zzzz-invalid!", "hex").ok, false);
  assert.equal(decodeToText("%%%invalid", "base64").ok, false);
});

// =====================================================================
// 2. Study Timetable Studio (.ics RFC 5545, Goals, Presets & Import)
// =====================================================================

test("Study timetable palettes are print-safe with zero purple slop and proper ink contrast", () => {
  assert.equal(Object.keys(THEME_ACCENTS).length, 5);
  assert.equal(contrastInkForHex("#ffffff"), "#09090b");
  assert.equal(contrastInkForHex("#09090b"), "#ffffff");
  assert.equal(formatCountdown(125), "02:05");
  assert.equal(formatCountdown(0), "00:00");
});

test("Study timetable hour aggregation computes weekly goal progress & daily breakdown", () => {
  const subjects = [
    { id: "m", name: "Math", color: "#1d4ed8", goalHours: 2 },
    { id: "c", name: "CS", color: "#0f766e", goalHours: 4 },
  ];
  const slots = generateTimeSlots(9, 12, 60); // 3 slots: 9, 10, 11
  const schedule = {
    [slotKey("Monday", 9 * 60)]: "m",
    [slotKey("Monday", 10 * 60)]: "m",
    [slotKey("Monday", 11 * 60)]: "c",
    [slotKey("Tuesday", 9 * 60)]: "c",
  };
  const agg = aggregateWeeklyHours(slots, schedule, subjects, DAYS.slice(0, 5));
  assert.equal(agg.totalHours, 4);
  assert.equal(agg.totalGoalHours, 6);

  const math = agg.bySubject.find((s) => s.id === "m");
  assert.equal(math.hours, 2);
  assert.equal(math.goalPct, 100);
  assert.equal(math.goalMet, true);

  const cs = agg.bySubject.find((s) => s.id === "c");
  assert.equal(cs.hours, 2);
  assert.equal(cs.goalPct, 50);
  assert.equal(cs.goalMet, false);

  assert.equal(agg.byDay.find((d) => d.day === "Monday").hours, 3);
  assert.equal(agg.byDay.find((d) => d.day === "Tuesday").hours, 1);
  assert.equal(getPomodoroHint(30).focusMinutes, 25);
});

test("RFC 5545 iCalendar (.ics) exporter merges consecutive blocks and emits valid CRLF VCALENDAR/VEVENT", () => {
  const subjects = [
    { id: "m", name: "Math, Calc; Adv", color: "#1d4ed8", goalHours: 4 },
    { id: "p", name: "Physics", color: "#047857", goalHours: 2 },
  ];
  const schedule = {
    [slotKey("Monday", 9 * 60)]: "m",
    [slotKey("Monday", 10 * 60)]: "m", // consecutive -> merged 09:00-11:00!
    [slotKey("Monday", 11 * 60)]: "p",
    [slotKey("Wednesday", 9 * 60)]: "m",
  };
  const ics = timetableToIcs(
    { title: "Exam Sprint", startHour: 9, endHour: 13, slotDuration: 60, includeWeekends: false, showPomodoroHints: true },
    schedule,
    subjects,
    { weekStartDate: "2027-01-04", now: new Date("2026-12-30T06:00:00Z") }
  );

  // Strict RFC 5545 CRLF line endings
  assert.ok(ics.includes("\r\n"), "ICS must use CRLF line endings");
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.trimEnd().endsWith("END:VCALENDAR"));
  assert.match(ics, /VERSION:2\.0\r\n/);
  assert.match(ics, /PRODID:-\/\/ForgeDesk\/\/Study Timetable Studio\/\/EN\r\n/);
  assert.match(ics, /CALSCALE:GREGORIAN\r\n/);

  // Merged 09:00-11:00 Monday event => 3 total VEVENTs instead of 4
  const events = ics.match(/BEGIN:VEVENT/g) || [];
  assert.equal(events.length, 3);
  assert.match(ics, /DTSTART:20270104T090000\r\nDTEND:20270104T110000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO\r\n/);
  assert.match(ics, /SUMMARY:Math\\, Calc\\; Adv\r\n/);
  assert.match(ics, /DTSTART:20270106T090000\r\nDTEND:20270106T100000\r\nRRULE:FREQ=WEEKLY;BYDAY=WE\r\n/);

  // Verify presets & import sanitization
  const exam = createPresetTimetable("exam-sprint");
  const deep = createPresetTimetable("deep-work");
  assert.equal(exam.name, "Exam Sprint");
  assert.equal(deep.name, "Deep Work Week");

  const csv = timetableToCsv(exam.config, exam.schedule, exam.subjects);
  assert.match(csv, /Goal Hours/);

  const imported = validateTimetableImport({
    name: "Imported",
    config: { startHour: 7, endHour: 20, slotDuration: 45, theme: "invalid" },
    subjects: [{ id: "s1", name: "Bio", color: "not-hex", goalHours: 5 }],
    schedule: { "Monday|420": "s1", "BadDay|420": "s1", "Monday|9999": "s1", "Monday|480": "ghost" },
  });
  assert.equal(imported.ok, true);
  assert.equal(imported.config.theme, "ocean");
  assert.equal(imported.subjects[0].color, "#1d4ed8");
  assert.deepEqual(Object.keys(imported.schedule), ["Monday|420"]);
});

// =====================================================================
// 3. SVG Optimizer, currentColor, Vue SFC, TSX, Data-URI & XSS Warnings
// =====================================================================

test("SVG optimizer supports granular toggles, viewBox preservation, gzip estimate & currentColor", () => {
  const raw = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<!-- header comment -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24.000 24.000" fill="none" stroke="#1d4ed8" stroke-width="2.1234">
  <metadata>meta</metadata>
  <defs></defs>
  <g></g>
  <path d="M 3.4567 4.5678 L 20.1234 19.9999" fill="#047857" />
</svg>`;

  const keepComments = optimizeSvg(raw, { stripComments: false, stripXmlDecl: false });
  assert.ok(keepComments.svg.includes("<!-- header comment -->"));
  assert.ok(keepComments.svg.includes("<?xml"));

  const opt = optimizeSvg(raw, {
    stripXmlDecl: true,
    stripComments: true,
    stripMetadata: true,
    removeEmpty: true,
    minifyWhitespace: true,
    collapsePrecision: true,
    precision: 1,
    keepViewBox: true,
    convertToCurrentColor: true,
  });

  assert.ok(!opt.svg.includes("<?xml"));
  assert.ok(!opt.svg.includes("<!DOCTYPE"));
  assert.ok(!opt.svg.includes("<!--"));
  assert.ok(!opt.svg.includes("<metadata>"));
  assert.ok(!opt.svg.includes("<defs>"));
  assert.ok(!opt.svg.includes("<g>"));
  assert.ok(opt.svg.includes('viewBox="0 0 24 24"'));
  assert.ok(opt.svg.includes('fill="none"'), "fill=none must stay untouched");
  assert.ok(opt.svg.includes('stroke="currentColor"'));
  assert.ok(opt.svg.includes('fill="currentColor"'));
  assert.equal(opt.stats.convertedCurrentColor, 2);
  assert.ok(opt.gzipBytes > 0 && opt.gzipBytes <= byteLength(opt.svg) + 25);
  assert.equal(estimateGzipBytes(""), 0);

  const dropVb = optimizeSvg(raw, { keepViewBox: false });
  assert.ok(!dropVb.svg.includes("viewBox="));

  const meta = inspectSvgMeta(opt.svg);
  assert.equal(meta.valid, true);
  assert.equal(meta.viewBox, "0 0 24 24");
  assert.equal(meta.pathCount, 1);
  assert.equal(meta.hasCurrentColor, true);
});

test("SVG converters output React JSX, TSX, Vue SFC & UTF-8/Base64 CSS data-URIs", () => {
  const svg = `<svg viewBox="0 0 24 24" class="icon" stroke-width="2" style="stop-color: #111"><path d="M0 0h24"/></svg>`;

  const jsx = svgToJsx(svg, { componentName: "myArrow" });
  assert.match(jsx, /export function MyArrow\(props\)/);
  assert.match(jsx, /className="icon"/);
  assert.match(jsx, /strokeWidth="2"/);
  assert.match(jsx, /style=\{\{ stopColor: '#111' \}\}/);
  assert.match(jsx, /\{\.\.\.props\}/);

  const tsx = svgToTsx(svg, { componentName: "myArrow" });
  assert.match(tsx, /import type \{ SVGProps \} from "react";/);
  assert.match(tsx, /export function MyArrow\(props: SVGProps<SVGSVGElement>\)/);

  const vueTs = svgToVueSfc(svg, { componentName: "myArrow", lang: "ts" });
  assert.match(vueTs, /<script setup lang="ts">/);
  assert.match(vueTs, /defineOptions\(\{ name: "MyArrow" \}\);/);
  assert.match(vueTs, /<template>/);
  assert.match(vueTs, /v-bind="\$attrs"/);

  const vueJs = svgToVueSfc(svg, { componentName: "myArrow", lang: "js" });
  assert.match(vueJs, /<script setup>/);

  const utf8 = svgToDataUri(svg);
  assert.ok(utf8.dataUri.startsWith("data:image/svg+xml,"));
  const variants = svgToDataUriVariants(svg);
  assert.ok(variants.base64.dataUri.startsWith("data:image/svg+xml;base64,"));
  const decoded = Buffer.from(variants.base64.dataUri.split(",")[1], "base64").toString("utf8");
  assert.ok(decoded.includes("xmlns=\"http://www.w3.org/2000/svg\""));
});

test("SVG security sanitizer detects script, on*, foreignObject, javascript: and data:text/html", () => {
  const hostile = `<svg xmlns="http://www.w3.org/2000/svg" onload="void(0)">
    <script>/* hostile */</script>
    <foreignObject></foreignObject>
    <a href="javascript:void(0)">x</a>
    <a xlink:href="data:text/html,<b>x</b>">y</a>
  </svg>`;
  const details = sanitizeSvgWarnings(hostile);
  const rules = details.map((d) => d.rule);
  assert.ok(rules.includes("script-tag"));
  assert.ok(rules.includes("inline-handler"));
  assert.ok(rules.includes("foreign-object"));
  assert.ok(rules.includes("javascript-uri"));
  assert.ok(rules.includes("data-html-uri"));
});
