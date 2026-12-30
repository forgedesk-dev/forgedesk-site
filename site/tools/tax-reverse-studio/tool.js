// DOM controller for ForgeDesk GST, VAT & Sales Tax Reverse Studio.
// All calculation, validation, export and persistence math lives in ./calc.js.
import { initShell, createUndoStack } from "/assets/shell.js";
import { icon } from "/assets/icons.js";
import {
  CURRENCIES,
  PRESETS,
  PRESET_GROUPS,
  RATE_REFERENCE,
  MODES,
  ROUNDING_MODES,
  createDefaultState,
  normalizeState,
  stateToCalcInput,
  calculateTax,
  calculateInvoice,
  makeLineId,
  getPreset,
  parseDecimalToScaled,
  formatMinor,
  formatCompactMinor,
  formatRatePct,
  minorToDecimalString,
  escapeHtml,
  createHistoryEntry,
  pushHistoryEntry,
  normalizeHistory,
  buildTaxCsv,
  buildTaxJson,
  buildTaxCopyText,
  buildTaxPdfBytes,
} from "./calc.js";

const shell = initShell({ toolSlug: "tax-reverse-studio" });
document.getElementById("heroIcon").innerHTML = icon("receipt", "fd-icon-lg");

/* ------------------------------------------------------------------ */
/* Storage & state                                                     */
/* ------------------------------------------------------------------ */

const DRAFT_KEY = "forgedesk_tax_reverse_draft_v1";
const HISTORY_KEY = "forgedesk_tax_reverse_history_v1";

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

let storageWarned = false;
function warnStorage() {
  if (storageWarned) return;
  storageWarned = true;
  shell.showToast("Browser storage is unavailable — calculations still work, but drafts and history will not persist", "warn");
}

let state = normalizeState(readJson(DRAFT_KEY, null) || createDefaultState());
let history = normalizeHistory(readJson(HISTORY_KEY, []), 10);
let lastCalc = null;
let lastInvoice = null;

/* ------------------------------------------------------------------ */
/* Element references                                                  */
/* ------------------------------------------------------------------ */

const byId = (id) => document.getElementById(id);
const els = {
  undoLineBtn: byId("undoLineBtn"),
  redoLineBtn: byId("redoLineBtn"),
  saveTopBtn: byId("saveTopBtn"),
  resetBtn: byId("resetBtn"),
  modeTabs: byId("modeTabs"),
  modeIndicator: byId("modeIndicator"),
  modeHint: byId("modeHint"),
  modePanel: byId("modePanel"),
  presetSelect: byId("presetSelect"),
  currencySelect: byId("currencySelect"),
  rateInput: byId("rateInput"),
  cessField: byId("cessField"),
  cessInput: byId("cessInput"),
  splitField: byId("splitField"),
  splitToggle: byId("splitToggle"),
  splitLabel: byId("splitLabel"),
  amountLabel: byId("amountLabel"),
  currencySymbol: byId("currencySymbol"),
  currencySymbol2: byId("currencySymbol2"),
  amountInput: byId("amountInput"),
  qtyInput: byId("qtyInput"),
  discountType: byId("discountType"),
  discountValue: byId("discountValue"),
  additionalInput: byId("additionalInput"),
  roundingSelect: byId("roundingSelect"),
  errorBox: byId("errorBox"),
  formulaIcon: byId("formulaIcon"),
  formulaBody: byId("formulaBody"),
  stepsIcon: byId("stepsIcon"),
  stepsCountBadge: byId("stepsCountBadge"),
  breakdownBody: byId("breakdownBody"),
  resultTitleIcon: byId("resultTitleIcon"),
  rateBadge: byId("rateBadge"),
  heroTotalLabel: byId("heroTotalLabel"),
  heroTotalValue: byId("heroTotalValue"),
  heroTotalSub: byId("heroTotalSub"),
  statNet: byId("statNet"),
  statNetSub: byId("statNetSub"),
  statTax: byId("statTax"),
  statTaxSub: byId("statTaxSub"),
  statShare: byId("statShare"),
  statShareSub: byId("statShareSub"),
  chartCaption: byId("chartCaption"),
  chartWrap: byId("chartWrap"),
  copyBtn: byId("copyBtn"),
  pdfBtn: byId("pdfBtn"),
  printBtn: byId("printBtn"),
  csvBtn: byId("csvBtn"),
  jsonBtn: byId("jsonBtn"),
  invIcon: byId("invIcon"),
  invTotalBadge: byId("invTotalBadge"),
  undoLineBtn2: byId("undoLineBtn2"),
  redoLineBtn2: byId("redoLineBtn2"),
  clearLinesBtn: byId("clearLinesBtn"),
  addCalcLineBtn: byId("addCalcLineBtn"),
  addLineBtn: byId("addLineBtn"),
  linesList: byId("linesList"),
  invTaxable: byId("invTaxable"),
  invTax: byId("invTax"),
  invGross: byId("invGross"),
  invRateGroups: byId("invRateGroups"),
  histIcon: byId("histIcon"),
  historyCountBadge: byId("historyCountBadge"),
  saveHistoryBtn: byId("saveHistoryBtn"),
  clearHistoryBtn: byId("clearHistoryBtn"),
  historyList: byId("historyList"),
  refIcon: byId("refIcon"),
  refBody: byId("refBody"),
  disclaimerIcon: byId("disclaimerIcon"),
};

const tabButtons = [...els.modeTabs.querySelectorAll('[role="tab"]')];

/* ------------------------------------------------------------------ */
/* Static chrome                                                       */
/* ------------------------------------------------------------------ */

