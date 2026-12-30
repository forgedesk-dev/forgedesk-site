# ForgeDesk — Indie Dev CLI & Cheat-Sheet Toolkit (T014)

One-time **$11** digital bundle combining **4 standalone, zero-dependency Python 3.9+ CLI utilities** (with automated `unittest` smoke tests) plus a **5-page printable A4 developer cheat-sheet pack**.

## Deliverables Built Into `output/`
- `tools/csv_clean_split.py` — BOM stripper, header snake-caser, empty/duplicate row dropper, chunk splitter.
- `tools/json_to_ts.py` — JSON → TypeScript interface/type generator with nested object merging, optional `?` inference, union/null handling, and ISO-8601 date comments.
- `tools/env_guard.py` — `.env` vs `.env.example` parity checker and source-tree secret-leak scanner with masked output and `--strict` CI exit codes.
- `tools/svg_minify.py` — stdlib-only SVG cleaner/minifier (editor metadata, comments, empty groups, coordinate rounding, `--responsive`).
- `sample_data/` — safe example fixtures for immediate testing.
- `smoke_test.py` — automated `unittest` suite executed during every build.
- `ForgeDesk_Dev_CheatSheet_Pack.pdf` — 5-page A4 printable desk reference (Regex, HTTP Status Codes, Git Quick Recovery, SQL Essentials, CSS Flexbox/Grid/`clamp()`).
- `preview_cover.png` — 1280×720 store thumbnail.
- `ForgeDesk_Indie_Dev_Toolkit_v1.zip` — packaged buyer download.

## Rebuild & Run Tests
```powershell
py -3.13 build.py
```

Building requires `Pillow` and `reportlab` (for the cover PNG and PDF pack). The **4 buyer CLI utilities themselves require zero third-party packages**—Python 3.9+ standard library only.
