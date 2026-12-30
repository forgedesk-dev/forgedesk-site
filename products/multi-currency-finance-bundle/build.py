"""
ForgeDesk — Multi-Currency Finance Bundle (T019, Flagship $19) Builder
Generates:
  - ForgeDesk_MultiCurrency_Profit_Dashboard.xlsx (7 formula-driven sheets +
    native Excel charts + high-DPI embedded matplotlib visual)
  - ForgeDesk_QuickStart_Guide.pdf (3-page A4 illustrated guide)
  - preview_cover.png (1280x720 flagship store cover)
  - BUYER_QUICK_START.md
  - ForgeDesk_MultiCurrency_Finance_Bundle_v1.zip
  - ./manifest.json summarizing produced files, hashes & verification checks

Run with:
    python build.py
"""

from __future__ import annotations

import hashlib
import io
import json
import zipfile
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.drawing.image import Image as XLImage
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
# Paths & Brand Palette
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

PRODUCT_NAME = "Multi-Currency Freelance & Indie Finance Bundle"
PRODUCT_VERSION = "v1.0"
ZIP_NAME = "ForgeDesk_MultiCurrency_Finance_Bundle_v1.zip"
XLSX_NAME = "ForgeDesk_MultiCurrency_Profit_Dashboard.xlsx"
PDF_NAME = "ForgeDesk_QuickStart_Guide.pdf"
COVER_NAME = "preview_cover.png"
QUICKSTART_NAME = "BUYER_QUICK_START.md"
CHART_PNG_NAME = "_dashboard_visual.png"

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
VIOLET = "7C3AED"
SLATE_BG = "F8FAFC"
BORDER_HEX = "CBD5E1"
MUTED_HEX = "64748B"
TEXT_HEX = "0F172A"


# ---------------------------------------------------------------------------
# Font Helpers
# ---------------------------------------------------------------------------
def _find_font(candidates: list[str]) -> str | None:
    for d in (Path(r"C:\Windows\Fonts"), Path("/usr/share/fonts"), Path("/Library/Fonts")):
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
    return ImageFont.truetype(path, size) if path else ImageFont.load_default()


def register_pdf_fonts() -> tuple[str, str, str]:
    reg_path = _find_font(["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"])
    bold_path = _find_font(["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"])
    mono_path = _find_font(["consola.ttf", "DejaVuSansMono.ttf"])
    try:
        if reg_path and bold_path:
            pdfmetrics.registerFont(TTFont("FD-Sans", reg_path))
            pdfmetrics.registerFont(TTFont("FD-Sans-Bold", bold_path))
            mono = "Courier"
            if mono_path:
                pdfmetrics.registerFont(TTFont("FD-Mono", mono_path))
                mono = "FD-Mono"
            return "FD-Sans", "FD-Sans-Bold", mono
    except Exception:
        pass
    return "Helvetica", "Helvetica-Bold", "Courier"


# ---------------------------------------------------------------------------
# Excel Styles
# ---------------------------------------------------------------------------
FONT_FAMILY = "Calibri"
THIN = Side(style="thin", color=BORDER_HEX)
MED_BLUE = Side(style="medium", color=BLUE)
MED_NAVY = Side(style="medium", color=NAVY)
DOUBLE_NAVY = Side(style="double", color=NAVY)

B_CELL = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
B_HDR = Border(left=THIN, right=THIN, top=MED_NAVY, bottom=MED_BLUE)
B_TOT = Border(left=THIN, right=THIN, top=THIN, bottom=DOUBLE_NAVY)

F_TITLE = Font(name=FONT_FAMILY, size=17, bold=True, color="FFFFFF")
F_SUB = Font(name=FONT_FAMILY, size=9.5, color="CBD5E1")
F_SEC = Font(name=FONT_FAMILY, size=11, bold=True, color=NAVY)
F_HDR = Font(name=FONT_FAMILY, size=9.5, bold=True, color="FFFFFF")
F_BODY = Font(name=FONT_FAMILY, size=9.5, color=TEXT_HEX)
F_BODY_B = Font(name=FONT_FAMILY, size=9.5, bold=True, color=TEXT_HEX)
F_INPUT = Font(name=FONT_FAMILY, size=9.5, bold=True, color=BLUE)
F_MUTED = Font(name=FONT_FAMILY, size=8.8, italic=True, color=MUTED_HEX)
F_NOTE = Font(name=FONT_FAMILY, size=8.8, color="1E3A8A")
F_KPI_LBL = Font(name=FONT_FAMILY, size=8.5, bold=True, color=MUTED_HEX)
F_TOTAL = Font(name=FONT_FAMILY, size=9.5, bold=True, color=NAVY)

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

AL_L = Alignment(horizontal="left", vertical="center", wrap_text=True)
AL_C = Alignment(horizontal="center", vertical="center", wrap_text=True)
AL_R = Alignment(horizontal="right", vertical="center", wrap_text=True)

FMT_CUR = '#,##0.00;(#,##0.00);"-"'
FMT_CUR_INT = '#,##0;(#,##0);"-"'
FMT_FX = "0.0000"
FMT_PCT = "0.0%"
FMT_DATE = "yyyy-mm-dd"


def banner(ws, max_col: int, title: str, subtitle: str) -> None:
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max_col)
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max_col)
    for c in range(1, max_col + 1):
        ws.cell(1, c).fill = FILL_NAVY
        ws.cell(2, c).fill = FILL_NAVY_MID
    t = ws.cell(1, 1, title)
    t.font = F_TITLE
    t.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    s = ws.cell(2, 1, subtitle)
    s.font = F_SUB
    s.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 33
    ws.row_dimensions[2].height = 19


def note_strip(ws, row: int, max_col: int, text: str) -> None:
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=max_col)
    for c in range(1, max_col + 1):
        ws.cell(row, c).fill = FILL_BLUE_PALE
        ws.cell(row, c).border = Border(
            top=THIN, bottom=THIN,
            left=MED_BLUE if c == 1 else None,
            right=THIN if c == max_col else None,
        )
    cell = ws.cell(row, 1, text)
    cell.font = F_NOTE
    cell.alignment = Alignment(horizontal="left", vertical="center", indent=1, wrap_text=True)
    ws.row_dimensions[row].height = 24


def prep_sheet(ws, landscape: bool = True) -> None:
    ws.views.sheetView[0].showGridLines = False
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE if landscape else ws.ORIENTATION_PORTRAIT
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0