els.undoLineBtn.innerHTML = `${icon("undo", "fd-icon-sm")} Undo line`;
els.redoLineBtn.innerHTML = `${icon("redo", "fd-icon-sm")} Redo line`;
els.saveTopBtn.innerHTML = `${icon("layers", "fd-icon-sm")} Save`;
els.resetBtn.innerHTML = `${icon("refresh", "fd-icon-sm")} Reset`;
els.formulaIcon.innerHTML = icon("calculator", "fd-icon-sm");
els.stepsIcon.innerHTML = icon("layers", "fd-icon-sm");
els.resultTitleIcon.innerHTML = icon("receipt", "fd-icon-sm");
els.invIcon.innerHTML = icon("fileText", "fd-icon-sm");
els.histIcon.innerHTML = icon("clock", "fd-icon-sm");
els.refIcon.innerHTML = icon("table", "fd-icon-sm");
els.disclaimerIcon.innerHTML = icon("shield", "fd-icon-sm");
els.copyBtn.innerHTML = `${icon("copy", "fd-icon-sm")} Copy breakdown`;
els.pdfBtn.innerHTML = `${icon("download", "fd-icon-sm")} Download PDF`;
els.printBtn.innerHTML = `${icon("printer", "fd-icon-sm")} Print`;
els.csvBtn.innerHTML = `${icon("table", "fd-icon-sm")} Download CSV`;
els.jsonBtn.innerHTML = `${icon("braces", "fd-icon-sm")} Download JSON`;
els.addLineBtn.innerHTML = `${icon("plus", "fd-icon-sm")} Add line`;
els.addCalcLineBtn.innerHTML = `${icon("download", "fd-icon-sm")} Add calc as line`;
els.clearLinesBtn.innerHTML = `${icon("trash", "fd-icon-sm")} Clear`;
els.undoLineBtn2.innerHTML = icon("undo", "fd-icon-sm");
els.redoLineBtn2.innerHTML = icon("redo", "fd-icon-sm");
els.saveHistoryBtn.innerHTML = `${icon("layers", "fd-icon-sm")} Save current`;
els.clearHistoryBtn.innerHTML = `${icon("trash", "fd-icon-sm")} Clear`;

// Currency, preset & rounding selects
Object.values(CURRENCIES).forEach((cfg) => {
  const opt = document.createElement("option");
  opt.value = cfg.code;
  opt.textContent = cfg.label;
  els.currencySelect.appendChild(opt);
});

PRESET_GROUPS.forEach((group) => {
  const items = PRESETS.filter((p) => p.group === group);
  if (!items.length) return;
  const og = document.createElement("optgroup");
  og.label = group;
  items.forEach((p) => {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.label;
    og.appendChild(opt);
  });
  els.presetSelect.appendChild(og);
});

Object.values(ROUNDING_MODES).forEach((r) => {
  const opt = document.createElement("option");
  opt.value = r.id;
  opt.textContent = r.label;
  els.roundingSelect.appendChild(opt);
});

// Statutory rate reference table
els.refBody.innerHTML = RATE_REFERENCE.map(
  (row) => `<tr>
    <td><strong>${escapeHtml(row.jurisdiction)}</strong><div class="txr-ref-sub">${escapeHtml(row.currency)}</div></td>
    <td>${escapeHtml(row.tax)}</td>
    <td class="num"><strong>${escapeHtml(row.standardRate)}</strong></td>
    <td class="txr-ref-notes">${escapeHtml(row.note)}</td>
    <td class="num"><button type="button" class="fd-btn fd-btn-sm" data-apply-preset="${escapeHtml(row.presetId)}">Apply</button></td>
  </tr>`
).join("");

// Fallback related strip when the tool catalog entry is not present yet
const relSlot = document.getElementById("fd-related-slot");
if (relSlot && !relSlot.innerHTML.trim()) {
  const fallback = [
    {
      slug: "invoice-calculator",
      icon: "invoice",
      title: "Invoice Studio",
      tagline: "Drag-reorder line items, logo upload, saved profiles, compound GST/VAT, live A4 preview & real PDF binary export.",
    },
    {
      slug: "freelance-rate-calculator",
      icon: "calculator",
      title: "Rate & Quote Studio",
      tagline: "Model PTO, sick days, utilization, itemized expenses, 3-tier quotes, retainer break-even & SVG charts.",
    },
    {
      slug: "csv-converter",
      icon: "table",
      title: "CSV Studio",
      tagline: "Interactive sortable table, column stats, key-dedupe cleaner, row/column splitter, JSON/SQL/Markdown export.",
    },
  ];
  relSlot.innerHTML = `<h2 style="font-size:17px;letter-spacing:-0.02em;margin:0 0 12px">Related Utilities</h2>
    <div class="fd-related-grid">${fallback
      .map(
        (t) => `<a class="fd-related-card" href="/tools/${t.slug}/">
          <div class="fd-row" style="gap:8px">
            <span class="fd-tool-icon-tile" style="width:28px;height:28px;border-radius:7px">${icon(t.icon, "fd-icon-sm")}</span>
            <strong style="font-size:14px">${escapeHtml(t.title)}</strong>
          </div>
          <p>${escapeHtml(t.tagline)}</p>
        </a>`
      )
      .join("")}</div>`;
}

/* ------------------------------------------------------------------ */
/* Mode tabs                                                           */
/* ------------------------------------------------------------------ */

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function positionIndicator() {
  const active = tabButtons.find((b) => b.dataset.mode === state.mode) || tabButtons[0];
  if (!active) return;
  const cr = els.modeTabs.getBoundingClientRect();
  const tr = active.getBoundingClientRect();
  if (tr.width === 0) return;
  els.modeIndicator.style.width = `${tr.width}px`;
  els.modeIndicator.style.height = `${tr.height}px`;
  els.modeIndicator.style.transform = `translate3d(${(tr.left - cr.left - els.modeTabs.clientLeft).toFixed(2)}px, ${(
    tr.top -
    cr.top -
    els.modeTabs.clientTop
  ).toFixed(2)}px, 0)`;
}

function setModeVisuals() {
  tabButtons.forEach((b) => {
    const on = b.dataset.mode === state.mode;
    b.setAttribute("aria-selected", on ? "true" : "false");
    b.tabIndex = on ? 0 : -1;
    b.classList.toggle("is-active", on);
  });
  els.modePanel.setAttribute("aria-labelledby", `tab-${state.mode}`);
  els.modeHint.textContent = MODES[state.mode].hint;
}

