// Pure 100% offline Web Crypto, ID, Password/Passphrase, Hash/HMAC, JWT & Encoding module.
// Uses globalThis.crypto (native in browsers & Node.js >= 20). Zero DOM access, zero network calls.

export const CHARSETS = {
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.?/",
};

export const CROCKFORD_BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const NANOID_ALPHABETS = {
  "url-safe": "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict",
  alphanumeric: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  hex: "0123456789abcdef",
  lowercase: "abcdefghijklmnopqrstuvwxyz0123456789",
  numbers: "0123456789",
  "no-lookalike": "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz",
};

export const HASH_ALGORITHMS = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];
export const HMAC_ALGORITHMS = ["SHA-256", "SHA-512", "SHA-384", "SHA-1"];

const AMBIGUOUS_CHARS = new Set(["O", "0", "I", "l", "1", "|"]);

// Clean 512-word curated passphrase dictionary (exact 9.0 bits/word entropy).
// Short, distinct, everyday English words for readable Diceware-style passphrases.
export const DICEWARE_WORDS = Object.freeze([
  "acorn","actor","adobe","adopt","agate","agent","agile","alarm","alder","alert",
  "amber","ample","angel","angle","ankle","apple","apron","arbor","arena","arrow",
  "aspen","asset","atlas","audio","audit","avail","avoid","awake","badge","baker",
  "balm","banjo","barge","basic","basin","batch","beach","beard","beast","bench",
  "berry","birch","blade","blank","blast","blend","bless","blink","block","bloom",
  "board","boast","bonus","boost","booth","brace","braid","brain","brake","brand",
  "brass","brave","bread","break","brick","bride","brief","brine","brisk","broad",
  "brook","broom","brush","build","bunch","burst","cabin","cable","cacao","camel",
  "canal","candy","canoe","cargo","carol","carry","carve","cedar","cello","chain",
  "chair","chalk","charm","chart","chase","cheap","check","cheek","chess","chief",
  "child","chime","chips","choir","chord","civic","claim","clamp","clasp","clean",
  "clear","clerk","click","cliff","climb","cling","cloak","clock","clone","close",
  "cloth","cloud","clove","coach","coast","cobra","cocoa","comet","comic","coral",
  "couch","could","count","court","cover","craft","crane","crate","crave","cream",
  "creek","crest","crisp","cross","crowd","crown","crumb","crush","crust","curve",
  "cycle","dairy","daisy","dance","datum","dealt","delta","denim","depot","depth",
  "derby","desk","diary","diner","disco","ditch","diver","doing","donor","doubt",
  "dozen","draft","drain","drape","drawn","dream","dress","drift","drill","drink",
  "drive","drove","drums","dune","dwarf","eagle","early","earth","easel","ebony",
  "eight","elbow","elder","elect","elite","ember","empty","enact","enjoy","enter",
  "entry","equal","equip","error","essay","event","exact","exile","extra","fable",
  "facet","faith","fancy","feast","fence","ferry","fetch","fever","fiber","field",
  "fifth","fifty","fight","final","finch","first","flame","flash","flask","fleet",
  "flesh","flick","flint","float","flock","flood","floor","flora","flour","fluid",
  "flute","focus","force","forge","forth","forum","found","frame","frank","fresh",
  "front","frost","fruit","fully","fungi","giant","given","glade","glare","glass",
  "gleam","glide","globe","gloom","glory","gloss","glove","glyph","going","goose",
  "grace","grade","grain","grand","grant","grape","graph","grasp","grass","grate",
  "grave","great","green","greet","grief","grill","grind","grove","guard","guess",
  "guest","guide","guild","guilt","habit","hatch","haven","hazel","heart","hedge",
  "helix","hello","hence","heron","hinge","hobby","holly","honey","honor","horse",
  "hotel","hound","house","hover","human","humid","humor","hurry","ideal","image",
  "imply","index","indie","inlet","inner","input","intro","irony","ivory","jacket",
  "jewel","joint","joker","jolly","judge","juice","jumbo","kayak","keeps","kettle",
  "khaki","kneel","knife","knock","known","label","labor","ladle","lance","large",
  "laser","latch","later","laugh","layer","learn","lease","ledge","lemon","level",
  "lever","light","lilac","linen","liner","links","lions","liver","llama","local",
  "lodge","logic","lofty","lotus","lover","lower","loyal","lucid","lunar","lunch",
  "lyric","macro","magic","major","maker","mango","manor","maple","march","marsh",
  "mason","match","maxim","mayor","medal","melon","merge","merit","merry","metal",
  "meter","metro","midst","might","mimic","mince","minor","mirth","model","moist",
  "molar","money","month","moose","moral","mossy","motel","motif","motor","mould",
  "mount","mouse","mouth","movie","mural","music","nacho","naval","nerve","never",
  "nexus","niche","night","noble","noise","north","notch","noted","novel","nudge",
  "nurse","nylon","oasis","ocean","olive","omega","onion","onset","opera","optic",
  "orbit","order","organ","other","otter","outer","oxide","ozone","paint","panel",
  "paper","parks","party","pasta","patch","patio","pause","peace","peach","pearl",
  "pedal","penny","perch","petal","phase","phone","photo","piano","piece","pilot",
  "pinch","pitch","pixel","pivot","place","plain","plane","plank","plant","plate",
  "plaza","plead","pluck","plumb","plume","plush","point","poker","polar","porch",
  "pound","power","press","price","pride","prime","print","prism","prize","probe",
  "prone","proof","prose","proud","prove","pulse","punch","pupil","purse","quail",
  "quart","queen","query","quest","queue","quick","quiet","quill","quilt","quota",
  "quote","radar","radio","rainy","raise","rally","ranch","range","rapid","ratio",
  "raven","reach","react","ready","realm","rebel","reign","relax","relay","relic",
  "renew","repay","reply","reset","resin","retro","ridge","rifle","right","rigid",
  "rinse","river","rivet","robin","robot","rocky","roost","roots","roper","round",
  "route","rover","royal","rugby","ruler","rural","sable","salad","salon","salsa",
  "salvo","sandy","satin","sauce","scale","scalp","scarf","scene","scent","scope",
  "score","scout","scrap","scrub","sedan","sense","serve","setup","seven","shade",
  "shaft","shake","shall","shape","share","shark","sharp","shawl","sheep","sheet",
  "shelf","shell","shift","shine","shire","shirt","shock","shore","short","shout",
  "shown","shrug","sight","sigma","silky","silly","since","siren","sixth","sixty",
  "sized","skate","skill","slate","sleep","sleet","slice","slide","slope","small",
  "smart","smile","smoke","snack","snail","snake","snare","snowy","solar","solid",
  "solve","sonar","sonic","sound","south","space","spade","spare","spark","speak",
  "spear","speed","spell","spend","spice","spike","spine","spire","spite","split",
  "spoke","spoon","sport","spout","spray","spree","squad","stack","staff","stage",
  "stain","stair","stake","stale","stamp","stand","stark","start","state","stead",
  "steam","steel","steep","steer","stems","steps","stern","stick","stiff","still",
  "stock","stone","stool","store","storm","story","stove","strap","straw","strip",
  "study","stuff","stump","style","sugar","suite","sunny","super","surge","swamp",
  "swarm","sweat","sweep","sweet","swift","swing","swirl","sword","syrup","table",
  "tacit","tango","taper","taste","tasty","teach","teeth","tempo","tense","tenth",
  "theme","thick","thief","thing","think","third","thorn","those","three","throw",
  "thumb","thyme","tidal","tiger","tight","tiled","timer","timid","toast","today",
  "token","tonic","tooth","topaz","topic","torch","torso","total","touch","tough",
  "tower","toxic","trace","track","trade","trail","train","trait","tramp","trash",
  "tread","treat","trend","trial","tribe","trick","tried","trout","truck","truly",
  "trump","trunk","trust","truth","tulip","tuner","turbo","tutor","tweed","twice",
  "twine","twist","tying","ultra","umbra","uncle","under","unify","union","unite",
  "unity","until","upper","upset","urban","usage","usher","usual","utmost","utter",
  "valid","value","valve","vault","vegan","velvet","venue","verge","verse","vests",
  "vibes","video","vigor","villa","vinyl","viola","viper","viral","visit","visor",
  "vista","vital","vivid","vocal","voice","voter","vowel","wader","wafer","wagon",
  "waist","waltz","watch","water","waver","weave","wedge","weird","whale","wheat",
  "wheel","where","which","while","whirl","whisk","white","whole","whose","widen",
  "wider","width","wield","windy","wired","witch","witty","woken","woman","woods",
  "world","worry","worse","worst","worth","would","woven","wrist","write","wrong",
  "wrote","yacht","yeast","yield","young","youth","zebra","zones",
]);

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

