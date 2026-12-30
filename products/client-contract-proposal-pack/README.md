# ForgeDesk — Client Contract & Proposal Pack (T039 / Product #5)

One-time **$19** client operations pack: five plain-English contract templates, an 18-clause library with risk ratings, editable Markdown versions, and a 6-sheet Excel proposal/scope workbook.

## Deliverables Built Into `output/`
- `ForgeDesk_Contract_Templates.pdf` — 9 A4 pages: cover, proposal playbook, 5 contract templates (Website Design & Development, Brand Identity Design, SEO & Content Retainer, Consulting & Advisory, Video Production & Editing) with signature blocks, plus the 2-page 18-clause library with risk ratings.
- `ForgeDesk_Proposal_Workbook.xlsx` — 6 sheets (`Proposal_Calculator`, `Milestone_Schedule`, `Tier_Builder`, `Clause_Selector`, `Scope_Checklist`, `Change_Order_Log`) with 49 formulas, validation dropdowns, conditional formatting and freeze panes.
- `editable_markdown_templates/` — 7 editable `.md` files: 5 contracts, the clause library and a proposal outline.
- `BUYER_QUICK_START.md` — setup guide bundled inside the buyer ZIP.
- `preview_cover.png` — 1280×720 store thumbnail.
- `ForgeDesk_Client_Contract_Proposal_Pack_v1.zip` — packaged buyer download.

## Rebuild Locally
```powershell
python build.py
```
Requires Python 3.10+ with `openpyxl`, `Pillow`, and `reportlab`. Running `build.py` regenerates all outputs deterministically and refreshes `manifest.json` with SHA-256 hashes, file sizes, formula counts and PDF page verification.

> Templates are for general business use and are not legal advice. `output/` is gitignored; `build.py`, `README.md`, `STORE_LISTING.md`, and `manifest.json` are tracked.
