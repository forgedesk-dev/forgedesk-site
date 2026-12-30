// ForgeDesk Proposal, Scope & Contract Studio — pure engine.
// Zero DOM globals: safe to import identically in browsers and Node.js unit tests.
// Handles: state shape, 6 industry presets, 13-clause library, exact minor-unit money math,
// milestone validation & allocation, rich-text parsing, and HTML / standalone HTML / Markdown /
// summary / JSON exports. All user content is HTML-escaped before interpolation.

export const FORMAT_VERSION = 1;
export const PCT_DENOM = 1_000_000n; // 100% expressed with 4 decimal places of precision
const MAX_MINOR = 999_999_999_999n; // 9,999,999,999.99 major units
const MAX_TIERS = 3;
const MAX_ADDONS = 24;
const MAX_MILESTONES = 16;
const MAX_CUSTOM_CLAUSES = 12;

/* ------------------------------------------------------------------ */
/* Currencies                                                          */
/* ------------------------------------------------------------------ */

export const CURRENCIES = {
  USD: { code: "USD", symbol: "$", locale: "en-US", label: "USD ($)" },
  EUR: { code: "EUR", symbol: "€", locale: "de-DE", label: "EUR (€)" },
  GBP: { code: "GBP", symbol: "£", locale: "en-GB", label: "GBP (£)" },
  INR: { code: "INR", symbol: "₹", locale: "en-IN", label: "INR (₹)" },
  AUD: { code: "AUD", symbol: "A$", locale: "en-AU", label: "AUD (A$)" },
  CAD: { code: "CAD", symbol: "CA$", locale: "en-CA", label: "CAD (CA$)" },
};
export const CURRENCY_CODES = Object.keys(CURRENCIES);

export function getCurrency(code) {
  return CURRENCIES[code] || CURRENCIES.USD;
}

export const MODES = [
  { id: "proposal", label: "Proposal", docKind: "Proposal", desc: "Pitch, narrative, package options and acceptance." },
  { id: "contract", label: "Contract", docKind: "Service Contract", desc: "Scope, payment schedule, terms and signatures." },
  { id: "combined", label: "Proposal + Contract", docKind: "Proposal & Contract", desc: "Full pitch plus binding terms in one document." },
];

export function getMode(id) {
  return MODES.find((m) => m.id === id) || MODES[2];
}

/* ------------------------------------------------------------------ */
/* Small text helpers                                                  */
/* ------------------------------------------------------------------ */

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function cleanText(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").trim();
}

function str(value, max = 2000) {
  if (value === null || value === undefined) return "";
  const s = typeof value === "string" ? value : String(value);
  return s.length > max ? s.slice(0, max) : s;
}

export function nl2br(text) {
  return escapeHtml(String(text ?? "").replace(/\r\n?/g, "\n")).replace(/\n/g, "<br>");
}

/**
 * Parse narrative / clause text into typed blocks.
 * Lines beginning with "- ", "* " or "• " become bullets; blank lines separate paragraphs.
 */
export function parseRichText(text) {
  const raw = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  for (const lineRaw of raw) {
    const line = lineRaw.trim();
    if (!line) {
      out.push({ type: "line", text: "" });
      continue;
    }
    const m = /^[-*•]\s+(.*)$/.exec(line);
    if (m) out.push({ type: "bullet", text: m[1].trim() });
    else out.push({ type: "line", text: line });
  }
  while (out.length && out[0].type === "line" && out[0].text === "") out.shift();
  while (out.length && out[out.length - 1].type === "line" && out[out.length - 1].text === "") out.pop();
  return out;
}

/** Render narrative text as strictly escaped paragraphs + bullet lists. */
export function renderRichHtml(text) {
  const blocks = parseRichText(text);
  let html = "";
  let inList = false;
  let paraOpen = false;
  for (const b of blocks) {
    if (b.type === "bullet") {
      if (paraOpen) {
        html += "</p>";
        paraOpen = false;
      }
      if (!inList) {
        html += "<ul>";
        inList = true;
      }
      html += `<li>${escapeHtml(b.text)}</li>`;
    } else if (b.text === "") {
      if (inList) {
        html += "</ul>";
        inList = false;
      }
      if (paraOpen) {
        html += "</p>";
        paraOpen = false;
      }
    } else {
      if (inList) {
        html += "</ul>";
        inList = false;
      }
      if (paraOpen) html += `<br>${escapeHtml(b.text)}`;
      else {
        html += `<p>${escapeHtml(b.text)}`;
        paraOpen = true;
      }
    }
  }
  if (inList) html += "</ul>";
  if (paraOpen) html += "</p>";
  return html;
}

/** Split a deliverables textarea into clean bullet strings (strips leading bullet markers). */
export function parseDeliverables(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim().replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Exact decimal / minor-unit money math                               */
/* ------------------------------------------------------------------ */

export function sanitizeDecimal(value) {
  if (value === null || value === undefined) return "0";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "0";
    const neg = value < 0;
    const abs = Math.abs(value);
    if (abs >= 1e15) return neg ? "-1000000000000000" : "1000000000000000";
    let s = abs.toFixed(6).replace(/\.?0+$/, "");
    if (s === "") s = "0";
    return (neg ? "-" : "") + s;
  }
  let s = String(value).trim();
  if (!s) return "0";
  if (/[eE]/.test(s)) {
    const n = Number(s.replace(/[,\s_]/g, ""));
    return Number.isFinite(n) ? sanitizeDecimal(n) : "0";
  }
  s = s.replace(/[,\s_]/g, "").replace(/^[^\d.+-]+/, "");
  const neg = s.startsWith("-");
  s = s.replace(/^[+-]+/, "");
  if (!/^\d*(?:\.\d*)?$/.test(s)) {
    const n = Number(s.replace(/[^\d.]/g, ""));
    if (!Number.isFinite(n)) return "0";
    return sanitizeDecimal(n);
  }
  if (s === "" || s === ".") return "0";
  return (neg ? "-" : "") + s;
}

/** Parse a decimal string/number into BigInt scaled by 10^decimals (half-up rounding). */
function parseScaledBig(value, decimals) {
  const s = sanitizeDecimal(value);
  const neg = s.startsWith("-");
  const abs = neg ? s.slice(1) : s;
  const [intRaw = "0", fracRaw = ""] = abs.split(".");
  const intPart = intRaw.replace(/\D/g, "") || "0";
  const fracDigits = fracRaw.replace(/\D/g, "");
  const padded = (fracDigits + "0".repeat(decimals + 1)).slice(0, decimals + 1);
  const keep = padded.slice(0, decimals);
  const roundDigit = Number(padded[decimals] || "0");
  let scaled = BigInt(intPart + keep);
  if (roundDigit >= 5) scaled += 1n;
  return neg ? -scaled : scaled;
}

function divRoundHalfUp(numerator, denominator) {
  const neg = numerator < 0n;
  const abs = neg ? -numerator : numerator;
  const q = abs / denominator;
  const r = abs % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return neg ? -rounded : rounded;
}

/** Convert a major-unit amount to exact integer minor units (clamped to [0, max]). */
export function toMinorUnits(value) {
  let big = parseScaledBig(value, 2);
  if (big < 0n) big = 0n;
  if (big > MAX_MINOR) big = MAX_MINOR;
  return Number(big);
}

/** Canonical money string for state storage: 2400, 19.99, 0.5. */
export function minorToCanonical(minor) {
  const n = Number.isFinite(Number(minor)) ? Math.round(Number(minor)) : 0;
  const abs = Math.abs(n);
  const s = (abs / 100).toFixed(2).replace(/\.?0+$/, "");
  return `${n < 0 ? "-" : ""}${s || "0"}`;
}

/** Parse a percentage (0–100) into scaled BigInt units where 100% = 1,000,000. */
export function parsePctScaled(value) {
  let big = parseScaledBig(value, 4);
  if (big < 0n) big = 0n;
  if (big > PCT_DENOM) big = PCT_DENOM;
  return big;
}

export function scaledPctToNumber(scaled) {
  const n = Number(scaled || 0) / 10000;
  return Number.isFinite(n) ? n : 0;
}

/** Format a plain percent number with up to 4 decimals: 33.33 -> "33.33%". */
export function formatPctValue(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0%";
  const s = n.toFixed(4).replace(/\.?0+$/, "");
  return `${s || "0"}%`;
}

export function formatPctScaled(scaled) {
  return formatPctValue(scaledPctToNumber(scaled));
}

export function pctToCanonical(scaled) {
  const n = scaledPctToNumber(scaled);
  return String(Number(n.toFixed(4)));
}

