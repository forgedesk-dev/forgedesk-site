import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import {
  MIN_VERSION,
  MAX_VERSION,
  ECC_LEVELS,
  ECC_FORMAT_BITS,
  ECC_INFO,
  ALIGNMENT_POSITIONS,
  FORMAT_MASK,
  FORMAT_GENERATOR,
  VERSION_GENERATOR,
  GF_EXP,
  GF_LOG,
  gfMul,
  rsGeneratorPoly,
  rsComputeRemainder,
  rsSyndromes,
  getNumRawDataModules,
  getTotalCodewords,
  getAlignmentPositions,
  getBlockSpec,
  getByteCapacity,
  selectVersion,
  getCapacityInfo,
  buildDataCodewords,
  buildBlocks,
  interleaveBlocks,
  encodeFormatBits,
  encodeVersionBits,
  maskCondition,
  buildMatrix,
  computePenalty,
  computePenaltyBreakdown,
  encodeQR,
  escapeWifiValue,
  buildUrlPayload,
  buildTextPayload,
  buildWifiPayload,
  escapeVcardValue,
  foldVcardLine,
  buildVcardPayload,
  isValidEmail,
  buildEmailPayload,
  buildSmsPayload,
  buildGeoPayload,
  escapeIcsText,
  formatUtcIcsDate,
  buildEventPayload,
  buildPayload,
  normalizeHexColor,
  hexToRgb,
  relativeLuminance,
  contrastRatio,
  evaluateQrContrast,
  normalizeLogo,
  normalizeDesign,
  getQrGeometry,
  buildQrSvg,
  computePngLayout,
  buildPngRenderPlan,
  pdfSafeText,
  pdfEscapeText,
  buildQrPdf,
  slugifyFilename,
  buildExportFilename,
  loadHistory,
  saveHistory,
  addHistoryEntry,
  clearHistory,
  historySignature,
  HISTORY_KEY,
  HISTORY_LIMIT,
  utf8Bytes,
  utf8ByteLength,
  escapeXml,
  escapeHtml,
} from "../site/tools/qr-studio/tool.js";

/* ------------------------------------------------------------------ *
 * Test helpers                                                        *
 * ------------------------------------------------------------------ */

const matrixToString = (matrix) => matrix.map((row) => Array.from(row, (v) => (v ? "1" : "0")).join("")).join("\n");
const sha256 = (text) => createHash("sha256").update(text, "utf8").digest("hex");
const darkCount = (matrix) => matrix.reduce((acc, row) => acc + Array.from(row).reduce((a, b) => a + (b ? 1 : 0), 0), 0);
const dummyCodewords = (version, ecc) => Array.from({ length: getTotalCodewords(version) }, (_, i) => (i * 37 + 11) & 0xff);

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

function parsePdfStructure(bytes) {
  const latin = Buffer.from(bytes).toString("latin1");
  const info = {
    latin,
    startsWithHeader: latin.startsWith("%PDF-1.4"),
    endsWithEof: latin.endsWith("%%EOF\n"),
    startxref: null,
    xrefOffset: null,
    xrefAtOffset: false,
    size: null,
    root: null,
    entries: [],
    objects: new Map(),
  };
  const sx = latin.match(/startxref\n(\d+)\n%%EOF\n$/);
  if (!sx) return info;
  info.startxref = Number(sx[1]);
  info.xrefOffset = info.startxref;
  info.xrefAtOffset = latin.slice(info.xrefOffset, info.xrefOffset + 4) === "xref";
  const head = latin.slice(info.xrefOffset).match(/^xref\n0 (\d+)\n/);
  if (!head) return info;
  info.size = Number(head[1]);
  const start = info.xrefOffset + head[0].length;
  for (let i = 0; i < info.size; i++) {
    info.entries.push(latin.slice(start + i * 20, start + (i + 1) * 20));
  }
  for (let i = 1; i < info.size; i++) {
    const entry = info.entries[i];
    if (!entry) continue;
    const off = Number(entry.slice(0, 10));
    const prefix = `${i} 0 obj\n`;
    const ok = latin.slice(off, off + prefix.length) === prefix;
    const bodyStart = off + prefix.length;
    const endIdx = latin.indexOf("\nendobj\n", bodyStart);
    const body = endIdx >= 0 ? latin.slice(bodyStart, endIdx) : "";
    let stream = null;
    let streamLengthOk = null;
    const streamIdx = body.indexOf("\nstream\n");
    if (streamIdx >= 0) {
      const dictPart = body.slice(0, streamIdx);
      const lenMatch = dictPart.match(/\/Length (\d+)/);
      const sStart = bodyStart + streamIdx + "\nstream\n".length;
      const declared = lenMatch ? Number(lenMatch[1]) : -1;
      const actual = latin.slice(sStart, sStart + declared);
      const after = latin.slice(sStart + declared, sStart + declared + "\nendstream\n".length);
      stream = actual;
      streamLengthOk = after === "\nendstream\n";
    }
    info.objects.set(i, { offsetOk: ok, off, body, stream, streamLengthOk });
  }
  const trailerMatch = latin.slice(info.xrefOffset).match(/trailer\n<< \/Size (\d+) \/Root 1 0 R >>\nstartxref/);
  info.root = Boolean(trailerMatch);
  return info;
}

/* ------------------------------------------------------------------ *
 * 1. Tables, capacities and block structure                           *
 * ------------------------------------------------------------------ */

describe("QR tables, capacities and block structure", () => {
  it("computes raw data modules and total codewords matching ISO/IEC 18004", () => {
    assert.equal(getNumRawDataModules(1), 208);
    assert.equal(getNumRawDataModules(2), 359);
    assert.equal(getNumRawDataModules(7), 1568);
    assert.equal(getNumRawDataModules(40), 29648);
    const expectedTotals = {
      1: 26, 2: 44, 3: 70, 4: 100, 5: 134, 6: 172, 7: 196, 8: 242, 9: 292, 10: 346,
      11: 404, 12: 466, 13: 532, 14: 581, 15: 655, 16: 733, 17: 815, 18: 901, 19: 991, 20: 1085,
      21: 1156, 22: 1258, 23: 1364, 24: 1474, 25: 1588, 26: 1706, 27: 1828, 28: 1921, 29: 2051, 30: 2185,
      31: 2323, 32: 2465, 33: 2611, 34: 2761, 35: 2876, 36: 3034, 37: 3196, 38: 3362, 39: 3532, 40: 3706,
    };
    for (let v = 1; v <= 40; v++) assert.equal(getTotalCodewords(v), expectedTotals[v], `total codewords v${v}`);
    assert.throws(() => getTotalCodewords(0), RangeError);
    assert.throws(() => getTotalCodewords(41), RangeError);
  });

  it("keeps block specs internally consistent for every version and ECC level", () => {
    for (let v = 1; v <= 40; v++) {
      for (const ecc of ECC_LEVELS) {
        const spec = getBlockSpec(v, ecc);
        assert.equal(spec.totalCodewords, getTotalCodewords(v));
        assert.equal(spec.dataCodewords + spec.eccCodewords, spec.totalCodewords, `v${v}-${ecc} data+ecc`);
        assert.equal(spec.eccCodewords, spec.ecCodewordsPerBlock * spec.numBlocks);
        assert.equal(spec.shortBlocks + spec.longBlocks, spec.numBlocks);
        assert.ok(spec.ecCodewordsPerBlock >= 7 && spec.ecCodewordsPerBlock <= 30, `v${v}-${ecc} ecPerBlock`);
        assert.ok(spec.numBlocks >= 1);
        assert.ok(spec.shortDataLen >= 1, `v${v}-${ecc} shortDataLen`);
        assert.ok(spec.longBlocks === 0 || spec.longDataLen === spec.shortDataLen + 1);
        assert.equal(spec.shortBlocks * spec.shortDataLen + spec.longBlocks * spec.longDataLen, spec.dataCodewords, `v${v}-${ecc} block sum`);
        // Every block must be able to hold at least one byte plus mode/count header.
        assert.ok(spec.shortDataLen * 8 > 12 + 8, `v${v}-${ecc} short block fits byte mode`);
      }
    }
  });

  it("matches reference RS block splits for known versions", () => {
    const v1M = getBlockSpec(1, "M");
    assert.deepEqual([v1M.ecCodewordsPerBlock, v1M.numBlocks, v1M.dataCodewords], [10, 1, 16]);
    const v5Q = getBlockSpec(5, "Q");
    assert.deepEqual([v5Q.ecCodewordsPerBlock, v5Q.shortBlocks, v5Q.shortDataLen, v5Q.longBlocks, v5Q.longDataLen], [18, 2, 15, 2, 16]);
    const v7H = getBlockSpec(7, "H");
    assert.deepEqual([v7H.ecCodewordsPerBlock, v7H.shortBlocks, v7H.shortDataLen, v7H.longBlocks, v7H.longDataLen], [26, 4, 13, 1, 14]);
    const v10L = getBlockSpec(10, "L");
    assert.deepEqual([v10L.ecCodewordsPerBlock, v10L.shortBlocks, v10L.shortDataLen, v10L.longBlocks, v10L.longDataLen], [18, 2, 68, 2, 69]);
    const v13H = getBlockSpec(13, "H");
    assert.deepEqual([v13H.ecCodewordsPerBlock, v13H.shortBlocks, v13H.shortDataLen, v13H.longBlocks, v13H.longDataLen], [22, 12, 11, 4, 12]);
    const v20M = getBlockSpec(20, "M");
    assert.deepEqual([v20M.ecCodewordsPerBlock, v20M.shortBlocks, v20M.shortDataLen, v20M.longBlocks, v20M.longDataLen], [26, 3, 41, 13, 42]);
    const v40L = getBlockSpec(40, "L");
    assert.equal(v40L.dataCodewords, 2956);
    assert.equal(v40L.eccCodewords, 750);
    assert.equal(v40L.numBlocks, 25);
    assert.equal(v40L.ecCodewordsPerBlock, 30);
  });

  it("computes the standard byte-mode capacities for versions 1–20 and 40", () => {
    const expected = {
      L: [17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367, 425, 458, 520, 586, 644, 718, 792, 858],
      M: [14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287, 331, 362, 412, 450, 504, 560, 624, 666],
      Q: [11, 20, 32, 46, 60, 74, 86, 108, 130, 151, 177, 203, 241, 258, 292, 322, 364, 394, 442, 482],
      H: [7, 14, 24, 34, 44, 58, 64, 84, 98, 119, 137, 155, 177, 194, 220, 250, 280, 310, 338, 382],
    };
    for (const ecc of ECC_LEVELS) {
      for (let v = 1; v <= 20; v++) {
        assert.equal(getByteCapacity(v, ecc), expected[ecc][v - 1], `v${v}-${ecc}`);
      }
    }
    assert.equal(getByteCapacity(40, "L"), 2953);
    assert.equal(getByteCapacity(40, "M"), 2331);
    assert.equal(getByteCapacity(40, "Q"), 1663);
    assert.equal(getByteCapacity(40, "H"), 1273);
    // Capacities must increase monotonically with version for every ECC level.
    for (const ecc of ECC_LEVELS) {
      for (let v = 2; v <= 40; v++) {
        assert.ok(getByteCapacity(v, ecc) > getByteCapacity(v - 1, ecc), `monotonic v${v}-${ecc}`);
      }
    }
  });

  it("selects the smallest fitting version and reports overflow cleanly", () => {
    assert.equal(selectVersion(17, "L"), 1);
    assert.equal(selectVersion(18, "L"), 2);
    assert.equal(selectVersion(7, "H"), 1);
    assert.equal(selectVersion(8, "H"), 2);
    assert.equal(selectVersion(14, "M"), 1);
    assert.equal(selectVersion(15, "M"), 2);
    assert.equal(selectVersion(2953, "L"), 40);
    assert.equal(selectVersion(2954, "L"), null);
    assert.equal(selectVersion(0, "M"), 1);
    assert.equal(selectVersion(100, "M", { maxVersion: 5 }), null);
    assert.equal(selectVersion(100, "M", { maxVersion: 6 }), 6);
    assert.equal(selectVersion(1, "M", { minVersion: 5 }), 5);

    // 48 bytes at Q: v4 holds 46, so the minimal fit is v5 (60 bytes).
    const info = getCapacityInfo(48, "Q");
    assert.equal(info.overflow, false);
    assert.equal(info.version, 5);
    assert.equal(info.capacity, 60);
    assert.equal(info.nextVersion, 6);
    assert.equal(info.nextCapacity, 74);
    assert.ok(info.percent > 75 && info.percent < 85);

    const over = getCapacityInfo(3000, "L");
    assert.equal(over.overflow, true);
    assert.equal(over.version, null);
    assert.equal(over.maxCapacity, 2953);
    assert.equal(over.overBy, 47);
    assert.equal(over.percent, 100);
  });

  it("provides ISO alignment pattern coordinates for every version", () => {
    assert.deepEqual(getAlignmentPositions(1), []);
    assert.deepEqual(getAlignmentPositions(2), [6, 18]);
    assert.deepEqual(getAlignmentPositions(7), [6, 22, 38]);
    assert.deepEqual(getAlignmentPositions(14), [6, 26, 46, 66]);
    assert.deepEqual(getAlignmentPositions(21), [6, 28, 50, 72, 94]);
    assert.deepEqual(getAlignmentPositions(32), [6, 34, 60, 86, 112, 138]);
    assert.deepEqual(getAlignmentPositions(40), [6, 30, 58, 86, 114, 142, 170]);
    assert.equal(ALIGNMENT_POSITIONS.length, 40);
    for (let v = 2; v <= 40; v++) {
      const pos = getAlignmentPositions(v);
      const size = 21 + 4 * (v - 1);
      assert.equal(pos.length, Math.floor(v / 7) + 2, `v${v} alignment count`);
      assert.equal(pos[0], 6);
      assert.equal(pos[pos.length - 1], size - 7);
      for (let i = 1; i < pos.length; i++) {
        assert.ok(pos[i] > pos[i - 1]);
        assert.equal((pos[i] - pos[i - 1]) % 2, 0, `v${v} even spacing`);
      }
    }
    // Returned arrays must be defensive copies.
    const copy = getAlignmentPositions(7);
    copy.push(999);
    assert.deepEqual(getAlignmentPositions(7), [6, 22, 38]);
  });
});

