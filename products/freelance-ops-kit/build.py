"""
ForgeDesk — Freelance Client Ops Kit (T007) Builder
Builds deterministic, polished, print-ready deliverables into ./output/
and writes ./manifest.json summarizing produced files and verification checks.

Run with:
    python build.py
"""

from __future__ import annotations

import hashlib
import json
import os
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, DoughnutChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from PIL import Image, ImageDraw, ImageFont

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


# ---------------------------------------------------------------------------
# Paths & Brand Tokens
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

NAVY_DARK = "0B1220"
NAVY = "0F172A"
NAVY_MID = "1E293B"
BLUE = "2563EB"
BLUE_LIGHT = "DBEAFE"
BLUE_PALE = "EFF6FF"
CYAN = "06B6D4"
EMERALD = "059669"
EMERALD_PALE = "ECFDF5"
AMBER = "D97706"
AMBER_PALE = "FFFBEB"
ROSE = "E11D48"
ROSE_PALE = "FFF1F2"
SLATE_BG = "F8FAFC"
BORDER_HEX = "CBD5E1"
MUTED_HEX = "64748B"
TEXT_HEX = "0F172A"

PRODUCT_NAME = "Freelance Client Ops Kit"
PRODUCT_VERSION = "v1.0"
ZIP_NAME = "ForgeDesk_Freelance_Client_Ops_Kit_v1.zip"
XLSX_NAME = "ForgeDesk_Freelance_Ops_Tracker.xlsx"
INVOICE_PDF_NAME = "ForgeDesk_Invoice_Template.pdf"
ONBOARD_PDF_NAME = "ForgeDesk_Client_Onboarding_Checklist.pdf"
COVER_NAME = "preview_cover.png"
QUICKSTART_NAME = "BUYER_QUICK_START.md"


# ---------------------------------------------------------------------------
# Font Helpers (cross-platform with crisp Windows Segoe UI detection)
# ---------------------------------------------------------------------------
def _find_font(candidates: list[str]) -> str | None:
    font_dirs = [
        Path(r"C:\Windows\Fonts"),
        Path("/usr/share/fonts"),
        Path("/Library/Fonts"),
    ]
    for d in font_dirs:
        if not d.exists():
            continue
        for name in candidates:
            p = d / name
            if p.exists():
                return str(p)
    return None


def get_pil_font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if mono:
        candidates = ["consolab.ttf", "consola.ttf", "CascadiaMono.ttf"] if bold else ["consola.ttf", "CascadiaMono.ttf"]
    elif bold:
        candidates = ["segoeuib.ttf", "arialbd.ttf", "calibrib.ttf", "DejaVuSans-Bold.ttf"]
    else:
        candidates = ["segoeui.ttf", "arial.ttf", "calibri.ttf", "DejaVuSans.ttf"]
    path = _find_font(candidates)
    if path:
        return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def register_pdf_fonts() -> tuple[str, str, str]:
    """Return (regular, bold, mono) font names for ReportLab."""
    reg_path = _find_font(["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"])
    bold_path = _find_font(["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"])
    mono_path = _find_font(["consola.ttf", "DejaVuSansMono.ttf"])
    try:
        if reg_path and bold_path:
            pdfmetrics.registerFont(TTFont("FD-Sans", reg_path))
            pdfmetrics.registerFont(TTFont("FD-Sans-Bold", bold_path))
            mono_name = "Courier"
            if mono_path:
                pdfmetrics.registerFont(TTFont("FD-Mono", mono_path))
                mono_name = "FD-Mono"
            return "FD-Sans", "FD-Sans-Bold", mono_name
    except Exception:
        pass
    return "Helvetica", "Helvetica-Bold", "Courier"


# ---------------------------------------------------------------------------
# Excel Style Helpers
# ---------------------------------------------------------------------------
THIN_SIDE = Side(style="thin", color=BORDER_HEX)
MED_BLUE = Side(style="medium", color=BLUE)
MED_NAVY = Side(style="medium", color=NAVY)
DOUBLE_NAVY = Side(style="double", color=NAVY)

BORDER_CELL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
BORDER_HEADER = Border(left=THIN_SIDE, right=THIN_SIDE, top=MED_NAVY, bottom=MED_BLUE)
BORDER_TOTAL = Border(top=THIN_SIDE, bottom=DOUBLE_NAVY, left=THIN_SIDE, right=THIN_SIDE)
BORDER_CARD = Border(left=MED_BLUE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)

FILL_NAVY = PatternFill("solid", fgColor=NAVY)
FILL_NAVY_MID = PatternFill("solid", fgColor=NAVY_MID)
FILL_BLUE = PatternFill("solid", fgColor=BLUE)
FILL_BLUE_PALE = PatternFill("solid", fgColor=BLUE_PALE)
FILL_BLUE_LIGHT = PatternFill("solid", fgColor=BLUE_LIGHT)
FILL_ZEBRA = PatternFill("solid", fgColor=SLATE_BG)
FILL_WHITE = PatternFill("solid", fgColor="FFFFFF")
FILL_EMERALD_PALE = PatternFill("solid", fgColor=EMERALD_PALE)
FILL_AMBER_PALE = PatternFill("solid", fgColor=AMBER_PALE)
FILL_ROSE_PALE = PatternFill("solid", fgColor=ROSE_PALE)

FONT_FAMILY = "Calibri"
F_TITLE = Font(name=FONT_FAMILY, size=18, bold=True, color="FFFFFF")
F_SUBTITLE = Font(name=FONT_FAMILY, size=10, color="CBD5E1")
F_SECTION = Font(name=FONT_FAMILY, size=11, bold=True, color=NAVY)
F_HEADER = Font(name=FONT_FAMILY, size=10, bold=True, color="FFFFFF")
F_BODY = Font(name=FONT_FAMILY, size=10, color=TEXT_HEX)
F_BODY_BOLD = Font(name=FONT_FAMILY, size=10, bold=True, color=TEXT_HEX)
F_MUTED = Font(name=FONT_FAMILY, size=9, italic=True, color=MUTED_HEX)
F_NOTE = Font(name=FONT_FAMILY, size=9, color="1E3A8A")
F_KPI_LABEL = Font(name=FONT_FAMILY, size=9, bold=True, color=MUTED_HEX)
F_KPI_VALUE = Font(name=FONT_FAMILY, size=16, bold=True, color=NAVY)
F_TOTAL = Font(name=FONT_FAMILY, size=10, bold=True, color=NAVY)

ALIGN_LEFT = Alignment(horizontal="left", vertical="center", wrap_text=True)
ALIGN_CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
ALIGN_RIGHT = Alignment(horizontal="right", vertical="center", wrap_text=True)

FMT_CURRENCY = '$#,##0.00;($#,##0.00);"-"'
FMT_CURRENCY_INT = '$#,##0;($#,##0);"-"'
FMT_DATE = "yyyy-mm-dd"
FMT_PCT = "0.0%"


def style_banner(ws, max_col: int, title: str, subtitle: str) -> None:
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max_col)
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max_col)
    for col in range(1, max_col + 1):
        ws.cell(1, col).fill = FILL_NAVY
        ws.cell(2, col).fill = FILL_NAVY_MID
    c1 = ws.cell(1, 1, title)
    c1.font = F_TITLE
    c1.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    c2 = ws.cell(2, 1, subtitle)
    c2.font = F_SUBTITLE
    c2.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 34
    ws.row_dimensions[2].height = 20


def style_note_strip(ws, row: int, max_col: int, text: str) -> None:
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=max_col)
    for col in range(1, max_col + 1):
        ws.cell(row, col).fill = FILL_BLUE_PALE
        ws.cell(row, col).border = Border(
            top=THIN_SIDE, bottom=THIN_SIDE,
            left=MED_BLUE if col == 1 else None,
            right=THIN_SIDE if col == max_col else None,
        )
    c = ws.cell(row, 1, text)
    c.font = F_NOTE
    c.alignment = Alignment(horizontal="left", vertical="center", indent=1, wrap_text=True)
    ws.row_dimensions[row].height = 24


def configure_sheet_print(ws, landscape: bool = True) -> None:
    ws.views.sheetView[0].showGridLines = False
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE if landscape else ws.ORIENTATION_PORTRAIT
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.page_margins.left = 0.4
    ws.page_margins.right = 0.4
    ws.page_margins.top = 0.5
    ws.page_margins.bottom = 0.5