function switchMode(mode, { focusTab = false } = {}) {
  if (!MODES[mode]) return;
  const changed = state.mode !== mode;
  state.mode = mode;
  setModeVisuals();
  if (focusTab) {
    const active = tabButtons.find((b) => b.dataset.mode === mode);
    if (active) active.focus();
  }
  syncModeUi();
  requestAnimationFrame(positionIndicator);
  if (changed) onCalcEdited();
}

els.modeTabs.addEventListener("click", (e) => {
  const tab = e.target instanceof Element ? e.target.closest('[role="tab"]') : null;
  if (!tab) return;
  switchMode(tab.dataset.mode);
});

els.modeTabs.addEventListener("keydown", (e) => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  const order = ["add", "remove", "reverse"];
  let idx = order.indexOf(state.mode);
  if (e.key === "ArrowLeft") idx = (idx - 1 + order.length) % order.length;
  else if (e.key === "ArrowRight") idx = (idx + 1) % order.length;
  else if (e.key === "Home") idx = 0;
  else if (e.key === "End") idx = order.length - 1;
  switchMode(order[idx], { focusTab: true });
});

/* ------------------------------------------------------------------ */
/* Input syncing                                                       */
/* ------------------------------------------------------------------ */

function updateCurrencySymbols() {
  const cfg = CURRENCIES[state.currency] || CURRENCIES.USD;
  const sym = cfg.symbol.trim();
  els.currencySymbol.textContent = sym;
  els.currencySymbol2.textContent = sym;
}

function updatePresetFieldVisibility() {
  const preset = getPreset(state.presetId);
  els.cessField.hidden = !preset.allowsCess;
  els.splitField.hidden = !preset.allowsSplit;
  const splitActive = preset.allowsSplit && (preset.custom ? Boolean(state.split) : Boolean(preset.split));
  els.splitToggle.checked = splitActive;
  els.splitToggle.disabled = !preset.allowsSplit || preset.id === "in_0";
  els.splitLabel.textContent = splitActive
    ? "CGST + SGST (50/50 split)"
    : preset.country === "IN"
      ? "IGST (single component)"
      : "Single tax component";
}

function syncModeUi() {
  const info = MODES[state.mode] || MODES.add;
  els.amountLabel.textContent = info.amountLabel;
  els.modeHint.textContent = info.hint;
  const isReverse = state.mode === "reverse";
  els.qtyInput.disabled = isReverse;
  els.discountType.disabled = isReverse;
  els.discountValue.disabled = isReverse || state.discountType === "none";
  els.discountValue.placeholder = state.discountType === "pct" ? "e.g. 10" : state.discountType === "flat" ? "e.g. 50.00" : "Not used";
}

function syncInputsFromState() {
  const preset = getPreset(state.presetId);
  if (!preset.allowsSplit) state.split = false;
  else if (!preset.custom) state.split = Boolean(preset.split);

  els.presetSelect.value = state.presetId;
  els.currencySelect.value = state.currency;
  els.rateInput.value = state.ratePct;
  els.cessInput.value = state.cessPct;
  els.amountInput.value = state.amount;
  els.qtyInput.value = state.qty;
  els.discountType.value = state.discountType;
  els.discountValue.value = state.discountValue;
  els.additionalInput.value = state.additional;
  els.roundingSelect.value = state.rounding;
  updateCurrencySymbols();
  updatePresetFieldVisibility();
  syncModeUi();
  setModeVisuals();
  requestAnimationFrame(positionIndicator);
}

function applyPresetSelection(presetId) {
  const preset = getPreset(presetId);
  if (preset.custom) {
    state.presetId = "custom";
  } else {
    state.presetId = preset.id;
    state.ratePct = String(preset.ratePct);
    state.currency = preset.currency;
    state.split = Boolean(preset.split);
    state.cessPct = "0";
  }
  syncInputsFromState();
  onCalcEdited();
}

els.presetSelect.addEventListener("change", () => {
  applyPresetSelection(els.presetSelect.value);
  const preset = getPreset(state.presetId);
  shell.showToast(preset.custom ? "Custom preset selected — set any rate, split and cess" : `Applied preset: ${preset.shortLabel}`, "info");
});

els.currencySelect.addEventListener("change", () => {
  state.currency = els.currencySelect.value;
  updateCurrencySymbols();
  onCalcEdited();
});

els.rateInput.addEventListener("input", () => {
  state.ratePct = els.rateInput.value;
  const preset = getPreset(state.presetId);
  if (!preset.custom) {
    const parsed = parseDecimalToScaled(els.rateInput.value, 4);
    if (parsed !== null && Number(parsed) / 10000 !== preset.ratePct) {
      state.presetId = "custom";
      els.presetSelect.value = "custom";
      updatePresetFieldVisibility();
    }
  }
  onCalcEdited();
});

els.cessInput.addEventListener("input", () => {
  state.cessPct = els.cessInput.value;
  onCalcEdited();
});

els.splitToggle.addEventListener("change", () => {
  const preset = getPreset(state.presetId);
  const checked = els.splitToggle.checked;
  if (!preset.custom && preset.allowsSplit) {
    const variant = getPreset(`in_${preset.ratePct}_${checked ? "cgst" : "igst"}`);
    if (variant && !variant.custom) {
      state.presetId = variant.id;
      state.split = Boolean(variant.split);
      els.presetSelect.value = variant.id;
    }
  } else {
    state.split = checked;
  }
  updatePresetFieldVisibility();
  onCalcEdited();
});

els.amountInput.addEventListener("input", () => {
  state.amount = els.amountInput.value;
  onCalcEdited();
});

els.qtyInput.addEventListener("input", () => {
  state.qty = els.qtyInput.value;
  onCalcEdited();
});

els.discountType.addEventListener("change", () => {
  state.discountType = els.discountType.value;
  syncModeUi();
  onCalcEdited();
});

els.discountValue.addEventListener("input", () => {
  state.discountValue = els.discountValue.value;
  onCalcEdited();
});

els.additionalInput.addEventListener("input", () => {
  state.additional = els.additionalInput.value;
  onCalcEdited();
});