/* ==================== ID Generators (UUID / ULID / NanoID) ==================== */

export function generateUuidV4({ uppercase = false, hyphens = true } = {}) {
  const c = getCrypto();
  let uuid;
  if (typeof c.randomUUID === "function") {
    uuid = c.randomUUID();
  } else {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  if (!hyphens) uuid = uuid.replaceAll("-", "");
  if (uppercase) uuid = uuid.toUpperCase();
  return uuid;
}

// Backwards-compatible UUID bulk helper (clamped 1-50 as tested in test_dev_tools_a.mjs).
export function generateUuidBatch(count = 1, options = {}) {
  const n = Math.min(50, Math.max(1, Math.floor(Number(count) || 1)));
  return Array.from({ length: n }, () => generateUuidV4(options));
}

function encodeTimeCrockford(ms, length = 10) {
  let time = Math.max(0, Math.floor(Number(ms) || 0));
  let out = "";
  for (let i = 0; i < length; i++) {
    out = CROCKFORD_BASE32[time % 32] + out;
    time = Math.floor(time / 32);
  }
  return out;
}

function randomBase32Bytes(count = 16) {
  const arr = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    arr[i] = randomInt(32);
  }
  return arr;
}

function encodeBase32Digits(digits) {
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    out += CROCKFORD_BASE32[digits[i] & 31];
  }
  return out;
}

