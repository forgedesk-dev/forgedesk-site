// ForgeDesk Global App Shell: Theme, Command Palette (Ctrl/Cmd+K), Favorites, Recents,
// Toasts (w/ Undo), Undo/Redo stack, Sliding Tabs, Drag-Drop, Spotlight, Scroll Progress, Footer.
import { icon } from "./icons.js";
import { TOOLS } from "./tool-catalog.js";

const THEME_KEY = "fd_theme";
const FAV_KEY = "fd_favorites_v1";
const RECENTS_KEY = "fd_recents_v1";

function safeReadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* ignore storage quota errors */
  }
}

/* ---------------- Theme ---------------- */
export function getResolvedTheme() {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme) {
  const t = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", t);
  try { localStorage.setItem(THEME_KEY, t); } catch { /* noop */ }
  const btn = document.querySelector("[data-fd-theme-toggle]");
  if (btn) {
    btn.innerHTML = icon(t === "dark" ? "sun" : "moon");
    btn.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
    btn.title = t === "dark" ? "Light mode" : "Dark mode";
  }
}

export function toggleTheme() {
  const next = getResolvedTheme() === "dark" ? "light" : "dark";
  applyTheme(next);
  showToast(`Switched to ${next} theme`, "info");
}

/* ---------------- Favorites & Recents ---------------- */
export function getFavorites() {
  const arr = safeReadJson(FAV_KEY, []);
  return Array.isArray(arr) ? arr : [];
}

export function isFavorite(slug) {
  return getFavorites().includes(slug);
}

export function toggleFavorite(slug) {
  const favs = new Set(getFavorites());
  let added = false;
  if (favs.has(slug)) {
    favs.delete(slug);
  } else {
    favs.add(slug);
    added = true;
  }
  safeWriteJson(FAV_KEY, [...favs]);
  document.dispatchEvent(new CustomEvent("fd:favorites-changed", { detail: [...favs] }));
  showToast(added ? "Added to favorites" : "Removed from favorites", added ? "ok" : "info");
  return added;
}

export function getRecents() {
  const arr = safeReadJson(RECENTS_KEY, []);
  return Array.isArray(arr) ? arr : [];
}

export function recordRecent(slug) {
  if (!slug) return;
  const list = getRecents().filter((s) => s !== slug);
  list.unshift(slug);
  safeWriteJson(RECENTS_KEY, list.slice(0, 6));
}

/* ---------------- Non-blocking Toast Stack ---------------- */
let toastRoot = null;
function ensureToastRoot() {
  if (toastRoot && document.body.contains(toastRoot)) return toastRoot;
  toastRoot = document.createElement("div");
  toastRoot.className = "fd-toast-stack";
  toastRoot.setAttribute("data-toast", "true");
  toastRoot.setAttribute("aria-live", "polite");
  toastRoot.setAttribute("aria-atomic", "false");
  document.body.appendChild(toastRoot);
  return toastRoot;
}