# ---------------------------------------------------------------------------
# 1. Build Excel Workbook: ForgeDesk_Freelance_Ops_Tracker.xlsx
# ---------------------------------------------------------------------------
def build_excel(out_path: Path) -> dict:
    wb = Workbook()

    # Sheets created in clear navigation order
    ws_dash = wb.active
    ws_dash.title = "Dashboard"
    ws_inc = wb.create_sheet("Income_Log")
    ws_exp = wb.create_sheet("Expense_Log")
    ws_cli = wb.create_sheet("Clients")
    ws_tax = wb.create_sheet("Tax_Reserve")

    ws_dash.sheet_properties.tabColor = BLUE
    ws_inc.sheet_properties.tabColor = EMERALD
    ws_exp.sheet_properties.tabColor = ROSE
    ws_cli.sheet_properties.tabColor = CYAN
    ws_tax.sheet_properties.tabColor = AMBER

    # Sample data (clearly marked as editable [SAMPLE] entries)
    clients_data = [
        ("C-001", "Northwind Studio", "Elena Rostova", "elena@northwind.example", "USA", "$110/hr", "Net 15", "Active", "Brand & web retainer"),
        ("C-002", "Harborlight Media", "Marcus Chen", "marcus@harborlight.example", "Canada", "$3,200/mo", "Net 15", "Active", "Monthly content ops"),
        ("C-003", "Fieldwork Labs", "Priya Nair", "priya@fieldwork.example", "UK", "$95/hr", "Net 30", "Active", "Product UI sprints"),
        ("C-004", "Cedar & Pine Co.", "Hannah Brooks", "hannah@cedarpine.example", "USA", "$4,500 proj", "50/50", "Completed", "Q1 landing page redesign"),
        ("C-005", "Kestrel Analytics", "Tomasz Nowak", "tomasz@kestrel.example", "Poland", "$105/hr", "Net 15", "Active", "Dashboard UX audit"),
        ("C-006", "Redwood Fitness", "Jordan Patel", "jordan@redwood.example", "Australia", "$2,400 proj", "Net 15", "Active", "Email lifecycle flows"),
        ("C-007", "Sunbeam Roasters", "Claire Martin", "claire@sunbeam.example", "USA", "$1,800 proj", "Due on receipt", "Completed", "Shopify checkout tweak"),
        ("C-008", "Atlas Logistics", "David Okafor", "david@atlas.example", "Germany", "$120/hr", "Net 30", "Prospect", "Discovery scoped for Q4"),
    ]

    income_data = [
        ("INV-2026-001", date(2026, 1, 10), "Northwind Studio", "Homepage Refresh Sprint", "Web Design", 2750.00, "Yes", "Paid", date(2026, 1, 25), "ACH", "[SAMPLE] Replace with real invoice"),
        ("INV-2026-002", date(2026, 1, 22), "Harborlight Media", "January Content Retainer", "Retainer", 3200.00, "Yes", "Paid", date(2026, 2, 6), "Stripe", "[SAMPLE] Monthly retainer"),
        ("INV-2026-003", date(2026, 2, 8), "Cedar & Pine Co.", "Redesign Deposit (50%)", "Project", 2250.00, "Yes", "Paid", date(2026, 2, 15), "Wire", "[SAMPLE] Milestone 1"),
        ("INV-2026-004", date(2026, 2, 20), "Harborlight Media", "February Content Retainer", "Retainer", 3200.00, "Yes", "Paid", date(2026, 3, 7), "Stripe", "[SAMPLE] Monthly retainer"),
        ("INV-2026-005", date(2026, 3, 5), "Fieldwork Labs", "Design System Tokens", "Consulting", 1900.00, "Yes", "Paid", date(2026, 4, 4), "Wise", "[SAMPLE] Hourly sprint"),
        ("INV-2026-006", date(2026, 3, 18), "Cedar & Pine Co.", "Redesign Final (50%)", "Project", 2250.00, "Yes", "Paid", date(2026, 4, 2), "Wire", "[SAMPLE] Launch complete"),
        ("INV-2026-007", date(2026, 3, 25), "Harborlight Media", "March Content Retainer", "Retainer", 3200.00, "Yes", "Paid", date(2026, 4, 9), "Stripe", "[SAMPLE] Monthly retainer"),
        ("INV-2026-008", date(2026, 4, 11), "Kestrel Analytics", "UX Audit & Wireframes", "Consulting", 2625.00, "Yes", "Paid", date(2026, 4, 26), "Wise", "[SAMPLE] 25 hrs @ $105"),
        ("INV-2026-009", date(2026, 4, 24), "Harborlight Media", "April Content Retainer", "Retainer", 3200.00, "Yes", "Paid", date(2026, 5, 9), "Stripe", "[SAMPLE] Monthly retainer"),
        ("INV-2026-010", date(2026, 5, 9), "Sunbeam Roasters", "Checkout Optimization", "Web Design", 1800.00, "Yes", "Paid", date(2026, 5, 9), "ACH", "[SAMPLE] Completed"),
        ("INV-2026-011", date(2026, 5, 22), "Northwind Studio", "Product Page Templates", "Web Design", 3300.00, "Yes", "Paid", date(2026, 6, 6), "ACH", "[SAMPLE] 30 hrs @ $110"),
        ("INV-2026-012", date(2026, 6, 12), "Harborlight Media", "June Content Retainer", "Retainer", 3200.00, "Yes", "Paid", date(2026, 6, 27), "Stripe", "[SAMPLE] Monthly retainer"),
        ("INV-2026-013", date(2026, 7, 14), "Fieldwork Labs", "Mobile Onboarding Flow", "Consulting", 2850.00, "Yes", "Paid", date(2026, 8, 13), "Wise", "[SAMPLE] 30 hrs @ $95"),
        ("INV-2026-014", date(2026, 8, 18), "Redwood Fitness", "Welcome Email Sequence", "Project", 2400.00, "Yes", "Paid", date(2026, 9, 2), "Stripe", "[SAMPLE] Lifecycle copy"),
        ("INV-2026-015", date(2026, 9, 10), "Northwind Studio", "Q3 Conversion Review", "Consulting", 2200.00, "Yes", "Paid", date(2026, 9, 25), "ACH", "[SAMPLE] 20 hrs @ $110"),
        ("INV-2026-016", date(2026, 10, 8), "Kestrel Analytics", "Reporting UI Polish", "Web Design", 2100.00, "Yes", "Sent", date(2026, 10, 23), "Wise", "[SAMPLE] Awaiting payment"),
        ("INV-2026-017", date(2026, 10, 22), "Harborlight Media", "October Content Retainer", "Retainer", 3200.00, "Yes", "Overdue", date(2026, 11, 6), "Stripe", "[SAMPLE] Send follow-up #1"),
        ("INV-2026-018", date(2026, 11, 15), "Atlas Logistics", "Discovery Workshop", "Consulting", 1200.00, "Yes", "Draft", date(2026, 12, 15), "Wire", "[SAMPLE] Pending contract"),
    ]

    expense_data = [
        ("EXP-001", date(2026, 1, 3), "Figma", "Professional Seat", "Software", 15.00, "Yes", "Card", "RCPT-0103", "[SAMPLE] Monthly SaaS"),
        ("EXP-002", date(2026, 1, 5), "Google Workspace", "Business Standard Email", "Software", 14.00, "Yes", "Card", "RCPT-0105", "[SAMPLE] Monthly SaaS"),
        ("EXP-003", date(2026, 1, 18), "Linear", "Project Tracking", "Software", 16.00, "Yes", "Card", "RCPT-0118", "[SAMPLE] Annualized monthly"),
        ("EXP-004", date(2026, 2, 2), "Vercel", "Hosting & Previews", "Hosting", 20.00, "Yes", "Card", "RCPT-0202", "[SAMPLE] Pro plan"),
        ("EXP-005", date(2026, 2, 14), "Notion", "Client Portals", "Software", 12.00, "Yes", "Card", "RCPT-0214", "[SAMPLE] Workspace"),
        ("EXP-006", date(2026, 2, 25), "WeWork", "Coworking Day Passes", "Office", 180.00, "Yes", "Card", "RCPT-0225", "[SAMPLE] 6 client calls"),
        ("EXP-007", date(2026, 3, 4), "Stripe", "Processing Fees Q1", "Fees", 285.00, "Yes", "Auto", "RCPT-0304", "[SAMPLE] Payment fees"),
        ("EXP-008", date(2026, 3, 19), "Alex Rivera", "Subcontracted QA", "Contractors", 650.00, "Yes", "ACH", "RCPT-0319", "[SAMPLE] Cedar & Pine QA"),
        ("EXP-009", date(2026, 4, 3), "Adobe CC", "Photography & PDF Tools", "Software", 59.99, "Yes", "Card", "RCPT-0403", "[SAMPLE] Monthly"),
        ("EXP-010", date(2026, 4, 21), "Cloudflare", "Domains & DNS", "Hosting", 48.00, "Yes", "Card", "RCPT-0421", "[SAMPLE] Annual renewals"),
        ("EXP-011", date(2026, 5, 7), "Harbor Accounting", "Bookkeeping Review", "Professional", 350.00, "Yes", "ACH", "RCPT-0507", "[SAMPLE] Q1/Q2 check"),
        ("EXP-012", date(2026, 5, 19), "LinkedIn", "Targeted Lead Ads", "Marketing", 240.00, "Yes", "Card", "RCPT-0519", "[SAMPLE] Test campaign"),
        ("EXP-013", date(2026, 6, 6), "Stripe", "Processing Fees Q2", "Fees", 268.00, "Yes", "Auto", "RCPT-0606", "[SAMPLE] Payment fees"),
        ("EXP-014", date(2026, 6, 22), "Apple", "USB-C Hub & Stand", "Equipment", 145.00, "Yes", "Card", "RCPT-0622", "[SAMPLE] Desk setup"),
        ("EXP-015", date(2026, 7, 10), "Amtrak", "Client Onsite Travel", "Travel", 192.00, "Yes", "Card", "RCPT-0710", "[SAMPLE] Round-trip"),
        ("EXP-016", date(2026, 8, 12), "Alex Rivera", "Copy Editing Support", "Contractors", 420.00, "Yes", "ACH", "RCPT-0812", "[SAMPLE] Redwood emails"),
        ("EXP-017", date(2026, 9, 4), "Comcast Business", "Fiber Internet (50% biz)", "Office", 65.00, "Yes", "ACH", "RCPT-0904", "[SAMPLE] Business portion"),
        ("EXP-018", date(2026, 9, 21), "Wise", "FX Conversion Fees", "Fees", 52.40, "Yes", "Auto", "RCPT-0921", "[SAMPLE] International wires"),
        ("EXP-019", date(2026, 10, 9), "Design Conf", "Virtual Summit Pass", "Marketing", 199.00, "Yes", "Card", "RCPT-1009", "[SAMPLE] Education/networking"),
        ("EXP-020", date(2026, 11, 2), "Personal Coffee", "Non-deductible Treat", "Other", 18.50, "No", "Card", "N/A", "[SAMPLE] Example non-deductible"),
    ]

    # -------------------------
    # Sheet: Income_Log
    # -------------------------
    inc_headers = [
        "Invoice ID", "Invoice Date", "Month", "Client", "Project / Deliverable",
        "Category", "Amount ($)", "Taxable?", "Status", "Due Date", "Payment Method", "Notes"
    ]
    inc_widths = [15, 13, 8, 20, 28, 14, 14, 10, 11, 13, 15, 28]
    style_banner(ws_inc, len(inc_headers), "INCOME LOG  |  Invoices & Payments", "Track every invoice from draft to paid. Replace [SAMPLE] rows with your own entries.")
    style_note_strip(ws_inc, 3, len(inc_headers), "HOW TO USE: Enter your invoices starting at Row 6. Month (Col C) auto-calculates from Invoice Date. Only 'Paid' rows count toward Collected Revenue on Dashboard. Rows 6-500 are included in all formulas.")

    for idx, (h, w) in enumerate(zip(inc_headers, inc_widths), start=1):
        c = ws_inc.cell(5, idx, h)
        c.font = F_HEADER
        c.fill = FILL_BLUE
        c.alignment = ALIGN_CENTER
        c.border = BORDER_HEADER
        ws_inc.column_dimensions[get_column_letter(idx)].width = w
    ws_inc.row_dimensions[4].height = 8
    ws_inc.row_dimensions[5].height = 26

    for i, row in enumerate(income_data):
        r = 6 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        inv_id, inv_dt, client, proj, cat, amt, taxable, status, due_dt, method, notes = row
        vals = [inv_id, inv_dt, f'=IF(B{r}="","",MONTH(B{r}))', client, proj, cat, amt, taxable, status, due_dt, method, notes]
        for col, val in enumerate(vals, start=1):
            c = ws_inc.cell(r, col, val)
            c.font = F_BODY
            c.fill = fill
            c.border = BORDER_CELL
            if col in (2, 10):
                c.number_format = FMT_DATE
                c.alignment = ALIGN_CENTER
            elif col == 3:
                c.alignment = ALIGN_CENTER
            elif col == 7:
                c.number_format = FMT_CURRENCY
                c.alignment = ALIGN_RIGHT
            elif col in (1, 8, 9, 11):
                c.alignment = ALIGN_CENTER
            else:
                c.alignment = ALIGN_LEFT
            if col == 9:
                if status == "Paid":
                    c.fill = FILL_EMERALD_PALE
                    c.font = Font(name=FONT_FAMILY, size=10, bold=True, color=EMERALD)
                elif status == "Overdue":
                    c.fill = FILL_ROSE_PALE
                    c.font = Font(name=FONT_FAMILY, size=10, bold=True, color=ROSE)
                elif status == "Sent":
                    c.fill = FILL_AMBER_PALE
                    c.font = Font(name=FONT_FAMILY, size=10, bold=True, color=AMBER)
        ws_inc.row_dimensions[r].height = 21

    # Totals row right below sample data? Better: put summary bar in Row 4? No, keep clean bottom row at 25? Better: put dynamic Summary Row at Row 4 or keep formulas summing 6:500 right at row 4! Actually a Totals Strip at Row 24 (after blank? no, if users add rows they don't want to overwrite a totals row!). Best UX: put live Totals row in Row 4? Actually keep Row 4 as thin spacer, put Table Total summary in columns or in Dashboard, AND put a subtle live subtotal in row 4 of logs! Wait: even better, place clean pre-formatted empty rows 24..60 with Month formula pre-filled, and a Totals box on row 5? No, auto-filter expects header directly above data. So put a Totals banner at Row 4! Wait: Row 4 above header row 5 keeps AutoFilter range `A5:L500` super clean when users append rows!
    ws_inc.cell(4, 1, "TOTAL (Rows 6–500):").font = Font(name=FONT_FAMILY, size=9, bold=True, color=NAVY)
    ws_inc.merge_cells("A4:F4")
    ws_inc.cell(4, 1).alignment = Alignment(horizontal="right", vertical="center")
    ws_inc.cell(4, 7, "=SUM(G6:G500)").font = F_TOTAL
    ws_inc.cell(4, 7).number_format = FMT_CURRENCY
    ws_inc.cell(4, 7).alignment = ALIGN_RIGHT
    ws_inc.cell(4, 8, "Paid:").font = F_KPI_LABEL
    ws_inc.cell(4, 8).alignment = ALIGN_RIGHT
    ws_inc.cell(4, 9, '=SUMIF(I6:I500,"Paid",G6:G500)').font = Font(name=FONT_FAMILY, size=9, bold=True, color=EMERALD)
    ws_inc.cell(4, 9).number_format = FMT_CURRENCY
    ws_inc.cell(4, 9).alignment = ALIGN_RIGHT
    ws_inc.merge_cells("J4:L4")
    ws_inc.cell(4, 10, '=COUNTIF(I6:I500,"Sent")+COUNTIF(I6:I500,"Overdue")&" Open Invoice(s)"').font = F_MUTED
    ws_inc.cell(4, 10).alignment = ALIGN_CENTER
    for col in range(1, 13):
        ws_inc.cell(4, col).fill = FILL_BLUE_LIGHT
        ws_inc.cell(4, col).border = BORDER_CELL
    ws_inc.row_dimensions[4].height = 20

    # Add 15 ready blank rows with Month formula
    for r in range(6 + len(income_data), 6 + len(income_data) + 15):
        ws_inc.cell(r, 3, f'=IF(B{r}="","",MONTH(B{r}))').alignment = ALIGN_CENTER
        ws_inc.cell(r, 2).number_format = FMT_DATE
        ws_inc.cell(r, 7).number_format = FMT_CURRENCY
        ws_inc.cell(r, 10).number_format = FMT_DATE
        for col in range(1, 13):
            ws_inc.cell(r, col).border = BORDER_CELL
            ws_inc.cell(r, col).font = F_BODY
        ws_inc.row_dimensions[r].height = 20

    # Data Validations
    dv_status = DataValidation(type="list", formula1='"Paid,Sent,Overdue,Draft"', allow_blank=True)
    dv_taxable = DataValidation(type="list", formula1='"Yes,No"', allow_blank=True)
    dv_cat_inc = DataValidation(type="list", formula1='"Retainer,Project,Web Design,Consulting,Licensing,Other"', allow_blank=True)
    dv_pay = DataValidation(type="list", formula1='"ACH,Stripe,Wise,Wire,PayPal,Check,Cash"', allow_blank=True)
    ws_inc.add_data_validation(dv_status)
    ws_inc.add_data_validation(dv_taxable)
    ws_inc.add_data_validation(dv_cat_inc)
    ws_inc.add_data_validation(dv_pay)
    dv_status.add("I6:I500")
    dv_taxable.add("H6:H500")
    dv_cat_inc.add("F6:F500")
    dv_pay.add("K6:K500")

    ws_inc.auto_filter.ref = "A5:L500"
    ws_inc.freeze_panes = "A6"
    configure_sheet_print(ws_inc, landscape=True)

    # -------------------------
    # Sheet: Expense_Log
    # -------------------------
    exp_headers = [
        "Expense ID", "Date", "Month", "Vendor", "Description", "Category",
        "Amount ($)", "Deductible?", "Deductible ($)", "Payment Method", "Receipt Ref", "Notes"
    ]
    exp_widths = [13, 13, 8, 20, 26, 15, 13, 12, 14, 15, 13, 28]
    style_banner(ws_exp, len(exp_headers), "EXPENSE LOG  |  Business Costs & Receipts", "Track every deductible and non-deductible business expense. Replace [SAMPLE] rows with your own.")
    style_note_strip(ws_exp, 3, len(exp_headers), "HOW TO USE: Mark Deductible? as Yes/No — Col I auto-computes Deductible ($) for your Tax Reserve. Categories feed the Dashboard Expense Mix chart. Rows 6-500 are wired into formulas.")

    ws_exp.merge_cells("A4:F4")
    ws_exp.cell(4, 1, "TOTAL (Rows 6–500):").font = Font(name=FONT_FAMILY, size=9, bold=True, color=NAVY)
    ws_exp.cell(4, 1).alignment = Alignment(horizontal="right", vertical="center")
    ws_exp.cell(4, 7, "=SUM(G6:G500)").font = F_TOTAL
    ws_exp.cell(4, 7).number_format = FMT_CURRENCY
    ws_exp.cell(4, 7).alignment = ALIGN_RIGHT
    ws_exp.cell(4, 8, "Deductible:").font = F_KPI_LABEL
    ws_exp.cell(4, 8).alignment = ALIGN_RIGHT
    ws_exp.cell(4, 9, "=SUM(I6:I500)").font = Font(name=FONT_FAMILY, size=9, bold=True, color=BLUE)
    ws_exp.cell(4, 9).number_format = FMT_CURRENCY
    ws_exp.cell(4, 9).alignment = ALIGN_RIGHT
    ws_exp.merge_cells("J4:L4")
    ws_exp.cell(4, 10, '=COUNTA(A6:A500)&" Logged Expense(s)"').font = F_MUTED
    ws_exp.cell(4, 10).alignment = ALIGN_CENTER
    for col in range(1, 13):
        ws_exp.cell(4, col).fill = FILL_BLUE_LIGHT
        ws_exp.cell(4, col).border = BORDER_CELL
    ws_exp.row_dimensions[4].height = 20

    for idx, (h, w) in enumerate(zip(exp_headers, exp_widths), start=1):
        c = ws_exp.cell(5, idx, h)
        c.font = F_HEADER
        c.fill = FILL_BLUE
        c.alignment = ALIGN_CENTER
        c.border = BORDER_HEADER
        ws_exp.column_dimensions[get_column_letter(idx)].width = w
    ws_exp.row_dimensions[5].height = 26

    for i, row in enumerate(expense_data):
        r = 6 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        eid, dt, vendor, desc, cat, amt, ded, method, rcpt, notes = row
        vals = [eid, dt, f'=IF(B{r}="","",MONTH(B{r}))', vendor, desc, cat, amt, ded, f'=IF(H{r}="Yes",G{r},0)', method, rcpt, notes]
        for col, val in enumerate(vals, start=1):
            c = ws_exp.cell(r, col, val)
            c.font = F_BODY
            c.fill = fill
            c.border = BORDER_CELL
            if col == 2:
                c.number_format = FMT_DATE
                c.alignment = ALIGN_CENTER
            elif col in (1, 3, 8, 10, 11):
                c.alignment = ALIGN_CENTER
            elif col in (7, 9):
                c.number_format = FMT_CURRENCY
                c.alignment = ALIGN_RIGHT
            else:
                c.alignment = ALIGN_LEFT
        ws_exp.row_dimensions[r].height = 21

    for r in range(6 + len(expense_data), 6 + len(expense_data) + 15):
        ws_exp.cell(r, 3, f'=IF(B{r}="","",MONTH(B{r}))').alignment = ALIGN_CENTER
        ws_exp.cell(r, 9, f'=IF(H{r}="Yes",G{r},0)').number_format = FMT_CURRENCY
        ws_exp.cell(r, 2).number_format = FMT_DATE
        ws_exp.cell(r, 7).number_format = FMT_CURRENCY
        for col in range(1, 13):
            ws_exp.cell(r, col).border = BORDER_CELL
            ws_exp.cell(r, col).font = F_BODY
        ws_exp.row_dimensions[r].height = 20

    dv_exp_cat = DataValidation(type="list", formula1='"Software,Hosting,Contractors,Marketing,Office,Fees,Professional,Equipment,Travel,Other"', allow_blank=True)
    dv_exp_ded = DataValidation(type="list", formula1='"Yes,No"', allow_blank=True)
    ws_exp.add_data_validation(dv_exp_cat)
    ws_exp.add_data_validation(dv_exp_ded)
    dv_exp_cat.add("F6:F500")
    dv_exp_ded.add("H6:H500")

    ws_exp.auto_filter.ref = "A5:L500"
    ws_exp.freeze_panes = "A6"
    configure_sheet_print(ws_exp, landscape=True)

    # -------------------------
    # Sheet: Clients
    # -------------------------
    cli_headers = [
        "Client ID", "Company / Client", "Contact Name", "Email", "Country",
        "Rate / Retainer", "Billing Terms", "Status", "Total Billed ($)", "Total Paid ($)", "Balance Due ($)", "Notes"
    ]
    cli_widths = [11, 22, 17, 26, 13, 14, 14, 12, 15, 15, 15, 28]
    style_banner(ws_cli, len(cli_headers), "CLIENT DIRECTORY  |  CRM & Balances", "Auto-syncs Total Billed, Total Paid, and Balance Due directly from Income_Log.")
    style_note_strip(ws_cli, 3, len(cli_headers), "TIP: Match Client names exactly with Col D in Income_Log so SUMIF/SUMIFS calculate live balances automatically.")

    ws_cli.row_dimensions[4].height = 8
    for idx, (h, w) in enumerate(zip(cli_headers, cli_widths), start=1):
        c = ws_cli.cell(5, idx, h)
        c.font = F_HEADER
        c.fill = FILL_BLUE
        c.alignment = ALIGN_CENTER
        c.border = BORDER_HEADER
        ws_cli.column_dimensions[get_column_letter(idx)].width = w
    ws_cli.row_dimensions[5].height = 26

    for i, row in enumerate(clients_data):
        r = 6 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        cid, comp, contact, email, country, rate, terms, status, notes = row
        vals = [
            cid, comp, contact, email, country, rate, terms, status,
            f'=SUMIF(Income_Log!$D$6:$D$500,B{r},Income_Log!$G$6:$G$500)',
            f'=SUMIFS(Income_Log!$G$6:$G$500,Income_Log!$D$6:$D$500,B{r},Income_Log!$I$6:$I$500,"Paid")',
            f'=I{r}-J{r}',
            f"[SAMPLE] {notes}",
        ]
        for col, val in enumerate(vals, start=1):
            c = ws_cli.cell(r, col, val)
            c.font = F_BODY
            c.fill = fill
            c.border = BORDER_CELL
            if col in (9, 10, 11):
                c.number_format = FMT_CURRENCY
                c.alignment = ALIGN_RIGHT
            elif col in (1, 5, 6, 7, 8):
                c.alignment = ALIGN_CENTER
            else:
                c.alignment = ALIGN_LEFT
            if col == 8:
                if status == "Active":
                    c.fill = FILL_EMERALD_PALE
                    c.font = Font(name=FONT_FAMILY, size=10, bold=True, color=EMERALD)
                elif status == "Prospect":
                    c.fill = FILL_AMBER_PALE
                    c.font = Font(name=FONT_FAMILY, size=10, bold=True, color=AMBER)
        ws_cli.row_dimensions[r].height = 22

    # Blank ready client rows + totals
    for r in range(6 + len(clients_data), 6 + len(clients_data) + 10):
        ws_cli.cell(r, 9, f'=IF(B{r}="","",SUMIF(Income_Log!$D$6:$D$500,B{r},Income_Log!$G$6:$G$500))').number_format = FMT_CURRENCY
        ws_cli.cell(r, 10, f'=IF(B{r}="","",SUMIFS(Income_Log!$G$6:$G$500,Income_Log!$D$6:$D$500,B{r},Income_Log!$I$6:$I$500,"Paid"))').number_format = FMT_CURRENCY
        ws_cli.cell(r, 11, f'=IF(B{r}="","",I{r}-J{r})').number_format = FMT_CURRENCY
        for col in range(1, 13):
            ws_cli.cell(r, col).border = BORDER_CELL
            ws_cli.cell(r, col).font = F_BODY
        ws_cli.row_dimensions[r].height = 20

    tot_r = 6 + len(clients_data) + 10
    ws_cli.merge_cells(f"A{tot_r}:H{tot_r}")
    ws_cli.cell(tot_r, 1, "TOTAL ACROSS ALL CLIENTS").font = F_TOTAL
    ws_cli.cell(tot_r, 1).alignment = Alignment(horizontal="right", vertical="center")
    ws_cli.cell(tot_r, 9, f"=SUM(I6:I{tot_r-1})").number_format = FMT_CURRENCY
    ws_cli.cell(tot_r, 10, f"=SUM(J6:J{tot_r-1})").number_format = FMT_CURRENCY
    ws_cli.cell(tot_r, 11, f"=SUM(K6:K{tot_r-1})").number_format = FMT_CURRENCY
    for col in range(1, 13):
        c = ws_cli.cell(tot_r, col)
        c.fill = FILL_BLUE_LIGHT
        c.border = BORDER_TOTAL
        if col in (9, 10, 11):
            c.font = F_TOTAL
            c.alignment = ALIGN_RIGHT
    ws_cli.row_dimensions[tot_r].height = 24

    dv_cli_status = DataValidation(type="list", formula1='"Active,Completed,Prospect,Paused,Archived"', allow_blank=True)
    ws_cli.add_data_validation(dv_cli_status)
    dv_cli_status.add("H6:H100")

    ws_cli.auto_filter.ref = "A5:L23"
    ws_cli.freeze_panes = "A6"
    configure_sheet_print(ws_cli, landscape=True)

    # -------------------------
    # Sheet: Tax_Reserve
    # -------------------------
    tax_widths = [28, 18, 16, 18, 28, 14]
    for idx, w in enumerate(tax_widths, start=1):
        ws_tax.column_dimensions[get_column_letter(idx)].width = w

    style_banner(ws_tax, 6, "TAX RESERVE PLANNER  |  Set-Aside Estimator", "Planning tool only — not tax advice. Customize rates below to match your local jurisdiction.")
    style_note_strip(ws_tax, 3, 6, "HOW TO USE: Adjust blue-shaded inputs in Rows 6-11. Your Recommended Reserve updates automatically from Income_Log & Expense_Log. Log transfers in the Deposit Table below.")

    ws_tax.row_dimensions[4].height = 10
    ws_tax.cell(5, 1, "1. Tax Settings (Editable Inputs)").font = F_SECTION
    ws_tax.cell(5, 4, "2. Live Tax Reserve Calculation").font = F_SECTION
    ws_tax.row_dimensions[5].height = 24

    settings = [
        ("Tax Year", 2026, "0"),
        ("Income Tax Rate (Est.)", 0.18, FMT_PCT),
        ("Self-Employment / Social Tax", 0.153, FMT_PCT),
        ("Safety Buffer %", 0.02, FMT_PCT),
        ("Effective Total Set-Aside %", "=B7+B8+B9", FMT_PCT),
        ("Starting Reserve Balance", 1500.00, FMT_CURRENCY),
    ]
    for i, (label, val, numfmt) in enumerate(settings):
        r = 6 + i
        c_lbl = ws_tax.cell(r, 1, label)
        c_lbl.font = F_BODY_BOLD if i == 4 else F_BODY
        c_lbl.fill = FILL_ZEBRA if i % 2 == 0 else FILL_WHITE
        c_lbl.border = BORDER_CELL
        c_lbl.alignment = ALIGN_LEFT

        c_val = ws_tax.cell(r, 2, val)
        c_val.font = F_BODY_BOLD if i == 4 else Font(name=FONT_FAMILY, size=10, bold=True, color=BLUE)
        c_val.fill = FILL_BLUE_LIGHT if i == 4 else FILL_BLUE_PALE
        c_val.border = BORDER_CELL
        c_val.number_format = numfmt
        c_val.alignment = ALIGN_RIGHT
        ws_tax.row_dimensions[r].height = 22

    calcs = [
        ("Taxable Paid Income", '=SUMIFS(Income_Log!$G$6:$G$500,Income_Log!$I$6:$I$500,"Paid",Income_Log!$H$6:$H$500,"Yes")', FMT_CURRENCY),
        ("Deductible Expenses", "=SUM(Expense_Log!$I$6:$I$500)", FMT_CURRENCY),
        ("Estimated Net Taxable Profit", "=MAX(0,E6-E7)", FMT_CURRENCY),
        ("Recommended Tax Reserve", "=E8*B10", FMT_CURRENCY),
        ("Total Reserve Funded (incl. Start)", "=B11+SUM(C16:C23)", FMT_CURRENCY),
        ("Surplus / (Shortfall)", "=E10-E9", FMT_CURRENCY),
    ]
    for i, (label, formula, numfmt) in enumerate(calcs):
        r = 6 + i
        c_lbl = ws_tax.cell(r, 4, label)
        c_lbl.font = F_BODY_BOLD if i in (2, 3, 5) else F_BODY
        c_lbl.fill = FILL_ZEBRA if i % 2 == 0 else FILL_WHITE
        c_lbl.border = BORDER_CELL
        c_lbl.alignment = ALIGN_LEFT

        c_val = ws_tax.cell(r, 5, formula)
        c_val.font = F_BODY_BOLD if i in (2, 3, 5) else F_BODY
        c_val.fill = FILL_EMERALD_PALE if i == 5 else (FILL_BLUE_LIGHT if i == 3 else FILL_WHITE)
        c_val.border = BORDER_CELL
        c_val.number_format = numfmt
        c_val.alignment = ALIGN_RIGHT

    ws_tax.row_dimensions[13].height = 12
    ws_tax.cell(14, 1, "3. Quarterly Tax Deposits & Transfers Log (Editable)").font = F_SECTION
    ws_tax.row_dimensions[14].height = 24

    dep_headers = ["Quarter / Label", "Transfer Date", "Amount Deposited", "Target Due Date", "Account / Reference", "Status"]
    for idx, h in enumerate(dep_headers, start=1):
        c = ws_tax.cell(15, idx, h)
        c.font = F_HEADER
        c.fill = FILL_BLUE
        c.border = BORDER_HEADER
        c.alignment = ALIGN_CENTER
    ws_tax.row_dimensions[15].height = 24

    deposits = [
        ("Q1 Estimated Tax Transfer", date(2026, 4, 10), 2800.00, date(2026, 4, 15), "Tax Savings Acct [SAMPLE]", "Paid"),
        ("Q2 Estimated Tax Transfer", date(2026, 6, 12), 2950.00, date(2026, 6, 15), "Tax Savings Acct [SAMPLE]", "Paid"),
        ("Q3 Estimated Tax Transfer", date(2026, 9, 11), 2400.00, date(2026, 9, 15), "Tax Savings Acct [SAMPLE]", "Paid"),
        ("Q4 Estimated Tax Transfer", "", 0.00, date(2027, 1, 15), "Upcoming transfer", "Planned"),
        ("Extra Buffer Transfer #1", "", 0.00, "", "", ""),
        ("Extra Buffer Transfer #2", "", 0.00, "", "", ""),
        ("Year-End True-Up", "", 0.00, "", "", ""),
        ("Refund / Adjustment", "", 0.00, "", "", ""),
    ]
    for i, (lbl, dt, amt, due, acct, st) in enumerate(deposits):
        r = 16 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        vals = [lbl, dt, amt, due, acct, st]
        for col, v in enumerate(vals, start=1):
            c = ws_tax.cell(r, col, v)
            c.font = F_BODY
            c.fill = fill
            c.border = BORDER_CELL
            if col in (2, 4):
                c.number_format = FMT_DATE
                c.alignment = ALIGN_CENTER
            elif col == 3:
                c.number_format = FMT_CURRENCY
                c.alignment = ALIGN_RIGHT
            elif col == 6:
                c.alignment = ALIGN_CENTER
            else:
                c.alignment = ALIGN_LEFT
        ws_tax.row_dimensions[r].height = 21

    ws_tax.merge_cells("A24:B24")
    ws_tax.cell(24, 1, "TOTAL DEPOSITED").font = F_TOTAL
    ws_tax.cell(24, 1).alignment = Alignment(horizontal="right", vertical="center")
    ws_tax.cell(24, 3, "=SUM(C16:C23)").font = F_TOTAL
    ws_tax.cell(24, 3).number_format = FMT_CURRENCY
    ws_tax.cell(24, 3).alignment = ALIGN_RIGHT
    for col in range(1, 7):
        ws_tax.cell(24, col).fill = FILL_BLUE_LIGHT
        ws_tax.cell(24, col).border = BORDER_TOTAL
    ws_tax.row_dimensions[24].height = 24

    ws_tax.merge_cells("A26:F26")
    disc = ws_tax.cell(26, 1, "Note: Quarterly due dates above reflect typical US federal estimated-tax milestones (Apr 15, Jun 15, Sep 15, Jan 15). Adjust dates and tax percentages for your own country or accountant's guidance.")
    disc.font = F_MUTED
    disc.alignment = ALIGN_LEFT
    ws_tax.row_dimensions[26].height = 26

    ws_tax.freeze_panes = "A6"
    configure_sheet_print(ws_tax, landscape=True)

    # -------------------------
    # Sheet: Dashboard
    # -------------------------
    dash_widths = [15, 16, 16, 16, 14, 4, 20, 15, 14]
    for idx, w in enumerate(dash_widths, start=1):
        ws_dash.column_dimensions[get_column_letter(idx)].width = w

    style_banner(ws_dash, 9, "FORGEDESK  |  FREELANCE CLIENT OPS DASHBOARD", "Live overview of revenue, expenses, profit, client receivables, and tax reserve  •  Editable Template v1.0")
    style_note_strip(ws_dash, 3, 9, "DEMO DATA LOADED: Rows marked [SAMPLE] in Income_Log, Expense_Log, Clients & Tax_Reserve are realistic examples so all charts and KPIs work out of the box. Clear or overwrite them with your own data.")
    ws_dash.row_dimensions[4].height = 10

    # KPI Cards (rows 5-7) across columns A..I
    kpis = [
        (1, 2, "COLLECTED REVENUE (PAID)", '=SUMIF(Income_Log!$I$6:$I$500,"Paid",Income_Log!$G$6:$G$500)', FMT_CURRENCY, EMERALD),
        (3, 4, "TOTAL EXPENSES", "=SUM(Expense_Log!$G$6:$G$500)", FMT_CURRENCY, ROSE),
        (5, 6, "NET PROFIT", "=A6-C6", FMT_CURRENCY, BLUE),
        (7, 7, "PROFIT MARGIN", "=IFERROR(E6/A6,0)", FMT_PCT, NAVY),
        (8, 9, "UNPAID / OVERDUE", '=SUMIF(Income_Log!$I$6:$I$500,"Sent",Income_Log!$G$6:$G$500)+SUMIF(Income_Log!$I$6:$I$500,"Overdue",Income_Log!$G$6:$G$500)', FMT_CURRENCY, AMBER),
    ]
    ws_dash.row_dimensions[5].height = 19
    ws_dash.row_dimensions[6].height = 30
    ws_dash.row_dimensions[7].height = 18

    for c_start, c_end, label, formula, numfmt, accent in kpis:
        if c_end > c_start:
            ws_dash.merge_cells(start_row=5, start_column=c_start, end_row=5, end_column=c_end)
            ws_dash.merge_cells(start_row=6, start_column=c_start, end_row=6, end_column=c_end)
            ws_dash.merge_cells(start_row=7, start_column=c_start, end_row=7, end_column=c_end)
        ws_dash.cell(5, c_start, label).font = F_KPI_LABEL
        ws_dash.cell(5, c_start).alignment = Alignment(horizontal="left", vertical="bottom", indent=1)
        cv = ws_dash.cell(6, c_start, formula)
        cv.font = Font(name=FONT_FAMILY, size=16, bold=True, color=accent)
        cv.number_format = numfmt
        cv.alignment = Alignment(horizontal="left", vertical="center", indent=1)
        sub_txt = {
            1: '=COUNTIF(Income_Log!$I$6:$I$500,"Paid")&" paid invoice(s)"',
            3: '=COUNTA(Expense_Log!$A$6:$A$500)&" expense item(s)"',
            5: '="Tax reserve est.: "&TEXT(Tax_Reserve!E9,"$#,##0")',
            7: '="After-tax est.: "&TEXT(E6-Tax_Reserve!E9,"$#,##0")',
            8: '=COUNTIF(Income_Log!$I$6:$I$500,"Sent")+COUNTIF(Income_Log!$I$6:$I$500,"Overdue")&" invoice(s) awaiting"',
        }[c_start]
        cs = ws_dash.cell(7, c_start, sub_txt)
        cs.font = F_MUTED
        cs.alignment = Alignment(horizontal="left", vertical="top", indent=1)

        left_accent = Side(style="thick", color=accent)
        for rr in (5, 6, 7):
            for cc in range(c_start, c_end + 1):
                cell = ws_dash.cell(rr, cc)
                cell.fill = FILL_ZEBRA
                cell.border = Border(
                    left=left_accent if cc == c_start else None,
                    right=THIN_SIDE if cc == c_end else None,
                    top=THIN_SIDE if rr == 5 else None,
                    bottom=THIN_SIDE if rr == 7 else None,
                )

    ws_dash.row_dimensions[8].height = 14

    # Monthly P&L Table (Left: Cols A..E, Rows 9..22)
    ws_dash.cell(9, 1, "Monthly Cashflow Summary (Paid Income vs. Expenses)").font = F_SECTION
    ws_dash.row_dimensions[9].height = 22
    m_headers = ["Month", "Paid Income", "Expenses", "Net Profit", "Margin"]
    for idx, h in enumerate(m_headers, start=1):
        c = ws_dash.cell(10, idx, h)
        c.font = F_HEADER
        c.fill = FILL_NAVY
        c.alignment = ALIGN_CENTER
        c.border = BORDER_HEADER
    ws_dash.row_dimensions[10].height = 23

    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    for m_idx, m_name in enumerate(months, start=1):
        r = 10 + m_idx
        fill = FILL_ZEBRA if m_idx % 2 == 0 else FILL_WHITE
        ws_dash.cell(r, 1, m_name).alignment = ALIGN_CENTER
        ws_dash.cell(r, 2, f'=SUMIFS(Income_Log!$G$6:$G$500,Income_Log!$C$6:$C$500,{m_idx},Income_Log!$I$6:$I$500,"Paid")').number_format = FMT_CURRENCY_INT
        ws_dash.cell(r, 3, f'=SUMIFS(Expense_Log!$G$6:$G$500,Expense_Log!$C$6:$C$500,{m_idx})').number_format = FMT_CURRENCY_INT
        ws_dash.cell(r, 4, f"=B{r}-C{r}").number_format = FMT_CURRENCY_INT
        ws_dash.cell(r, 5, f"=IFERROR(D{r}/B{r},0)").number_format = FMT_PCT
        for col in range(1, 6):
            c = ws_dash.cell(r, col)
            c.font = F_BODY_BOLD if col == 1 else F_BODY
            c.fill = fill
            c.border = BORDER_CELL
            if col in (2, 3, 4, 5):
                c.alignment = ALIGN_RIGHT
        ws_dash.row_dimensions[r].height = 19

    ws_dash.cell(23, 1, "FY TOTAL").font = F_TOTAL
    ws_dash.cell(23, 1).alignment = ALIGN_CENTER
    ws_dash.cell(23, 2, "=SUM(B11:B22)").number_format = FMT_CURRENCY_INT
    ws_dash.cell(23, 3, "=SUM(C11:C22)").number_format = FMT_CURRENCY_INT
    ws_dash.cell(23, 4, "=SUM(D11:D22)").number_format = FMT_CURRENCY_INT
    ws_dash.cell(23, 5, "=IFERROR(D23/B23,0)").number_format = FMT_PCT
    for col in range(1, 6):
        c = ws_dash.cell(23, col)
        c.fill = FILL_BLUE_LIGHT
        c.border = BORDER_TOTAL
        c.font = F_TOTAL
        if col > 1:
            c.alignment = ALIGN_RIGHT
    ws_dash.row_dimensions[23].height = 22

    # Expense Category Breakdown (Right: Cols G..I, Rows 9..21)
    ws_dash.cell(9, 7, "Expenses by Category").font = F_SECTION
    for idx, h in enumerate(["Category", "Total ($)", "% Share"], start=7):
        c = ws_dash.cell(10, idx, h)
        c.font = F_HEADER
        c.fill = FILL_NAVY
        c.alignment = ALIGN_CENTER
        c.border = BORDER_HEADER

    exp_cats = ["Contractors", "Fees", "Professional", "Marketing", "Office", "Travel", "Equipment", "Software", "Hosting", "Other"]
    for i, cat in enumerate(exp_cats):
        r = 11 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        ws_dash.cell(r, 7, cat).alignment = ALIGN_LEFT
        ws_dash.cell(r, 8, f'=SUMIF(Expense_Log!$F$6:$F$500,G{r},Expense_Log!$G$6:$G$500)').number_format = FMT_CURRENCY_INT
        ws_dash.cell(r, 8).alignment = ALIGN_RIGHT
        ws_dash.cell(r, 9, f"=IFERROR(H{r}/$H$21,0)").number_format = FMT_PCT
        ws_dash.cell(r, 9).alignment = ALIGN_RIGHT
        for col in range(7, 10):
            ws_dash.cell(r, col).font = F_BODY
            ws_dash.cell(r, col).fill = fill
            ws_dash.cell(r, col).border = BORDER_CELL

    ws_dash.cell(21, 7, "TOTAL").font = F_TOTAL
    ws_dash.cell(21, 7).alignment = ALIGN_LEFT
    ws_dash.cell(21, 8, "=SUM(H11:H20)").number_format = FMT_CURRENCY_INT
    ws_dash.cell(21, 8).alignment = ALIGN_RIGHT
    ws_dash.cell(21, 9, "=IFERROR(SUM(I11:I20),0)").number_format = FMT_PCT
    ws_dash.cell(21, 9).alignment = ALIGN_RIGHT
    for col in range(7, 10):
        c = ws_dash.cell(21, col)
        c.fill = FILL_BLUE_LIGHT
        c.border = BORDER_TOTAL
        c.font = F_TOTAL

    # Tax Reserve Status mini-box (Right: G23:I23? Put cleanly in rows 23..26? Let's place charts cleanly in row 25!)
    ws_dash.cell(23, 7, "Tax Reserve Funded:").font = F_BODY_BOLD
    ws_dash.cell(23, 7).fill = FILL_EMERALD_PALE
    ws_dash.cell(23, 7).border = BORDER_CELL
    ws_dash.cell(23, 8, "=Tax_Reserve!E10").number_format = FMT_CURRENCY_INT
    ws_dash.cell(23, 8).font = Font(name=FONT_FAMILY, size=10, bold=True, color=EMERALD)
    ws_dash.cell(23, 8).fill = FILL_EMERALD_PALE
    ws_dash.cell(23, 8).border = BORDER_CELL
    ws_dash.cell(23, 8).alignment = ALIGN_RIGHT
    ws_dash.cell(23, 9, "=IF(Tax_Reserve!E11>=0,\"Funded\",\"Add Cash\")").font = F_KPI_LABEL
    ws_dash.cell(23, 9).fill = FILL_EMERALD_PALE
    ws_dash.cell(23, 9).border = BORDER_CELL
    ws_dash.cell(23, 9).alignment = ALIGN_CENTER

    # Native Excel Chart 1: Monthly Income vs Expenses (placed below row 24, zero overlap!)
    ws_dash.row_dimensions[24].height = 14
    bar = BarChart()
    bar.type = "col"
    bar.grouping = "clustered"
    bar.style = 10
    bar.title = "Monthly Paid Income vs. Expenses"
    bar.y_axis.title = "USD ($)"
    bar.y_axis.majorGridlines = None
    bar.y_axis.numFmt = "$#,##0"
    bar.x_axis.title = None
    data_ref = Reference(ws_dash, min_col=2, max_col=3, min_row=10, max_row=22)
    cats_ref = Reference(ws_dash, min_col=1, min_row=11, max_row=22)
    bar.add_data(data_ref, titles_from_data=True)
    bar.set_categories(cats_ref)
    bar.series[0].graphicalProperties.solidFill = BLUE
    bar.series[1].graphicalProperties.solidFill = "F43F5E"
    bar.legend.position = "t"
    bar.width = 17.5
    bar.height = 9.0
    ws_dash.add_chart(bar, "A25")

    # Native Excel Chart 2: Expense Mix Doughnut
    dough = DoughnutChart()
    dough.title = "Expense Breakdown"
    dough.style = 10
    d_ref = Reference(ws_dash, min_col=8, min_row=10, max_row=20)
    c_ref = Reference(ws_dash, min_col=7, min_row=11, max_row=20)
    dough.add_data(d_ref, titles_from_data=True)
    dough.set_categories(c_ref)
    dough.dataLabels = DataLabelList()
    dough.dataLabels.showPercent = True
    dough.dataLabels.showVal = False
    dough.legend.position = "r"
    dough.width = 12.8
    dough.height = 9.0
    ws_dash.add_chart(dough, "F25")

    ws_dash.freeze_panes = "A5"
    configure_sheet_print(ws_dash, landscape=True)

    wb.save(out_path)

    # Independent arithmetic cross-check for manifest
    paid_income = sum(r[5] for r in income_data if r[7] == "Paid")
    unpaid_income = sum(r[5] for r in income_data if r[7] in ("Sent", "Overdue"))
    total_expenses = sum(r[5] for r in expense_data)
    deductible_expenses = sum(r[5] for r in expense_data if r[6] == "Yes")
    return {
        "sample_paid_income": round(paid_income, 2),
        "sample_unpaid_overdue": round(unpaid_income, 2),
        "sample_total_expenses": round(total_expenses, 2),
        "sample_deductible_expenses": round(deductible_expenses, 2),
        "sample_net_profit": round(paid_income - total_expenses, 2),
    }


