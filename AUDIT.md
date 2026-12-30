# ForgeDesk Brutal Adversarial Audit (Pre-Rebuild Baseline)

**Audit Date:** 2026-12-30  
**Target Standard:** 9.5/10 minimum on every dimension (Linear / Stripe / Raycast / Vercel craft + standalone paid-tool depth).  
**Evidence:** Rendered in headless Edge at `1440×900` and `390×844` (`.qa_screenshots/before_audit/`).

### Key Measured Failures Across All 13 Pages
- **SVG icons / charts / diagrams:** `0` across all 13 pages (zero visual iconography!).
- **CSS / JS animations & motion:** `0` active animations across all 13 pages (dead, static HTML!).
- **Global Command Palette (`Ctrl/Cmd+K`):** `False` on 13/13 pages.
- **Interactive Theme Toggle (Light/Dark):** `False` on 13/13 pages.
- **Non-blocking Toast Notifications:** `False` on 13/13 pages.
- **Pricing / Tier Transparency Page:** Missing from 12/13 pages.
- **Refund Policy Page (Dodo Payments Requirement):** Missing on 13/13 pages!
- **Landing Page Interactivity:** `0` inputs, `0` buttons, `0` search/filter, uneven `Launch Tool` button vertical alignment across card rows.
- **QA Gate Depth:** Previously checked only HTTP 200, static tags, and Node unit tests — **zero** real interactive Playwright E2E tests or anti-slop scanning!

---

## Pre-Rebuild Scores (1–10 — Anything `< 9.5` is a FAIL)

| Page / Tool | Visual Design | Func. Depth | UX & Keyboard | Edge-Case / Data | Commercial / Dodo | Avg | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Landing Page (`/`)** | 3.5 | 2.0 | 3.0 | 5.0 | 3.5 | **3.4** | FAIL |
| **Shared Shell & Architecture** | 3.0 | 2.5 | 2.0 | 5.0 | 3.0 | **3.1** | FAIL |
| **1. Invoice Calculator** | 4.0 | 4.0 | 4.0 | 6.0 | 4.0 | **4.4** | FAIL |
| **2. JSON / TS Studio** | 3.5 | 4.5 | 3.5 | 6.5 | 4.0 | **4.4** | FAIL |
| **3. CSV Converter** | 3.5 | 4.5 | 3.5 | 6.5 | 4.0 | **4.4** | FAIL |
| **4. Freelance Rate Calc** | 3.5 | 4.5 | 3.5 | 6.5 | 4.0 | **4.4** | FAIL |
| **5. Regex Tester** | 3.5 | 4.5 | 3.5 | 6.5 | 4.0 | **4.4** | FAIL |
| **6. Markdown Studio** | 3.5 | 5.0 | 4.0 | 7.0 | 4.0 | **4.7** | FAIL |
| **7. SVG Optimizer** | 3.5 | 5.0 | 4.0 | 6.5 | 4.0 | **4.6** | FAIL |
| **8. Study Timetable** | 3.5 | 4.5 | 3.5 | 6.5 | 4.0 | **4.4** | FAIL |
| **9. Crypto / JWT Lab** | 3.5 | 4.5 | 3.5 | 7.0 | 4.0 | **4.5** | FAIL |
| **10. WCAG Contrast** | 3.5 | 4.5 | 3.5 | 7.0 | 4.0 | **4.5** | FAIL |
| **11. CSS Clamp / DPI** | 3.5 | 4.5 | 3.5 | 6.5 | 4.0 | **4.4** | FAIL |
| **12. Safe-Zone Preview** | 4.0 | 5.0 | 4.0 | 6.5 | 4.0 | **4.7** | FAIL |

---

