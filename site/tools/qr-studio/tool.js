// ForgeDesk QR Code Studio — pure engine (zero DOM globals; safe in browser and Node.js).
// Implements ISO/IEC 18004 QR encoding from scratch: byte mode (UTF-8), versions 1–40,
// ECC L/M/Q/H, GF(256) Reed-Solomon with block splitting + interleaving, function patterns,
// format BCH(15,5), version BCH(18,6), all 8 data masks with ISO penalty scoring,
// validated payload builders, vector SVG, PNG render plan, and a print-ready PDF writer.

export const MIN_VERSION = 1;
export const MAX_VERSION = 40;
export const ECC_LEVELS = ["L", "M", "Q", "H"];
export const ECC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };
export const ECC_INFO = {
  L: { label: "Low", recovery: "~7% recovery", hint: "Smallest code — avoid logos." },
  M: { label: "Medium", recovery: "~15% recovery", hint: "Balanced default for screens and print." },
  Q: { label: "Quartile", recovery: "~25% recovery", hint: "Recommended when a center logo is present." },
  H: { label: "High", recovery: "~30% recovery", hint: "Most robust — best for logos and rough print." },
};
export const QUIET_MIN = 2;
export const QUIET_MAX = 8;
export const PNG_SIZES = [256, 512, 1024, 2048];
export const MODULE_SHAPES = ["square", "rounded", "dots"];
export const LOGO_SAFE_PCT = 20;
export const FORMAT_GENERATOR = 0x537;
export const FORMAT_MASK = 0x5412;
export const VERSION_GENERATOR = 0x1f25;
export const CONTENT_TYPES = [
  { id: "url", label: "URL" },
  { id: "wifi", label: "Wi-Fi" },
  { id: "vcard", label: "vCard" },
  { id: "email", label: "Email" },
  { id: "sms", label: "SMS" },
  { id: "geo", label: "Geo" },
  { id: "event", label: "Event" },
  { id: "text", label: "Text" },
];

/* ------------------------------------------------------------------ *
 * 1. Standard tables (ISO/IEC 18004)                                  *
 * ------------------------------------------------------------------ */

// Error-correction codewords per block, indexed by version - 1.
const ECC_PER_BLOCK = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};

// Number of error-correction blocks, indexed by version - 1.
const ECC_BLOCKS = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

// Alignment pattern center coordinates, indexed by version - 1.
export const ALIGNMENT_POSITIONS = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
  [6, 30, 58, 86],
  [6, 34, 62, 90],
  [6, 28, 50, 72, 94],
  [6, 26, 50, 74, 98],
  [6, 30, 54, 78, 102],
  [6, 28, 54, 80, 106],
  [6, 32, 58, 84, 110],
  [6, 30, 58, 86, 114],
  [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122],
  [6, 30, 54, 78, 102, 126],
  [6, 26, 52, 78, 104, 130],
  [6, 30, 56, 82, 108, 134],
  [6, 34, 60, 86, 112, 138],
  [6, 30, 58, 86, 114, 142],
  [6, 34, 62, 90, 118, 146],
  [6, 30, 54, 78, 102, 126, 150],
  [6, 24, 50, 76, 102, 128, 154],
  [6, 28, 54, 80, 106, 132, 158],
  [6, 32, 58, 84, 110, 136, 162],
  [6, 26, 54, 82, 110, 138, 166],
  [6, 30, 58, 86, 114, 142, 170],
];

/* ------------------------------------------------------------------ *
 * 2. Small shared helpers                                             *
 * ------------------------------------------------------------------ */

export function clampInt(value, min, max) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function clampNumber(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function assertVersion(version) {
  const v = Math.round(Number(version));
  if (!Number.isInteger(v) || v < MIN_VERSION || v > MAX_VERSION) {
    throw new RangeError(`QR version must be an integer between ${MIN_VERSION} and ${MAX_VERSION}.`);
  }
  return v;
}

export function assertEcc(ecc) {
  const e = String(ecc ?? "").toUpperCase();
  if (!ECC_LEVELS.includes(e)) throw new RangeError("ECC level must be one of L, M, Q, H.");
  return e;
}

export function utf8Bytes(text) {
  return new TextEncoder().encode(String(text ?? ""));
}

export function utf8ByteLength(text) {
  return utf8Bytes(text).length;
}

export function escapeXml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/* ------------------------------------------------------------------ *
 * 3. Capacity + block structure                                       *
 * ------------------------------------------------------------------ */

export function getNumRawDataModules(version) {
  const v = assertVersion(version);
  let result = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const numAlign = Math.floor(v / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (v >= 7) result -= 36;
  }
  return result;
}

export function getTotalCodewords(version) {
  return Math.floor(getNumRawDataModules(version) / 8);
}

export function getAlignmentPositions(version) {
  return ALIGNMENT_POSITIONS[assertVersion(version) - 1].slice();
}

export function getBlockSpec(version, ecc) {
  const v = assertVersion(version);
  const e = assertEcc(ecc);
  const ecCodewordsPerBlock = ECC_PER_BLOCK[e][v - 1];
  const numBlocks = ECC_BLOCKS[e][v - 1];
  const totalCodewords = getTotalCodewords(v);
  const eccCodewords = ecCodewordsPerBlock * numBlocks;
  const dataCodewords = totalCodewords - eccCodewords;
  const shortBlockLen = Math.floor(totalCodewords / numBlocks);
  const shortBlocks = numBlocks - (totalCodewords % numBlocks);
  const shortDataLen = shortBlockLen - ecCodewordsPerBlock;
  const longDataLen = shortDataLen + 1;
  const longBlocks = numBlocks - shortBlocks;
  return {
    version: v,
    ecc: e,
    ecCodewordsPerBlock,
    numBlocks,
    totalCodewords,
    dataCodewords,
    eccCodewords,
    shortBlocks,
    longBlocks,
    shortDataLen,
    longDataLen,
  };
}

export function getByteCapacity(version, ecc) {
  const spec = getBlockSpec(version, ecc);
  const countBits = spec.version <= 9 ? 8 : 16;
  return Math.floor((spec.dataCodewords * 8 - 4 - countBits) / 8);
}

export function selectVersion(byteLength, ecc, { minVersion = MIN_VERSION, maxVersion = MAX_VERSION } = {}) {
  const e = assertEcc(ecc);
  const len = Math.max(0, Math.round(Number(byteLength) || 0));
  const lo = clampInt(minVersion, MIN_VERSION, MAX_VERSION);
  const hi = clampInt(maxVersion, MIN_VERSION, MAX_VERSION);
  for (let v = lo; v <= hi; v++) {
    if (getByteCapacity(v, e) >= len) return v;
  }
  return null;
}

export function getCapacityInfo(byteLength, ecc, maxVersion = MAX_VERSION) {
  const e = assertEcc(ecc);
  const len = Math.max(0, Math.round(Number(byteLength) || 0));
  const maxCapacity = getByteCapacity(maxVersion, e);
  const version = selectVersion(len, e, { maxVersion });
  if (version == null) {
    return { ecc: e, bytes: len, version: null, capacity: maxCapacity, maxCapacity, percent: 100, overflow: true, overBy: len - maxCapacity, nextVersion: null, nextCapacity: null };
  }
  const capacity = getByteCapacity(version, e);
  const nextVersion = version < maxVersion ? version + 1 : null;
  return {
    ecc: e,
    bytes: len,
    version,
    capacity,
    maxCapacity,
    percent: capacity > 0 ? Math.min(100, (len / capacity) * 100) : 0,
    overflow: false,
    overBy: 0,
    nextVersion,
    nextCapacity: nextVersion ? getByteCapacity(nextVersion, e) : null,
  };
}

/* ------------------------------------------------------------------ *
 * 4. GF(256) arithmetic + Reed-Solomon                                *
 * ------------------------------------------------------------------ */

export const GF_EXP = new Uint8Array(512);
export const GF_LOG = new Uint8Array(256);
(function initGaloisField() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d; // primitive polynomial x^8 + x^4 + x^3 + x^2 + 1
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

export function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

/**
 * Reed-Solomon generator polynomial ∏(x - α^i) for i in [0, degree).
 * Returned in descending coefficient order with gen[0] = 1.
 */
export function rsGeneratorPoly(degree) {
  const d = Math.max(0, Math.round(Number(degree)));
  let gen = [1];
  for (let i = 0; i < d; i++) {
    const root = GF_EXP[i];
    const next = new Array(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], root);
    }
    gen = next;
  }
  return gen;
}