els.roundingSelect.addEventListener("change", () => {
  state.rounding = els.roundingSelect.value;
  onCalcEdited();
});

/* ------------------------------------------------------------------ */
/* Rendering: calculator, chart, breakdown, formula                    */
/* ------------------------------------------------------------------ */

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
  } catch {
    warnStorage();
  }
}

function onCalcEdited() {
  recompute();
  saveDraft();
}

function rateBadgeText(calc) {
  const parts = calc.split
    ? [`CGST ${formatRatePct(calc.ratePct / 2)}% + SGST ${formatRatePct(calc.ratePct / 2)}%`]
    : [`${calc.taxName} ${formatRatePct(calc.ratePct)}%`];
  if (calc.cessPct > 0) parts.push(`Cess ${formatRatePct(calc.cessPct)}%`);
  return parts.join(" + ");
}

function buildSegments(calc) {
  const segs = [
    { key: "net", name: "Net", sub: "taxable", value: calc.netMinor, color: "var(--txr-net)", opacity: 1 },
  ];
  calc.components.forEach((c) => {
    segs.push({
      key: c.key,
      name: c.name,
      sub: `${formatRatePct(c.ratePct)}%`,
      value: c.amountMinor,
      color: c.key === "cess" ? "var(--txr-cess)" : "var(--txr-tax)",
      opacity: c.key === "sgst" ? 0.55 : 1,
    });
  });
  if (calc.additionalMinor > 0) {
    segs.push({
      key: "additional",
      name: "Additional charges",
      sub: "post-tax",
      value: calc.additionalMinor,
      color: "var(--txr-add)",
      opacity: 0.7,
    });
  }
  return segs;
}

function buildDonutSvg(segments, totalMinor, currency) {
  const CX = 100;
  const CY = 100;
  const R = 70;
  const SW = 22;
  const C = 2 * Math.PI * R;
  const visible = segments.filter((s) => s.value > 0);
  let body = `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--surface-hover)" stroke-width="${SW}" />`;
  let offset = 0;
  visible.forEach((seg) => {
    const frac = totalMinor > 0 ? seg.value / totalMinor : 0;
    const rawLen = frac * C;
    const gap = visible.length > 1 ? Math.min(2.4, rawLen * 0.25) : 0;
    const len = Math.max(0.4, rawLen - gap);
    body += `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${seg.color}" stroke-opacity="${seg.opacity}" stroke-width="${SW}" stroke-dasharray="${len.toFixed(
      2
    )} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${CX} ${CY})"><title>${escapeHtml(
      seg.name
    )}: ${escapeHtml(formatMinor(seg.value, currency))}</title></circle>`;
    offset += rawLen;
  });
  const center = formatCompactMinor(totalMinor > 0 ? totalMinor : 0, currency);
  const size = center.length > 11 ? 13 : center.length > 9 ? 15 : center.length > 7 ? 17 : 20;
  return `<svg class="txr-donut" viewBox="0 0 200 200" role="img" aria-label="Donut chart comparing net amount, tax components and additional charges">
    ${body}
    <text x="100" y="97" text-anchor="middle" class="txr-donut-num" style="font-size:${size}px">${escapeHtml(center)}</text>
    <text x="100" y="116" text-anchor="middle" class="txr-donut-cap">GROSS</text>
  </svg>`;
}

function buildStackBarSvg(segments, totalMinor, currency) {
  const W = 400;
  const H = 20;
  const visible = segments.filter((s) => s.value > 0);
  let x = 0;
  let body = "";
  if (!visible.length || totalMinor <= 0) {
    body = `<rect x="0" y="0" width="${W}" height="${H}" rx="3" fill="var(--surface-hover)"></rect>`;
  } else {
    const gap = visible.length > 1 ? 2 : 0;
    const usable = W - gap * (visible.length - 1);
    visible.forEach((seg) => {
      const w = (seg.value / totalMinor) * usable;
      body += `<rect x="${x.toFixed(2)}" y="0" width="${Math.max(0.6, w).toFixed(2)}" height="${H}" rx="3" fill="${seg.color}" fill-opacity="${seg.opacity}"><title>${escapeHtml(
        seg.name
      )}: ${escapeHtml(formatMinor(seg.value, currency))}</title></rect>`;
      x += w + gap;
    });
  }
  return `<svg class="txr-stack-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Stacked bar showing net versus tax components">${body}</svg>`;
}

function renderChart(calc, ok) {
  if (!ok) {
    els.chartCaption.textContent = "Awaiting inputs";
    els.chartWrap.innerHTML = `<div class="txr-chart-empty">Enter valid values to render the net vs tax composition chart.</div>`;
    return;
  }
  els.chartCaption.textContent = "Live SVG";
  const currency = calc.currency;
  const total = calc.grossMinor;
  const segments = buildSegments(calc);
  const legend = segments
    .map((seg) => {
      const share = total > 0 ? (seg.value / total) * 100 : 0;
      return `<div class="txr-legend-row">
        <span class="txr-legend-dot" style="background:${seg.color};opacity:${seg.opacity}"></span>
        <span class="txr-legend-name">${escapeHtml(seg.name)} <small>${escapeHtml(seg.sub)}</small></span>
        <span class="txr-legend-val">${escapeHtml(formatMinor(seg.value, currency))}<small>${share.toFixed(1)}%</small></span>
      </div>`;
    })
    .join("");
  els.chartWrap.innerHTML = `<div class="txr-chart-flex">
      ${buildDonutSvg(segments, total, currency)}
      <div class="txr-legend">${legend}</div>
    </div>
    <div class="txr-stack-wrap">
      ${buildStackBarSvg(segments, total, currency)}
      <div class="txr-stack-caption">Stacked bar · share of gross total</div>
    </div>`;
}

function setExportEnabled(enabled) {
  [els.copyBtn, els.pdfBtn, els.csvBtn, els.jsonBtn].forEach((b) => {
    b.disabled = !enabled;
  });
}