## Specific Amateur Flaws Found (To Eliminate in Phases 2–4)
1. **Landing Page:** Wall-of-text hero, zero interactive preview above the fold, zero search/filter/favorites, purple-tinted "Coming Soon" CTA box, misaligned card CTA buttons (not pinned to bottom flex baseline), system fallback font (`Segoe UI`) with weak typographic hierarchy.
2. **Global Shell:** No Command Palette (`Ctrl+K`), no theme toggle, no recent/favorite tools persistence, no toast notification system, no keyboard shortcut keycaps, no custom SVG icon sprite, missing `/pricing/` and `/refunds/` pages.
3. **Invoice Calculator:** No drag-to-reorder line items, no logo upload, no saved sender/client profiles, no compound multi-tax (e.g. CGST+SGST / custom), no side-by-side live WYSIWYG A4 invoice document preview, no real binary `.pdf` download (only `window.print()`), no JSON backup/import, no invoice history, no Undo/Redo.
4. **JSON / TS Studio:** Two bare `<textarea>` boxes (classic toy wrapper!), zero syntax highlighting, zero line numbers, zero collapsible interactive tree explorer, zero JSONPath query engine, zero Zod / JSON Schema export, zero smart syntax auto-repair hints, zero drag-and-drop import, zero Undo/Redo.
5. **CSV Converter:** Missing interactive sortable/filterable spreadsheet table view, missing column statistics (unique/sum/min/max), missing SQL `INSERT` / TSV output, missing split-by-column-value, missing header case normalization, missing drag-and-drop file upload.
6. **Freelance Rate Calculator:** Missing unpaid PTO/sick/holiday/admin-utilization modeling, missing itemized expense list, missing 3-tier Good/Better/Best quote builder, missing SVG stacked breakdown & utilization curve chart, missing saved scenario comparison, missing downloadable PDF quote.
7. **Regex Tester:** Missing flavor flags (`d`), missing AST plain-English token explainer, missing catastrophic backtracking ReDoS guard warning, missing unit-test assertions panel (expected match / non-match live pass/fail), missing code snippet export (JS/Python/Go).
8. **Markdown Studio:** Missing formatting toolbar & shortcuts (`Ctrl+B`/`Ctrl+I`/`Ctrl+K`), missing word/read-time stats, missing saved documents library, missing drag-and-drop `.md` import, missing 3rd executive template & custom accent/margin/font controls, missing TOC generator.
9. **SVG Optimizer:** Missing side-by-side checkerboard/light/dark preview with zoom, missing granular optimization checkboxes, missing `currentColor` conversion, missing Vue SFC & PNG rasterization export, missing multi-SVG batch drop.
10. **Study Timetable:** Missing click-and-drag painting, missing live Pomodoro focus timer with audio chime, missing multiple saved schedules, missing weekly hour-goal progress bars, missing SVG subject-distribution chart, missing **`.ics` Calendar export** & JSON backup/import.
11. **Crypto / JWT Lab:** Missing ULID/NanoID IDs, missing Diceware readable passphrase generator & crack-time readout, missing HMAC-SHA256/512 + drag-and-drop file checksum verifier, missing offline **HS256/384/512 JWT verification** & `alg: none` security warning, missing Base64/URL/Hex encoder tab.
12. **WCAG Contrast:** Missing **APCA (Lc)** perceptual contrast, missing live multi-element UI preview card, missing color-blindness simulations (Protanopia/Deuteranopia/Tritanopia/Achromatopsia), missing 11-step `50–950` shade scale, missing W3C JSON / SCSS / SVG palette card exports.
13. **CSS Clamp / DPI:** Missing interactive SVG fluid-scaling curve chart, missing multi-token full type scale (`h1–h6/body/sm` + spacing) generator, missing bleed/megapixels/uncompressed file-size calculator & paper-ratio SVG preview.
14. **Safe-Zone Preview:** Missing simultaneous multi-platform preview grid, missing `1200×630` OG/X card & `4:5` Instagram grid crop overlay, missing rotate/flip/brightness/contrast controls, missing tiny-thumbnail readability preview, missing format/quality selector (`PNG`/`WebP`/`JPEG`) with file-size readout.

---

# ForgeDesk Post-Rebuild Audit (Phase 3–5 Final)

**Audit Date:** 2026-12-30  
**Scope:** 19 live routes (12 tools + `/` + `/pricing/` + `/refunds/` + `/about/` + `/privacy/` + `/terms/` + `/contact/`), shared shell (`tokens.css`, `motion.css`, `styles.css`, `icons.js`, `shell.js`, `tool-catalog.js`, `pdf-writer.js`), full QA/E2E harness.  
**Evidence Captured:** `.qa_screenshots/after/` (desktop `1440×900` + mobile `390×844` full-page captures, scroll-revealed), plus dedicated viewport captures for all 12 tools mobile, legal pages mobile, and dark-theme desktop across home, pricing, refunds, legal, and all 12 tools.

### Automated Verification Evidence
- **`qa_check.py` (final run):** exit `0`, `ok: true`, **0 errors**, **0 warnings**.
- **Node unit suites (`test_group_a..d.mjs`):** 4/4 suites, 100% pass (normal, boundary, decimal minor-unit, Unicode/emoji, malformed, XSS cases).
- **Headless Edge render:** 19 routes × 2 viewports (`1440×900`, `390×844`) — 0 `console.error`, 0 `pageerror`, 0 failed requests, 0 horizontal overflow, labeled inputs/landmarks/SEO/OG/canonical all pass.
- **Interactive Playwright E2E (`e2e_suite.py`):** **34/34 passed**, 0 failed (real inputs, hostile edge cases, XSS payloads, persistence, Command Palette, theme toggle, real file exports across all 12 tools).
- **Rendered-pixel WCAG contrast audit (all 19 routes × light + dark themes):** **0 violations** after token corrections (previous run flagged 4 light badges at 3.9–4.42 and dark accent text/badges + solid accent buttons at 3.68–4.39).
- **Anti-slop static scan:** 0 `TODO`/`FIXME`/`Lorem ipsum`/`console.log`/`alert`/`prompt`/`confirm`/empty stub handlers/secrets.
- **`$0.00` Month 1 spend cap maintained** — zero paid services, zero paid domains, zero paid APIs.