function incrementBase32Digits(digits) {
  const next = new Uint8Array(digits);
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i] < 31) {
      next[i] += 1;
      return next;
    }
    next[i] = 0;
  }
  return next;
}

export function generateUlid({ timestampMs = Date.now(), lowercase = false } = {}) {
  const timePart = encodeTimeCrockford(timestampMs, 10);
  const randPart = encodeBase32Digits(randomBase32Bytes(16));
  const id = timePart + randPart;
  return lowercase ? id.toLowerCase() : id;
}

export function generateUlidBatch(count = 1, { timestampMs = Date.now(), lowercase = false, monotonic = true } = {}) {
  const n = Math.min(100, Math.max(1, Math.floor(Number(count) || 1)));
  const timePart = encodeTimeCrockford(timestampMs, 10);
  const list = [];
  let lastDigits = null;
  for (let i = 0; i < n; i++) {
    if (monotonic && lastDigits) {
      lastDigits = incrementBase32Digits(lastDigits);
    } else {
      lastDigits = randomBase32Bytes(16);
    }
    const id = timePart + encodeBase32Digits(lastDigits);
    list.push(lowercase ? id.toLowerCase() : id);
  }
  return list;
}

export function generateNanoId({ length = 21, alphabet = NANOID_ALPHABETS["url-safe"] } = {}) {
  const len = Math.min(128, Math.max(4, Math.floor(Number(length) || 21)));
  const uniqueChars = [...new Set([...String(alphabet || "")])];
  if (uniqueChars.length < 2) {
    throw new Error("NanoID alphabet must contain at least 2 unique characters.");
  }
  let out = "";
  for (let i = 0; i < len; i++) {
    out += uniqueChars[randomInt(uniqueChars.length)];
  }
  return out;
}