function renderError(calc) {
  if (calc.ok) {
    els.errorBox.hidden = true;
    els.errorBox.innerHTML = "";
    return;
  }
  els.errorBox.hidden = false;
  els.errorBox.innerHTML = `${icon("alert", "fd-icon-sm")}<div><strong>Check your inputs</strong><ul>${calc.errors
    .map((msg) => `<li>${escapeHtml(msg)}</li>`)
    .join("")}</ul></div>`;
}

function renderResult(calc) {
  const ok = calc.ok;
  const cur = calc.currency;
  setExportEnabled(ok);
  if (!ok) {
    els.rateBadge.textContent = "Check inputs";
    els.rateBadge.className = "fd-badge fd-badge-danger tabular";
    els.heroTotalLabel.textContent = (MODES[state.mode] || MODES.add).heroLabel;
    els.heroTotalValue.textContent = "—";
    els.heroTotalSub.textContent = "Fix the highlighted inputs to see results";
    els.statNet.textContent = "—";
    els.statTax.textContent = "—";
    els.statShare.textContent = "—";
    els.statNetSub.textContent = "excl. tax";
    els.statTaxSub.textContent = "incl. cess";
    els.statShareSub.textContent = "of gross total";
    renderChart(calc, false);
    return;
  }
  els.rateBadge.textContent = rateBadgeText(calc);
  els.rateBadge.className = "fd-badge fd-badge-accent tabular";
  els.heroTotalLabel.textContent = calc.heroLabel;
  els.heroTotalValue.textContent = formatMinor(calc.grossMinor, cur);
  els.heroTotalSub.textContent = `Net ${formatMinor(calc.netMinor, cur)} + Tax ${formatMinor(calc.taxMinor, cur)}${
    calc.additionalMinor > 0 ? ` + Charges ${formatMinor(calc.additionalMinor, cur)}` : ""
  }`;
  els.statNet.textContent = formatMinor(calc.netMinor, cur);
  els.statNetSub.textContent = "excl. tax";
  els.statTax.textContent = formatMinor(calc.taxMinor, cur);
  els.statTaxSub.textContent = calc.netMinor > 0 ? `${calc.effectiveTaxRatePct.toFixed(2)}% of net` : "incl. cess";
  els.statShare.textContent = `${calc.taxSharePct.toFixed(1)}%`;
  els.statShareSub.textContent = "of gross total";
  renderChart(calc, true);
}

function renderBreakdown(calc) {
  if (!calc.ok) {
    els.stepsCountBadge.textContent = "0 steps";
    els.breakdownBody.innerHTML = `<div class="txr-empty">Enter valid calculator values to see the numbered steps, formula working, and exact component split.</div>`;
    return;
  }
  const cur = calc.currency;
  els.stepsCountBadge.textContent = `${calc.steps.length} step${calc.steps.length === 1 ? "" : "s"}`;
  const rows = calc.steps
    .map((s, i) => {
      const neg = s.amountMinor < 0;
      const amt = neg ? `-${formatMinor(-s.amountMinor, cur)}` : formatMinor(s.amountMinor, cur);
      return `<tr class="txr-step-row${s.kind === "total" ? " is-total" : ""}">
        <td class="txr-step-idx">${i + 1}</td>
        <td><div class="txr-step-label">${escapeHtml(s.label)}</div><div class="txr-step-detail">${escapeHtml(s.detail)}</div></td>
        <td class="txr-step-amt${neg ? " is-neg" : ""}">${escapeHtml(amt)}</td>
      </tr>`;
    })
    .join("");
  const chips = calc.components
    .map((c) => {
      const color = c.key === "cess" ? "var(--txr-cess)" : "var(--txr-tax)";
      const opacity = c.key === "sgst" ? "0.55" : "1";
      return `<span class="txr-chip"><i style="background:${color};opacity:${opacity}"></i>${escapeHtml(c.name)} ${escapeHtml(
        formatRatePct(c.ratePct)
      )}% · <strong>${escapeHtml(formatMinor(c.amountMinor, cur))}</strong></span>`;
    })
    .join("");
  const compSum = calc.components.reduce((sum, c) => sum + c.amountMinor, 0);
  const sumOk = compSum === calc.taxMinor;
  els.breakdownBody.innerHTML = `<div class="fd-table-wrap">
      <table class="txr-steps" aria-label="Step-by-step tax calculation">
        <thead><tr><th scope="col">#</th><th scope="col">Step &amp; working</th><th scope="col" class="num">Amount</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div class="txr-split-bar">
      ${chips}
      <span class="txr-sum-check">${icon("check", "fd-icon-sm")} ${sumOk ? "Components sum exactly to total tax" : "Component check unavailable"}</span>
    </div>`;
}

function renderFormula(calc) {
  if (!calc.ok) {
    els.formulaBody.innerHTML = `<div class="txr-formula-empty">Enter valid inputs to see the formula with live numbers.</div>`;
    return;
  }
  els.formulaBody.innerHTML = calc.formula.lines
    .map(
      (l) =>
        `<div class="txr-formula-row"><span class="txr-formula-key">${escapeHtml(l.label)}</span><span class="txr-formula-val">${escapeHtml(
          l.text
        )}</span></div>`
    )
    .join("");
}

function recompute() {
  const calc = calculateTax(stateToCalcInput(state));
  lastCalc = calc;
  renderError(calc);
  renderResult(calc);
  renderBreakdown(calc);
  renderFormula(calc);
  updateInvoice();
}

/* ------------------------------------------------------------------ */
/* Multi-line invoice builder                                          */
/* ------------------------------------------------------------------ */

const linesUndo = createUndoStack(state.lines, 50);
let linesUndoTimer = null;

function syncLineUndoButtons() {
  const canUndo = linesUndo.canUndo();
  const canRedo = linesUndo.canRedo();
  [els.undoLineBtn, els.undoLineBtn2].forEach((b) => {
    if (b) b.disabled = !canUndo;
  });
  [els.redoLineBtn, els.redoLineBtn2].forEach((b) => {
    if (b) b.disabled = !canRedo;
  });
}

function snapshotLinesNow() {
  clearTimeout(linesUndoTimer);
  linesUndo.push(state.lines);
  syncLineUndoButtons();
}