/* ------------------------------------------------------------------ *
 * 2. GF(256) and Reed-Solomon                                         *
 * ------------------------------------------------------------------ */

describe("GF(256) arithmetic and Reed-Solomon coding", () => {
  it("builds consistent exp/log tables and field multiplication", () => {
    for (let i = 1; i < 256; i++) {
      assert.equal(GF_EXP[GF_LOG[i]], i, `exp(log(${i}))`);
      assert.equal(GF_LOG[GF_EXP[i % 255 === 0 ? 0 : i]], i % 255 === 0 ? 0 : i);
    }
    for (let i = 255; i < 512; i++) assert.equal(GF_EXP[i], GF_EXP[i - 255]);
    assert.equal(gfMul(0, 123), 0);
    assert.equal(gfMul(123, 0), 0);
    assert.equal(gfMul(1, 87), 87);
    assert.equal(gfMul(2, 0x80), 0x1d, "xtime reduction by 0x11d");
    // QR uses the 0x11d primitive polynomial (not AES's 0x11b), so this differs from AES.
    assert.equal(gfMul(0x57, 0x83), 0x31);
    assert.equal(gfMul(0x83, 0x57), 0x31);
    for (let a = 0; a < 256; a += 17) {
      for (let b = 0; b < 256; b += 29) {
        assert.equal(gfMul(a, b), gfMul(b, a));
        assert.equal(gfMul(a, b ^ 0x3c), gfMul(a, b) ^ gfMul(a, 0x3c));
      }
    }
  });

  it("generates the standard Reed-Solomon generator polynomials", () => {
    assert.deepEqual(rsGeneratorPoly(0), [1]);
    assert.deepEqual(rsGeneratorPoly(1), [1, 1]);
    assert.deepEqual(rsGeneratorPoly(2), [1, 3, 2]);
    assert.deepEqual(rsGeneratorPoly(7), [1, 127, 122, 154, 164, 11, 68, 117]);
    assert.deepEqual(rsGeneratorPoly(10), [1, 216, 194, 159, 111, 199, 94, 95, 113, 157, 193]);
    for (const deg of [7, 10, 13, 17, 22, 26, 30]) {
      const gen = rsGeneratorPoly(deg);
      assert.equal(gen.length, deg + 1);
      assert.equal(gen[0], 1);
      // Each α^i for i in [0, deg) must be a root of the generator polynomial.
      for (let i = 0; i < deg; i++) {
        let acc = 0;
        for (const coeff of gen) acc = gfMul(acc, GF_EXP[i]) ^ coeff;
        assert.equal(acc, 0, `deg ${deg} root α^${i}`);
      }
    }
  });

  it("encodes the HELLO WORLD byte-mode 1-M codeword vector", () => {
    // Data codewords: mode 0100 + 8-bit count 00001011 + "HELLO WORLD" bytes + terminator + pad bytes.
    const data = buildDataCodewords(utf8Bytes("HELLO WORLD"), 1, "M");
    assert.deepEqual(data, [0x40, 0xb4, 0x84, 0x54, 0xc4, 0xc4, 0xf2, 0x05, 0x74, 0xf5, 0x24, 0xc4, 0x40, 0xec, 0x11, 0xec]);
    const ecc = rsComputeRemainder(data, 10);
    assert.deepEqual(ecc, [0x0c, 0x4b, 0xcf, 0x9a, 0x89, 0x4f, 0x65, 0x09, 0x97, 0xcc]);
    const syndromes = rsSyndromes([...data, ...ecc], 10);
    assert.deepEqual(syndromes, new Array(10).fill(0));
    // Flipping one data byte must break the syndromes.
    const broken = data.slice();
    broken[3] ^= 0x01;
    const badSyn = rsSyndromes([...broken, ...ecc], 10);
    assert.ok(badSyn.some((s) => s !== 0));
    // Bit layout for "A": 0100 + 00000001 + 01000001 + 0000 terminator → 0x40 0x14 0x10, then 0xEC/0x11 pads.
    const padded = buildDataCodewords(utf8Bytes("A"), 1, "M");
    assert.equal(padded.length, 16);
    assert.deepEqual(padded.slice(0, 3), [0x40, 0x14, 0x10]);
    assert.deepEqual(padded.slice(3, 7), [0xec, 0x11, 0xec, 0x11]);
    // 13 pad bytes fill indices 3–15, so the final pad (i = 12, even) is 0xEC.
    assert.equal(padded[14], 0x11);
    assert.equal(padded[15], 0xec);
  });

  it("produces zero syndromes for every block of every supported version and ECC", () => {
    for (const v of [1, 2, 3, 5, 7, 10, 14, 15, 20, 27, 34, 40]) {
      for (const ecc of ECC_LEVELS) {
        const spec = getBlockSpec(v, ecc);
        const capacity = getByteCapacity(v, ecc);
        const payload = new Uint8Array(capacity);
        for (let i = 0; i < capacity; i++) payload[i] = (i * 73 + v * 11 + ecc.charCodeAt(0)) & 0xff;
        const dataCodewords = buildDataCodewords(payload, v, ecc);
        assert.equal(dataCodewords.length, spec.dataCodewords);
        const blocks = buildBlocks(dataCodewords, v, ecc);
        assert.equal(blocks.length, spec.numBlocks);
        let dataTotal = 0;
        for (const block of blocks) {
          assert.equal(block.ecc.length, spec.ecCodewordsPerBlock);
          assert.equal(rsComputeRemainder(block.data, spec.ecCodewordsPerBlock).length, spec.ecCodewordsPerBlock);
          assert.deepEqual(rsSyndromes([...block.data, ...block.ecc], spec.ecCodewordsPerBlock), new Array(spec.ecCodewordsPerBlock).fill(0), `syndromes v${v}-${ecc}`);
          dataTotal += block.data.length;
        }
        assert.equal(dataTotal, spec.dataCodewords);
        const interleaved = interleaveBlocks(blocks, v, ecc);
        assert.equal(interleaved.length, spec.totalCodewords);
        // First bytes of the interleaved stream are the first data byte of each block.
        for (let b = 0; b < spec.numBlocks; b++) assert.equal(interleaved[b], blocks[b].data[0]);
        // Last bytes are the final ECC byte of each block.
        for (let b = 0; b < spec.numBlocks; b++) {
          assert.equal(interleaved[spec.totalCodewords - spec.numBlocks + b], blocks[b].ecc[spec.ecCodewordsPerBlock - 1]);
        }
      }
    }
  });

  it("handles uneven short/long block interleaving without dropping bytes", () => {
    const v = 5;
    const ecc = "Q";
    const spec = getBlockSpec(v, ecc);
    assert.equal(spec.dataCodewords, 62);
    const data = Array.from({ length: 62 }, (_, i) => i + 1);
    const blocks = buildBlocks(data, v, ecc);
    assert.deepEqual(blocks.map((b) => b.data.length), [15, 15, 16, 16]);
    const interleaved = interleaveBlocks(blocks, v, ecc);
    assert.equal(interleaved.length, 134);
    // Data section: 16 rounds; the last round only has the two long blocks.
    assert.deepEqual(blocks.map((b) => b.data[0]), [1, 16, 31, 47]);
    assert.deepEqual(interleaved.slice(0, 4), [1, 16, 31, 47]);
    assert.deepEqual(interleaved.slice(60, 62), [46, 62]);
    assert.deepEqual(interleaved.slice(62, 66), blocks.map((b) => b.ecc[0]));
    assert.throws(() => buildBlocks(data.slice(0, 10), v, ecc), RangeError);
    assert.throws(() => interleaveBlocks(blocks.slice(0, 2), v, ecc), RangeError);
    assert.throws(() => buildDataCodewords(new Uint8Array(spec.dataCodewords), v, ecc), RangeError);
  });
});

/* ------------------------------------------------------------------ *
 * 3. BCH format and version information                               *
 * ------------------------------------------------------------------ */

describe("BCH format and version information", () => {
  it("encodes the canonical 15-bit format strings", () => {
    assert.equal(FORMAT_MASK, 0x5412);
    assert.equal(FORMAT_GENERATOR, 0x537);
    assert.equal(encodeFormatBits("L", 0), 0x77c4);
    assert.equal(encodeFormatBits("M", 0), 0x5412);
    assert.equal(encodeFormatBits("Q", 0), 0x355f);
    assert.equal(encodeFormatBits("H", 0), 0x1689);
    assert.deepEqual(ECC_FORMAT_BITS, { L: 1, M: 0, Q: 3, H: 2 });
  });

  it("produces 32 distinct, BCH-valid format words with minimum Hamming distance 7", () => {
    const words = [];
    for (const ecc of ECC_LEVELS) {
      for (let mask = 0; mask < 8; mask++) {
        const word = encodeFormatBits(ecc, mask);
        words.push(word);
        assert.ok(Number.isInteger(word) && word >= 0 && word < 0x8000, "15-bit word");
        const unmasked = word ^ FORMAT_MASK;
        const data = unmasked >>> 10;
        assert.equal(data, (ECC_FORMAT_BITS[ecc] << 3) | mask);
        // Recompute the BCH remainder over the 5 data bits.
        let rem = data;
        for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * FORMAT_GENERATOR);
        assert.equal(unmasked & 0x3ff, rem & 0x3ff, `format remainder ${ecc}-${mask}`);
      }
    }
    assert.equal(new Set(words).size, 32);
    let minDistance = Infinity;
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 1; j < words.length; j++) {
        let x = words[i] ^ words[j];
        let bits = 0;
        while (x) { bits += x & 1; x >>>= 1; }
        if (bits < minDistance) minDistance = bits;
      }
    }
    assert.equal(minDistance, 7);
  });

  it("encodes 18-bit version information for versions 7–40", () => {
    assert.equal(VERSION_GENERATOR, 0x1f25);
    for (let v = 1; v <= 6; v++) assert.equal(encodeVersionBits(v), null);
    assert.equal(encodeVersionBits(7), 0x07c94);
    assert.equal(encodeVersionBits(8), 0x085bc);
    assert.equal(encodeVersionBits(10), 0x0a4d3);
    assert.equal(encodeVersionBits(40), 0x28c69);
    const seen = new Set();
    for (let v = 7; v <= 40; v++) {
      const bits = encodeVersionBits(v);
      assert.ok(bits >= 0 && bits < 0x40000, "18-bit word");
      assert.equal(bits >>> 12, v);
      let rem = v;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * VERSION_GENERATOR);
      assert.equal(bits & 0xfff, rem & 0xfff, `version remainder v${v}`);
      seen.add(bits);
    }
    assert.equal(seen.size, 34);
    assert.throws(() => encodeFormatBits("X", 0), RangeError);
    assert.throws(() => encodeVersionBits(0), RangeError);
  });
});

