# ForgeDesk Design System (Permanent Specification)

**Aesthetic Direction:** Swiss Precision Utility Workbench — inspired by **Linear, Vercel, Raycast, and Stripe**. Deliberately crisp, restrained, high-contrast, tactile, and ultra-fast. **Zero neon, zero purple-pink gradients, zero visual clutter.**

---

## 1. Dual-Theme Color Tokens (WCAG AA+ Verified)
Theme follows `prefers-color-scheme` by default and persists explicit user override (`light` / `dark`) in `localStorage` (`fd_theme`).

### Light Mode (Default Editorial Precision)
- `--bg`: `#FAFAFA` (canvas)
- `--surface`: `#FFFFFF` (cards, panels, editors)
- `--surface-subtle`: `#F4F4F5` (nested wells, toolbars, keycaps)
- `--surface-hover`: `#ECEEF2`
- `--border`: `#E4E4E7` (1px hairline)
- `--border-strong`: `#D4D4D8`
- `--text`: `#09090B` (primary ink — >18:1 on white)
- `--text-secondary`: `#3F3F46` (body — >9.5:1 on white)
- `--text-muted`: `#5B5B64` (metadata/labels — >5.5:1 on white, passes AA!)
- `--accent`: `#1D4ED8` (surgical Signal Cobalt — >6.4:1 on white)
- `--accent-hover`: `#1E40AF`
- `--accent-solid` / `--accent-solid-hover` / `--accent-on-solid`: `#1D4ED8` / `#1E40AF` / `#FFFFFF` (solid accent buttons + checked controls)
- `--accent-soft`: `rgba(29, 78, 216, 0.08)`
- `--accent-border`: `rgba(29, 78, 216, 0.28)`
- `--success`: `#065F46` / soft `rgba(6, 95, 70, 0.09)` / border `rgba(6, 95, 70, 0.28)`
- `--warning`: `#92400E` / soft `rgba(146, 64, 14, 0.10)` / border `rgba(146, 64, 14, 0.28)`
- `--danger`: `#B91C1C` / soft `rgba(185, 28, 28, 0.09)` / border `rgba(185, 28, 28, 0.26)`

### Dark Mode (Obsidian Studio)
- `--bg`: `#09090B`
- `--surface`: `#111114`
- `--surface-subtle`: `#18181C`
- `--surface-hover`: `#202026`
- `--border`: `#27272A`
- `--border-strong`: `#3F3F46`
- `--text`: `#F4F4F5` (>16:1 on `#111114`)
- `--text-secondary`: `#D4D4D8`
- `--text-muted`: `#9A9AA3` (>5.5:1 on `#111114`, passes AA!)
- `--accent`: `#60A5FA` (>7:1 on dark surfaces — text, links, icons, badges)
- `--accent-hover`: `#93C5FD`
- `--accent-solid` / `--accent-solid-hover` / `--accent-on-solid`: `#2563EB` / `#1D4ED8` / `#FFFFFF` (solid accent buttons + checked controls, >5:1 with white text)
- `--accent-soft`: `rgba(96, 165, 250, 0.14)`
- `--accent-border`: `rgba(96, 165, 250, 0.38)`
- `--border-focus`: `#60A5FA`
- `--success`: `#34D399` / soft `rgba(52, 211, 153, 0.12)` / border `rgba(52, 211, 153, 0.30)`
- `--warning`: `#FBBF24` / soft `rgba(251, 191, 36, 0.12)` / border `rgba(251, 191, 36, 0.30)`
- `--danger`: `#F87171` / soft `rgba(248, 113, 113, 0.12)` / border `rgba(248, 113, 113, 0.30)`

---

## 2. Typography & Scale
- **UI & Display:** `"Inter", "Segoe UI", system-ui, -apple-system, sans-serif` (tight display tracking: `-0.035em` on `h1`, `-0.02em` on `h2`, `-0.01em` on `h3`).
- **Monospace / Code / Keycaps / Tabular Numbers:** `"JetBrains Mono", ui-monospace, "Cascadia Code", "SFMono-Regular", Consolas, monospace`.
- **Mandatory Tabular Numerals:** `font-variant-numeric: tabular-nums` on every price, total, table column, countdown, byte count, coordinate, and ratio readout.
- **Scale:** `12px` micro/keycap · `13px` label/meta · `14px` UI control · `15px` body · `18px` card heading · `24–28px` section · `clamp(32px, 4.5vw, 56px)` landing hero.

---

## 3. Spacing, Radii, Elevation & Custom Controls
- **Strict 4px / 8px grid:** `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96`.
- **Radii:** `6px` keycap/tag · `8px` button/input · `12px` card/panel · `16px` modal/workbench · `999px` pill.
- **Hairline elevation:** Subtle layered borders + tight ambient shadows (`0 1px 2px rgba(0,0,0,0.04)`, `0 12px 32px -12px rgba(0,0,0,0.12)`). Never heavy blurry drop shadows.
- **Styled custom scrollbars, checkboxes, range sliders, focus rings** (`2px solid var(--accent)` with `2px` offset on `:focus-visible`).

---

## 4. Iconography
- Consistent **1.75px stroke, round-cap, round-join** custom vector SVG icon sprite (`site/assets/icons.js`). Zero raw emojis in navigation, buttons, or badges.

---

## 5. Interaction Physics & Motion (GPU-Composited, Reduced-Motion Safe)
- **Curves:** `--ease-out: cubic-bezier(0.22, 1, 0.36, 1)` · `--ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1)`.
- **Durations:** `120ms` micro press/hover · `180–240ms` panel/tab/drawer · `320–480ms` entrance reveals.
- **Signature Motions:**
  1. **Staggered viewport reveal** on landing hero and tool grid (`opacity` + `translateY(10px)`).
  2. **Cursor-tracked hairline spotlight** on interactive bento cards (subtle neutral/cobalt rim glow).
  3. **Sliding active-tab pill indicator** across every tabbed workbench and category filter.
  4. **Spring-animated Command Palette (`Ctrl/Cmd+K`)** with backdrop blur, fuzzy ranking, recent/favorite pins, and arrow-key highlight glide.
  5. **Non-blocking Toast Notification stack** with slide-in, auto-dismiss bar, and optional Undo button.
  6. **Tactile button press** (`scale(0.98)`), crisp toggle switch thumb glide, animated collapsible `<details>` / tree chevrons, smooth header elevation on scroll.
- **Accessibility:** All non-essential transitions and entrance transforms collapse cleanly inside `@media (prefers-reduced-motion: reduce)`.

---

## 6. Layout Shell & Responsive Rules
- **Topbar (`56px` sticky, backdrop-blur):** ForgeDesk SVG mark, compact nav (`Tools`, `Pricing`, `Docs/About`), right-side **`⌘K` Search trigger**, **Favorite Star** (on tool pages), **Theme Toggle**, mobile menu drawer (`< 820px`).
- **Landing Hero:** Above-the-fold split layout — crisp headline + dual CTAs on the left, **real interactive mini-workbench** (live JSON/Invoice/Contrast switcher) on the right.
- **Tool Pages:** Clean header strip (breadcrumb, H1, offline privacy badge, shortcut keycaps, favorite/reset/share actions) → purposeful desktop split-pane / multi-panel workbench → compact FAQ + transparent Pro Kit CTA → complete commercial footer (`About`, `Privacy`, `Terms`, `Refund Policy`, `Contact`).
- **Zero horizontal overflow** at `360px`, `390px`, `768px`, `1024px`, `1280px`, and `1440px`.