function snapshotLinesDebounced() {
  clearTimeout(linesUndoTimer);
  linesUndoTimer = setTimeout(() => {
    linesUndo.push(state.lines);
    syncLineUndoButtons();
  }, 450);
}

function undoLines() {
  clearTimeout(linesUndoTimer);
  const prev = linesUndo.undo();
  if (!prev) {
    shell.showToast("Nothing to undo", "info");
    return;
  }
  state.lines = prev;
  renderInvoiceRows();
  updateInvoice();
  saveDraft();
  syncLineUndoButtons();
  shell.showToast("Undid invoice line change", "info");
}

function redoLines() {
  clearTimeout(linesUndoTimer);
  const next = linesUndo.redo();
  if (!next) {
    shell.showToast("Nothing to redo", "info");
    return;
  }
  state.lines = next;
  renderInvoiceRows();
  updateInvoice();
  saveDraft();
  syncLineUndoButtons();
  shell.showToast("Redid invoice line change", "info");
}

function lineRowHtml(line, idx) {
  const n = idx + 1;
  return `<div class="txr-line" data-line-id="${escapeHtml(line.id)}">
    <div class="txr-lf txr-lf-desc">
      <span class="txr-lf-label">Description</span>
      <input class="fd-input" type="text" data-field="description" maxlength="160" value="${escapeHtml(line.description)}" placeholder="Item or service description" aria-label="Line ${n} description" autocomplete="off" />
    </div>
    <div class="txr-lf">
      <span class="txr-lf-label">Qty</span>
      <input class="fd-input tabular" type="text" inputmode="decimal" data-field="qty" value="${escapeHtml(line.qty)}" aria-label="Line ${n} quantity" autocomplete="off" />
    </div>
    <div class="txr-lf">
      <span class="txr-lf-label">Unit price</span>
      <input class="fd-input tabular" type="text" inputmode="decimal" data-field="unitPrice" value="${escapeHtml(line.unitPrice)}" aria-label="Line ${n} unit price" autocomplete="off" />
    </div>
    <div class="txr-lf">
      <span class="txr-lf-label">Tax %</span>
      <input class="fd-input tabular" type="text" inputmode="decimal" data-field="ratePct" value="${escapeHtml(line.ratePct)}" aria-label="Line ${n} tax rate percent" autocomplete="off" />
    </div>
    <div class="txr-lf">
      <span class="txr-lf-label">Price mode</span>
      <select class="fd-select" data-field="priceMode" aria-label="Line ${n} price mode">
        <option value="exclusive"${line.priceMode === "exclusive" ? " selected" : ""}>Excl. tax</option>
        <option value="inclusive"${line.priceMode === "inclusive" ? " selected" : ""}>Incl. tax</option>
      </select>
    </div>
    <div class="txr-line-out" data-line-out>
      <span>Net <b data-out="net">—</b></span>
      <span>Tax <b data-out="tax">—</b></span>
      <span>Gross <b data-out="gross">—</b></span>
    </div>
    <button type="button" class="txr-line-remove" data-action="remove-line" aria-label="Remove line ${n}" title="Remove line">${icon("x", "fd-icon-sm")}</button>
    <div class="txr-line-err" data-line-err hidden></div>
  </div>`;
}

function renderInvoiceRows() {
  if (!state.lines.length) {
    els.linesList.innerHTML = `<div class="txr-empty">No invoice lines yet. Choose <strong>Add line</strong> to build a multi-rate receipt, or import the current calculator result with <strong>Add calc as line</strong>.</div>`;
    return;
  }
  els.linesList.innerHTML = state.lines.map((line, idx) => lineRowHtml(line, idx)).join("");
}

function updateInvoice() {
  const inv = calculateInvoice(state.lines, { rounding: state.rounding });
  lastInvoice = inv;
  const cur = state.currency;
  const rowEls = [...els.linesList.querySelectorAll(".txr-line")];
  rowEls.forEach((row, idx) => {
    const res = inv.lines[idx];
    if (!res) return;
    row.classList.toggle("has-error", !res.valid);
    const netEl = row.querySelector('[data-out="net"]');
    const taxEl = row.querySelector('[data-out="tax"]');
    const grossEl = row.querySelector('[data-out="gross"]');
    const errEl = row.querySelector("[data-line-err]");
    if (res.valid) {
      if (netEl) netEl.textContent = formatMinor(res.netMinor, cur);
      if (taxEl) taxEl.textContent = formatMinor(res.taxMinor, cur);
      if (grossEl) grossEl.textContent = formatMinor(res.grossMinor, cur);
      if (errEl) {
        errEl.hidden = true;
        errEl.textContent = "";
      }
    } else {
      if (netEl) netEl.textContent = "—";
      if (taxEl) taxEl.textContent = "—";
      if (grossEl) grossEl.textContent = "—";
      if (errEl) {
        errEl.hidden = false;
        errEl.textContent = res.error;
      }
    }
  });
  els.invTaxable.textContent = formatMinor(inv.totals.taxableMinor, cur);
  els.invTax.textContent = formatMinor(inv.totals.taxMinor, cur);
  els.invGross.textContent = formatMinor(inv.totals.grossMinor, cur);
  els.invTotalBadge.textContent = formatMinor(inv.totals.grossMinor, cur);
  els.invTotalBadge.className = `fd-badge tabular ${inv.hasErrors ? "fd-badge-danger" : "fd-badge-accent"}`;
  els.invRateGroups.innerHTML = inv.rateGroups
    .map(
      (g) =>
        `<span class="txr-rate-chip"><strong>${escapeHtml(formatRatePct(g.ratePct))}%</strong> ${g.count} line${
          g.count === 1 ? "" : "s"
        } · Taxable ${escapeHtml(formatMinor(g.netMinor, cur))} · Tax ${escapeHtml(formatMinor(g.taxMinor, cur))}</span>`
    )
    .join("");
  els.clearLinesBtn.disabled = state.lines.length === 0;
}