# ---------------------------------------------------------------------------
# PDF Shared Footer & Header Drawing
# ---------------------------------------------------------------------------
def draw_pdf_footer(c: canvas.Canvas, width: float, height: float, page_num: int, total_pages: int, doc_label: str, font_reg: str) -> None:
    c.saveState()
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setLineWidth(0.6)
    c.line(18 * mm, 14 * mm, width - 18 * mm, 14 * mm)
    c.setFont(font_reg, 8)
    c.setFillColor(colors.HexColor("#64748B"))
    c.drawString(18 * mm, 9.5 * mm, f"ForgeDesk  •  {doc_label}")
    c.drawRightString(width - 18 * mm, 9.5 * mm, f"Page {page_num} of {total_pages}")
    c.restoreState()


def wrap_text(c: canvas.Canvas, text: str, font_name: str, font_size: float, max_width: float) -> list[str]:
    words = text.split()
    lines, cur = [], ""
    for w in words:
        trial = f"{cur} {w}".strip()
        if c.stringWidth(trial, font_name, font_size) <= max_width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


# ---------------------------------------------------------------------------
# 2. Build PDF: ForgeDesk_Invoice_Template.pdf (2-page A4)
# ---------------------------------------------------------------------------
def build_invoice_pdf(out_path: Path) -> None:
    f_reg, f_bold, f_mono = register_pdf_fonts()
    w, h = A4
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setTitle("ForgeDesk Freelance Invoice Template")

    # ---- Page 1: Clean Modern Invoice ----
    # Top navy accent band
    c.setFillColor(colors.HexColor("#0F172A"))
    c.rect(0, h - 38 * mm, w, 38 * mm, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#2563EB"))
    c.rect(0, h - 39.5 * mm, w, 1.5 * mm, stroke=0, fill=1)

    c.setFillColor(colors.white)
    c.setFont(f_bold, 24)
    c.drawString(18 * mm, h - 20 * mm, "INVOICE")
    c.setFont(f_reg, 9.5)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.drawString(18 * mm, h - 28 * mm, "Clean print & fill template  •  Replace bracketed fields with your details")

    # Brand box right
    c.setFont(f_bold, 12)
    c.setFillColor(colors.white)
    c.drawRightString(w - 18 * mm, h - 18 * mm, "[YOUR STUDIO / NAME]")
    c.setFont(f_reg, 8.8)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.drawRightString(w - 18 * mm, h - 23.5 * mm, "[hello@yourstudio.com]")
    c.drawRightString(w - 18 * mm, h - 28.5 * mm, "[City, State / Country  •  Tax ID]")

    # Meta row
    y = h - 52 * mm
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.roundRect(18 * mm, y - 24 * mm, 84 * mm, 26 * mm, 3, stroke=1, fill=1)
    c.roundRect(108 * mm, y - 24 * mm, 84 * mm, 26 * mm, 3, stroke=1, fill=1)

    c.setFillColor(colors.HexColor("#2563EB"))
    c.setFont(f_bold, 8.2)
    c.drawString(23 * mm, y - 3.5 * mm, "BILL TO")
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont(f_bold, 10.5)
    c.drawString(23 * mm, y - 9.5 * mm, "[Client Company Name]")
    c.setFont(f_reg, 8.8)
    c.setFillColor(colors.HexColor("#334155"))
    c.drawString(23 * mm, y - 14.5 * mm, "[Contact Name  •  billing@client.com]")
    c.drawString(23 * mm, y - 19.5 * mm, "[Client Billing Address & Tax/VAT ID]")

    meta_items = [
        ("INVOICE NO.", "[INV-2026-001]"),
        ("ISSUE DATE", "[YYYY-MM-DD]"),
        ("DUE DATE", "[YYYY-MM-DD  (Net 15)]"),
        ("CURRENCY", "[USD ($)]"),
    ]
    c.setFillColor(colors.HexColor("#2563EB"))
    c.setFont(f_bold, 8.2)
    c.drawString(113 * mm, y - 3.5 * mm, "INVOICE DETAILS")
    for idx, (k, v) in enumerate(meta_items):
        ry = y - (8.8 + idx * 4.5) * mm
        c.setFont(f_bold, 8)
        c.setFillColor(colors.HexColor("#64748B"))
        c.drawString(113 * mm, ry, k)
        c.setFont(f_mono, 8.5)
        c.setFillColor(colors.HexColor("#0F172A"))
        c.drawRightString(187 * mm, ry, v)

    # Line items table
    y = y - 36 * mm
    table_x = 18 * mm
    table_w = w - 36 * mm
    cols = [88 * mm, 20 * mm, 32 * mm, 34 * mm]  # sum = 174mm = 210 - 36
    headers = ["DESCRIPTION / DELIVERABLE", "QTY / HRS", "UNIT RATE", "LINE TOTAL"]

    c.setFillColor(colors.HexColor("#0F172A"))
    c.rect(table_x, y - 9 * mm, table_w, 9 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont(f_bold, 8.2)
    cx = table_x
    for idx, (label, cw) in enumerate(zip(headers, cols)):
        if idx == 0:
            c.drawString(cx + 3 * mm, y - 6 * mm, label)
        else:
            c.drawRightString(cx + cw - 3 * mm, y - 6 * mm, label)
        cx += cw

    sample_lines = [
        ("Example: Discovery & UX Wireframes", "12 hrs", "$100.00", "$1,200.00"),
        ("Example: Responsive Page Design & Handoff", "1 proj", "$1,800.00", "$1,800.00"),
        ("Example: QA Revisions & Launch Support", "4 hrs", "$100.00", "$400.00"),
        ("[Add line item description here]", "—", "—", "$0.00"),
        ("[Add line item description here]", "—", "—", "$0.00"),
        ("[Add line item description here]", "—", "—", "$0.00"),
        ("[Add line item description here]", "—", "—", "$0.00"),
    ]
    ry = y - 9 * mm
    row_h = 11.5 * mm
    for i, item in enumerate(sample_lines):
        ry -= row_h
        c.setFillColor(colors.HexColor("#F8FAFC") if i % 2 == 1 else colors.white)
        c.rect(table_x, ry, table_w, row_h, stroke=0, fill=1)
        c.setStrokeColor(colors.HexColor("#E2E8F0"))
        c.setLineWidth(0.5)
        c.line(table_x, ry, table_x + table_w, ry)

        is_ex = i < 3
        c.setFillColor(colors.HexColor("#0F172A") if is_ex else colors.HexColor("#94A3B8"))
        cx = table_x
        for idx, (txt, cw) in enumerate(zip(item, cols)):
            c.setFont(f_reg if idx == 0 else f_mono, 8.8)
            if idx == 0:
                c.drawString(cx + 3 * mm, ry + 4.1 * mm, txt)
            else:
                c.drawRightString(cx + cw - 3 * mm, ry + 4.1 * mm, txt)
            cx += cw

    # Totals block
    ty = ry - 8 * mm
    tot_x = 122 * mm
    tot_w = w - 18 * mm - tot_x
    totals_rows = [
        ("Subtotal", "$3,400.00", False),
        ("Discount (optional)", "$0.00", False),
        ("Tax / VAT (0% — adjust)", "$0.00", False),
        ("AMOUNT DUE", "$3,400.00", True),
    ]
    for label, val, highlight in totals_rows:
        bh = 10 * mm if highlight else 7.8 * mm
        ty -= bh
        if highlight:
            c.setFillColor(colors.HexColor("#2563EB"))
            c.roundRect(tot_x, ty, tot_w, bh, 2, stroke=0, fill=1)
            c.setFillColor(colors.white)
            c.setFont(f_bold, 10)
            c.drawString(tot_x + 4 * mm, ty + 3.4 * mm, label)
            c.setFont(f_mono, 10.5)
            c.drawRightString(tot_x + tot_w - 4 * mm, ty + 3.4 * mm, val)
        else:
            c.setStrokeColor(colors.HexColor("#E2E8F0"))
            c.line(tot_x, ty, tot_x + tot_w, ty)
            c.setFillColor(colors.HexColor("#475569"))
            c.setFont(f_reg, 9)
            c.drawString(tot_x + 2 * mm, ty + 2.5 * mm, label)
            c.setFont(f_mono, 9)
            c.setFillColor(colors.HexColor("#0F172A"))
            c.drawRightString(tot_x + tot_w - 2 * mm, ty + 2.5 * mm, val)

    # Payment instructions left of totals
    py = ry - 12 * mm
    c.setFillColor(colors.HexColor("#EFF6FF"))
    c.setStrokeColor(colors.HexColor("#BFDBFE"))
    c.roundRect(18 * mm, py - 30 * mm, 96 * mm, 32 * mm, 3, stroke=1, fill=1)
    c.setFillColor(colors.HexColor("#1D4ED8"))
    c.setFont(f_bold, 8.5)
    c.drawString(23 * mm, py - 3.5 * mm, "PAYMENT INSTRUCTIONS")
    pay_lines = [
        "Bank / ACH:  [Bank Name  •  Routing / IBAN  •  Acct #]",
        "Wise / Wire: [Account Email or SWIFT/BIC]",
        "Card / Link: [https://pay.yourstudio.com/inv-001]",
        "Reference:   Please include Invoice No. on transfer.",
    ]
    c.setFillColor(colors.HexColor("#1E293B"))
    c.setFont(f_reg, 8.2)
    for idx, pl in enumerate(pay_lines):
        c.drawString(23 * mm, py - (10 + idx * 5.2) * mm, pl)

    # Terms strip near bottom
    tmy = 42 * mm
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.line(18 * mm, tmy, w - 18 * mm, tmy)
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont(f_bold, 8.5)
    c.drawString(18 * mm, tmy - 5.5 * mm, "PAYMENT TERMS & NOTES")
    c.setFillColor(colors.HexColor("#475569"))
    c.setFont(f_reg, 8.2)
    c.drawString(18 * mm, tmy - 11 * mm, "• Payment due within [15] days of issue date. Late balances may incur a [1.5%] monthly fee or pause active work.")
    c.drawString(18 * mm, tmy - 16 * mm, "• Ownership of final deliverables transfers upon full payment of this invoice.")
    c.drawString(18 * mm, tmy - 21 * mm, "• Questions? Reply directly to [hello@yourstudio.com]. Thank you for your business!")

    draw_pdf_footer(c, w, h, 1, 2, "Freelance Invoice Template (Example Data Shown)", f_reg)
    c.showPage()

    # ---- Page 2: Payment Follow-Up Scripts & Terms Guide ----
    c.setFillColor(colors.HexColor("#0F172A"))
    c.rect(0, h - 26 * mm, w, 26 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont(f_bold, 16)
    c.drawString(18 * mm, h - 16 * mm, "PAYMENT FOLLOW-UP EMAIL SCRIPTS")
    c.setFont(f_reg, 9)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.drawString(18 * mm, h - 21.5 * mm, "Polite, firm templates to protect cashflow without damaging client relationships")

    scripts = [
        (
            "1. Pre-Due Reminder  (Send 3 days before due date)",
            "#059669",
            "Subject: Quick reminder — Invoice [INV-XXXX] due [Date]",
            "Hi [Name], hope the week is going well. Just a quick heads-up that Invoice [INV-XXXX] for [Project] ($[Amount]) is coming due on [Date]. I've re-attached the PDF here for convenience. Let me know if your accounts team needs anything else from my side!"
        ),
        (
            "2. Due-Date Check-In  (Send on due date or +1 day)",
            "#2563EB",
            "Subject: Invoice [INV-XXXX] due today — [Project]",
            "Hi [Name], following up on Invoice [INV-XXXX] ($[Amount]), which is due [today / yesterday]. Could you confirm once payment is scheduled or share the remittance reference so I can close it out in my books? Thanks so much."
        ),
        (
            "3. 7-Day Overdue Notice  (Firm, factual)",
            "#D97706",
            "Subject: Past due (7 days): Invoice [INV-XXXX] — $[Amount]",
            "Hi [Name], my records show Invoice [INV-XXXX] ($[Amount]) from [Issue Date] is now 7 days past due. Could you please check with finance and let me know an expected payment date by Friday? Link / bank details are repeated below for quick settlement."
        ),
        (
            "4. 30-Day Overdue / Pause Notice  (Professional boundary)",
            "#E11D48",
            "Subject: Action required: Invoice [INV-XXXX] 30 days overdue",
            "Hi [Name], Invoice [INV-XXXX] ($[Amount]) is now 30 days past due despite earlier reminders. Per our agreement, I will pause active work on [Project] until this balance is cleared. Please remit payment by [Date] or reply to arrange a brief call today."
        ),
    ]

    sy = h - 38 * mm
    for title, accent, subj, body in scripts:
        box_h = 46 * mm
        c.setFillColor(colors.HexColor("#F8FAFC"))
        c.setStrokeColor(colors.HexColor("#CBD5E1"))
        c.roundRect(18 * mm, sy - box_h, w - 36 * mm, box_h, 3, stroke=1, fill=1)
        c.setFillColor(colors.HexColor(accent))
        c.rect(18 * mm, sy - box_h, 2.2 * mm, box_h, stroke=0, fill=1)

        c.setFont(f_bold, 10.5)
        c.setFillColor(colors.HexColor("#0F172A"))
        c.drawString(24 * mm, sy - 7.5 * mm, title)
        c.setFont(f_mono, 8.3)
        c.setFillColor(colors.HexColor("#2563EB"))
        c.drawString(24 * mm, sy - 14.5 * mm, subj)

        c.setFont(f_reg, 9.2)
        c.setFillColor(colors.HexColor("#334155"))
        wrapped = wrap_text(c, body, f_reg, 9.2, w - 48 * mm)
        ly = sy - 22 * mm
        for line in wrapped:
            c.drawString(24 * mm, ly, line)
            ly -= 5.1 * mm

        sy -= box_h + 7 * mm

    # Quick best practices strip
    c.setFillColor(colors.HexColor("#EFF6FF"))
    c.setStrokeColor(colors.HexColor("#BFDBFE"))
    c.roundRect(18 * mm, 24 * mm, w - 36 * mm, 28 * mm, 3, stroke=1, fill=1)
    c.setFillColor(colors.HexColor("#1E3A8A"))
    c.setFont(f_bold, 9.5)
    c.drawString(24 * mm, 45 * mm, "QUICK INVOICING CHECKLIST")
    c.setFont(f_reg, 8.4)
    c.setFillColor(colors.HexColor("#1E293B"))
    tips = [
        "• Log every sent invoice in Income_Log immediately so your Dashboard overdue count stays accurate.",
        "• Collect 50% upfront on new fixed-fee projects — only begin work after deposit clears.",
        "• Send PDFs directly (never editable DOCs) with a clickable payment link when possible.",
    ]
    for i, t in enumerate(tips):
        c.drawString(24 * mm, 38.5 * mm - i * 5.2 * mm, t)

    draw_pdf_footer(c, w, h, 2, 2, "Freelance Invoice Template — Follow-Up Scripts", f_reg)
    c.save()


# ---------------------------------------------------------------------------
# 3. Build PDF: ForgeDesk_Client_Onboarding_Checklist.pdf (3-page A4)
# ---------------------------------------------------------------------------
def build_onboarding_pdf(out_path: Path) -> None:
    f_reg, f_bold, _ = register_pdf_fonts()
    w, h = A4
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setTitle("ForgeDesk Client Onboarding Checklist")

    phases = [
        (
            1,
            "PHASE 1  •  PROPOSAL, CONTRACT & DEPOSIT",
            "Run before putting a single project hour on the calendar",
            [
                ("Confirm decision-maker & billing contact", "Capture full legal company name, billing email, tax/VAT ID, and PO requirement."),
                ("Lock scope, deliverables & exclusions", "Write 3-5 concrete deliverables plus an explicit 'Out of Scope' bullet list to prevent creep."),
                ("Agree timeline & client feedback SLA", "Set milestone dates and state that feedback delays >3 business days shift final delivery."),
                ("Send signed agreement / SOW", "Cover IP transfer on final payment, revision cap (e.g. 2 rounds), kill fee, and confidentiality."),
                ("Collect upfront deposit (50% or Month 1)", "Record invoice in Income_Log as Sent, then flip to Paid once funds clear."),
                ("Create Client row in tracker", "Add company, rate, billing terms, and status = Active in the Clients sheet."),
                ("Send welcome email with next steps", "Share kickoff call link, shared folder URL, and working-hours / response-time expectations."),
            ],
            "Phase 1 Goal: Zero ambiguity, cleared deposit, and signed paperwork before kickoff.",
        ),
        (
            2,
            "PHASE 2  •  ACCESS, ASSETS & KICKOFF CALL",
            "Gather everything you need once so delivery stays fast and uninterrupted",
            [
                ("Provision shared workspace & folder structure", "Create folders: 01_Admin, 02_Brand_Assets, 03_Work_in_Progress, 04_Final_Deliverables."),
                ("Request brand assets & style guidelines", "Logos (SVG/PNG), fonts, color hex codes, photography, tone-of-voice doc, past winners."),
                ("Collect technical & tool access", "CMS, analytics, staging repo, Figma, or Slack channel (never receive passwords in plain email)."),
                ("Share pre-kickoff intake questionnaire", "Goals, target audience, 2-3 competitors, must-have features, and biggest risk to avoid."),
                ("Run 45-min kickoff meeting", "Review success metrics, walk through milestone dates, confirm communication cadence."),
                ("Send written recap within 24 hours", "Summarize decisions, open questions, owners, and next milestone date inside one email."),
                ("Set recurring check-in calendar invites", "Keep updates asynchronous (weekly Friday Loom/email) unless live review adds clear value."),
            ],
            "Phase 2 Goal: Complete access + aligned KPIs inside the first 5 business days.",
        ),
        (
            3,
            "PHASE 3  •  DELIVERY, OFFBOARDING & REFERRALS",
            "End every project professionally to maximize renewals and word-of-mouth",
            [
                ("Package final deliverables cleanly", "Export production-ready formats, label versions clearly, and remove scratch drafts."),
                ("Record short handover walkthrough video", "5-10 min screen recording explaining how to edit, maintain, or troubleshoot assets."),
                ("Confirm written sign-off / acceptance", "Get explicit email approval so project closes cleanly against agreed SOW."),
                ("Issue final invoice & update tracker", "Log final balance in Income_Log; move tax percentage into your Tax Reserve account."),
                ("Revoke temporary credentials", "Leave admin accounts clean and confirm ownership of all licenses/domains with client."),
                ("Ask for a brief testimonial or case study", "Request 2-3 specific sentences while satisfaction is highest (offer a draft quote option)."),
                ("Pitch next-phase retainer or check-in", "Schedule a 30-day post-launch check-in or offer a lightweight monthly maintenance option."),
            ],
            "Phase 3 Goal: Happy client, paid invoice, clean handover, and a repeatable referral engine.",
        ),
    ]

    for page_num, title, subtitle, items, goal in phases:
        # Header band
        c.setFillColor(colors.HexColor("#0F172A"))
        c.rect(0, h - 30 * mm, w, 30 * mm, stroke=0, fill=1)
        c.setFillColor(colors.HexColor("#2563EB"))
        c.rect(0, h - 31.5 * mm, w, 1.5 * mm, stroke=0, fill=1)

        c.setFillColor(colors.HexColor("#60A5FA"))
        c.setFont(f_bold, 8.5)
        c.drawString(18 * mm, h - 10.5 * mm, "FORGEDESK  •  CLIENT ONBOARDING WORKBOOK")
        c.setFillColor(colors.white)
        c.setFont(f_bold, 16)
        c.drawString(18 * mm, h - 18.5 * mm, title)
        c.setFillColor(colors.HexColor("#CBD5E1"))
        c.setFont(f_reg, 9.2)
        c.drawString(18 * mm, h - 25 * mm, subtitle)

        # Mini project header strip
        if page_num == 1:
            sy = h - 41 * mm
            c.setFillColor(colors.HexColor("#EFF6FF"))
            c.setStrokeColor(colors.HexColor("#BFDBFE"))
            c.roundRect(18 * mm, sy - 11 * mm, w - 36 * mm, 13 * mm, 2, stroke=1, fill=1)
            c.setFillColor(colors.HexColor("#1E293B"))
            c.setFont(f_bold, 8.5)
            c.drawString(22 * mm, sy - 5.2 * mm, "Client: ____________________________")
            c.drawString(90 * mm, sy - 5.2 * mm, "Project: ____________________________")
            c.drawString(154 * mm, sy - 5.2 * mm, "Start: ____________")
            y = sy - 20 * mm
        else:
            y = h - 42 * mm

        # Checklist items
        for idx, (heading, desc) in enumerate(items):
            bh = 21.5 * mm
            c.setFillColor(colors.HexColor("#F8FAFC") if idx % 2 == 1 else colors.white)
            c.setStrokeColor(colors.HexColor("#CBD5E1"))
            c.setLineWidth(0.6)
            c.roundRect(18 * mm, y - bh, w - 36 * mm, bh, 2.5, stroke=1, fill=1)

            # Vector checkbox
            c.setStrokeColor(colors.HexColor("#2563EB"))
            c.setLineWidth(1.2)
            c.setFillColor(colors.white)
            c.roundRect(23 * mm, y - bh / 2 - 2.6 * mm, 5.2 * mm, 5.2 * mm, 1, stroke=1, fill=1)

            c.setFillColor(colors.HexColor("#0F172A"))
            c.setFont(f_bold, 10)
            c.drawString(32 * mm, y - 7.5 * mm, heading)
            c.setFillColor(colors.HexColor("#475569"))
            c.setFont(f_reg, 8.6)
            lines = wrap_text(c, desc, f_reg, 8.6, w - 58 * mm)
            ly = y - 13 * mm
            for line in lines[:2]:
                c.drawString(32 * mm, ly, line)
                ly -= 4.2 * mm

            # Owner / Date slot right side
            c.setFont(f_reg, 7.2)
            c.setFillColor(colors.HexColor("#94A3B8"))
            c.drawRightString(w - 22 * mm, y - 7 * mm, "Date: ____ / ____")
            y -= bh + 3.6 * mm

        # Goal / Sign-off box at bottom
        c.setFillColor(colors.HexColor("#0F172A"))
        c.roundRect(18 * mm, 24 * mm, w - 36 * mm, 16 * mm, 3, stroke=0, fill=1)
        c.setFillColor(colors.HexColor("#38BDF8"))
        c.setFont(f_bold, 8.2)
        c.drawString(23 * mm, 34 * mm, "MILESTONE CHECK")
        c.setFillColor(colors.white)
        c.setFont(f_reg, 9.2)
        c.drawString(23 * mm, 28 * mm, goal)

        draw_pdf_footer(c, w, h, page_num, 3, "Freelance Client Onboarding Checklist", f_reg)
        c.showPage()

    c.save()


# ---------------------------------------------------------------------------
# 4. Build Store Cover Thumbnail: preview_cover.png (1280x720)
# ---------------------------------------------------------------------------
def build_cover_png(out_path: Path, sample_math: dict | None = None) -> None:
    W, H = 1280, 720
    img = Image.new("RGB", (W, H), "#0B1220")
    draw = ImageDraw.Draw(img, "RGBA")

    # Subtle architectural grid
    for x in range(0, W, 64):
        draw.line([(x, 0), (x, H)], fill=(59, 130, 246, 18), width=1)
    for y in range(0, H, 64):
        draw.line([(0, y), (W, y)], fill=(59, 130, 246, 18), width=1)

    # Soft radial-style glow ellipses
    draw.ellipse((740, -140, 1460, 580), fill=(37, 99, 235, 52))
    draw.ellipse((-120, 420, 520, 960), fill=(6, 182, 212, 34))

    # Left column typography
    f_badge = get_pil_font(17, bold=True)
    f_title = get_pil_font(56, bold=True)
    f_sub = get_pil_font(23, bold=False)
    f_feat = get_pil_font(21, bold=False)
    f_price = get_pil_font(30, bold=True)
    f_small = get_pil_font(15, bold=True)
    f_mono = get_pil_font(14, bold=True, mono=True)

    # Top pill badge
    draw.rounded_rectangle((68, 58, 330, 96), radius=19, fill=(37, 99, 235, 48), outline=(96, 165, 250, 180), width=2)
    draw.text((88, 67), "FORGEDESK  •  CLIENT OPS", fill="#93C5FD", font=f_badge)

    # Title
    draw.text((68, 128), "Freelance Client", fill="#F8FAFC", font=f_title)
    draw.text((68, 194), "Ops Kit", fill="#60A5FA", font=f_title)

    # Subtitle
    draw.text((68, 274), "Track revenue, invoices, clients & tax reserves", fill="#CBD5E1", font=f_sub)
    draw.text((68, 306), "without monthly SaaS bloat.", fill="#CBD5E1", font=f_sub)

    # Real feature bullets
    features = [
        "Multi-sheet Excel Tracker (real formulas + charts)",
        "Print-ready A4 Invoice Template + Follow-up Scripts",
        "3-Phase Client Onboarding Checklist PDF",
        "Editable sample data + Buyer Quick-Start Guide",
    ]
    fy = 374
    for feat in features:
        draw.ellipse((70, fy + 6, 86, fy + 22), fill="#10B981")
        draw.text((100, fy), feat, fill="#E2E8F0", font=f_feat)
        fy += 46

    # Bottom price + format bar
    draw.rounded_rectangle((68, 594, 240, 654), radius=12, fill="#2563EB")
    draw.text((92, 606), "$12 USD", fill="#FFFFFF", font=f_price)
    draw.text((262, 613), "One-time purchase  •  .XLSX + 2 PDFs  •  Instant ZIP", fill="#94A3B8", font=f_small)

    # Right column: crisp stylized dashboard mockup card
    cx1, cy1, cx2, cy2 = 740, 88, 1212, 632
    draw.rounded_rectangle((cx1 + 10, cy1 + 14, cx2 + 10, cy2 + 14), radius=18, fill=(0, 0, 0, 110))
    draw.rounded_rectangle((cx1, cy1, cx2, cy2), radius=18, fill="#111C31", outline="#2E446E", width=2)

    # Mockup header bar
    draw.rounded_rectangle((cx1, cy1, cx2, cy1 + 48), radius=18, fill="#182744")
    draw.rectangle((cx1, cy1 + 30, cx2, cy1 + 48), fill="#182744")
    for idx, col in enumerate(["#F43F5E", "#F59E0B", "#10B981"]):
        draw.ellipse((cx1 + 20 + idx * 18, cy1 + 18, cx1 + 30 + idx * 18, cy1 + 28), fill=col)
    draw.text((cx1 + 82, cy1 + 15), "ForgeDesk_Freelance_Ops_Tracker.xlsx", fill="#CBD5E1", font=f_mono)

    # KPI mini cards (wired directly to actual sample data!)
    sm = sample_math or {"sample_paid_income": 40325, "sample_total_expenses": 3250, "sample_net_profit": 37075}
    kpis = [
        ("PAID REV", f"${sm['sample_paid_income']:,.0f}", "#10B981"),
        ("EXPENSES", f"${sm['sample_total_expenses']:,.0f}", "#F43F5E"),
        ("NET PROFIT", f"${sm['sample_net_profit']:,.0f}", "#60A5FA"),
    ]
    kx = cx1 + 22
    for lbl, val, acc in kpis:
        draw.rounded_rectangle((kx, cy1 + 68, kx + 136, cy1 + 144), radius=10, fill="#1A2945", outline="#2A3E63", width=1)
        draw.rectangle((kx, cy1 + 68, kx + 4, cy1 + 144), fill=acc)
        draw.text((kx + 14, cy1 + 80), lbl, fill="#94A3B8", font=f_small)
        draw.text((kx + 14, cy1 + 104), val, fill="#F8FAFC", font=get_pil_font(22, bold=True))
        kx += 146

    # Mini bar chart area
    draw.rounded_rectangle((cx1 + 22, cy1 + 162, cx2 - 22, cy1 + 362), radius=10, fill="#0D1627", outline="#243554", width=1)
    draw.text((cx1 + 38, cy1 + 176), "MONTHLY INCOME VS. EXPENSES", fill="#94A3B8", font=f_small)
    bar_vals = [(0.56, 0.08), (0.52, 0.10), (0.72, 0.24), (0.58, 0.12), (0.50, 0.18), (0.34, 0.15), (0.32, 0.10), (0.28, 0.14), (0.26, 0.09)]
    bx = cx1 + 42
    base_y = cy1 + 338
    max_bh = 128
    for inc_r, exp_r in bar_vals:
        ih = int(max_bh * inc_r)
        eh = max(6, int(max_bh * exp_r))
        draw.rounded_rectangle((bx, base_y - ih, bx + 16, base_y), radius=3, fill="#3B82F6")
        draw.rounded_rectangle((bx + 20, base_y - eh, bx + 32, base_y), radius=3, fill="#F43F5E")
        bx += 42

    # Mini PDF preview pills at bottom of mockup
    draw.rounded_rectangle((cx1 + 22, cy1 + 382, cx1 + 228, cy2 - 22), radius=10, fill="#1A2945", outline="#2A3E63", width=1)
    draw.text((cx1 + 36, cy1 + 396), "PDF #1  •  2 PAGES", fill="#60A5FA", font=f_small)
    draw.text((cx1 + 36, cy1 + 422), "Invoice Template", fill="#F8FAFC", font=get_pil_font(20, bold=True))
    draw.text((cx1 + 36, cy1 + 452), "+ 4 Follow-up Scripts", fill="#CBD5E1", font=f_small)
    draw.text((cx1 + 36, cy1 + 478), "Print-ready A4 Vector", fill="#94A3B8", font=f_small)

    draw.rounded_rectangle((cx1 + 244, cy1 + 382, cx2 - 22, cy2 - 22), radius=10, fill="#1A2945", outline="#2A3E63", width=1)
    draw.text((cx1 + 258, cy1 + 396), "PDF #2  •  3 PAGES", fill="#10B981", font=f_small)
    draw.text((cx1 + 258, cy1 + 422), "Onboarding Kit", fill="#F8FAFC", font=get_pil_font(20, bold=True))
    draw.text((cx1 + 258, cy1 + 452), "21 Action Checkboxes", fill="#CBD5E1", font=f_small)
    draw.text((cx1 + 258, cy1 + 478), "3-Phase Workflow", fill="#94A3B8", font=f_small)

    img.save(out_path, "PNG", optimize=True)


# ---------------------------------------------------------------------------
# 5. Buyer Quick-Start & Zip Packaging + Verification
# ---------------------------------------------------------------------------
QUICKSTART_CONTENT = """# ForgeDesk — Freelance Client Ops Kit (Quick Start)

Thank you for purchasing the **Freelance Client Ops Kit v1.0**!

## What's Inside This ZIP
1. `ForgeDesk_Freelance_Ops_Tracker.xlsx` — 5-sheet Excel workbook (works in Microsoft Excel, LibreOffice Calc, and Google Sheets).
2. `ForgeDesk_Invoice_Template.pdf` — 2-page print-ready A4 invoice layout + 4 polite-to-firm payment follow-up email scripts.
3. `ForgeDesk_Client_Onboarding_Checklist.pdf` — 3-page A4 client onboarding workbook covering Proposal/Contract, Access/Kickoff, and Delivery/Offboarding.
4. `BUYER_QUICK_START.md` — this guide.

## 5-Minute Setup
1. **Make a master backup copy** of `ForgeDesk_Freelance_Ops_Tracker.xlsx` before editing.
2. Open the workbook and check the **Dashboard** — realistic `[SAMPLE]` entries are pre-loaded so you can see formulas and charts working right away.
3. Clear the `[SAMPLE]` rows inside **Income_Log**, **Expense_Log**, **Clients**, and **Tax_Reserve** (do **not** delete Column C `Month` formulas in Income/Expense logs, or Columns I–K formulas in Clients).
4. Set your estimated tax percentages in **Tax_Reserve** cells `B7:B9` and starting balance in `B11`.
5. Keep client names identical between **Clients (Col B)** and **Income_Log (Col D)** so live balances auto-calculate.

## Notes
- Only rows with Status = `Paid` count toward **Collected Revenue** on the Dashboard.
- `Tax_Reserve` is a planning estimator, **not** legal or tax advice. Verify rates and filing dates with your accountant or local tax authority.
- All formulas use standard Excel 2010+ syntax (`SUM`, `SUMIF`, `SUMIFS`, `COUNTIF`, `IF`, `IFERROR`) for broad compatibility.

Questions or feedback? Contact ForgeDesk support via the store page where you purchased this kit.
"""


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_workbook(xlsx_path: Path) -> dict:
    wb = load_workbook(xlsx_path, data_only=False)
    bad_tokens = ("#REF!", "#NAME?", "#VALUE!", "#DIV/0!", "XLOOKUP", "LET(", "LAMBDA(", "UNIQUE(")
    formula_count = 0
    errors = []
    sheet_summary = {}
    for name in wb.sheetnames:
        ws = wb[name]
        s_formulas = 0
        for row in ws.iter_rows(values_only=True):
            for val in row:
                if isinstance(val, str) and val.startswith("="):
                    formula_count += 1
                    s_formulas += 1
                    for tok in bad_tokens:
                        if tok in val:
                            errors.append(f"{name}: forbidden token {tok} in {val}")
        sheet_summary[name] = {"rows": ws.max_row, "cols": ws.max_column, "formulas": s_formulas, "charts": len(ws._charts)}
    if errors:
        raise ValueError(f"Workbook verification failed: {errors}")
    return {"sheets": sheet_summary, "total_formulas": formula_count, "verified_no_bad_tokens": True}


def main() -> None:
    xlsx_path = OUTPUT_DIR / XLSX_NAME
    inv_pdf_path = OUTPUT_DIR / INVOICE_PDF_NAME
    onb_pdf_path = OUTPUT_DIR / ONBOARD_PDF_NAME
    cover_path = OUTPUT_DIR / COVER_NAME
    qs_path = OUTPUT_DIR / QUICKSTART_NAME
    zip_path = OUTPUT_DIR / ZIP_NAME

    sample_math = build_excel(xlsx_path)
    build_invoice_pdf(inv_pdf_path)
    build_onboarding_pdf(onb_pdf_path)
    build_cover_png(cover_path, sample_math)
    qs_path.write_text(QUICKSTART_CONTENT, encoding="utf-8")

    # Package buyer deliverable zip (deterministic timestamps)
    pack_files = [xlsx_path, inv_pdf_path, onb_pdf_path, qs_path]
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in pack_files:
            zi = zipfile.ZipInfo(filename=p.name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(zi, p.read_bytes())

    # Verify workbook, PDFs, zip
    wb_check = verify_workbook(xlsx_path)
    for pdf in (inv_pdf_path, onb_pdf_path):
        head = pdf.read_bytes()[:5]
        assert head == b"%PDF-", f"Invalid PDF header in {pdf}"
    with zipfile.ZipFile(zip_path, "r") as zf:
        bad = zf.testzip()
        assert bad is None, f"Corrupt zip member: {bad}"
        zip_members = zf.namelist()
        assert len(zip_members) == len(pack_files)

    all_outputs = [xlsx_path, inv_pdf_path, onb_pdf_path, cover_path, qs_path, zip_path]
    manifest = {
        "product": PRODUCT_NAME,
        "sku": "T007",
        "version": PRODUCT_VERSION,
        "price_usd": 12,
        "built_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "files": [
            {"name": p.name, "size_bytes": p.stat().st_size, "sha256": sha256_file(p)}
            for p in all_outputs
        ],
        "zip_contents": zip_members,
        "excel_verification": wb_check,
        "sample_arithmetic_check": sample_math,
    }
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[OK] Built {PRODUCT_NAME} -> {zip_path} ({zip_path.stat().st_size:,} bytes)")
    print(f"     Excel formulas verified: {wb_check['total_formulas']} | Sheets: {list(wb_check['sheets'].keys())}")


if __name__ == "__main__":
    main()
