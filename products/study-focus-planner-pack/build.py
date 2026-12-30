"""
ForgeDesk — Study & Focus Planner Pack (T038 / Product #4) Builder
Builds deterministic, print-ready deliverables into ./output/ and writes ./manifest.json.
Run: python build.py
"""
from __future__ import annotations

import hashlib
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.chart import BarChart, DoughnutChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.formatting.rule import CellIsRule, ColorScaleRule, DataBarRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

PRODUCT_NAME = "Study & Focus Planner Pack"
XLSX_NAME = "ForgeDesk_Study_Focus_Tracker.xlsx"
PDF_NAME = "ForgeDesk_Study_Focus_Planner_A4.pdf"
COVER_NAME = "preview_cover.png"
QS_NAME = "BUYER_QUICK_START.md"
ZIP_NAME = "ForgeDesk_Study_Focus_Planner_Pack_v1.zip"

INK = "09090B"
MUTED = "5B5B64"
ACCENT = "1D4ED8"
ACCENT_SOFT = "EFF4FF"
BORDER = "E4E4E7"
SUBTLE = "F4F4F5"
SUCCESS = "065F46"
WARN = "92400E"
DANGER = "B91C1C"

SUBJECTS = ["Mathematics", "Physics", "Chemistry", "Biology", "English", "History", "Computer Science", "Other"]
TECHNIQUES = ["Active Recall", "Flashcards", "Pomodoro Deep Work", "Past Papers", "Feynman Explanation", "Reading & Notes"]
STATUSES = ["Not Started", "Studying", "Revised", "Mastered"]
PRIORITIES = ["High", "Medium", "Low"]


def _fill(hex_color: str) -> PatternFill:
    return PatternFill("solid", fgColor=hex_color)


def _thin(color: str = BORDER) -> Side:
    return Side(style="thin", color=color)


def style_title(ws, title: str, subtitle: str, max_col: int) -> None:
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max_col)
    c = ws.cell(row=1, column=1, value=title)
    c.font = Font(name="Segoe UI", size=18, bold=True, color=INK)
    c.fill = _fill(ACCENT)
    c.font = Font(name="Segoe UI", size=18, bold=True, color="FFFFFF")
    c.alignment = Alignment(vertical="center", horizontal="left", indent=1)
    ws.row_dimensions[1].height = 38
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max_col)
    c2 = ws.cell(row=2, column=2 - 1, value=subtitle)
    c2.font = Font(name="Segoe UI", size=10, italic=True, color=MUTED)
    c2.alignment = Alignment(vertical="center", horizontal="left", indent=1)
    ws.row_dimensions[2].height = 24


def style_header(ws, row: int, headers: list[str], widths: list[int]) -> None:
    for idx, (h, w) in enumerate(zip(headers, widths), start=1):
        c = ws.cell(row=row, column=idx, value=h)
        c.font = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
        c.fill = _fill(INK)
        c.alignment = Alignment(vertical="center", horizontal="left", wrap_text=True)
        c.border = Border(bottom=_thin(INK))
        ws.column_dimensions[get_column_letter(idx)].width = w
    ws.row_dimensions[row].height = 26


def style_body(ws, r1: int, r2: int, c2: int) -> None:
    for r in range(r1, r2 + 1):
        for c in range(1, c2 + 1):
            cell = ws.cell(row=r, column=c)
            cell.font = Font(name="Segoe UI", size=10, color=INK)
            cell.alignment = Alignment(vertical="center", wrap_text=True)
            cell.border = Border(bottom=_thin("F0F0F2"))


def add_list_validation(ws, formula_list: list[str], cell_range: str) -> None:
    dv = DataValidation(type="list", formula1='"' + ",".join(formula_list) + '"', allow_blank=True)
    dv.error = "Choose a value from the list."
    dv.errorTitle = "Invalid entry"
    ws.add_data_validation(dv)
    dv.add(cell_range)