function addLine() {
  if (state.lines.length >= 60) {
    shell.showToast("Maximum of 60 invoice lines reached", "warn");
    return;
  }
  const preset = getPreset(state.presetId);
  const rate = parseDecimalToScaled(state.ratePct, 4) !== null ? state.ratePct : String(preset.ratePct ?? 0);
  state.lines.push({
    id: makeLineId(),
    description: `Item ${state.lines.length + 1}`,
    qty: "1",
    unitPrice: "0",
    ratePct: rate,
    priceMode: state.mode === "remove" ? "inclusive" : "exclusive",
  });
  snapshotLinesNow();
  renderInvoiceRows();
  updateInvoice();
  saveDraft();
  const rows = [...els.linesList.querySelectorAll(".txr-line")];
  const lastRow = rows[rows.length - 1];
  const desc = lastRow ? lastRow.querySelector('[data-field="description"]') : null;
  if (desc) {
    desc.focus();
    desc.select();
  }
  shell.showToast("Invoice line added", "ok");
}

function addCalcAsLine() {
  if (!lastCalc || !lastCalc.ok) {
    shell.showToast("Fix calculator inputs before adding a line", "err");
    return;
  }
  if (state.lines.length >= 60) {
    shell.showToast("Maximum of 60 invoice lines reached", "warn");
    return;
  }
  state.lines.push({
    id: makeLineId(),
    description: `Imported: ${lastCalc.presetShort}`,
    qty: "1",
    unitPrice: minorToDecimalString(lastCalc.netMinor),
    ratePct: formatRatePct(lastCalc.ratePct),
    priceMode: "exclusive",
  });
  snapshotLinesNow();
  renderInvoiceRows();
  updateInvoice();
  saveDraft();
  shell.showToast(
    lastCalc.cessPct > 0
      ? "Added net amount at base rate — cess applies in the calculator only"
      : "Calculator net amount added as an invoice line",
    lastCalc.cessPct > 0 ? "info" : "ok"
  );
}

function clearLines() {
  if (!state.lines.length) return;
  const prev = JSON.parse(JSON.stringify(state.lines));
  const count = prev.length;
  state.lines = [];
  snapshotLinesNow();
  renderInvoiceRows();
  updateInvoice();
  saveDraft();
  shell.showToast(`Cleared ${count} invoice line${count === 1 ? "" : "s"}`, "info", {
    actionLabel: "Undo",
    onAction: () => {
      state.lines = prev;
      snapshotLinesNow();
      renderInvoiceRows();
      updateInvoice();
      saveDraft();
      shell.showToast("Invoice lines restored", "ok");
    },
  });
}

els.linesList.addEventListener("input", (e) => {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  const field = target.dataset ? target.dataset.field : "";
  if (!field) return;
  const row = target.closest(".txr-line");
  const rows = [...els.linesList.querySelectorAll(".txr-line")];
  const idx = rows.indexOf(row);
  if (idx < 0 || !state.lines[idx]) return;
  state.lines[idx][field] = target.value;
  updateInvoice();
  saveDraft();
  if (field !== "priceMode") snapshotLinesDebounced();
});

els.linesList.addEventListener("change", (e) => {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.dataset && target.dataset.field === "priceMode") {
    const row = target.closest(".txr-line");
    const rows = [...els.linesList.querySelectorAll(".txr-line")];
    const idx = rows.indexOf(row);
    if (idx >= 0 && state.lines[idx]) state.lines[idx].priceMode = target.value;
    updateInvoice();
    saveDraft();
    snapshotLinesNow();
  }
});

els.linesList.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const target = e.target;
  if (!(target instanceof HTMLElement) || !target.dataset || !target.dataset.field) return;
  e.preventDefault();
  addLine();
});

els.linesList.addEventListener("click", (e) => {
  const btn = e.target instanceof Element ? e.target.closest('[data-action="remove-line"]') : null;
  if (!btn) return;
  const row = btn.closest(".txr-line");
  const rows = [...els.linesList.querySelectorAll(".txr-line")];
  const idx = rows.indexOf(row);
  if (idx < 0 || !state.lines[idx]) return;
  state.lines.splice(idx, 1);
  snapshotLinesNow();
  renderInvoiceRows();
  updateInvoice();
  saveDraft();
  shell.showToast("Invoice line removed", "info", { actionLabel: "Undo", onAction: undoLines });
});

els.addLineBtn.addEventListener("click", addLine);
els.addCalcLineBtn.addEventListener("click", addCalcAsLine);
els.clearLinesBtn.addEventListener("click", clearLines);
[els.undoLineBtn, els.undoLineBtn2].forEach((b) => b.addEventListener("click", undoLines));
[els.redoLineBtn, els.redoLineBtn2].forEach((b) => b.addEventListener("click", redoLines));

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

function formatWhen(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "Unknown time";
  try {
    return d.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

function writeHistory(next) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    return true;
  } catch {
    warnStorage();
    return false;
  }
}

function renderHistory() {
  els.historyCountBadge.textContent = String(history.length);
  els.clearHistoryBtn.disabled = history.length === 0;
  if (!history.length) {
    els.historyList.innerHTML = `<div class="txr-empty">No saved calculations yet. Configure a calculation and choose <strong>Save current</strong> — the last 10 entries stay in this browser only.</div>`;
    return;
  }
  els.historyList.innerHTML = history
    .map(
      (h, i) => `<div class="txr-hist-item">
        <div class="txr-hist-main">
          <div class="txr-hist-title">${escapeHtml(h.title)}</div>
          <div class="txr-hist-sub">${escapeHtml(h.summary)} · ${escapeHtml(formatWhen(h.savedAt))}</div>
        </div>
        <div class="txr-hist-actions">
          <button type="button" class="fd-btn fd-btn-sm" data-hist-action="restore" data-hist-idx="${i}" aria-label="Restore saved calculation ${i + 1}">${icon(
            "rotateCw",
            "fd-icon-sm"
          )} Restore</button>
          <button type="button" class="fd-btn fd-btn-sm" data-hist-action="delete" data-hist-idx="${i}" aria-label="Delete saved calculation ${
        i + 1
      }" title="Delete entry">${icon("trash", "fd-icon-sm")}</button>
        </div>
      </div>`
    )
    .join("");
}