/**
 * Compute the `degree` Reed-Solomon error-correction codewords for a data block.
 * Equivalent to the remainder of data(x) * x^degree divided by the generator polynomial.
 */
export function rsComputeRemainder(data, degree) {
  const d = Math.max(0, Math.round(Number(degree)));
  if (d === 0) return [];
  const gen = rsGeneratorPoly(d);
  const rem = new Array(d).fill(0);
  for (const byte of data) {
    const factor = (byte ^ rem[0]) & 0xff;
    rem.shift();
    rem.push(0);
    if (factor !== 0) {
      for (let i = 0; i < d; i++) rem[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return rem;
}

/**
 * Evaluate a codeword block (data + ecc) at α^0..α^(eccLen-1). All syndromes must be zero
 * for a valid Reed-Solomon codeword.
 */
export function rsSyndromes(codeword, eccLen) {
  const out = [];
  for (let i = 0; i < eccLen; i++) {
    const root = GF_EXP[i];
    let acc = 0;
    for (const c of codeword) acc = gfMul(acc, root) ^ c;
    out.push(acc);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 5. Data codeword construction + interleaving                        *
 * ------------------------------------------------------------------ */

export function buildDataCodewords(bytes, version, ecc) {
  const spec = getBlockSpec(version, ecc);
  const capacity = getByteCapacity(version, ecc);
  if (bytes.length > capacity) {
    throw new RangeError(`Payload of ${bytes.length} bytes exceeds the ${capacity}-byte capacity of version ${spec.version}-${spec.ecc}.`);
  }
  const bits = [];
  const pushBits = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  pushBits(0b0100, 4); // byte mode indicator
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16); // character count indicator
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  const capacityBits = spec.dataCodewords * 8;
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    out.push(byte);
  }
  const pads = [0xec, 0x11];
  for (let i = 0; out.length < spec.dataCodewords; i++) out.push(pads[i % 2]);
  return out;
}

export function buildBlocks(dataCodewords, version, ecc) {
  const spec = getBlockSpec(version, ecc);
  if (dataCodewords.length !== spec.dataCodewords) {
    throw new RangeError(`Expected ${spec.dataCodewords} data codewords, received ${dataCodewords.length}.`);
  }
  const blocks = [];
  let offset = 0;
  for (let i = 0; i < spec.numBlocks; i++) {
    const len = i < spec.shortBlocks ? spec.shortDataLen : spec.longDataLen;
    const data = dataCodewords.slice(offset, offset + len);
    offset += len;
    const eccBytes = rsComputeRemainder(data, spec.ecCodewordsPerBlock);
    blocks.push({ index: i, data, ecc: eccBytes });
  }
  return blocks;
}

export function interleaveBlocks(blocks, version, ecc) {
  const spec = getBlockSpec(version, ecc);
  if (blocks.length !== spec.numBlocks) {
    throw new RangeError(`Expected ${spec.numBlocks} blocks, received ${blocks.length}.`);
  }
  const out = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) {
    for (const block of blocks) {
      if (i < block.data.length) out.push(block.data[i]);
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i++) {
    for (const block of blocks) out.push(block.ecc[i]);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 6. BCH format / version information                                 *
 * ------------------------------------------------------------------ */

export function encodeFormatBits(ecc, mask) {
  const e = assertEcc(ecc);
  const m = clampInt(mask, 0, 7);
  const data = (ECC_FORMAT_BITS[e] << 3) | m;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * FORMAT_GENERATOR);
  return (((data << 10) | (rem & 0x3ff)) ^ FORMAT_MASK) & 0x7fff;
}

export function encodeVersionBits(version) {
  const v = assertVersion(version);
  if (v < 7) return null;
  let rem = v;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * VERSION_GENERATOR);
  return ((v << 12) | (rem & 0xfff)) & 0x3ffff;
}

/* ------------------------------------------------------------------ *
 * 7. Matrix construction, masks, penalty                              *
 * ------------------------------------------------------------------ */

export function maskCondition(mask, x, y) {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: throw new RangeError("Mask pattern must be an integer between 0 and 7.");
  }
}

/**
 * Build a complete QR module matrix for the given final codeword sequence and mask.
 * matrix[y][x] === 1 means a dark module. isFunction marks reserved function modules.
 */
export function buildMatrix(codewords, version, ecc, mask) {
  const ver = assertVersion(version);
  const e = assertEcc(ecc);
  const m = clampInt(mask, 0, 7);
  const size = ver * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

  const setFn = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark ? 1 : 0;
    isFunction[y][x] = 1;
  };

  // Timing patterns (row 6 and column 6)
  for (let i = 0; i < size; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Finder patterns + separators (9x9 footprint including the white separator ring)
  const drawFinder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFn(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // Alignment patterns
  const positions = ALIGNMENT_POSITIONS[ver - 1];
  const n = positions.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      const cx = positions[i];
      const cy = positions[j];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Format information (two copies + fixed dark module)
  const drawFormat = (maskBits) => {
    const bits = encodeFormatBits(e, maskBits);
    const bit = (i) => ((bits >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
    setFn(8, 7, bit(6));
    setFn(8, 8, bit(7));
    setFn(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
    setFn(8, size - 8, true); // dark module
  };
  drawFormat(0);

  // Version information (versions 7 and above)
  if (ver >= 7) {
    const bits = encodeVersionBits(ver);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  // Data + ECC placement in the two-module-wide upward/downward zigzag
  const totalBits = codewords.length * 8;
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIndex < totalBits) {
          modules[y][x] = (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
          bitIndex++;
        }
      }
    }
  }

  // Apply data mask to non-function modules
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isFunction[y][x] && maskCondition(m, x, y)) modules[y][x] ^= 1;
    }
  }

  // Format bits encode the real mask and are written last
  drawFormat(m);

  return { matrix: modules, isFunction, size, version: ver, ecc: e, mask: m, dataBitsPlaced: bitIndex };
}

const PENALTY_PATTERN_A = 0b10111010000;
const PENALTY_PATTERN_B = 0b00001011101;

export function computePenaltyBreakdown(matrix) {
  const size = matrix.length;
  let runs = 0;
  let blocks = 0;
  let finderLike = 0;

  const at = (y, x) => (matrix[y][x] ? 1 : 0);

  // Rule 1: runs of five or more same-colour modules in rows or columns
  for (let y = 0; y < size; y++) {
    let color = at(y, 0);
    let len = 1;
    for (let x = 1; x < size; x++) {
      if (at(y, x) === color) len++;
      else {
        if (len >= 5) runs += 3 + (len - 5);
        color = at(y, x);
        len = 1;
      }
    }
    if (len >= 5) runs += 3 + (len - 5);
  }
  for (let x = 0; x < size; x++) {
    let color = at(0, x);
    let len = 1;
    for (let y = 1; y < size; y++) {
      if (at(y, x) === color) len++;
      else {
        if (len >= 5) runs += 3 + (len - 5);
        color = at(y, x);
        len = 1;
      }
    }
    if (len >= 5) runs += 3 + (len - 5);
  }

  // Rule 2: 2x2 blocks of identical colour
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = at(y, x);
      if (c === at(y, x + 1) && c === at(y + 1, x) && c === at(y + 1, x + 1)) blocks += 3;
    }
  }

  // Rule 3: finder-like 1:1:3:1:1 patterns with four light modules on either side
  const scanLine = (getter) => {
    let win = 0;
    for (let i = 0; i < size; i++) {
      win = ((win << 1) | getter(i)) & 0x7ff;
      if (i >= 10 && (win === PENALTY_PATTERN_A || win === PENALTY_PATTERN_B)) finderLike += 40;
    }
  };
  for (let y = 0; y < size; y++) scanLine((i) => at(y, i));
  for (let x = 0; x < size; x++) scanLine((i) => at(i, x));

  // Rule 4: dark/light balance
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) dark += at(y, x);
  }
  const total = size * size;
  const percent = (dark * 100) / total;
  const balance = Math.floor(Math.abs(percent - 50) / 5) * 10;

  return { runs, blocks, finderLike, balance, dark, total, totalPenalty: runs + blocks + finderLike + balance };
}