export function clampInt(value, min, max, fallback = min) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string" && value.trim() === "") return fallback;
  const n = Math.round(Number(String(value).replace(/,/g, "").trim()));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function groupWestern(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function groupIndian(digits) {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}`;
}

/** Format integer minor units with the proper currency symbol and grouping. */
export function formatMinor(minor, currencyCode = "USD") {
  const cur = getCurrency(currencyCode);
  const n = Number.isFinite(Number(minor)) ? Math.round(Number(minor)) : 0;
  const neg = n < 0;
  const abs = Math.abs(n);
  const whole = String(Math.floor(abs / 100));
  const frac = String(abs % 100).padStart(2, "0");
  const grouped = cur.code === "INR" ? groupIndian(whole) : groupWestern(whole);
  return `${neg ? "-" : ""}${cur.symbol}${grouped}.${frac}`;
}

export function formatMoney(amount, currencyCode = "USD") {
  return formatMinor(toMinorUnits(amount), currencyCode);
}

/** ASCII-safe currency formatting for PDF text (e.g. "USD 4,800.00", "INR 1,23,456.00"). */
export function formatMinorPdf(minor, currencyCode = "USD") {
  const cur = getCurrency(currencyCode);
  return `${cur.code} ${formatMinor(minor, currencyCode).replace(cur.symbol, "")}`;
}

function applyPctToMinor(amountBig, pctScaledBig) {
  return divRoundHalfUp(amountBig * pctScaledBig, PCT_DENOM);
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function parseIsoDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

export function isIsoDate(iso) {
  return parseIsoDate(iso) !== null;
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(iso, days) {
  const dt = parseIsoDate(iso);
  if (!dt) return "";
  const copy = new Date(dt.getTime() + Math.round(Number(days) || 0) * 86400000);
  return copy.toISOString().slice(0, 10);
}

export function formatLongDate(iso, fallback = "—") {
  const dt = parseIsoDate(iso);
  if (!dt) return fallback;
  return `${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

export function validUntilIso(state) {
  const s = state && typeof state === "object" ? state : {};
  const days = clampInt(s.validityDays, 1, 365, 30);
  return addDaysIso(isIsoDate(s.date) ? s.date : todayIso(), days);
}

/* ------------------------------------------------------------------ */
/* Clause library (13 real clauses)                                    */
/* ------------------------------------------------------------------ */

export const CLAUSE_LIBRARY = [
  {
    id: "scope",
    title: "Scope of Work & Deliverables",
    defaultModes: { proposal: true, contract: true, combined: true },
    body: "The Provider will deliver only the services and deliverables expressly listed in this document. Any work outside this scope requires a written change order agreed by both parties and may be billed at the Provider's standard hourly rate. Deliverables are deemed accepted when the Client approves them in writing or does not object within five (5) business days of delivery.",
  },
  {
    id: "payment",
    title: "Payment Terms & Late Fee",
    defaultModes: { proposal: true, contract: true, combined: true },
    body: "A non-refundable deposit of {{depositPct}}% of the total contract value is due on acceptance, with the remaining balance payable according to the payment schedule above. Invoices are due within seven (7) days of the invoice date unless stated otherwise. Overdue balances accrue a late fee of 1.5% per month (or the maximum rate permitted by law, whichever is lower), and the Provider may pause work on accounts more than 14 days overdue until the balance is settled.",
  },
  {
    id: "revisions",
    title: "Revision Limit",
    defaultModes: { proposal: true, contract: true, combined: true },
    body: "The fee includes two (2) rounds of consolidated revisions per deliverable, covering reasonable refinements to the agreed direction. Revisions must be submitted as a single consolidated list of feedback from the Client's primary contact. Additional rounds, or changes to previously approved work, are billed at the Provider's standard hourly rate.",
  },
  {
    id: "ip",
    title: "Intellectual Property Transfer on Full Payment",
    defaultModes: { proposal: false, contract: true, combined: true },
    body: "Upon receipt of full payment, the Provider assigns to the Client all right, title, and interest in the final deliverables created specifically for this project. The Provider retains ownership of pre-existing tools, frameworks, templates, and know-how used in producing the work, and grants the Client a perpetual, non-exclusive license to use them as embedded in the deliverables. Third-party assets (fonts, stock media, plugins, and software) remain subject to their own licenses, and working source files transfer only if expressly listed in the selected package.",
  },
  {
    id: "confidentiality",
    title: "Confidentiality",
    defaultModes: { proposal: false, contract: true, combined: true },
    body: "Each party agrees to keep confidential all non-public business, technical, and financial information disclosed by the other party in connection with this project, and to use it solely for performing or receiving the services. This obligation survives termination for two (2) years and does not apply to information that is public, independently developed, or required to be disclosed by law with prior notice where permitted.",
  },
  {
    id: "termination",
    title: "Termination & Cancellation",
    defaultModes: { proposal: false, contract: true, combined: true },
    body: "Either party may terminate this agreement by giving fourteen (14) days' written notice. If the Client terminates for convenience, the Client will pay for all work completed up to the termination date plus any non-refundable deposit already paid, and the Provider will deliver all work-in-progress for which payment has been received. If the Provider terminates without cause, the Provider will refund any fees paid for work not yet performed.",
  },
  {
    id: "governing-law",
    title: "Governing Law & Dispute Resolution",
    defaultModes: { proposal: false, contract: true, combined: true },
    body: "This agreement is governed by the laws of the jurisdiction in which the Provider maintains its principal place of business, without regard to conflict-of-law rules. The parties will first attempt to resolve any dispute through good-faith negotiation for 30 days. If unresolved, disputes will be submitted to binding arbitration or small claims court in that jurisdiction, and the prevailing party may recover reasonable legal costs.",
  },
  {
    id: "force-majeure",
    title: "Force Majeure",
    defaultModes: { proposal: false, contract: true, combined: true },
    body: "Neither party is liable for failure or delay in performance caused by events beyond its reasonable control, including natural disasters, war, labor disruption, network or utility outages, or government action. The affected party will notify the other within five (5) business days and use reasonable efforts to resume performance. If the event continues for more than 30 days, either party may terminate and pay for work completed to date.",
  },
  {
    id: "independent-contractor",
    title: "Independent Contractor Status",
    defaultModes: { proposal: false, contract: true, combined: true },
    body: "The Provider is an independent contractor and not an employee, partner, joint venturer, or agent of the Client. The Provider is responsible for its own taxes, insurance, equipment, and subcontractors, and has no authority to bind the Client to any obligation. Nothing in this agreement creates an employment relationship.",
  },
  {
    id: "portfolio",
    title: "Portfolio & Case Study Rights",
    defaultModes: { proposal: true, contract: true, combined: true },
    body: "Unless the Client requests otherwise in writing, the Provider may display the non-confidential deliverables and the Client's name and logo in its portfolio, website, and case studies after the project's public launch, and may describe the work in general terms. The Client may revoke this permission at any time with written notice, after which the Provider will remove the material within 14 days.",
  },
  {
    id: "client-responsibilities",
    title: "Client Responsibilities & Approvals",
    defaultModes: { proposal: true, contract: true, combined: true },
    body: "The Client will designate one primary contact with authority to approve deliverables, provide all required content, access, credentials, and feedback within three (3) business days of a request, and ensure it has the rights to use any materials it supplies. Delays in Client feedback or materials extend the timeline by at least the length of the delay. The Client warrants that materials it provides do not infringe third-party rights.",
  },
  {
    id: "validity",
    title: "Proposal Validity & Acceptance",
    defaultModes: { proposal: true, contract: false, combined: true },
    body: "This proposal remains open for acceptance for {{validityDays}} days from the issue date shown above. Prices are quoted in {{currency}} and are subject to revision after that date. Work begins only after the Client confirms acceptance and pays the deposit, or after both parties sign this document, whichever the Provider requires in writing.",
  },
  {
    id: "change-requests",
    title: "Change Requests & Additional Work",
    defaultModes: { proposal: true, contract: true, combined: true },
    body: "Any change to the scope, deliverables, or timeline requested after acceptance must be documented in a written change order describing the change, its impact on fees, and its impact on schedule. Work on a change order begins only after both parties confirm it in writing. The Provider is not obligated to perform out-of-scope work until a change order is agreed.",
  },
];

/* ------------------------------------------------------------------ */
/* Industry presets (6)                                                */
/* ------------------------------------------------------------------ */

export const PRESETS = [
  {
    id: "web-design",
    label: "Web Design",
    desc: "Marketing sites, landing pages & e-commerce builds.",
    projectTitle: "Website Design & Development",
    depositPct: 40,
    taxPct: 0,
    validityDays: 30,
    narrative: {
      problem: "Our current website looks dated, loads slowly on mobile, and makes it hard for visitors to understand our services or get in touch. Enquiries are leaking to competitors with clearer, faster digital experiences.",
      objectives: "- Present our services and credibility clearly within the first screen\n- Achieve fast load times and a 90+ Lighthouse performance score on key pages\n- Make enquiry or booking the obvious next step on every page\n- Give our team a simple way to update page content without a developer",
      approach: "We begin with a short discovery workshop to map your goals, audiences, and page structure. From there we design a clean, conversion-focused interface in Figma, build it as a responsive, accessible website, and test it across modern browsers and devices before launch. You review at two clear checkpoints — design approval and pre-launch staging — so there are no surprises.",
      timeline: "Week 1: Discovery, sitemap, and wireframes.\nWeeks 2–3: Visual design and content integration.\nWeek 4: Build, QA across devices, and launch.",
    },
    tiers: [
      {
        name: "Starter Site",
        price: 2400,
        timeline: "2 weeks",
        recommended: false,
        deliverables: [
          "Up to 4 responsive pages",
          "Custom landing page design",
          "Contact form with spam protection",
          "Basic on-page SEO setup",
          "1 round of revisions",
        ],
      },
      {
        name: "Business Site",
        price: 4800,
        timeline: "4 weeks",
        recommended: true,
        deliverables: [
          "Up to 8 responsive pages",
          "Custom design system in Figma",
          "CMS setup for blog & case studies",
          "On-page SEO, analytics & sitemap",
          "Speed & accessibility optimization",
          "2 rounds of revisions",
          "30-day post-launch support",
        ],
      },
      {
        name: "E-Commerce Growth",
        price: 8900,
        timeline: "6–7 weeks",
        recommended: false,
        deliverables: [
          "Up to 12 pages plus store",
          "Storefront with up to 50 products",
          "Payments, shipping & tax setup",
          "Email capture & abandoned-cart flows",
          "Analytics dashboard & event tracking",
          "2 rounds of revisions",
          "60-day post-launch support",
        ],
      },
    ],
    addons: [
      { name: "Copywriting (per page)", price: 150 },
      { name: "SEO Foundation", price: 450 },
      { name: "Extra revision round", price: 180 },
      { name: "Care Plan (3 months)", price: 360 },
    ],
    milestones: [
      { label: "Deposit", pct: 40, trigger: "Due on signing to reserve the project slot" },
      { label: "Design approval", pct: 30, trigger: "Due when the visual design is approved" },
      { label: "Launch & handover", pct: 30, trigger: "Due on launch and final handover" },
    ],
    clauseOverrides: {
      scope: "The Provider will design, build, and launch the website package selected in this document, including the listed pages, CMS configuration, and integrations. Hosting, domain registration, premium plugins, and third-party subscriptions are billed to the Client unless expressly included.",
      revisions: "The fee includes two (2) rounds of consolidated revisions at the design stage and one (1) round at the staging review, covering reasonable refinements to layout, copy placement, and styling. New pages, new features, or changes to approved direction are outside the included revisions and will be quoted separately.",
    },
  },
  {
    id: "brand-identity",
    label: "Brand Identity",
    desc: "Logos, visual identity systems & brand guidelines.",
    projectTitle: "Brand Identity Design",
    depositPct: 50,
    taxPct: 0,
    validityDays: 21,
    narrative: {
      problem: "Our brand has outgrown its original logo, and inconsistent visuals across web, social, and print are weakening recognition. We need a distinctive identity that feels credible to enterprise buyers and scales across every touchpoint.",
      objectives: "- Define a clear visual direction rooted in our positioning and audience\n- Deliver a primary logo and responsive variants for digital and print\n- Establish a consistent color, typography, and imagery system\n- Equip the team with guidelines and ready-to-use asset files",
      approach: "We start with a brand questionnaire and competitive review, then present distinct visual territories. Once a direction is chosen, we refine the mark, build out the supporting identity system, and document everything in a practical brand guide. Final files are packaged for web, print, and social use.",
      timeline: "Week 1: Discovery, questionnaire, and creative territories.\nWeeks 2–3: Logo refinement and identity system.\nWeek 4: Brand guidelines and final asset handover.",
    },
    tiers: [
      {
        name: "Logo Essentials",
        price: 1200,
        timeline: "1–2 weeks",
        recommended: false,
        deliverables: [
          "Discovery questionnaire & moodboard",
          "2 logo concepts, 1 chosen direction",
          "Primary logo + horizontal variant",
          "Color palette & font pairing",
          "Final files: SVG, PNG, PDF",
          "1 round of revisions",
        ],
      },
      {
        name: "Full Identity System",
        price: 3200,
        timeline: "3–4 weeks",
        recommended: true,
        deliverables: [
          "Brand strategy mini-workshop",
          "3 logo concepts, 1 chosen direction",
          "Primary, secondary & icon marks",
          "Color, typography & graphic device system",
          "Stationery & social profile kit",
          "Brand guidelines PDF (20+ pages)",
          "3 rounds of revisions",
        ],
      },
      {
        name: "Brand Book & Launch",
        price: 5600,
        timeline: "5–6 weeks",
        recommended: false,
        deliverables: [
          "Everything in Full Identity System",
          "Messaging & tone-of-voice framework",
          "Presentation, proposal & document templates",
          "Social media template pack (12 layouts)",
          "Launch asset checklist & rollout guide",
          "3 rounds of revisions",
          "30-day design support",
        ],
      },
    ],
    addons: [
      { name: "Social media kit", price: 450 },
      { name: "Custom illustration set", price: 700 },
      { name: "Naming workshop", price: 500 },
      { name: "Photography art direction", price: 600 },
    ],
    milestones: [
      { label: "Kickoff", pct: 50, trigger: "Due on signing to begin discovery" },
      { label: "Concept approval", pct: 25, trigger: "Due when the logo direction is approved" },
      { label: "Final handover", pct: 25, trigger: "Due on delivery of final brand files" },
    ],
    clauseOverrides: {
      scope: "The Provider will deliver the brand identity package selected in this document, including the listed logo concepts, identity assets, and guideline files. Fonts, stock photography, and third-party licenses purchased in the Client's name are not included in the fee.",
      revisions: "The fee includes three (3) rounds of consolidated revisions to the selected logo direction and identity system. Concept rounds are limited to the number of concepts listed in the selected package; entirely new directions are billed as additional work.",
    },
  },
  {
    id: "seo-retainer",
    label: "SEO Retainer",
    desc: "Monthly search growth, content & technical SEO.",
    projectTitle: "SEO Growth Retainer",
    depositPct: 40,
    taxPct: 0,
    validityDays: 14,
    narrative: {
      problem: "Our website receives steady traffic from existing customers but very little organic visibility for the high-intent searches our buyers use. Competitors rank above us for our core service terms, and we have no reliable reporting on what is working.",
      objectives: "- Grow qualified organic traffic and keyword rankings for priority service pages\n- Fix technical issues that limit crawling, speed, and indexation\n- Publish consistent, helpful content aligned with buyer intent\n- Deliver transparent monthly reporting tied to leads and revenue",
      approach: "Each month we combine a technical audit, keyword and competitor research, on-page optimization, and content planning. You receive a prioritized action list, optimized pages or articles, and a clear report showing rankings, traffic, and conversions. Our work is reviewed together in a monthly strategy call.",
      timeline: "Month 1: Technical audit, keyword map, and quick wins.\nMonth 2: On-page optimization and first content batch.\nMonth 3: Content scaling, link outreach, and performance review.\nOngoing: Monthly reporting and strategy call.",
    },
    tiers: [
      {
        name: "Local SEO",
        price: 750,
        timeline: "Monthly · 3-month minimum",
        recommended: false,
        deliverables: [
          "Technical audit & fixes roadmap",
          "10 target keywords & local landing page optimization",
          "Google Business Profile optimization",
          "2 optimized content pieces per month",
          "Monthly ranking & traffic report",
        ],
      },
      {
        name: "Growth SEO",
        price: 1800,
        timeline: "Monthly · 3-month minimum",
        recommended: true,
        deliverables: [
          "Full technical SEO audit & implementation",
          "30 target keywords & content roadmap",
          "4 optimized pages or articles per month",
          "On-page optimization & internal linking",
          "Digital PR & link outreach (5 targets/mo)",
          "Monthly strategy call & live dashboard",
        ],
      },
      {
        name: "Authority SEO",
        price: 3500,
        timeline: "Monthly · 6-month minimum",
        recommended: false,
        deliverables: [
          "Everything in Growth SEO",
          "60+ target keywords across service lines",
          "8 content pieces per month",
          "Conversion rate recommendations",
          "Link outreach (12 targets/mo)",
          "Quarterly executive review & forecast",
        ],
      },
    ],
    addons: [
      { name: "Content writing (4 posts)", price: 480 },
      { name: "Digital PR outreach", price: 650 },
      { name: "Technical audit deep-dive", price: 350 },
      { name: "Link building (5 links)", price: 550 },
    ],
    milestones: [
      { label: "Onboarding & Month 1", pct: 40, trigger: "Due on signing to begin the audit" },
      { label: "Month 2 retainer", pct: 30, trigger: "Due on day 30" },
      { label: "Month 3 retainer", pct: 30, trigger: "Due on day 60" },
    ],
    clauseOverrides: {
      scope: "The Provider will deliver the SEO services listed in the selected retainer tier for the initial term stated in this document. The retainer renews month-to-month unless either party provides 14 days' written notice before the next billing date. Advertising spend, paid placements, and third-party software subscriptions are not included.",
      revisions: "Content and on-page deliverables include two (2) rounds of revisions per piece before publication. Requests received after publication that change the brief will be treated as new work under a separate change order.",
    },
  },
  {
    id: "app-development",
    label: "App Development",
    desc: "MVPs, web apps & mobile product builds.",
    projectTitle: "Mobile App Design & Development",
    depositPct: 25,
    taxPct: 0,
    validityDays: 30,
    narrative: {
      problem: "Our current manual process for onboarding customers and tracking orders does not scale, and spreadsheets are causing delays and errors. We need a reliable app that customers can use on iOS and Android and that our team can operate without daily developer support.",
      objectives: "- Launch a stable MVP covering the core user journey end to end\n- Support iOS and Android from a single maintainable codebase\n- Integrate secure authentication and payment processing\n- Provide admin tools and documentation for ongoing operation",
      approach: "We work in two-week sprints with a shared backlog and a demo at the end of each sprint. The first sprint locks down scope, architecture, and clickable flows; the following sprints build features in priority order with automated testing and staging builds. Before release we run a QA pass, prepare store submissions, and hand over source code and documentation.",
      timeline: "Weeks 1–2: Discovery, architecture, and clickable prototype.\nWeeks 3–6: Core feature development in two-week sprints.\nWeeks 7–8: QA, store submission, and launch support.",
    },
    tiers: [
      {
        name: "MVP Prototype",
        price: 6500,
        timeline: "4 weeks",
        recommended: false,
        deliverables: [
          "Clickable Figma prototype",
          "Up to 5 core screens",
          "Basic authentication & user profiles",
          "Single-platform build (iOS or Android)",
          "Staging build & handover documentation",
          "1 round of revisions",
        ],
      },
      {
        name: "Production MVP",
        price: 14500,
        timeline: "8–10 weeks",
        recommended: true,
        deliverables: [
          "Discovery, architecture & UI design",
          "Up to 15 screens, iOS + Android",
          "Secure authentication & payments",
          "Admin dashboard & analytics events",
          "Automated tests & CI pipeline",
          "App Store & Play Store submission",
          "30-day post-launch bug warranty",
        ],
      },
      {
        name: "Full Product Build",
        price: 28000,
        timeline: "14–16 weeks",
        recommended: false,
        deliverables: [
          "Everything in Production MVP",
          "Up to 30 screens plus web admin portal",
          "Third-party API integrations (up to 4)",
          "Realtime notifications & background jobs",
          "Load & security review",
          "60-day post-launch support",
          "Team training & runbook",
        ],
      },
    ],
    addons: [
      { name: "App Store submission", price: 600 },
      { name: "Analytics & crash reporting", price: 450 },
      { name: "Additional API integration", price: 1800 },
      { name: "Extended support (30 days)", price: 900 },
    ],
    milestones: [
      { label: "Kickoff", pct: 25, trigger: "Due on signing to reserve the sprint team" },
      { label: "Prototype sign-off", pct: 25, trigger: "Due when the clickable prototype is approved" },
      { label: "Feature complete", pct: 30, trigger: "Due at the feature-complete demo" },
      { label: "Launch & handover", pct: 20, trigger: "Due on release and source code handover" },
    ],
    clauseOverrides: {
      scope: "The Provider will design, develop, and deliver the application package selected in this document, including the listed screens, integrations, and release support. App store fees, Apple/Google developer accounts, cloud hosting, and third-party service subscriptions are billed directly to the Client.",
      revisions: "Each sprint includes one (1) consolidated round of revisions to items demonstrated at the sprint review. Requests for changes to previously accepted work are handled through the change-request process and scheduled in a future sprint.",
    },
  },
  {
    id: "video-production",
    label: "Video Production",
    desc: "Promo videos, product films & social campaigns.",
    projectTitle: "Brand Video Production",
    depositPct: 50,
    taxPct: 0,
    validityDays: 21,
    narrative: {
      problem: "Our marketing currently relies on static images and text, which makes it hard to explain what we do in a crowded feed. We need a polished short video that captures attention in the first three seconds and works across our website, ads, and social channels.",
      objectives: "- Produce a clear, on-brand video that explains our offer in under 90 seconds\n- Capture professional footage and audio suitable for paid and organic channels\n- Deliver platform-ready cutdowns in the right aspect ratios\n- Keep the production on a predictable schedule and budget",
      approach: "We begin with a creative brief, script, and shot list, then move into filming and editing. You review the first cut, we apply one consolidated round of revisions, and we deliver the final master plus social cutdowns with captions. Every deliverable is checked for audio levels, color consistency, and platform specs before handover.",
      timeline: "Week 1: Brief, script, and pre-production planning.\nWeek 2: Filming and asset collection.\nWeek 3: Edit, review, and final delivery.",
    },
    tiers: [
      {
        name: "Single Promo Edit",
        price: 1500,
        timeline: "1–2 weeks",
        recommended: false,
        deliverables: [
          "Creative brief & script polish",
          "Edit from Client-supplied footage",
          "Up to 60-second master video",
          "Basic color grade & audio cleanup",
          "1 aspect ratio with captions",
          "1 round of revisions",
        ],
      },
      {
        name: "Launch Campaign Package",
        price: 4200,
        timeline: "3–4 weeks",
        recommended: true,
        deliverables: [
          "Creative concept, script & storyboard",
          "Half-day filming (up to 4 hours)",
          "Up to 90-second hero video",
          "3 social cutdowns (9:16, 1:1, 16:9)",
          "Motion titles, licensed music & sound mix",
          "2 rounds of revisions",
        ],
      },
      {
        name: "Full Brand Series",
        price: 9500,
        timeline: "6–8 weeks",
        recommended: false,
        deliverables: [
          "Everything in Launch Campaign Package",
          "Two filming days & interview setup",
          "4-video series (hero + 3 stories)",
          "6 social cutdowns with captions",
          "Custom motion graphics package",
          "B-roll & photo stills library",
          "3 rounds of revisions",
        ],
      },
    ],
    addons: [
      { name: "Motion graphics pack", price: 700 },
      { name: "Voiceover & sound mix", price: 350 },
      { name: "Extra cutdown versions", price: 300 },
      { name: "Additional filming day", price: 1200 },
    ],
    milestones: [
      { label: "Booking & pre-production", pct: 50, trigger: "Due on signing to lock crew and dates" },
      { label: "First cut review", pct: 25, trigger: "Due on delivery of the first cut" },
      { label: "Final delivery", pct: 25, trigger: "Due on delivery of final masters" },
    ],
    clauseOverrides: {
      scope: "The Provider will produce the video package selected in this document, including the listed filming days, edit hours, and final deliverables. Travel outside the agreed metro area, talent fees, licensed stock footage, and music beyond the included library are billed separately unless listed.",
      revisions: "The fee includes the number of revision rounds listed in the selected package, each consolidating all Client feedback into a single set of notes. Changes to the script, structure, or footage selection after the first cut is approved are billed as additional work.",
    },
  },
  {
    id: "consulting",
    label: "Consulting",
    desc: "Strategy sprints, growth advisory & fractional support.",
    projectTitle: "Growth Strategy Consulting Engagement",
    depositPct: 50,
    taxPct: 0,
    validityDays: 14,
    narrative: {
      problem: "Leadership is aligned on the need to grow revenue, but the team lacks a clear, prioritized plan and reliable data to decide where to invest next. Decisions are being delayed by conflicting metrics and ad-hoc reporting.",
      objectives: "- Establish a clear view of current performance, pipeline, and unit economics\n- Identify the three highest-impact growth opportunities for the next two quarters\n- Agree on owners, timelines, and metrics for each initiative\n- Build a simple reporting cadence the team can sustain",
      approach: "We combine a focused data review, stakeholder interviews, and working sessions to diagnose what is limiting growth. You receive a prioritized roadmap with owners and success metrics, plus hands-on support to launch the first initiatives. Every session produces written decisions and next steps, so momentum does not depend on memory.",
      timeline: "Week 1: Data review and stakeholder interviews.\nWeeks 2–3: Working sessions and opportunity analysis.\nWeek 4: Roadmap presentation and implementation planning.",
    },
    tiers: [
      {
        name: "Strategy Sprint",
        price: 1800,
        timeline: "1 week",
        recommended: false,
        deliverables: [
          "90-minute discovery workshop",
          "Review of current metrics & funnel",
          "Prioritized opportunity brief (5–7 pages)",
          "30-day action plan",
          "One follow-up Q&A session",
        ],
      },
      {
        name: "Growth Advisory",
        price: 4500,
        timeline: "4 weeks",
        recommended: true,
        deliverables: [
          "Diagnostic review & stakeholder interviews (up to 5)",
          "Weekly 60-minute working sessions",
          "Prioritized growth roadmap with owners",
          "KPI dashboard specification",
          "Implementation support via email/Slack",
          "Final recommendations presentation",
        ],
      },
      {
        name: "Fractional Engagement",
        price: 7800,
        timeline: "8 weeks",
        recommended: false,
        deliverables: [
          "Everything in Growth Advisory",
          "Two working sessions per week",
          "Hands-on support launching top initiatives",
          "Hiring & vendor evaluation support",
          "Board-ready reporting pack",
          "Weekly written progress updates",
        ],
      },
    ],
    addons: [
      { name: "Additional stakeholder interviews", price: 650 },
      { name: "Market research brief", price: 900 },
      { name: "Executive workshop", price: 750 },
      { name: "Implementation roadmap", price: 1100 },
    ],
    milestones: [
      { label: "On signing", pct: 50, trigger: "Due on signing to reserve advisory time" },
      { label: "Midpoint review", pct: 25, trigger: "Due at the midpoint review" },
      { label: "Final deliverable", pct: 25, trigger: "Due on delivery of the final roadmap" },
    ],
    clauseOverrides: {
      scope: "The Provider will deliver the consulting engagement selected in this document, including the listed sessions, interviews, and written deliverables. Recommendations are advisory in nature; implementation decisions, execution, and results remain the responsibility of the Client's team.",
      revisions: "Written deliverables include one (1) consolidated round of revisions within five (5) business days of delivery. Additional sessions beyond those listed in the selected package are billed at the Provider's standard hourly rate.",
    },
  },
];

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}

/* ------------------------------------------------------------------ */
/* Display helpers                                                     */
/* ------------------------------------------------------------------ */

export function providerDisplayName(state) {
  const p = state?.provider || {};
  return cleanText(p.company) || cleanText(p.name) || "Your Studio";
}

export function clientDisplayName(state) {
  const c = state?.client || {};
  return cleanText(c.company) || cleanText(c.name) || "Client Name";
}

export function projectDisplayName(state) {
  return cleanText(state?.projectTitle) || "Untitled Project";
}

export function makeId(prefix = "id") {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return `${prefix}-${c.randomUUID().slice(0, 8)}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function slugify(text, maxLen = 48) {
  const s = String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s.slice(0, maxLen).replace(/-+$/g, "");
}

export function documentBaseName(state, ext = "") {
  const s = state && typeof state === "object" ? state : {};
  const mode = getMode(s.mode);
  const prefix = mode.id === "contract" ? "contract" : mode.id === "proposal" ? "proposal" : "proposal-contract";
  const slug = slugify(cleanText(s.projectTitle), 42) || "project";
  const base = `${prefix}-${slug}`;
  return ext ? `${base}.${ext}` : base;
}

/* ------------------------------------------------------------------ */
/* Clauses: rendering, mode defaults, mutation helpers                 */
/* ------------------------------------------------------------------ */

export function renderClauseText(body, state) {
  const s = state && typeof state === "object" ? state : {};
  const tokens = {
    validityDays: String(clampInt(s.validityDays, 1, 365, 30)),
    depositPct: formatPctValue(scaledPctToNumber(parsePctScaled(s.depositPct))).replace(/%$/, ""),
    currency: getCurrency(s.currency).code,
    providerName: providerDisplayName(s),
    clientName: clientDisplayName(s),
  };
  return String(body ?? "").replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(tokens, key) ? tokens[key] : match
  );
}

export function buildLibraryClauses(presetOrId, mode = "combined") {
  const preset = typeof presetOrId === "string" ? getPreset(presetOrId) : (presetOrId || PRESETS[0]);
  const safeMode = MODES.some((m) => m.id === mode) ? mode : "combined";
  const overrides = preset.clauseOverrides || {};
  return CLAUSE_LIBRARY.map((c) => ({
    id: c.id,
    title: c.title,
    body: overrides[c.id] !== undefined ? overrides[c.id] : c.body,
    enabled: Boolean(c.defaultModes[safeMode]),
    custom: false,
  }));
}

export function libraryClauseDefault(presetOrId, clauseId) {
  const preset = typeof presetOrId === "string" ? getPreset(presetOrId) : (presetOrId || PRESETS[0]);
  const lib = CLAUSE_LIBRARY.find((c) => c.id === clauseId);
  if (!lib) return null;
  const overrides = preset.clauseOverrides || {};
  return { id: lib.id, title: lib.title, body: overrides[lib.id] !== undefined ? overrides[lib.id] : lib.body };
}

/* ------------------------------------------------------------------ */
/* State factory, presets & mode switching                             */
/* ------------------------------------------------------------------ */

export function createInitialState(presetId = "web-design", mode = "combined") {
  const preset = getPreset(presetId);
  const safeMode = MODES.some((m) => m.id === mode) ? mode : "combined";
  const today = todayIso();
  const tiers = preset.tiers.map((t, i) => ({
    id: `tier-${i + 1}`,
    name: t.name,
    price: minorToCanonical(toMinorUnits(t.price)),
    timeline: t.timeline,
    deliverables: t.deliverables.join("\n"),
    recommended: Boolean(t.recommended),
  }));
  const selected = tiers.find((t) => t.recommended) || tiers[1] || tiers[0];
  return {
    version: FORMAT_VERSION,
    mode: safeMode,
    presetId: preset.id,
    docNumber: "PR-2026-001",
    projectTitle: preset.projectTitle,
    date: today,
    validityDays: String(preset.validityDays),
    currency: "USD",
    taxLabel: "Tax",
    taxPct: String(preset.taxPct),
    depositPct: String(preset.depositPct),
    provider: { name: "", company: "", email: "", phone: "", website: "", address: "" },
    client: { name: "", company: "", email: "", phone: "", address: "" },
    tiers,
    selectedTierId: selected.id,
    addons: preset.addons.map((a, i) => ({
      id: `addon-${i + 1}`,
      name: a.name,
      price: minorToCanonical(toMinorUnits(a.price)),
      selected: false,
    })),
    milestones: preset.milestones.map((m, i) => ({
      id: `ms-${i + 1}`,
      label: m.label,
      pct: pctToCanonical(parsePctScaled(m.pct)),
      trigger: m.trigger,
    })),
    narrative: {
      problem: preset.narrative.problem,
      objectives: preset.narrative.objectives,
      approach: preset.narrative.approach,
      timeline: preset.narrative.timeline,
    },
    clauses: buildLibraryClauses(preset, safeMode),
    signature: {
      provider: { name: "", title: "", signature: "", date: today },
      client: { name: "", title: "", signature: "", date: today },
      accepted: false,
    },
  };
}

/** Switch industry preset: replaces scope, tiers, add-ons, milestones, narrative and clause defaults,
 *  while keeping provider/client identity, currency, mode, document number, date and signatures. */
export function applyPreset(state, presetId) {
  const base = normalizeState(state);
  const preset = getPreset(presetId);
  const fresh = createInitialState(preset.id, base.mode);
  const customClauses = base.clauses.filter((c) => c.custom);
  return {
    ...base,
    presetId: preset.id,
    projectTitle: preset.projectTitle,
    validityDays: fresh.validityDays,
    taxPct: fresh.taxPct,
    depositPct: fresh.depositPct,
    tiers: fresh.tiers,
    selectedTierId: fresh.selectedTierId,
    addons: fresh.addons,
    milestones: fresh.milestones,
    narrative: fresh.narrative,
    clauses: [...fresh.clauses, ...customClauses],
  };
}

/** Switch document mode and re-apply mode-appropriate clause defaults (custom clauses untouched). */
export function setMode(state, mode) {
  const base = normalizeState(state);
  const safeMode = MODES.some((m) => m.id === mode) ? mode : base.mode;
  const clauses = base.clauses.map((c) => {
    if (c.custom) return c;
    const lib = CLAUSE_LIBRARY.find((l) => l.id === c.id);
    return lib ? { ...c, enabled: Boolean(lib.defaultModes[safeMode]) } : c;
  });
  return { ...base, mode: safeMode, clauses };
}

/** Re-apply mode defaults to library clause toggles without changing mode. */
export function applyClauseModeDefaults(state) {
  const base = normalizeState(state);
  const clauses = base.clauses.map((c) => {
    if (c.custom) return c;
    const lib = CLAUSE_LIBRARY.find((l) => l.id === c.id);
    return lib ? { ...c, enabled: Boolean(lib.defaultModes[base.mode]) } : c;
  });
  return { ...base, clauses };
}

export function addCustomClause(state, { title = "Custom Clause", body = "" } = {}) {
  const base = state && typeof state === "object" ? state : createInitialState();
  const clauses = Array.isArray(base.clauses) ? base.clauses : [];
  const customCount = clauses.filter((c) => c && c.custom).length;
  if (customCount >= MAX_CUSTOM_CLAUSES) return base;
  const clause = {
    id: makeId("custom"),
    title: str(title, 120) || "Custom Clause",
    body: str(body, 8000),
    enabled: true,
    custom: true,
  };
  return { ...base, clauses: [...clauses, clause] };
}

export function updateClause(state, clauseId, patch = {}) {
  const base = state && typeof state === "object" ? state : {};
  const clauses = Array.isArray(base.clauses) ? base.clauses : [];
  let changed = false;
  const next = clauses.map((c) => {
    if (!c || c.id !== clauseId) return c;
    changed = true;
    const out = { ...c };
    if (patch.title !== undefined) out.title = str(patch.title, 120);
    if (patch.body !== undefined) out.body = str(patch.body, 8000);
    if (patch.enabled !== undefined) out.enabled = Boolean(patch.enabled);
    return out;
  });
  return changed ? { ...base, clauses: next } : base;
}

export function removeClause(state, clauseId) {
  const base = state && typeof state === "object" ? state : {};
  const clauses = Array.isArray(base.clauses) ? base.clauses : [];
  const target = clauses.find((c) => c && c.id === clauseId);
  if (!target || !target.custom) return base;
  return { ...base, clauses: clauses.filter((c) => c.id !== clauseId) };
}

export function resetClause(state, clauseId) {
  const base = state && typeof state === "object" ? state : {};
  const clauses = Array.isArray(base.clauses) ? base.clauses : [];
  const def = libraryClauseDefault(base.presetId, clauseId);
  if (!def) return base;
  return {
    ...base,
    clauses: clauses.map((c) => (c && c.id === clauseId && !c.custom ? { ...c, title: def.title, body: def.body } : c)),
  };
}

/* ------------------------------------------------------------------ */
/* Tiers, totals, milestone validation                                 */
/* ------------------------------------------------------------------ */

export function getSelectedTier(state) {
  const tiers = Array.isArray(state?.tiers) ? state.tiers : [];
  return tiers.find((t) => t && t.id === state?.selectedTierId) || null;
}

export function selectTier(state, tierId) {
  const tiers = Array.isArray(state?.tiers) ? state.tiers : [];
  if (!tiers.some((t) => t && t.id === tierId)) return state;
  return { ...state, selectedTierId: tierId };
}

/**
 * Allocate integer minor units across milestones using cumulative half-up rounding.
 * When percentages total 100%, the allocated amounts always sum exactly to totalMinor.
 */
export function allocateMilestones(totalMinor, milestones = []) {
  const total = BigInt(Math.max(0, Math.round(Number(totalMinor) || 0)));
  const rows = Array.isArray(milestones) ? milestones : [];
  const out = [];
  let cumPct = 0n;
  let prevCumAmount = 0n;
  for (const m of rows) {
    cumPct += parsePctScaled(m?.pct);
    const capped = cumPct > PCT_DENOM ? PCT_DENOM : cumPct;
    const cumAmount = divRoundHalfUp(total * capped, PCT_DENOM);
    out.push(Number(cumAmount - prevCumAmount));
    prevCumAmount = cumAmount;
  }
  return out;
}

export function validateMilestones(milestones = []) {
  const rows = Array.isArray(milestones) ? milestones : [];
  let sum = 0n;
  const issues = [];
  rows.forEach((m, i) => {
    sum += parsePctScaled(m?.pct);
    if (!cleanText(m?.label)) {
      issues.push({ index: i, code: "label", severity: "warn", message: `Milestone ${i + 1} has no label.` });
    }
  });
  const delta = sum - PCT_DENOM;
  const valid = rows.length > 0 && delta === 0n;
  const totalPct = scaledPctToNumber(sum);
  const deltaPct = scaledPctToNumber(delta);
  let message;
  if (valid) {
    message = `Payment schedule totals 100% across ${rows.length} milestone${rows.length === 1 ? "" : "s"}.`;
  } else if (rows.length === 0) {
    message = "No milestones yet — add at least one milestone so the payment schedule totals exactly 100%.";
  } else if (delta > 0n) {
    message = `Payment schedule totals ${formatPctValue(totalPct)} — ${formatPctValue(Math.abs(deltaPct))} over 100%. Reduce milestone percentages so they total exactly 100%.`;
  } else {
    message = `Payment schedule totals ${formatPctValue(totalPct)} — ${formatPctValue(Math.abs(deltaPct))} still unallocated. Percentages must total exactly 100%.`;
  }
  return {
    valid,
    count: rows.length,
    totalScaled: sum,
    totalPct,
    deltaScaled: delta,
    deltaPct,
    message,
    issues,
  };
}

export function calculateTotals(state) {
  const s = state && typeof state === "object" ? state : {};
  const cur = getCurrency(s.currency);
  const selectedTier = getSelectedTier(s);
  const tierMinor = selectedTier ? toMinorUnits(selectedTier.price) : 0;
  const addons = Array.isArray(s.addons) ? s.addons : [];
  const selectedAddons = addons.filter((a) => a && a.selected);
  let addonsBig = 0n;
  for (const a of selectedAddons) addonsBig += BigInt(toMinorUnits(a.price));
  if (addonsBig > MAX_MINOR) addonsBig = MAX_MINOR;
  const addonsMinor = Number(addonsBig);

  let subtotalBig = BigInt(tierMinor) + addonsBig;
  if (subtotalBig > MAX_MINOR) subtotalBig = MAX_MINOR;
  const subtotalMinor = Number(subtotalBig);

  const taxPctScaled = parsePctScaled(s.taxPct);
  const depositPctScaled = parsePctScaled(s.depositPct);
  const taxMinor = Number(applyPctToMinor(subtotalBig, taxPctScaled));
  let totalBig = subtotalBig + BigInt(taxMinor);
  if (totalBig > MAX_MINOR) totalBig = MAX_MINOR;
  const totalMinor = Number(totalBig);
  const depositMinor = Number(applyPctToMinor(totalBig, depositPctScaled));
  const balanceMinor = totalMinor - depositMinor;

  const milestones = Array.isArray(s.milestones) ? s.milestones : [];
  const milestoneAmounts = allocateMilestones(totalMinor, milestones);
  const milestoneValidation = validateMilestones(milestones);

  return {
    currency: cur.code,
    symbol: cur.symbol,
    selectedTier,
    selectedTierId: selectedTier ? selectedTier.id : null,
    selectedAddons,
    addonCount: selectedAddons.length,
    tierMinor,
    addonsMinor,
    subtotalMinor,
    taxMinor,
    totalMinor,
    depositMinor,
    balanceMinor,
    taxPctScaled,
    depositPctScaled,
    taxPct: scaledPctToNumber(taxPctScaled),
    depositPct: scaledPctToNumber(depositPctScaled),
    milestoneAmounts,
    milestoneValidation,
    fmt: {
      tier: formatMinor(tierMinor, cur.code),
      addons: formatMinor(addonsMinor, cur.code),
      subtotal: formatMinor(subtotalMinor, cur.code),
      tax: formatMinor(taxMinor, cur.code),
      total: formatMinor(totalMinor, cur.code),
      deposit: formatMinor(depositMinor, cur.code),
      balance: formatMinor(balanceMinor, cur.code),
      milestones: milestoneAmounts.map((m) => formatMinor(m, cur.code)),
    },
  };
}

export function validateState(state, totalsInput = null) {
  const s = state && typeof state === "object" ? state : {};
  const t = totalsInput || calculateTotals(s);
  const issues = [];
  if (!t.milestoneValidation.valid) {
    issues.push({ code: "milestones", severity: "error", message: t.milestoneValidation.message });
  }
  if (!t.selectedTier) {
    issues.push({ code: "tier", severity: "error", message: "Choose one package tier to include in the document." });
  }
  if (!cleanText(s.projectTitle)) {
    issues.push({ code: "title", severity: "warn", message: "Project title is empty — the document will use “Untitled Project”." });
  }
  if (!cleanText(s.provider?.name) && !cleanText(s.provider?.company)) {
    issues.push({ code: "provider", severity: "warn", message: "Provider name is empty — add your name or studio in the Brief tab." });
  }
  if (!cleanText(s.client?.name) && !cleanText(s.client?.company)) {
    issues.push({ code: "client", severity: "warn", message: "Client name is empty — add your client in the Brief tab." });
  }
  if (t.totalMinor === 0) {
    issues.push({ code: "zero-total", severity: "warn", message: "Total contract value is zero — set a package price or add-on price." });
  }
  const clauses = Array.isArray(s.clauses) ? s.clauses : [];
  const enabledClauses = clauses.filter((c) => c && c.enabled && (cleanText(c.title) || cleanText(c.body)));
  if (enabledClauses.length === 0) {
    issues.push({ code: "clauses", severity: "warn", message: "No clauses are enabled — add at least one term to protect both parties." });
  }
  if (!s.signature?.accepted) {
    issues.push({ code: "acceptance", severity: "warn", message: "Client acceptance checkbox is unchecked — the signature block will show as awaiting acceptance." });
  }
  return issues;
}

export function canExport(state, totalsInput = null) {
  const issues = validateState(state, totalsInput);
  const blockers = issues.filter((i) => i.severity === "error").map((i) => i.message);
  const warnings = issues.filter((i) => i.severity === "warn").map((i) => i.message);
  return { ok: blockers.length === 0, blockers, warnings, issues };
}

/* ------------------------------------------------------------------ */
/* Normalization & sample                                              */
/* ------------------------------------------------------------------ */

function normalizeParty(src, base) {
  const p = src && typeof src === "object" ? src : {};
  const out = {
    name: str(p.name, 120),
    company: str(p.company, 140),
    email: str(p.email, 140),
    phone: str(p.phone, 60),
    address: str(p.address, 400),
  };
  if (Object.prototype.hasOwnProperty.call(base, "website")) out.website = str(p.website, 160);
  return out;
}

export function normalizeState(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const mode = MODES.some((m) => m.id === input.mode) ? input.mode : "combined";
  const presetId = PRESETS.some((p) => p.id === input.presetId) ? input.presetId : PRESETS[0].id;
  const preset = getPreset(presetId);
  const base = createInitialState(presetId, mode);
  const out = { ...base };

  out.version = FORMAT_VERSION;
  out.mode = mode;
  out.presetId = presetId;
  out.docNumber = str(input.docNumber, 60);
  out.projectTitle = str(input.projectTitle, 160);
  out.date = isIsoDate(input.date) ? input.date : base.date;
  out.validityDays = String(clampInt(input.validityDays, 1, 365, Number(base.validityDays) || 30));
  out.currency = CURRENCIES[input.currency] ? input.currency : "USD";
  out.taxLabel = str(input.taxLabel, 30) || "Tax";
  out.taxPct = pctToCanonical(parsePctScaled(input.taxPct === undefined || input.taxPct === null ? base.taxPct : input.taxPct));
  out.depositPct = pctToCanonical(parsePctScaled(input.depositPct === undefined || input.depositPct === null ? base.depositPct : input.depositPct));

  out.provider = normalizeParty(input.provider, base.provider);
  out.client = normalizeParty(input.client, base.client);

  const rawTiers = Array.isArray(input.tiers) ? input.tiers.slice(0, MAX_TIERS) : null;
  const tiers = [];
  for (let i = 0; i < MAX_TIERS; i++) {
    const def = base.tiers[i];
    const src = rawTiers && rawTiers[i] && typeof rawTiers[i] === "object" ? rawTiers[i] : null;
    tiers.push({
      id: `tier-${i + 1}`,
      name: src ? str(src.name, 80) : def.name,
      price: minorToCanonical(toMinorUnits(src ? src.price : def.price)),
      timeline: src ? str(src.timeline, 80) : def.timeline,
      deliverables: src ? str(src.deliverables, 4000) : def.deliverables,
      recommended: src ? Boolean(src.recommended) : def.recommended,
    });
  }
  out.tiers = tiers;
  const wantedSel = typeof input.selectedTierId === "string" ? input.selectedTierId : "";
  out.selectedTierId = tiers.some((t) => t.id === wantedSel)
    ? wantedSel
    : (tiers.find((t) => t.recommended) || tiers[1] || tiers[0]).id;

  const rawAddons = Array.isArray(input.addons) ? input.addons.slice(0, MAX_ADDONS) : null;
  out.addons = (rawAddons || base.addons).map((a, i) => ({
    id: `addon-${i + 1}`,
    name: str(a?.name, 120),
    price: minorToCanonical(toMinorUnits(a?.price)),
    selected: Boolean(a?.selected),
  }));

  const rawMilestones = Array.isArray(input.milestones) ? input.milestones.slice(0, MAX_MILESTONES) : null;
  out.milestones = (rawMilestones || base.milestones).map((m, i) => ({
    id: `ms-${i + 1}`,
    label: str(m?.label, 120),
    pct: pctToCanonical(parsePctScaled(m?.pct)),
    trigger: str(m?.trigger, 200),
  }));

  const n = input.narrative && typeof input.narrative === "object" ? input.narrative : {};
  out.narrative = {
    problem: str(n.problem === undefined ? base.narrative.problem : n.problem, 6000),
    objectives: str(n.objectives === undefined ? base.narrative.objectives : n.objectives, 6000),
    approach: str(n.approach === undefined ? base.narrative.approach : n.approach, 6000),
    timeline: str(n.timeline === undefined ? base.narrative.timeline : n.timeline, 6000),
  };

  const libClauses = buildLibraryClauses(preset, mode);
  const rawClauses = Array.isArray(input.clauses) ? input.clauses : [];
  const rawById = new Map();
  for (const c of rawClauses) {
    if (c && typeof c === "object" && typeof c.id === "string") rawById.set(c.id, c);
  }
  const clauses = libClauses.map((c) => {
    const r = rawById.get(c.id);
    if (!r) return c;
    return {
      ...c,
      body: r.body === undefined ? c.body : str(r.body, 8000),
      enabled: r.enabled === undefined ? c.enabled : Boolean(r.enabled),
    };
  });
  const libIds = new Set(libClauses.map((c) => c.id));
  let customCount = 0;
  for (const r of rawClauses) {
    if (!r || typeof r !== "object") continue;
    if (typeof r.id === "string" && libIds.has(r.id)) continue;
    if (customCount >= MAX_CUSTOM_CLAUSES) break;
    customCount += 1;
    clauses.push({
      id: `custom-${customCount}`,
      title: str(r.title, 120) || "Custom Clause",
      body: str(r.body, 8000),
      enabled: r.enabled === undefined ? true : Boolean(r.enabled),
      custom: true,
    });
  }
  out.clauses = clauses;

  const sig = input.signature && typeof input.signature === "object" ? input.signature : {};
  const signer = (s, fallbackDate) => ({
    name: str(s?.name, 120),
    title: str(s?.title, 120),
    signature: str(s?.signature, 120),
    date: isIsoDate(s?.date) ? s.date : fallbackDate,
  });
  out.signature = {
    provider: signer(sig.provider, out.date),
    client: signer(sig.client, out.date),
    accepted: Boolean(sig.accepted),
  };
  return out;
}

export function createSampleState() {
  const today = todayIso();
  const base = createInitialState("web-design", "combined");
  const sample = {
    ...base,
    docNumber: "PC-2026-014",
    taxLabel: "Sales Tax",
    taxPct: "8.25",
    depositPct: "40",
    provider: {
      name: "Avery Chen",
      company: "Northlight Studio",
      email: "hello@northlight.studio",
      phone: "+1 (415) 555-0148",
      website: "northlight.studio",
      address: "2140 Market Street, Suite 300\nSan Francisco, CA 94114",
    },
    client: {
      name: "Jordan Patel",
      company: "Meridian Dental Group",
      email: "jordan@meridiandental.example",
      phone: "+1 (415) 555-0192",
      address: "88 Harbor Way\nOakland, CA 94607",
    },
    addons: base.addons.map((a, i) => ({ ...a, selected: i === 1 || i === 3 })),
    signature: {
      provider: { name: "Avery Chen", title: "Founder & Creative Director", signature: "Avery Chen", date: today },
      client: { name: "Jordan Patel", title: "Practice Director", signature: "Jordan Patel", date: today },
      accepted: true,
    },
  };
  return normalizeState(sample);
}

/* ------------------------------------------------------------------ */
/* JSON project file                                                   */
/* ------------------------------------------------------------------ */

export function buildProjectJson(state) {
  const normalized = normalizeState(state);
  return JSON.stringify(
    {
      tool: "ForgeDesk Proposal & Contract Studio",
      formatVersion: FORMAT_VERSION,
      exportedAt: new Date().toISOString(),
      state: normalized,
    },
    null,
    2
  );
}

export function parseProjectJson(text) {
  let raw;
  try {
    raw = JSON.parse(String(text ?? ""));
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : "could not parse file"}`, state: null };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "File does not contain a project object.", state: null };
  }
  const candidate = raw.state && typeof raw.state === "object" && !Array.isArray(raw.state) ? raw.state : raw;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { ok: false, error: "File does not contain a valid project state.", state: null };
  }
  if (raw.tool && typeof raw.tool === "string" && !/proposal/i.test(raw.tool) && !raw.state) {
    return { ok: false, error: "This JSON file was not exported by Proposal & Contract Studio.", state: null };
  }
  return { ok: true, error: null, state: normalizeState(candidate) };
}