def build_excel(out_path: Path) -> dict:
    wb = Workbook()

    # ---------------- Dashboard ----------------
    ws = wb.active
    ws.title = "Dashboard"
    ws.sheet_view.showGridLines = False
    style_title(ws, "Study & Focus Dashboard", "Live totals update automatically from Study_Log, Flashcard_Log and Syllabus_Tracker.", 8)
    for col, w in zip("ABCDEFGH", [24, 16, 16, 16, 16, 16, 16, 16]):
        ws.column_dimensions[col].width = w
    kpis = [
        ("Planned Hours", '=IFERROR(SUM(Study_Log!F6:F125)/60,0)', "0.0"),
        ("Actual Focus Hours", '=IFERROR(SUM(Study_Log!G6:G125)/60,0)', "0.0"),
        ("Sessions Logged", '=COUNTA(Study_Log!A6:A125)', "0"),
        ("Avg Focus Rating", '=IFERROR(AVERAGE(Study_Log!H6:H125),0)', "0.0"),
        ("Cards Reviewed", '=IFERROR(SUM(Flashcard_Log!C6:C65),0)', "#,##0"),
        ("Avg Retention", '=IFERROR(AVERAGE(Flashcard_Log!F6:F65),0)', "0%"),
    ]
    for i, (label, formula, fmt) in enumerate(kpis):
        r = 4 + (i // 3) * 3
        c = 1 + (i % 3) * 3
        ws.merge_cells(start_row=r, start_column=c, end_row=r, end_column=c + 1)
        lc = ws.cell(row=r, column=c, value=label)
        lc.font = Font(name="Segoe UI", size=9, bold=True, color=MUTED)
        lc.alignment = Alignment(vertical="center")
        ws.merge_cells(start_row=r + 1, start_column=c, end_row=r + 1, end_column=c + 1)
        vc = ws.cell(row=r + 1, column=c, value=formula)
        vc.font = Font(name="Segoe UI", size=18, bold=True, color=ACCENT)
        vc.number_format = fmt
        vc.fill = _fill(ACCENT_SOFT)
        vc.alignment = Alignment(vertical="center", horizontal="left", indent=1)
        ws.row_dimensions[r].height = 20
        ws.row_dimensions[r + 1].height = 34
    # subject summary table
    ws.cell(row=11, column=1, value="Subject Summary").font = Font(name="Segoe UI", size=13, bold=True, color=INK)
    style_header(ws, 12, ["Subject", "Actual Min", "Actual Hours", "Sessions", "Avg Focus"], [24, 16, 16, 16, 16])
    for i, subj in enumerate(SUBJECTS, start=13):
        ws.cell(row=i, column=1, value=subj)
        ws.cell(row=i, column=2, value=f'=SUMIF(Study_Log!$B$6:$B$125,A{i},Study_Log!$G$6:$G$125)')
        ws.cell(row=i, column=3, value=f'=IFERROR(B{i}/60,0)').number_format = "0.0"
        ws.cell(row=i, column=4, value=f'=COUNTIF(Study_Log!$B$6:$B$125,A{i})')
        ws.cell(row=i, column=5, value=f'=IFERROR(AVERAGEIF(Study_Log!$B$6:$B$125,A{i},Study_Log!$H$6:$H$125),0)').number_format = "0.0"
    style_body(ws, 13, 20, 5)
    chart = BarChart()
    chart.type = "col"
    chart.style = 10
    chart.title = "Actual Minutes by Subject"
    chart.y_axis.title = "Minutes"
    chart.x_axis.title = "Subject"
    data = Reference(ws, min_col=2, min_row=12, max_row=20)
    cats = Reference(ws, min_col=1, min_row=13, max_row=20)
    chart.add_data(data, titles_from_data=True)
    chart.set_categories(cats)
    chart.height = 8.5
    chart.width = 18
    ws.add_chart(chart, "G11")
    ws.cell(row=23, column=1, value="Next 7 Days: Reviews Due").font = Font(name="Segoe UI", size=12, bold=True, color=INK)
    style_header(ws, 24, ["Day", "Reviews Due", "Flashcards Due", "Planned Min"], [24, 16, 16, 16])
    for i in range(7):
        r = 25 + i
        ws.cell(row=r, column=1, value=f"=TEXT(TODAY()+{i},\"ddd, mmm d\")")
        ws.cell(row=r, column=2, value=f'=COUNTIF(Syllabus_Tracker!$H$6:$H$85,TODAY()+{i})')
        ws.cell(row=r, column=3, value=f'=COUNTIF(Flashcard_Log!$G$6:$G$65,TODAY()+{i})')
        ws.cell(row=r, column=4, value=f'=SUMIF(Weekly_Plan!$B$6:$B$27,TEXT(TODAY()+{i},"dddd"),Weekly_Plan!$E$6:$E$27)')
    style_body(ws, 25, 31, 4)
    ws.freeze_panes = "A4"

    # ---------------- Weekly_Plan ----------------
    ws2 = wb.create_sheet("Weekly_Plan")
    ws2.sheet_view.showGridLines = False
    style_title(ws2, "Weekly Study Timetable", "Plan realistic blocks. Keep one buffer block empty for catch-up.", 7)
    style_header(ws2, 4, ["Day", "Start", "End", "Subject", "Planned Min", "Focus Goal / Topic", "Status"], [14, 10, 10, 18, 14, 38, 14])
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    blocks = [
        ("16:30", "17:15", "Mathematics", 45, "Problem set: core methods", "Planned"),
        ("17:30", "18:15", "Physics", 45, "Active recall + 5 past-paper questions", "Planned"),
        ("19:00", "19:50", "Chemistry", 50, "Flashcards + weak-topic review", "Planned"),
        ("16:30", "17:15", "Biology", 45, "Diagram recall and cloze cards", "Planned"),
        ("17:30", "18:15", "Mathematics", 45, "Mixed timed practice", "Planned"),
        ("10:00", "11:00", "Computer Science", 60, "Past paper + mark scheme review", "Planned"),
        ("10:00", "10:45", "English", 45, "Weekly review + plan next week", "Buffer"),
    ]
    for i in range(21):
        r = 5 + i
        day = days[i % 7]
        b = blocks[i // 7] if i < 21 else ("", "", "", "", "", "")
        ws2.cell(row=r, column=1, value=day)
        ws2.cell(row=r, column=2, value=b[0])
        ws2.cell(row=r, column=3, value=b[1])
        ws2.cell(row=r, column=4, value=b[2])
        ws2.cell(row=r, column=5, value=b[3] if b[3] != "" else None)
        ws2.cell(row=r, column=6, value=b[4])
        ws2.cell(row=r, column=7, value=b[5] if i < 21 else None)
    style_body(ws2, 5, 25, 7)
    add_list_validation(ws2, SUBJECTS, "D5:D25")
    add_list_validation(ws2, ["Planned", "Done", "Skipped", "Buffer"], "G5:G25")
    ws2.conditional_formatting.add("G5:G25", FormulaRule(formula=['$G5="Done"'], fill=_fill("D1FAE5"), font=Font(color=SUCCESS, bold=True)))
    ws2.conditional_formatting.add("G5:G25", FormulaRule(formula=['$G5="Skipped"'], fill=_fill("FEE2E2"), font=Font(color=DANGER)))
    ws2.conditional_formatting.add("G5:G25", FormulaRule(formula=['$G5="Buffer"'], fill=_fill("FEF3C7"), font=Font(color=WARN)))
    ws2.cell(row=27, column=1, value="Total planned hours").font = Font(name="Segoe UI", size=10, bold=True, color=INK)
    ws2.cell(row=27, column=5, value='=IFERROR(SUM(E5:E25)/60,0)').number_format = "0.0"
    ws2.cell(row=27, column=5).font = Font(name="Segoe UI", size=11, bold=True, color=ACCENT)
    ws2.freeze_panes = "A5"

    # ---------------- Study_Log ----------------
    ws3 = wb.create_sheet("Study_Log")
    ws3.sheet_view.showGridLines = False
    style_title(ws3, "Study Session Log", "Log every focused block. The dashboard and charts update instantly.", 10)
    style_header(ws3, 4, ["Date", "Subject", "Topic", "Technique", "Week", "Planned Min", "Actual Min", "Focus 1-5", "Notes / Questions", "Done?"], [12, 18, 26, 20, 8, 12, 12, 10, 34, 10])
    sample = [
        ("2026-01-05", "Mathematics", "Integration by parts", "Pomodoro Deep Work", 50, 50, 4, "Redo Q7 and Q9 tomorrow"),
        ("2026-01-05", "Physics", "Rotational dynamics", "Active Recall", 45, 40, 3, "Review moment of inertia table"),
        ("2026-01-06", "Chemistry", "Periodic trends", "Flashcards", 30, 35, 5, "Deck retention 82%"),
    ]
    for i in range(1, 121):
        r = 4 + i
        s = sample[i - 1] if i <= len(sample) else None
        ws3.cell(row=r, column=1, value=s[0] if s else None)
        ws3.cell(row=r, column=2, value=s[1] if s else None)
        ws3.cell(row=r, column=3, value=s[2] if s else None)
        ws3.cell(row=r, column=4, value=s[3] if s else None)
        ws3.cell(row=r, column=5, value=f'=IF(A{r}="","",WEEKNUM(A{r},2))')
        ws3.cell(row=r, column=6, value=s[4] if s else None)
        ws3.cell(row=r, column=7, value=s[5] if s else None)
        ws3.cell(row=r, column=8, value=s[6] if s else None)
        ws3.cell(row=r, column=9, value=s[7] if s else None)
        ws3.cell(row=r, column=10, value=f'=IF(A{r}="","",IF(G{r}="","Open","Logged"))')
    style_body(ws3, 5, 124, 10)
    add_list_validation(ws3, SUBJECTS, "B5:B124")
    add_list_validation(ws3, TECHNIQUES, "D5:D124")
    add_list_validation(ws3, ["1", "2", "3", "4", "5"], "H5:H124")
    for col in ("A",):
        for r in range(5, 125):
            ws3.cell(row=r, column=1).number_format = "yyyy-mm-dd"
    ws3.conditional_formatting.add("H5:H124", ColorScaleRule(start_type="num", start_value=1, start_color="FECACA", mid_type="num", mid_value=3, mid_color="FEF3C7", end_type="num", end_value=5, end_color="BBF7D0"))
    ws3.freeze_panes = "A5"
    ws3.auto_filter.ref = "A4:J124"

    # ---------------- Flashcard_Log ----------------
    ws4 = wb.create_sheet("Flashcard_Log")
    ws4.sheet_view.showGridLines = False
    style_title(ws4, "Flashcard & Spaced Repetition Log", "Track review volume, recall accuracy and the next spaced review date.", 8)
    style_header(ws4, 4, ["Review Date", "Deck", "Cards Reviewed", "Again (1)", "Good / Easy", "Retention %", "Next Review", "Notes"], [14, 22, 15, 12, 13, 13, 14, 34])
    sample_fc = [("2026-01-05", "Cell Biology", 40, 6, 34, None, None, "Mitochondria & membrane transport"),
                 ("2026-01-06", "Spanish Essentials", 30, 4, 26, None, None, "Irregular verbs")]
    for i in range(1, 61):
        r = 4 + i
        s = sample_fc[i - 1] if i <= len(sample_fc) else None
        ws4.cell(row=r, column=1, value=s[0] if s else None).number_format = "yyyy-mm-dd"
        ws4.cell(row=r, column=2, value=s[1] if s else None)
        ws4.cell(row=r, column=3, value=s[2] if s else None)
        ws4.cell(row=r, column=4, value=s[3] if s else None)
        ws4.cell(row=r, column=5, value=s[4] if s else None)
        ws4.cell(row=r, column=6, value=f'=IF(OR(C{r}="",C{r}=0),"",E{r}/C{r})').number_format = "0%"
        ws4.cell(row=r, column=7, value=f'=IF(A{r}="","",A{r}+IF(F{r}="",1,IF(F{r}>=0.85,4,IF(F{r}>=0.65,2,1))))').number_format = "yyyy-mm-dd"
        ws4.cell(row=r, column=8, value=s[7] if s else None)
    style_body(ws4, 5, 64, 8)
    ws4.conditional_formatting.add("F5:F64", CellIsRule(operator="lessThan", formula=["0.65"], fill=_fill("FEE2E2"), font=Font(color=DANGER, bold=True)))
    ws4.conditional_formatting.add("F5:F64", CellIsRule(operator="greaterThanOrEqual", formula=["0.85"], fill=_fill("D1FAE5"), font=Font(color=SUCCESS, bold=True)))
    ws4.freeze_panes = "A5"

    # ---------------- Syllabus_Tracker ----------------
    ws5 = wb.create_sheet("Syllabus_Tracker")
    ws5.sheet_view.showGridLines = False
    style_title(ws5, "Syllabus & Confidence Tracker", "List every chapter. Set status and confidence; the next review date is spaced automatically.", 8)
    style_header(ws5, 4, ["Subject", "Chapter / Unit", "Weight %", "Status", "Confidence 1-5", "Last Reviewed", "Next Review", "Next Action"], [18, 30, 10, 15, 14, 14, 14, 34])
    sample_sy = [
        ("Mathematics", "Integration", 12, "Studying", 3, "2026-01-05", None, "Mixed past-paper questions"),
        ("Physics", "Rotational Motion", 10, "Studying", 2, "2026-01-05", None, "Redo moment of inertia derivations"),
        ("Biology", "Cell Structure", 8, "Revised", 4, "2026-01-04", None, "Flashcards + diagram recall"),
    ]
    for i in range(1, 81):
        r = 4 + i
        s = sample_sy[i - 1] if i <= len(sample_sy) else None
        ws5.cell(row=r, column=1, value=s[0] if s else None)
        ws5.cell(row=r, column=2, value=s[1] if s else None)
        ws5.cell(row=r, column=3, value=s[2] if s else None).number_format = "0%"
        ws5.cell(row=r, column=4, value=s[3] if s else None)
        ws5.cell(row=r, column=5, value=s[4] if s else None)
        ws5.cell(row=r, column=6, value=s[5] if s else None).number_format = "yyyy-mm-dd"
        ws5.cell(row=r, column=7, value=f'=IF(OR(F{r}="",E{r}=""),"",F{r}+CHOOSE(E{r},1,2,4,7,14))').number_format = "yyyy-mm-dd"
        ws5.cell(row=r, column=8, value=s[7] if s else None)
    style_body(ws5, 5, 84, 8)
    add_list_validation(ws5, SUBJECTS, "A5:A84")
    add_list_validation(ws5, STATUSES, "D5:D84")
    add_list_validation(ws5, ["1", "2", "3", "4", "5"], "E5:E84")
    ws5.conditional_formatting.add("D5:D84", FormulaRule(formula=['$D5="Mastered"'], fill=_fill("D1FAE5"), font=Font(color=SUCCESS, bold=True)))
    ws5.conditional_formatting.add("D5:D84", FormulaRule(formula=['$D5="Studying"'], fill=_fill("FEF3C7"), font=Font(color=WARN)))
    ws5.conditional_formatting.add("E5:E84", ColorScaleRule(start_type="num", start_value=1, start_color="FECACA", mid_type="num", mid_value=3, mid_color="FEF3C7", end_type="num", end_value=5, end_color="BBF7D0"))
    ws5.freeze_panes = "A5"
    # status donut
    ws5.cell(row=4, column=10, value="Status").font = Font(name="Segoe UI", size=9, bold=True, color=MUTED)
    ws5.cell(row=4, column=11, value="Count").font = Font(name="Segoe UI", size=9, bold=True, color=MUTED)
    for i, st in enumerate(STATUSES, start=5):
        ws5.cell(row=i, column=10, value=st)
        ws5.cell(row=i, column=11, value=f'=COUNTIF($D$5:$D$84,J{i})')
    ws5.column_dimensions["J"].width = 16
    ws5.column_dimensions["K"].width = 10
    donut = DoughnutChart()
    donut.title = "Syllabus Status"
    ddata = Reference(ws5, min_col=11, min_row=4, max_row=8)
    dcats = Reference(ws5, min_col=10, min_row=5, max_row=8)
    donut.add_data(ddata, titles_from_data=True)
    donut.set_categories(dcats)
    donut.height = 7
    donut.width = 12
    ws5.add_chart(donut, "M4")

    # ---------------- Exam_Countdown ----------------
    ws6 = wb.create_sheet("Exam_Countdown")
    ws6.sheet_view.showGridLines = False
    style_title(ws6, "Exam Countdown & Target Scores", "Enter exam dates once. Days left updates every time you open the workbook.", 7)
    style_header(ws6, 4, ["Exam / Paper", "Date", "Days Left", "Priority", "Target %", "Weakest Topic", "Revision Notes"], [26, 12, 11, 11, 11, 26, 36])
    sample_ex = [("Mathematics Paper 1", "2026-03-12", None, "High", 0.85, "Integration", "Timed past papers weekly"),
                 ("Physics Paper 1", "2026-03-15", None, "High", 0.80, "Rotational dynamics", "Formula sheet + 2 papers/week")]
    for i in range(1, 21):
        r = 4 + i
        s = sample_ex[i - 1] if i <= len(sample_ex) else None
        ws6.cell(row=r, column=1, value=s[0] if s else None)
        ws6.cell(row=r, column=2, value=s[1] if s else None).number_format = "yyyy-mm-dd"
        ws6.cell(row=r, column=3, value=f'=IF(B{r}="","",B{r}-TODAY())')
        ws6.cell(row=r, column=4, value=s[3] if s else None)
        ws6.cell(row=r, column=5, value=s[4] if s else None).number_format = "0%"
        ws6.cell(row=r, column=6, value=s[5] if s else None)
        ws6.cell(row=r, column=7, value=s[6] if s else None)
    style_body(ws6, 5, 24, 7)
    add_list_validation(ws6, PRIORITIES, "D5:D24")
    ws6.conditional_formatting.add("C5:C24", CellIsRule(operator="lessThan", formula=["30"], fill=_fill("FEE2E2"), font=Font(color=DANGER, bold=True)))
    ws6.conditional_formatting.add("C5:C24", CellIsRule(operator="between", formula=["30", "60"], fill=_fill("FEF3C7"), font=Font(color=WARN, bold=True)))
    ws6.freeze_panes = "A5"

    for sheet in wb.worksheets:
        sheet.sheet_properties.pageSetUpPr.fitToPage = True
        sheet.page_setup.orientation = "landscape"
        sheet.page_setup.fitToWidth = 1
        sheet.page_setup.fitToHeight = 0

    wb.save(out_path)

    # Verify
    wb2 = load_workbook(out_path, data_only=False)
    formula_count = 0
    for sh in wb2.worksheets:
        for row in sh.iter_rows():
            for cell in row:
                if isinstance(cell.value, str) and cell.value.startswith("="):
                    formula_count += 1
    assert wb2.sheetnames == ["Dashboard", "Weekly_Plan", "Study_Log", "Flashcard_Log", "Syllabus_Tracker", "Exam_Countdown"]
    assert formula_count >= 250, f"Expected 250+ formulas, got {formula_count}"
    return {"sheets": wb2.sheetnames, "formula_count": formula_count, "charts": 2}


# ---------------- PDF Planner ----------------
PAGE_W, PAGE_H = A4
M = 42
C_INK = colors.HexColor("#09090B")
C_MUTED = colors.HexColor("#5B5B64")
C_ACCENT = colors.HexColor("#1D4ED8")
C_BORDER = colors.HexColor("#D4D4D8")
C_SOFT = colors.HexColor("#F4F4F5")
C_ACCENT_SOFT = colors.HexColor("#EFF4FF")
C_WHITE = colors.white


def footer(c: canvas.Canvas, page_no: int, label: str) -> None:
    c.setStrokeColor(C_BORDER)
    c.setLineWidth(0.6)
    c.line(M, 30, PAGE_W - M, 30)
    c.setFont("Helvetica", 7.5)
    c.setFillColor(C_MUTED)
    c.drawString(M, 20, "ForgeDesk Study & Focus Planner  |  Print A4, reuse every term")
    c.drawRightString(PAGE_W - M, 20, f"{label}  ·  Page {page_no}")


def page_header(c: canvas.Canvas, title: str, subtitle: str, kicker: str) -> float:
    c.setFillColor(C_ACCENT)
    c.rect(M, PAGE_H - 52, 28, 4, stroke=0, fill=1)
    c.setFont("Helvetica-Bold", 8)
    c.drawString(M + 36, PAGE_H - 52, kicker.upper())
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 21)
    c.drawString(M, PAGE_H - 78, title)
    c.setFillColor(C_MUTED)
    c.setFont("Helvetica", 9.5)
    c.drawString(M, PAGE_H - 94, subtitle)
    c.setStrokeColor(C_BORDER)
    c.line(M, PAGE_H - 104, PAGE_W - M, PAGE_H - 104)
    return PAGE_H - 118


def wrapped(c: canvas.Canvas, text: str, x: float, y: float, width: float, font: str = "Helvetica", size: float = 9.5, leading: float = 13, color=C_INK) -> float:
    c.setFont(font, size)
    c.setFillColor(color)
    words = text.split()
    line = ""
    for w in words:
        test = (line + " " + w).strip()
        if c.stringWidth(test, font, size) <= width:
            line = test
        else:
            c.drawString(x, y, line)
            y -= leading
            line = w
    if line:
        c.drawString(x, y, line)
        y -= leading
    return y


def checkbox(c: canvas.Canvas, x: float, y: float, size: float = 8, label: str = "") -> None:
    c.setStrokeColor(C_BORDER)
    c.setLineWidth(0.8)
    c.roundRect(x, y, size, size, 1.5, stroke=1, fill=0)
    if label:
        c.setFont("Helvetica", 9)
        c.setFillColor(C_INK)
        c.drawString(x + size + 6, y + 1.5, label)


def ruled_line(c: canvas.Canvas, x: float, y: float, width: float, color=C_BORDER) -> None:
    c.setStrokeColor(color)
    c.setLineWidth(0.5)
    c.line(x, y, x + width, y)


def build_pdf(out_path: Path) -> dict:
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setTitle("ForgeDesk Study & Focus Planner — A4 Printable Pack")
    c.setAuthor("ForgeDesk")
    page = 1

    # 1. Cover
    c.setFillColor(C_INK)
    c.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
    c.setFillColor(C_ACCENT)
    c.rect(M, PAGE_H - 86, 44, 5, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(M, PAGE_H - 62, "FORGEDESK  /  PRINTABLE SYSTEM")
    c.setFont("Helvetica-Bold", 34)
    c.drawString(M, PAGE_H - 176, "Study & Focus")
    c.drawString(M, PAGE_H - 216, "Planner Pack")
    c.setFont("Helvetica", 12)
    c.setFillColor(colors.HexColor("#A1A1AA"))
    wrapped(c, "A calm, printable A4 system for planning your week, protecting deep-focus blocks, tracking active recall and walking into exams prepared.", M, PAGE_H - 252, 360, "Helvetica", 11.5, 17, colors.HexColor("#D4D4D8"))
    items = [
        ("01", "Weekly Study Timetable", "Hourly grid, subject blocks and one deliberate buffer block."),
        ("02", "Daily Focus Plan", "Top three outcomes, Pomodoro tracker and a 3-line shutdown review."),
        ("03", "Active Recall Log", "Spaced review dates (+1, +3, +7, +14) for flashcards and past papers."),
        ("04", "Weekly Review", "A 15-minute reset to catch weak topics before they compound."),
        ("05", "Syllabus Matrix", "Confidence ratings and next actions for every chapter."),
        ("06", "Exam Sprint", "Countdown table and a four-week sprint grid."),
    ]
    y = PAGE_H - 322
    for num, head, body in items:
        c.setFillColor(C_ACCENT)
        c.setFont("Helvetica-Bold", 9)
        c.drawString(M, y, num)
        c.setFillColor(C_WHITE)
        c.setFont("Helvetica-Bold", 10.5)
        c.drawString(M + 28, y, head)
        c.setFillColor(colors.HexColor("#A1A1AA"))
        c.setFont("Helvetica", 8.5)
        c.drawString(M + 190, y, body)
        c.setStrokeColor(colors.HexColor("#27272A"))
        c.line(M, y - 10, PAGE_W - M, y - 10)
        y -= 31
    c.setFillColor(colors.HexColor("#18181B"))
    c.roundRect(M, 58, PAGE_W - 2 * M, 62, 8, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(M + 16, 99, "STUDENT / TERM")
    ruled_line(c, M + 16, 82, 210, colors.HexColor("#3F3F46"))
    c.drawString(M + 260, 99, "START DATE")
    ruled_line(c, M + 260, 82, 190, colors.HexColor("#3F3F46"))
    c.setFont("Helvetica", 7.5)
    c.setFillColor(colors.HexColor("#A1A1AA"))
    c.drawString(M + 16, 68, "8 printable A4 pages  ·  Companion to the ForgeDesk Excel Study Tracker  ·  Print at 100% scale")
    c.showPage()

    # 2. How to use + weekly system
    page += 1
    y = page_header(c, "How to Use This Planner", "A simple weekly operating system: plan, focus, recall, review.", "Start here")
    steps = [
        ("1. Plan the week on Sunday (20 minutes)", "Open the Weekly Timetable and block realistic study sessions by subject. Leave one buffer block empty for catch-up. Aim for focused hours you can repeat, not a fantasy schedule."),
        ("2. Start each day with three outcomes", "On the Daily Focus Plan, write the three outcomes that would make today a win. Pick the hardest one first while attention is fresh."),
        ("3. Run timed focus blocks", "Work in 25 or 50-minute blocks with the phone in another room. Mark one circle per completed block. After each block, write one line about what you actually learned."),
        ("4. Review actively, not passively", "End each session with active recall: close the book and write what you remember, answer flashcards, or explain the idea aloud. Log cards in the Active Recall Log."),
        ("5. Space your reviews", "Review new material after 1 day, 3 days, 7 days and 14 days. The spaced-review columns on the recall sheet tell you exactly when each card set is due."),
        ("6. Reset every week", "Use the Weekly Review page to spot weak topics, unfinished blocks and upcoming exams. Adjust next week's plan before Monday."),
    ]
    for head, body in steps:
        c.setFillColor(C_ACCENT_SOFT)
        c.roundRect(M, y - 48, PAGE_W - 2 * M, 46, 6, stroke=0, fill=1)
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 10.5)
        c.drawString(M + 12, y - 13, head)
        wrapped(c, body, M + 12, y - 27, PAGE_W - 2 * M - 24, "Helvetica", 8.8, 11.5, C_MUTED)
        y -= 57
    y -= 4
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 13)
    c.drawString(M, y, "Weekly Rhythm at a Glance")
    y -= 20
    rhythm = [("Mon–Fri", "2 focused blocks", "Recall warm-up + new topic + 10-minute shutdown review"),
              ("Saturday", "1 deep block + 1 past paper", "Timed practice, then mark and log every mistake"),
              ("Sunday", "20-minute weekly review", "Update confidence matrix, plan next week, clear buffer")]
    for day, load, detail in rhythm:
        c.setStrokeColor(C_BORDER)
        c.line(M, y + 12, PAGE_W - M, y + 12)
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 9.5)
        c.drawString(M, y, day)
        c.setFillColor(C_ACCENT)
        c.setFont("Helvetica-Bold", 9)
        c.drawString(M + 90, y, load)
        c.setFillColor(C_MUTED)
        c.setFont("Helvetica", 8.5)
        c.drawString(M + 250, y, detail)
        y -= 26
    y -= 8
    c.setFillColor(C_SOFT)
    c.roundRect(M, y - 68, PAGE_W - 2 * M, 66, 6, stroke=0, fill=1)
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(M + 12, y - 15, "Pair with the free browser tools")
    wrapped(c, "Flashcard & Spaced-Repetition Studio: cloze decks, SM-2 scheduling and printable cards. Study & Focus Timetable Studio: drag-to-paint weekly grid, Pomodoro timer and .ics calendar export. Both run locally at forgedesk-7pd.pages.dev with zero login.", M + 12, y - 30, PAGE_W - 2 * M - 24, "Helvetica", 8.6, 11.5, C_MUTED)
    footer(c, page, "How to use")
    c.showPage()

    # 3. Weekly Timetable
    page += 1
    y = page_header(c, "Weekly Study Timetable", "Write subject codes in the grid, then add specific topics in the priority list.", "Page 3")
    days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    left_w = 46
    grid_w = PAGE_W - 2 * M - left_w
    col_w = grid_w / 7
    top_y = y
    c.setFillColor(C_INK)
    c.rect(M, top_y - 20, PAGE_W - 2 * M, 20, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 8.5)
    c.drawString(M + 8, top_y - 14, "TIME")
    for i, d in enumerate(days):
        c.drawString(M + left_w + i * col_w + 8, top_y - 14, d.upper())
    row_h = 27
    hours = list(range(6, 23))
    gy = top_y - 20
    for idx, hr in enumerate(hours):
        yy = gy - (idx + 1) * row_h
        if idx % 2 == 0:
            c.setFillColor(colors.HexColor("#FAFAFA"))
            c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=0, fill=1)
        c.setStrokeColor(C_BORDER)
        c.setLineWidth(0.4)
        c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=1, fill=0)
        for j in range(1, 7):
            c.line(M + left_w + j * col_w, yy, M + left_w + j * col_w, yy + row_h)
        c.setFillColor(C_MUTED)
        c.setFont("Helvetica", 7.5)
        c.drawString(M + 7, yy + 10, f"{hr:02d}:00")
    c.setStrokeColor(C_ACCENT)
    c.setLineWidth(0.9)
    c.rect(M, gy - len(hours) * row_h, PAGE_W - 2 * M, len(hours) * row_h, stroke=1, fill=0)
    y2 = gy - len(hours) * row_h - 24
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(M, y2, "This Week's Top 3 Outcomes")
    for i in range(3):
        yy = y2 - 22 - i * 24
        checkbox(c, M, yy, 9)
        ruled_line(c, M + 16, yy - 1, PAGE_W - 2 * M - 16)
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(M, y2 - 100, "Subject Color / Code Key")
    x = M
    for i, code in enumerate(["M = Math", "P = Physics", "C = Chemistry", "B = Biology", "CS = Comp Sci", "H = Humanities", "R = Review"]):
        w = c.stringWidth(code, "Helvetica", 8.5) + 16
        c.setFillColor(C_SOFT)
        c.roundRect(x, y2 - 124, w, 17, 4, stroke=0, fill=1)
        c.setFillColor(C_MUTED)
        c.setFont("Helvetica", 8)
        c.drawString(x + 8, y2 - 119, code)
        x += w + 6
        if x > PAGE_W - M - 110 and i < 6:
            x = M
            y2 -= 24
    footer(c, page, "Weekly timetable")
    c.showPage()

    # 4. Daily Focus Plan
    page += 1
    y = page_header(c, "Daily Focus Plan", "One page per study day. Print four copies per week.", "Page 4")
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(M, y, "DATE")
    ruled_line(c, M + 42, y - 2, 120)
    c.drawString(M + 190, y, "TODAY'S ENERGY (1-5)")
    for i in range(5):
        checkbox(c, M + 330 + i * 18, y - 2, 9)
    y -= 28
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 11.5)
    c.drawString(M, y, "Top 3 Outcomes (finish these before anything else)")
    y -= 16
    for i in range(3):
        yy = y - i * 24
        checkbox(c, M, yy, 9)
        ruled_line(c, M + 16, yy - 1, PAGE_W - 2 * M - 16)
    y -= 86
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 11.5)
    c.drawString(M, y, "Time-Blocked Plan")
    y -= 18
    cols = [(M, 66, "TIME"), (M + 66, 112, "SUBJECT"), (M + 178, 180, "TOPIC / ACTIVE TASK"), (M + 358, 92, "POMODOROS"), (M + 450, PAGE_W - M - (M + 450), "DONE")]
    c.setFillColor(C_INK)
    c.rect(M, y - 4, PAGE_W - 2 * M, 20, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 8)
    for cx, cw, label in cols:
        c.drawString(cx + 6, y + 2, label)
    y -= 4
    row_h = 30
    for i in range(12):
        yy = y - (i + 1) * row_h
        if i % 2 == 0:
            c.setFillColor(colors.HexColor("#FAFAFA"))
            c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=0, fill=1)
        c.setStrokeColor(C_BORDER)
        c.setLineWidth(0.4)
        c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=1, fill=0)
        for cx, cw, _ in cols[1:]:
            c.line(cx, yy, cx, yy + row_h)
        for k in range(4):
            checkbox(c, M + 366 + k * 18, yy + 10, 8)
        checkbox(c, M + 462, yy + 10, 9)
    y = y - 12 * row_h - 24
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 11.5)
    c.drawString(M, y, "End-of-Day Shutdown (3 lines)")
    for label in ["What I actually learned:", "What still feels shaky:", "First task tomorrow:"]:
        yy = y - 20
        c.setFont("Helvetica", 8.8)
        c.setFillColor(C_MUTED)
        c.drawString(M, yy, label)
        ruled_line(c, M + 128, yy - 2, PAGE_W - 2 * M - 128)
        y -= 24
    footer(c, page, "Daily focus plan")
    c.showPage()

    # 5. Active Recall Log
    page += 1
    y = page_header(c, "Active Recall & Spaced Review Log", "Log each card set or past-paper topic, then tick reviews on the spaced dates.", "Page 5")
    headers = [("Deck / Topic", 150), ("First Pass", 52), ("+1 day", 44), ("+3 days", 48), ("+7 days", 48), ("+14 days", 50), ("Weak cards / note", PAGE_W - 2 * M - 150 - 52 - 44 - 48 - 48 - 50)]
    c.setFillColor(C_INK)
    c.rect(M, y - 4, PAGE_W - 2 * M, 20, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 7.8)
    x = M
    for label, w in headers:
        c.drawString(x + 5, y + 2, label.upper())
        x += w
    y -= 4
    row_h = 28
    for i in range(22):
        yy = y - (i + 1) * row_h
        if i % 2 == 0:
            c.setFillColor(colors.HexColor("#FAFAFA"))
            c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=0, fill=1)
        c.setStrokeColor(C_BORDER)
        c.setLineWidth(0.4)
        c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=1, fill=0)
        x = M
        for j, (label, w) in enumerate(headers):
            if j > 0:
                c.line(x, yy, x, yy + row_h)
            if 1 <= j <= 5:
                checkbox(c, x + (w - 9) / 2, yy + 9.5, 9)
            x += w
    y = y - 22 * row_h - 22
    c.setFillColor(C_SOFT)
    c.roundRect(M, y - 68, PAGE_W - 2 * M, 66, 6, stroke=0, fill=1)
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(M + 12, y - 15, "How to grade a recall attempt")
    c.setFillColor(C_MUTED)
    c.setFont("Helvetica", 8.6)
    c.drawString(M + 12, y - 31, "Easy / Good: recalled correctly with little effort -> next review in 4+ days.   Hard: recalled slowly -> 2 days.")
    c.drawString(M + 12, y - 45, "Again: could not recall -> review again today and tomorrow. Rewrite cards that fail twice; make them smaller and clearer.")
    footer(c, page, "Active recall log")
    c.showPage()

    # 6. Weekly Review
    page += 1
    y = page_header(c, "Weekly Review", "Fifteen quiet minutes on Sunday save hours of unfocused work next week.", "Page 6")
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 11.5)
    c.drawString(M, y, "Numbers This Week")
    y -= 20
    stats = [("Planned hours", ""), ("Actual focus hours", ""), ("Sessions completed", ""), ("Cards reviewed", ""), ("Retention %", "")]
    col_w = (PAGE_W - 2 * M) / 5
    for i, (label, _) in enumerate(stats):
        xx = M + i * col_w
        c.setFillColor(C_SOFT)
        c.roundRect(xx, y - 44, col_w - 8, 44, 5, stroke=0, fill=1)
        c.setFillColor(C_MUTED)
        c.setFont("Helvetica", 7.5)
        c.drawString(xx + 8, y - 14, label.upper())
        ruled_line(c, xx + 8, y - 31, col_w - 24, C_BORDER)
    y -= 68
    sections = [
        ("Three wins from this week", 3),
        ("Subjects or topics that are still shaky", 3),
        ("What caused missed blocks? (be specific)", 2),
        ("Three priorities for next week", 3),
    ]
    for title, lines in sections:
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(M, y, title)
        y -= 20
        for _ in range(lines):
            ruled_line(c, M, y, PAGE_W - 2 * M)
            y -= 24
        y -= 10
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(M, y, "Habit Check")
    y -= 18
    habits = ["Reviewed flashcards daily", "No phone during focus blocks", "Logged every study session", "Did one timed past paper", "Slept 7+ hours most nights", "Took one full rest block"]
    for i, h in enumerate(habits):
        xx = M + (i % 2) * ((PAGE_W - 2 * M) / 2)
        yy = y - (i // 2) * 22
        checkbox(c, xx, yy, 9)
        c.setFillColor(C_INK)
        c.setFont("Helvetica", 9)
        c.drawString(xx + 16, yy + 1.5, h)
    footer(c, page, "Weekly review")
    c.showPage()

    # 7. Syllabus & Confidence Matrix
    page += 1
    y = page_header(c, "Syllabus & Confidence Matrix", "Rate each chapter honestly: 1 = cannot explain it, 5 = can teach it.", "Page 7")
    headers = [("Subject", 70), ("Chapter / Unit", 148), ("Status", 58), ("Confidence (circle)", 92), ("Next action", PAGE_W - 2 * M - 70 - 148 - 58 - 92)]
    c.setFillColor(C_INK)
    c.rect(M, y - 4, PAGE_W - 2 * M, 20, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 7.8)
    x = M
    for label, w in headers:
        c.drawString(x + 5, y + 2, label.upper())
        x += w
    y -= 4
    row_h = 28
    for i in range(22):
        yy = y - (i + 1) * row_h
        if i % 2 == 0:
            c.setFillColor(colors.HexColor("#FAFAFA"))
            c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=0, fill=1)
        c.setStrokeColor(C_BORDER)
        c.setLineWidth(0.4)
        c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=1, fill=0)
        x = M
        for j, (label, w) in enumerate(headers):
            if j > 0:
                c.line(x, yy, x, yy + row_h)
            if j == 3:
                c.setFont("Helvetica", 8.5)
                c.setFillColor(C_MUTED)
                for k in range(5):
                    c.drawCentredString(x + 12 + k * 17, yy + 10, str(k + 1))
            x += w
    y = y - 22 * row_h - 20
    c.setFillColor(C_SOFT)
    c.roundRect(M, y - 52, PAGE_W - 2 * M, 50, 6, stroke=0, fill=1)
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(M + 12, y - 16, "Spaced review rule")
    c.setFillColor(C_MUTED)
    c.setFont("Helvetica", 8.6)
    c.drawString(M + 12, y - 31, "Confidence 1 -> review tomorrow  ·  2 -> +2 days  ·  3 -> +4 days  ·  4 -> +7 days  ·  5 -> +14 days.")
    c.drawString(M + 12, y - 43, "Focus your next study block on confidence 1-2 chapters first; they have the highest marks-per-hour return.")
    footer(c, page, "Syllabus matrix")
    c.showPage()

    # 8. Exam Sprint
    page += 1
    y = page_header(c, "Exam Countdown & 30-Day Sprint", "List every paper, count the days and assign one high-value action per week.", "Page 8")
    headers = [("Exam / Paper", 132), ("Date", 62), ("Days Left", 52), ("Target %", 52), ("Weakest Topic", 116), ("Revision Notes", PAGE_W - 2 * M - 132 - 62 - 52 - 52 - 116)]
    c.setFillColor(C_INK)
    c.rect(M, y - 4, PAGE_W - 2 * M, 20, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 7.8)
    x = M
    for label, w in headers:
        c.drawString(x + 5, y + 2, label.upper())
        x += w
    y -= 4
    row_h = 27
    for i in range(8):
        yy = y - (i + 1) * row_h
        if i % 2 == 0:
            c.setFillColor(colors.HexColor("#FAFAFA"))
            c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=0, fill=1)
        c.setStrokeColor(C_BORDER)
        c.setLineWidth(0.4)
        c.rect(M, yy, PAGE_W - 2 * M, row_h, stroke=1, fill=0)
        x = M
        for j, (label, w) in enumerate(headers):
            if j > 0:
                c.line(x, yy, x, yy + row_h)
            x += w
    y -= 8 * row_h + 22
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 12.5)
    c.drawString(M, y, "Four-Week Sprint")
    y -= 18
    weeks = ["Week 1 — Fill gaps", "Week 2 — Timed practice", "Week 3 — Weak-topic repair", "Week 4 — Full mocks & rest"]
    col_w = (PAGE_W - 2 * M - 18) / 4
    for i, title in enumerate(weeks):
        xx = M + i * (col_w + 6)
        c.setFillColor(C_ACCENT_SOFT if i % 2 == 0 else C_SOFT)
        c.roundRect(xx, y - 14, col_w, 20, 4, stroke=0, fill=1)
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 8.2)
        c.drawString(xx + 7, y - 7, title)
        c.setStrokeColor(C_BORDER)
        c.rect(xx, y - 248, col_w, 234, stroke=1, fill=0)
        for k in range(7):
            ly = y - 38 - k * 31
            ruled_line(c, xx + 7, ly, col_w - 14, C_BORDER)
        y_top = y
    y = y - 268
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 10.5)
    c.drawString(M, y, "Exam-day checklist")
    checklist = ["Admission ticket / ID packed", "Calculator, pens, spare batteries", "Water bottle and light snack", "Sleep 7-8 hours the night before", "Arrive 30 minutes early", "No new topics after the final mock"]
    for i, item in enumerate(checklist):
        xx = M + (i % 2) * ((PAGE_W - 2 * M) / 2)
        yy = y - 20 - (i // 2) * 20
        checkbox(c, xx, yy, 8.5)
        c.setFillColor(C_INK)
        c.setFont("Helvetica", 8.8)
        c.drawString(xx + 15, yy + 1.2, item)
    footer(c, page, "Exam sprint")
    c.showPage()

    c.save()
    raw = out_path.read_bytes()
    assert raw.startswith(b"%PDF-"), "PDF magic missing"
    assert raw.count(b"/Type /Page ") >= 8 or raw.count(b"/Type /Page") >= 8
    return {"pages": page, "size_bytes": len(raw)}


def build_cover(out_path: Path) -> None:
    img = Image.new("RGB", (1280, 720), "#09090B")
    d = ImageDraw.Draw(img)
    def font(name: str, size: int, bold: bool = False):
        for cand in [rf"C:\Windows\Fonts\{name}{'b' if bold else ''}.ttf", rf"C:\Windows\Fonts\{name}.ttf"]:
            try:
                return ImageFont.truetype(cand, size)
            except OSError:
                pass
        return ImageFont.load_default()
    f_kick = font("segoeuib", 22, True)
    f_title = font("segoeuib", 68, True)
    f_sub = font("segoeui", 25)
    f_small = font("segoeuib", 19, True)
    f_tiny = font("segoeui", 17)
    d.rectangle((64, 64, 116, 70), fill="#3B82F6")
    d.text((64, 84), "FORGEDESK  /  PRINTABLE SYSTEM", font=f_kick, fill="#93C5FD")
    d.text((64, 150), "Study & Focus", font=f_title, fill="#FFFFFF")
    d.text((64, 226), "Planner Pack", font=f_title, fill="#FFFFFF")
    d.text((64, 326), "Plan the week. Protect deep focus. Remember more.", font=f_sub, fill="#D4D4D8")
    feats = [("8-page A4 printable planner", "Weekly grid, daily plan, recall log, review, exam sprint"),
             ("6-sheet Excel tracker", "Live dashboard, formulas, charts, dropdowns and confidence matrix"),
             ("Reusable every term", "One-time download. Print at home or annotate on a tablet.")]
    y = 412
    for head, body in feats:
        d.ellipse((66, y + 8, 78, y + 20), fill="#3B82F6")
        d.text((94, y), head, font=f_small, fill="#FFFFFF")
        d.text((94, y + 28), body, font=f_tiny, fill="#A1A1AA")
        y += 76
    # right mock planner card
    d.rounded_rectangle((770, 140, 1216, 584), radius=18, fill="#111114", outline="#27272A", width=2)
    d.rounded_rectangle((798, 172, 1188, 552), radius=10, fill="#FAFAFA")
    d.text((822, 194), "WEEKLY STUDY TIMETABLE", font=font("segoeuib", 15, True), fill="#09090B")
    days = ["M", "T", "W", "T", "F", "S", "S"]
    for i, day in enumerate(days):
        d.text((828 + i * 50, 230), day, font=font("segoeuib", 12, True), fill="#5B5B64")
    blocks = [(0, 1, 2, "#1D4ED8"), (1, 2, 2, "#3B82F6"), (2, 0, 2, "#93C5FD"), (3, 1, 2, "#1D4ED8"), (4, 2, 2, "#3B82F6"), (5, 0, 3, "#93C5FD"), (0, 3, 2, "#3B82F6"), (1, 4, 2, "#1D4ED8"), (2, 2, 2, "#93C5FD"), (3, 3, 2, "#3B82F6"), (4, 4, 2, "#1D4ED8"), (5, 1, 3, "#93C5FD")]
    for di, row, span, col in blocks:
        x0 = 822 + di * 50
        y0 = 254 + row * 34
        d.rounded_rectangle((x0, y0, x0 + 42, y0 + 26), radius=4, fill=col)
    d.rounded_rectangle((798, 572, 1188, 620), radius=8, fill="#1D4ED8")
    d.text((820, 585), "PDF + EXCEL  ·  $9 ONE-TIME", font=font("segoeuib", 17, True), fill="#FFFFFF")
    d.text((64, 660), "One-time purchase  ·  PDF + XLSX + Buyer Guide  ·  Instant ZIP download", font=font("segoeui", 17), fill="#A1A1AA")
    img.save(out_path, "PNG")


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    h.update(p.read_bytes())
    return h.hexdigest()


def main() -> None:
    xlsx = OUTPUT_DIR / XLSX_NAME
    pdf = OUTPUT_DIR / PDF_NAME
    cover = OUTPUT_DIR / COVER_NAME
    qs = OUTPUT_DIR / QS_NAME

    xlsx_info = build_excel(xlsx)
    pdf_info = build_pdf(pdf)
    build_cover(cover)
    qs_text = """# ForgeDesk Study & Focus Planner Pack — Quick Start

## What is inside
- `ForgeDesk_Study_Focus_Planner_A4.pdf` — 8 printable A4 pages: cover, how-to system, weekly timetable, daily focus plan, active recall log, weekly review, syllabus confidence matrix, exam countdown & four-week sprint.
- `ForgeDesk_Study_Focus_Tracker.xlsx` — 6-sheet Excel workbook: Dashboard, Weekly_Plan, Study_Log, Flashcard_Log, Syllabus_Tracker, Exam_Countdown. Works in Excel, LibreOffice Calc and Google Sheets (no macros).
- `BUYER_QUICK_START.md` — this guide.

## First 10 minutes
1. Open the PDF and print the Weekly Timetable and one Daily Focus Plan. Print at 100% scale on A4.
2. Open the Excel tracker. On `Exam_Countdown`, replace the two sample exams with your real dates.
3. On `Weekly_Plan`, adjust the sample blocks to your real availability. Leave at least one buffer block empty.
4. On `Study_Log`, delete the three sample rows before logging your own sessions.
5. Every Sunday, complete the Weekly Review page and update `Syllabus_Tracker` confidence ratings.

## Formulas & compatibility
All formulas use classic Excel functions (SUM, SUMIF, COUNTIF, IFERROR, AVERAGEIF, WEEKNUM, TODAY, CHOOSE). No macros, add-ins or Microsoft 365-only functions. The dashboard updates automatically as you add rows.

## License
Personal-use license. Use for your own study and print as many copies as you need. Do not resell or redistribute the files.
"""
    qs.write_text(qs_text, encoding="utf-8")

    pack_files = [xlsx, pdf, qs]
    with zipfile.ZipFile(pdf.parent / ZIP_NAME, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in pack_files:
            zi = zipfile.ZipInfo(filename=p.name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(zi, p.read_bytes())
    zip_path = OUTPUT_DIR / ZIP_NAME
    with zipfile.ZipFile(zip_path, "r") as zf:
        assert zf.testzip() is None
        names = zf.namelist()
        assert len(names) == 3

    files = []
    for p in [xlsx, pdf, cover, qs, zip_path]:
        files.append({"name": p.name, "size_bytes": p.stat().st_size, "sha256": sha256_file(p)})
    manifest = {
        "product": PRODUCT_NAME,
        "sku": "T038",
        "version": "v1.0",
        "price_usd": 9,
        "built_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "files": files,
        "zip_contents": names,
        "excel_verification": xlsx_info,
        "pdf_verification": pdf_info,
    }
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[OK] Built {PRODUCT_NAME} - {ZIP_NAME} ({zip_path.stat().st_size:,} bytes)")
    print("Excel:", xlsx_info)
    print("PDF:", pdf_info)


if __name__ == "__main__":
    main()