export function computePenalty(matrix) {
  return computePenaltyBreakdown(matrix).totalPenalty;
}

/* ------------------------------------------------------------------ *
 * 8. Top-level encoder                                                *
 * ------------------------------------------------------------------ */

export function encodeQR(text, options = {}) {
  const ecc = assertEcc(options.ecc ?? "M");
  const minVersion = clampInt(options.minVersion ?? MIN_VERSION, MIN_VERSION, MAX_VERSION);
  const maxVersion = clampInt(options.maxVersion ?? MAX_VERSION, MIN_VERSION, MAX_VERSION);
  const source = String(text ?? "");
  if (source.length === 0) {
    return { ok: false, code: "EMPTY", error: "Payload is empty — enter content to encode.", ecc };
  }
  const bytes = utf8Bytes(source);
  const version = selectVersion(bytes.length, ecc, { minVersion, maxVersion });
  if (version == null) {
    const maxCapacity = getByteCapacity(maxVersion, ecc);
    return {
      ok: false,
      code: "OVERFLOW",
      error: `Payload is ${bytes.length} bytes — ${bytes.length - maxCapacity} byte${bytes.length - maxCapacity === 1 ? "" : "s"} over the ${maxCapacity}-byte limit at ECC ${ecc} (version ${maxVersion}).`,
      bytes: bytes.length,
      maxCapacity,
      ecc,
    };
  }

  const spec = getBlockSpec(version, ecc);
  const dataCodewords = buildDataCodewords(bytes, version, ecc);
  const blocks = buildBlocks(dataCodewords, version, ecc);
  const codewords = interleaveBlocks(blocks, version, ecc);

  let chosenMask = options.mask;
  let built = null;
  let penaltyScores = null;

  if (chosenMask == null) {
    let bestPenalty = Infinity;
    penaltyScores = [];
    for (let m = 0; m < 8; m++) {
      const candidate = buildMatrix(codewords, version, ecc, m);
      const penalty = computePenalty(candidate.matrix);
      penaltyScores.push(penalty);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        chosenMask = m;
        built = candidate;
      }
    }
  } else {
    chosenMask = clampInt(chosenMask, 0, 7);
    built = buildMatrix(codewords, version, ecc, chosenMask);
    penaltyScores = [computePenalty(built.matrix)];
  }

  return {
    ok: true,
    code: null,
    error: null,
    matrix: built.matrix,
    isFunction: built.isFunction,
    size: built.size,
    version,
    ecc,
    mask: chosenMask,
    bytes: bytes.length,
    capacity: getByteCapacity(version, ecc),
    dataCodewords: dataCodewords.length,
    eccCodewords: spec.eccCodewords,
    totalCodewords: spec.totalCodewords,
    numBlocks: spec.numBlocks,
    ecCodewordsPerBlock: spec.ecCodewordsPerBlock,
    penalty: computePenalty(built.matrix),
    penaltyScores,
    codewords,
    blocks,
  };
}

/* ------------------------------------------------------------------ *
 * 9. Payload builders (validated + escaped)                           *
 * ------------------------------------------------------------------ */

function result(ok, payload, error, warnings, meta) {
  return { ok, payload: ok ? payload : "", error: ok ? null : error, warnings: warnings || [], meta: meta || {} };
}

function fail(error) {
  return result(false, "", error, []);
}