export function showToast(message, type = "ok", opts = {}) {
  const root = ensureToastRoot();
  const duration = opts.duration ?? 2800;
  const toast = document.createElement("div");
  toast.className = `fd-toast ${type}`;
  toast.setAttribute("role", type === "err" ? "alert" : "status");

  const ic = type === "err" ? "alert" : type === "warn" ? "alert" : type === "info" ? "info" : "check";
  const colorVar = type === "err" ? "var(--danger)" : type === "warn" ? "var(--warning)" : type === "info" ? "var(--accent)" : "var(--success)";

  toast.innerHTML = `
    <span style="color:${colorVar};display:inline-flex">${icon(ic)}</span>
    <span style="flex:1;min-width:0">${escapeHtml(String(message))}</span>
    ${opts.actionLabel ? `<button type="button" class="fd-btn fd-btn-sm" data-toast-action>${escapeHtml(opts.actionLabel)}</button>` : ""}
    <div class="fd-toast-bar" style="animation-duration:${duration}ms"></div>
  `;
  root.appendChild(toast);

  const dismiss = () => {
    if (toast.classList.contains("is-leaving")) return;
    toast.classList.add("is-leaving");
    setTimeout(() => toast.remove(), 200);
  };

  if (opts.actionLabel && typeof opts.onAction === "function") {
    toast.querySelector("[data-toast-action]").addEventListener("click", () => {
      opts.onAction();
      dismiss();
    });
  }

  setTimeout(dismiss, duration);
  return dismiss;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function copyText(text, label = "Copied to clipboard") {
  try {
    await navigator.clipboard.writeText(String(text));
    showToast(label, "ok");
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = String(text);
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(label, "ok");
      return true;
    } catch {
      showToast("Copy blocked by browser permissions", "err");
      return false;
    }
  }
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadFile(filename, content, mime = "text/plain;charset=utf-8") {
  downloadBlob(filename, new Blob([content], { type: mime }));
  showToast(`Downloaded ${filename}`, "ok");
}

/* ---------------- Undo / Redo History Stack ---------------- */
export function createUndoStack(initialState, limit = 50) {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const stack = [clone(initialState)];
  let index = 0;

  return {
    push(nextState) {
      const snap = clone(nextState);
      if (JSON.stringify(snap) === JSON.stringify(stack[index])) return;
      stack.splice(index + 1);
      stack.push(snap);
      if (stack.length > limit) stack.shift();
      index = stack.length - 1;
    },
    undo() {
      if (index <= 0) return null;
      index -= 1;
      return clone(stack[index]);
    },
    redo() {
      if (index >= stack.length - 1) return null;
      index += 1;
      return clone(stack[index]);
    },
    canUndo: () => index > 0,
    canRedo: () => index < stack.length - 1,
    size: () => stack.length,
  };
}

/* ---------------- Drag-and-Drop File Helper ---------------- */
export function bindDropzone(el, onFiles, opts = {}) {
  if (!el) return;
  const maxBytes = opts.maxBytes ?? 10 * 1024 * 1024;
  const input = el.querySelector('input[type="file"]');

  const handle = (fileList) => {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const valid = [];
    for (const f of files) {
      if (f.size > maxBytes) {
        showToast(`${f.name} exceeds ${(maxBytes / (1024 * 1024)).toFixed(0)} MB limit`, "err");
        continue;
      }
      valid.push(f);
    }
    if (valid.length) onFiles(valid);
  };

  ["dragenter", "dragover"].forEach((ev) =>
    el.addEventListener(ev, (e) => {
      e.preventDefault();
      el.classList.add("is-dragover");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    el.addEventListener(ev, (e) => {
      e.preventDefault();
      el.classList.remove("is-dragover");
    })
  );
  el.addEventListener("drop", (e) => handle(e.dataTransfer?.files));
  if (input) {
    el.addEventListener("click", (e) => {
      if (e.target !== input) input.click();
    });
    input.addEventListener("change", () => {
      handle(input.files);
      input.value = "";
    });
  }
}

/* ---------------- Sliding Tab Indicator ---------------- */
export function initSlidingTabs(container, onChange) {
  if (!container) return;
  let indicator = container.querySelector(".fd-tab-indicator");
  if (!indicator) {
    indicator = document.createElement("div");
    indicator.className = "fd-tab-indicator";
    container.prepend(indicator);
  }
  const tabs = [...container.querySelectorAll(".fd-tab")];

  const move = (activeTab) => {
    if (!activeTab) return;
    const cRect = container.getBoundingClientRect();
    const tRect = activeTab.getBoundingClientRect();
    const offset = tRect.left - cRect.left + container.scrollLeft - 3;
    indicator.style.width = `${tRect.width}px`;
    indicator.style.height = `${tRect.height}px`;
    indicator.style.top = `${tRect.top - cRect.top - container.clientTop}px`;
    indicator.style.transform = `translate3d(${Math.max(0, offset)}px, 0, 0)`;
  };

  const activate = (tab, fire = true) => {
    tabs.forEach((t) => {
      const sel = t === tab;
      t.setAttribute("aria-selected", sel ? "true" : "false");
      t.classList.toggle("is-active", sel);
    });
    move(tab);
    if (fire && typeof onChange === "function") onChange(tab.dataset.tab, tab);
  };

  tabs.forEach((tab) => tab.addEventListener("click", () => activate(tab, true)));
  const initial = tabs.find((t) => t.getAttribute("aria-selected") === "true" || t.classList.contains("is-active")) || tabs[0];
  requestAnimationFrame(() => move(initial));
  window.addEventListener("resize", () => {
    const cur = tabs.find((t) => t.getAttribute("aria-selected") === "true" || t.classList.contains("is-active"));
    move(cur);
  });

  return { activateById: (id) => { const found = tabs.find((t) => t.dataset.tab === id); if (found) activate(found, true); }, refresh: () => move(tabs.find((t) => t.classList.contains("is-active"))) };
}

/* ---------------- Cursor Spotlight & Scroll Reveals ---------------- */
export function initSpotlight(scope = document) {
  scope.querySelectorAll(".fd-spotlight").forEach((card) => {
    if (card.dataset.spotBound) return;
    card.dataset.spotBound = "1";
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });
}

function initReveals() {
  const nodes = document.querySelectorAll(".fd-reveal");
  if (!nodes.length || !("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("fd-reveal-ready");
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("is-visible");
          io.unobserve(en.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
  );
  nodes.forEach((n) => io.observe(n));
}

/* ---------------- Command Palette (Ctrl/Cmd + K) ---------------- */
let cmdOpen = false;
let cmdBackdrop = null;

function fuzzyScore(query, text) {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const idx = t.indexOf(q);
  if (idx !== -1) return 100 - Math.min(idx, 50);
  let qi = 0;
  let score = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      qi++;
      score += 3;
    }
  }
  return qi === q.length ? score : 0;
}

export function openCommandPalette() {
  if (cmdOpen) return;
  cmdOpen = true;
  cmdBackdrop = document.createElement("div");
  cmdBackdrop.className = "fd-cmd-backdrop";
  cmdBackdrop.setAttribute("role", "dialog");
  cmdBackdrop.setAttribute("aria-modal", "true");
  cmdBackdrop.setAttribute("aria-label", "Command Palette");
  cmdBackdrop.innerHTML = `
    <div class="fd-cmd-dialog">
      <div class="fd-cmd-input-row">
        ${icon("search", "fd-muted")}
        <input type="text" class="fd-cmd-input" id="fdCmdInput" placeholder="Search ${TOOLS.length} tools, formats, or actions…" autocomplete="off" />
        <kbd class="fd-kbd">Esc</kbd>
      </div>
      <div class="fd-cmd-list" id="fdCmdList" role="listbox"></div>
      <div class="fd-cmd-foot">
        <span><kbd class="fd-kbd">↑</kbd> <kbd class="fd-kbd">↓</kbd> Navigate · <kbd class="fd-kbd">↵</kbd> Open</span>
        <span>ForgeDesk Quick Jump</span>
      </div>
    </div>
  `;
  document.body.appendChild(cmdBackdrop);

  const input = cmdBackdrop.querySelector("#fdCmdInput");
  const listEl = cmdBackdrop.querySelector("#fdCmdList");
  let activeIdx = 0;
  let currentItems = [];

  const buildEntries = (query) => {
    const favs = new Set(getFavorites());
    const recents = getRecents();
    const groups = [];

    const actions = [
      { id: "act-theme", group: "Quick Actions", icon: getResolvedTheme() === "dark" ? "sun" : "moon", title: `Switch to ${getResolvedTheme() === "dark" ? "Light" : "Dark"} Theme`, desc: "Toggle workspace theme immediately", run: () => toggleTheme() },
      { id: "act-copy-url", group: "Quick Actions", icon: "link", title: "Copy Current Page Link", desc: location.href, run: () => copyText(location.href, "Page link copied") },
      { id: "act-home", group: "Pages", icon: "layers", title: "All Tools Hub", desc: `Browse & filter all ${TOOLS.length} browser utilities`, run: () => (location.href = "/") },
      { id: "act-pricing", group: "Pages", icon: "sparkles", title: "Pricing & Pro Kits", desc: "Free browser suite vs one-time offline bundles", run: () => (location.href = "/pricing/") },
      { id: "act-waitlist", group: "Pages", icon: "mail", title: "Pro Kits Waitlist", desc: "Get notified when checkout opens + 2 free PDFs", run: () => (location.href = "/waitlist/") },
      { id: "act-guides", group: "Pages", icon: "fileText", title: "Guides & Playbooks", desc: "Six practical guides with formulas and checklists", run: () => (location.href = "/guides/") },
      { id: "act-refunds", group: "Pages", icon: "shield", title: "Refund Policy", desc: "14-day fair refund guarantee for digital kits", run: () => (location.href = "/refunds/") },
      { id: "act-contact", group: "Pages", icon: "mail", title: "Contact & Support", desc: "Report bugs or request a new utility", run: () => (location.href = "/contact/") },
    ];

    const toolItems = TOOLS.map((t) => ({
      id: t.slug,
      slug: t.slug,
      icon: t.icon,
      title: t.title,
      desc: t.tagline,
      searchText: `${t.title} ${t.fullTitle} ${t.tagline} ${t.keywords.join(" ")} ${t.category}`,
      run: () => (location.href = `/tools/${t.slug}/`),
    }));

    if (!query.trim()) {
      const pinned = toolItems.filter((t) => favs.has(t.slug));
      if (pinned.length) groups.push({ label: "Favorites", items: pinned });
      const rec = recents.map((s) => toolItems.find((t) => t.slug === s)).filter(Boolean);
      if (rec.length) groups.push({ label: "Recent", items: rec });
      groups.push({ label: `All Tools (${TOOLS.length})`, items: toolItems });
      groups.push({ label: "Actions & Pages", items: actions });
    } else {
      const scoredTools = toolItems
        .map((t) => ({ item: t, score: fuzzyScore(query, t.searchText) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);
      const scoredActs = actions
        .map((a) => ({ item: a, score: fuzzyScore(query, `${a.title} ${a.desc}`) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);
      if (scoredTools.length) groups.push({ label: "Tools", items: scoredTools });
      if (scoredActs.length) groups.push({ label: "Actions & Pages", items: scoredActs });
    }
    return groups;
  };

  const render = (query = "") => {
    const groups = buildEntries(query);
    currentItems = [];
    if (!groups.length) {
      listEl.innerHTML = `<div style="padding:28px 16px;text-align:center;color:var(--text-muted);font-size:13px">No matching tools or actions for “${escapeHtml(query)}”.</div>`;
      return;
    }
    let html = "";
    groups.forEach((g) => {
      html += `<div class="fd-cmd-group-label">${escapeHtml(g.label)}</div>`;
      g.items.forEach((it) => {
        const idx = currentItems.length;
        currentItems.push(it);
        html += `<button type="button" class="fd-cmd-item ${idx === activeIdx ? "is-selected" : ""}" data-cmd-idx="${idx}" role="option" aria-selected="${idx === activeIdx}">
          <span class="fd-cmd-item-left">
            <span style="display:inline-flex;color:var(--text-muted)">${icon(it.icon)}</span>
            <span style="min-width:0">
              <div class="fd-cmd-item-title">${escapeHtml(it.title)}</div>
              <div class="fd-cmd-item-desc">${escapeHtml(it.desc)}</div>
            </span>
          </span>
          ${icon("arrowRight", "fd-icon-sm")}
        </button>`;
      });
    });
    listEl.innerHTML = html;
    listEl.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
      btn.addEventListener("mouseenter", () => {
        activeIdx = Number(btn.dataset.cmdIdx);
        updateSelection();
      });
      btn.addEventListener("click", () => {
        const item = currentItems[Number(btn.dataset.cmdIdx)];
        closeCommandPalette();
        if (item) item.run();
      });
    });
  };

  const updateSelection = () => {
    listEl.querySelectorAll("[data-cmd-idx]").forEach((b) => {
      const sel = Number(b.dataset.cmdIdx) === activeIdx;
      b.classList.toggle("is-selected", sel);
      b.setAttribute("aria-selected", sel ? "true" : "false");
      if (sel) b.scrollIntoView({ block: "nearest" });
    });
  };

  input.addEventListener("input", () => {
    activeIdx = 0;
    render(input.value);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (currentItems.length) activeIdx = (activeIdx + 1) % currentItems.length;
      updateSelection();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (currentItems.length) activeIdx = (activeIdx - 1 + currentItems.length) % currentItems.length;
      updateSelection();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = currentItems[activeIdx];
      closeCommandPalette();
      if (item) item.run();
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeCommandPalette();
    }
  });
  cmdBackdrop.addEventListener("click", (e) => {
    if (e.target === cmdBackdrop) closeCommandPalette();
  });

  render("");
  input.focus();
}

export function closeCommandPalette() {
  if (!cmdOpen) return;
  cmdOpen = false;
  cmdBackdrop?.remove();
  cmdBackdrop = null;
}

/* ---------------- Mobile Drawer ---------------- */
function openMobileDrawer(currentSlug) {
  const bd = document.createElement("div");
  bd.className = "fd-drawer-backdrop";
  bd.innerHTML = `
    <nav class="fd-drawer" aria-label="Mobile Navigation">
      <div class="fd-row-between" style="padding-bottom:10px;border-bottom:1px solid var(--border);margin-bottom:6px">
        <span class="fd-brand"><span class="fd-brand-mark">${icon("logo", "fd-icon-sm")}</span>ForgeDesk</span>
        <button type="button" class="fd-icon-btn" data-drawer-close aria-label="Close menu">${icon("x")}</button>
      </div>
      <a class="fd-drawer-link" href="/">${icon("layers")} All ${TOOLS.length} Tools</a>
      <a class="fd-drawer-link" href="/pricing/">${icon("sparkles")} Pricing &amp; Pro Kits</a>
      <a class="fd-drawer-link" href="/waitlist/">${icon("mail")} Pro Kits Waitlist</a>
      <a class="fd-drawer-link" href="/about/">${icon("info")} About</a>
      <a class="fd-drawer-link" href="/privacy/">${icon("shield")} Privacy Policy</a>
      <a class="fd-drawer-link" href="/refunds/">${icon("refresh")} Refund Policy</a>
      <a class="fd-drawer-link" href="/contact/">${icon("mail")} Contact</a>
      <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-muted);padding:12px 12px 4px">Jump to Tool</div>
      ${TOOLS.map(
        (t) => `<a class="fd-drawer-link" style="${t.slug === currentSlug ? "background:var(--accent-soft);color:var(--accent)" : ""}" href="/tools/${t.slug}/">${icon(t.icon)} ${escapeHtml(t.title)}</a>`
      ).join("")}
    </nav>
  `;
  const close = () => bd.remove();
  bd.addEventListener("click", (e) => { if (e.target === bd) close(); });
  bd.querySelector("[data-drawer-close]").addEventListener("click", close);
  document.body.appendChild(bd);
}

/* ---------------- Header, Footer & Init ---------------- */
function buildHeader(activeTool) {
  const path = location.pathname;
  const navItem = (href, label) =>
    `<a href="${href}" class="${(href === "/" ? path === "/" : path.startsWith(href)) ? "is-active" : ""}">${label}</a>`;
  const resolved = getResolvedTheme();
  const fav = activeTool ? isFavorite(activeTool.slug) : false;

  const header = document.createElement("header");
  header.className = "fd-header";
  header.innerHTML = `
    <div class="fd-container fd-header-inner">
      <div class="fd-brand-wrap">
        <a class="fd-brand" href="/">
          <span class="fd-brand-mark">${icon("logo", "fd-icon-sm")}</span>
          <span>ForgeDesk</span>
        </a>
        ${activeTool ? `<span class="fd-crumb-sep">/</span><span class="fd-crumb-current">${escapeHtml(activeTool.title)}</span>` : ""}
      </div>
      <nav class="fd-nav" aria-label="Primary">
        ${navItem("/", "Tools")}
        ${navItem("/pricing/", "Pricing")}
        ${navItem("/waitlist/", "Waitlist")}
        ${navItem("/about/", "About")}
        ${navItem("/contact/", "Contact")}
      </nav>
      <div class="fd-header-actions">
        <button type="button" class="fd-cmd-trigger" data-fd-cmd aria-label="Search tools (Ctrl+K)">
          <span class="fd-cmd-trigger-left">${icon("search", "fd-icon-sm")}<span class="fd-cmd-label">Search tools…</span></span>
          <kbd class="fd-kbd">⌘K</kbd>
        </button>
        ${activeTool ? `<button type="button" class="fd-icon-btn ${fav ? "is-fav" : ""}" data-fd-fav aria-label="${fav ? "Remove from favorites" : "Add to favorites"}" title="Bookmark tool">${icon("star")}</button>` : ""}
        <button type="button" class="fd-icon-btn" data-fd-theme-toggle data-theme-toggle aria-label="Toggle theme" title="Toggle light/dark theme">${icon(resolved === "dark" ? "sun" : "moon")}</button>
        <button type="button" class="fd-icon-btn fd-mobile-menu-btn" data-fd-mobile-menu aria-label="Open menu">${icon("menu")}</button>
      </div>
    </div>
  `;

  header.querySelector("[data-fd-cmd]").addEventListener("click", openCommandPalette);
  header.querySelector("[data-fd-theme-toggle]").addEventListener("click", toggleTheme);
  header.querySelector("[data-fd-mobile-menu]").addEventListener("click", () => openMobileDrawer(activeTool?.slug));
  const favBtn = header.querySelector("[data-fd-fav]");
  if (favBtn && activeTool) {
    favBtn.addEventListener("click", () => {
      const added = toggleFavorite(activeTool.slug);
      favBtn.classList.toggle("is-fav", added);
      favBtn.setAttribute("aria-label", added ? "Remove from favorites" : "Add to favorites");
    });
  }
  return header;
}

function buildFooter() {
  const biz = TOOLS.filter((t) => t.category === "business");
  const dev = TOOLS.filter((t) => t.category === "developer");
  const des = TOOLS.filter((t) => t.category === "design");

  const footer = document.createElement("footer");
  footer.className = "fd-footer";
  footer.innerHTML = `
    <div class="fd-container">
      <div class="fd-footer-grid">
        <div>
          <a class="fd-brand" href="/"><span class="fd-brand-mark">${icon("logo", "fd-icon-sm")}</span>ForgeDesk</a>
          <p class="fd-muted fd-small" style="max-width:280px;margin:10px 0 12px">Precision browser-side utilities for freelancers, developers, and creators. 100% local execution, zero signups, zero hidden uploads.</p>
          <span class="fd-badge fd-badge-success"><span class="fd-pulse-dot"></span> Client-Side Privacy Verified</span>
        </div>
        <div>
          <h4>Business &amp; Docs</h4>
          <ul>${biz.map((t) => `<li><a href="/tools/${t.slug}/">${escapeHtml(t.title)}</a></li>`).join("")}</ul>
        </div>
        <div>
          <h4>Developer &amp; Design</h4>
          <ul>${[...dev.slice(0, 2), ...des.slice(0, 2)].map((t) => `<li><a href="/tools/${t.slug}/">${escapeHtml(t.title)}</a></li>`).join("")}<li><a href="/">Browse all ${TOOLS.length} tools &rarr;</a></li></ul>
        </div>
        <div>
          <h4>Company &amp; Legal</h4>
          <ul>
            <li><a href="/guides/">Guides &amp; Playbooks</a></li>
            <li><a href="/extensions/forgedesk-env-json-guard/">VS Code Extension</a></li>
            <li><a href="/pricing/">Pricing &amp; Pro Kits</a></li>
            <li><a href="/waitlist/">Pro Kits Waitlist &amp; Free PDFs</a></li>
            <li><a href="/about/">About ForgeDesk</a></li>
            <li><a href="/privacy/">Privacy Policy</a></li>
            <li><a href="/terms/">Terms of Service</a></li>
            <li><a href="/refunds/">Refund Policy</a></li>
            <li><a href="/contact/">Contact &amp; Support</a></li>
          </ul>
        </div>
      </div>
      <div class="fd-footer-bottom">
        <span>&copy; 2026 ForgeDesk (Forgedesk Ops). All processing runs locally in your browser.</span>
        <span class="tabular">Support: <a href="mailto:forgedeskops.hq@gmail.com">forgedeskops.hq@gmail.com</a></span>
      </div>
    </div>
  `;
  return footer;
}

export function renderRelatedStrip(slug, container) {
  if (!container) return;
  const tool = TOOLS.find((t) => t.slug === slug);
  const rel = (tool?.related || []).map((s) => TOOLS.find((t) => t.slug === s)).filter(Boolean);
  container.innerHTML = `
    <h2 style="font-size:17px;letter-spacing:-0.02em;margin:0 0 12px">Related Utilities</h2>
    <div class="fd-related-grid">
      ${rel
        .map(
          (t) => `<a class="fd-related-card fd-spotlight" href="/tools/${t.slug}/">
            <div class="fd-row" style="gap:8px">
              <span class="fd-tool-icon-tile" style="width:28px;height:28px;border-radius:7px">${icon(t.icon, "fd-icon-sm")}</span>
              <strong style="font-size:14px">${escapeHtml(t.title)}</strong>
            </div>
            <p>${escapeHtml(t.tagline)}</p>
          </a>`
        )
        .join("")}
    </div>
  `;
  initSpotlight(container);
}

export function initShell({ toolSlug = null } = {}) {
  applyTheme(getResolvedTheme());
  const activeTool = toolSlug ? TOOLS.find((t) => t.slug === toolSlug) : null;
  if (activeTool) recordRecent(activeTool.slug);

  // Scroll progress bar
  const prog = document.createElement("div");
  prog.className = "fd-scroll-progress";
  document.body.prepend(prog);

  // Mount header & footer cleanly replacing placeholders if present
  const hSlot = document.getElementById("fd-header-slot");
  const header = buildHeader(activeTool);
  if (hSlot) hSlot.replaceWith(header);
  else document.querySelector("header")?.replaceWith(header) || document.body.insertBefore(header, document.querySelector("main"));

  const fSlot = document.getElementById("fd-footer-slot");
  const footer = buildFooter();
  if (fSlot) fSlot.replaceWith(footer);
  else document.querySelector("footer")?.replaceWith(footer) || document.body.appendChild(footer);

  // Ensure toast root exists immediately
  ensureToastRoot();

  // Render related strip automatically if slot exists
  const relSlot = document.getElementById("fd-related-slot");
  if (relSlot && activeTool) renderRelatedStrip(activeTool.slug, relSlot);

  // Scroll listeners
  const onScroll = () => {
    const y = window.scrollY;
    header.classList.toggle("is-scrolled", y > 8);
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    prog.style.transform = `scaleX(${Math.min(1, y / max)})`;
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Global keyboard shortcut: Ctrl/Cmd + K
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (cmdOpen) closeCommandPalette();
      else openCommandPalette();
    }
  });

  initSpotlight(document);
  initReveals();

  return { showToast, copyText, downloadFile, downloadBlob, openCommandPalette, toggleTheme };
}