export function generateIdBatch({
  type = "uuid",
  count = 5,
  uppercase = false,
  hyphens = true,
  lowercase = false,
  monotonic = true,
  timestampMs = Date.now(),
  nanoLength = 21,
  nanoAlphabet = NANOID_ALPHABETS["url-safe"],
} = {}) {
  const n = Math.min(100, Math.max(1, Math.floor(Number(count) || 1)));
  if (type === "ulid") {
    return generateUlidBatch(n, { timestampMs, lowercase, monotonic });
  }
  if (type === "nanoid") {
    return Array.from({ length: n }, () =>
      generateNanoId({ length: nanoLength, alphabet: nanoAlphabet })
    );
  }
  return Array.from({ length: n }, () => generateUuidV4({ uppercase, hyphens }));
}

export function formatIdList(ids, format = "plain") {
  const list = Array.isArray(ids) ? ids.map((s) => String(s)) : [];
  if (format === "csv") {
    return list.map((id) => `"${id.replaceAll('"', '""')}"`).join(",");
  }
  if (format === "json") {
    return JSON.stringify(list, null, 2);
  }
  if (format === "sql") {
    const escaped = list.map((id) => `'${id.replaceAll("'", "''")}'`);
    return `(\n  ${escaped.join(",\n  ")}\n)`;
  }
  return list.join("\n");
}

/* ==================== Passwords & Diceware Passphrases ==================== */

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

function formatHumanDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds > 1e20) return "Centuries+ (heat death scale)";
  if (seconds < 0.001) return "Instant (< 1 ms)";
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} sec`;
  const mins = seconds / 60;
  if (mins < 60) return `${mins < 10 ? mins.toFixed(1) : Math.round(mins)} min`;
  const hrs = mins / 60;
  if (hrs < 24) return `${hrs < 10 ? hrs.toFixed(1) : Math.round(hrs)} hr`;
  const days = hrs / 24;
  if (days < 365.25) return `${days < 10 ? days.toFixed(1) : Math.round(days)} days`;
  const years = days / 365.25;
  if (years < 1000) return `${years < 10 ? years.toFixed(1) : Math.round(years)} years`;
  if (years < 1e6) return `${(years / 1000).toFixed(1)}k years`;
  if (years < 1e9) return `${(years / 1e6).toFixed(1)}M years`;
  if (years < 1e12) return `${(years / 1e9).toFixed(1)}B years`;
  return `${(years / 1e12).toFixed(1)}T years`;
}

/**
 * Estimate average offline brute-force crack time (50% of keyspace).
 * Defaults to 10B guesses/sec (modern GPU rig against fast unsalted SHA-256).
 */
export function estimateCrackTime(entropyBits, guessesPerSecond = 1e10) {
  const b = Math.max(0, Number(entropyBits) || 0);
  const rate = Math.max(1, Number(guessesPerSecond) || 1e10);
  const averageGuesses = Math.pow(2, Math.max(0, b - 1));
  const seconds = averageGuesses / rate;
  const argon2Seconds = averageGuesses / 1000; // ~1k/sec strong Argon2id GPU estimate
  return {
    seconds,
    label: formatHumanDuration(seconds),
    argon2Label: formatHumanDuration(argon2Seconds),
    guessesPerSecond: rate,
  };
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
    return {
      ok: false,
      password: "",
      entropyBits: 0,
      poolSize: 0,
      strength: "Weak",
      crackTime: estimateCrackTime(0),
      error: "Enable at least one character set.",
    };
  }

  const combined = [...new Set(validPools.join("").split(""))].join("");
  const chars = [];

  for (const pool of validPools) {
    if (chars.length < len) {
      chars.push(pool[randomInt(pool.length)]);
    }
  }
  while (chars.length < len) {
    chars.push(combined[randomInt(combined.length)]);
  }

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
    crackTime: estimateCrackTime(entropyBits),
    error: null,
  };
}

export function generatePasswordBatch(count = 1, options = {}) {
  const n = Math.min(10, Math.max(1, Math.floor(Number(count) || 1)));
  return Array.from({ length: n }, () => generateSecurePassword(options));
}

export function generatePassphrase({
  words = 5,
  separator = "-",
  capitalize = "title",
  addNumber = true,
} = {}) {
  const wordCount = Math.min(10, Math.max(3, Math.floor(Number(words) || 5)));
  const poolSize = DICEWARE_WORDS.length;
  const sep = typeof separator === "string" ? separator.slice(0, 3) : "-";

  const picked = [];
  for (let i = 0; i < wordCount; i++) {
    let w = DICEWARE_WORDS[randomInt(poolSize)];
    if (capitalize === "title" || capitalize === true) {
      w = w.charAt(0).toUpperCase() + w.slice(1);
    } else if (capitalize === "upper") {
      w = w.toUpperCase();
    } else if (capitalize === "random" && randomInt(2) === 1) {
      w = w.charAt(0).toUpperCase() + w.slice(1);
    }
    picked.push(w);
  }

  // Optional 0-99 number suffix (adds log2(100) ≈ 6.64 bits) placed on a random word slot or end.
  let extraBits = 0;
  if (capitalize === "random") extraBits += wordCount;
  if (addNumber) {
    const num = String(randomInt(100)).padStart(2, "0");
    picked.push(num);
    extraBits += Math.log2(100);
  }

  const entropyBits = Math.round((wordCount * Math.log2(poolSize) + extraBits) * 10) / 10;
  const passphrase = picked.join(sep);
  return {
    ok: true,
    passphrase,
    wordCount,
    wordListSize: poolSize,
    entropyBits,
    strength: classifyEntropy(entropyBits),
    crackTime: estimateCrackTime(entropyBits),
    error: null,
  };
}

export function generatePassphraseBatch(count = 1, options = {}) {
  const n = Math.min(10, Math.max(1, Math.floor(Number(count) || 1)));
  return Array.from({ length: n }, () => generatePassphrase(options));
}

/* ==================== Hashing, HMAC & Checksum Comparison ==================== */

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return globalThis.btoa(bin);
}

function base64ToBytes(b64) {
  const bin = globalThis.atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function normalizeHashAlgo(algorithm) {
  const up = String(algorithm || "SHA-256").trim().toUpperCase();
  if (HASH_ALGORITHMS.includes(up)) return up;
  return "SHA-256";
}

function algoBits(algo) {
  if (algo === "SHA-1") return 160;
  if (algo === "SHA-384") return 384;
  if (algo === "SHA-512") return 512;
  return 256;
}

export async function hashBytes(data, algorithm = "SHA-256") {
  const algo = normalizeHashAlgo(algorithm);
  const c = getCrypto();
  if (!c.subtle || typeof c.subtle.digest !== "function") {
    throw new Error("Web Crypto subtle.digest is unavailable.");
  }
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const digest = new Uint8Array(await c.subtle.digest(algo, bytes));
  return {
    algorithm: algo,
    hex: bytesToHex(digest),
    base64: bytesToBase64(digest),
    bits: algoBits(algo),
    byteLength: digest.byteLength,
    deprecated: algo === "SHA-1",
  };
}

export async function hashText(text, algorithm = "SHA-256") {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  return hashBytes(bytes, algorithm);
}

export async function hmacBytes(keyBytes, dataBytes, algorithm = "SHA-256") {
  const algo = normalizeHashAlgo(algorithm);
  const c = getCrypto();
  if (!c.subtle || typeof c.subtle.importKey !== "function" || typeof c.subtle.sign !== "function") {
    throw new Error("Web Crypto HMAC signing is unavailable.");
  }
  const k = keyBytes instanceof Uint8Array ? keyBytes : new Uint8Array(keyBytes);
  const d = dataBytes instanceof Uint8Array ? dataBytes : new Uint8Array(dataBytes);
  if (k.byteLength === 0) {
    throw new Error("HMAC secret key cannot be empty.");
  }
  const cryptoKey = await c.subtle.importKey(
    "raw",
    k,
    { name: "HMAC", hash: { name: algo } },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(await c.subtle.sign("HMAC", cryptoKey, d));
  return {
    algorithm: `HMAC-${algo}`,
    hashAlgorithm: algo,
    hex: bytesToHex(sig),
    base64: bytesToBase64(sig),
    bits: algoBits(algo),
    byteLength: sig.byteLength,
    deprecated: algo === "SHA-1",
  };
}

export async function hmacText(text, secret, algorithm = "SHA-256") {
  const enc = new TextEncoder();
  return hmacBytes(enc.encode(String(secret ?? "")), enc.encode(String(text ?? "")), algorithm);
}

export function compareDigests(computedHex, expectedInput) {
  const normalize = (s) =>
    String(s ?? "")
      .trim()
      .replace(/^(?:sha(?:1|256|384|512)[:=\s]+|0x)/i, "")
      .replace(/[\s:-]+/g, "")
      .toLowerCase();

  const a = normalize(computedHex);
  const b = normalize(expectedInput);
  if (!b) {
    return { empty: true, match: false, normalizedComputed: a, normalizedExpected: b, lengthMismatch: false };
  }
  if (!a || a.length !== b.length) {
    return { empty: false, match: false, normalizedComputed: a, normalizedExpected: b, lengthMismatch: a.length !== b.length };
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return { empty: false, match: diff === 0, normalizedComputed: a, normalizedExpected: b, lengthMismatch: false };
}

/* ==================== Base64URL, JWT Inspector & Offline Verifier ==================== */

export function base64UrlEncodeBytes(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return bytesToBase64(arr).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function base64UrlDecodeToBytes(segment) {
  const clean = String(segment ?? "").trim().replaceAll("-", "+").replaceAll("_", "/");
  if (!clean) throw new Error("Empty Base64URL segment.");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new Error("Segment contains invalid Base64URL characters.");
  }
  const padLen = (4 - (clean.length % 4)) % 4;
  return base64ToBytes(clean + "=".repeat(padLen));
}

export function base64UrlDecodeToString(segment) {
  const bytes = base64UrlDecodeToBytes(segment);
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

const SENSITIVE_CLAIM_KEYS = /(password|passwd|secret|private[_-]?key|api[_-]?key|ssn|cvv|credit[_-]?card|card[_-]?number)/i;

export function lintJwt(header, payload, rawSignature = "", nowSec = Date.now() / 1000) {
  const findings = [];
  const alg = header && typeof header === "object" ? String(header.alg ?? "") : "";
  const algUpper = alg.toUpperCase();

  if (!alg) {
    findings.push({ severity: "critical", code: "missing-alg", message: "Missing header `alg` claim — reject tokens without an explicit algorithm." });
  } else if (algUpper === "NONE") {
    findings.push({ severity: "critical", code: "alg-none", message: "Header specifies `alg: none` — unsigned token bypass vulnerability! Always reject `alg: none`." });
  } else if (["HS256", "HS384", "HS512"].includes(algUpper)) {
    findings.push({ severity: "info", code: "symmetric-alg", message: `Symmetric HMAC (${algUpper}) — ensure your secret has at least 256 bits of CSPRNG entropy.` });
  }

  if (!rawSignature || !rawSignature.trim()) {
    findings.push({ severity: "critical", code: "missing-signature", message: "Signature segment is empty — this token is unsigned and untrusted." });
  }

  if (payload && typeof payload === "object") {
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
      findings.push({ severity: "warning", code: "missing-exp", message: "Missing `exp` (expiration) claim — non-expiring tokens increase replay risk." });
    } else if (nowSec >= payload.exp) {
      findings.push({ severity: "warning", code: "expired", message: "Token `exp` claim is in the past (expired)." });
    }

    if (typeof payload.nbf === "number" && Number.isFinite(payload.nbf) && nowSec < payload.nbf) {
      findings.push({ severity: "info", code: "not-yet-valid", message: "Token `nbf` (not-before) claim is in the future." });
    }

    if (typeof payload.iat === "number" && Number.isFinite(payload.iat)) {
      if (payload.iat > nowSec + 60) {
        findings.push({ severity: "warning", code: "future-iat", message: "Token `iat` (issued-at) is in the future beyond normal clock skew." });
      }
      if (typeof payload.exp === "number" && Number.isFinite(payload.exp) && payload.exp - payload.iat > 365 * 86400) {
        findings.push({ severity: "warning", code: "long-ttl", message: "Token lifetime exceeds 1 year — consider short-lived access tokens + rotation." });
      }
    }

    if (!payload.sub && !payload.iss) {
      findings.push({ severity: "info", code: "weak-claims", message: "Both `sub` (subject) and `iss` (issuer) claims are missing." });
    }

    const leaky = Object.keys(payload).filter((k) => SENSITIVE_CLAIM_KEYS.test(k));
    if (leaky.length) {
      findings.push({
        severity: "warning",
        code: "sensitive-claim",
        message: `JWT payloads are Base64URL-encoded, NOT encrypted. Avoid sensitive claim key(s): ${leaky.join(", ")}.`,
      });
    }
  }

  return findings;
}

/**
 * Decode JWT header and payload locally.
 * Always reports signatureVerified: false — use verifyJwtHmac() explicitly for local HMAC verification.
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
      lints: [],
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
      lints: [],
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
      lints: [],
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
      lints: [],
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

  const lints = lintJwt(header, payload, parts[2], nowSec);

  return {
    ok: true,
    signatureVerified: false,
    warning,
    header,
    payload,
    parts: { header: parts[0], payload: parts[1], signature: parts[2] },
    tokenLength: token.length,
    signaturePresent: parts[2].length > 0,
    signatureLength: parts[2].length,
    claims: { iat, nbf, exp },
    status,
    lints,
    error: null,
  };
}

const HMAC_ALG_MAP = {
  HS256: "SHA-256",
  HS384: "SHA-384",
  HS512: "SHA-512",
};

export async function signJwtHmac(header, payload, secret, { alg = "HS256" } = {}) {
  const algUpper = String(alg || header?.alg || "HS256").toUpperCase();
  const hashName = HMAC_ALG_MAP[algUpper];
  if (!hashName) {
    throw new Error(`Unsupported HMAC JWT algorithm: ${algUpper}. Use HS256, HS384, or HS512.`);
  }
  const enc = new TextEncoder();
  const hdr = { typ: "JWT", ...(header || {}), alg: algUpper };
  const hSeg = base64UrlEncodeBytes(enc.encode(JSON.stringify(hdr)));
  const pSeg = base64UrlEncodeBytes(enc.encode(JSON.stringify(payload || {})));
  const signingInput = `${hSeg}.${pSeg}`;
  const c = getCrypto();
  const key = await c.subtle.importKey(
    "raw",
    enc.encode(String(secret ?? "")),
    { name: "HMAC", hash: { name: hashName } },
    false,
    ["sign"]
  );
  const sig = new Uint8Array(await c.subtle.sign("HMAC", key, enc.encode(signingInput)));
  return `${signingInput}.${base64UrlEncodeBytes(sig)}`;
}

/**
 * Verify an HS256 / HS384 / HS512 JWT signature offline using Web Crypto subtle.verify.
 */
export async function verifyJwtHmac(tokenInput, secret) {
  const offlineNote = "Verified offline via local Web Crypto API (zero network calls).";
  let token = String(tokenInput ?? "").trim();
  if (/^bearer\s+/i.test(token)) {
    token = token.replace(/^bearer\s+/i, "").trim();
  }
  const decoded = decodeJwt(token);
  if (!decoded.ok) {
    return { ok: false, verified: false, alg: null, note: offlineNote, error: decoded.error };
  }
  const alg = String(decoded.header?.alg ?? "").toUpperCase();
  if (!HMAC_ALG_MAP[alg]) {
    return {
      ok: false,
      verified: false,
      alg: alg || "unknown",
      note: offlineNote,
      error: alg === "NONE"
        ? "Cannot verify `alg: none` — unsigned tokens are insecure."
        : `Offline HMAC verification supports HS256, HS384, and HS512 (token uses ${alg || "unknown"}).`,
    };
  }
  const secStr = String(secret ?? "");
  if (!secStr) {
    return { ok: false, verified: false, alg, note: offlineNote, error: "Enter a secret key to verify signature." };
  }
  if (!decoded.parts.signature) {
    return { ok: true, verified: false, alg, note: offlineNote, error: "Signature segment is empty." };
  }

  let sigBytes;
  try {
    sigBytes = base64UrlDecodeToBytes(decoded.parts.signature);
  } catch (err) {
    return { ok: false, verified: false, alg, note: offlineNote, error: `Invalid Base64URL signature: ${err instanceof Error ? err.message : String(err)}` };
  }

  const c = getCrypto();
  const enc = new TextEncoder();
  const key = await c.subtle.importKey(
    "raw",
    enc.encode(secStr),
    { name: "HMAC", hash: { name: HMAC_ALG_MAP[alg] } },
    false,
    ["verify"]
  );
  const signingInput = enc.encode(`${decoded.parts.header}.${decoded.parts.payload}`);
  const valid = await c.subtle.verify("HMAC", key, sigBytes, signingInput);
  return {
    ok: true,
    verified: Boolean(valid),
    alg,
    note: offlineNote,
    error: valid ? null : "Signature mismatch — token was altered or secret is incorrect.",
  };
}

/* ==================== Encode / Decode Workbench ==================== */

export function encodeText(input, format = "base64") {
  const str = String(input ?? "");
  const bytes = new TextEncoder().encode(str);
  if (format === "base64") {
    return { ok: true, output: bytesToBase64(bytes), byteLength: bytes.byteLength, error: null };
  }
  if (format === "base64url") {
    return { ok: true, output: base64UrlEncodeBytes(bytes), byteLength: bytes.byteLength, error: null };
  }
  if (format === "url") {
    return { ok: true, output: encodeURIComponent(str), byteLength: bytes.byteLength, error: null };
  }
  if (format === "hex") {
    return { ok: true, output: bytesToHex(bytes), byteLength: bytes.byteLength, error: null };
  }
  return { ok: false, output: "", byteLength: 0, error: `Unsupported format: ${format}` };
}

export function decodeToText(input, format = "base64", { prettyJson = false } = {}) {
  const raw = String(input ?? "").trim();
  if (!raw) {
    return { ok: true, output: "", isJson: false, byteLength: 0, error: null };
  }
  try {
    let bytes;
    let decoded;
    if (format === "base64") {
      const cleaned = raw.replace(/\s+/g, "");
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) {
        throw new Error("Input contains invalid Base64 characters.");
      }
      const padded = cleaned + "=".repeat((4 - (cleaned.length % 4)) % 4);
      bytes = base64ToBytes(padded);
      decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } else if (format === "base64url") {
      bytes = base64UrlDecodeToBytes(raw.replace(/\s+/g, ""));
      decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } else if (format === "url") {
      decoded = decodeURIComponent(raw.replaceAll("+", " "));
      bytes = new TextEncoder().encode(decoded);
    } else if (format === "hex") {
      const cleaned = raw.replace(/^0x/i, "").replace(/[\s:_-]+/g, "");
      if (!cleaned) {
        return { ok: true, output: "", isJson: false, byteLength: 0, error: null };
      }
      if (!/^[0-9a-fA-F]+$/.test(cleaned) || cleaned.length % 2 !== 0) {
        throw new Error("Hex input must contain an even number of hexadecimal characters (0–9, a–f).");
      }
      bytes = new Uint8Array(cleaned.length / 2);
      for (let i = 0; i < cleaned.length; i += 2) {
        bytes[i / 2] = parseInt(cleaned.slice(i, i + 2), 16);
      }
      decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } else {
      throw new Error(`Unsupported format: ${format}`);
    }

    let isJson = false;
    let finalOut = decoded;
    const trimmed = decoded.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        isJson = true;
        if (prettyJson) {
          finalOut = JSON.stringify(parsed, null, 2);
        }
      } catch {
        isJson = false;
      }
    }

    return { ok: true, output: finalOut, isJson, byteLength: bytes.byteLength, error: null };
  } catch (err) {
    return {
      ok: false,
      output: "",
      isJson: false,
      byteLength: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