export function escapeWifiValue(value) {
  return String(value ?? "").replace(/([\\;,:"])/g, "\\$1");
}

export function buildUrlPayload({ url = "", autoHttps = true } = {}) {
  const raw = String(url ?? "").trim();
  if (!raw) return fail("Enter a URL or domain to encode.");
  if (/\s/.test(raw)) return fail("URLs cannot contain spaces — replace spaces with %20.");
  const warnings = [];
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
  if (!hasScheme && !autoHttps) return fail("Add a scheme such as https:// or enable “Auto-prepend https://”.");
  const candidate = hasScheme ? raw : `https://${raw}`;
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return fail("That does not look like a valid URL. Example: https://example.com/page");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return fail("Only http:// and https:// links are supported in URL mode. Use Plain Text for other schemes.");
  }
  if (!parsed.hostname) return fail("Enter a complete URL including a domain, e.g. https://example.com.");
  if (parsed.protocol === "http:") warnings.push("This link uses unencrypted http:// — prefer https:// when possible.");
  if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost" && !/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) {
    warnings.push("The hostname has no domain extension — double-check the address before printing.");
  }
  return result(true, parsed.href, null, warnings, { hostname: parsed.hostname, protocol: parsed.protocol });
}

export function buildTextPayload({ text = "" } = {}) {
  const value = String(text ?? "");
  if (value.trim().length === 0) return fail("Enter some text to encode.");
  const warnings = [];
  if (value.length > 1000) warnings.push("Long plain-text payloads create dense codes — keep text under ~1,000 characters for easy scanning.");
  return result(true, value, null, warnings, { lines: value.split(/\r\n|\r|\n/).length });
}

export function buildWifiPayload({ ssid = "", password = "", security = "WPA", hidden = false } = {}) {
  const rawSsid = String(ssid ?? "");
  if (rawSsid.length === 0) return fail("Enter the Wi-Fi network name (SSID).");
  const sec = ["WPA", "WEP", "nopass"].includes(security) ? security : "WPA";
  const pwd = String(password ?? "");
  const warnings = [];
  if (utf8ByteLength(rawSsid) > 32) warnings.push("SSID is longer than 32 bytes — most networks reject names that long.");
  if (sec === "nopass" && pwd.length > 0) warnings.push("Open network selected — the password field is ignored.");
  if (sec !== "nopass" && pwd.length === 0) warnings.push("No password set — most devices will refuse to join. Add the password or choose Open network.");
  const parts = [`T:${sec}`, `S:${escapeWifiValue(rawSsid)}`];
  if (sec !== "nopass") parts.push(`P:${escapeWifiValue(pwd)}`);
  if (hidden) parts.push("H:true");
  const payload = `WIFI:${parts.join(";")};;`;
  return result(true, payload, null, warnings, { security: sec, hidden: Boolean(hidden) });
}

export function escapeVcardValue(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function foldVcardLine(line, limit = 75) {
  const text = String(line ?? "");
  if (utf8ByteLength(text) <= limit) return text;
  const segments = [];
  let current = "";
  let currentBytes = 0;
  let isFirst = true;
  for (const ch of text) {
    const chBytes = utf8ByteLength(ch);
    const maxBytes = isFirst ? limit : limit - 1; // continuation lines start with one space
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      segments.push((isFirst ? "" : " ") + current);
      isFirst = false;
      current = "";
      currentBytes = 0;
    }
    current += ch;
    currentBytes += chBytes;
  }
  if (current.length > 0) segments.push((isFirst ? "" : " ") + current);
  return segments.join("\r\n");
}

export function buildVcardPayload(fields = {}) {
  const get = (key) => String(fields[key] ?? "").trim();
  const first = get("firstName");
  const last = get("lastName");
  const org = get("org");
  const title = get("title");
  const phone = get("phone");
  const email = get("email");
  let website = get("website");
  const address = get("address");
  const city = get("city");
  const state = get("state");
  const zip = get("zip");
  const country = get("country");
  const note = get("note");

  const fullName = `${first} ${last}`.trim();
  if (!fullName && !org) return fail("Enter at least a first or last name (or an organization) for the vCard.");
  if (email && !isValidEmail(email)) return fail("The email address in the vCard is not valid. Example: name@example.com");
  if (website && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(website)) {
    if (/\s/.test(website)) return fail("The website address contains spaces.");
    website = `https://${website}`;
  }

  const warnings = [];
  if (!phone && !email) warnings.push("No phone or email included — the saved contact will only contain a name.");
  if (utf8ByteLength(fullName) > 60) warnings.push("Very long names may be truncated by some contact apps.");

  const lines = ["BEGIN:VCARD", "VERSION:3.0"];
  lines.push(`N:${escapeVcardValue(last)};${escapeVcardValue(first)};;;`);
  lines.push(`FN:${escapeVcardValue(fullName || org)}`);
  if (org) lines.push(`ORG:${escapeVcardValue(org)}`);
  if (title) lines.push(`TITLE:${escapeVcardValue(title)}`);
  if (phone) lines.push(`TEL;TYPE=CELL:${escapeVcardValue(phone)}`);
  if (email) lines.push(`EMAIL;TYPE=INTERNET:${escapeVcardValue(email)}`);
  if (website) lines.push(`URL:${escapeVcardValue(website)}`);
  if (address || city || state || zip || country) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVcardValue(address)};${escapeVcardValue(city)};${escapeVcardValue(state)};${escapeVcardValue(zip)};${escapeVcardValue(country)}`);
  }
  if (note) lines.push(`NOTE:${escapeVcardValue(note)}`);
  lines.push("END:VCARD");

  const payload = lines.map((line) => foldVcardLine(line)).join("\r\n");
  return result(true, payload, null, warnings, { fullName: fullName || org });
}

export function isValidEmail(value) {
  const s = String(value ?? "").trim();
  if (s.length === 0 || s.length > 254) return false;
  return /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(s);
}

export function buildEmailPayload({ to = "", subject = "", body = "" } = {}) {
  const recipient = String(to ?? "").trim();
  if (!recipient) return fail("Enter a recipient email address.");
  if (!isValidEmail(recipient)) return fail("Enter a valid recipient email address. Example: hello@example.com");
  const subj = String(subject ?? "");
  const msg = String(body ?? "");
  const params = [];
  if (subj.length > 0) params.push(`subject=${encodeURIComponent(subj)}`);
  if (msg.length > 0) params.push(`body=${encodeURIComponent(msg)}`);
  const payload = `mailto:${recipient}${params.length ? `?${params.join("&")}` : ""}`;
  const warnings = [];
  if (!subj && !msg) warnings.push("No subject or body set — the QR only opens a blank email to this recipient.");
  return result(true, payload, null, warnings, { recipient });
}

export function buildSmsPayload({ phone = "", message = "" } = {}) {
  const cleaned = String(phone ?? "").trim().replace(/[\s().-]/g, "");
  if (!cleaned) return fail("Enter a phone number for the SMS.");
  if (!/^\+?\d{3,15}$/.test(cleaned)) return fail("Enter a valid phone number (3–15 digits, optional leading +).");
  const body = String(message ?? "").replace(/\r\n|\r|\n/g, " ").trim();
  const warnings = [];
  if (body.length > 160) warnings.push("Message exceeds 160 characters — some scanners truncate long SMS bodies.");
  const payload = body.length > 0 ? `SMSTO:${cleaned}:${body}` : `SMSTO:${cleaned}`;
  return result(true, payload, null, warnings, { phone: cleaned, length: body.length });
}

export function buildGeoPayload({ lat = "", lng = "", label = "" } = {}) {
  const latRaw = String(lat ?? "").trim();
  const lngRaw = String(lng ?? "").trim();
  if (!latRaw || !lngRaw) return fail("Enter both latitude and longitude.");
  const latNum = Number(latRaw);
  const lngNum = Number(lngRaw);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return fail("Latitude and longitude must be decimal numbers.");
  if (latNum < -90 || latNum > 90) return fail("Latitude must be between -90 and 90 degrees.");
  if (lngNum < -180 || lngNum > 180) return fail("Longitude must be between -180 and 180 degrees.");
  const latStr = String(latNum === 0 ? 0 : latNum);
  const lngStr = String(lngNum === 0 ? 0 : lngNum);
  const cleanLabel = String(label ?? "").replace(/[()\r\n]/g, " ").replace(/\s+/g, " ").trim();
  const payload = cleanLabel ? `geo:${latStr},${lngStr}?q=${latStr},${lngStr}(${cleanLabel})` : `geo:${latStr},${lngStr}`;
  return result(true, payload, null, [], { lat: latNum, lng: lngNum, label: cleanLabel });
}

export function escapeIcsText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function formatUtcIcsDate(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

export function buildEventPayload({ title = "", location = "", start = "", end = "", description = "" } = {}) {
  const summary = String(title ?? "").trim();
  if (!summary) return fail("Enter an event title.");
  const startRaw = String(start ?? "").trim();
  const endRaw = String(end ?? "").trim();
  if (!startRaw) return fail("Enter a start date and time for the event.");
  if (!endRaw) return fail("Enter an end date and time for the event.");
  const startDate = new Date(startRaw);
  const endDate = new Date(endRaw);
  if (Number.isNaN(startDate.getTime())) return fail("The event start date/time is not valid.");
  if (Number.isNaN(endDate.getTime())) return fail("The event end date/time is not valid.");
  if (endDate.getTime() <= startDate.getTime()) return fail("The event end must be later than the start.");
  const dtStart = formatUtcIcsDate(startDate);
  const dtEnd = formatUtcIcsDate(endDate);
  const warnings = [];
  if (endDate.getTime() - startDate.getTime() > 7 * 24 * 3600 * 1000) warnings.push("This event lasts more than 7 days — double-check the end date.");
  const lines = ["BEGIN:VEVENT", `SUMMARY:${escapeIcsText(summary)}`];
  const loc = String(location ?? "").trim();
  if (loc) lines.push(`LOCATION:${escapeIcsText(loc)}`);
  lines.push(`DTSTART:${dtStart}`, `DTEND:${dtEnd}`);
  const desc = String(description ?? "").trim();
  if (desc) lines.push(`DESCRIPTION:${escapeIcsText(desc)}`);
  lines.push("END:VEVENT");
  return result(true, lines.join("\r\n"), null, warnings, { dtStart, dtEnd, durationMinutes: Math.round((endDate.getTime() - startDate.getTime()) / 60000) });
}

export function buildPayload(type, fields = {}) {
  let res;
  switch (type) {
    case "url": res = buildUrlPayload(fields); break;
    case "text": res = buildTextPayload(fields); break;
    case "wifi": res = buildWifiPayload(fields); break;
    case "vcard": res = buildVcardPayload(fields); break;
    case "email": res = buildEmailPayload(fields); break;
    case "sms": res = buildSmsPayload(fields); break;
    case "geo": res = buildGeoPayload(fields); break;
    case "event": res = buildEventPayload(fields); break;
    default: res = fail(`Unknown content type: ${String(type)}`);
  }
  const payload = res.ok ? res.payload : "";
  return { ...res, type, payload, chars: payload.length, bytes: utf8ByteLength(payload) };
}

/* ------------------------------------------------------------------ *
 * 10. Design helpers (colours, contrast, logo)                        *
 * ------------------------------------------------------------------ */

export function normalizeHexColor(value, fallback = "#000000") {
  const s = String(value ?? "").trim();
  if (/^#?[0-9a-fA-F]{6}$/.test(s)) return `#${s.replace(/^#/, "").toLowerCase()}`;
  if (/^#?[0-9a-fA-F]{3}$/.test(s)) {
    const t = s.replace(/^#/, "").toLowerCase();
    return `#${t[0]}${t[0]}${t[1]}${t[1]}${t[2]}${t[2]}`;
  }
  return fallback;
}

export function hexToRgb(hex) {
  const h = normalizeHexColor(hex, "#000000");
  return {
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16),
  };
}

