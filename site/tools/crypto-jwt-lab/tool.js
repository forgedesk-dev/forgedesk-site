// Pure 100% offline Web Crypto & JWT decoder helpers for ForgeDesk Crypto & JWT Lab.
// Uses globalThis.crypto (available natively in browsers and Node.js >= 20). Zero network calls.

export const CHARSETS = {
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
};

const AMBIGUOUS_CHARS = new Set(["O", "0", "I", "l", "1", "|"]);

function getCrypto() {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== "function") {
    throw new Error("Web Crypto API is unavailable in this environment.");
  }
  return c;
}

/**
 * Unbiased CSPRNG integer in [0, max) using rejection sampling.
 */
function randomInt(max) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error("max must be a positive integer.");
  }
  const c = getCrypto();
  const range = 0x100000000;
  const limit = range - (range % max);
  const buf = new Uint32Array(1);
  while (true) {
    c.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % max;
    }
  }
}

export function generateUuidV4({ uppercase = false, hyphens = true } = {}) {
  const c = getCrypto();
  let uuid;
  if (typeof c.randomUUID === "function") {
    uuid = c.randomUUID();
  } else {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // RFC 4122 version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant 10
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  if (!hyphens) uuid = uuid.replaceAll("-", "");
  if (uppercase) uuid = uuid.toUpperCase();
  return uuid;
}

export function generateUuidBatch(count = 1, options = {}) {
  const n = Math.min(50, Math.max(1, Math.floor(Number(count) || 1)));
  return Array.from({ length: n }, () => generateUuidV4(options));
}

export function calculatePasswordEntropy(length, poolSize) {
  const len = Math.max(0, Number(length) || 0);
  const pool = Math.max(0, Number(poolSize) || 0);
  if (len === 0 || pool <= 1) return 0;
  return Math.round(len * Math.log2(pool) * 10) / 10;
}

export function classifyEntropy(bits) {
  const b = Number(bits) || 0;
  if (b < 40) return "Weak";
  if (b < 60) return "Fair";
  if (b < 80) return "Strong";
  return "Very Strong";
}

export function generateSecurePassword({
  length = 20,
  uppercase = true,
  lowercase = true,
  digits = true,
  symbols = true,
  excludeAmbiguous = false,
} = {}) {
  const len = Math.min(128, Math.max(6, Math.floor(Number(length) || 20)));
  const filterSet = (chars) =>
    excludeAmbiguous ? [...chars].filter((ch) => !AMBIGUOUS_CHARS.has(ch)).join("") : chars;

  const activePools = [];
  if (uppercase) activePools.push(filterSet(CHARSETS.uppercase));
  if (lowercase) activePools.push(filterSet(CHARSETS.lowercase));
  if (digits) activePools.push(filterSet(CHARSETS.digits));
  if (symbols) activePools.push(filterSet(CHARSETS.symbols));

  const validPools = activePools.filter((p) => p.length > 0);
  if (validPools.length === 0) {
    return { ok: false, password: "", entropyBits: 0, poolSize: 0, strength: "Weak", error: "Enable at least one character set." };
  }

  const combined = [...new Set(validPools.join("").split(""))].join("");
  const chars = [];

  // Ensure at least one character from each enabled set when length permits.
  for (const pool of validPools) {
    if (chars.length < len) {
      chars.push(pool[randomInt(pool.length)]);
    }
  }
  while (chars.length < len) {
    chars.push(combined[randomInt(combined.length)]);
  }

  // CSPRNG Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  const entropyBits = calculatePasswordEntropy(len, combined.length);
  return {
    ok: true,
    password: chars.join(""),
    entropyBits,
    poolSize: combined.length,
    strength: classifyEntropy(entropyBits),
    error: null,
  };
}

export async function hashText(text, algorithm = "SHA-256") {
  const algo = algorithm === "SHA-512" ? "SHA-512" : "SHA-256";
  const c = getCrypto();
  if (!c.subtle || typeof c.subtle.digest !== "function") {
    throw new Error("Web Crypto subtle.digest is unavailable.");
  }
  const bytes = new TextEncoder().encode(String(text ?? ""));
  const digest = await c.subtle.digest(algo, bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return {
    algorithm: algo,
    hex,
    bits: algo === "SHA-512" ? 512 : 256,
    byteLength: digest.byteLength,
  };
}

export function base64UrlDecodeToString(segment) {
  const clean = String(segment ?? "").trim().replaceAll("-", "+").replaceAll("_", "/");
  if (!clean) throw new Error("Empty Base64URL segment.");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new Error("Segment contains invalid Base64URL characters.");
  }
  const padLen = (4 - (clean.length % 4)) % 4;
  const padded = clean + "=".repeat(padLen);

  let binary;
  if (typeof globalThis.atob === "function") {
    binary = globalThis.atob(padded);
  } else {
    throw new Error("Base64 decoder unavailable.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function formatDuration(seconds) {
  const abs = Math.abs(Math.round(seconds));
  if (abs < 60) return `${abs}s`;
  if (abs < 3600) return `${Math.floor(abs / 60)}m ${abs % 60}s`;
  if (abs < 86400) {
    const h = Math.floor(abs / 3600);
    const m = Math.floor((abs % 3600) / 60);
    return `${h}h ${m}m`;
  }
  const d = Math.floor(abs / 86400);
  const h = Math.floor((abs % 86400) / 3600);
  return `${d}d ${h}h`;
}

function formatClaimTimestamp(value, nowSec) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const iso = new Date(value * 1000).toISOString();
  const delta = value - nowSec;
  return {
    epochSeconds: value,
    iso,
    deltaSeconds: Math.round(delta),
    relative: delta >= 0 ? `in ${formatDuration(delta)}` : `${formatDuration(delta)} ago`,
  };
}

/**
 * Decode JWT header and payload locally.
 * NEVER verifies cryptographic signatures.
 */
export function decodeJwt(tokenInput, nowMs = Date.now()) {
  const warning = "Decode only — signature is NOT verified.";
  let token = String(tokenInput ?? "").trim();
  if (!token) {
    return {
      ok: false,
      signatureVerified: false,
      warning,
      error: "Paste a JWT string to decode.",
    };
  }
  if (/^bearer\s+/i.test(token)) {
    token = token.replace(/^bearer\s+/i, "").trim();
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return {
      ok: false,
      signatureVerified: false,
      warning,
      error: `Expected 3 dot-separated JWT segments (header.payload.signature), got ${parts.length}.`,
    };
  }

  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecodeToString(parts[0]));
  } catch (err) {
    return {
      ok: false,
      signatureVerified: false,
      warning,
      error: `Invalid JWT header: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  try {
    payload = JSON.parse(base64UrlDecodeToString(parts[1]));
  } catch (err) {
    return {
      ok: false,
      signatureVerified: false,
      warning,
      error: `Invalid JWT payload: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const nowSec = nowMs / 1000;
  const iat = payload && typeof payload === "object" ? formatClaimTimestamp(payload.iat, nowSec) : null;
  const nbf = payload && typeof payload === "object" ? formatClaimTimestamp(payload.nbf, nowSec) : null;
  const exp = payload && typeof payload === "object" ? formatClaimTimestamp(payload.exp, nowSec) : null;

  let status = "no-expiry";
  if (exp && nowSec >= exp.epochSeconds) {
    status = "expired";
  } else if (nbf && nowSec < nbf.epochSeconds) {
    status = "not-yet-valid";
  } else if (exp) {
    status = "valid-window";
  }

  return {
    ok: true,
    signatureVerified: false,
    warning,
    header,
    payload,
    signaturePresent: parts[2].length > 0,
    signatureLength: parts[2].length,
    claims: { iat, nbf, exp },
    status,
    error: null,
  };
}
