# ForgeDesk — Multi-Currency Finance Bundle (T019, Flagship)

One-time **$19** flagship digital finance workbook + illustrated QuickStart guide for international freelancers, consultants, and indie studios billing across multiple currencies.

## Deliverables Built Into `output/`
- `ForgeDesk_MultiCurrency_Profit_Dashboard.xlsx` — 7-sheet offline-ready workbook:
  - `Dashboard` — Live KPI cards, Quarterly Summary, native editable Excel Bar Chart, plus embedded high-DPI Currency Mix & Profit Bridge reference graphic.
  - `FX_Settings` — Base currency selector (10 currencies), editable manual snapshot FX rates (`INDEX/MATCH` lookup), tax/fee/opening cash assumptions.
  - `Invoices_Receivables` — Multi-currency invoice ledger with FX conversion, fee deduction, Days Past Due, and Aging Buckets (`Current`, `1-30 Days`, `31-60 Days`, `60+ Days`).
  - `Expenses_MultiCurrency` — Multi-currency expense ledger with deductible flag & Base Currency conversion.
  - `Monthly_PL` — 12-month, 100% formula-driven P&L statement (zero hardcoded totals).
  - `Tax_Reserve_Summary` — Tax reserve tracker, Receivables Aging summary, Currency Exposure breakdown, editable Quarterly Tax Transfer log.
  - `Cashflow_Forecast` — 4-Quarter rolling Cashflow Forecast with Base / Conservative / Growth scenarios, Runway Months, and native Excel Line Chart.
- `ForgeDesk_QuickStart_Guide.pdf` — 3-page A4 illustrated setup, operating rhythm, and compatibility/FAQ guide.
- `BUYER_QUICK_START.md` — concise setup file bundled inside the ZIP.
- `preview_cover.png` — 1280×720 flagship store cover.
- `ForgeDesk_MultiCurrency_Finance_Bundle_v1.zip` — packaged buyer download.

## Rebuild Locally
```powershell
py -3.13 build.py
```

Requires Python 3.10+ with `openpyxl`, `matplotlib`, `numpy`, `Pillow`, and `reportlab`.
> Note: FX rates are editable manual snapshot inputs so the workbook stays reliable offline across Excel, Google Sheets, and LibreOffice Calc.