export function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lin = (channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export function evaluateQrContrast(fg, bg, transparent = false) {
  const fore = normalizeHexColor(fg, "#000000");
  const back = transparent ? "#ffffff" : normalizeHexColor(bg, "#ffffff");
  const ratio = contrastRatio(fore, back);
  const inverted = relativeLuminance(fore) > relativeLuminance(back);
  const level = ratio < 3 ? "danger" : ratio < 4.5 ? "warn" : "ok";
  const warnings = [];
  if (ratio < 3) warnings.push(`Very low contrast (${ratio.toFixed(1)}:1) — scanners may not read this code. Use a darker foreground or lighter background.`);
  else if (ratio < 4.5) warnings.push(`Modest contrast (${ratio.toFixed(1)}:1) — test with two phones before printing.`);
  if (inverted) warnings.push("Inverted colours (light modules on a dark background) fail on some scanners — test before sharing.");
  return { ratio, level, inverted, effectiveBg: back, warnings };
}

const LOGO_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function normalizeLogo(logo) {
  if (!logo || typeof logo !== "object") return null;
  const dataUrl = String(logo.dataUrl ?? "");
  if (dataUrl.length > 2_500_000 || !LOGO_DATA_URL_RE.test(dataUrl)) return null;
  return {
    dataUrl,
    width: clampInt(logo.width ?? 0, 0, 8192),
    height: clampInt(logo.height ?? 0, 0, 8192),
    name: String(logo.name ?? "logo").slice(0, 80),
    bytes: clampInt(logo.bytes ?? Math.floor((dataUrl.length * 3) / 4), 0, 2_000_000),
  };
}

export function normalizeDesign(design = {}) {
  const rawEcc = String(design.ecc ?? "M").trim().toUpperCase();
  const ecc = ECC_LEVELS.includes(rawEcc) ? rawEcc : "M";
  const quiet = clampInt(design.quiet ?? 4, QUIET_MIN, QUIET_MAX);
  const shape = MODULE_SHAPES.includes(design.shape) ? design.shape : "square";
  const fg = normalizeHexColor(design.fg, "#000000");
  const bg = normalizeHexColor(design.bg, "#ffffff");
  const transparent = Boolean(design.transparent);
  const size = PNG_SIZES.includes(Number(design.size)) ? Number(design.size) : 1024;
  const logoScalePct = clampNumber(design.logoScalePct ?? 18, 8, 30);
  return {
    ecc,
    quiet,
    shape,
    fg,
    bg,
    transparent,
    size,
    logoScalePct,
    logo: normalizeLogo(design.logo),
    caption: String(design.caption ?? "Scan me").slice(0, 80),
  };
}

/* ------------------------------------------------------------------ *
 * 11. Geometry, SVG, PNG plan                                         *
 * ------------------------------------------------------------------ */

function fmt(n, digits = 3) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "0";
  return String(Number(v.toFixed(digits)));
}