# ---------------------------------------------------------------------------
# Sample Data (Clearly Marked Manual Snapshot Rates & Editable Samples)
# ---------------------------------------------------------------------------
FX_TABLE = [
    ("USD", "US Dollar", 1.0000, date(2026, 12, 1), "Base currency (1.0000)"),
    ("EUR", "Euro", 1.0850, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("GBP", "British Pound", 1.2700, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("CAD", "Canadian Dollar", 0.7250, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("AUD", "Australian Dollar", 0.6500, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("INR", "Indian Rupee", 0.0119, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("JPY", "Japanese Yen", 0.0066, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("SGD", "Singapore Dollar", 0.7450, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("CHF", "Swiss Franc", 1.1350, date(2026, 12, 1), "Manual snapshot — update monthly"),
    ("AED", "UAE Dirham", 0.2723, date(2026, 12, 1), "Manual snapshot — update monthly"),
]
FX_MAP = {code: rate for code, _, rate, _, _ in FX_TABLE}

# (id, inv_date, due_date, client, desc, currency, orig_amt, fee_pct, status, method, notes)
INVOICES_DATA = [
    ("MC-2601", date(2026, 1, 8), date(2026, 1, 23), "Northwind US", "Design System Sprint", "USD", 3800.00, 0.029, "Paid", "Stripe", "[SAMPLE]"),
    ("MC-2602", date(2026, 1, 24), date(2026, 2, 8), "Alpenhaus GmbH", "SaaS Landing Redesign", "EUR", 2900.00, 0.010, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2603", date(2026, 2, 11), date(2026, 3, 13), "Thames Digital", "Checkout UX Audit", "GBP", 2100.00, 0.010, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2604", date(2026, 2, 26), date(2026, 3, 13), "MapleLeaf SaaS", "Monthly Growth Retainer", "CAD", 3400.00, 0.012, "Paid", "Wire", "[SAMPLE]"),
    ("MC-2605", date(2026, 3, 9), date(2026, 3, 24), "Northwind US", "Marketing Analytics Setup", "USD", 4200.00, 0.005, "Paid", "ACH", "[SAMPLE]"),
    ("MC-2606", date(2026, 3, 25), date(2026, 4, 9), "Pacific Koala Pty", "Onboarding Email Flows", "AUD", 3600.00, 0.012, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2607", date(2026, 4, 14), date(2026, 4, 29), "Alpenhaus GmbH", "Docs Site Overhaul", "EUR", 3200.00, 0.010, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2608", date(2026, 4, 28), date(2026, 5, 13), "Lotus Cloud Pvt", "API Integration Advisory", "INR", 240000.00, 0.015, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2609", date(2026, 5, 12), date(2026, 5, 27), "Meridian SG", "Admin Dashboard UI", "SGD", 4800.00, 0.012, "Paid", "Wire", "[SAMPLE]"),
    ("MC-2610", date(2026, 5, 29), date(2026, 6, 13), "Northwind US", "Q2 Conversion Sprint", "USD", 3600.00, 0.029, "Paid", "Stripe", "[SAMPLE]"),
    ("MC-2611", date(2026, 6, 10), date(2026, 6, 25), "Sakura Retail JP", "Performance Audit", "JPY", 480000.00, 0.015, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2612", date(2026, 6, 26), date(2026, 7, 11), "Thames Digital", "Pricing Page Testing", "GBP", 1950.00, 0.010, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2613", date(2026, 7, 15), date(2026, 7, 30), "MapleLeaf SaaS", "Q3 Retainer Installment", "CAD", 3800.00, 0.012, "Paid", "Wire", "[SAMPLE]"),
    ("MC-2614", date(2026, 8, 12), date(2026, 8, 27), "Alpenhaus GmbH", "Mobile App Polish", "EUR", 3500.00, 0.010, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2615", date(2026, 9, 9), date(2026, 9, 24), "Northwind US", "Annual Design Audit", "USD", 5100.00, 0.005, "Paid", "ACH", "[SAMPLE]"),
    ("MC-2616", date(2026, 9, 28), date(2026, 10, 13), "Pacific Koala Pty", "Retention Campaign", "AUD", 2900.00, 0.012, "Paid", "Wise", "[SAMPLE]"),
    ("MC-2617", date(2026, 10, 18), date(2026, 11, 2), "Thames Digital", "Accessibility Remediation", "GBP", 2400.00, 0.010, "Sent", "Wise", "[SAMPLE] Open AR"),
    ("MC-2618", date(2026, 11, 5), date(2026, 11, 20), "Meridian SG", "Q4 Dashboard Add-On", "SGD", 3200.00, 0.012, "Overdue", "Wire", "[SAMPLE] Follow up"),
    ("MC-2619", date(2026, 11, 22), date(2026, 12, 7), "Alpenhaus GmbH", "Year-End Design Support", "EUR", 1800.00, 0.010, "Sent", "Wise", "[SAMPLE] Open AR"),
    ("MC-2620", date(2026, 12, 4), date(2027, 1, 3), "Northwind US", "Q1 2027 Kickoff Deposit", "USD", 2500.00, 0.029, "Draft", "Stripe", "[SAMPLE] Pending SOW"),
]

# (id, date, vendor, desc, category, currency, orig_amt, deductible, method, notes)
EXPENSES_DATA = [
    ("EX-101", date(2026, 1, 4), "Figma", "Team Design Seat", "Software & SaaS", "USD", 15.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-102", date(2026, 1, 6), "Google Workspace", "Business Email & Drive", "Software & SaaS", "USD", 18.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-103", date(2026, 1, 15), "Hetzner", "EU Dev Server", "Cloud & Hosting", "EUR", 42.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-104", date(2026, 2, 5), "Devon Park", "Frontend Contractor", "Contractors", "CAD", 1400.00, "Yes", "Wise", "[SAMPLE]"),
    ("EX-105", date(2026, 2, 20), "Cloudflare", "Workers & DNS", "Cloud & Hosting", "USD", 25.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-106", date(2026, 3, 7), "Wise", "FX & Wire Transfer Fees", "Bank & FX Charges", "USD", 48.00, "Yes", "Auto", "[SAMPLE]"),
    ("EX-107", date(2026, 3, 18), "Klara Weber", "German Copy Localization", "Contractors", "EUR", 620.00, "Yes", "Wise", "[SAMPLE]"),
    ("EX-108", date(2026, 4, 3), "Adobe CC", "Creative Suite Monthly", "Software & SaaS", "USD", 59.99, "Yes", "Card", "[SAMPLE]"),
    ("EX-109", date(2026, 4, 22), "Airtable / Notion", "Ops Workspaces", "Software & SaaS", "USD", 32.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-110", date(2026, 5, 9), "Harbor Tax LLP", "International Tax Filing", "Legal & Accounting", "GBP", 450.00, "Yes", "Wire", "[SAMPLE]"),
    ("EX-111", date(2026, 5, 21), "LinkedIn Ads", "B2B Lead Test", "Marketing", "USD", 380.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-112", date(2026, 6, 4), "Rohan Desai", "QA Automation Sprint", "Contractors", "INR", 48000.00, "Yes", "Wise", "[SAMPLE]"),
    ("EX-113", date(2026, 6, 18), "WeWork", "Client Meeting Passes", "Travel & Office", "GBP", 190.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-114", date(2026, 7, 2), "AWS", "Prod Buckets & RDS", "Cloud & Hosting", "USD", 134.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-115", date(2026, 7, 25), "Eurostar", "Client Workshop Rail", "Travel & Office", "EUR", 215.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-116", date(2026, 8, 11), "Devon Park", "UI Component Build", "Contractors", "CAD", 1250.00, "Yes", "Wise", "[SAMPLE]"),
    ("EX-117", date(2026, 8, 29), "Wise", "FX Conversion Spreads", "Bank & FX Charges", "USD", 64.50, "Yes", "Auto", "[SAMPLE]"),
    ("EX-118", date(2026, 9, 14), "Xero", "Annual Bookkeeping App", "Legal & Accounting", "USD", 290.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-119", date(2026, 10, 6), "Google Ads", "Retargeting Test", "Marketing", "USD", 260.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-120", date(2026, 10, 20), "Hetzner", "EU Staging Cluster", "Cloud & Hosting", "EUR", 55.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-121", date(2026, 11, 8), "Linear + Vercel", "Engineering Tooling", "Software & SaaS", "USD", 36.00, "Yes", "Card", "[SAMPLE]"),
    ("EX-122", date(2026, 11, 19), "Personal Dinner", "Non-deductible example", "Other", "USD", 45.00, "No", "Card", "[SAMPLE]"),
]

EXP_CATEGORIES = [
    "Software & SaaS",
    "Contractors",
    "Cloud & Hosting",
    "Marketing",
    "Travel & Office",
    "Legal & Accounting",
    "Bank & FX Charges",
    "Other",
]


# ---------------------------------------------------------------------------
# Compute exact sample cross-check math (used by matplotlib visual + manifest)
# ---------------------------------------------------------------------------
def compute_sample_analytics() -> dict:
    rev_by_currency: dict[str, float] = defaultdict(float)
    monthly_net_rev = [0.0] * 12
    monthly_fees = [0.0] * 12
    monthly_exp = [0.0] * 12
    paid_gross_base = 0.0
    paid_fees_base = 0.0
    open_ar_base = 0.0

    for row in INVOICES_DATA:
        _, inv_dt, _, _, _, cur, amt, fee_pct, status, _, _ = row
        base = amt * FX_MAP[cur]
        if status == "Paid":
            fee = base * fee_pct
            paid_gross_base += base
            paid_fees_base += fee
            rev_by_currency[cur] += base
            monthly_net_rev[inv_dt.month - 1] += (base - fee)
            monthly_fees[inv_dt.month - 1] += fee
        elif status in ("Sent", "Overdue"):
            open_ar_base += base

    exp_total_base = 0.0
    exp_ded_base = 0.0
    for row in EXPENSES_DATA:
        _, dt, _, _, _, cur, amt, ded, _, _ = row
        base = amt * FX_MAP[cur]
        exp_total_base += base
        if ded == "Yes":
            exp_ded_base += base
        monthly_exp[dt.month - 1] += base

    net_rev = paid_gross_base - paid_fees_base
    op_profit = net_rev - exp_total_base
    return {
        "paid_gross_base": round(paid_gross_base, 2),
        "paid_fees_base": round(paid_fees_base, 2),
        "net_revenue_base": round(net_rev, 2),
        "expenses_base": round(exp_total_base, 2),
        "deductible_base": round(exp_ded_base, 2),
        "operating_profit_base": round(op_profit, 2),
        "open_receivables_base": round(open_ar_base, 2),
        "rev_by_currency": {k: round(v, 2) for k, v in sorted(rev_by_currency.items(), key=lambda kv: -kv[1])},
        "monthly_net_rev": [round(x, 2) for x in monthly_net_rev],
        "monthly_exp": [round(x, 2) for x in monthly_exp],
    }


# ---------------------------------------------------------------------------
# High-DPI Matplotlib Visual embedded on Dashboard
# ---------------------------------------------------------------------------
def build_dashboard_visual(out_png: Path, analytics: dict) -> None:
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.2, 3.6), dpi=160, gridspec_kw={"width_ratios": [1.05, 1.35]})
    fig.patch.set_facecolor("#FFFFFF")

    # Left: Revenue by Currency horizontal bar/donut -> crisp donut
    items = list(analytics["rev_by_currency"].items())
    labels = [k for k, _ in items]
    vals = [v for _, v in items]
    palette = ["#2563EB", "#06B6D4", "#10B981", "#7C3AED", "#F59E0B", "#E11D48", "#0284C7", "#64748B"]
    wedges, _ = ax1.pie(vals, startangle=140, colors=palette[: len(vals)], wedgeprops=dict(width=0.44, edgecolor="#FFFFFF", linewidth=1.6))
    total = sum(vals)
    ax1.text(0, 0.06, f"${total/1000:.1f}k", ha="center", va="center", fontsize=12, fontweight="bold", color="#0F172A")
    ax1.text(0, -0.17, "Paid Base", ha="center", va="center", fontsize=7.5, color="#64748B")
    ax1.set_title("Revenue Mix by Currency (Snapshot)", fontsize=10, fontweight="bold", color="#0F172A", pad=8)
    leg_labels = [f"{k}  {v/total*100:.0f}%" for k, v in items]
    ax1.legend(wedges, leg_labels, loc="center left", bbox_to_anchor=(0.94, 0.5), frameon=False, fontsize=7.5)

    # Right: Profit Waterfall Snapshot
    gross = analytics["paid_gross_base"]
    fees = analytics["paid_fees_base"]
    exp = analytics["expenses_base"]
    tax = max(0.0, analytics["operating_profit_base"] * 0.28)
    take_home = analytics["operating_profit_base"] - tax

    wf_labels = ["Gross\nPaid", "FX/Pay\nFees", "OpEx\nCosts", "Tax\nReserve", "Take-Home\nCash"]
    wf_bottoms = [0, gross - fees, gross - fees - exp, gross - fees - exp - tax, 0]
    wf_heights = [gross, fees, exp, tax, take_home]
    wf_colors = ["#2563EB", "#F59E0B", "#E11D48", "#7C3AED", "#059669"]

    xs = np.arange(len(wf_labels))
    bars = ax2.bar(xs, wf_heights, bottom=wf_bottoms, color=wf_colors, width=0.58, edgecolor="#FFFFFF", linewidth=0.8)
    for idx, (b, h_val, bot) in enumerate(zip(bars, wf_heights, wf_bottoms)):
        top = bot + h_val
        txt = f"${h_val/1000:.1f}k" if idx in (0, 4) else f"-${h_val/1000:.1f}k"
        ax2.text(b.get_x() + b.get_width() / 2, top + gross * 0.025, txt, ha="center", va="bottom", fontsize=7.8, fontweight="bold", color="#0F172A")

    ax2.set_xticks(xs)
    ax2.set_xticklabels(wf_labels, fontsize=8, color="#334155")
    ax2.set_ylim(0, gross * 1.18)
    ax2.yaxis.set_major_formatter(plt.FuncFormatter(lambda x, _: f"${x/1000:.0f}k"))
    ax2.tick_params(axis="y", labelsize=7.5, colors="#64748B")
    ax2.grid(axis="y", linestyle="--", alpha=0.35, color="#CBD5E1")
    ax2.set_axisbelow(True)
    for spine in ("top", "right"):
        ax2.spines[spine].set_visible(False)
    for spine in ("left", "bottom"):
        ax2.spines[spine].set_color("#CBD5E1")
    ax2.set_title("Profit Bridge Snapshot (Demo Data, 28% Tax Est.)", fontsize=10, fontweight="bold", color="#0F172A", pad=8)

    plt.tight_layout(w_pad=2.4)
    fig.savefig(out_png, dpi=160, facecolor="#FFFFFF", bbox_inches="tight")
    plt.close(fig)


# ---------------------------------------------------------------------------
# Build Flagship Excel Workbook
# ---------------------------------------------------------------------------
def build_excel(out_path: Path, chart_png: Path) -> None:
    wb = Workbook()

    ws_dash = wb.active
    ws_dash.title = "Dashboard"
    ws_fx = wb.create_sheet("FX_Settings")
    ws_inv = wb.create_sheet("Invoices_Receivables")
    ws_exp = wb.create_sheet("Expenses_MultiCurrency")
    ws_pl = wb.create_sheet("Monthly_PL")
    ws_tax = wb.create_sheet("Tax_Reserve_Summary")
    ws_cf = wb.create_sheet("Cashflow_Forecast")

    for ws, col in [
        (ws_dash, BLUE), (ws_fx, CYAN), (ws_inv, EMERALD), (ws_exp, ROSE),
        (ws_pl, NAVY), (ws_tax, AMBER), (ws_cf, VIOLET),
    ]:
        ws.sheet_properties.tabColor = col

    # ================= FX_Settings =================
    fx_w = [14, 24, 15, 14, 34]
    for i, w in enumerate(fx_w, 1):
        ws_fx.column_dimensions[get_column_letter(i)].width = w
    banner(ws_fx, 5, "FX SETTINGS & PARAMETERS  |  Manual Rates (Offline Ready)", "All amounts convert dynamically to your chosen Base Currency using INDEX/MATCH. Zero live API required.")
    note_strip(ws_fx, 3, 5, "DISCLAIMER: FX rates below are editable manual snapshot examples (not live feeds). Update Col C monthly from your bank, Wise, or central bank reference.")

    ws_fx.row_dimensions[4].height = 10
    ws_fx.cell(5, 1, "1. Currency Conversion Table  (1 Unit of Currency = X Base Currency)").font = F_SEC
    ws_fx.row_dimensions[5].height = 22
    for idx, h in enumerate(["Code", "Currency Name", "FX Rate -> Base", "Last Updated", "Rate Source / Notes"], 1):
        c = ws_fx.cell(6, idx, h)
        c.font = F_HDR
        c.fill = FILL_BLUE
        c.alignment = AL_C
        c.border = B_HDR
    ws_fx.row_dimensions[6].height = 24

    for i, (code, name, rate, upd, note) in enumerate(FX_TABLE):
        r = 7 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        vals = [code, name, rate, upd, note]
        for col, v in enumerate(vals, 1):
            c = ws_fx.cell(r, col, v)
            c.border = B_CELL
            c.fill = FILL_BLUE_PALE if col == 3 else fill
            c.font = F_INPUT if col == 3 else (F_BODY_B if col == 1 else F_BODY)
            if col == 1:
                c.alignment = AL_C
            elif col == 3:
                c.number_format = FMT_FX
                c.alignment = AL_R
            elif col == 4:
                c.number_format = FMT_DATE
                c.alignment = AL_C
            else:
                c.alignment = AL_L
        ws_fx.row_dimensions[r].height = 20

    ws_fx.row_dimensions[18].height = 12
    ws_fx.cell(19, 1, "2. Reporting & Planning Assumptions (Blue = Editable Inputs)").font = F_SEC
    ws_fx.row_dimensions[19].height = 22
    assumptions = [
        ("Base Reporting Currency", "USD", "@"),
        ("Fiscal Year", 2026, "0"),
        ("Tax Reserve Target %", 0.28, FMT_PCT),
        ("Default Payment/FX Fee %", 0.015, FMT_PCT),
        ("Operating Cash Reserve (Months)", 3, "0"),
        ("Opening Cash Balance (Q1 Forecast)", 12000.00, FMT_CUR),
    ]
    for i, (lbl, val, fmt) in enumerate(assumptions):
        r = 20 + i
        ws_fx.merge_cells(f"A{r}:B{r}")
        cl = ws_fx.cell(r, 1, lbl)
        cl.font = F_BODY_B
        cl.fill = FILL_ZEBRA if i % 2 == 0 else FILL_WHITE
        cl.border = B_CELL
        cl.alignment = AL_L
        ws_fx.cell(r, 2).border = B_CELL
        cv = ws_fx.cell(r, 3, val)
        cv.font = F_INPUT
        cv.fill = FILL_BLUE_PALE
        cv.border = B_CELL
        cv.number_format = fmt
        cv.alignment = AL_C if i in (0, 1, 4) else AL_R
        ws_fx.row_dimensions[r].height = 21

    dv_base = DataValidation(type="list", formula1='"USD,EUR,GBP,CAD,AUD,INR,JPY,SGD,CHF,AED"', allow_blank=False)
    ws_fx.add_data_validation(dv_base)
    dv_base.add("C20")
    ws_fx.freeze_panes = "A7"
    prep_sheet(ws_fx, landscape=True)

    # ================= Invoices_Receivables =================
    inv_hdrs = [
        "Invoice ID", "Issue Date", "Due Date", "Month", "Client", "Deliverable",
        "Currency", "Orig. Amount", "FX -> Base", "Gross (Base)", "Fee %",
        "Est. Fee (Base)", "Net (Base)", "Status", "Days Past Due", "Aging Bucket", "Method", "Notes"
    ]
    inv_w = [11, 12, 12, 7, 18, 25, 9, 14, 10, 14, 8, 13, 14, 10, 11, 13, 10, 19]
    banner(ws_inv, len(inv_hdrs), "INVOICES & RECEIVABLES  |  Multi-Currency AR Ledger", "Auto-converts any invoice currency into Base Currency via FX_Settings and tracks receivable aging.")
    note_strip(ws_inv, 3, len(inv_hdrs), "HOW TO USE: Enter invoices starting at Row 6. Cols D, I, J, L, M, O, P are formula-driven — do not overwrite them. All summaries read Rows 6–500.")

    ws_inv.merge_cells("A4:I4")
    ws_inv.cell(4, 1, "TOTALS (Rows 6–500):").font = F_TOTAL
    ws_inv.cell(4, 1).alignment = Alignment(horizontal="right", vertical="center")
    ws_inv.cell(4, 10, "=SUM(J6:J500)").number_format = FMT_CUR
    ws_inv.cell(4, 12, "=SUM(L6:L500)").number_format = FMT_CUR
    ws_inv.cell(4, 13, "=SUM(M6:M500)").number_format = FMT_CUR
    ws_inv.merge_cells("N4:R4")
    ws_inv.cell(4, 14, '="Paid: "&TEXT(SUMIF(N6:N500,"Paid",M6:M500),"#,##0")&"  |  Open AR: "&TEXT(SUMIF(N6:N500,"Sent",J6:J500)+SUMIF(N6:N500,"Overdue",J6:J500),"#,##0")').font = F_MUTED
    ws_inv.cell(4, 14).alignment = AL_C
    for col in range(1, len(inv_hdrs) + 1):
        c = ws_inv.cell(4, col)
        c.fill = FILL_BLUE_LIGHT
        c.border = B_CELL
        if col in (10, 12, 13):
            c.font = F_TOTAL
            c.alignment = AL_R
    ws_inv.row_dimensions[4].height = 20

    for i, (h, w) in enumerate(zip(inv_hdrs, inv_w), 1):
        c = ws_inv.cell(5, i, h)
        c.font = F_HDR
        c.fill = FILL_BLUE
        c.alignment = AL_C
        c.border = B_HDR
        ws_inv.column_dimensions[get_column_letter(i)].width = w
    ws_inv.row_dimensions[5].height = 27

    for i, row in enumerate(INVOICES_DATA):
        r = 6 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        inv_id, inv_dt, due_dt, cli, desc, cur, amt, fee_p, status, meth, notes = row
        vals = [
            inv_id, inv_dt, due_dt,
            f'=IF(B{r}="","",MONTH(B{r}))',
            cli, desc, cur, amt,
            f'=IF(G{r}="","",INDEX(FX_Settings!$C$7:$C$16,MATCH(G{r},FX_Settings!$A$7:$A$16,0)))',
            f'=IF(H{r}="","",H{r}*I{r})',
            fee_p,
            f'=IF(J{r}="","",IF(N{r}="Paid",J{r}*K{r},0))',
            f'=IF(J{r}="","",J{r}-L{r})',
            status,
            f'=IF(OR(N{r}="Paid",N{r}="Draft",C{r}=""),0,MAX(0,TODAY()-C{r}))',
            f'=IF(N{r}="Paid","Paid",IF(N{r}="Draft","Draft",IF(O{r}=0,"Current",IF(O{r}<=30,"1-30 Days",IF(O{r}<=60,"31-60 Days","60+ Days")))))',
            meth, notes,
        ]
        for col, v in enumerate(vals, 1):
            c = ws_inv.cell(r, col, v)
            c.font = F_BODY
            c.fill = fill
            c.border = B_CELL
            if col in (2, 3):
                c.number_format = FMT_DATE
                c.alignment = AL_C
            elif col in (1, 4, 7, 14, 15, 16, 17):
                c.alignment = AL_C
            elif col == 8:
                c.number_format = "#,##0" if cur == "JPY" else FMT_CUR
                c.alignment = AL_R
            elif col == 9:
                c.number_format = FMT_FX
                c.alignment = AL_R
            elif col in (10, 12, 13):
                c.number_format = FMT_CUR
                c.alignment = AL_R
            elif col == 11:
                c.number_format = FMT_PCT
                c.alignment = AL_R
            else:
                c.alignment = AL_L
            if col == 14:
                if status == "Paid":
                    c.fill = FILL_EMERALD_PALE
                    c.font = Font(name=FONT_FAMILY, size=9.5, bold=True, color=EMERALD)
                elif status == "Overdue":
                    c.fill = FILL_ROSE_PALE
                    c.font = Font(name=FONT_FAMILY, size=9.5, bold=True, color=ROSE)
                elif status == "Sent":
                    c.fill = FILL_AMBER_PALE
                    c.font = Font(name=FONT_FAMILY, size=9.5, bold=True, color=AMBER)
        ws_inv.row_dimensions[r].height = 20

    # 15 pre-wired blank rows
    for r in range(6 + len(INVOICES_DATA), 6 + len(INVOICES_DATA) + 15):
        ws_inv.cell(r, 4, f'=IF(B{r}="","",MONTH(B{r}))').alignment = AL_C
        ws_inv.cell(r, 9, f'=IF(G{r}="","",INDEX(FX_Settings!$C$7:$C$16,MATCH(G{r},FX_Settings!$A$7:$A$16,0)))').number_format = FMT_FX
        ws_inv.cell(r, 10, f'=IF(H{r}="","",H{r}*I{r})').number_format = FMT_CUR
        ws_inv.cell(r, 12, f'=IF(J{r}="","",IF(N{r}="Paid",J{r}*K{r},0))').number_format = FMT_CUR
        ws_inv.cell(r, 13, f'=IF(J{r}="","",J{r}-L{r})').number_format = FMT_CUR
        ws_inv.cell(r, 15, f'=IF(OR(N{r}="Paid",N{r}="Draft",C{r}=""),0,MAX(0,TODAY()-C{r}))').alignment = AL_C
        ws_inv.cell(r, 16, f'=IF(N{r}="","",IF(N{r}="Paid","Paid",IF(N{r}="Draft","Draft",IF(O{r}=0,"Current",IF(O{r}<=30,"1-30 Days",IF(O{r}<=60,"31-60 Days","60+ Days"))))))').alignment = AL_C
        ws_inv.cell(r, 2).number_format = FMT_DATE
        ws_inv.cell(r, 3).number_format = FMT_DATE
        ws_inv.cell(r, 8).number_format = FMT_CUR
        ws_inv.cell(r, 11).number_format = FMT_PCT
        for col in range(1, len(inv_hdrs) + 1):
            ws_inv.cell(r, col).border = B_CELL
            ws_inv.cell(r, col).font = F_BODY
        ws_inv.row_dimensions[r].height = 19

    dv_cur = DataValidation(type="list", formula1='=FX_Settings!$A$7:$A$16', allow_blank=True)
    dv_st = DataValidation(type="list", formula1='"Paid,Sent,Overdue,Draft"', allow_blank=True)
    ws_inv.add_data_validation(dv_cur)
    ws_inv.add_data_validation(dv_st)
    dv_cur.add("G6:G500")
    dv_st.add("N6:N500")
    ws_inv.auto_filter.ref = "A5:R500"
    ws_inv.freeze_panes = "A6"
    prep_sheet(ws_inv, landscape=True)

    # ================= Expenses_MultiCurrency =================
    exp_hdrs = [
        "Expense ID", "Date", "Month", "Vendor", "Description", "Category",
        "Currency", "Orig. Amount", "FX -> Base", "Base Amount", "Deductible?",
        "Deductible (Base)", "Payment Method", "Notes"
    ]
    exp_w = [11, 12, 7, 18, 25, 19, 9, 13, 10, 14, 11, 15, 13, 18]
    banner(ws_exp, len(exp_hdrs), "EXPENSES LEDGER  |  Multi-Currency Costs", "Log SaaS, contractors, cloud infra, travel & FX fees in their original currency.")
    note_strip(ws_exp, 3, len(exp_hdrs), "HOW TO USE: Choose Currency from dropdown (Col G). Base Amount (Col J) converts via FX_Settings and flows straight into Monthly_PL.")

    ws_exp.merge_cells("A4:I4")
    ws_exp.cell(4, 1, "TOTALS (Rows 6–500):").font = F_TOTAL
    ws_exp.cell(4, 1).alignment = Alignment(horizontal="right", vertical="center")
    ws_exp.cell(4, 10, "=SUM(J6:J500)").number_format = FMT_CUR
    ws_exp.cell(4, 12, "=SUM(L6:L500)").number_format = FMT_CUR
    for col in range(1, len(exp_hdrs) + 1):
        c = ws_exp.cell(4, col)
        c.fill = FILL_BLUE_LIGHT
        c.border = B_CELL
        if col in (10, 12):
            c.font = F_TOTAL
            c.alignment = AL_R
    ws_exp.row_dimensions[4].height = 20

    for i, (h, w) in enumerate(zip(exp_hdrs, exp_w), 1):
        c = ws_exp.cell(5, i, h)
        c.font = F_HDR
        c.fill = FILL_BLUE
        c.alignment = AL_C
        c.border = B_HDR
        ws_exp.column_dimensions[get_column_letter(i)].width = w
    ws_exp.row_dimensions[5].height = 26

    for i, row in enumerate(EXPENSES_DATA):
        r = 6 + i
        fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
        eid, dt, vendor, desc, cat, cur, amt, ded, meth, notes = row
        vals = [
            eid, dt, f'=IF(B{r}="","",MONTH(B{r}))', vendor, desc, cat, cur, amt,
            f'=IF(G{r}="","",INDEX(FX_Settings!$C$7:$C$16,MATCH(G{r},FX_Settings!$A$7:$A$16,0)))',
            f'=IF(H{r}="","",H{r}*I{r})',
            ded,
            f'=IF(K{r}="Yes",J{r},0)',
            meth, notes,
        ]
        for col, v in enumerate(vals, 1):
            c = ws_exp.cell(r, col, v)
            c.font = F_BODY
            c.fill = fill
            c.border = B_CELL
            if col == 2:
                c.number_format = FMT_DATE
                c.alignment = AL_C
            elif col in (1, 3, 7, 11, 13):
                c.alignment = AL_C
            elif col == 8:
                c.number_format = "#,##0" if cur == "JPY" else FMT_CUR
                c.alignment = AL_R
            elif col == 9:
                c.number_format = FMT_FX
                c.alignment = AL_R
            elif col in (10, 12):
                c.number_format = FMT_CUR
                c.alignment = AL_R
            else:
                c.alignment = AL_L
        ws_exp.row_dimensions[r].height = 20

    for r in range(6 + len(EXPENSES_DATA), 6 + len(EXPENSES_DATA) + 15):
        ws_exp.cell(r, 3, f'=IF(B{r}="","",MONTH(B{r}))').alignment = AL_C
        ws_exp.cell(r, 9, f'=IF(G{r}="","",INDEX(FX_Settings!$C$7:$C$16,MATCH(G{r},FX_Settings!$A$7:$A$16,0)))').number_format = FMT_FX
        ws_exp.cell(r, 10, f'=IF(H{r}="","",H{r}*I{r})').number_format = FMT_CUR
        ws_exp.cell(r, 12, f'=IF(K{r}="Yes",J{r},0)').number_format = FMT_CUR
        ws_exp.cell(r, 2).number_format = FMT_DATE
        ws_exp.cell(r, 8).number_format = FMT_CUR
        for col in range(1, len(exp_hdrs) + 1):
            ws_exp.cell(r, col).border = B_CELL
            ws_exp.cell(r, col).font = F_BODY
        ws_exp.row_dimensions[r].height = 19

    dv_cur2 = DataValidation(type="list", formula1='=FX_Settings!$A$7:$A$16', allow_blank=True)
    dv_ecat = DataValidation(type="list", formula1='"' + ",".join(EXP_CATEGORIES) + '"', allow_blank=True)
    dv_ded = DataValidation(type="list", formula1='"Yes,No"', allow_blank=True)
    ws_exp.add_data_validation(dv_cur2)
    ws_exp.add_data_validation(dv_ecat)
    ws_exp.add_data_validation(dv_ded)
    dv_cur2.add("G6:G500")
    dv_ecat.add("F6:F500")
    dv_ded.add("K6:K500")
    ws_exp.auto_filter.ref = "A5:N500"
    ws_exp.freeze_panes = "A6"
    prep_sheet(ws_exp, landscape=True)

    # ================= Monthly_PL =================
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    pl_w = [25] + [11] * 12 + [13, 10]
    for i, w in enumerate(pl_w, 1):
        ws_pl.column_dimensions[get_column_letter(i)].width = w
    banner(ws_pl, 15, "MONTHLY PROFIT & LOSS STATEMENT  |  100% Formula-Driven", "Zero hardcoded totals — all values roll up dynamically from Invoices_Receivables & Expenses_MultiCurrency.")
    note_strip(ws_pl, 3, 15, "All figures shown in your Base Currency (selected in FX_Settings!C20). Margin % divides by Net Revenue after payment/FX fees.")

    ws_pl.row_dimensions[4].height = 8
    for idx, h in enumerate(["Line Item"] + months + ["FY Total", "% of Rev"], 1):
        c = ws_pl.cell(5, idx, h)
        c.font = F_HDR
        c.fill = FILL_NAVY
        c.alignment = AL_C
        c.border = B_HDR
    ws_pl.row_dimensions[5].height = 24

    def pl_row(r: int, label: str, formula_fn, bold: bool = False, fill=None, fmt: str = FMT_CUR_INT, border=B_CELL) -> None:
        cl = ws_pl.cell(r, 1, label)
        cl.font = F_TOTAL if bold else F_BODY
        cl.fill = fill or FILL_WHITE
        cl.border = border
        cl.alignment = AL_L
        for m in range(1, 13):
            cm = ws_pl.cell(r, 1 + m, formula_fn(m, get_column_letter(1 + m)))
            cm.font = F_TOTAL if bold else F_BODY
            cm.fill = fill or FILL_WHITE
            cm.border = border
            cm.number_format = fmt
            cm.alignment = AL_R
        ct = ws_pl.cell(r, 14, f"=IFERROR(O{r},0)" if fmt == FMT_PCT else f"=SUM(B{r}:M{r})")
        if fmt == FMT_PCT:
            # Handle percentage summary cleanly via explicit override below
            ct.value = None
        ct.font = F_TOTAL
        ct.fill = FILL_BLUE_LIGHT if bold else (fill or FILL_ZEBRA)
        ct.border = border
        ct.number_format = fmt
        ct.alignment = AL_R
        cp = ws_pl.cell(r, 15, "" if fmt == FMT_PCT else f"=IFERROR(N{r}/$N$8,0)")
        cp.font = F_MUTED if not bold else F_TOTAL
        cp.fill = FILL_BLUE_LIGHT if bold else (fill or FILL_ZEBRA)
        cp.border = border
        cp.number_format = FMT_PCT
        cp.alignment = AL_R
        ws_pl.row_dimensions[r].height = 20

    # Rows 6-8: Revenue
    pl_row(6, "Gross Revenue (Paid)", lambda m, col: f'=SUMIFS(Invoices_Receivables!$J$6:$J$500,Invoices_Receivables!$D$6:$D$500,{m},Invoices_Receivables!$N$6:$N$500,"Paid")')
    pl_row(7, "Less: Payment / FX Fees", lambda m, col: f'=SUMIFS(Invoices_Receivables!$L$6:$L$500,Invoices_Receivables!$D$6:$D$500,{m},Invoices_Receivables!$N$6:$N$500,"Paid")')
    pl_row(8, "NET REVENUE", lambda m, col: f"={col}6-{col}7", bold=True, fill=FILL_EMERALD_PALE, border=B_TOT)

    ws_pl.cell(9, 1, "Operating Expenses").font = F_SEC
    ws_pl.row_dimensions[9].height = 20
    for idx, cat in enumerate(EXP_CATEGORIES):
        pl_row(10 + idx, f"  {cat}", lambda m, col, _c=cat: f'=SUMIFS(Expenses_MultiCurrency!$J$6:$J$500,Expenses_MultiCurrency!$C$6:$C$500,{m},Expenses_MultiCurrency!$F$6:$F$500,"{_c}")', fill=FILL_ZEBRA if idx % 2 == 1 else FILL_WHITE)

    pl_row(18, "TOTAL OPERATING EXPENSES", lambda m, col: f"=SUM({col}10:{col}17)", bold=True, fill=FILL_ROSE_PALE, border=B_TOT)
    pl_row(19, "OPERATING PROFIT", lambda m, col: f"={col}8-{col}18", bold=True, fill=FILL_BLUE_LIGHT, border=B_TOT)
    pl_row(20, "Operating Margin %", lambda m, col: f"=IFERROR({col}19/{col}8,0)", bold=True, fill=FILL_WHITE, fmt=FMT_PCT)
    ws_pl.cell(20, 14, "=IFERROR(N19/N8,0)")
    ws_pl.cell(20, 15, "")

    pl_row(21, "Tax Reserve Allocation (Est.)", lambda m, col: f"=MAX(0,{col}19*FX_Settings!$C$22)")
    pl_row(22, "TAKE-HOME AFTER TAX RESERVE", lambda m, col: f"={col}19-{col}21", bold=True, fill=FILL_EMERALD_PALE, border=B_TOT)
    pl_row(23, "Cumulative Cash Generated", lambda m, col: f"=B22" if m == 1 else f"={get_column_letter(m)}23+{col}22")
    ws_pl.cell(23, 14, "=M23")
    ws_pl.cell(23, 15, "")
    ws_pl.row_dimensions[24].height = 8
    pl_row(25, "Memo: Total Invoiced (Sent+Paid)", lambda m, col: f'=SUMIFS(Invoices_Receivables!$J$6:$J$500,Invoices_Receivables!$D$6:$D$500,{m},Invoices_Receivables!$N$6:$N$500,"Paid")+SUMIFS(Invoices_Receivables!$J$6:$J$500,Invoices_Receivables!$D$6:$D$500,{m},Invoices_Receivables!$N$6:$N$500,"Sent")+SUMIFS(Invoices_Receivables!$J$6:$J$500,Invoices_Receivables!$D$6:$D$500,{m},Invoices_Receivables!$N$6:$N$500,"Overdue")', fill=FILL_ZEBRA)

    ws_pl.freeze_panes = "B6"
    prep_sheet(ws_pl, landscape=True)

    # ================= Tax_Reserve_Summary =================
    tr_w = [24, 15, 13, 16, 24, 15]
    for i, w in enumerate(tr_w, 1):
        ws_tax.column_dimensions[get_column_letter(i)].width = w
    banner(ws_tax, 6, "TAX RESERVE, AR AGING & CURRENCY EXPOSURE", "Stay ahead of tax obligations, overdue international invoices, and single-currency concentration.")
    note_strip(ws_tax, 3, 6, "Planning estimator only (not tax advice). Update Tax Reserve % in FX_Settings!C22 and log actual tax transfers in Table 4 below.")

    ws_tax.row_dimensions[4].height = 10
    ws_tax.cell(5, 1, "1. Tax Reserve Summary").font = F_SEC
    ws_tax.cell(5, 4, "2. Receivables Aging (Open Invoices)").font = F_SEC
    ws_tax.row_dimensions[5].height = 22

    tr_left = [
        ("Tax Reserve Rate", "=FX_Settings!C22", FMT_PCT),
        ("YTD Gross Paid (Base)", "=Monthly_PL!N6", FMT_CUR),
        ("YTD Deductible Expenses", "=SUM(Expenses_MultiCurrency!L6:L500)", FMT_CUR),
        ("Est. Taxable Profit", "=MAX(0,B7-B8-Monthly_PL!N7)", FMT_CUR),
        ("Recommended Reserve", "=B9*B6", FMT_CUR),
        ("Actual Funded (Table 4)", "=SUM(C23:C28)", FMT_CUR),
        ("Surplus / (Shortfall)", "=B11-B10", FMT_CUR),
    ]
    for i, (lbl, fml, fmt) in enumerate(tr_left):
        r = 6 + i
        c1 = ws_tax.cell(r, 1, lbl)
        c1.font = F_BODY_B if i in (4, 6) else F_BODY
        c1.fill = FILL_ZEBRA if i % 2 == 0 else FILL_WHITE
        c1.border = B_CELL
        c2 = ws_tax.cell(r, 2, fml)
        c2.font = F_TOTAL if i in (4, 6) else F_BODY
        c2.fill = FILL_EMERALD_PALE if i == 6 else (FILL_BLUE_LIGHT if i == 4 else FILL_WHITE)
        c2.border = B_CELL
        c2.number_format = fmt
        c2.alignment = AL_R
        ws_tax.row_dimensions[r].height = 21

    for idx, h in enumerate(["Aging Bucket", "Count", "Base Total"], 4):
        c = ws_tax.cell(6, idx, h)
        c.font = F_HDR
        c.fill = FILL_NAVY
        c.alignment = AL_C
        c.border = B_HDR
    for i, bucket in enumerate(["Current", "1-30 Days", "31-60 Days", "60+ Days"]):
        r = 7 + i
        ws_tax.cell(r, 4, bucket).alignment = AL_L
        ws_tax.cell(r, 5, f'=COUNTIF(Invoices_Receivables!$P$6:$P$500,D{r})').alignment = AL_C
        ws_tax.cell(r, 6, f'=SUMIF(Invoices_Receivables!$P$6:$P$500,D{r},Invoices_Receivables!$J$6:$J$500)').number_format = FMT_CUR
        ws_tax.cell(r, 6).alignment = AL_R
        for col in (4, 5, 6):
            ws_tax.cell(r, col).font = F_BODY
            ws_tax.cell(r, col).fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
            ws_tax.cell(r, col).border = B_CELL
    ws_tax.cell(11, 4, "Total Open AR").font = F_TOTAL
    ws_tax.cell(11, 5, "=SUM(E7:E10)").alignment = AL_C
    ws_tax.cell(11, 6, "=SUM(F7:F10)").number_format = FMT_CUR
    ws_tax.cell(11, 6).alignment = AL_R
    for col in (4, 5, 6):
        ws_tax.cell(11, col).fill = FILL_BLUE_LIGHT
        ws_tax.cell(11, col).border = B_TOT
        ws_tax.cell(11, col).font = F_TOTAL

    ws_tax.row_dimensions[13].height = 12
    ws_tax.cell(14, 1, "3. Currency Exposure (Paid Revenue)").font = F_SEC
    ws_tax.cell(14, 4, "4. Tax Reserve Transfers Log").font = F_SEC
    ws_tax.row_dimensions[14].height = 22

    # Table 3: Currency exposure
    for idx, h in enumerate(["Currency", "Orig. Paid", "Base Equiv.", "% Share"], 1):
        c = ws_tax.cell(15, idx, h)
        c.font = F_HDR
        c.fill = FILL_BLUE
        c.alignment = AL_C
        c.border = B_HDR
    ws_tax.row_dimensions[15].height = 22
    for i, (code, _, _, _, _) in enumerate(FX_TABLE):
        r = 16 + i
        ws_tax.cell(r, 1, code).alignment = AL_C
        ws_tax.cell(r, 2, f'=SUMIFS(Invoices_Receivables!$H$6:$H$500,Invoices_Receivables!$G$6:$G$500,A{r},Invoices_Receivables!$N$6:$N$500,"Paid")').number_format = "#,##0" if code == "JPY" else FMT_CUR
        ws_tax.cell(r, 2).alignment = AL_R
        ws_tax.cell(r, 3, f'=SUMIFS(Invoices_Receivables!$J$6:$J$500,Invoices_Receivables!$G$6:$G$500,A{r},Invoices_Receivables!$N$6:$N$500,"Paid")').number_format = FMT_CUR
        ws_tax.cell(r, 3).alignment = AL_R
        ws_tax.cell(r, 4, f'=IFERROR(C{r}/$C$26,0)').number_format = FMT_PCT
        ws_tax.cell(r, 4).alignment = AL_R
        for col in (1, 2, 3, 4):
            ws_tax.cell(r, col).font = F_BODY
            ws_tax.cell(r, col).fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
            ws_tax.cell(r, col).border = B_CELL
        ws_tax.row_dimensions[r].height = 19
    ws_tax.cell(26, 1, "TOTAL").font = F_TOTAL
    ws_tax.cell(26, 1).alignment = AL_C
    ws_tax.cell(26, 2, "—").alignment = AL_C
    ws_tax.cell(26, 3, "=SUM(C16:C25)").number_format = FMT_CUR
    ws_tax.cell(26, 3).alignment = AL_R
    ws_tax.cell(26, 4, "=SUM(D16:D25)").number_format = FMT_PCT
    ws_tax.cell(26, 4).alignment = AL_R
    for col in (1, 2, 3, 4):
        ws_tax.cell(26, col).fill = FILL_BLUE_LIGHT
        ws_tax.cell(26, col).border = B_TOT
        ws_tax.cell(26, col).font = F_TOTAL

    # Table 4: Tax deposits log (Cols E:F merged compactly? Better rows 22..28 in cols E:F -> let's put cleanly at rows 15..29 in Col E..F? Actually we used D for % Share! Let's widen Tax_Reserve_Summary to 7 cols so zero overlap!)
    # Shift Table 4 header to Cols F:H
    ws_tax.column_dimensions["G"].width = 16
    ws_tax.column_dimensions["H"].width = 14
    ws_tax.cell(14, 4, "")
    ws_tax.cell(14, 6, "4. Quarterly Tax Transfers Log (Editable)").font = F_SEC
    for idx, h in enumerate(["Transfer Label", "Date", "Amount (Base)"], 6):
        c = ws_tax.cell(15, idx, h)
        c.font = F_HDR
        c.fill = FILL_NAVY
        c.alignment = AL_C
        c.border = B_HDR
    transfers = [
        ("Q1 Tax Reserve Transfer [SAMPLE]", date(2026, 4, 10), 2800.00),
        ("Q2 Tax Reserve Transfer [SAMPLE]", date(2026, 6, 14), 2600.00),
        ("Q3 Tax Reserve Transfer [SAMPLE]", date(2026, 9, 12), 2400.00),
        ("Q4 Planned Transfer", "", 0.00),
        ("Buffer Deposit #1", "", 0.00),
        ("Buffer Deposit #2", "", 0.00),
    ]
    for i, (lbl, dt, amt) in enumerate(transfers):
        r = 16 + i
        ws_tax.cell(r, 6, lbl).alignment = AL_L
        cd = ws_tax.cell(r, 7, dt)
        cd.number_format = FMT_DATE
        cd.alignment = AL_C
        ca = ws_tax.cell(r, 8, amt)
        ca.number_format = FMT_CUR
        ca.alignment = AL_R
        for col in (6, 7, 8):
            ws_tax.cell(r, col).font = F_INPUT if col == 8 else F_BODY
            ws_tax.cell(r, col).fill = FILL_BLUE_PALE if col == 8 else (FILL_ZEBRA if i % 2 == 1 else FILL_WHITE)
            ws_tax.cell(r, col).border = B_CELL
    ws_tax.cell(22, 6, "TOTAL FUNDED").font = F_TOTAL
    ws_tax.cell(22, 6).alignment = Alignment(horizontal="right", vertical="center")
    ws_tax.cell(22, 8, "=SUM(H16:H21)").number_format = FMT_CUR
    ws_tax.cell(22, 8).alignment = AL_R
    for col in (6, 7, 8):
        ws_tax.cell(22, col).fill = FILL_BLUE_LIGHT
        ws_tax.cell(22, col).border = B_TOT
        ws_tax.cell(22, col).font = F_TOTAL
    # Point B11 directly at H22!
    ws_tax.cell(11, 2, "=H22")
    # Update banner & note strip merge cleanly to 8 cols
    ws_tax.unmerge_cells("A1:F1")
    ws_tax.unmerge_cells("A2:F2")
    ws_tax.unmerge_cells("A3:F3")
    banner(ws_tax, 8, "TAX RESERVE, AR AGING & CURRENCY EXPOSURE", "Stay ahead of tax obligations, overdue international invoices, and single-currency concentration.")
    note_strip(ws_tax, 3, 8, "Planning estimator only (not tax advice). Update Tax Reserve % in FX_Settings!C22 and log actual tax transfers in Table 4.")

    ws_tax.freeze_panes = "A6"
    prep_sheet(ws_tax, landscape=True)

    # ================= Cashflow_Forecast =================
    cf_w = [26, 14, 14, 14, 14, 16, 18]
    for i, w in enumerate(cf_w, 1):
        ws_cf.column_dimensions[get_column_letter(i)].width = w
    banner(ws_cf, 7, "QUARTERLY CASHFLOW FORECAST  |  3 Scenarios", "Compare Base, Conservative, and Growth trajectories over the next 4 quarters.")
    note_strip(ws_cf, 3, 7, "Blue cells are editable assumptions. All projections reference your actual FY YTD run-rate from Monthly_PL and Opening Cash from FX_Settings!C25.")

    ws_cf.row_dimensions[4].height = 10
    ws_cf.cell(5, 1, "1. Scenario Assumptions (Editable)").font = F_SEC
    ws_cf.row_dimensions[5].height = 22
    for idx, h in enumerate(["Scenario", "Rev. Growth", "Cost Change", "Tax Rate", "AR Collect %", "Base Qtr Rev.", "Base Qtr Cost"], 1):
        c = ws_cf.cell(6, idx, h)
        c.font = F_HDR
        c.fill = FILL_NAVY
        c.alignment = AL_C
        c.border = B_HDR
    ws_cf.row_dimensions[6].height = 23

    scen_rows = [
        ("Base Case", 0.05, 0.00, "=FX_Settings!C22", 0.90),
        ("Conservative (-15% / +10%)", -0.15, 0.10, "=FX_Settings!C22", 0.75),
        ("Growth (+20% / +5%)", 0.20, 0.05, "=FX_Settings!C22", 0.95),
    ]
    for i, (nm, rg, cc, tr, ar) in enumerate(scen_rows):
        r = 7 + i
        vals = [nm, rg, cc, tr, ar, "=Monthly_PL!N8/4", "=Monthly_PL!N18/4"]
        for col, v in enumerate(vals, 1):
            c = ws_cf.cell(r, col, v)
            c.border = B_CELL
            c.fill = FILL_BLUE_PALE if col in (2, 3, 5) else (FILL_ZEBRA if i % 2 == 1 else FILL_WHITE)
            c.font = F_INPUT if col in (2, 3, 5) else (F_BODY_B if col == 1 else F_BODY)
            c.alignment = AL_L if col == 1 else AL_R
            if col in (2, 3, 4, 5):
                c.number_format = FMT_PCT
            elif col in (6, 7):
                c.number_format = FMT_CUR_INT
        ws_cf.row_dimensions[r].height = 21

    ws_cf.row_dimensions[11].height = 12
    ws_cf.cell(12, 1, "2. Ending Cash Balance Projection (Base Currency)").font = F_SEC
    ws_cf.row_dimensions[12].height = 22
    for idx, h in enumerate(["Line Item / Scenario", "Q1 Forecast", "Q2 Forecast", "Q3 Forecast", "Q4 Forecast", "FY Net Delta", "Min Runway (Mo)"], 1):
        c = ws_cf.cell(13, idx, h)
        c.font = F_HDR
        c.fill = FILL_BLUE
        c.alignment = AL_C
        c.border = B_HDR
    ws_cf.row_dimensions[13].height = 24

    # Detail block for Base Case (rows 14..18)
    ws_cf.cell(14, 1, "Opening Cash (Base Case)").font = F_BODY_B
    ws_cf.cell(14, 2, "=FX_Settings!C25")
    ws_cf.cell(14, 3, "=B18")
    ws_cf.cell(14, 4, "=C18")
    ws_cf.cell(14, 5, "=D18")
    ws_cf.cell(14, 6, "—").alignment = AL_C
    ws_cf.cell(14, 7, "—").alignment = AL_C

    ws_cf.cell(15, 1, "+ Projected Net Inflows").font = F_BODY
    ws_cf.cell(15, 2, "=$F$7*(1+$B$7)+Tax_Reserve_Summary!$F$11*$E$7")
    for qcol in ("C", "D", "E"):
        ws_cf.cell(15, ord(qcol) - 64, "=$F$7*(1+$B$7)")
    ws_cf.cell(15, 6, "=SUM(B15:E15)")

    ws_cf.cell(16, 1, "- Operating Expenses").font = F_BODY
    for qcol in ("B", "C", "D", "E"):
        ws_cf.cell(16, ord(qcol) - 64, "=$G$7*(1+$C$7)")
    ws_cf.cell(16, 6, "=SUM(B16:E16)")

    ws_cf.cell(17, 1, "- Tax Reserve Transfers").font = F_BODY
    for qcol in ("B", "C", "D", "E"):
        ws_cf.cell(17, ord(qcol) - 64, f"=MAX(0,({qcol}15-{qcol}16)*$D$7)")
    ws_cf.cell(17, 6, "=SUM(B17:E17)")

    ws_cf.cell(18, 1, "Ending Cash — Base Case").font = F_TOTAL
    for qcol in ("B", "C", "D", "E"):
        ws_cf.cell(18, ord(qcol) - 64, f"={qcol}14+{qcol}15-{qcol}16-{qcol}17")
    ws_cf.cell(18, 6, "=E18-B14")
    ws_cf.cell(18, 7, "=IFERROR(MIN(B18:E18)/(($G$7*(1+$C$7))/3),0)").number_format = "0.0"

    for r in range(14, 19):
        for col in range(1, 8):
            c = ws_cf.cell(r, col)
            c.border = B_TOT if r == 18 else B_CELL
            c.fill = FILL_BLUE_LIGHT if r == 18 else (FILL_ZEBRA if r % 2 == 1 else FILL_WHITE)
            if col >= 2 and not (r == 14 and col >= 6) and not (r == 18 and col == 7):
                c.number_format = FMT_CUR_INT
                c.alignment = AL_R
            elif col == 1:
                c.alignment = AL_L

    # Scenario Ending Cash comparison rows (Rows 20..22 — chart ready!)
    ws_cf.cell(19, 1, "Scenario Ending Cash Comparison").font = F_SEC
    ws_cf.row_dimensions[19].height = 22
    comp_defs = [
        (20, "Base Case", "=B18", "=C18", "=D18", "=E18", "=$G$7*(1+$C$7)"),
        (21, "Conservative", "=FX_Settings!$C$25+$F$8*(1+$B$8)+Tax_Reserve_Summary!$F$11*$E$8-$G$8*(1+$C$8)-MAX(0,($F$8*(1+$B$8)-$G$8*(1+$C$8))*$D$8)", "=B21+$F$8*(1+$B$8)-$G$8*(1+$C$8)-MAX(0,($F$8*(1+$B$8)-$G$8*(1+$C$8))*$D$8)", "=C21+$F$8*(1+$B$8)-$G$8*(1+$C$8)-MAX(0,($F$8*(1+$B$8)-$G$8*(1+$C$8))*$D$8)", "=D21+$F$8*(1+$B$8)-$G$8*(1+$C$8)-MAX(0,($F$8*(1+$B$8)-$G$8*(1+$C$8))*$D$8)", "=$G$8*(1+$C$8)"),
        (22, "Growth", "=FX_Settings!$C$25+$F$9*(1+$B$9)+Tax_Reserve_Summary!$F$11*$E$9-$G$9*(1+$C$9)-MAX(0,($F$9*(1+$B$9)-$G$9*(1+$C$9))*$D$9)", "=B22+$F$9*(1+$B$9)-$G$9*(1+$C$9)-MAX(0,($F$9*(1+$B$9)-$G$9*(1+$C$9))*$D$9)", "=C22+$F$9*(1+$B$9)-$G$9*(1+$C$9)-MAX(0,($F$9*(1+$B$9)-$G$9*(1+$C$9))*$D$9)", "=D22+$F$9*(1+$B$9)-$G$9*(1+$C$9)-MAX(0,($F$9*(1+$B$9)-$G$9*(1+$C$9))*$D$9)", "=$G$9*(1+$C$9)"),
    ]
    for r, nm, q1, q2, q3, q4, cost_expr in comp_defs:
        ws_cf.cell(r, 1, nm).font = F_BODY_B
        for idx, expr in enumerate([q1, q2, q3, q4], 2):
            c = ws_cf.cell(r, idx, expr)
            c.number_format = FMT_CUR_INT
            c.alignment = AL_R
            c.font = F_BODY_B if r == 20 else F_BODY
        cd = ws_cf.cell(r, 6, f"=E{r}-FX_Settings!$C$25")
        cd.number_format = FMT_CUR_INT
        cd.alignment = AL_R
        cd.font = F_BODY_B
        cr = ws_cf.cell(r, 7, f"=IFERROR(MIN(B{r}:E{r})/(({cost_expr[1:]})/3),0)")
        cr.number_format = "0.0"
        cr.alignment = AL_R
        cr.font = F_BODY
        for col in range(1, 8):
            ws_cf.cell(r, col).fill = FILL_EMERALD_PALE if r == 22 else (FILL_AMBER_PALE if r == 21 else FILL_BLUE_PALE)
            ws_cf.cell(r, col).border = B_CELL
        ws_cf.row_dimensions[r].height = 21

    # Native Excel LineChart comparing all 3 scenarios
    line = LineChart()
    line.title = "Quarterly Ending Cash Balance by Scenario"
    line.style = 10
    line.y_axis.title = "Cash Balance (Base)"
    line.y_axis.numFmt = "#,##0"
    line.y_axis.majorGridlines = None
    data_ref = Reference(ws_cf, min_col=1, max_col=5, min_row=20, max_row=22)
    cats_ref = Reference(ws_cf, min_col=2, max_col=5, min_row=13, max_row=13)
    line.add_data(data_ref, from_rows=True, titles_from_data=True)
    line.set_categories(cats_ref)
    for s_idx, col_hex in enumerate([BLUE, AMBER, EMERALD]):
        line.series[s_idx].graphicalProperties.line.solidFill = col_hex
        line.series[s_idx].graphicalProperties.line.width = 28000
    line.legend.position = "t"
    line.width = 22.0
    line.height = 10.0
    ws_cf.add_chart(line, "A24")

    ws_cf.freeze_panes = "A6"
    prep_sheet(ws_cf, landscape=True)

    # ================= Dashboard =================
    dash_w = [15, 15, 15, 15, 15, 15, 15, 15]
    for i, w in enumerate(dash_w, 1):
        ws_dash.column_dimensions[get_column_letter(i)].width = w
    banner(ws_dash, 8, "FORGEDESK  |  MULTI-CURRENCY PROFIT DASHBOARD", "Flagship financial command center for global freelancers, consultants & indie studios  •  v1.0")
    note_strip(ws_dash, 3, 8, '="BASE CURRENCY: "&FX_Settings!C20&"  •  Manual FX Snapshot Rates (FX_Settings)  •  Replace [SAMPLE] rows in Invoices & Expenses with your own records."')
    ws_dash.row_dimensions[4].height = 10

    kpi_cards = [
        (1, 2, "NET REVENUE (PAID)", "=Monthly_PL!N8", FMT_CUR_INT, EMERALD, '="Gross "&TEXT(Monthly_PL!N6,"#,##0")&" less fees"'),
        (3, 4, "OPERATING EXPENSES", "=Monthly_PL!N18", FMT_CUR_INT, ROSE, '=COUNTA(Expenses_MultiCurrency!A6:A500)&" multi-currency items"'),
        (5, 6, "OPERATING PROFIT", "=Monthly_PL!N19", FMT_CUR_INT, BLUE, '="Margin: "&TEXT(Monthly_PL!N20,"0.0%")'),
        (7, 8, "OPEN RECEIVABLES", "=Tax_Reserve_Summary!F11", FMT_CUR_INT, AMBER, '=Tax_Reserve_Summary!E11&" open invoice(s)"'),
    ]
    ws_dash.row_dimensions[5].height = 18
    ws_dash.row_dimensions[6].height = 30
    ws_dash.row_dimensions[7].height = 18
    for c1, c2, lbl, fml, fmt, acc, sub_fml in kpi_cards:
        ws_dash.merge_cells(start_row=5, start_column=c1, end_row=5, end_column=c2)
        ws_dash.merge_cells(start_row=6, start_column=c1, end_row=6, end_column=c2)
        ws_dash.merge_cells(start_row=7, start_column=c1, end_row=7, end_column=c2)
        ws_dash.cell(5, c1, lbl).font = F_KPI_LBL
        ws_dash.cell(5, c1).alignment = Alignment(horizontal="left", vertical="bottom", indent=1)
        cv = ws_dash.cell(6, c1, fml)
        cv.font = Font(name=FONT_FAMILY, size=17, bold=True, color=acc)
        cv.number_format = fmt
        cv.alignment = Alignment(horizontal="left", vertical="center", indent=1)
        cs = ws_dash.cell(7, c1, sub_fml)
        cs.font = F_MUTED
        cs.alignment = Alignment(horizontal="left", vertical="top", indent=1)
        left_acc = Side(style="thick", color=acc)
        for rr in (5, 6, 7):
            for cc in range(c1, c2 + 1):
                ws_dash.cell(rr, cc).fill = FILL_ZEBRA
                ws_dash.cell(rr, cc).border = Border(
                    left=left_acc if cc == c1 else None,
                    right=THIN if cc == c2 else None,
                    top=THIN if rr == 5 else None,
                    bottom=THIN if rr == 7 else None,
                )

    ws_dash.row_dimensions[8].height = 12
    ws_dash.cell(9, 1, "Quarterly Performance Snapshot").font = F_SEC
    ws_dash.cell(9, 6, "Top Health Metrics").font = F_SEC
    ws_dash.row_dimensions[9].height = 22

    for idx, h in enumerate(["Quarter", "Net Revenue", "Expenses", "Profit", "Margin"], 1):
        c = ws_dash.cell(10, idx, h)
        c.font = F_HDR
        c.fill = FILL_NAVY
        c.alignment = AL_C
        c.border = B_HDR
    q_defs = [
        ("Q1 (Jan–Mar)", "=SUM(Monthly_PL!B8:D8)", "=SUM(Monthly_PL!B18:D18)"),
        ("Q2 (Apr–Jun)", "=SUM(Monthly_PL!E8:G8)", "=SUM(Monthly_PL!E18:G18)"),
        ("Q3 (Jul–Sep)", "=SUM(Monthly_PL!H8:J8)", "=SUM(Monthly_PL!H18:J18)"),
        ("Q4 (Oct–Dec)", "=SUM(Monthly_PL!K8:M8)", "=SUM(Monthly_PL!K18:M18)"),
    ]
    for i, (qlbl, rf, ef) in enumerate(q_defs):
        r = 11 + i
        ws_dash.cell(r, 1, qlbl).alignment = AL_C
        ws_dash.cell(r, 2, rf).number_format = FMT_CUR_INT
        ws_dash.cell(r, 3, ef).number_format = FMT_CUR_INT
        ws_dash.cell(r, 4, f"=B{r}-C{r}").number_format = FMT_CUR_INT
        ws_dash.cell(r, 5, f"=IFERROR(D{r}/B{r},0)").number_format = FMT_PCT
        for col in range(1, 6):
            ws_dash.cell(r, col).font = F_BODY_B if col == 1 else F_BODY
            ws_dash.cell(r, col).fill = FILL_ZEBRA if i % 2 == 1 else FILL_WHITE
            ws_dash.cell(r, col).border = B_CELL
            if col > 1:
                ws_dash.cell(r, col).alignment = AL_R
        ws_dash.row_dimensions[r].height = 20

    ws_dash.cell(15, 1, "FY TOTAL").font = F_TOTAL
    ws_dash.cell(15, 1).alignment = AL_C
    ws_dash.cell(15, 2, "=SUM(B11:B14)").number_format = FMT_CUR_INT
    ws_dash.cell(15, 3, "=SUM(C11:C14)").number_format = FMT_CUR_INT
    ws_dash.cell(15, 4, "=SUM(D11:D14)").number_format = FMT_CUR_INT
    ws_dash.cell(15, 5, "=IFERROR(D15/B15,0)").number_format = FMT_PCT
    for col in range(1, 6):
        c = ws_dash.cell(15, col)
        c.fill = FILL_BLUE_LIGHT
        c.border = B_TOT
        c.font = F_TOTAL
        if col > 1:
            c.alignment = AL_R
    ws_dash.row_dimensions[15].height = 22

    # Right health metrics card
    health = [
        ("FX / Payment Fees Paid", "=Monthly_PL!N7", FMT_CUR_INT),
        ("Tax Reserve Target", "=Tax_Reserve_Summary!B10", FMT_CUR_INT),
        ("Tax Reserve Funded", "=Tax_Reserve_Summary!B11", FMT_CUR_INT),
        ("Tax Surplus / (Shortfall)", "=Tax_Reserve_Summary!B12", FMT_CUR_INT),
        ("Take-Home After Tax", "=Monthly_PL!N22", FMT_CUR_INT),
        ("Avg. Monthly Burn", "=IFERROR(Monthly_PL!N18/12,0)", FMT_CUR_INT),
    ]
    for i, (lbl, fml, fmt) in enumerate(health):
        r = 10 + i
        ws_dash.merge_cells(f"F{r}:G{r}")
        cl = ws_dash.cell(r, 6, lbl)
        cl.font = F_BODY_B if i == 4 else F_BODY
        cl.fill = FILL_EMERALD_PALE if i == 4 else (FILL_ZEBRA if i % 2 == 1 else FILL_WHITE)
        cl.border = B_CELL
        cl.alignment = AL_L
        ws_dash.cell(r, 7).border = B_CELL
        cv = ws_dash.cell(r, 8, fml)
        cv.font = F_TOTAL if i == 4 else F_BODY
        cv.fill = FILL_EMERALD_PALE if i == 4 else (FILL_ZEBRA if i % 2 == 1 else FILL_WHITE)
        cv.border = B_CELL
        cv.number_format = fmt
        cv.alignment = AL_R

    # Native editable Excel BarChart: Quarterly Net Revenue vs Expenses vs Profit
    ws_dash.row_dimensions[16].height = 10
    bar = BarChart()
    bar.type = "col"
    bar.grouping = "clustered"
    bar.style = 10
    bar.title = "Quarterly Net Revenue, Expenses & Profit (Live Excel Chart)"
    bar.y_axis.numFmt = "#,##0"
    bar.y_axis.majorGridlines = None
    d_ref = Reference(ws_dash, min_col=2, max_col=4, min_row=10, max_row=14)
    c_ref = Reference(ws_dash, min_col=1, min_row=11, max_row=14)
    bar.add_data(d_ref, titles_from_data=True)
    bar.set_categories(c_ref)
    bar.series[0].graphicalProperties.solidFill = EMERALD
    bar.series[1].graphicalProperties.solidFill = ROSE
    bar.series[2].graphicalProperties.solidFill = BLUE
    bar.legend.position = "t"
    bar.width = 24.0
    bar.height = 8.6
    ws_dash.add_chart(bar, "A17")

    # Embedded crisp matplotlib executive snapshot visual below native chart
    ws_dash.row_dimensions[33].height = 12
    ws_dash.cell(34, 1, "Demo Snapshot Visual (Currency Mix & Profit Bridge — static reference graphic)").font = F_MUTED
    xl_img = XLImage(str(chart_png))
    xl_img.width = 760
    xl_img.height = 268
    ws_dash.add_image(xl_img, "A35")

    ws_dash.freeze_panes = "A5"
    prep_sheet(ws_dash, landscape=True)

    wb.save(out_path)


# ---------------------------------------------------------------------------
# 3-Page Illustrated A4 QuickStart PDF Guide
# ---------------------------------------------------------------------------
def _pdf_header(c: canvas.Canvas, w: float, h: float, tag: str, title: str, subtitle: str, f_reg: str, f_bold: str) -> None:
    c.setFillColor(colors.HexColor("#0F172A"))
    c.rect(0, h - 29 * mm, w, 29 * mm, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#2563EB"))
    c.rect(0, h - 30.5 * mm, w, 1.5 * mm, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#38BDF8"))
    c.setFont(f_bold, 8.2)
    c.drawString(18 * mm, h - 10 * mm, tag)
    c.setFillColor(colors.white)
    c.setFont(f_bold, 16.5)
    c.drawString(18 * mm, h - 18 * mm, title)
    c.setFillColor(colors.HexColor("#CBD5E1"))
    c.setFont(f_reg, 9)
    c.drawString(18 * mm, h - 24 * mm, subtitle)


def _pdf_footer(c: canvas.Canvas, w: float, page: int, total: int, f_reg: str) -> None:
    c.setStrokeColor(colors.HexColor("#CBD5E1"))
    c.setLineWidth(0.5)
    c.line(18 * mm, 13 * mm, w - 18 * mm, 13 * mm)
    c.setFont(f_reg, 8)
    c.setFillColor(colors.HexColor("#64748B"))
    c.drawString(18 * mm, 9 * mm, "ForgeDesk  •  Multi-Currency Finance Bundle v1.0  •  QuickStart Guide")
    c.drawRightString(w - 18 * mm, 9 * mm, f"Page {page} of {total}")


def build_quickstart_pdf(out_path: Path) -> None:
    f_reg, f_bold, f_mono = register_pdf_fonts()
    w, h = A4
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setTitle("ForgeDesk Multi-Currency Finance Bundle — QuickStart Guide")

    # ---- PAGE 1: Architecture & 5-Minute Setup ----
    _pdf_header(c, w, h, "FORGEDESK  •  FLAGSHIP FINANCE BUNDLE", "Multi-Currency Workbook QuickStart", "Sheet architecture, data flow & 5-minute first-run setup checklist", f_reg, f_bold)

    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont(f_bold, 11.5)
    c.drawString(18 * mm, h - 42 * mm, "How the 7 Sheets Connect (Zero Manual Totals)")

    # Vector architecture flow diagram
    def draw_node(x: float, y: float, nw: float, nh: float, title: str, sub: str, accent: str) -> None:
        c.setFillColor(colors.HexColor("#F8FAFC"))
        c.setStrokeColor(colors.HexColor("#CBD5E1"))
        c.roundRect(x, y, nw, nh, 3, stroke=1, fill=1)
        c.setFillColor(colors.HexColor(accent))
        c.rect(x, y + nh - 2.2 * mm, nw, 2.2 * mm, stroke=0, fill=1)
        c.setFillColor(colors.HexColor("#0F172A"))
        c.setFont(f_bold, 8.8)
        c.drawCentredString(x + nw / 2, y + nh - 8 * mm, title)
        c.setFillColor(colors.HexColor("#475569"))
        c.setFont(f_reg, 7.2)
        c.drawCentredString(x + nw / 2, y + 4 * mm, sub)

    draw_node(18 * mm, h - 68 * mm, 50 * mm, 19 * mm, "FX_Settings", "Base currency + 10 FX rates", "#06B6D4")
    draw_node(80 * mm, h - 68 * mm, 52 * mm, 19 * mm, "Invoices_Receivables", "AR ledger + aging + fees", "#059669")
    draw_node(142 * mm, h - 68 * mm, 50 * mm, 19 * mm, "Expenses_MultiCurrency", "Costs + deductible flag", "#E11D48")

    # Arrows row 1 -> row 2
    c.setStrokeColor(colors.HexColor("#64748B"))
    c.setLineWidth(1.0)
    c.line(68 * mm, h - 58.5 * mm, 80 * mm, h - 58.5 * mm)
    c.line(106 * mm, h - 68 * mm, 106 * mm, h - 78 * mm)
    c.line(167 * mm, h - 68 * mm, 167 * mm, h - 78 * mm)

    draw_node(18 * mm, h - 98 * mm, 54 * mm, 20 * mm, "Monthly_PL", "12-mo P&L + margins + tax", "#0F172A")
    draw_node(80 * mm, h - 98 * mm, 54 * mm, 20 * mm, "Tax_Reserve_Summary", "Aging + FX mix + deposits", "#D97706")
    draw_node(142 * mm, h - 98 * mm, 50 * mm, 20 * mm, "Cashflow_Forecast", "3 scenarios + runway", "#7C3AED")

    draw_node(54 * mm, h - 129 * mm, 102 * mm, 20 * mm, "Dashboard  (Executive View)", "Live KPI cards, Quarterly Table, Bar Chart & Profit Bridge", "#2563EB")
    c.line(45 * mm, h - 98 * mm, 85 * mm, h - 109 * mm)
    c.line(107 * mm, h - 98 * mm, 105 * mm, h - 109 * mm)
    c.line(167 * mm, h - 98 * mm, 128 * mm, h - 109 * mm)

    # 5-Minute Setup Steps
    c.setFillColor(colors.HexColor("#0F172A"))
    c.setFont(f_bold, 11.5)
    c.drawString(18 * mm, h - 144 * mm, "5-Minute First-Run Setup")
    steps = [
        ("1", "Duplicate a clean backup copy", "Keep the original downloaded .xlsx untouched as your annual blank template."),
        ("2", "Pick your Base Currency in FX_Settings!C20", "Use the dropdown (USD, EUR, GBP, CAD, AUD, INR, JPY, SGD, CHF, AED)."),
        ("3", "Enter current manual FX snapshot rates", "Update FX_Settings Col C so 1 unit of each foreign currency = X units of your Base Currency."),
        ("4", "Set Tax Reserve %, Default Fee % & Opening Cash", "Edit blue-shaded inputs in FX_Settings!C22:C25 to match your jurisdiction and bank balance."),
        ("5", "Clear [SAMPLE] rows & start logging", "Replace example rows in Invoices_Receivables & Expenses_MultiCurrency (keep formula columns intact!)."),
    ]
    sy = h - 152 * mm
    for num, head, desc in steps:
        c.setFillColor(colors.HexColor("#F8FAFC"))
        c.setStrokeColor(colors.HexColor("#CBD5E1"))
        c.roundRect(18 * mm, sy - 19 * mm, w - 36 * mm, 19 * mm, 2.5, stroke=1, fill=1)
        c.setFillColor(colors.HexColor("#2563EB"))
        c.circle(27 * mm, sy - 9.5 * mm, 4.5 * mm, stroke=0, fill=1)
        c.setFillColor(colors.white)
        c.setFont(f_bold, 9.5)
        c.drawCentredString(27 * mm, sy - 11.5 * mm, num)
        c.setFillColor(colors.HexColor("#0F172A"))
        c.setFont(f_bold, 9.8)
        c.drawString(36 * mm, sy - 7.5 * mm, head)
        c.setFillColor(colors.HexColor("#475569"))
        c.setFont(f_reg, 8.6)
        c.drawString(36 * mm, sy - 13.5 * mm, desc)
        sy -= 22.5 * mm

    _pdf_footer(c, w, 1, 3, f_reg)
    c.showPage()

    # ---- PAGE 2: Operating Rhythm & Workflow ----
    _pdf_header(c, w, h, "PAGE 2  •  OPERATING RHYTHM", "Weekly, Monthly & Quarterly Workflow", "Spend 15 minutes a week instead of panicking every tax season", f_reg, f_bold)

    blocks = [
        ("WEEKLY  (5–10 MIN)", "#059669", [
            "• Log new client invoices in Invoices_Receivables with original currency, due date, and estimated fee %.",
            "• Flip newly cleared invoices from Sent/Overdue to Paid — Collected Revenue & Tax Reserve update instantly.",
            "• Check Aging Bucket column (Col P) for any invoice hitting '1-30 Days' or '31-60 Days' and send a reminder.",
            "• Enter new receipts in Expenses_MultiCurrency and mark Deductible? as Yes or No.",
        ]),
        ("MONTHLY  (15 MIN)", "#2563EB", [
            "• Refresh manual FX snapshot rates in FX_Settings!C7:C16 and update the Last Updated date in Col D.",
            "• Open Monthly_PL and inspect Net Revenue, Expense Category spikes, and Operating Margin %.",
            "• Review Tax_Reserve_Summary Currency Exposure — notice if >70% of revenue sits in one client currency.",
            "• Reconcile payment processor/FX fees so your effective fee % stays realistic.",
        ]),
        ("QUARTERLY  (20 MIN)", "#7C3AED", [
            "• Check Tax_Reserve_Summary!B12 (Surplus / Shortfall) and transfer the recommended amount to tax savings.",
            "• Log the transfer inside Table 4 (Tax Transfers Log) so Dashboard funded totals stay accurate.",
            "• Open Cashflow_Forecast, adjust Base / Conservative / Growth assumptions, and review Min Runway (Months).",
            "• Save a dated snapshot copy (e.g., Finance_2026_Q3_Close.xlsx) for audit trail & year-end CPA handoff.",
        ]),
    ]
    by = h - 42 * mm
    for title, accent, bullets in blocks:
        bh = 52 * mm
        c.setFillColor(colors.HexColor("#F8FAFC"))
        c.setStrokeColor(colors.HexColor("#CBD5E1"))
        c.roundRect(18 * mm, by - bh, w - 36 * mm, bh, 3, stroke=1, fill=1)
        c.setFillColor(colors.HexColor(accent))
        c.rect(18 * mm, by - bh, 2.3 * mm, bh, stroke=0, fill=1)
        c.setFillColor(colors.HexColor("#0F172A"))
        c.setFont(f_bold, 11)
        c.drawString(25 * mm, by - 9 * mm, title)
        c.setFont(f_reg, 9.2)
        c.setFillColor(colors.HexColor("#334155"))
        ly = by - 18 * mm
        for b in bullets:
            c.drawString(25 * mm, ly, b)
            ly -= 7.8 * mm
        by -= bh + 9 * mm

    # Safe formula columns callout
    c.setFillColor(colors.HexColor("#EFF6FF"))
    c.setStrokeColor(colors.HexColor("#BFDBFE"))
    c.roundRect(18 * mm, 26 * mm, w - 36 * mm, 36 * mm, 3, stroke=1, fill=1)
    c.setFillColor(colors.HexColor("#1E3A8A"))
    c.setFont(f_bold, 9.8)
    c.drawString(24 * mm, 54 * mm, "PROTECT THESE FORMULA COLUMNS WHEN EDITING LOGS")
    c.setFont(f_mono, 8.2)
    c.setFillColor(colors.HexColor("#1E293B"))
    c.drawString(24 * mm, 46 * mm, "Invoices_Receivables:  Col D (Month), Col I (FX), Col J (Gross), Col L (Fee),")
    c.drawString(24 * mm, 40.5 * mm, "                       Col M (Net), Col O (Days Past Due), Col P (Aging Bucket)")
    c.drawString(24 * mm, 33 * mm, "Expenses_MultiCurrency: Col C (Month), Col I (FX), Col J (Base), Col L (Deductible)")

    _pdf_footer(c, w, 2, 3, f_reg)
    c.showPage()

    # ---- PAGE 3: Scenarios, Compatibility & FAQ ----
    _pdf_header(c, w, h, "PAGE 3  •  SCENARIOS & FAQ", "Forecasting, Compatibility & Disclaimers", "How to read the 3 cashflow curves and avoid common spreadsheet gotchas", f_reg, f_bold)

    faqs = [
        ("How should I interpret Conservative vs. Base vs. Growth?",
         "Conservative models a -15% revenue dip paired with +10% higher costs and slower receivables collection (75%). If your Min Runway stays above 3 months even on Conservative, you have healthy operating resilience."),
        ("Why are FX rates manual instead of auto-fetched from an API?",
         "Live Excel web functions break offline, fail across Google Sheets / LibreOffice, or get blocked behind API keys. Manual monthly snapshots via INDEX/MATCH guarantee 100% reliability everywhere — zero broken #N/A feeds."),
        ("Does this static Dashboard graphic auto-update?",
         "No! The embedded 'Demo Snapshot Visual' PNG at the very bottom of Dashboard (Row 35) illustrates the included sample dataset. The KPI cards, Quarterly Table, and live Excel Bar Chart right above it (Row 17) DO update automatically with your data — delete or replace the bottom PNG once you clear sample rows."),
        ("What software opens this workbook cleanly?",
         "Microsoft Excel (2016 / 2019 / 2021 / 365), LibreOffice Calc 7+, and Google Sheets (File → Import → Upload). All formulas strictly avoid Excel-365-only functions like XLOOKUP or LET."),
        ("Is my financial data shared anywhere?",
         "No. This is a 100% offline local workbook with zero macros, zero VBA, and zero external web connections."),
        ("Important Financial & Tax Disclaimer",
         "This bundle is an operational planning & bookkeeping organizer — not accounting, tax, or investment advice. Verify FX accounting rules, VAT/GST, and quarterly estimated tax filings with a licensed professional."),
    ]
    fy = h - 40 * mm
    for q, a in faqs:
        c.setFillColor(colors.HexColor("#F8FAFC"))
        c.setStrokeColor(colors.HexColor("#CBD5E1"))
        c.roundRect(18 * mm, fy - 30 * mm, w - 36 * mm, 30 * mm, 2.5, stroke=1, fill=1)
        c.setFillColor(colors.HexColor("#0F172A"))
        c.setFont(f_bold, 9.8)
        c.drawString(23 * mm, fy - 7.5 * mm, q)
        c.setFillColor(colors.HexColor("#475569"))
        c.setFont(f_reg, 8.6)
        # Word-wrap cleanly
        words, lines, cur = a.split(), [], ""
        for wd in words:
            trial = f"{cur} {wd}".strip()
            if c.stringWidth(trial, f_reg, 8.6) <= w - 48 * mm:
                cur = trial
            else:
                lines.append(cur)
                cur = wd
        if cur:
            lines.append(cur)
        ly = fy - 13.5 * mm
        for ln in lines[:3]:
            c.drawString(23 * mm, ly, ln)
            ly -= 4.8 * mm
        fy -= 35 * mm

    _pdf_footer(c, w, 3, 3, f_reg)
    c.save()


# ---------------------------------------------------------------------------
# Flagship Store Cover Thumbnail (1280x720)
# ---------------------------------------------------------------------------
def build_cover_png(out_path: Path, analytics: dict) -> None:
    W, H = 1280, 720
    img = Image.new("RGB", (W, H), "#0B1220")
    draw = ImageDraw.Draw(img, "RGBA")

    for x in range(0, W, 64):
        draw.line([(x, 0), (x, H)], fill=(59, 130, 246, 18), width=1)
    for y in range(0, H, 64):
        draw.line([(0, y), (W, y)], fill=(16, 185, 129, 14), width=1)

    draw.ellipse((720, -160, 1460, 580), fill=(16, 185, 129, 44))
    draw.ellipse((-120, 400, 580, 960), fill=(37, 99, 235, 48))

    f_badge = get_pil_font(16, bold=True)
    f_title = get_pil_font(52, bold=True)
    f_sub = get_pil_font(22, bold=False)
    f_feat = get_pil_font(19, bold=False)
    f_price = get_pil_font(30, bold=True)
    f_small = get_pil_font(14, bold=True)
    f_mono = get_pil_font(14, bold=True, mono=True)

    # Top Flagship Pill
    draw.rounded_rectangle((68, 56, 392, 94), radius=19, fill=(16, 185, 129, 42), outline=(52, 211, 153, 190), width=2)
    draw.text((88, 66), "FORGEDESK  •  FLAGSHIP BUNDLE", fill="#6EE7B7", font=f_badge)

    draw.text((68, 124), "Multi-Currency", fill="#F8FAFC", font=f_title)
    draw.text((68, 186), "Finance Bundle", fill="#34D399", font=f_title)

    draw.text((68, 266), "Sell globally, report in one Base Currency.", fill="#CBD5E1", font=f_sub)
    draw.text((68, 298), "Offline-ready Excel P&L, FX & Cashflow Forecast.", fill="#CBD5E1", font=f_sub)

    features = [
        "7-sheet Excel workbook (10 editable FX rates)",
        "Formula-driven Monthly P&L & AR Aging Buckets",
        "3-Scenario Quarterly Cashflow Forecast + Chart",
        "Tax Reserve Planner & Currency Exposure Audit",
        "3-Page Illustrated QuickStart PDF Guide",
    ]
    fy = 358
    for feat in features:
        draw.ellipse((70, fy + 6, 86, fy + 22), fill="#34D399")
        draw.text((100, fy), feat, fill="#E2E8F0", font=f_feat)
        fy += 42

    draw.rounded_rectangle((68, 594, 240, 654), radius=12, fill="#059669")
    draw.text((92, 606), "$19 USD", fill="#FFFFFF", font=f_price)
    draw.text((260, 614), "One-time purchase  •  Excel / Sheets / LibreOffice", fill="#94A3B8", font=f_small)

    # Right side mockup card
    cx1, cy1, cx2, cy2 = 716, 84, 1212, 636
    draw.rounded_rectangle((cx1 + 10, cy1 + 14, cx2 + 10, cy2 + 14), radius=18, fill=(0, 0, 0, 120))
    draw.rounded_rectangle((cx1, cy1, cx2, cy2), radius=18, fill="#101B30", outline="#2E446E", width=2)
    draw.rounded_rectangle((cx1, cy1, cx2, cy1 + 46), radius=18, fill="#16243E")
    draw.rectangle((cx1, cy1 + 28, cx2, cy1 + 46), fill="#16243E")
    for idx, col in enumerate(["#F43F5E", "#F59E0B", "#10B981"]):
        draw.ellipse((cx1 + 18 + idx * 18, cy1 + 17, cx1 + 28 + idx * 18, cy1 + 27), fill=col)
    draw.text((cx1 + 80, cy1 + 15), "MultiCurrency_Profit_Dashboard.xlsx", fill="#CBD5E1", font=f_mono)

    # Currency pills row
    currencies = [("USD", "#2563EB"), ("EUR", "#06B6D4"), ("GBP", "#10B981"), ("CAD", "#7C3AED"), ("AUD", "#F59E0B"), ("JPY", "#E11D48"), ("INR", "#0284C7")]
    px = cx1 + 22
    for code, col in currencies:
        draw.rounded_rectangle((px, cy1 + 64, px + 58, cy1 + 94), radius=8, fill=col)
        draw.text((px + 13, cy1 + 70), code, fill="#FFFFFF", font=f_small)
        px += 65

    # KPI mini row
    kpis = [
        ("NET REV", f"${analytics['net_revenue_base']/1000:.1f}k", "#34D399"),
        ("OP PROFIT", f"${analytics['operating_profit_base']/1000:.1f}k", "#60A5FA"),
        ("OPEN AR", f"${analytics['open_receivables_base']/1000:.1f}k", "#FBBF24"),
    ]
    kx = cx1 + 22
    for lbl, val, acc in kpis:
        draw.rounded_rectangle((kx, cy1 + 112, kx + 144, cy1 + 188), radius=10, fill="#192844", outline="#2A3E63", width=1)
        draw.rectangle((kx, cy1 + 112, kx + 4, cy1 + 188), fill=acc)
        draw.text((kx + 14, cy1 + 124), lbl, fill="#94A3B8", font=f_small)
        draw.text((kx + 14, cy1 + 148), val, fill="#F8FAFC", font=get_pil_font(23, bold=True))
        kx += 154

    # Cashflow 3-scenario mini chart
    draw.rounded_rectangle((cx1 + 22, cy1 + 206, cx2 - 22, cy1 + 422), radius=10, fill="#0B1424", outline="#243554", width=1)
    draw.text((cx1 + 38, cy1 + 220), "QUARTERLY CASHFLOW FORECAST (3 SCENARIOS)", fill="#94A3B8", font=f_small)
    # Grid lines
    for gy in (cy1 + 266, cy1 + 314, cy1 + 362, cy1 + 398):
        draw.line([(cx1 + 38, gy), (cx2 - 38, gy)], fill=(100, 116, 139, 55), width=1)
    xs = [cx1 + 64, cx1 + 180, cx1 + 296, cx1 + 412]
    growth_pts = [(xs[0], cy1 + 360), (xs[1], cy1 + 322), (xs[2], cy1 + 284), (xs[3], cy1 + 248)]
    base_pts = [(xs[0], cy1 + 368), (xs[1], cy1 + 340), (xs[2], cy1 + 312), (xs[3], cy1 + 284)]
    cons_pts = [(xs[0], cy1 + 382), (xs[1], cy1 + 370), (xs[2], cy1 + 360), (xs[3], cy1 + 350)]
    for pts, col in [(growth_pts, "#34D399"), (base_pts, "#60A5FA"), (cons_pts, "#FBBF24")]:
        draw.line(pts, fill=col, width=4)
        for px0, py0 in pts:
            draw.ellipse((px0 - 5, py0 - 5, px0 + 5, py0 + 5), fill=col)
    for idx, q in enumerate(["Q1", "Q2", "Q3", "Q4"]):
        draw.text((xs[idx] - 10, cy1 + 402), q, fill="#94A3B8", font=f_small)

    # Bottom pills
    draw.rounded_rectangle((cx1 + 22, cy1 + 440, cx2 - 22, cy2 - 22), radius=10, fill="#192844", outline="#2E446E", width=1)
    draw.text((cx1 + 36, cy1 + 455), "7 FORMULA-DRIVEN SHEETS  •  ZERO MACROS", fill="#6EE7B7", font=f_small)
    draw.text((cx1 + 36, cy1 + 481), "Dashboard • FX • Invoices • Expenses • P&L • Tax", fill="#CBD5E1", font=f_small)
    draw.text((cx1 + 36, cy1 + 505), "+ Forecast & 3-Page QuickStart PDF", fill="#94A3B8", font=f_small)

    img.save(out_path, "PNG", optimize=True)


QUICKSTART_CONTENT = """# ForgeDesk — Multi-Currency Finance Bundle (Quick Start)

Thank you for purchasing the **Multi-Currency Freelance & Indie Finance Bundle v1.0**!

## Contents
- `ForgeDesk_MultiCurrency_Profit_Dashboard.xlsx` — 7-sheet offline-ready workbook (`Dashboard`, `FX_Settings`, `Invoices_Receivables`, `Expenses_MultiCurrency`, `Monthly_PL`, `Tax_Reserve_Summary`, `Cashflow_Forecast`).
- `ForgeDesk_QuickStart_Guide.pdf` — 3-page illustrated A4 setup, workflow & FAQ guide.
- `BUYER_QUICK_START.md` — this quick-start file.

## 5-Minute Setup
1. Save a backup copy of the workbook before replacing `[SAMPLE]` rows.
2. In **`FX_Settings`**, choose your **Base Reporting Currency** (`C20`) and update the manual FX conversion rates (`C7:C16`) to match your current bank/Wise reference rates.
3. Adjust your estimated **Tax Reserve %** (`C22`), **Default Fee %** (`C23`), and **Opening Cash Balance** (`C25`).
4. Replace `[SAMPLE]` rows in **`Invoices_Receivables`** and **`Expenses_MultiCurrency`** with your real records (preserve the auto-calculated formula columns!).
5. View live KPIs, quarterly P&L, receivables aging, currency concentration, and 3-scenario cashflow forecasts on **`Dashboard`** and **`Cashflow_Forecast`**.

## Notes
- FX rates are manual editable inputs (no broken external API feeds).
- Compatible with Microsoft Excel, Google Sheets, and LibreOffice Calc (no `XLOOKUP`, `LET`, or VBA macros).
- Planning organizer only — not legal, tax, or accounting advice.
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
    total_formulas = 0
    errors = []
    sheets = {}
    for name in wb.sheetnames:
        ws = wb[name]
        fc = 0
        for row in ws.iter_rows(values_only=True):
            for v in row:
                if isinstance(v, str) and v.startswith("="):
                    fc += 1
                    total_formulas += 1
                    for tok in bad_tokens:
                        if tok in v:
                            errors.append(f"{name}: forbidden token {tok} in {v}")
        sheets[name] = {"rows": ws.max_row, "cols": ws.max_column, "formulas": fc, "charts": len(ws._charts), "images": len(ws._images)}
    if errors:
        raise ValueError(f"Workbook verification failed: {errors}")
    return {"sheets": sheets, "total_formulas": total_formulas, "verified_no_bad_tokens": True}


def main() -> None:
    analytics = compute_sample_analytics()
    chart_png = OUTPUT_DIR / CHART_PNG_NAME
    xlsx_path = OUTPUT_DIR / XLSX_NAME
    pdf_path = OUTPUT_DIR / PDF_NAME
    cover_path = OUTPUT_DIR / COVER_NAME
    qs_path = OUTPUT_DIR / QUICKSTART_NAME
    zip_path = OUTPUT_DIR / ZIP_NAME

    build_dashboard_visual(chart_png, analytics)
    build_excel(xlsx_path, chart_png)
    build_quickstart_pdf(pdf_path)
    build_cover_png(cover_path, analytics)
    qs_path.write_text(QUICKSTART_CONTENT, encoding="utf-8")

    # Package buyer zip (do not ship temporary chart_png separately — it's embedded in xlsx!)
    pack_files = [xlsx_path, pdf_path, qs_path]
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in pack_files:
            zi = zipfile.ZipInfo(filename=p.name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(zi, p.read_bytes())

    wb_check = verify_workbook(xlsx_path)
    assert pdf_path.read_bytes()[:5] == b"%PDF-", "Invalid PDF header!"
    with zipfile.ZipFile(zip_path, "r") as zf:
        assert zf.testzip() is None
        zip_members = zf.namelist()
        assert len(zip_members) == len(pack_files)

    all_outputs = [xlsx_path, pdf_path, cover_path, qs_path, zip_path]
    manifest = {
        "product": PRODUCT_NAME,
        "sku": "T019",
        "version": PRODUCT_VERSION,
        "price_usd": 19,
        "built_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "files": [
            {"name": p.name, "size_bytes": p.stat().st_size, "sha256": sha256_file(p)}
            for p in all_outputs
        ],
        "zip_contents": zip_members,
        "excel_verification": wb_check,
        "sample_arithmetic_check": analytics,
    }
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[OK] Built {PRODUCT_NAME} -> {zip_path} ({zip_path.stat().st_size:,} bytes)")
    print(f"     Excel formulas verified: {wb_check['total_formulas']} | Sheets: {list(wb_check['sheets'].keys())}")


if __name__ == "__main__":
    main()