/* ------------------------------------------------------------------ */
/* Document HTML (shared by live preview and standalone HTML export)   */
/* ------------------------------------------------------------------ */

function partyContactLines(p, includeWebsite) {
  const lines = [];
  if (includeWebsite && cleanText(p?.website)) lines.push(escapeHtml(cleanText(p.website)));
  if (cleanText(p?.email)) lines.push(escapeHtml(cleanText(p.email)));
  if (cleanText(p?.phone)) lines.push(escapeHtml(cleanText(p.phone)));
  if (cleanText(p?.address)) lines.push(nl2br(cleanText(p.address)));
  return lines.join("<br>");
}

function taxRowLabel(state, totals) {
  const label = cleanText(state.taxLabel) || "Tax";
  if (totals.taxPct <= 0) return "Tax (0%)";
  return `${label} (${formatPctValue(totals.taxPct)})`;
}

export function buildDocumentBodyHtml(state, totalsInput = null) {
  const s = state && typeof state === "object" ? state : {};
  const t = totalsInput || calculateTotals(s);
  const mode = getMode(s.mode);
  const cur = getCurrency(s.currency);
  const esc = escapeHtml;

  const providerName = providerDisplayName(s);
  const clientName = clientDisplayName(s);
  const projectTitle = projectDisplayName(s);
  const docNumber = cleanText(s.docNumber) || "—";
  const issueDate = formatLongDate(s.date, "—");
  const validUntil = formatLongDate(validUntilIso(s), "—");
  const provider = s.provider || {};
  const client = s.client || {};
  const providerContact = partyContactLines(provider, true);
  const clientContact = partyContactLines(client, false);
  const providerLines = [cleanText(provider.name) && cleanText(provider.company) ? esc(cleanText(provider.name)) : "", providerContact].filter(Boolean).join("<br>");
  const clientLines = [cleanText(client.name) && cleanText(client.company) ? esc(cleanText(client.name)) : "", clientContact].filter(Boolean).join("<br>");
  const showNarrative = mode.id !== "contract";
  const showTierCompare = mode.id !== "contract";

  const parts = [];

  // ---------- Header ----------
  parts.push(`<header class="pc-doc-head">
    <div class="pc-doc-top">
      <div class="pc-brand">
        <div class="pc-provider-name">${esc(providerName)}</div>
        <div class="pc-provider-meta">${providerContact}</div>
      </div>
      <div class="pc-doc-id">
        <div class="pc-doc-kind">${esc(mode.docKind.toUpperCase())}</div>
        <div class="pc-doc-meta">
          <div>No. ${esc(docNumber)}</div>
          <div>Date: ${esc(issueDate)}</div>
          <div>Valid until: ${esc(validUntil)}</div>
        </div>
      </div>
    </div>
    <div class="pc-project">
      <div class="pc-eyebrow">Prepared for ${esc(clientName)}</div>
      <div class="pc-project-title">${esc(projectTitle)}</div>
    </div>
    <div class="pc-parties">
      <div class="pc-party">
        <div class="pc-party-label">Prepared By</div>
        <div class="pc-party-name">${esc(providerName)}</div>
        <div class="pc-party-lines">${providerLines}</div>
      </div>
      <div class="pc-party">
        <div class="pc-party-label">Prepared For</div>
        <div class="pc-party-name">${esc(clientName)}</div>
        <div class="pc-party-lines">${clientLines}</div>
      </div>
    </div>
  </header>`);

  // ---------- Narrative (Proposal + Combined) ----------
  if (showNarrative) {
    const narrativeBlocks = [
      ["problem", "Overview & The Challenge"],
      ["objectives", "Objectives & Success Criteria"],
      ["approach", "Our Approach"],
      ["timeline", "Timeline Summary"],
    ];
    for (const [key, title] of narrativeBlocks) {
      const text = cleanText(s.narrative?.[key]);
      if (!text) continue;
      parts.push(`<section class="pc-sec">
        <h3 class="pc-sec-title">${esc(title)}</h3>
        <div class="pc-prose">${renderRichHtml(text)}</div>
      </section>`);
    }
  }

  // ---------- Packages ----------
  const tiers = Array.isArray(s.tiers) ? s.tiers : [];
  if (showTierCompare) {
    if (tiers.length) {
      const cards = tiers.map((tier) => {
        const isSelected = tier.id === s.selectedTierId;
        const badges = [];
        if (tier.recommended) badges.push(`<span class="pc-tier-badge is-rec">Recommended</span>`);
        if (isSelected) badges.push(`<span class="pc-tier-badge is-sel">Selected</span>`);
        const deliverables = parseDeliverables(tier.deliverables);
        const listHtml = deliverables.length
          ? `<ul class="pc-tier-list">${deliverables.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>`
          : `<div class="pc-tier-empty">Deliverables to be confirmed.</div>`;
        return `<div class="pc-tier${isSelected ? " is-selected" : ""}">
          <div class="pc-tier-badges">${badges.join("")}</div>
          <div class="pc-tier-name">${esc(cleanText(tier.name) || "Unnamed package")}</div>
          <div class="pc-tier-price">${esc(formatMinor(toMinorUnits(tier.price), cur.code))}</div>
          <div class="pc-tier-time">${esc(cleanText(tier.timeline) || "Timeline TBD")}</div>
          ${listHtml}
        </div>`;
      }).join("");
      parts.push(`<section class="pc-sec">
        <h3 class="pc-sec-title">Investment Packages</h3>
        <div class="pc-tier-grid">${cards}</div>
        <div class="pc-note">Pricing, the payment schedule and the contract scope below are based on the selected package: <strong>${esc(t.selectedTier ? (cleanText(t.selectedTier.name) || "Selected package") : "none selected")}</strong>.</div>
      </section>`);
    }
  } else {
    const sel = t.selectedTier;
    if (sel) {
      const deliverables = parseDeliverables(sel.deliverables);
      parts.push(`<section class="pc-sec">
        <h3 class="pc-sec-title">Scope of Deliverables</h3>
        <div class="pc-scope-box">
          <div class="pc-scope-head">
            <div>
              <div class="pc-scope-name">${esc(cleanText(sel.name) || "Selected package")}</div>
              <div class="pc-scope-time">${esc(cleanText(sel.timeline) || "Timeline TBD")}</div>
            </div>
            <div class="pc-scope-price">${esc(formatMinor(toMinorUnits(sel.price), cur.code))}</div>
          </div>
          ${deliverables.length ? `<ul class="pc-tier-list">${deliverables.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : `<div class="pc-tier-empty">Deliverables to be confirmed.</div>`}
        </div>
      </section>`);
    } else {
      parts.push(`<section class="pc-sec">
        <h3 class="pc-sec-title">Scope of Deliverables</h3>
        <div class="pc-warnbox">No package tier is selected. Choose one tier in the Packages tab before issuing this contract.</div>
      </section>`);
    }
  }

  // ---------- Selected add-ons ----------
  if (t.selectedAddons.length) {
    const rows = t.selectedAddons.map((a) => `<tr>
      <td>${esc(cleanText(a.name) || "Add-on")}</td>
      <td class="pc-num">${esc(formatMinor(toMinorUnits(a.price), cur.code))}</td>
    </tr>`).join("");
    parts.push(`<section class="pc-sec">
      <h3 class="pc-sec-title">Optional Add-ons Included</h3>
      <table class="pc-table">
        <thead><tr><th>Add-on</th><th class="pc-num">Price</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`);
  }

  // ---------- Investment summary ----------
  const summaryRows = [];
  summaryRows.push(`<tr><td>Selected package${t.selectedTier && cleanText(t.selectedTier.name) ? ` — ${esc(cleanText(t.selectedTier.name))}` : ""}</td><td class="pc-num">${esc(t.fmt.tier)}</td></tr>`);
  if (t.addonCount > 0) {
    summaryRows.push(`<tr><td>Add-ons (${t.addonCount})</td><td class="pc-num">${esc(t.fmt.addons)}</td></tr>`);
  }
  summaryRows.push(`<tr><td>Subtotal</td><td class="pc-num">${esc(t.fmt.subtotal)}</td></tr>`);
  summaryRows.push(`<tr><td>${esc(taxRowLabel(s, t))}</td><td class="pc-num">${esc(t.fmt.tax)}</td></tr>`);
  summaryRows.push(`<tr class="pc-total-row"><td>Total contract value</td><td class="pc-num">${esc(t.fmt.total)}</td></tr>`);
  summaryRows.push(`<tr class="pc-due-row"><td>Deposit due now (${esc(formatPctValue(t.depositPct))})</td><td class="pc-num">${esc(t.fmt.deposit)}</td></tr>`);
  summaryRows.push(`<tr><td>Balance due (${esc(formatPctValue(Math.max(0, 100 - t.depositPct)))})</td><td class="pc-num">${esc(t.fmt.balance)}</td></tr>`);
  parts.push(`<section class="pc-sec">
    <h3 class="pc-sec-title">Investment Summary</h3>
    <table class="pc-table pc-summary-table">
      <tbody>${summaryRows.join("")}</tbody>
    </table>
  </section>`);

  // ---------- Payment schedule ----------
  const mv = t.milestoneValidation;
  const msRows = (Array.isArray(s.milestones) ? s.milestones : []).map((m, i) => `<tr>
    <td class="pc-idx">${i + 1}</td>
    <td><strong>${esc(cleanText(m.label) || `Milestone ${i + 1}`)}</strong>${cleanText(m.trigger) ? `<div class="pc-cell-sub">${esc(cleanText(m.trigger))}</div>` : ""}</td>
    <td class="pc-num">${esc(formatPctValue(scaledPctToNumber(parsePctScaled(m.pct))))}</td>
    <td class="pc-num">${esc(t.fmt.milestones[i] || formatMinor(0, cur.code))}</td>
  </tr>`).join("");
  const msTable = msRows
    ? `<table class="pc-table">
        <colgroup><col class="pc-col-idx" /><col /><col class="pc-col-share" /><col class="pc-col-amount" /></colgroup>
        <thead><tr><th class="pc-idx">#</th><th>Milestone &amp; Due Trigger</th><th class="pc-num">Share</th><th class="pc-num">Amount</th></tr></thead>
        <tbody>${msRows}</tbody>
      </table>`
    : `<div class="pc-warnbox">No milestones have been defined.</div>`;
  const msWarning = mv.valid ? "" : `<div class="pc-warnbox"><strong>Schedule incomplete:</strong> ${esc(mv.message)}</div>`;
  parts.push(`<section class="pc-sec">
    <h3 class="pc-sec-title">Payment Schedule</h3>
    ${msTable}
    ${msWarning}
  </section>`);

  // ---------- Clauses ----------
  const enabledClauses = (Array.isArray(s.clauses) ? s.clauses : []).filter(
    (c) => c && c.enabled && (cleanText(c.title) || cleanText(c.body))
  );
  if (enabledClauses.length) {
    const clauseHtml = enabledClauses.map((c, i) => `<div class="pc-clause">
      <div class="pc-clause-title"><span class="pc-clause-num">${i + 1}.</span> ${esc(cleanText(c.title) || "Clause")}</div>
      <div class="pc-clause-body">${renderRichHtml(renderClauseText(c.body, s))}</div>
    </div>`).join("");
    parts.push(`<section class="pc-sec">
      <h3 class="pc-sec-title">Terms &amp; Conditions</h3>
      ${clauseHtml}
    </section>`);
  }

  // ---------- Signatures ----------
  const sig = s.signature || {};
  const sp = sig.provider || {};
  const sc = sig.client || {};
  const signerBox = (role, signer) => `<div class="pc-sign-box">
    <div class="pc-sign-role">${esc(role)}</div>
    <div class="pc-sign-row"><span class="pc-sign-label">Legal Name</span><span class="pc-sign-val">${esc(cleanText(signer.name) || "—")}</span></div>
    <div class="pc-sign-row"><span class="pc-sign-label">Title</span><span class="pc-sign-val">${esc(cleanText(signer.title) || "—")}</span></div>
    <div class="pc-sign-row"><span class="pc-sign-label">Typed Signature</span><span class="pc-sign-val pc-sign-typed">${cleanText(signer.signature) ? esc(cleanText(signer.signature)) : "&nbsp;"}</span></div>
    <div class="pc-sign-row"><span class="pc-sign-label">Date</span><span class="pc-sign-val">${esc(formatLongDate(signer.date, "—"))}</span></div>
  </div>`;
  const accepted = Boolean(sig.accepted);
  parts.push(`<section class="pc-sec pc-sign-sec">
    <h3 class="pc-sec-title">Acceptance &amp; Signatures</h3>
    <div class="pc-sign-grid">
      ${signerBox("Provider", sp)}
      ${signerBox("Client", sc)}
    </div>
    <div class="pc-accept${accepted ? " is-accepted" : ""}">
      <span class="pc-check" aria-hidden="true">${accepted ? "&#10003;" : ""}</span>
      <div>
        <strong>${accepted ? "Client acceptance recorded." : "Awaiting Client acceptance."}</strong>
        Client accepts this ${esc(mode.docKind.toLowerCase())} and agrees to the scope, fees, payment schedule, and terms stated in this document.
      </div>
    </div>
    <div class="pc-disclaimer"><strong>E-signature &amp; legal notice:</strong> Typed signatures record each party's intent to sign, but they are not cryptographic or qualified electronic signatures. This document was generated with ForgeDesk Proposal &amp; Contract Studio as general information — it is not legal advice. Consult a qualified attorney before signing agreements of significant value.</div>
  </section>`);

  // ---------- Footer ----------
  parts.push(`<footer class="pc-doc-foot">
    <span>Generated with ForgeDesk Proposal &amp; Contract Studio</span>
    <span>Not legal advice · ${esc(docNumber)}</span>
  </footer>`);

  return parts.join("\n");
}

export function buildPreviewHtml(state, totalsInput = null) {
  return `<div class="pc-doc">${buildDocumentBodyHtml(state, totalsInput)}</div>`;
}

/* ------------------------------------------------------------------ */
/* Standalone print-ready HTML export                                  */
/* ------------------------------------------------------------------ */

const STANDALONE_CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { background: #eef0f3; color: #18181b; font-family: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif; font-size: 13px; line-height: 1.55; -webkit-font-smoothing: antialiased; }
.pc-print-bar { max-width: 820px; margin: 18px auto 0; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 10px; box-shadow: 0 1px 2px rgba(9,9,11,0.04); }
.pc-print-bar span { font-size: 12px; color: #52525b; }
.pc-print-btn { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px; border-radius: 8px; border: 1px solid #1d4ed8; background: #1d4ed8; color: #ffffff; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.pc-print-btn:hover { background: #1e40af; }
.pc-paper { width: 100%; max-width: 820px; margin: 16px auto 40px; background: #ffffff; color: #18181b; border: 1px solid #e4e4e7; border-radius: 6px; box-shadow: 0 12px 32px -12px rgba(9,9,11,0.16); padding: 46px 50px 36px; }
.pc-doc-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; flex-wrap: wrap; }
.pc-provider-name { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; color: #09090b; }
.pc-provider-meta { margin-top: 4px; font-size: 11px; line-height: 1.55; color: #52525b; }
.pc-doc-id { text-align: right; }
.pc-doc-kind { font-size: 14px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #1d4ed8; }
.pc-doc-meta { margin-top: 5px; font-size: 11px; line-height: 1.6; color: #52525b; font-variant-numeric: tabular-nums; }
.pc-project { margin-top: 22px; padding-top: 18px; border-top: 1px solid #e4e4e7; }
.pc-eyebrow { font-size: 10px; font-weight: 700; letter-spacing: 0.09em; text-transform: uppercase; color: #71717a; }
.pc-project-title { margin-top: 4px; font-size: 26px; font-weight: 700; letter-spacing: -0.028em; line-height: 1.15; color: #09090b; }
.pc-parties { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; margin-top: 20px; }
.pc-party-label { font-size: 9.5px; font-weight: 700; letter-spacing: 0.09em; text-transform: uppercase; color: #71717a; }
.pc-party-name { margin-top: 3px; font-size: 13px; font-weight: 700; color: #09090b; }
.pc-party-lines { margin-top: 2px; font-size: 11.5px; line-height: 1.55; color: #3f3f46; }
.pc-sec { margin-top: 24px; }
.pc-sec-title { margin: 0 0 10px; padding-bottom: 6px; border-bottom: 1px solid #e4e4e7; font-size: 11px; font-weight: 700; letter-spacing: 0.09em; text-transform: uppercase; color: #1d4ed8; }
.pc-prose p { margin: 0 0 8px; font-size: 12.5px; color: #27272a; }
.pc-prose ul { margin: 0 0 8px; padding-left: 18px; }
.pc-prose li { margin-bottom: 4px; font-size: 12.5px; color: #27272a; }
.pc-prose > :last-child { margin-bottom: 0; }
.pc-tier-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: stretch; }
.pc-tier { display: flex; flex-direction: column; padding: 12px; border: 1px solid #e4e4e7; border-radius: 8px; background: #ffffff; }
.pc-tier.is-selected { border-color: #1d4ed8; background: #f5f8ff; box-shadow: inset 0 0 0 1px #1d4ed8; }
.pc-tier-badges { display: flex; flex-wrap: wrap; gap: 4px; min-height: 18px; margin-bottom: 6px; }
.pc-tier-badge { display: inline-block; padding: 2px 6px; border-radius: 999px; font-size: 8.5px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }
.pc-tier-badge.is-rec { background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
.pc-tier-badge.is-sel { background: #1d4ed8; color: #ffffff; border: 1px solid #1d4ed8; }
.pc-tier-name { font-size: 12.5px; font-weight: 700; color: #09090b; line-height: 1.3; }
.pc-tier-price { margin-top: 4px; font-size: 17px; font-weight: 700; letter-spacing: -0.02em; color: #09090b; font-variant-numeric: tabular-nums; }
.pc-tier-time { margin-top: 2px; font-size: 10.5px; color: #52525b; }
.pc-tier-list { list-style: none; margin: 8px 0 0; padding: 0; }
.pc-tier-list li { position: relative; padding-left: 12px; margin-bottom: 4px; font-size: 10.8px; line-height: 1.45; color: #3f3f46; }
.pc-tier-list li::before { content: "—"; position: absolute; left: 0; color: #1d4ed8; }
.pc-tier-empty { margin-top: 8px; font-size: 10.5px; color: #71717a; }
.pc-note { margin-top: 10px; font-size: 10.5px; color: #52525b; }
.pc-scope-box { padding: 14px; border: 1px solid #e4e4e7; border-radius: 8px; background: #fafafa; }
.pc-scope-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 6px; }
.pc-scope-name { font-size: 14px; font-weight: 700; color: #09090b; }
.pc-scope-time { font-size: 11px; color: #52525b; }
.pc-scope-price { font-size: 17px; font-weight: 700; color: #1d4ed8; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pc-scope-box .pc-tier-list li { font-size: 11.5px; }
.pc-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11.8px; }
.pc-table th { padding: 6px 6px; text-align: left; font-size: 9.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #71717a; border-bottom: 1px solid #d4d4d8; }
.pc-table td { padding: 7px 6px; border-bottom: 1px solid #f0f0f2; color: #27272a; vertical-align: top; }
.pc-table .pc-num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.pc-table .pc-idx { width: 28px; color: #71717a; font-variant-numeric: tabular-nums; }
.pc-col-idx { width: 28px; }
.pc-col-share { width: 58px; }
.pc-col-amount { width: 92px; }
.pc-cell-sub { margin-top: 2px; font-size: 10.5px; color: #71717a; }
.pc-summary-table td:first-child { color: #3f3f46; }
.pc-total-row td { font-weight: 700; color: #09090b; border-top: 2px solid #18181b; border-bottom: 1px solid #18181b; font-size: 12.5px; }
.pc-due-row td { font-weight: 700; color: #1d4ed8; }
.pc-warnbox { margin-top: 8px; padding: 9px 11px; border: 1px solid #fcd34d; border-radius: 6px; background: #fffbeb; color: #92400e; font-size: 11px; }
.pc-clause { margin-bottom: 11px; break-inside: avoid; }
.pc-clause-title { font-size: 12px; font-weight: 700; color: #09090b; }
.pc-clause-num { color: #1d4ed8; }
.pc-clause-body { margin-top: 2px; font-size: 11.3px; color: #3f3f46; }
.pc-clause-body p { margin: 0 0 6px; }
.pc-clause-body ul { margin: 0 0 6px; padding-left: 16px; }
.pc-sign-sec { break-inside: avoid; }
.pc-sign-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.pc-sign-box { padding: 12px; border: 1px solid #d4d4d8; border-radius: 8px; background: #ffffff; }
.pc-sign-role { font-size: 9.5px; font-weight: 700; letter-spacing: 0.09em; text-transform: uppercase; color: #1d4ed8; margin-bottom: 6px; }
.pc-sign-row { display: flex; flex-direction: column; gap: 1px; margin-bottom: 7px; }
.pc-sign-label { font-size: 8.5px; font-weight: 600; letter-spacing: 0.07em; text-transform: uppercase; color: #71717a; }
.pc-sign-val { font-size: 12px; color: #09090b; min-height: 17px; }
.pc-sign-typed { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: 17px; line-height: 1.25; border-bottom: 1px solid #d4d4d8; padding-bottom: 3px; }
.pc-accept { display: flex; align-items: flex-start; gap: 9px; margin-top: 12px; padding: 10px 12px; border: 1px solid #e4e4e7; border-radius: 8px; background: #fafafa; font-size: 11px; color: #3f3f46; }
.pc-accept.is-accepted { border-color: #a7f3d0; background: #ecfdf5; color: #065f46; }
.pc-check { flex-shrink: 0; width: 15px; height: 15px; margin-top: 1px; display: inline-grid; place-items: center; border: 1.5px solid #a1a1aa; border-radius: 4px; background: #ffffff; font-size: 10px; font-weight: 700; color: #065f46; line-height: 1; }
.pc-accept.is-accepted .pc-check { border-color: #065f46; background: #d1fae5; }
.pc-disclaimer { margin-top: 10px; padding: 10px 12px; border: 1px solid #e4e4e7; border-radius: 8px; background: #fafafa; font-size: 10px; line-height: 1.55; color: #52525b; }
.pc-doc-foot { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 26px; padding-top: 10px; border-top: 1px solid #e4e4e7; font-size: 9.8px; color: #71717a; }
@media (max-width: 640px) {
  .pc-paper { padding: 26px 20px 24px; border-radius: 0; border-left: 0; border-right: 0; }
  .pc-tier-grid { grid-template-columns: minmax(0, 1fr); }
  .pc-parties { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .pc-sign-grid { grid-template-columns: minmax(0, 1fr); }
  .pc-doc-id { text-align: left; }
  .pc-project-title { font-size: 22px; }
  .pc-col-share { width: 46px; }
  .pc-col-amount { width: 76px; }
}
@media print {
  @page { size: A4; margin: 14mm 13mm; }
  body { background: #ffffff !important; }
  .pc-print-bar { display: none !important; }
  .pc-paper { max-width: none; width: 100%; margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; }
  .pc-tier, .pc-clause, .pc-sign-box, .pc-scope-box, .pc-accept, .pc-disclaimer { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .pc-tier-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pc-sec-title { break-after: avoid; }
}
`;

export function buildStandaloneHtml(state, totalsInput = null) {
  const s = state && typeof state === "object" ? state : {};
  const t = totalsInput || calculateTotals(s);
  const mode = getMode(s.mode);
  const projectTitle = projectDisplayName(s);
  const providerName = providerDisplayName(s);
  const titleText = `${mode.docKind} — ${projectTitle} | ${providerName}`;
  const body = buildDocumentBodyHtml(s, t);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="generator" content="ForgeDesk Proposal &amp; Contract Studio" />
  <title>${escapeHtml(titleText)}</title>
  <style>${STANDALONE_CSS}</style>
</head>
<body>
  <div class="pc-print-bar">
    <span>Standalone document · Print or save as PDF from your browser. Not legal advice.</span>
    <button type="button" class="pc-print-btn" id="pcPrintBtn">Print / Save as PDF</button>
  </div>
  <article class="pc-paper">
${body}
  </article>
  <script>
    (function () {
      var btn = document.getElementById("pcPrintBtn");
      if (btn) btn.addEventListener("click", function () { window.print(); });
    })();
  </script>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/* Markdown export                                                     */
/* ------------------------------------------------------------------ */

function mdInline(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, " ")
    .replace(/\n+/g, " ")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\s+/g, " ")
    .trim();
}

function mdBlock(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function mdRich(value) {
  const lines = mdBlock(value).split("\n").map((l) => l.trim());
  const out = [];
  let prevBlank = true;
  for (const line of lines) {
    if (!line) {
      if (!prevBlank) out.push("");
      prevBlank = true;
    } else {
      out.push(`${line}  `);
      prevBlank = false;
    }
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n").replace(/[ \t]+$/, "");
}

function mdCell(value) {
  return mdInline(value).replace(/\|/g, "\\|");
}

export function buildMarkdown(state, totalsInput = null) {
  const s = state && typeof state === "object" ? state : {};
  const t = totalsInput || calculateTotals(s);
  const mode = getMode(s.mode);
  const cur = getCurrency(s.currency);
  const providerName = providerDisplayName(s);
  const clientName = clientDisplayName(s);
  const projectTitle = projectDisplayName(s);
  const lines = [];

  lines.push(`# ${mdInline(projectTitle)}`);
  lines.push("");
  lines.push(`**${mode.docKind}** · Prepared by **${mdInline(providerName)}** for **${mdInline(clientName)}**`);
  lines.push("");
  lines.push(`- **Document No.:** ${mdInline(cleanText(s.docNumber) || "—")}`);
  lines.push(`- **Issue Date:** ${formatLongDate(s.date, "—")}`);
  lines.push(`- **Valid Until:** ${formatLongDate(validUntilIso(s), "—")} (${clampInt(s.validityDays, 1, 365, 30)} days)`);
  lines.push(`- **Currency:** ${cur.code}`);
  lines.push("");

  // Parties
  const provider = s.provider || {};
  const client = s.client || {};
  lines.push("## Parties");
  lines.push("");
  lines.push(`**Provider — ${mdInline(providerName)}**  `);
  if (cleanText(provider.name) && cleanText(provider.company)) lines.push(`Contact: ${mdInline(provider.name)}  `);
  if (cleanText(provider.email)) lines.push(`Email: ${mdInline(provider.email)}  `);
  if (cleanText(provider.phone)) lines.push(`Phone: ${mdInline(provider.phone)}  `);
  if (cleanText(provider.website)) lines.push(`Web: ${mdInline(provider.website)}  `);
  if (cleanText(provider.address)) lines.push(`Address: ${mdInline(provider.address)}`);
  lines.push("");
  lines.push(`**Client — ${mdInline(clientName)}**  `);
  if (cleanText(client.name) && cleanText(client.company)) lines.push(`Contact: ${mdInline(client.name)}  `);
  if (cleanText(client.email)) lines.push(`Email: ${mdInline(client.email)}  `);
  if (cleanText(client.phone)) lines.push(`Phone: ${mdInline(client.phone)}  `);
  if (cleanText(client.address)) lines.push(`Address: ${mdInline(client.address)}`);
  lines.push("");

  // Narrative
  if (mode.id !== "contract") {
    const blocks = [
      ["problem", "Overview & The Challenge"],
      ["objectives", "Objectives & Success Criteria"],
      ["approach", "Our Approach"],
      ["timeline", "Timeline Summary"],
    ];
    for (const [key, title] of blocks) {
      const text = cleanText(s.narrative?.[key]);
      if (!text) continue;
      lines.push(`## ${title}`);
      lines.push("");
      lines.push(mdRich(text));
      lines.push("");
    }
  }

  // Packages
  const tiers = Array.isArray(s.tiers) ? s.tiers : [];
  if (mode.id !== "contract") {
    if (tiers.length) {
      lines.push("## Investment Packages");
      lines.push("");
      lines.push("| Package | Investment | Timeline | Status |");
      lines.push("| --- | ---: | --- | --- |");
      for (const tier of tiers) {
        const selected = tier.id === s.selectedTierId;
        const flags = [selected ? "Selected" : "Optional", tier.recommended ? "Recommended" : ""].filter(Boolean).join(" · ");
        const name = mdCell(cleanText(tier.name) || "Unnamed package");
        const price = formatMinor(toMinorUnits(tier.price), cur.code);
        lines.push(`| ${selected ? `**${name}**` : name} | ${selected ? `**${price}**` : price} | ${mdCell(cleanText(tier.timeline) || "TBD")} | ${flags} |`);
      }
      lines.push("");
      for (const tier of tiers) {
        const selected = tier.id === s.selectedTierId;
        lines.push(`### ${mdInline(cleanText(tier.name) || "Unnamed package")}`);
        lines.push("");
        const meta = [`**${formatMinor(toMinorUnits(tier.price), cur.code)}**`, mdInline(cleanText(tier.timeline) || "Timeline TBD")];
        if (selected) meta.push("*Selected package*");
        if (tier.recommended) meta.push("*Recommended*");
        lines.push(meta.join(" · "));
        lines.push("");
        const deliverables = parseDeliverables(tier.deliverables);
        if (deliverables.length) {
          for (const d of deliverables) lines.push(`- ${mdInline(d)}`);
        } else {
          lines.push("- Deliverables to be confirmed.");
        }
        lines.push("");
      }
    }
  } else {
    lines.push("## Scope of Deliverables");
    lines.push("");
    if (t.selectedTier) {
      lines.push(`### ${mdInline(cleanText(t.selectedTier.name) || "Selected package")}`);
      lines.push("");
      lines.push(`**${t.fmt.tier}** · ${mdInline(cleanText(t.selectedTier.timeline) || "Timeline TBD")}`);
      lines.push("");
      const deliverables = parseDeliverables(t.selectedTier.deliverables);
      if (deliverables.length) for (const d of deliverables) lines.push(`- ${mdInline(d)}`);
      else lines.push("- Deliverables to be confirmed.");
    } else {
      lines.push("> **Warning:** No package tier is selected.");
    }
    lines.push("");
  }

  // Add-ons
  if (t.selectedAddons.length) {
    lines.push("## Optional Add-ons Included");
    lines.push("");
    lines.push("| Add-on | Price |");
    lines.push("| --- | ---: |");
    for (const a of t.selectedAddons) {
      lines.push(`| ${mdCell(cleanText(a.name) || "Add-on")} | ${formatMinor(toMinorUnits(a.price), cur.code)} |`);
    }
    lines.push("");
  }

  // Investment summary
  lines.push("## Investment Summary");
  lines.push("");
  lines.push("| Item | Amount |");
  lines.push("| --- | ---: |");
  lines.push(`| Selected package${t.selectedTier && cleanText(t.selectedTier.name) ? ` — ${mdCell(cleanText(t.selectedTier.name))}` : ""} | ${t.fmt.tier} |`);
  if (t.addonCount > 0) lines.push(`| Add-ons (${t.addonCount}) | ${t.fmt.addons} |`);
  lines.push(`| Subtotal | ${t.fmt.subtotal} |`);
  lines.push(`| ${mdCell(taxRowLabel(s, t))} | ${t.fmt.tax} |`);
  lines.push(`| **Total contract value** | **${t.fmt.total}** |`);
  lines.push(`| Deposit due now (${formatPctValue(t.depositPct)}) | ${t.fmt.deposit} |`);
  lines.push(`| Balance due (${formatPctValue(Math.max(0, 100 - t.depositPct))}) | ${t.fmt.balance} |`);
  lines.push("");

  // Payment schedule
  lines.push("## Payment Schedule");
  lines.push("");
  const milestones = Array.isArray(s.milestones) ? s.milestones : [];
  if (milestones.length) {
    lines.push("| # | Milestone | Due Trigger | Share | Amount |");
    lines.push("| ---: | --- | --- | ---: | ---: |");
    milestones.forEach((m, i) => {
      lines.push(
        `| ${i + 1} | ${mdCell(cleanText(m.label) || `Milestone ${i + 1}`)} | ${mdCell(cleanText(m.trigger) || "—")} | ${formatPctValue(scaledPctToNumber(parsePctScaled(m.pct)))} | ${t.fmt.milestones[i] || formatMinor(0, cur.code)} |`
      );
    });
  } else {
    lines.push("_No milestones have been defined._");
  }
  lines.push("");
  if (!t.milestoneValidation.valid) {
    lines.push(`> **Warning:** ${mdBlock(t.milestoneValidation.message)}`);
    lines.push("");
  }

  // Clauses
  const enabledClauses = (Array.isArray(s.clauses) ? s.clauses : []).filter(
    (c) => c && c.enabled && (cleanText(c.title) || cleanText(c.body))
  );
  if (enabledClauses.length) {
    lines.push("## Terms & Conditions");
    lines.push("");
    enabledClauses.forEach((c, i) => {
      lines.push(`### ${i + 1}. ${mdInline(cleanText(c.title) || "Clause")}`);
      lines.push("");
      lines.push(mdRich(renderClauseText(c.body, s)));
      lines.push("");
    });
  }

  // Signatures
  const sig = s.signature || {};
  const sp = sig.provider || {};
  const sc = sig.client || {};
  lines.push("## Acceptance & Signatures");
  lines.push("");
  lines.push("| | Provider | Client |");
  lines.push("| --- | --- | --- |");
  lines.push(`| Legal name | ${mdCell(cleanText(sp.name) || "—")} | ${mdCell(cleanText(sc.name) || "—")} |`);
  lines.push(`| Title | ${mdCell(cleanText(sp.title) || "—")} | ${mdCell(cleanText(sc.title) || "—")} |`);
  lines.push(`| Typed signature | ${mdCell(cleanText(sp.signature) || "—")} | ${mdCell(cleanText(sc.signature) || "—")} |`);
  lines.push(`| Date | ${formatLongDate(sp.date, "—")} | ${formatLongDate(sc.date, "—")} |`);
  lines.push("");
  lines.push(`${sig.accepted ? "- [x]" : "- [ ]"} Client accepts this ${mode.docKind.toLowerCase()} and agrees to the scope, fees, payment schedule, and terms stated in this document.`);
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push("**E-signature & legal notice:** Typed signatures record each party's intent to sign, but they are not cryptographic or qualified electronic signatures. This document was generated with ForgeDesk Proposal & Contract Studio as general information — it is not legal advice. Consult a qualified attorney before signing agreements of significant value.");
  lines.push("");
  lines.push(`_Generated with ForgeDesk Proposal & Contract Studio · Document No. ${mdInline(cleanText(s.docNumber) || "—")}_`);
  lines.push("");

  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Plain-text summary                                                  */
/* ------------------------------------------------------------------ */

export function buildSummary(state, totalsInput = null) {
  const s = state && typeof state === "object" ? state : {};
  const t = totalsInput || calculateTotals(s);
  const mode = getMode(s.mode);
  const provider = s.provider || {};
  const client = s.client || {};
  const providerName = providerDisplayName(s);
  const clientName = clientDisplayName(s);
  const lines = [];

  lines.push(`PROJECT SUMMARY — ${projectDisplayName(s)}`);
  lines.push(`Document: ${mode.docKind} · No. ${cleanText(s.docNumber) || "—"} · ${formatLongDate(s.date, "—")} · valid ${clampInt(s.validityDays, 1, 365, 30)} days (until ${formatLongDate(validUntilIso(s), "—")})`);
  lines.push(`Provider: ${providerName}${cleanText(provider.name) && cleanText(provider.company) ? ` (${cleanText(provider.name)})` : ""}`);
  lines.push(`Client: ${clientName}${cleanText(client.name) && cleanText(client.company) ? ` (${cleanText(client.name)})` : ""}`);
  lines.push(
    `Selected package: ${
      t.selectedTier
        ? `${cleanText(t.selectedTier.name) || "Unnamed package"} — ${t.fmt.tier} (${cleanText(t.selectedTier.timeline) || "timeline TBD"})`
        : "None selected"
    }`
  );
  if (t.selectedAddons.length) {
    lines.push(`Add-ons: ${t.selectedAddons.map((a) => `${cleanText(a.name) || "Add-on"} (${formatMinor(toMinorUnits(a.price), t.currency)})`).join(", ")}`);
  } else {
    lines.push("Add-ons: none selected");
  }
  lines.push(`Subtotal: ${t.fmt.subtotal}`);
  lines.push(`${taxRowLabel(s, t)}: ${t.fmt.tax}`);
  lines.push(`Total contract value: ${t.fmt.total}`);
  lines.push(`Deposit due now (${formatPctValue(t.depositPct)}): ${t.fmt.deposit}`);
  lines.push(`Balance due (${formatPctValue(Math.max(0, 100 - t.depositPct))}): ${t.fmt.balance}`);
  lines.push(`Currency: ${t.currency}`);
  lines.push("Payment schedule:");
  const milestones = Array.isArray(s.milestones) ? s.milestones : [];
  if (milestones.length) {
    milestones.forEach((m, i) => {
      lines.push(
        `  ${i + 1}. ${cleanText(m.label) || `Milestone ${i + 1}`} — ${formatPctValue(scaledPctToNumber(parsePctScaled(m.pct)))} (${t.fmt.milestones[i] || formatMinor(0, t.currency)})${cleanText(m.trigger) ? ` · ${cleanText(m.trigger)}` : ""}`
      );
    });
  } else {
    lines.push("  (no milestones defined)");
  }
  const gate = canExport(s, t);
  lines.push(`Milestone check: ${t.milestoneValidation.valid ? "PASS — totals exactly 100%" : `FAIL — ${t.milestoneValidation.message}`}`);
  lines.push(`Signature status: ${s.signature?.accepted ? "Client acceptance checkbox confirmed" : "Awaiting client acceptance"}`);
  lines.push(`Export status: ${gate.ok ? "Ready to export" : `Blocked — ${gate.blockers.length} blocking issue${gate.blockers.length === 1 ? "" : "s"}`}`);
  if (gate.warnings.length) {
    lines.push("Warnings:");
    gate.warnings.forEach((w) => lines.push(`  - ${w}`));
  }
  lines.push("Not legal advice — typed signatures record intent to sign and are not cryptographic or qualified electronic signatures.");
  return lines.join("\n");
}