export function getQrGeometry(matrix, options = {}) {
  const size = matrix.length;
  const quiet = clampInt(options.quiet ?? 4, QUIET_MIN, QUIET_MAX);
  const total = size + 2 * quiet;
  const shape = MODULE_SHAPES.includes(options.shape) ? options.shape : "square";
  const fg = normalizeHexColor(options.fg, "#000000");
  const bg = normalizeHexColor(options.bg, "#ffffff");
  const transparent = Boolean(options.transparent);
  const logo = normalizeLogo(options.logo);
  const scale = clampNumber(options.logoScalePct ?? 18, 8, 30) / 100;
  let logoBox = null;
  if (logo) {
    const side = scale * size;
    const cx = quiet + size / 2;
    const cy = quiet + size / 2;
    const knockoutSide = side * 1.24;
    logoBox = {
      cx,
      cy,
      side,
      x: cx - side / 2,
      y: cy - side / 2,
      knockout: {
        x: cx - knockoutSide / 2,
        y: cy - knockoutSide / 2,
        w: knockoutSide,
        h: knockoutSide,
        rx: knockoutSide * 0.14,
      },
    };
  }
  return { size, quiet, total, shape, fg, bg, transparent, logo, logoBox };
}

/**
 * Vector SVG with viewBox including the quiet zone. All user-controlled values are
 * validated or XML-escaped; colours fall back to safe hex values.
 */
export function buildQrSvg(matrix, options = {}) {
  const g = getQrGeometry(matrix, options);
  const { size, quiet, total, shape, fg, bg, transparent, logo, logoBox } = g;
  const px = clampInt(options.size ?? 1024, 64, 8192);
  const title = escapeXml(String(options.title ?? "QR code"));
  const lines = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${total} ${total}" role="img" aria-label="${title}"${shape === "square" ? ' shape-rendering="crispEdges"' : ""}>`
  );
  lines.push(`<title>${title}</title>`);
  if (!transparent) lines.push(`<rect width="${total}" height="${total}" fill="${bg}"/>`);

  if (shape === "square") {
    const parts = [];
    for (let y = 0; y < size; y++) {
      let x = 0;
      while (x < size) {
        if (!matrix[y][x]) { x++; continue; }
        let run = 1;
        while (x + run < size && matrix[y][x + run]) run++;
        parts.push(`M${quiet + x} ${quiet + y}h${run}v1h-${run}z`);
        x += run;
      }
    }
    if (parts.length) lines.push(`<path fill="${fg}" d="${parts.join("")}"/>`);
  } else if (shape === "rounded") {
    const rects = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (matrix[y][x]) rects.push(`<rect x="${quiet + x}" y="${quiet + y}" width="1" height="1" rx="0.32"/>`);
      }
    }
    if (rects.length) lines.push(`<g fill="${fg}">${rects.join("")}</g>`);
  } else {
    const dots = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (matrix[y][x]) dots.push(`<circle cx="${quiet + x + 0.5}" cy="${quiet + y + 0.5}" r="0.46"/>`);
      }
    }
    if (dots.length) lines.push(`<g fill="${fg}">${dots.join("")}</g>`);
  }

  if (logoBox && logo) {
    const k = logoBox.knockout;
    lines.push(`<rect x="${fmt(k.x)}" y="${fmt(k.y)}" width="${fmt(k.w)}" height="${fmt(k.h)}" rx="${fmt(k.rx)}" fill="#ffffff"/>`);
    lines.push(`<image href="${logo.dataUrl}" x="${fmt(logoBox.x)}" y="${fmt(logoBox.y)}" width="${fmt(logoBox.side)}" height="${fmt(logoBox.side)}" preserveAspectRatio="xMidYMid meet"/>`);
  }
  lines.push("</svg>");
  return lines.join("\n");
}

export function computePngLayout(exportSize, totalModules) {
  const S = clampInt(exportSize ?? 1024, 64, 4096);
  const total = Math.max(1, Math.round(Number(totalModules) || 1));
  const ppm = Math.max(1, Math.floor(S / total));
  const offset = Math.floor((S - ppm * total) / 2);
  return { canvasSize: S, ppm, offset, total, qrPixels: ppm * total };
}

export function buildPngRenderPlan(matrix, options = {}) {
  const g = getQrGeometry(matrix, options);
  const { canvasSize, ppm, offset, total } = computePngLayout(options.size ?? 1024, g.total);
  const modules = [];
  for (let y = 0; y < g.size; y++) {
    for (let x = 0; x < g.size; x++) {
      if (matrix[y][x]) {
        modules.push({ x: offset + (g.quiet + x) * ppm, y: offset + (g.quiet + y) * ppm, w: ppm, h: ppm });
      }
    }
  }
  const toPx = (v) => offset + v * ppm;
  let logo = null;
  if (g.logoBox && g.logo) {
    const k = g.logoBox.knockout;
    logo = {
      dataUrl: g.logo.dataUrl,
      knockout: {
        x: Math.round(toPx(k.x)),
        y: Math.round(toPx(k.y)),
        w: Math.round(k.w * ppm),
        h: Math.round(k.h * ppm),
        r: Math.round(k.rx * ppm),
      },
      box: {
        x: Math.round(toPx(g.logoBox.x)),
        y: Math.round(toPx(g.logoBox.y)),
        w: Math.round(g.logoBox.side * ppm),
        h: Math.round(g.logoBox.side * ppm),
      },
    };
  }
  return {
    canvasSize,
    ppm,
    offset,
    total: g.total,
    quiet: g.quiet,
    shape: g.shape,
    fg: g.fg,
    bg: g.bg,
    transparent: g.transparent,
    modules,
    logo,
    moduleCount: modules.length,
  };
}