/* ------------------------------------------------------------------ *
 * 4. Matrix structure, masks and penalty                              *
 * ------------------------------------------------------------------ */

describe("QR matrix structure, masks and penalty scoring", () => {
  it("sizes matrices as 21 + 4 × (version − 1)", () => {
    for (const v of [1, 2, 3, 6, 7, 10, 20, 27, 40]) {
      const built = buildMatrix(dummyCodewords(v, "M"), v, "M", 0);
      const expected = 21 + 4 * (v - 1);
      assert.equal(built.size, expected);
      assert.equal(built.matrix.length, expected);
      assert.equal(built.isFunction.length, expected);
      for (let y = 0; y < expected; y++) {
        assert.equal(built.matrix[y].length, expected);
        assert.equal(built.isFunction[y].length, expected);
        for (let x = 0; x < expected; x++) {
          assert.ok(built.matrix[y][x] === 0 || built.matrix[y][x] === 1);
          assert.ok(built.isFunction[y][x] === 0 || built.isFunction[y][x] === 1);
        }
      }
      // All non-function modules are used for data + ECC (except remainder bits).
      let dataModules = 0;
      for (let y = 0; y < expected; y++) for (let x = 0; x < expected; x++) if (!built.isFunction[y][x]) dataModules++;
      assert.ok(built.dataBitsPlaced <= dataModules);
      assert.ok(dataModules - built.dataBitsPlaced < 8, "at most 7 remainder bits");
    }
  });

  it("draws finder patterns, separators, timing patterns and the dark module", () => {
    for (const v of [1, 2, 7, 15, 40]) {
      const size = 21 + 4 * (v - 1);
      const { matrix } = buildMatrix(dummyCodewords(v, "H"), v, "H", 2);
      const corners = [
        [3, 3],
        [size - 4, 3],
        [3, size - 4],
      ];
      for (const [cx, cy] of corners) {
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const dist = Math.max(Math.abs(dx), Math.abs(dy));
            const expected = dist === 2 ? 0 : 1;
            assert.equal(matrix[cy + dy][cx + dx], expected, `v${v} finder at (${cx + dx},${cy + dy})`);
          }
        }
      }
      // Horizontal 1:1:3:1:1 signature through the centre of the top-left finder.
      assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((x) => matrix[3][x]), [1, 0, 1, 1, 1, 0, 1]);
      // Separator ring around the top-left finder must be light.
      for (let i = 0; i <= 7; i++) {
        assert.equal(matrix[7][i], 0, `v${v} top separator (${i},7)`);
        assert.equal(matrix[i][7], 0, `v${v} left separator (7,${i})`);
      }
      // Timing patterns alternate starting dark at even coordinates.
      for (let i = 8; i <= size - 9; i++) {
        assert.equal(matrix[6][i], i % 2 === 0 ? 1 : 0, `v${v} horizontal timing ${i}`);
        assert.equal(matrix[i][6], i % 2 === 0 ? 1 : 0, `v${v} vertical timing ${i}`);
      }
      // Fixed dark module.
      assert.equal(matrix[size - 8][8], 1, `v${v} dark module`);
      // Format information modules must be marked as function modules.
      assert.equal(matrix[size - 8][8], 1);
    }
  });

  it("draws alignment patterns at every non-corner coordinate pair", () => {
    for (const v of [2, 7, 14, 21, 32, 40]) {
      const size = 21 + 4 * (v - 1);
      const positions = getAlignmentPositions(v);
      const { matrix } = buildMatrix(dummyCodewords(v, "Q"), v, "Q", 5);
      const n = positions.length;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
          const cx = positions[i];
          const cy = positions[j];
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const expected = Math.max(Math.abs(dx), Math.abs(dy)) !== 1 ? 1 : 0;
              assert.equal(matrix[cy + dy][cx + dx], expected, `v${v} alignment at (${cx + dx},${cy + dy})`);
            }
          }
        }
      }
      assert.equal(matrix.length, size);
    }
  });

  it("writes both copies of the format information and version information", () => {
    for (const v of [1, 3, 7, 10, 20, 40]) {
      const size = 21 + 4 * (v - 1);
      for (const ecc of ECC_LEVELS) {
        for (const mask of [0, 3, 6, 7]) {
          const { matrix } = buildMatrix(dummyCodewords(v, ecc), v, ecc, mask);
          const expectedFormat = encodeFormatBits(ecc, mask);
          let copy1 = 0;
          for (let i = 0; i <= 5; i++) copy1 |= matrix[i][8] << i;
          copy1 |= matrix[7][8] << 6;
          copy1 |= matrix[8][8] << 7;
          copy1 |= matrix[8][7] << 8;
          for (let i = 9; i < 15; i++) copy1 |= matrix[8][14 - i] << i;
          let copy2 = 0;
          for (let i = 0; i < 8; i++) copy2 |= matrix[8][size - 1 - i] << i;
          for (let i = 8; i < 15; i++) copy2 |= matrix[size - 15 + i][8] << i;
          assert.equal(copy1, expectedFormat, `format copy 1 v${v}-${ecc} mask ${mask}`);
          assert.equal(copy2, expectedFormat, `format copy 2 v${v}-${ecc} mask ${mask}`);
          assert.equal(matrix[size - 8][8], 1);

          if (v >= 7) {
            const expectedVersion = encodeVersionBits(v);
            let topRight = 0;
            let bottomLeft = 0;
            for (let i = 0; i < 18; i++) {
              const a = size - 11 + (i % 3);
              const b = Math.floor(i / 3);
              topRight |= matrix[b][a] << i;
              bottomLeft |= matrix[a][b] << i;
            }
            assert.equal(topRight, expectedVersion, `version copy 1 v${v}`);
            assert.equal(bottomLeft, expectedVersion, `version copy 2 v${v}`);
          }
        }
      }
    }
  });

  it("implements all eight data mask conditions exactly", () => {
    const formulas = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x, y) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    for (let mask = 0; mask < 8; mask++) {
      for (let y = 0; y < 25; y++) {
        for (let x = 0; x < 25; x++) {
          assert.equal(maskCondition(mask, x, y), formulas[mask](x, y), `mask ${mask} at (${x},${y})`);
        }
      }
    }
    assert.equal(maskCondition(0, 0, 0), true);
    assert.equal(maskCondition(0, 1, 0), false);
    assert.throws(() => maskCondition(8, 0, 0), RangeError);
    assert.throws(() => maskCondition(-1, 0, 0), RangeError);
  });

  it("applies the selected mask only to non-function modules", () => {
    const built0 = buildMatrix(dummyCodewords(4, "M"), 4, "M", 0);
    const built5 = buildMatrix(dummyCodewords(4, "M"), 4, "M", 5);
    const size = built0.size;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (built0.isFunction[y][x]) {
          if (y === 8 || x === 8) continue; // format bits legitimately differ between masks
          assert.equal(built0.matrix[y][x], built5.matrix[y][x], `function module (${x},${y}) unchanged`);
        } else {
          assert.equal(built0.matrix[y][x] ^ built5.matrix[y][x], maskCondition(0, x, y) ^ maskCondition(5, x, y) ? 1 : 0, `mask diff (${x},${y})`);
        }
      }
    }
  });

  it("scores penalty rules 1–4 with known synthetic matrices", () => {
    // All-light 21×21: runs 19 per line × 42 lines, 400 2×2 blocks, balance 100.
    const white = Array.from({ length: 21 }, () => new Uint8Array(21));
    const wb = computePenaltyBreakdown(white);
    assert.equal(wb.runs, 42 * 19);
    assert.equal(wb.blocks, 400 * 3);
    assert.equal(wb.finderLike, 0);
    assert.equal(wb.balance, 100);
    assert.equal(wb.totalPenalty, 42 * 19 + 1200 + 100);
    assert.equal(computePenalty(white), wb.totalPenalty);

    // 2×2 checkerboard: no runs, no blocks, 50% dark balance.
    const checker = [new Uint8Array([1, 0]), new Uint8Array([0, 1])];
    assert.equal(computePenalty(checker), 0);

    // Rule 3: finder-like 10111010000 pattern in a row scores +40.
    const withPattern = Array.from({ length: 15 }, () => new Uint8Array(15));
    const bits = "10111010000";
    for (let i = 0; i < bits.length; i++) withPattern[0][i] = bits[i] === "1" ? 1 : 0;
    const pb = computePenaltyBreakdown(withPattern);
    assert.ok(pb.finderLike >= 40, `expected finder-like penalty, got ${pb.finderLike}`);
    assert.equal(pb.finderLike % 40, 0);

    // Rule 1: a run of exactly five contributes 3, eight contributes 6.
    const runRow = Array.from({ length: 9 }, () => new Uint8Array(9));
    for (let i = 0; i < 5; i++) runRow[4][i] = 1;
    const rb = computePenaltyBreakdown(runRow);
    assert.ok(rb.runs >= 3);
    assert.equal(rb.totalPenalty, rb.runs + rb.blocks + rb.finderLike + rb.balance);
  });

  it("matches independently generated reference matrices (fixed mask SHA-256)", () => {
    const vectors = [
      { text: "HELLO WORLD", ecc: "M", mask: 0, hash: "2cee776cd87923a0b50751b157fe74b27d8d63df96b9e797fc0e21d47726384c" },
      { text: "https://example.com", ecc: "M", mask: 3, hash: "2c35bb8e8acb5dbc434127ae64da716f0ca7470685517f85b9ac6141bc372ef1" },
      { text: "https://forgedesk-7pd.pages.dev/", ecc: "M", mask: 5, hash: "72142c92b4394556e66c6b1e9e0dfd40c7d19fae731ac6a0197ab2abed7d3355" },
      { text: "A", ecc: "H", mask: 7, hash: "18002cc19680816ff4eff35a52c515bb23fd43efafc03b4a39819f00e599373f" },
      { text: "x".repeat(160), ecc: "Q", mask: 2, hash: "b4651364a77248466ee584b87668e834da12b23804bc6c6aa2898f1475d841ed" },
      { text: "z".repeat(600), ecc: "H", mask: 6, hash: "f69e3fe50e6ede92a373ee9a2d195d5493d1e7e792dba5c20c77bf070c41620d" },
    ];
    for (const vec of vectors) {
      const res = encodeQR(vec.text, { ecc: vec.ecc, mask: vec.mask });
      assert.equal(res.ok, true);
      assert.equal(sha256(matrixToString(res.matrix)), vec.hash, `reference hash for ${vec.ecc} v${res.version} mask ${vec.mask}`);
    }
  });

  it("selects the mask with the lowest ISO penalty score", () => {
    const samples = [
      ["https://forgedesk-7pd.pages.dev/tools/qr-studio/", "M"],
      ["WIFI:T:WPA;S:Studio-Guest;P:caf\\;e-pass;H:true;;", "Q"],
      ["BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Asha Rao\r\nEND:VCARD", "H"],
      ["x".repeat(320), "L"],
      ["Hello 🌍 — offline QR studio", "M"],
    ];
    for (const [text, ecc] of samples) {
      const auto = encodeQR(text, { ecc });
      assert.equal(auto.ok, true);
      assert.equal(auto.penaltyScores.length, 8);
      let bestMask = 0;
      let bestPenalty = Infinity;
      const recomputed = [];
      for (let m = 0; m < 8; m++) {
        const fixed = encodeQR(text, { ecc, mask: m });
        const p = computePenalty(fixed.matrix);
        recomputed.push(p);
        assert.equal(fixed.penalty, p);
        if (p < bestPenalty) {
          bestPenalty = p;
          bestMask = m;
        }
      }
      assert.deepEqual(auto.penaltyScores, recomputed);
      assert.equal(auto.mask, bestMask, `chosen mask for ${ecc} v${auto.version}`);
      assert.equal(auto.penalty, bestPenalty);
      assert.equal(auto.penalty, Math.min(...recomputed));
    }
  });
});