function saveHistory() {
  if (!lastCalc || !lastCalc.ok) {
    shell.showToast("Fix validation errors before saving to history", "err");
    return;
  }
  const entry = createHistoryEntry(state, lastCalc);
  const next = pushHistoryEntry(history, entry, 10);
  if (writeHistory(next)) {
    history = next;
    renderHistory();
    shell.showToast("Calculation saved to history", "ok");
  } else {
    shell.showToast("Could not write history — browser storage is unavailable", "err");
  }
}

function restoreHistoryEntry(entry) {
  state = normalizeState({ ...state, ...entry.state, lines: state.lines });
  syncInputsFromState();
  renderInvoiceRows();
  recompute();
  saveDraft();
  syncLineUndoButtons();
  shell.showToast("Restored saved calculation", "ok");
  const panel = document.getElementById("calculatorPanel");
  if (panel && typeof panel.scrollIntoView === "function") {
    panel.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }
}

els.saveHistoryBtn.addEventListener("click", saveHistory);
els.saveTopBtn.addEventListener("click", saveHistory);

els.historyList.addEventListener("click", (e) => {
  const btn = e.target instanceof Element ? e.target.closest("[data-hist-action]") : null;
  if (!btn) return;
  const idx = Number(btn.dataset.histIdx);
  const entry = history[idx];
  if (!entry) return;
  if (btn.dataset.histAction === "restore") {
    restoreHistoryEntry(entry);
  } else if (btn.dataset.histAction === "delete") {
    const next = history.filter((_, i) => i !== idx);
    history = next;
    writeHistory(next);
    renderHistory();
    shell.showToast("Removed from history", "info");
  }
});

els.clearHistoryBtn.addEventListener("click", () => {
  if (!history.length) return;
  const prev = history.slice();
  history = [];
  writeHistory(history);
  renderHistory();
  shell.showToast("History cleared", "info", {
    actionLabel: "Undo",
    onAction: () => {
      history = prev;
      writeHistory(history);
      renderHistory();
      shell.showToast("History restored", "ok");
    },
  });
});

/* ------------------------------------------------------------------ */
/* Rate reference, reset, exports                                      */
/* ------------------------------------------------------------------ */

els.refBody.addEventListener("click", (e) => {
  const btn = e.target instanceof Element ? e.target.closest("[data-apply-preset]") : null;
  if (!btn) return;
  const id = btn.dataset.applyPreset;
  applyPresetSelection(id);
  const preset = getPreset(id);
  shell.showToast(preset.custom ? "Custom preset selected — enter your local combined rate" : `Applied preset: ${preset.shortLabel}`, "ok");
  const panel = document.getElementById("calculatorPanel");
  if (panel && typeof panel.scrollIntoView === "function") {
    panel.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }
});

function resetWorkspace() {
  const prev = JSON.parse(JSON.stringify(state));
  state = createDefaultState();
  syncInputsFromState();
  snapshotLinesNow();
  renderInvoiceRows();
  recompute();
  saveDraft();
  shell.showToast("Reset calculator and invoice lines to defaults", "info", {
    actionLabel: "Undo",
    onAction: () => {
      state = prev;
      syncInputsFromState();
      snapshotLinesNow();
      renderInvoiceRows();
      recompute();
      saveDraft();
      shell.showToast("Restored previous workspace", "ok");
    },
  });
}

els.resetBtn.addEventListener("click", resetWorkspace);

function currentInvoice() {
  return calculateInvoice(state.lines, { rounding: state.rounding });
}

function ensureValidForExport() {
  if (!lastCalc || !lastCalc.ok) {
    shell.showToast("Fix validation errors before exporting", "err");
    return false;
  }
  return true;
}

function exportBaseName() {
  return `tax-reverse-${state.mode}-${new Date().toISOString().slice(0, 10)}`;
}

els.copyBtn.addEventListener("click", () => {
  if (!ensureValidForExport()) return;
  shell.copyText(buildTaxCopyText(state, lastCalc, currentInvoice()), "Breakdown copied to clipboard");
});

els.csvBtn.addEventListener("click", () => {
  if (!ensureValidForExport()) return;
  shell.downloadFile(`${exportBaseName()}.csv`, buildTaxCsv(state, lastCalc, currentInvoice()), "text/csv;charset=utf-8");
});

els.jsonBtn.addEventListener("click", () => {
  if (!ensureValidForExport()) return;
  shell.downloadFile(`${exportBaseName()}.json`, buildTaxJson(state, lastCalc, currentInvoice()), "application/json;charset=utf-8");
});

els.pdfBtn.addEventListener("click", () => {
  if (!ensureValidForExport()) return;
  const name = `${exportBaseName()}.pdf`;
  const bytes = buildTaxPdfBytes(state, lastCalc, currentInvoice());
  const blob = new Blob([bytes], { type: "application/pdf" });
  shell.downloadBlob(name, blob);
  shell.showToast(`Exported ${name} (${(bytes.length / 1024).toFixed(1)} KB)`, "ok");
});

els.printBtn.addEventListener("click", () => {
  window.print();
});

/* ------------------------------------------------------------------ */
/* Global keyboard shortcuts                                           */
/* ------------------------------------------------------------------ */

document.addEventListener("keydown", (e) => {
  const target = e.target;
  const editable =
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

  if (e.altKey && !e.ctrlKey && !e.metaKey && ["1", "2", "3"].includes(e.key)) {
    e.preventDefault();
    switchMode({ "1": "add", "2": "remove", "3": "reverse" }[e.key]);
    return;
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveHistory();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "z") {
    if (editable) return;
    e.preventDefault();
    if (e.shiftKey) redoLines();
    else undoLines();
  }
});

window.addEventListener("resize", positionIndicator);

/* ------------------------------------------------------------------ */
/* Init                                                                */
/* ------------------------------------------------------------------ */

syncInputsFromState();
renderInvoiceRows();
renderHistory();
recompute();
syncLineUndoButtons();
requestAnimationFrame(positionIndicator);
setTimeout(positionIndicator, 90);
