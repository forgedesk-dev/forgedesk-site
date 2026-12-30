# ForgeDesk — Study & Focus Planner Pack (T038 / Product #4)

One-time **$9** digital study system: an 8-page printable A4 planner PDF plus a 6-sheet Excel tracker with live formulas, charts and a syllabus confidence matrix.

## Deliverables Built Into `output/`
- `ForgeDesk_Study_Focus_Planner_A4.pdf` — 8 A4 pages: cover, how-to system, weekly timetable grid, daily focus plan with Pomodoro checkboxes, active recall & spaced review log, weekly review, syllabus confidence matrix, and exam countdown with a four-week sprint grid.
- `ForgeDesk_Study_Focus_Tracker.xlsx` — 6 sheets (`Dashboard`, `Weekly_Plan`, `Study_Log`, `Flashcard_Log`, `Syllabus_Tracker`, `Exam_Countdown`) with 531 formulas, data validation dropdowns, conditional formatting, freeze panes, print setup and 2 embedded charts.
- `BUYER_QUICK_START.md` — first-10-minutes setup guide bundled inside the buyer ZIP.
- `preview_cover.png` — 1280×720 store thumbnail.
- `ForgeDesk_Study_Focus_Planner_Pack_v1.zip` — packaged buyer download.

## Rebuild Locally
```powershell
python build.py
```
Requires Python 3.10+ with `openpyxl`, `Pillow`, and `reportlab`. Running `build.py` regenerates all outputs deterministically and refreshes `manifest.json` with SHA-256 hashes, file sizes, formula counts and PDF page verification.

> Note: `output/` is gitignored; `build.py`, `README.md`, `STORE_LISTING.md`, and `manifest.json` are tracked.