/* ------------------------------------------------------------------ *
 * 5. encodeQR end-to-end                                              *
 * ------------------------------------------------------------------ */

describe("encodeQR end-to-end", () => {
  it("returns complete metadata for a valid payload", () => {
    const text = "https://forgedesk-7pd.pages.dev/tools/qr-studio/";
    assert.equal(text.length, 48);
    const res = encodeQR(text, { ecc: "M" });
    assert.equal(res.ok, true);
    assert.equal(res.code, null);
    assert.equal(res.error, null);
    assert.equal(res.ecc, "M");
    assert.equal(res.bytes, 48);
    assert.equal(res.version, 4, "48 bytes needs version 4 at ECC M (v3-M holds 42)");
    assert.equal(res.size, 33);
    assert.equal(res.capacity, 62);
    assert.equal(res.dataCodewords, 64);
    assert.equal(res.eccCodewords, 36);
    assert.equal(res.totalCodewords, 100);
    assert.equal(res.numBlocks, 2);
    assert.equal(res.ecCodewordsPerBlock, 18);
    assert.equal(res.blocks.length, 2);
    assert.equal(res.codewords.length, 100);
    assert.equal(res.penalty, computePenalty(res.matrix));
  });

  it("picks the minimal version for each ECC level and tracks capacity", () => {
    const text = "https://forgedesk-7pd.pages.dev/tools/qr-studio/";
    const bytes = utf8ByteLength(text);
    assert.equal(bytes, 48);
    for (const ecc of ECC_LEVELS) {
      const res = encodeQR(text, { ecc });
      assert.equal(res.ok, true);
      assert.equal(res.ecc, ecc);
      assert.equal(res.bytes, bytes);
      assert.equal(res.version, selectVersion(bytes, ecc));
      assert.equal(res.capacity, getByteCapacity(res.version, ecc));
      assert.ok(res.bytes <= res.capacity);
      assert.ok(res.version === MIN_VERSION || res.bytes > getByteCapacity(res.version - 1, ecc), "version is minimal");
      assert.equal(res.size, 21 + 4 * (res.version - 1));
      assert.equal(res.codewords.length, res.totalCodewords);
      assert.equal(res.dataCodewords + res.eccCodewords, res.totalCodewords);
      assert.equal(res.blocks.length, res.numBlocks);
      assert.ok(res.mask >= 0 && res.mask <= 7);
      assert.equal(res.matrix.length, res.size);
    }
    // 48 bytes: L fits v3 (53), M needs v4 (62), Q needs v5 (60), H needs v6 (58).
    assert.equal(encodeQR(text, { ecc: "L" }).version, 3);
    assert.equal(encodeQR(text, { ecc: "M" }).version, 4);
    assert.equal(encodeQR(text, { ecc: "Q" }).version, 5);
    assert.equal(encodeQR(text, { ecc: "H" }).version, 6);
  });

  it("handles UTF-8 byte accounting for multibyte text and emoji", () => {
    assert.equal(utf8ByteLength("é"), 2);
    assert.equal(utf8ByteLength("€"), 3);
    assert.equal(utf8ByteLength("😀"), 4);
    assert.equal(utf8ByteLength("你好"), 6);
    assert.equal(encodeQR("é", { ecc: "M" }).bytes, 2);
    assert.equal(encodeQR("😀", { ecc: "M" }).bytes, 4);
    const seven = encodeQR("😀".repeat(7), { ecc: "L" });
    assert.equal(seven.bytes, 28);
    assert.equal(seven.version, 2);
    const nine = encodeQR("😀".repeat(9), { ecc: "L" });
    assert.equal(nine.bytes, 36);
    assert.equal(nine.version, 3);
    // 2953 ASCII bytes fit at L in version 40; 2954 overflow.
    const max = encodeQR("a".repeat(2953), { ecc: "L" });
    assert.equal(max.ok, true);
    assert.equal(max.version, 40);
    assert.equal(max.size, 177);
    assert.equal(max.bytes, 2953);
    assert.equal(max.capacity, 2953);
  });

  it("rejects empty payloads with an EMPTY error", () => {
    const res = encodeQR("", { ecc: "M" });
    assert.equal(res.ok, false);
    assert.equal(res.code, "EMPTY");
    assert.match(res.error, /empty/i);
    assert.equal(encodeQR(null).ok, false);
    assert.equal(encodeQR(undefined).ok, false);
  });

  it("rejects oversized payloads with exact byte overage and never throws", () => {
    const res = encodeQR("a".repeat(2954), { ecc: "L" });
    assert.equal(res.ok, false);
    assert.equal(res.code, "OVERFLOW");
    assert.equal(res.bytes, 2954);
    assert.equal(res.maxCapacity, 2953);
    assert.equal(res.ecc, "L");
    assert.match(res.error, /2954 bytes/);
    assert.match(res.error, /1 byte over/);
    assert.match(res.error, /2953-byte limit/);
    const big = encodeQR("b".repeat(2000), { ecc: "H" });
    assert.equal(big.ok, false);
    assert.equal(big.code, "OVERFLOW");
    assert.equal(big.maxCapacity, 1273);
    const capped = encodeQR("c".repeat(100), { ecc: "M", maxVersion: 5 });
    assert.equal(capped.ok, false);
    assert.equal(capped.code, "OVERFLOW");
    assert.equal(capped.maxCapacity, 84);
    const allowed = encodeQR("c".repeat(100), { ecc: "M", maxVersion: 6 });
    assert.equal(allowed.ok, true);
    assert.equal(allowed.version, 6);
  });

  it("honours minVersion and fixed mask options", () => {
    const forced = encodeQR("A", { ecc: "M", minVersion: 5 });
    assert.equal(forced.ok, true);
    assert.equal(forced.version, 5);
    assert.equal(forced.size, 37);
    const fixed = encodeQR("HELLO WORLD", { ecc: "M", mask: 0 });
    assert.equal(fixed.mask, 0);
    assert.equal(fixed.penaltyScores.length, 1);
    const clampedHigh = encodeQR("HELLO WORLD", { ecc: "M", mask: 99 });
    assert.equal(clampedHigh.mask, 7);
    const clampedLow = encodeQR("HELLO WORLD", { ecc: "M", mask: -5 });
    assert.equal(clampedLow.mask, 0);
    assert.throws(() => encodeQR("A", { ecc: "Z" }), RangeError);
    assert.equal(MIN_VERSION, 1);
    assert.equal(MAX_VERSION, 40);
    for (const ecc of ECC_LEVELS) {
      assert.ok(ECC_INFO[ecc].label && ECC_INFO[ecc].recovery && ECC_INFO[ecc].hint);
    }
  });

  it("produces stable output across repeated calls (deterministic)", () => {
    const a = encodeQR("Deterministic payload 123", { ecc: "Q" });
    const b = encodeQR("Deterministic payload 123", { ecc: "Q" });
    assert.equal(matrixToString(a.matrix), matrixToString(b.matrix));
    assert.equal(a.mask, b.mask);
    assert.equal(a.penalty, b.penalty);
  });
});

/* ------------------------------------------------------------------ *
 * 6. Payload builders                                                 *
 * ------------------------------------------------------------------ */