/* ------------------------------------------------------------------ *
 * 12. Print-ready vector PDF writer (%PDF-1.4, byte-accurate xref)    *
 * ------------------------------------------------------------------ */

const PDF_PAGE = { width: 595.28, height: 841.89 }; // A4 in points

function asciiBytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0x7f;
  return out;
}

// WinAnsi-compatible single-byte encoding for PDF content streams (Latin-1 range kept intact).
function winAnsiBytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i] = code <= 255 ? code : 0x3f;
  }
  return out;
}

const PDF_CHAR_MAP = {
  "\u2014": "-", "\u2013": "-", "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"',
  "\u2022": "-", "\u2026": "...", "\u00a0": " ", "\u00b7": "-", "\u2192": "->", "\u20b9": "Rs.",
};

export function pdfSafeText(value, maxLength = 120) {
  const mapped = String(value ?? "").replace(/[\u2014\u2013\u2018\u2019\u201c\u201d\u2022\u2026\u00a0\u00b7\u2192\u20b9]/g, (ch) => PDF_CHAR_MAP[ch] || "-");
  let out = "";
  for (const ch of mapped) {
    const code = ch.codePointAt(0);
    if (code === 10 || code === 13 || code === 9) out += " ";
    else if (code >= 32 && code <= 126) out += ch;
    else if (code >= 160 && code <= 255) out += ch; // WinAnsi keeps Latin-1 glyphs
    else out += "?";
  }
  return out.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function pdfEscapeText(text) {
  return String(text ?? "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function estimateTextWidth(text, fontSize, bold = false) {
  let units = 0;
  for (const ch of String(text ?? "")) {
    if ("ilI.,'|!:; ".includes(ch)) units += 0.3;
    else if ("mwMW@".includes(ch)) units += 0.86;
    else if (ch >= "A" && ch <= "Z") units += 0.68;
    else units += 0.55;
  }
  return units * fontSize * (bold ? 1.05 : 1);
}

function pdfRoundRectPath(x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  const c = rr * 0.5522847498;
  return [
    `${fmt(x + rr)} ${fmt(y)} m`,
    `${fmt(x + w - rr)} ${fmt(y)} l`,
    `${fmt(x + w - rr + c)} ${fmt(y)} ${fmt(x + w)} ${fmt(y + rr - c)} ${fmt(x + w)} ${fmt(y + rr)} c`,
    `${fmt(x + w)} ${fmt(y + h - rr)} l`,
    `${fmt(x + w)} ${fmt(y + h - rr + c)} ${fmt(x + w - rr + c)} ${fmt(y + h)} ${fmt(x + w - rr)} ${fmt(y + h)} c`,
    `${fmt(x + rr)} ${fmt(y + h)} l`,
    `${fmt(x + rr - c)} ${fmt(y + h)} ${fmt(x)} ${fmt(y + h - rr + c)} ${fmt(x)} ${fmt(y + h - rr)} c`,
    `${fmt(x)} ${fmt(y + rr)} l`,
    `${fmt(x)} ${fmt(y + rr - c)} ${fmt(x + rr - c)} ${fmt(y)} ${fmt(x + rr)} ${fmt(y)} c`,
    "h",
  ].join(" ");
}

function pdfCirclePath(cx, cy, r) {
  const k = 0.5522847498 * r;
  return [
    `${fmt(cx + r)} ${fmt(cy)} m`,
    `${fmt(cx + r)} ${fmt(cy + k)} ${fmt(cx + k)} ${fmt(cy + r)} ${fmt(cx)} ${fmt(cy + r)} c`,
    `${fmt(cx - k)} ${fmt(cy + r)} ${fmt(cx - r)} ${fmt(cy + k)} ${fmt(cx - r)} ${fmt(cy)} c`,
    `${fmt(cx - r)} ${fmt(cy - k)} ${fmt(cx - k)} ${fmt(cy - r)} ${fmt(cx)} ${fmt(cy - r)} c`,
    `${fmt(cx + k)} ${fmt(cy - r)} ${fmt(cx + r)} ${fmt(cy - k)} ${fmt(cx + r)} ${fmt(cy)} c`,
    "h",
  ].join(" ");
}

function pdfRgb(rgb) {
  return `${fmt(rgb.r / 255)} ${fmt(rgb.g / 255)} ${fmt(rgb.b / 255)}`;
}

function pdfTextOp(text, font, size, colorRgb, centerX, baselineY, bold = false) {
  const width = estimateTextWidth(text, size, bold);
  const x = centerX - width / 2;
  return [
    "BT",
    `/${font} ${fmt(size)} Tf`,
    `${pdfRgb(colorRgb)} rg`,
    `1 0 0 1 ${fmt(x)} ${fmt(baselineY)} Tm`,
    `(${pdfEscapeText(text)}) Tj`,
    "ET",
  ].join("\n");
}

/**
 * Build a print-ready A4 PDF poster (vector QR, optional caption, optional embedded JPEG logo).
 * Returns a Uint8Array beginning with "%PDF-1.4" and ending with "%%EOF".
 */
export function buildQrPdf(matrix, options = {}) {
  const g = getQrGeometry(matrix, options);
  const pageW = PDF_PAGE.width;
  const pageH = PDF_PAGE.height;
  const caption = pdfSafeText(options.caption ?? "Scan me", 60) || "Scan me";
  const subtitle = pdfSafeText(options.subtitle ?? "", 120);
  const footer = pdfSafeText(options.footer ?? "Generated offline with ForgeDesk QR Code Studio", 100);
  const hint = pdfSafeText(options.hint ?? "Point your phone camera at the code", 80);
  const logoJpeg = options.logoJpeg && options.logoJpeg.bytes && options.logoJpeg.bytes.length > 0 && options.logoJpeg.width > 0 && options.logoJpeg.height > 0 ? options.logoJpeg : null;

  const qrSide = 360;
  const qrLeft = (pageW - qrSide) / 2;
  const qrTop = 158;
  const cell = qrSide / g.total;
  const fgRgb = hexToRgb(g.fg);
  const bgRgb = hexToRgb(g.bg);
  const ink = { r: 24, g: 24, b: 27 };
  const muted = { r: 100, g: 100, b: 110 };
  const ops = [];

  // Header text
  ops.push(pdfTextOp(caption, "F2", 24, ink, pageW / 2, pageH - 98, true));
  if (subtitle) ops.push(pdfTextOp(subtitle, "F1", 10.5, muted, pageW / 2, pageH - 120, false));

  // QR square in PDF coordinates (origin bottom-left)
  const sqBottom = pageH - qrTop - qrSide;
  if (!g.transparent) {
    ops.push(`${pdfRgb(bgRgb)} rg`);
    ops.push(`${fmt(qrLeft)} ${fmt(sqBottom)} ${fmt(qrSide)} ${fmt(qrSide)} re f`);
  }
  ops.push(`${pdfRgb(fgRgb)} rg`);

  const cellTop = (row, col) => pageH - qrTop - (g.quiet + row) * cell;
  const moduleLeft = (col) => qrLeft + (g.quiet + col) * cell;

  if (g.shape === "square") {
    const segs = [];
    for (let y = 0; y < g.size; y++) {
      for (let x = 0; x < g.size; x++) {
        if (!matrix[y][x]) continue;
        const bx = moduleLeft(x);
        const by = cellTop(y + 1, x);
        segs.push(`${fmt(bx)} ${fmt(by)} ${fmt(cell)} ${fmt(cell)} re`);
      }
    }
    if (segs.length) ops.push(`${segs.join("\n")}\nf`);
  } else if (g.shape === "rounded") {
    const segs = [];
    for (let y = 0; y < g.size; y++) {
      for (let x = 0; x < g.size; x++) {
        if (!matrix[y][x]) continue;
        segs.push(pdfRoundRectPath(moduleLeft(x), cellTop(y + 1, x), cell, cell, cell * 0.32));
      }
    }
    if (segs.length) ops.push(`${segs.join("\n")}\nf`);
  } else {
    const segs = [];
    for (let y = 0; y < g.size; y++) {
      for (let x = 0; x < g.size; x++) {
        if (!matrix[y][x]) continue;
        segs.push(pdfCirclePath(moduleLeft(x) + cell / 2, cellTop(y + 1, x) + cell / 2, cell * 0.46));
      }
    }
    if (segs.length) ops.push(`${segs.join("\n")}\nf`);
  }

  // Optional logo knockout + embedded JPEG
  let embeddedLogo = false;
  if (g.logoBox) {
    const toX = (v) => qrLeft + v * cell;
    const toY = (topModuleUnits) => pageH - qrTop - topModuleUnits * cell;
    const k = g.logoBox.knockout;
    ops.push("1 1 1 rg");
    ops.push(pdfRoundRectPath(toX(k.x), toY(k.y + k.h), k.w * cell, k.h * cell, k.rx * cell));
    ops.push("f");
    if (logoJpeg) {
      const lx = toX(g.logoBox.x);
      const ly = toY(g.logoBox.y + g.logoBox.side);
      const lw = g.logoBox.side * cell;
      const lh = lw;
      ops.push("q");
      ops.push(`${fmt(lw)} 0 0 ${fmt(lh)} ${fmt(lx)} ${fmt(ly)} cm`);
      ops.push("/Im1 Do");
      ops.push("Q");
      embeddedLogo = true;
    }
  }

  // Caption + hint + footer
  ops.push(pdfTextOp(hint, "F1", 11.5, muted, pageW / 2, sqBottom - 34, false));
  ops.push("0.86 0.86 0.88 RG");
  ops.push("0.75 w");
  ops.push(`48 58 m ${fmt(pageW - 48)} 58 l S`);
  if (footer) ops.push(pdfTextOp(footer, "F1", 8.5, muted, pageW / 2, 42, false));

  const contentBytes = winAnsiBytes(ops.join("\n") + "\n");
  const objects = [];
  objects.push({ dict: "<< /Type /Catalog /Pages 2 0 R >>" });
  objects.push({ dict: "<< /Type /Pages /Kids [3 0 R] /Count 1 >>" });
  const xobj = embeddedLogo ? " /XObject << /Im1 7 0 R >>" : "";
  objects.push({
    dict: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE.width} ${PDF_PAGE.height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${xobj} >> /Contents 6 0 R >>`,
  });
  objects.push({ dict: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>" });
  objects.push({ dict: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>" });
  objects.push({ dict: `<< /Length ${contentBytes.length} >>`, stream: contentBytes });
  if (embeddedLogo) {
    objects.push({
      dict: `<< /Type /XObject /Subtype /Image /Width ${Math.round(logoJpeg.width)} /Height ${Math.round(logoJpeg.height)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logoJpeg.bytes.length} >>`,
      stream: logoJpeg.bytes,
    });
  }

  // Assemble the file byte-accurately
  const chunks = [];
  let byteLength = 0;
  const push = (chunk) => {
    const bytes = typeof chunk === "string" ? asciiBytes(chunk) : chunk;
    chunks.push(bytes);
    byteLength += bytes.length;
    return bytes.length;
  };

  push("%PDF-1.4\n");
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary marker comment

  const offsets = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteLength);
    const obj = objects[i];
    push(`${i + 1} 0 obj\n${obj.dict}\n`);
    if (obj.stream) {
      push("stream\n");
      push(obj.stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  }

  const xrefOffset = byteLength;
  const count = objects.length + 1;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, "0")} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(byteLength);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 13. Export naming + recent history helpers                          *
 * ------------------------------------------------------------------ */

export function slugifyFilename(value, fallback = "qr-code") {
  const base = String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || fallback;
}

export function buildExportFilename(type, ext, date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  const safeType = slugifyFilename(type, "code");
  const safeExt = String(ext ?? "svg").replace(/[^a-z0-9]/gi, "").toLowerCase() || "svg";
  return `qr-${safeType}-${stamp}.${safeExt}`;
}

export const HISTORY_KEY = "fd_qr_studio_history_v1";
export const HISTORY_LIMIT = 8;

export function loadHistory(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === "object" && typeof item.type === "string" && item.fields && typeof item.fields === "object").slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

export function saveHistory(entries, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return false;
  try {
    storage.setItem(HISTORY_KEY, JSON.stringify((Array.isArray(entries) ? entries : []).slice(0, HISTORY_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

export function historySignature(entry) {
  return `${entry.type}|${JSON.stringify(entry.fields || {})}|${JSON.stringify(entry.design || {})}`;
}

export function addHistoryEntry(entries, entry, limit = HISTORY_LIMIT) {
  const list = Array.isArray(entries) ? entries.slice() : [];
  if (!entry || typeof entry !== "object" || !entry.type) return list;
  const sig = historySignature(entry);
  const filtered = list.filter((item) => historySignature(item) !== sig);
  filtered.unshift(entry);
  return filtered.slice(0, Math.max(1, limit));
}

export function clearHistory(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) return false;
  try {
    storage.removeItem(HISTORY_KEY);
    return true;
  } catch {
    return false;
  }
}
