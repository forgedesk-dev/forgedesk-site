# ForgeDesk — Freelance Client Ops Kit (T007)

One-time **$12** digital toolkit for solo freelancers, designers, developers, and consultants who want clean client operations without paying for bloated SaaS subscriptions.

## Deliverables Built Into `output/`
- `ForgeDesk_Freelance_Ops_Tracker.xlsx` — 5-sheet workbook (`Dashboard`, `Income_Log`, `Expense_Log`, `Clients`, `Tax_Reserve`) with standard Excel formulas (`SUM`, `SUMIF`, `SUMIFS`, `COUNTIF`, `IF`, `IFERROR`), data validation dropdowns, freeze panes, print setup, and embedded charts.
- `ForgeDesk_Invoice_Template.pdf` — 2-page print-ready A4 invoice layout plus 4 polite-to-firm payment follow-up email scripts.
- `ForgeDesk_Client_Onboarding_Checklist.pdf` — 3-page A4 onboarding workbook covering Proposal/Contract, Access/Kickoff, and Delivery/Offboarding.
- `BUYER_QUICK_START.md` — concise setup guide bundled inside the buyer ZIP.
- `preview_cover.png` — 1280×720 store thumbnail.
- `ForgeDesk_Freelance_Client_Ops_Kit_v1.zip` — packaged buyer download.

## Rebuild Locally
```powershell
py -3.13 build.py
```

Requires Python 3.10+ with `openpyxl`, `Pillow`, and `reportlab`.
Running `build.py` regenerates all outputs deterministically and refreshes `manifest.json` with SHA-256 hashes, file sizes, and formula verification counts.

> Note: `output/` is gitignored; `build.py`, `README.md`, `STORE_LISTING.md`, and `manifest.json` are tracked.
