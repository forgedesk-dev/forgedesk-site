# ForgeDesk Engineering & Product Standards (Permanent — Zero Compromise)

**Authority:** Mandatory for every session, agent, subagent, and future project inside this repository. Read this file AND `/DESIGN_SYSTEM.md` **before** planning or editing any code.

---

## 1. The Quality Bar (9.5/10 Minimum or Fail)
We operate at **Principal Engineer + Staff Product Designer** level. Every page, tool, extension, and digital product must rival top-0.1% commercial software (**Linear, Stripe, Raycast, Vercel**) in craft and best-in-class standalone paid utilities in functional depth.

Passing `HTTP 200`, having "0 console errors", or passing static HTML tag checks is **the bare minimum floor—never proof of quality.**

---

## 2. Permanent Hard Ban List (Instant Build Failure)
- **NO "AI slop" UI:** No generic dark-mode neon/purple-pink gradients, unaligned cards, bloated empty padding, inconsistent border radii, raw unstyled browser inputs/scrollbars, low-contrast text, or wall-of-text hero sections.
- **NO toy or wrapper logic:** Never ship two bare `<textarea>` boxes calling `JSON.parse`, or 4 trivial math inputs disguised as an Invoice Studio.
- **NO fake, stubbed, or dead UX:** Zero dead buttons, mock-only toggles, fake checkout buttons, `alert()`/`prompt()`/`confirm()` popups, `console.log` leftovers, `TODO`/`FIXME`, or dummy copy (`Lorem ipsum`, placeholder data masquerading as finished UI).
- **NO unverified victory claims:** Never declare a task done without visually inspecting rendered desktop (`1440×900`) AND mobile (`390×844`) screenshots AND exercising real interactive E2E + hostile edge-case tests.

---

## 3. Mandatory Functional Depth Checklist (Every Tool)
Every tool shipped on ForgeDesk must deliver:
1. **Top 8–12 power-user workflows** real professionals expect from paid standalone competitors in that category.
2. **Real editor/workbench feel:** Custom formatting/highlighting, live preview, sortable/filterable data views, or interactive canvas/SVG visuals where applicable.
3. **File Drag-and-Drop / Import** (where data/images/documents are involved) with clear type/size validation.
4. **Local Persistence & History:** Auto-save drafts/profiles/scenarios safely in `localStorage` with explicit error handling if storage is full/unavailable.
5. **Undo / Redo** (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`) on tools where users edit structured state or text.
6. **Precision & Safety:** Exact minor-unit/decimal math (no penny bugs), XSS-safe DOM rendering (escape all untrusted HTML/SVG, block `javascript:`/`data:` URLs), catastrophic-regex / large-payload UI-freeze guards, zero silent data loss.
7. **Multi-Format Real Exports:** Copy (with toast confirmation), Download real files (`.pdf`, `.svg`, `.png`, `.csv`, `.json`, `.ts`, `.ics`, `.html`, `.md`), Print stylesheets (`@media print`).
8. **Actionable Diagnostics:** Exact line/column errors, smart repair hints, clear empty/loading/error states with one-click recovery or preset loaders.
9. **Keyboard Ergonomics:** Global Command Palette (`Ctrl/Cmd+K`), tool shortcuts with visible `<kbd>` keycaps, full focus-visible ring navigation.

---

## 4. Mandatory Verification & Definition of Done
A build is **NOT** done until ALL of the following pass:
1. `node --test tests/*.mjs` — 100% pass covering normal, boundary, decimal, Unicode/emoji, malformed, and XSS cases.
2. `python z_08_SCRIPTS/qa_check.py` — exits `0` with `0` errors and `0` warnings, including:
   - Anti-slop static scanner (no `TODO`, `FIXME`, `Lorem ipsum`, `console.log(`, `alert(`, `prompt(`, `confirm(`, empty stub handlers, or leaked secrets).
   - Headless browser render of **every HTML page** at `1440×900` AND `390×844` — zero `console.error`, zero `pageerror`, zero failed network requests (`>= 400`), zero horizontal overflow, zero broken assets/links, zero zero-dimension primary containers, valid SEO/OG/canonical/landmark/a11y checks.
   - Real interactive Playwright **E2E tests for every single tool** (typing real inputs + hostile edge cases, clicking primary actions, verifying DOM outputs, persistence, and exports).
3. **Visual Self-Review:** Screenshots captured to `.qa_screenshots/` (gitignored) and **personally inspected** via `read_file` — desktop + mobile — executing at least **two polish passes** when rebuilding or shipping major UI.
4. **Live Production Smoke Check:** After `deploy.ps1`, verify the real live Cloudflare Pages deployment renders cleanly with zero defects.

---

## 5. Commercial & Dodo Payments Readiness
- Complete, clear, honest legal pages: **About, Privacy Policy, Terms of Service, Refund Policy, Contact/Support**.
- Transparent pricing comparison (**Free Browser Suite** vs **One-Time Offline Pro Kits** — zero fake checkout links or deceptive dark patterns).
- Zero raw personal contact/bank/UPI disclosures in public UI; real KYC/payout details stay strictly inside processor dashboards.