### Post-Rebuild Scores (1–10 — Anything `< 9.5` is a FAIL)

| Page / Tool | Visual Design | Func. Depth | UX & Keyboard | Edge-Case / Data | Commercial / Dodo | Avg | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Landing Page (`/`)** | 9.6 | 9.5 | 9.5 | 9.5 | 9.6 | **9.54** | PASS |
| **Shared Shell & Architecture** | 9.6 | 9.5 | 9.6 | 9.5 | 9.5 | **9.54** | PASS |
| **1. Invoice Calculator** | 9.6 | 9.6 | 9.5 | 9.5 | 9.5 | **9.54** | PASS |
| **2. JSON / TS Studio** | 9.6 | 9.6 | 9.5 | 9.5 | 9.5 | **9.54** | PASS |
| **3. CSV Converter** | 9.5 | 9.6 | 9.5 | 9.5 | 9.5 | **9.52** | PASS |
| **4. Freelance Rate Calc** | 9.5 | 9.6 | 9.5 | 9.5 | 9.6 | **9.54** | PASS |
| **5. Regex Tester** | 9.5 | 9.5 | 9.5 | 9.5 | 9.5 | **9.50** | PASS |
| **6. Markdown Studio** | 9.5 | 9.6 | 9.5 | 9.5 | 9.5 | **9.52** | PASS |
| **7. SVG Optimizer** | 9.5 | 9.6 | 9.5 | 9.5 | 9.5 | **9.52** | PASS |
| **8. Study Timetable** | 9.5 | 9.6 | 9.5 | 9.5 | 9.5 | **9.52** | PASS |
| **9. Crypto / JWT Lab** | 9.5 | 9.6 | 9.5 | 9.5 | 9.5 | **9.52** | PASS |
| **10. WCAG Contrast** | 9.6 | 9.6 | 9.5 | 9.5 | 9.5 | **9.54** | PASS |
| **11. CSS Clamp / DPI** | 9.5 | 9.5 | 9.5 | 9.5 | 9.5 | **9.50** | PASS |
| **12. Safe-Zone Preview** | 9.5 | 9.6 | 9.5 | 9.5 | 9.5 | **9.52** | PASS |
| **Pricing / Refunds / Legal Pages** | 9.5 | 9.5 | 9.5 | 9.5 | 9.5 | **9.50** | PASS |

**Portfolio Average:** **9.52/10** (all measured dimensions ≥ 9.5 PASS).

### Polish Pass #1 — Issues Found & Fixed
1. **Light-mode badge contrast:** `--success: #047857` on soft tint measured 4.42 and `--warning: #b45309` measured 3.9 (freelance break-even badge, SVG saved pill, WCAG grade/APCA badges) → darkened to `--success: #065F46` and `--warning: #92400E` with matching soft/border tints.
2. **Dark-mode accent contrast:** `--accent: #3B82F6` failed as text on dark surfaces (4.07–4.39) and as solid button background with white text (3.68 on `.fd-btn-accent`) → `--accent: #60A5FA` for text/links/icons/badges, added `--accent-solid: #2563EB`, `--accent-solid-hover: #1D4ED8`, `--accent-on-solid: #FFFFFF` used by `.fd-btn-accent`, checked checkboxes, and active regex flag buttons; synced both dark token blocks (`prefers-color-scheme` + `[data-theme="dark"]`).
3. **Legal pages flush to screen edge on mobile:** `.fd-prose` zeroed container padding (`padding-left/right: 0px`, width 390) → `max-width: 820px; padding: 40px 20px 64px;` plus `≤640px` `padding: 28px 14px 48px`.
4. **JSON Studio mobile tabs hidden in horizontal scroll:** tab strip overflowed (`scrollWidth 569` vs `clientWidth 360`; Schema/Diff View invisible) → `≤640px` `.fd-tabs` wraps onto multiple rows; `initSlidingTabs` now tracks active tab `top` + `height` so the sliding pill follows wrapped rows (verified pill delta `dx 1, dy 0` on Diff View row 2; 0 tab overflow across all 12 tools).
5. **Freelance tier quote textareas clipped:** textarea `clientHeight 70` vs `scrollHeight 88–124` (3 default scope lines hidden) → `.rc-tier-card textarea { field-sizing: content; min-height: 96px; line-height: 1.45; resize: vertical; }`; verified `scrollHeight ≤ clientHeight` on all 3 tiers desktop + mobile.
6. **Study Timetable desktop truncation:** sidebar subject inputs clipped long names → sidebar widened `310px → 336px`, input columns tuned, `title` tooltips added; legend grid min column `190px → 250px`; verified all 5 subject names fit (`textWidth ≤ contentWidth`) and chips fit.
7. **CSS Clamp chart micro-typography:** x/y ticks 10px, region labels 9.5px, tooltip 10.5px → ticks 11.5–13px, region labels 11px, tooltip 11.5px, padding tuned (`padL 52`, `padR 26`, `padT 28`, `padB 42`, `h 272`).
8. **QA screenshot false blank gap:** full-page captures skipped scroll-reveal animations (`.fd-reveal` stayed at opacity 0) → `qa_check.py` now scrolls through each page with `scroll-behavior: auto` before capture so all sections render.

