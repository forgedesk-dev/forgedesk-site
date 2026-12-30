# Store Listing — Indie Dev CLI & Cheat-Sheet Toolkit (T014)

## Title
**Indie Dev CLI & Cheat-Sheet Toolkit (4 Zero-Dep Python Tools + 5-Page PDF)**

## Subtitle
Stop rewriting the same glue scripts and googling Git/Regex/CSS syntax. Four unit-tested, stdlib-only Python CLI tools plus a crisp printable A4 desk reference pack.

## Price
**$11 USD** (one-time payment, instant ZIP download — fits $9–$12 tier)

## Description
Every indie developer ends up writing quick one-off scripts to clean messy CSVs, generate TypeScript types from API payloads, catch missing `.env` keys before deploys, or slim down bloated exported SVGs.

This bundle packages **4 clean, readable, zero-dependency Python 3.9+ CLI utilities** (drop them straight into any repo or CI workflow—no `pip install`, no Docker, no telemetry) alongside a **5-page printable A4 reference PDF** designed for fast desk lookups.

Every tool ships with sample inputs and an automated `smoke_test.py` suite so you can verify behavior on your own machine in under a second.

## What's Included
1. **`csv_clean_split.py`** — Strips UTF-8 BOMs, trims whitespace, normalizes headers to `snake_case` (optional `--no-snake`), drops blank rows, deduplicates by full row or `--dedupe-by COL`, splits large CSVs into `--split-rows N` chunks, and outputs JSON stats.
2. **`json_to_ts.py`** — Infers clean TypeScript `interface` or `type` definitions from JSON files or stdin. Merges object shapes across array elements (marking absent fields optional `?`), emits nullable unions, flags ISO-8601 date strings, and supports `--readonly` and `--no-export`.
3. **`env_guard.py`** — Audits `.env` against `.env.example` (missing keys, extra keys, duplicates, empty values, unquoted spaces/`#`) and optionally scans code directories for common token patterns (AWS, GitHub, Stripe, OpenAI-style, Slack, private key headers). Always **masks matched values** in stdout/JSON and supports `--strict` for CI / pre-commit hooks.
4. **`svg_minify.py`** — Pure stdlib XML SVG cleaner & minifier. Removes comments, XML declarations, `<metadata>`, Inkscape/Sodipodi/Sketch namespaces, empty `<defs>`/`<g>`, rounds numeric precision, collapses whitespace, supports `--responsive`, and reports exact byte & % savings.
5. **`ForgeDesk_Dev_CheatSheet_Pack.pdf` (5 pages, A4)**
   - **Page 1:** Regular Expressions (classes, anchors, quantifiers, groups/lookarounds, flags, gotchas & copy-ready patterns)
   - **Page 2:** HTTP Status Codes & REST Headers (2xx–5xx, verb safety/idempotency matrix)
   - **Page 3:** Git Quick Recovery (restore/reset/revert/amend, reflog rescue, stash, bisect, rebase rules)
   - **Page 4:** SQL Essentials (joins, logical execution order, window functions, CTE example, indexing tips)
   - **Page 5:** Modern CSS (Flexbox, Grid, fluid `clamp()` recipes, logical properties, breakpoints)
6. **`sample_data/` + `smoke_test.py` + `BUYER_QUICK_START.md`**

## Tags
`developer tools`, `python cli`, `cheat sheet`, `indie dev`, `regex`, `git`, `sql`, `css grid`, `typescript`, `svg minifier`, `env scanner`, `csv tool`

## FAQ
**Do the CLI tools require installing any Python packages?**
No. All 4 utilities use Python 3.9+ standard library modules only (`argparse`, `csv`, `json`, `re`, `xml.etree.ElementTree`, `pathlib`).

**Does `env_guard.py` replace dedicated secret-scanning platforms?**
No. It is a fast, local, zero-dependency sanity check for indie repos and pre-commit hooks. For enterprise compliance, pair it with dedicated repo scanners (e.g., Gitleaks or GitHub Secret Scanning).

**Does `env_guard.py` print raw leaked secrets into logs?**
No. Matched secrets are always masked (e.g., `ghp_AAAA****AAAA`).

**Can I inspect and modify the scripts for my own projects?**
Yes. You receive clean, unminified, well-documented Python source code. (Redistributing or reselling the bundle itself is not permitted.)

## Storefront Setup Notes
- **Gumroad:** Upload `output/ForgeDesk_Indie_Dev_Toolkit_v1.zip`, cover `output/preview_cover.png`, price `$11`, category `Software Development`.
- **Dodo Payments:** Create one-time digital product at `$11.00`, attach ZIP + cover, highlight "Python 3.9+ stdlib only — zero external dependencies."
- **Payhip:** Upload ZIP + `preview_cover.png`, set price `$11.00`, add code snippet examples in description.
- **itch.io:** Category `Tools`, Paid `$11`, mention cross-platform CLI + printable A4 PDF.