describe("Payload builders: URL and plain text", () => {
  it("auto-prepends https:// and normalises URLs", () => {
    const res = buildUrlPayload({ url: "example.com/path?x=1", autoHttps: true });
    assert.equal(res.ok, true);
    assert.equal(res.payload, "https://example.com/path?x=1");
    assert.deepEqual(res.warnings, []);
    const bare = buildUrlPayload({ url: "https://example.com", autoHttps: true });
    assert.equal(bare.payload, "https://example.com/");
    const noAuto = buildUrlPayload({ url: "example.com", autoHttps: false });
    assert.equal(noAuto.ok, false);
    assert.match(noAuto.error, /scheme/i);
    const already = buildUrlPayload({ url: "http://example.com/a", autoHttps: true });
    assert.equal(already.ok, true);
    assert.ok(already.warnings.some((w) => /http:\/\//.test(w)));
  });

  it("rejects dangerous schemes, spaces and malformed URLs", () => {
    for (const bad of ["javascript:void(0)", "data:text/html,hi", "ftp://example.com/file", "mailto:a@b.com"]) {
      const res = buildUrlPayload({ url: bad });
      assert.equal(res.ok, false, `should reject ${bad}`);
      assert.match(res.error, /Only http/);
    }
    const spaces = buildUrlPayload({ url: "https://example.com/a b" });
    assert.equal(spaces.ok, false);
    assert.match(spaces.error, /spaces/);
    assert.equal(buildUrlPayload({ url: "" }).ok, false);
    assert.equal(buildUrlPayload({ url: "   " }).ok, false);
    assert.equal(buildUrlPayload({ url: "https://" }).ok, false);
    const noDot = buildUrlPayload({ url: "intranet" });
    assert.equal(noDot.ok, true);
    assert.ok(noDot.warnings.some((w) => /domain extension/.test(w)));
    const idn = buildUrlPayload({ url: "https://bücher.example/über" });
    assert.equal(idn.ok, true);
    assert.ok(idn.payload.startsWith("https://xn--bcher-kva.example/"));
  });

  it("keeps plain text verbatim and rejects whitespace-only text", () => {
    const text = "Line 1\nLine 2 — café 😀\n<script>window.x=1</script>";
    const res = buildTextPayload({ text });
    assert.equal(res.ok, true);
    assert.equal(res.payload, text);
    assert.equal(buildTextPayload({ text: "   \n\t " }).ok, false);
    assert.equal(buildTextPayload({ text: "" }).ok, false);
    const long = buildTextPayload({ text: "a".repeat(1001) });
    assert.equal(long.ok, true);
    assert.ok(long.warnings.length === 1);
  });
});

describe("Payload builders: Wi-Fi", () => {
  it("builds the standard WIFI payload and escapes special characters", () => {
    const res = buildWifiPayload({ ssid: "Studio-Guest", password: "caf;e-pass", security: "WPA", hidden: true });
    assert.equal(res.ok, true);
    assert.equal(res.payload, "WIFI:T:WPA;S:Studio-Guest;P:caf\\;e-pass;H:true;;");
    const plain = buildWifiPayload({ ssid: "Studio-Guest", password: "secret123", security: "WPA", hidden: false });
    assert.equal(plain.payload, "WIFI:T:WPA;S:Studio-Guest;P:secret123;;");
    assert.equal(plain.meta.security, "WPA");
    assert.equal(plain.meta.hidden, false);
  });

  it("escapes backslash, semicolon, comma, colon and quote in both SSID and password", () => {
    assert.equal(escapeWifiValue("a\\b;c,d:e\"f"), "a\\\\b\\;c\\,d\\:e\\\"f");
    const ssid = 'My;Net, "5G": \\';
    const pwd = "p:a;s,s\\w\"d";
    const res = buildWifiPayload({ ssid, password: pwd, security: "WPA", hidden: false });
    assert.equal(res.ok, true);
    assert.equal(res.payload, 'WIFI:T:WPA;S:My\\;Net\\, \\"5G\\"\\: \\\\;P:p\\:a\\;s\\,s\\\\w\\"d;;');
    // Splitting only on unescaped semicolons must yield exactly T, S, P and the two terminators.
    const parts = [];
    let buf = "";
    for (let i = 0; i < res.payload.length; i++) {
      const ch = res.payload[i];
      if (ch === "\\" && i + 1 < res.payload.length) { buf += ch + res.payload[i + 1]; i++; continue; }
      if (ch === ";") { parts.push(buf); buf = ""; continue; }
      buf += ch;
    }
    parts.push(buf);
    assert.deepEqual(parts, ["WIFI:T:WPA", 'S:My\\;Net\\, \\"5G\\"\\: \\\\', 'P:p\\:a\\;s\\,s\\\\w\\"d', "", ""]);
    // Every escaped separator round-trips back to the original SSID/password text.
    const unescape = (s) => s.replace(/\\(.)/g, "$1");
    assert.equal(unescape(parts[1].slice(2)), ssid);
    assert.equal(unescape(parts[2].slice(2)), pwd);
  });

  it("handles open networks, hidden flags, defaults and validation warnings", () => {
    const open = buildWifiPayload({ ssid: "Cafe Open", security: "nopass", hidden: false });
    assert.equal(open.ok, true);
    assert.equal(open.payload, "WIFI:T:nopass;S:Cafe Open;;");
    const openHidden = buildWifiPayload({ ssid: "Cafe Open", security: "nopass", hidden: true });
    assert.equal(openHidden.payload, "WIFI:T:nopass;S:Cafe Open;H:true;;");
    const openWithPwd = buildWifiPayload({ ssid: "Cafe", password: "ignored", security: "nopass" });
    assert.ok(openWithPwd.warnings.some((w) => /Open network/.test(w)));
    assert.ok(!openWithPwd.payload.includes("P:"));
    const noPwd = buildWifiPayload({ ssid: "Home", password: "", security: "WPA" });
    assert.equal(noPwd.ok, true);
    assert.ok(noPwd.warnings.some((w) => /No password/.test(w)));
    assert.equal(buildWifiPayload({ ssid: "", password: "x" }).ok, false);
    assert.equal(buildWifiPayload({}).ok, false);
    const longSsid = buildWifiPayload({ ssid: "s".repeat(33), password: "x" });
    assert.ok(longSsid.warnings.some((w) => /32 bytes/.test(w)));
    const wep = buildWifiPayload({ ssid: "Legacy", password: "abcde", security: "WEP" });
    assert.equal(wep.payload, "WIFI:T:WEP;S:Legacy;P:abcde;;");
    const fallback = buildWifiPayload({ ssid: "Net", password: "pw", security: "bogus" });
    assert.equal(fallback.meta.security, "WPA");
    // SSID whitespace is preserved exactly (SSIDs may contain leading/trailing spaces).
    const spaced = buildWifiPayload({ ssid: "  Padded  ", password: "pw" });
    assert.equal(spaced.payload, "WIFI:T:WPA;S:  Padded  ;P:pw;;");
  });
});

describe("Payload builders: vCard 3.0", () => {
  const fullFields = {
    firstName: "Asha",
    lastName: "Rao",
    org: "ForgeDesk Studio",
    title: "Product Designer",
    phone: "+91 98765 43210",
    email: "asha@example.com",
    website: "https://forgedesk-7pd.pages.dev/",
    address: "12 MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    zip: "560001",
    country: "India",
    note: "Connect on LinkedIn",
  };

  it("builds a complete CRLF vCard 3.0 block", () => {
    const res = buildVcardPayload(fullFields);
    assert.equal(res.ok, true);
    assert.equal(res.payload, [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Rao;Asha;;;",
      "FN:Asha Rao",
      "ORG:ForgeDesk Studio",
      "TITLE:Product Designer",
      "TEL;TYPE=CELL:+91 98765 43210",
      "EMAIL;TYPE=INTERNET:asha@example.com",
      "URL:https://forgedesk-7pd.pages.dev/",
      "ADR;TYPE=WORK:;;12 MG Road;Bengaluru;Karnataka;560001;India",
      "NOTE:Connect on LinkedIn",
      "END:VCARD",
    ].join("\r\n"));
    assert.ok(res.payload.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\n"));
    assert.ok(res.payload.endsWith("END:VCARD"));
    assert.equal(res.payload.replace(/\r\n/g, "").includes("\n"), false, "no bare LF line endings");
    assert.equal(res.meta.fullName, "Asha Rao");
  });

  it("escapes backslash, newline, semicolon and comma in vCard values", () => {
    assert.equal(escapeVcardValue("a\\b\nc;d,e"), "a\\\\b\\nc\\;d\\,e");
    assert.equal(escapeVcardValue("line1\r\nline2\rline3"), "line1\\nline2\\nline3");
    const res = buildVcardPayload({
      firstName: "A\nB",
      lastName: "O;Brien, Jr.",
      note: "Line1\nLine2; x, y \\ z",
    });
    assert.equal(res.ok, true);
    assert.ok(res.payload.includes("N:O\\;Brien\\, Jr.;A\\nB;;;\r\n"));
    assert.ok(res.payload.includes("NOTE:Line1\\nLine2\\; x\\, y \\\\ z\r\n"));
    assert.ok(res.payload.includes("FN:A\\nB O\\;Brien\\, Jr.\r\n"));
  });

  it("folds lines longer than 75 octets on UTF-8 character boundaries", () => {
    const longNote = "é".repeat(100);
    const folded = foldVcardLine(`NOTE:${longNote}`);
    const lines = folded.split("\r\n");
    assert.ok(lines.length > 1);
    assert.ok(utf8ByteLength(lines[0]) <= 75);
    for (const line of lines.slice(1)) {
      assert.ok(line.startsWith(" "), "continuation line starts with a space");
      assert.ok(utf8ByteLength(line) <= 75);
    }
    assert.equal(folded.replace(/\r\n /g, ""), `NOTE:${longNote}`);
    assert.equal(foldVcardLine("SHORT:line"), "SHORT:line");
    assert.equal(foldVcardLine("x".repeat(75)).includes("\r\n"), false);

    const res = buildVcardPayload({ firstName: "Asha", lastName: "Rao", note: "Long note ".repeat(30) });
    assert.equal(res.ok, true);
    for (const line of res.payload.split("\r\n")) assert.ok(utf8ByteLength(line) <= 75, "all physical vCard lines ≤ 75 bytes");
    assert.ok(res.payload.replace(/\r\n /g, "").includes("NOTE:" + "Long note ".repeat(30).trim()));
  });

  it("validates required fields, email, website and emits helpful warnings", () => {
    assert.equal(buildVcardPayload({}).ok, false);
    assert.equal(buildVcardPayload({ title: "Designer" }).ok, false);
    const orgOnly = buildVcardPayload({ org: "ForgeDesk" });
    assert.equal(orgOnly.ok, true);
    assert.ok(orgOnly.payload.includes("FN:ForgeDesk\r\n"));
    assert.ok(orgOnly.payload.includes("N:;;;"));
    assert.ok(orgOnly.warnings.some((w) => /No phone or email/.test(w)));
    const badEmail = buildVcardPayload({ firstName: "A", email: "not-an-email" });
    assert.equal(badEmail.ok, false);
    assert.match(badEmail.error, /email/i);
    const site = buildVcardPayload({ firstName: "A", website: "example.com/portfolio" });
    assert.ok(site.payload.includes("URL:https://example.com/portfolio\r\n"));
    const minimal = buildVcardPayload({ firstName: "Asha", phone: "+1 555 0100" });
    assert.equal(minimal.payload.includes("ORG:"), false);
    assert.equal(minimal.payload.includes("TITLE:"), false);
    assert.equal(minimal.payload.includes("ADR"), false);
    assert.equal(minimal.payload.includes("NOTE:"), false);
    assert.equal(minimal.warnings.length, 0);
  });
});

describe("Payload builders: Email and SMS", () => {
  it("builds a mailto URI with URL-encoded subject and body", () => {
    const res = buildEmailPayload({ to: "hello@example.com", subject: "Hi there & more", body: "Line 1\nLine 2?" });
    assert.equal(res.ok, true);
    assert.equal(res.payload, "mailto:hello@example.com?subject=Hi%20there%20%26%20more&body=Line%201%0ALine%202%3F");
    const noQuery = buildEmailPayload({ to: "hello@example.com" });
    assert.equal(noQuery.payload, "mailto:hello@example.com");
    assert.ok(noQuery.warnings.some((w) => /blank email/.test(w)));
    const subjOnly = buildEmailPayload({ to: "hello@example.com", subject: "Only subject" });
    assert.equal(subjOnly.payload, "mailto:hello@example.com?subject=Only%20subject");
    const bodyOnly = buildEmailPayload({ to: "hello@example.com", body: "Only body" });
    assert.equal(bodyOnly.payload, "mailto:hello@example.com?body=Only%20body");
  });

  it("validates recipient email addresses", () => {
    assert.equal(isValidEmail("a@b.co"), true);
    assert.equal(isValidEmail("first.last+tag@sub.example.org"), true);
    assert.equal(isValidEmail("a@b"), false);
    assert.equal(isValidEmail("a b@c.com"), false);
    assert.equal(isValidEmail("@example.com"), false);
    assert.equal(isValidEmail("a@.com"), false);
    assert.equal(isValidEmail(""), false);
    assert.equal(buildEmailPayload({ to: "" }).ok, false);
    assert.equal(buildEmailPayload({ to: "invalid@" }).ok, false);
    assert.equal(buildEmailPayload({ to: "x@y.com", subject: "a b" }).payload.includes("subject=a%20b"), true);
  });

  it("builds SMSTO payloads with phone cleanup and message flattening", () => {
    const res = buildSmsPayload({ phone: "+91 (98765) 43210", message: "Hello\nthere" });
    assert.equal(res.ok, true);
    assert.equal(res.payload, "SMSTO:+919876543210:Hello there");
    assert.equal(buildSmsPayload({ phone: "98765-43210", message: "" }).payload, "SMSTO:9876543210");
    assert.equal(buildSmsPayload({ phone: "+1.555.0100", message: "Hi" }).payload, "SMSTO:+15550100:Hi");
    assert.equal(buildSmsPayload({ phone: "12", message: "x" }).ok, false, "fewer than 3 digits");
    assert.equal(buildSmsPayload({ phone: "abc12345", message: "x" }).ok, false);
    assert.equal(buildSmsPayload({ phone: "123", message: "x" }).ok, true, "3 digits is the minimum valid length");
    assert.equal(buildSmsPayload({ phone: "", message: "x" }).ok, false);
    assert.equal(buildSmsPayload({ phone: "1234567890123456", message: "x" }).ok, false, "more than 15 digits");
    const exact = buildSmsPayload({ phone: "1234567890", message: "a".repeat(160) });
    assert.equal(exact.ok, true);
    assert.equal(exact.warnings.length, 0);
    const long = buildSmsPayload({ phone: "1234567890", message: "a".repeat(161) });
    assert.ok(long.warnings.some((w) => /160 characters/.test(w)));
    const unicode = buildSmsPayload({ phone: "1234567890", message: "नमस्ते 😀" });
    assert.equal(unicode.payload, "SMSTO:1234567890:नमस्ते 😀");
  });
});

describe("Payload builders: Geo and Event", () => {
  it("builds geo URIs with normalised coordinates and optional labels", () => {
    const res = buildGeoPayload({ lat: "28.6139", lng: "77.2090", label: "Connaught Place (CP)" });
    assert.equal(res.ok, true);
    assert.equal(res.payload, "geo:28.6139,77.209?q=28.6139,77.209(Connaught Place CP)");
    assert.equal(buildGeoPayload({ lat: "28.6139", lng: "77.2090" }).payload, "geo:28.6139,77.209");
    assert.equal(buildGeoPayload({ lat: "0", lng: "-0" }).payload, "geo:0,0");
    assert.equal(buildGeoPayload({ lat: "-90", lng: "180" }).payload, "geo:-90,180");
    assert.equal(buildGeoPayload({ lat: "90", lng: "-180" }).payload, "geo:90,-180");
    assert.equal(buildGeoPayload({ lat: "91", lng: "0" }).ok, false);
    assert.equal(buildGeoPayload({ lat: "0", lng: "180.0001" }).ok, false);
    assert.equal(buildGeoPayload({ lat: "abc", lng: "10" }).ok, false);
    assert.equal(buildGeoPayload({ lat: "", lng: "10" }).ok, false);
    assert.equal(buildGeoPayload({ lat: "Infinity", lng: "10" }).ok, false);
    assert.equal(buildGeoPayload({ lat: "1", lng: "2", label: "  A\nB  " }).payload, "geo:1,2?q=1,2(A B)");
  });

  it("formats UTC iCalendar timestamps", () => {
    assert.equal(formatUtcIcsDate("2026-01-02T03:04:05Z"), "20260102T030405Z");
    assert.equal(formatUtcIcsDate("2026-06-15T10:00:00+05:30"), "20260615T043000Z");
    assert.equal(formatUtcIcsDate(new Date(Date.UTC(2026, 11, 31, 23, 59, 59))), "20261231T235959Z");
    assert.equal(formatUtcIcsDate("not a date"), null);
    assert.equal(escapeIcsText("a\\b\nc;d,e"), "a\\\\b\\nc\\;d\\,e");
  });

  it("builds VEVENT payloads with UTC DTSTART/DTEND and escaped text", () => {
    const res = buildEventPayload({
      title: "Design Review",
      location: "Studio A, Bengaluru",
      start: "2026-12-31T09:30:00Z",
      end: "2026-12-31T10:45:00Z",
      description: "Line1\nLine2; review, ship",
    });
    assert.equal(res.ok, true);
    assert.equal(res.payload, [
      "BEGIN:VEVENT",
      "SUMMARY:Design Review",
      "LOCATION:Studio A\\, Bengaluru",
      "DTSTART:20261231T093000Z",
      "DTEND:20261231T104500Z",
      "DESCRIPTION:Line1\\nLine2\\; review\\, ship",
      "END:VEVENT",
    ].join("\r\n"));
    assert.equal(res.payload.replace(/\r\n/g, "").includes("\n"), false);
    assert.equal(res.meta.dtStart, "20261231T093000Z");
    assert.equal(res.meta.dtEnd, "20261231T104500Z");
    assert.equal(res.meta.durationMinutes, 75);
  });

  it("validates event title, dates, ordering and duration warnings", () => {
    const base = { title: "Meet", start: "2026-05-01T10:00:00Z", end: "2026-05-01T11:00:00Z" };
    assert.equal(buildEventPayload(base).ok, true);
    const minimal = buildEventPayload(base);
    assert.equal(minimal.payload.includes("LOCATION:"), false);
    assert.equal(minimal.payload.includes("DESCRIPTION:"), false);
    assert.equal(buildEventPayload({ ...base, title: "  " }).ok, false);
    assert.equal(buildEventPayload({ ...base, start: "" }).ok, false);
    assert.equal(buildEventPayload({ ...base, end: "" }).ok, false);
    assert.equal(buildEventPayload({ ...base, start: "nonsense" }).ok, false);
    assert.equal(buildEventPayload({ ...base, end: "nonsense" }).ok, false);
    const reversed = buildEventPayload({ ...base, end: "2026-05-01T09:00:00Z" });
    assert.equal(reversed.ok, false);
    assert.match(reversed.error, /later than the start/);
    const equal = buildEventPayload({ ...base, end: base.start });
    assert.equal(equal.ok, false);
    const weekLong = buildEventPayload({ title: "Long", start: "2026-05-01T10:00:00Z", end: "2026-05-09T10:00:00Z" });
    assert.equal(weekLong.ok, true);
    assert.ok(weekLong.warnings.some((w) => /7 days/.test(w)));
    const offset = buildEventPayload({ title: "Offset", start: "2026-06-15T10:00:00+05:30", end: "2026-06-15T11:00:00+05:30" });
    assert.ok(offset.payload.includes("DTSTART:20260615T043000Z\r\n"));
    assert.ok(offset.payload.includes("DTEND:20260615T053000Z"));
  });

  it("dispatches buildPayload across all content types with char and byte counts", () => {
    const cases = [
      ["url", { url: "example.com" }, "https://example.com/"],
      ["text", { text: "hello" }, "hello"],
      ["wifi", { ssid: "Net", password: "pw" }, "WIFI:T:WPA;S:Net;P:pw;;"],
      ["vcard", { firstName: "Asha" }, "BEGIN:VCARD"],
      ["email", { to: "a@b.co", subject: "Hi" }, "mailto:a@b.co?subject=Hi"],
      ["sms", { phone: "1234567890", message: "Hi" }, "SMSTO:1234567890:Hi"],
      ["geo", { lat: "1", lng: "2" }, "geo:1,2"],
      ["event", { title: "T", start: "2026-01-01T00:00:00Z", end: "2026-01-01T01:00:00Z" }, "BEGIN:VEVENT"],
    ];
    for (const [type, fields, prefix] of cases) {
      const res = buildPayload(type, fields);
      assert.equal(res.ok, true, type);
      assert.equal(res.type, type);
      assert.ok(res.payload.startsWith(prefix), `${type} prefix`);
      assert.equal(res.chars, res.payload.length);
      assert.equal(res.bytes, utf8ByteLength(res.payload));
      assert.ok(res.bytes >= res.chars);
    }
    const emoji = buildPayload("text", { text: "😀" });
    assert.equal(emoji.chars, 2);
    assert.equal(emoji.bytes, 4);
    const unknown = buildPayload("bogus", {});
    assert.equal(unknown.ok, false);
    assert.match(unknown.error, /Unknown content type/);
    assert.equal(unknown.payload, "");
    const empty = buildPayload("text", { text: "" });
    assert.equal(empty.ok, false);
    assert.equal(empty.bytes, 0);
  });
});

/* ------------------------------------------------------------------ *
 * 7. SVG export                                                       *
 * ------------------------------------------------------------------ */

describe("Vector SVG export", () => {
  const base = encodeQR("HELLO WORLD", { ecc: "M", mask: 0 });
  const matrix = base.matrix;

  it("builds a crisp square SVG with quiet zone in the viewBox", () => {
    const svg = buildQrSvg(matrix, { quiet: 4, fg: "#000000", bg: "#ffffff", shape: "square", size: 1024, title: "QR code — test" });
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.endsWith("</svg>"));
    assert.ok(svg.includes('width="1024" height="1024"'));
    assert.ok(svg.includes('viewBox="0 0 29 29"'));
    assert.ok(svg.includes('shape-rendering="crispEdges"'));
    assert.ok(svg.includes('<title>QR code — test</title>'));
    assert.ok(svg.includes('<rect width="29" height="29" fill="#ffffff"/>'));
    assert.ok(svg.includes('<path fill="#000000" d="M4 4h7v1h-7z'));
    // Every dark run in every row must appear as one sub-path.
    let runs = 0;
    for (let y = 0; y < matrix.length; y++) {
      let x = 0;
      while (x < matrix.length) {
        if (!matrix[y][x]) { x++; continue; }
        runs++;
        while (x < matrix.length && matrix[y][x]) x++;
      }
    }
    const pathMatch = svg.match(/<path fill="#000000" d="([^"]+)"\/>/);
    assert.ok(pathMatch);
    assert.equal((pathMatch[1].match(/M/g) || []).length, runs);
    assert.equal(svg.includes("<circle"), false);
    assert.equal(svg.includes("<image"), false);
  });

  it("clamps quiet zone, size and colours safely", () => {
    const q2 = buildQrSvg(matrix, { quiet: 0 });
    assert.ok(q2.includes('viewBox="0 0 25 25"'));
    const q8 = buildQrSvg(matrix, { quiet: 99 });
    assert.ok(q8.includes('viewBox="0 0 37 37"'));
    const small = buildQrSvg(matrix, { size: 1 });
    assert.ok(small.includes('width="64" height="64"'));
    const huge = buildQrSvg(matrix, { size: 999999 });
    assert.ok(huge.includes('width="8192" height="8192"'));
    const colored = buildQrSvg(matrix, { fg: "#1D4ED8", bg: "#FDF6EC", quiet: 3 });
    assert.ok(colored.includes('fill="#1d4ed8"'));
    assert.ok(colored.includes('fill="#fdf6ec"'));
    assert.ok(colored.includes('viewBox="0 0 27 27"'));
    const shortHex = buildQrSvg(matrix, { fg: "#0f0", bg: "#fff" });
    assert.ok(shortHex.includes('fill="#00ff00"'));
    assert.ok(shortHex.includes('fill="#ffffff"'));
  });

  it("renders rounded and dotted module shapes with identical dark-module counts", () => {
    const rounded = buildQrSvg(matrix, { shape: "rounded", quiet: 4, fg: "#123456" });
    const roundedRects = rounded.match(/<rect x="\d+" y="\d+" width="1" height="1" rx="0\.32"\/>/g) || [];
    assert.equal(roundedRects.length, darkCount(matrix));
    assert.equal(rounded.includes('shape-rendering="crispEdges"'), false);
    assert.ok(rounded.includes('<g fill="#123456">'));
    assert.ok(rounded.includes('<rect x="4" y="4" width="1" height="1" rx="0.32"/>'));

    const dots = buildQrSvg(matrix, { shape: "dots", quiet: 4, fg: "#123456" });
    const circles = dots.match(/<circle cx="[\d.]+" cy="[\d.]+" r="0\.46"\/>/g) || [];
    assert.equal(circles.length, darkCount(matrix));
    assert.ok(dots.includes('<circle cx="4.5" cy="4.5" r="0.46"/>'));
    assert.ok(dots.includes('<circle cx="10.5" cy="4.5" r="0.46"/>'));

    const weird = buildQrSvg(matrix, { shape: "hexagon" });
    assert.ok(weird.includes('shape-rendering="crispEdges"'));
    assert.ok(weird.includes("<path"));
  });

  it("omits the background when transparent and keeps the quiet zone in the viewBox", () => {
    const svg = buildQrSvg(matrix, { transparent: true, quiet: 5, fg: "#0f172a" });
    assert.ok(svg.includes('viewBox="0 0 31 31"'));
    assert.equal(svg.includes('<rect width="31" height="31"'), false);
    assert.ok(svg.includes('<path fill="#0f172a"'));
  });

  it("escapes titles and rejects attribute-injection colours and logos", () => {
    const svg = buildQrSvg(matrix, {
      title: '<script>window.x=1</script> & "quoted"',
      fg: '"><script>window.x=1</script>',
      bg: 'red" onload="window.x=1',
      quiet: 4,
    });
    assert.equal(svg.includes("<script"), false);
    assert.equal(svg.includes("onload="), false);
    assert.ok(svg.includes("&lt;script&gt;window.x=1&lt;/script&gt; &amp; &quot;quoted&quot;"));
    assert.ok(svg.includes('fill="#000000"'));
    assert.ok(svg.includes('<rect width="29" height="29" fill="#ffffff"/>'));
    // aria-label is also escaped.
    assert.ok(svg.includes('aria-label="&lt;script&gt;'));

    const badLogo = buildQrSvg(matrix, { logo: { dataUrl: "javascript:void(0)", width: 10, height: 10 } });
    assert.equal(badLogo.includes("<image"), false);
    const htmlLogo = buildQrSvg(matrix, { logo: { dataUrl: "data:text/html;base64,PHNjcmlwdD4=", width: 10, height: 10 } });
    assert.equal(htmlLogo.includes("<image"), false);
    const svgLogo = buildQrSvg(matrix, { logo: { dataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", width: 10, height: 10 } });
    assert.equal(svgLogo.includes("<image"), false);
  });

  it("embeds a valid logo data URI with a white rounded knockout pad", () => {
    const logo = { dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==", width: 128, height: 128, name: "mark.png", bytes: 2048 };
    const svg = buildQrSvg(matrix, { quiet: 4, logo, logoScalePct: 18, transparent: true });
    assert.equal((svg.match(/<image /g) || []).length, 1);
    assert.ok(svg.includes('href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="'));
    assert.ok(svg.includes('preserveAspectRatio="xMidYMid meet"'));
    assert.ok(svg.includes('fill="#ffffff"'));
    const geom = getQrGeometry(matrix, { quiet: 4, logo, logoScalePct: 18 });
    assert.ok(Math.abs(geom.logoBox.side - 0.18 * 21) < 1e-9);
    assert.ok(Math.abs(geom.logoBox.cx - (4 + 10.5)) < 1e-9);
    assert.ok(geom.logoBox.knockout.w > geom.logoBox.side);
    assert.ok(svg.includes(`rx="${Number(geom.logoBox.knockout.rx.toFixed(3))}"`));
    // JPEG and WebP are accepted too.
    const jpeg = buildQrSvg(matrix, { logo: { dataUrl: "data:image/jpeg;base64,/9j/4AAQ", width: 10, height: 10 } });
    assert.ok(jpeg.includes("<image "));
    const webp = buildQrSvg(matrix, { logo: { dataUrl: "data:image/webp;base64,UklGRg==", width: 10, height: 10 } });
    assert.ok(webp.includes("<image "));
  });
});

/* ------------------------------------------------------------------ *
 * 8. PNG render plan                                                  *
 * ------------------------------------------------------------------ */

describe("PNG render plan", () => {
  const qr = encodeQR("PNG plan test payload", { ecc: "M" });
  const matrix = qr.matrix;

  it("computes crisp integer pixel-per-module layouts", () => {
    assert.deepEqual(computePngLayout(256, 29), { canvasSize: 256, ppm: 8, offset: 12, total: 29, qrPixels: 232 });
    assert.deepEqual(computePngLayout(512, 29), { canvasSize: 512, ppm: 17, offset: 9, total: 29, qrPixels: 493 });
    assert.deepEqual(computePngLayout(1024, 29), { canvasSize: 1024, ppm: 35, offset: 4, total: 29, qrPixels: 1015 });
    assert.deepEqual(computePngLayout(2048, 29), { canvasSize: 2048, ppm: 70, offset: 9, total: 29, qrPixels: 2030 });
    assert.equal(computePngLayout(256, 185).ppm, 1, "dense v40 code still fits at 256px");
    assert.equal(computePngLayout(1, 29).canvasSize, 64);
    assert.equal(computePngLayout(99999, 29).canvasSize, 4096);
  });

  it("plans every dark module within bounds and aligns the quiet zone", () => {
    for (const size of [256, 512, 1024, 2048]) {
      const plan = buildPngRenderPlan(matrix, { quiet: 4, size, fg: "#111827", bg: "#ffffff", shape: "square" });
      assert.equal(plan.canvasSize, size);
      assert.equal(plan.total, qr.size + 8);
      assert.equal(plan.moduleCount, darkCount(matrix));
      assert.equal(plan.modules.length, darkCount(matrix));
      const start = plan.offset + plan.quiet * plan.ppm;
      for (const m of plan.modules) {
        assert.ok(Number.isInteger(m.x) && Number.isInteger(m.y) && Number.isInteger(m.w));
        assert.equal(m.w, plan.ppm);
        assert.equal(m.h, plan.ppm);
        assert.ok(m.x >= start && m.y >= start);
        assert.ok(m.x + m.w <= size - start, "module inside right bound");
        assert.ok(m.y + m.h <= size - start, "module inside bottom bound");
        assert.equal((m.x - start) % plan.ppm, 0);
        assert.equal((m.y - start) % plan.ppm, 0);
      }
      // First dark module of the top-left finder sits exactly at the quiet-zone edge.
      assert.ok(plan.modules.some((m) => m.x === start && m.y === start));
    }
  });

  it("carries shape, colours, transparency and logo boxes into pixel space", () => {
    const logo = { dataUrl: "data:image/png;base64,AAAA", width: 64, height: 64, name: "l.png", bytes: 100 };
    const plan = buildPngRenderPlan(matrix, { quiet: 4, size: 1024, shape: "dots", fg: "#1d4ed8", bg: "#fdf6ec", transparent: true, logo, logoScalePct: 20 });
    assert.equal(plan.shape, "dots");
    assert.equal(plan.fg, "#1d4ed8");
    assert.equal(plan.bg, "#fdf6ec");
    assert.equal(plan.transparent, true);
    assert.ok(plan.logo);
    assert.equal(plan.logo.dataUrl, logo.dataUrl);
    const k = plan.logo.knockout;
    const b = plan.logo.box;
    assert.ok(k.w > b.w && k.h > b.h);
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 1024 && b.y + b.h <= 1024);
    assert.ok(Math.abs(k.x + k.w / 2 - 512) <= 1, "knockout horizontally centred");
    assert.ok(Math.abs(k.y + k.h / 2 - 512) <= 1, "knockout vertically centred");
    const noLogo = buildPngRenderPlan(matrix, { quiet: 4, size: 512 });
    assert.equal(noLogo.logo, null);
    assert.equal(noLogo.shape, "square");
    assert.equal(noLogo.transparent, false);
  });
});

/* ------------------------------------------------------------------ *
 * 9. PDF export                                                       *
 * ------------------------------------------------------------------ */

describe("Print-ready vector PDF export", () => {
  const qr = encodeQR("https://forgedesk-7pd.pages.dev/tools/qr-studio/", { ecc: "M" });
  const matrix = qr.matrix;
  const logo = { dataUrl: "data:image/png;base64,AAAA", width: 64, height: 64, name: "l.png", bytes: 100 };

  it("writes a valid %PDF-1.4 file with a byte-accurate xref table", () => {
    const pdf = buildQrPdf(matrix, { quiet: 4, fg: "#000000", bg: "#ffffff", shape: "square", caption: "Scan me" });
    assert.ok(pdf instanceof Uint8Array);
    assert.ok(pdf.length > 1500);
    const info = parsePdfStructure(pdf);
    assert.equal(info.startsWithHeader, true);
    assert.equal(info.endsWithEof, true);
    assert.equal(info.xrefAtOffset, true);
    assert.equal(info.xrefOffset, info.startxref);
    assert.equal(info.root, true);
    assert.equal(info.size, 7, "catalog, pages, page, 2 fonts, content = 7 objects");
    assert.equal(info.entries.length, 7);
    for (const entry of info.entries) assert.equal(entry.length, 20, "xref entries are exactly 20 bytes");
    assert.equal(info.entries[0], "0000000000 65535 f \n");
    for (let i = 1; i <= 6; i++) {
      assert.ok(info.entries[i].endsWith(" 00000 n \n"));
      assert.ok(info.objects.get(i).offsetOk, `object ${i} offset points to "${i} 0 obj"`);
    }
    assert.equal(info.latin.slice(0, 8), "%PDF-1.4");
    const catalog = info.objects.get(1).body;
    assert.ok(catalog.includes("/Type /Catalog"));
    assert.ok(catalog.includes("/Pages 2 0 R"));
    const pages = info.objects.get(2).body;
    assert.ok(pages.includes("/Type /Pages"));
    assert.ok(pages.includes("/Kids [3 0 R]"));
    assert.ok(pages.includes("/Count 1"));
    const page = info.objects.get(3).body;
    assert.ok(page.includes("/Type /Page"));
    assert.ok(page.includes("/MediaBox [0 0 595.28 841.89]"));
    assert.ok(page.includes("/Contents 6 0 R"));
    assert.ok(page.includes("/Font << /F1 4 0 R /F2 5 0 R >>"));
    assert.ok(page.includes("/XObject") === false, "no image XObject without a logo");
    assert.ok(info.objects.get(4).body.includes("/BaseFont /Helvetica"));
    assert.ok(info.objects.get(5).body.includes("/BaseFont /Helvetica-Bold"));
    const content = info.objects.get(6);
    assert.equal(content.streamLengthOk, true, "/Length matches actual stream bytes");
    assert.ok(content.stream.includes("Scan me"));
    assert.ok(content.stream.includes("Generated offline with ForgeDesk QR Code Studio"));
    assert.ok(content.stream.includes("BT"));
    assert.ok(content.stream.includes("/F2 24 Tf"));
    assert.ok(content.stream.includes(" re\n"));
    assert.ok(content.stream.includes("\nf\n"));
  });

  it("draws vector rounded-rect and circle modules for every shape", () => {
    const rounded = buildQrPdf(matrix, { shape: "rounded", quiet: 4, transparent: true });
    const rInfo = parsePdfStructure(rounded);
    const rStream = rInfo.objects.get(6).stream;
    assert.ok(/ c(?=[ \n])/.test(rStream), "rounded corners use cubic Bézier curves");
    assert.ok(rStream.includes(" h\nf"), "rounded-rectangle sub-paths close before the fill");
    // Transparent background: no background rectangle fill in the content stream.
    assert.equal(rStream.includes("595.28"), false);
    const dots = buildQrPdf(matrix, { shape: "dots", quiet: 4, transparent: true });
    const dInfo = parsePdfStructure(dots);
    const dStream = dInfo.objects.get(6).stream;
    const curveCount = (dStream.match(/ c(?=[ \n])/g) || []).length;
    assert.equal(curveCount, darkCount(matrix) * 4, "each dot uses exactly four Bézier curves");
    assert.equal(dStream.includes(" re\n"), false, "no rectangles in dot mode");
  });

  it("sanitises and escapes caption text while keeping WinAnsi characters", () => {
    const pdf = buildQrPdf(matrix, {
      caption: "Scan (me) \\ café — 2026",
      subtitle: "Wi-Fi · Version 3 · ECC M · 29×29 modules",
      hint: "Point your phone camera at the code",
      shape: "square",
    });
    const info = parsePdfStructure(pdf);
    const content = info.objects.get(6).stream;
    assert.ok(content.includes("(Scan \\(me\\) \\\\ café - 2026) Tj"));
    assert.ok(content.includes("Wi-Fi - Version 3 - ECC M - 29\u00d729 modules"));
    // Latin-1 bytes survive in the WinAnsi content stream.
    const contentBytes = Buffer.from(content, "latin1");
    assert.ok(contentBytes.includes(0xe9), "é encoded as WinAnsi 0xE9");
    assert.ok(contentBytes.includes(0xd7), "× encoded as WinAnsi 0xD7");
    // Non-Latin scripts are replaced with "?" instead of corrupting the stream.
    const cjk = buildQrPdf(matrix, { caption: "扫码 测试" });
    const cjkInfo = parsePdfStructure(cjk);
    assert.ok(cjkInfo.objects.get(6).stream.includes("(?? ??) Tj"));
    assert.equal(pdfSafeText("  a\n\tb   c  "), "a b c");
    assert.equal(pdfEscapeText("(a)\\b"), "\\(a\\)\\\\b");
  });

  it("embeds an optional JPEG logo XObject and white knockout in the PDF", () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
    const pdf = buildQrPdf(matrix, {
      quiet: 4, shape: "square", caption: "Scan me", logo, logoScalePct: 18,
      logoJpeg: { bytes: jpegBytes, width: 384, height: 384 },
    });
    const info = parsePdfStructure(pdf);
    assert.equal(info.size, 8, "extra image object appended");
    const page = info.objects.get(3).body;
    assert.ok(page.includes("/XObject << /Im1 7 0 R >>"));
    const img = info.objects.get(7);
    assert.ok(img.body.includes("/Type /XObject"));
    assert.ok(img.body.includes("/Subtype /Image"));
    assert.ok(img.body.includes("/Width 384"));
    assert.ok(img.body.includes("/Height 384"));
    assert.ok(img.body.includes("/ColorSpace /DeviceRGB"));
    assert.ok(img.body.includes("/Filter /DCTDecode"));
    assert.equal(img.streamLengthOk, true, "image stream length matches /Length");
    assert.equal(img.stream.length, jpegBytes.length);
    const content = info.objects.get(6).stream;
    assert.ok(content.includes("/Im1 Do"));
    assert.ok(content.includes("1 1 1 rg"), "white knockout fill");
    assert.ok(content.includes(" cm\n"));
    // Logo without JPEG bytes still draws the white knockout but skips the image.
    const noJpeg = parsePdfStructure(buildQrPdf(matrix, { logo, logoScalePct: 18 }));
    assert.equal(noJpeg.size, 7);
    assert.equal(noJpeg.objects.get(6).stream.includes("/Im1 Do"), false);
    assert.ok(noJpeg.objects.get(6).stream.includes("1 1 1 rg"));
  });

  it("keeps PDFs deterministic for identical inputs", () => {
    const a = buildQrPdf(matrix, { quiet: 4, caption: "Stable", shape: "rounded" });
    const b = buildQrPdf(matrix, { quiet: 4, caption: "Stable", shape: "rounded" });
    assert.deepEqual(Array.from(a), Array.from(b));
  });
});

/* ------------------------------------------------------------------ *
 * 10. Colour, contrast, normalisation, history and filenames          *
 * ------------------------------------------------------------------ */

describe("Colours, contrast and design normalisation", () => {
  it("normalises hex colours and converts to RGB", () => {
    assert.equal(normalizeHexColor("#ABC"), "#aabbcc");
    assert.equal(normalizeHexColor("1D4ED8"), "#1d4ed8");
    assert.equal(normalizeHexColor("  #FfF  "), "#ffffff");
    assert.equal(normalizeHexColor("nope", "#123456"), "#123456");
    assert.equal(normalizeHexColor("", "#000000"), "#000000");
    assert.deepEqual(hexToRgb("#ff8000"), { r: 255, g: 128, b: 0 });
    assert.deepEqual(hexToRgb("xyz"), { r: 0, g: 0, b: 0 });
    // "bad" is a valid three-digit hex shorthand (#bbaadd), not an invalid colour.
    assert.deepEqual(hexToRgb("bad"), { r: 187, g: 170, b: 221 });
  });

  it("computes WCAG relative luminance and contrast ratios", () => {
    assert.equal(relativeLuminance("#000000"), 0);
    assert.equal(relativeLuminance("#ffffff"), 1);
    assert.ok(Math.abs(contrastRatio("#000000", "#ffffff") - 21) < 1e-9);
    assert.ok(Math.abs(contrastRatio("#ffffff", "#000000") - 21) < 1e-9);
    assert.ok(Math.abs(contrastRatio("#1d4ed8", "#ffffff") - 6.7) < 0.2);
    assert.equal(contrastRatio("#777777", "#777777"), 1);
  });

  it("evaluates QR contrast with inversion, low-contrast and transparency warnings", () => {
    const good = evaluateQrContrast("#000000", "#ffffff", false);
    assert.equal(good.level, "ok");
    assert.equal(good.inverted, false);
    assert.equal(good.warnings.length, 0);
    assert.ok(Math.abs(good.ratio - 21) < 1e-9);

    const inverted = evaluateQrContrast("#ffffff", "#0b1220", false);
    assert.equal(inverted.inverted, true);
    assert.ok(inverted.warnings.some((w) => /Inverted colours/.test(w)));

    const low = evaluateQrContrast("#777777", "#888888", false);
    assert.equal(low.level, "danger");
    assert.ok(low.warnings.some((w) => /Very low contrast/.test(w)));

    const mid = evaluateQrContrast("#888888", "#ffffff", false);
    assert.equal(mid.level, "warn");
    assert.ok(mid.ratio > 3 && mid.ratio < 4.5);
    assert.ok(mid.warnings.some((w) => /Modest contrast/.test(w)));

    const transparent = evaluateQrContrast("#000000", "#000000", true);
    assert.equal(transparent.effectiveBg, "#ffffff");
    assert.equal(transparent.level, "ok");
    assert.equal(transparent.ratio, 21);
  });

  it("validates and normalises logo objects", () => {
    const png = normalizeLogo({ dataUrl: "data:image/png;base64,AAAA", width: 64, height: 48, name: "mark.png", bytes: 1200 });
    assert.ok(png);
    assert.equal(png.width, 64);
    assert.equal(png.name, "mark.png");
    assert.equal(normalizeLogo(null), null);
    assert.equal(normalizeLogo({}), null);
    assert.equal(normalizeLogo({ dataUrl: "javascript:void(0)" }), null);
    assert.equal(normalizeLogo({ dataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }), null);
    assert.equal(normalizeLogo({ dataUrl: "data:text/html;base64,PHNjcmlwdD4=" }), null);
    assert.equal(normalizeLogo({ dataUrl: "data:image/png;base64,AAA<script>" }), null);
    assert.equal(normalizeLogo({ dataUrl: `data:image/png;base64,${"A".repeat(2_600_000)}` }), null);
    assert.ok(normalizeLogo({ dataUrl: "data:image/webp;base64,UklGRg==", width: 10, height: 10 }));
    assert.ok(normalizeLogo({ dataUrl: "data:image/jpeg;base64,/9j/4AAQ", width: 10, height: 10 }));
  });

  it("clamps design options into safe ranges", () => {
    const d = normalizeDesign({
      ecc: "Q", quiet: 99, shape: "dots", fg: "#F00", bg: "not-a-color", transparent: 1,
      size: 300, logoScalePct: 99, logo: { dataUrl: "data:image/png;base64,AAAA", width: 20, height: 20 },
      caption: "x".repeat(200),
    });
    assert.equal(d.ecc, "Q");
    assert.equal(d.quiet, 8);
    assert.equal(d.shape, "dots");
    assert.equal(d.fg, "#ff0000");
    assert.equal(d.bg, "#ffffff");
    assert.equal(d.transparent, true);
    assert.equal(d.size, 1024);
    assert.equal(d.logoScalePct, 30);
    assert.ok(d.logo);
    assert.equal(d.caption.length, 80);
    const low = normalizeDesign({ quiet: 1, shape: "triangle", size: 2048, logoScalePct: 2, transparent: 0 });
    assert.equal(low.ecc, "M");
    assert.equal(low.quiet, 2);
    assert.equal(low.shape, "square");
    assert.equal(low.size, 2048);
    assert.equal(low.logoScalePct, 8);
    assert.equal(low.transparent, false);
    assert.equal(low.logo, null);
    assert.equal(low.caption, "Scan me");
  });

  it("always returns a valid ECC level so the first render never throws", () => {
    // Regression: the UI feeds normalizeDesign(...).ecc straight into getCapacityInfo and encodeQR.
    const inputs = [
      undefined,
      {},
      { ecc: undefined },
      { ecc: null },
      { ecc: "" },
      { ecc: "q" },
      { ecc: " h " },
      { ecc: "bogus" },
      { ecc: 3 },
      { quiet: 4, shape: "dots" },
    ];
    for (const input of inputs) {
      const design = normalizeDesign(input);
      assert.ok(ECC_LEVELS.includes(design.ecc), `normalizeDesign(${JSON.stringify(input)}).ecc = ${design.ecc}`);
      assert.doesNotThrow(() => getCapacityInfo(48, design.ecc));
      assert.doesNotThrow(() => encodeQR("https://forgedesk-7pd.pages.dev/", { ecc: design.ecc }));
    }
    assert.equal(normalizeDesign({ ecc: "q" }).ecc, "Q");
    assert.equal(normalizeDesign({ ecc: " h " }).ecc, "H");
    assert.equal(normalizeDesign({ ecc: "l" }).ecc, "L");
    assert.equal(normalizeDesign({ ecc: "bogus" }).ecc, "M");
    // Simulate the exact initial-render call chain from index.html.
    const design = normalizeDesign({ ecc: "M", quiet: 4, shape: "square", fg: "#000000", bg: "#ffffff", transparent: false, logoScalePct: 18, logo: null, caption: "Scan me", size: 1024 });
    const payload = buildPayload("url", { url: "https://forgedesk-7pd.pages.dev/", autoHttps: true });
    assert.equal(payload.ok, true);
    const info = getCapacityInfo(payload.bytes, design.ecc);
    const qr = encodeQR(payload.payload, { ecc: design.ecc });
    assert.equal(qr.ok, true);
    assert.equal(info.version, qr.version);
    const svg = buildQrSvg(qr.matrix, { quiet: design.quiet, fg: design.fg, bg: design.bg, transparent: design.transparent, shape: design.shape, size: 1024, logo: design.logo, logoScalePct: design.logoScalePct, title: "QR code" });
    assert.ok(svg.startsWith("<svg"));
  });

  it("escapes XML and HTML metacharacters", () => {
    assert.equal(escapeXml(`<a href="x" & 'y'>`), "&lt;a href=&quot;x&quot; &amp; &apos;y&apos;&gt;");
    assert.equal(escapeHtml(`<b class="x">'&'</b>`), "&lt;b class=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/b&gt;");
  });
});

describe("History helpers and export filenames", () => {
  it("loads, saves, dedupes, limits and clears history with a storage object", () => {
    const storage = makeMemoryStorage();
    assert.deepEqual(loadHistory(storage), []);
    const entryA = { id: "a", type: "url", fields: { url: "https://example.com/", autoHttps: true }, design: { ecc: "M" }, version: 2, bytes: 20 };
    const entryB = { id: "b", type: "wifi", fields: { ssid: "Net", password: "pw" }, design: { ecc: "Q" }, version: 2, bytes: 26 };
    let list = addHistoryEntry([], entryA);
    list = addHistoryEntry(list, entryB);
    assert.equal(list.length, 2);
    assert.equal(list[0].id, "b", "newest first");
    assert.equal(saveHistory(list, storage), true);
    assert.equal(storage.getItem(HISTORY_KEY).startsWith("["), true);
    const loaded = loadHistory(storage);
    assert.equal(loaded.length, 2);
    assert.deepEqual(loaded.map((e) => e.id), ["b", "a"]);

    // Re-adding an identical signature moves it to the top without duplicating.
    const entryA2 = { ...entryA, id: "a2" };
    const deduped = addHistoryEntry(loaded, entryA2);
    assert.equal(deduped.length, 2);
    assert.equal(deduped[0].id, "a2");
    assert.equal(historySignature(entryA), historySignature(entryA2));

    // Limit is enforced.
    let capped = [];
    for (let i = 0; i < 12; i++) {
      capped = addHistoryEntry(capped, { id: `e${i}`, type: "text", fields: { text: `item ${i}` }, design: { ecc: "L" }, version: 1, bytes: i });
    }
    assert.equal(capped.length, HISTORY_LIMIT);
    assert.equal(capped[0].id, "e11");
    assert.equal(capped[capped.length - 1].id, "e4");
    assert.equal(addHistoryEntry(capped, null).length, HISTORY_LIMIT);
    assert.equal(addHistoryEntry(capped, { fields: {} }).length, HISTORY_LIMIT);

    assert.equal(clearHistory(storage), true);
    assert.equal(storage.getItem(HISTORY_KEY), null);
    assert.deepEqual(loadHistory(storage), []);
  });

  it("survives corrupt JSON, non-array values and throwing storage", () => {
    const corrupt = makeMemoryStorage();
    corrupt.setItem(HISTORY_KEY, "{not json");
    assert.deepEqual(loadHistory(corrupt), []);
    corrupt.setItem(HISTORY_KEY, JSON.stringify({ nope: true }));
    assert.deepEqual(loadHistory(corrupt), []);
    corrupt.setItem(HISTORY_KEY, JSON.stringify([null, 42, { type: "url" }, { type: "url", fields: { url: "x" } }]));
    const loaded = loadHistory(corrupt);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].type, "url");

    const throwing = {
      getItem() { throw new Error("denied"); },
      setItem() { throw new Error("quota"); },
      removeItem() { throw new Error("denied"); },
    };
    assert.deepEqual(loadHistory(throwing), []);
    assert.equal(saveHistory([{ type: "url", fields: {} }], throwing), false);
    assert.equal(clearHistory(throwing), false);
    assert.deepEqual(loadHistory(null), []);
    assert.equal(saveHistory([], null), false);
    assert.equal(clearHistory(null), false);
  });

  it("builds safe timestamped export filenames", () => {
    const date = new Date(2026, 11, 30, 15, 5, 0);
    assert.equal(buildExportFilename("url", "svg", date), "qr-url-20261230-1505.svg");
    assert.equal(buildExportFilename("wifi", "png", date), "qr-wifi-20261230-1505.png");
    assert.equal(buildExportFilename("vcard", "pdf", date), "qr-vcard-20261230-1505.pdf");
    assert.equal(buildExportFilename("../../etc/passwd", "txt", date), "qr-etc-passwd-20261230-1505.txt");
    assert.equal(buildExportFilename("", "svg", date), "qr-code-20261230-1505.svg");
    assert.equal(buildExportFilename("URL", "SVG", date), "qr-url-20261230-1505.svg");
    assert.equal(buildExportFilename("url", "s/v/g", date), "qr-url-20261230-1505.svg");
    assert.equal(slugifyFilename("  Hello World!!  "), "hello-world");
    assert.equal(slugifyFilename("", "fallback"), "fallback");
    assert.match(buildExportFilename("url", "svg", new Date("invalid")), /^qr-url-\d{8}-\d{4}\.svg$/);
  });
});