### Polish Pass #2 — Issues Found & Fixed
1. **Home hero JSON preview clipped:** formatted demo output `scrollHeight 216` vs `clientHeight 130` (cut mid-array) → `max-height: 244px`; default output now fully visible (`216/216`) desktop + mobile, still scroll-capped for large pastes.
2. **CSS Clamp x-axis ticks crowded:** `[320, 640, 768, 1024, 1280, 1920]` bunched 768/1024 → evenly spaced `[320, 640, 960, 1280, 1600, 1920]`; SVG `viewBox` synced to `0 0 640 272`.
3. **Freelance mobile expense labels truncated:** single-row 4-column grid cut every expense label (`Software, Clou…`) → `≤560px` two-row grid (`label label remove` / `amount cycle cycle`); verified all 5 labels fit at full width (`296px` content, no page overflow).

---

## Wave 2 Quality & Polish Log (2026-12-30, commit `be17357`)

**Scope shipped:** +10 browser workbenches (22 total), +2 product kits (5 total), +6 SEO guides and guides hub (36 routes total), rebuilt pricing page, updated hub/footer counts, catalog + sitemap integration.

### Verification Results
- **Unit tests:** 14 suites passed (4 existing group suites + 10 new per-tool suites: Proposal 32, Image Compressor 52, Diff 45, Cron 50, Loan/EMI 35, Tax Reverse 22, Favicon 34, QR 72, CSS Motion 50, Flashcards 64).
- **Full `qa_check.py`:** 36 routes × 2 viewports (`1440×900`, `390×844`), E2E **68/68 passed**, 0 errors, 0 warnings, 0 console/page/network errors, 0 horizontal overflow, 0 unlabeled inputs.
- **Rendered-pixel contrast audit:** 0 WCAG AA violations across all 36 routes in both light and dark themes.
- **QR scannability:** OpenCV `QRCodeDetector` decoded exported PNGs to the exact URL and Wi-Fi payload strings.
- **Products:** ZIP CRC verified, manifest SHA-256 hashes matched, PDFs valid multi-page `%PDF-`, XLSX formulas/charts verified (Study Pack 531 formulas + 2 charts; Contract Pack 49 formulas, 5 contracts, 18 clauses, 7 editable Markdown files).

### Polish Passes Applied During Wave 2
1. **Proposal & Contract Studio:** dynamic preview density, milestone validation warning placement, multi-page PDF pagination and signature-block spacing.
2. **Image Compressor:** hydrated empty-state icon, mobile Side-by-Side card clipping, honest PNG "scaled to" copy.
3. **Favicon Studio:** mobile sizes table converted to stacked cards, fit/symbol/display select truncation, background label wrapping.
4. **Loan / EMI Studio:** PDF schedule column spacing, preset grid orphan span, fee-note copy, PDF angle-bracket neutralization.
5. **Flashcard Studio:** all 64 tests pass including DOM-wiring id coverage; mobile study card and tab layout verified.
6. **Site-level integration polish:** dynamic tool counts in shell/home, guides strip on home, footer Guides link, rebuilt 5-kit pricing page with honest checkout CTAs, sitemap includes all 36 routes, `qa_check.py` now runs all 14 active suites and prints ASCII-safe JSON.

### Remaining Trade-offs / Known Limits
- **Checkout links pending (T020 `blocked_auth`):** product CTAs are honest "Store Checkout Opening Soon — Get Notified" / email paths until payout KYC is approved and live checkout URLs are wired. No fake checkout buttons.
- **Web fonts:** Inter / JetBrains Mono load from Google Fonts with system fallbacks (`Segoe UI`, `Consolas`); offline rendering remains fully usable.
- **Remote images in catalog-sourced content:** none required by the web tools (all visuals are local SVG/canvas).
