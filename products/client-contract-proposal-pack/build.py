"""
ForgeDesk — Client Contract & Proposal Pack (T039 / Product #5) Builder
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
from openpyxl.chart import BarChart, Reference
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

PRODUCT_NAME = "Client Contract & Proposal Pack"
XLSX_NAME = "ForgeDesk_Proposal_Workbook.xlsx"
PDF_NAME = "ForgeDesk_Contract_Templates.pdf"
MD_ZIP_DIR = "editable_markdown_templates"
COVER_NAME = "preview_cover.png"
QS_NAME = "BUYER_QUICK_START.md"
ZIP_NAME = "ForgeDesk_Client_Contract_Proposal_Pack_v1.zip"

INK = "09090B"
MUTED = "5B5B64"
ACCENT = "1D4ED8"
ACCENT_SOFT = "EFF4FF"
BORDER = "E4E4E7"
SUBTLE = "F4F4F5"
SUCCESS = "065F46"
WARN = "92400E"
DANGER = "B91C1C"

CLAUSES = [
    ("IP Transfer on Full Payment", "Intellectual Property", "High", "Contract", "Client owns final deliverables only after full payment clears. Provider retains ownership of pre-existing tools, templates and know-how."),
    ("Payment Terms & Late Fee", "Payment", "High", "Both", "Invoices are due within 7 days unless stated otherwise. Overdue balances accrue 1.5% monthly interest and work may pause after 10 days' notice."),
    ("Deposit & Booking", "Payment", "High", "Both", "A non-refundable deposit secures the schedule. Work begins only after the deposit and signed agreement are received."),
    ("Revision Limit", "Scope", "High", "Both", "Each deliverable includes two consolidated revision rounds. Additional rounds are billed at the provider's standard hourly rate."),
    ("Scope Change Procedure", "Scope", "High", "Both", "Any request outside the written scope requires a signed change order with revised fee and timeline before work proceeds."),
    ("Client Responsibilities & Feedback", "Scope", "Medium", "Both", "Client provides materials, access and consolidated feedback within 3 business days. Delays may shift the schedule."),
    ("Confidentiality", "Legal", "Medium", "Both", "Both parties keep non-public business information confidential for 2 years after project completion, with standard legal exceptions."),
    ("Termination for Convenience", "Legal", "High", "Contract", "Either party may terminate with 14 days' written notice. Client pays for all work completed and non-cancellable costs incurred."),
    ("Force Majeure", "Legal", "Low", "Contract", "Neither party is liable for delays caused by events beyond reasonable control, provided notice is given promptly."),
    ("Independent Contractor", "Legal", "Medium", "Contract", "Provider is an independent contractor, not an employee, partner or agent, and controls how the work is performed."),
    ("Portfolio & Case Study Rights", "Rights", "Low", "Both", "Provider may display non-confidential final work in a portfolio after project launch unless Client requests a written embargo."),
    ("Governing Law & Disputes", "Legal", "High", "Contract", "Agreement is governed by the laws of the stated jurisdiction. Parties will attempt good-faith negotiation before formal proceedings."),
    ("Warranty & Bug Fix Window", "Delivery", "Medium", "Contract", "Provider fixes defects reported within 14 days of launch at no charge. New features and third-party changes are out of scope."),
    ("Third-Party Services & Licenses", "Delivery", "Medium", "Both", "Client is responsible for third-party subscriptions, licenses and hosting fees unless expressly included in the proposal."),
    ("Content & Claims Approval", "Delivery", "Medium", "Both", "Client approves all copy, claims and regulatory disclosures before publication and is responsible for their accuracy."),
    ("Data Protection & Backups", "Legal", "Medium", "Both", "Each party handles personal data lawfully. Provider is not responsible for Client-side backups unless a maintenance plan is purchased."),
    ("Limitation of Liability", "Legal", "High", "Contract", "Provider's total liability is limited to fees paid under this agreement. Neither party is liable for indirect or consequential losses."),
    ("Non-Solicitation of Subcontractors", "Legal", "Low", "Contract", "Client will not directly engage Provider's subcontractors introduced for this project during the project and for 12 months after."),
]

CONTRACTS = [
    {
        "title": "Website Design & Development Agreement",
        "subtitle": "For custom websites, landing pages and web applications.",
        "sections": [
            ("1. Parties & Effective Date", "This Agreement is made between {PROVIDER_NAME} (\"Provider\") and {CLIENT_NAME} (\"Client\") on {EFFECTIVE_DATE} for the project known as {PROJECT_TITLE}."),
            ("2. Services & Deliverables", "Provider will design and develop the deliverables listed in the accepted proposal dated {PROPOSAL_DATE}: {DELIVERABLES}. Anything not expressly listed is out of scope."),
            ("3. Project Timeline", "Estimated milestones are: {MILESTONE_SUMMARY}. Dates depend on timely feedback, content and access from Client. Delays caused by Client may shift the schedule."),
            ("4. Fees, Tax & Payment Schedule", "Total fee: {CURRENCY}{TOTAL_FEE} (plus applicable taxes). Payment schedule: {PAYMENT_SCHEDULE}. Deposit of {DEPOSIT_PERCENT}% is due before work begins."),
            ("5. Revisions & Change Orders", "Each deliverable includes two consolidated revision rounds. Additional work or new features require a written change order approved by both parties before work begins."),
            ("6. Client Responsibilities", "Client will supply brand assets, copy, hosting access and consolidated feedback within three business days. Client is responsible for third-party license and hosting fees unless listed in the proposal."),
            ("7. Intellectual Property", "Upon full payment, Client owns the final custom deliverables. Provider retains ownership of pre-existing code, frameworks, templates and tools and grants Client a perpetual license to use them as embedded in the deliverables."),
            ("8. Launch, Warranty & Handover", "Provider will fix defects reported within 14 days after launch at no charge. After handover, Client is responsible for ongoing maintenance, backups and third-party updates unless a maintenance plan is signed."),
            ("9. Confidentiality & Portfolio", "Both parties protect non-public information for two years. Provider may show non-confidential final work in a portfolio unless Client requests a written embargo."),
            ("10. Termination", "Either party may terminate with 14 days' written notice. Client pays for all work completed and non-cancellable costs incurred through the termination date."),
            ("11. Limitation of Liability", "Provider's total liability under this Agreement is limited to fees paid. Neither party is liable for indirect, incidental or consequential damages."),
            ("12. Governing Law", "This Agreement is governed by the laws of {JURISDICTION}. The parties will attempt good-faith negotiation before formal proceedings."),
        ],
    },
    {
        "title": "Brand Identity Design Agreement",
        "subtitle": "For logos, visual identity systems and brand guidelines.",
        "sections": [
            ("1. Parties & Project", "This Agreement is between {PROVIDER_NAME} (\"Provider\") and {CLIENT_NAME} (\"Client\") dated {EFFECTIVE_DATE} for {PROJECT_TITLE}."),
            ("2. Deliverables", "Provider will deliver: {DELIVERABLES}. Final files may include vector logo files, color palette, typography specification and a brand guideline PDF."),
            ("3. Discovery & Concepts", "Provider will present the agreed number of initial concept directions based on the approved creative brief. The brief must be approved before design begins."),
            ("4. Revisions & Approvals", "Two consolidated revision rounds are included at the selected concept stage. Requests that change the approved direction restart scope and require a change order."),
            ("5. Fees & Payment", "Total fee: {CURRENCY}{TOTAL_FEE} plus applicable taxes. Schedule: {PAYMENT_SCHEDULE}. A {DEPOSIT_PERCENT}% non-refundable deposit reserves the schedule."),
            ("6. Font & Stock Licenses", "Client is responsible for purchasing any commercial fonts, stock photography or third-party assets not expressly included in the proposal. Provider will identify required licenses."),
            ("7. Intellectual Property", "Upon full payment, Client receives ownership of the final approved logo and brand assets. Provider retains rights to concepts not selected, working files and reusable processes."),
            ("8. Portfolio Rights", "Provider may present the final non-confidential identity in its portfolio and case studies unless Client requests a written embargo before project start."),
            ("9. Timeline & Client Delays", "Estimated milestones: {MILESTONE_SUMMARY}. Feedback and assets are due within three business days; delays may shift delivery dates."),
            ("10. Termination & Liability", "Either party may terminate with 14 days' written notice; Client pays for completed work. Provider's liability is limited to fees paid."),
            ("11. Confidentiality", "Both parties keep non-public information confidential for two years, with standard legal exceptions."),
            ("12. Governing Law", "Governed by the laws of {JURISDICTION}. Good-faith negotiation precedes formal proceedings."),
        ],
    },
    {
        "title": "SEO & Content Retainer Agreement",
        "subtitle": "For ongoing search optimization, content and reporting.",
        "sections": [
            ("1. Parties & Services", "This Agreement is between {PROVIDER_NAME} (\"Provider\") and {CLIENT_NAME} (\"Client\") dated {EFFECTIVE_DATE} for {PROJECT_TITLE}."),
            ("2. Retainer Scope", "Monthly retainer includes: {DELIVERABLES}. Work is planned in monthly sprints and tracked in a shared report."),
            ("3. Term & Renewal", "The initial term is {INITIAL_TERM} months starting {EFFECTIVE_DATE}. After that, the retainer renews monthly until terminated with 30 days' written notice."),
            ("4. Fees & Payment", "Monthly fee: {CURRENCY}{TOTAL_FEE} plus applicable taxes, due within 7 days of invoice. Schedule: {PAYMENT_SCHEDULE}. Work may pause if invoices are more than 10 days overdue."),
            ("5. Client Responsibilities", "Client will provide timely access to analytics, search console, CMS and approvals, and will not make conflicting SEO changes during the retainer."),
            ("6. No Guarantee of Rankings", "Search engines control rankings. Provider commits to sound methodology, transparent reporting and diligent execution, but does not guarantee specific rankings, traffic or revenue."),
            ("7. Content & Approvals", "Client approves all content and claims before publication and is responsible for regulatory compliance in its industry."),
            ("8. Intellectual Property", "Client owns published content and deliverables upon full payment. Provider retains its templates, processes, tools and know-how."),
            ("9. Confidentiality & Data", "Both parties protect non-public data. Provider handles analytics access only for delivering the services and will not sell Client data."),
            ("10. Termination", "Either party may terminate after the initial term with 30 days' written notice. Fees for the current month remain payable."),
            ("11. Liability", "Provider's total liability is limited to fees paid in the preceding three months. Neither party is liable for indirect losses."),
            ("12. Governing Law", "Governed by the laws of {JURISDICTION}."),
        ],
    },
    {
        "title": "Consulting & Advisory Agreement",
        "subtitle": "For strategy sessions, audits and advisory engagements.",
        "sections": [
            ("1. Parties & Engagement", "This Agreement is between {PROVIDER_NAME} (\"Provider\") and {CLIENT_NAME} (\"Client\") dated {EFFECTIVE_DATE} for {PROJECT_TITLE}."),
            ("2. Services", "Provider will provide: {DELIVERABLES}. Recommendations are advisory; Client retains decision-making authority and operational responsibility."),
            ("3. Fees & Payment", "Fee: {CURRENCY}{TOTAL_FEE} plus applicable taxes. Schedule: {PAYMENT_SCHEDULE}. Sessions cancelled with less than 24 hours' notice may be charged."),
            ("4. Scheduling & Expiry", "Advisory hours or sessions are valid for {VALIDITY_DAYS} days from the effective date unless otherwise agreed in writing."),
            ("5. No Professional Advice", "Provider does not provide legal, tax, accounting or investment advice. Client should consult qualified professionals before acting on recommendations."),
            ("6. Confidentiality", "Both parties keep non-public information confidential for two years. Provider may use anonymized learnings and frameworks."),
            ("7. Intellectual Property", "Provider retains ownership of frameworks, templates and materials. Client may use deliverables internally for its business."),
            ("8. Non-Exclusivity", "Provider may provide similar services to other clients, provided no confidential information is disclosed."),
            ("9. Termination", "Either party may terminate with 7 days' written notice. Client pays for services performed and pre-approved expenses."),
            ("10. Liability", "Provider's liability is limited to fees paid for the engagement. No liability for business outcomes or lost profits."),
            ("11. Independent Contractor", "Provider is an independent contractor and controls the manner of performing the services."),
            ("12. Governing Law", "Governed by the laws of {JURISDICTION}."),
        ],
    },
    {
        "title": "Video Production & Editing Agreement",
        "subtitle": "For brand videos, social edits, animation and production.",
        "sections": [
            ("1. Parties & Project", "This Agreement is between {PROVIDER_NAME} (\"Provider\") and {CLIENT_NAME} (\"Client\") dated {EFFECTIVE_DATE} for {PROJECT_TITLE}."),
            ("2. Deliverables & Formats", "Provider will deliver: {DELIVERABLES}. Final formats, resolutions and aspect ratios are listed in the accepted proposal."),
            ("3. Production Schedule", "Estimated milestones: {MILESTONE_SUMMARY}. Shoot dates depend on location access, talent availability and timely approvals."),
            ("4. Fees & Payment", "Total fee: {CURRENCY}{TOTAL_FEE} plus applicable taxes. Schedule: {PAYMENT_SCHEDULE}. A {DEPOSIT_PERCENT}% deposit is required before production."),
            ("5. Revisions & Cuts", "Two revision rounds are included at the rough-cut stage and one final polish round. New scripts, reshoots or direction changes require a change order."),
            ("6. Footage, Music & Licenses", "Raw footage is retained for 60 days unless archived in writing. Client is responsible for music, stock and talent licenses unless listed in the proposal."),
            ("7. Client Approvals", "Client must approve scripts, storyboards, cuts and final masters within three business days. Delays may shift delivery."),
            ("8. Intellectual Property", "Upon full payment, Client owns the final edited deliverables. Provider retains raw footage, project files and templates unless purchased separately."),
            ("9. Portfolio & Credit", "Provider may display the final non-confidential video and a credit line in its portfolio unless Client requests a written embargo."),
            ("10. Cancellation", "If Client cancels within 7 days of a scheduled shoot, the deposit is forfeited and non-cancellable production costs remain payable."),
            ("11. Liability & Insurance", "Provider's liability is limited to fees paid. Client is responsible for site safety, permits and property access."),
            ("12. Governing Law", "Governed by the laws of {JURISDICTION}."),
        ],
    },
]


def _fill(hex_color: str) -> PatternFill:
    return PatternFill("solid", fgColor=hex_color)


def _thin(color: str = BORDER) -> Side:
    return Side(style="thin", color=color)


def style_title(ws, title: str, subtitle: str, max_col: int) -> None:
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max_col)
    c = ws.cell(row=1, column=1, value=title)
    c.font = Font(name="Segoe UI", size=18, bold=True, color="FFFFFF")
    c.fill = _fill(INK)
    c.alignment = Alignment(vertical="center", horizontal="left", indent=1)
    ws.row_dimensions[1].height = 38
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max_col)
    c2 = ws.cell(row=2, column=1, value=subtitle)
    c2.font = Font(name="Segoe UI", size=10, italic=True, color=MUTED)
    c2.alignment = Alignment(vertical="center", horizontal="left", indent=1)
    ws.row_dimensions[2].height = 24


def style_header(ws, row: int, headers: list[str], widths: list[int]) -> None:
    for idx, (h, w) in enumerate(zip(headers, widths), start=1):
        c = ws.cell(row=row, column=idx, value=h)
        c.font = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
        c.fill = _fill(ACCENT)
        c.alignment = Alignment(vertical="center", horizontal="left", wrap_text=True)
        ws.column_dimensions[get_column_letter(idx)].width = w
    ws.row_dimensions[row].height = 26


def style_body(ws, r1: int, r2: int, c2: int) -> None:
    for r in range(r1, r2 + 1):
        for c in range(1, c2 + 1):
            cell = ws.cell(row=r, column=c)
            cell.font = Font(name="Segoe UI", size=10, color=INK)
            cell.alignment = Alignment(vertical="center", wrap_text=True)
            cell.border = Border(bottom=_thin("F0F0F2"))


def add_list_validation(ws, values: list[str], cell_range: str) -> None:
    dv = DataValidation(type="list", formula1='"' + ",".join(values) + '"', allow_blank=True)
    dv.error = "Choose a value from the list."
    dv.errorTitle = "Invalid entry"
    ws.add_data_validation(dv)
    dv.add(cell_range)


def build_excel(out_path: Path) -> dict:
    wb = Workbook()
    # ---------------- Proposal_Calculator ----------------
    ws = wb.active
    ws.title = "Proposal_Calculator"
    ws.sheet_view.showGridLines = False
    style_title(ws, "Proposal Pricing Calculator", "Edit the blue-tinted inputs. Totals, deposit and balance recalculate automatically.", 6)
    for col, w in zip("ABCDEF", [30, 22, 22, 22, 22, 26]):
        ws.column_dimensions[col].width = w
    inputs = [
        ("Provider Name", "Your Studio Name"), ("Client Name", "Client Company"),
        ("Project Title", "Website Redesign"), ("Currency Symbol", "$"),
        ("Proposal Date", "2026-01-15"), ("Validity (days)", 14),
    ]
    r = 4
    for label, val in inputs:
        ws.cell(row=r, column=1, value=label).font = Font(name="Segoe UI", size=10, bold=True, color=MUTED)
        c = ws.cell(row=r, column=2, value=val)
        c.fill = _fill(ACCENT_SOFT)
        c.font = Font(name="Segoe UI", size=10, color=INK)
        c.border = Border(left=_thin(BORDER), right=_thin(BORDER), top=_thin(BORDER), bottom=_thin(BORDER))
        r += 1
    ws.cell(row=11, column=1, value="Tier Pricing").font = Font(name="Segoe UI", size=13, bold=True, color=INK)
    style_header(ws, 12, ["Tier", "Package Name", "Price", "Timeline", "Deliverables Summary", "Select (1 = chosen)"], [30, 22, 22, 22, 22, 26])
    tiers = [("Essentials", "Starter", 1800, "2 weeks", "5 pages, responsive, contact form", 0),
             ("Recommended", "Growth", 3200, "4 weeks", "8 pages, CMS, SEO basics, analytics", 1),
             ("Premium", "Scale", 5200, "6 weeks", "12 pages, custom components, copy support", 0)]
    for i, row in enumerate(tiers, start=13):
        for j, val in enumerate(row, start=1):
            c = ws.cell(row=i, column=j, value=val)
            if j == 3:
                c.number_format = '"$"#,##0.00'
            if j == 6:
                c.fill = _fill(ACCENT_SOFT)
    style_body(ws, 13, 15, 6)
    add_list_validation(ws, ["0", "1"], "F13:F15")
    ws.cell(row=16, column=1, value="Selected Tier Price").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=16, column=3, value="=SUMPRODUCT(C13:C15,F13:F15)").number_format = '"$"#,##0.00'
    ws.cell(row=16, column=6, value='=IF(SUM(F13:F15)<>1,"Select exactly one tier","OK")')
    ws.cell(row=18, column=1, value="Add-ons & Adjustments").font = Font(name="Segoe UI", size=13, bold=True, color=INK)
    style_header(ws, 19, ["Add-on", "Price", "Qty", "Included?", "Line Total", "Notes"], [30, 22, 22, 22, 22, 26])
    addons = [("Copywriting (per page)", 120, 4, 1, None, "Optional"), ("Stock photography license", 90, 1, 0, None, "Client may supply"),
              ("Extra revision round", 250, 1, 0, None, "Optional"), ("Monthly care plan (first month)", 180, 1, 1, None, "Optional")]
    for i, (name, price, qty, inc, _, note) in enumerate(addons, start=20):
        ws.cell(row=i, column=1, value=name)
        ws.cell(row=i, column=2, value=price).number_format = '"$"#,##0.00'
        ws.cell(row=i, column=3, value=qty)
        ws.cell(row=i, column=4, value=inc)
        ws.cell(row=i, column=5, value=f"=IF(D{i}=1,B{i}*C{i},0)").number_format = '"$"#,##0.00'
        ws.cell(row=i, column=6, value=note)
    style_body(ws, 20, 23, 6)
    add_list_validation(ws, ["0", "1"], "D20:D23")
    ws.cell(row=25, column=1, value="Subtotal").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=25, column=5, value="=C16+SUM(E20:E23)").number_format = '"$"#,##0.00'
    ws.cell(row=26, column=1, value="Discount %").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=26, column=2, value=0.05).number_format = "0%"
    ws.cell(row=26, column=2).fill = _fill(ACCENT_SOFT)
    ws.cell(row=27, column=1, value="Taxable Subtotal").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=27, column=5, value="=E25*(1-B26)").number_format = '"$"#,##0.00'
    ws.cell(row=28, column=1, value="Tax %").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=28, column=2, value=0.18).number_format = "0%"
    ws.cell(row=28, column=2).fill = _fill(ACCENT_SOFT)
    ws.cell(row=29, column=1, value="Tax Amount").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=29, column=5, value="=E27*B28").number_format = '"$"#,##0.00'
    ws.cell(row=30, column=1, value="Grand Total").font = Font(name="Segoe UI", size=11, bold=True, color=ACCENT)
    ws.cell(row=30, column=5, value="=E27+E29").number_format = '"$"#,##0.00'
    ws.cell(row=30, column=5).font = Font(name="Segoe UI", size=12, bold=True, color=ACCENT)
    ws.cell(row=31, column=1, value="Deposit %").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=31, column=2, value=0.4).number_format = "0%"
    ws.cell(row=31, column=2).fill = _fill(ACCENT_SOFT)
    ws.cell(row=32, column=1, value="Deposit Due Now").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=32, column=5, value="=E30*B31").number_format = '"$"#,##0.00'
    ws.cell(row=33, column=1, value="Balance on Completion").font = Font(name="Segoe UI", size=10, bold=True)
    ws.cell(row=33, column=5, value="=E30-E32").number_format = '"$"#,##0.00'
    ws.freeze_panes = "A4"

    # ---------------- Milestone_Schedule ----------------
    ws2 = wb.create_sheet("Milestone_Schedule")
    ws2.sheet_view.showGridLines = False
    style_title(ws2, "Milestone & Payment Schedule", "Percentages must total exactly 100%. Amounts pull from Proposal_Calculator grand total.", 6)
    for col, w in zip("ABCDEF", [28, 14, 34, 18, 18, 28]):
        ws2.column_dimensions[col].width = w
    style_header(ws2, 4, ["Milestone", "Percent", "Due Trigger / Note", "Amount", "Status", "Owner"], [28, 14, 34, 18, 18, 28])
    ms = [("Booking Deposit", 0.40, "Signed agreement received", "Pending", "Client"),
          ("Design Approval", 0.30, "Homepage + inner page approved", "Pending", "Provider"),
          ("Final Delivery", 0.30, "Launch checklist complete", "Pending", "Client")]
    for i in range(1, 9):
        r = 4 + i
        m = ms[i - 1] if i <= len(ms) else ("", None, "", "Pending", "")
        ws2.cell(row=r, column=1, value=m[0] or None)
        ws2.cell(row=r, column=2, value=m[1] if m[1] is not None else None).number_format = "0%"
        ws2.cell(row=r, column=3, value=m[2] or None)
        ws2.cell(row=r, column=4, value=f'=IF(B{r}="","",Proposal_Calculator!$E$30*B{r})').number_format = '"$"#,##0.00'
        ws2.cell(row=r, column=5, value=m[3])
        ws2.cell(row=r, column=6, value=m[4] or None)
    style_body(ws2, 5, 12, 6)
    add_list_validation(ws2, ["Pending", "Invoiced", "Paid"], "E5:E12")
    ws2.conditional_formatting.add("E5:E12", FormulaRule(formula=['$E5="Paid"'], fill=_fill("D1FAE5"), font=Font(color=SUCCESS, bold=True)))
    ws2.conditional_formatting.add("E5:E12", FormulaRule(formula=['$E5="Invoiced"'], fill=_fill("FEF3C7"), font=Font(color=WARN, bold=True)))
    ws2.cell(row=14, column=1, value="Total Percent").font = Font(name="Segoe UI", size=10, bold=True)
    ws2.cell(row=14, column=2, value="=SUM(B5:B12)").number_format = "0%"
    ws2.cell(row=14, column=3, value='=IF(ROUND(B14,4)=1,"Valid: totals 100%","Fix: must total exactly 100%")')
    ws2.cell(row=14, column=3).font = Font(name="Segoe UI", size=10, bold=True, color=ACCENT)
    ws2.cell(row=15, column=1, value="Total Scheduled Amount").font = Font(name="Segoe UI", size=10, bold=True)
    ws2.cell(row=15, column=4, value="=SUM(D5:D12)").number_format = '"$"#,##0.00'

    # ---------------- Tier_Builder ----------------
    ws3 = wb.create_sheet("Tier_Builder")
    ws3.sheet_view.showGridLines = False
    style_title(ws3, "Three-Tier Proposal Builder", "Compare what changes between tiers so clients choose scope, not just price.", 4)
    for col, w in zip("ABCD", [24, 40, 40, 40]):
        ws3.column_dimensions[col].width = w
    rows = [
        ("Tier", "Essentials", "Recommended", "Premium"),
        ("Headline promise", "A clean, credible launch", "Complete site with room to grow", "Custom experience for scale"),
        ("Price", 1800, 3200, 5200),
        ("Timeline", "2 weeks", "4 weeks", "6 weeks"),
        ("Pages / scope", "Up to 5 pages", "Up to 8 pages + CMS", "Up to 12 pages + custom components"),
        ("Revisions", "2 rounds", "2 rounds", "3 rounds"),
        ("Copywriting", "Client supplies", "Light polish included", "Full page copy included"),
        ("SEO & analytics", "Basic metadata", "On-page SEO + analytics", "Keyword mapping + technical audit"),
        ("Support after launch", "14-day bug fix", "30-day bug fix + training", "60-day priority support"),
        ("Best for", "New businesses", "Growing teams", "Complex launches"),
    ]
    for i, row in enumerate(rows, start=4):
        for j, val in enumerate(row, start=1):
            c = ws3.cell(row=i, column=j, value=val)
            if i == 4:
                c.font = Font(name="Segoe UI", size=11, bold=True, color="FFFFFF")
                c.fill = _fill(ACCENT)
            else:
                c.font = Font(name="Segoe UI", size=10, color=INK, bold=(j == 1))
                c.border = Border(bottom=_thin("F0F0F2"))
                c.alignment = Alignment(vertical="center", wrap_text=True)
            if i == 6 and j > 1:
                c.number_format = '"$"#,##0.00'
    ws3.freeze_panes = "B4"

    # ---------------- Clause_Selector ----------------
    ws4 = wb.create_sheet("Clause_Selector")
    ws4.sheet_view.showGridLines = False
    style_title(ws4, "Clause Selector & Risk Checklist", "Toggle Include = 1 to assemble your contract clause list. Edit clause text for your jurisdiction.", 7)
    style_header(ws4, 4, ["Clause", "Category", "Risk if Missing", "Use In", "Include (1/0)", "Plain-English Summary", "Custom Notes"], [34, 18, 14, 14, 14, 62, 30])
    for i, (name, cat, risk, use, text) in enumerate(CLAUSES, start=5):
        ws4.cell(row=i, column=1, value=name)
        ws4.cell(row=i, column=2, value=cat)
        ws4.cell(row=i, column=3, value=risk)
        ws4.cell(row=i, column=4, value=use)
        ws4.cell(row=i, column=5, value=1)
        ws4.cell(row=i, column=6, value=text)
        ws4.cell(row=i, column=7, value="")
    style_body(ws4, 5, 4 + len(CLAUSES), 7)
    add_list_validation(ws4, ["0", "1"], f"E5:E{4 + len(CLAUSES)}")
    ws4.conditional_formatting.add(f"C5:C{4 + len(CLAUSES)}", FormulaRule(formula=['$C5="High"'], fill=_fill("FEE2E2"), font=Font(color=DANGER, bold=True)))
    ws4.conditional_formatting.add(f"C5:C{4 + len(CLAUSES)}", FormulaRule(formula=['$C5="Medium"'], fill=_fill("FEF3C7"), font=Font(color=WARN)))
    r_end = 4 + len(CLAUSES)
    ws4.cell(row=r_end + 2, column=1, value="Clauses Included").font = Font(name="Segoe UI", size=10, bold=True)
    ws4.cell(row=r_end + 2, column=5, value=f"=SUM(E5:E{r_end})")
    ws4.cell(row=r_end + 3, column=1, value="High-Risk Clauses Missing").font = Font(name="Segoe UI", size=10, bold=True)
    ws4.cell(row=r_end + 3, column=5, value=f'=SUMPRODUCT((C5:C{r_end}="High")*(E5:E{r_end}=0))')
    ws4.cell(row=r_end + 3, column=6, value='=IF(E' + str(r_end + 3) + '=0,"All high-risk clauses included","Review highlighted missing high-risk clauses")')
    ws4.freeze_panes = "A5"
    ws4.auto_filter.ref = f"A4:G{r_end}"

    # ---------------- Scope_Checklist ----------------
    ws5 = wb.create_sheet("Scope_Checklist")
    ws5.sheet_view.showGridLines = False
    style_title(ws5, "Proposal & Contract QA Checklist", "Complete every row before sending a proposal or contract to a client.", 6)
    style_header(ws5, 4, ["Area", "Checklist Item", "Status", "Owner", "Due Date", "Notes"], [20, 58, 14, 14, 14, 30])
    checks = [
        ("Discovery", "Client goals, audience and success metrics documented", "Not Started"),
        ("Scope", "Deliverables listed explicitly with quantities and formats", "Not Started"),
        ("Scope", "Out-of-scope items and assumptions listed", "Not Started"),
        ("Scope", "Revision rounds and extra-round rate stated", "Not Started"),
        ("Pricing", "Three tiers priced with recommended option marked", "Not Started"),
        ("Pricing", "Tax, currency and validity period stated", "Not Started"),
        ("Payments", "Milestone percentages total exactly 100%", "Not Started"),
        ("Payments", "Deposit, due dates and late-fee policy stated", "Not Started"),
        ("Timeline", "Start date, milestones and client feedback SLA stated", "Not Started"),
        ("Timeline", "Dependencies on client assets/access listed", "Not Started"),
        ("Legal", "IP ownership and transfer trigger stated", "Not Started"),
        ("Legal", "Termination, liability and governing law included", "Not Started"),
        ("Legal", "Confidentiality and portfolio rights included", "Not Started"),
        ("Legal", "Third-party licenses, fonts and hosting responsibilities clear", "Not Started"),
        ("Legal", "High-value contracts reviewed by a qualified lawyer", "Not Started"),
        ("Delivery", "Signature block, date and acceptance wording present", "Not Started"),
        ("Delivery", "Proposal exported to PDF and checked for broken pages", "Not Started"),
        ("Delivery", "Client legal name and billing details verified", "Not Started"),
    ]
    for i, (area, item, status) in enumerate(checks, start=5):
        ws5.cell(row=i, column=1, value=area)
        ws5.cell(row=i, column=2, value=item)
        ws5.cell(row=i, column=3, value=status)
        ws5.cell(row=i, column=4, value="Provider")
        ws5.cell(row=i, column=6, value="")
    style_body(ws5, 5, 4 + len(checks), 6)
    add_list_validation(ws5, ["Not Started", "In Progress", "Done", "N/A"], f"C5:C{4 + len(checks)}")
    add_list_validation(ws5, ["Provider", "Client", "Lawyer"], f"D5:D{4 + len(checks)}")
    ws5.conditional_formatting.add(f"C5:C{4 + len(checks)}", FormulaRule(formula=['$C5="Done"'], fill=_fill("D1FAE5"), font=Font(color=SUCCESS, bold=True)))
    ws5.conditional_formatting.add(f"C5:C{4 + len(checks)}", FormulaRule(formula=['$C5="In Progress"'], fill=_fill("FEF3C7"), font=Font(color=WARN)))
    c_end = 4 + len(checks)
    ws5.cell(row=c_end + 2, column=1, value="Completion %").font = Font(name="Segoe UI", size=10, bold=True)
    ws5.cell(row=c_end + 2, column=3, value=f'=IFERROR(COUNTIF(C5:C{c_end},"Done")/COUNTA(B5:B{c_end}),0)').number_format = "0%"
    ws5.freeze_panes = "A5"

    # ---------------- Change_Order_Log ----------------
    ws6 = wb.create_sheet("Change_Order_Log")
    ws6.sheet_view.showGridLines = False
    style_title(ws6, "Change Order Log", "Log every out-of-scope request before doing the work. Protects scope and cash flow.", 8)
    style_header(ws6, 4, ["Date", "Requested By", "Change Description", "Est. Hours", "Hourly Rate", "Amount", "Approved?", "Notes"], [12, 16, 38, 12, 14, 14, 12, 28])
    samples = [("2026-02-02", "Client", "Add careers page with application form", 6, 85, None, "Pending", "Awaiting approval"),
               ("2026-02-05", "Client", "Extra homepage hero animation", 3, 85, None, "Approved", "Included in invoice #2")]
    for i in range(1, 21):
        r = 4 + i
        s = samples[i - 1] if i <= len(samples) else None
        ws6.cell(row=r, column=1, value=s[0] if s else None).number_format = "yyyy-mm-dd"
        ws6.cell(row=r, column=2, value=s[1] if s else None)
        ws6.cell(row=r, column=3, value=s[2] if s else None)
        ws6.cell(row=r, column=4, value=s[3] if s else None)
        ws6.cell(row=r, column=5, value=s[4] if s else None).number_format = '"$"#,##0.00'
        ws6.cell(row=r, column=6, value=f'=IF(OR(D{r}="",E{r}=""),"",D{r}*E{r})').number_format = '"$"#,##0.00'
        ws6.cell(row=r, column=7, value=s[6] if s else None)
        ws6.cell(row=r, column=8, value=s[7] if s else None)
    style_body(ws6, 5, 24, 8)
    add_list_validation(ws6, ["Pending", "Approved", "Declined"], "G5:G24")
    ws6.conditional_formatting.add("G5:G24", FormulaRule(formula=['$G5="Approved"'], fill=_fill("D1FAE5"), font=Font(color=SUCCESS, bold=True)))
    ws6.conditional_formatting.add("G5:G24", FormulaRule(formula=['$G5="Declined"'], fill=_fill("FEE2E2"), font=Font(color=DANGER)))
    ws6.cell(row=26, column=1, value="Approved Change Orders").font = Font(name="Segoe UI", size=10, bold=True)
    ws6.cell(row=26, column=6, value='=SUMIF(G5:G24,"Approved",F5:F24)').number_format = '"$"#,##0.00'
    ws6.cell(row=27, column=1, value="Pending Approval").font = Font(name="Segoe UI", size=10, bold=True)
    ws6.cell(row=27, column=6, value='=SUMIF(G5:G24,"Pending",F5:F24)').number_format = '"$"#,##0.00'
    ws6.freeze_panes = "A5"

    for sh in wb.worksheets:
        sh.sheet_properties.pageSetUpPr.fitToPage = True
        sh.page_setup.orientation = "landscape"
        sh.page_setup.fitToWidth = 1
        sh.page_setup.fitToHeight = 0
    wb.save(out_path)

    wb2 = load_workbook(out_path, data_only=False)
    formula_count = sum(1 for sh in wb2.worksheets for row in sh.iter_rows() for cell in row if isinstance(cell.value, str) and cell.value.startswith("="))
    assert wb2.sheetnames == ["Proposal_Calculator", "Milestone_Schedule", "Tier_Builder", "Clause_Selector", "Scope_Checklist", "Change_Order_Log"]
    assert formula_count >= 45, f"Expected 45+ formulas, got {formula_count}"
    return {"sheets": wb2.sheetnames, "formula_count": formula_count, "clauses": len(CLAUSES), "contracts": len(CONTRACTS)}


# ---------------- PDF ----------------
PAGE_W, PAGE_H = A4
M = 44
C_INK = colors.HexColor("#09090B")
C_MUTED = colors.HexColor("#5B5B64")
C_ACCENT = colors.HexColor("#1D4ED8")
C_BORDER = colors.HexColor("#D4D4D8")
C_SOFT = colors.HexColor("#F4F4F5")
C_ACCENT_SOFT = colors.HexColor("#EFF4FF")
C_WHITE = colors.white


def wrap(c, text, x, y, width, font="Helvetica", size=9, leading=12.5, color=C_INK, max_lines=None):
    c.setFont(font, size)
    c.setFillColor(color)
    words = text.split()
    line = ""
    count = 0
    for w in words:
        test = (line + " " + w).strip()
        if c.stringWidth(test, font, size) <= width:
            line = test
        else:
            c.drawString(x, y, line)
            y -= leading
            count += 1
            line = w
            if max_lines and count >= max_lines:
                return y
    if line:
        c.drawString(x, y, line)
        y -= leading
    return y


def pdf_footer(c, page, label):
    c.setStrokeColor(C_BORDER)
    c.setLineWidth(0.6)
    c.line(M, 30, PAGE_W - M, 30)
    c.setFont("Helvetica", 7.5)
    c.setFillColor(C_MUTED)
    c.drawString(M, 20, "ForgeDesk Client Contract & Proposal Pack  |  Template - not legal advice")
    c.drawRightString(PAGE_W - M, 20, f"{label}  |  Page {page}")


def pdf_header(c, title, subtitle, kicker):
    c.setFillColor(C_ACCENT)
    c.rect(M, PAGE_H - 52, 28, 4, stroke=0, fill=1)
    c.setFont("Helvetica-Bold", 8)
    c.drawString(M + 36, PAGE_H - 52, kicker.upper())
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(M, PAGE_H - 78, title)
    c.setFillColor(C_MUTED)
    c.setFont("Helvetica", 9.2)
    c.drawString(M, PAGE_H - 94, subtitle)
    c.setStrokeColor(C_BORDER)
    c.line(M, PAGE_H - 104, PAGE_W - M, PAGE_H - 104)
    return PAGE_H - 120


def build_pdf(out_path: Path) -> dict:
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setTitle("ForgeDesk Client Contract & Proposal Pack — 5 Contract Templates + Clause Library")
    c.setAuthor("ForgeDesk")
    page = 1

    # Cover
    c.setFillColor(C_INK)
    c.rect(0, 0, PAGE_W, PAGE_H, stroke=0, fill=1)
    c.setFillColor(C_ACCENT)
    c.rect(M, PAGE_H - 86, 44, 5, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(M, PAGE_H - 62, "FORGEDESK  /  CLIENT OPERATIONS")
    c.setFont("Helvetica-Bold", 33)
    c.drawString(M, PAGE_H - 170, "Client Contract &")
    c.drawString(M, PAGE_H - 210, "Proposal Pack")
    c.setFillColor(colors.HexColor("#D4D4D8"))
    wrap(c, "Five plain-English contract templates, a 18-clause library and an editable proposal workbook for freelancers and studios.", M, PAGE_H - 246, 360, "Helvetica", 11.5, 17, colors.HexColor("#D4D4D8"))
    items = [
        ("01", "Website Design & Development Agreement"),
        ("02", "Brand Identity Design Agreement"),
        ("03", "SEO & Content Retainer Agreement"),
        ("04", "Consulting & Advisory Agreement"),
        ("05", "Video Production & Editing Agreement"),
        ("06", "18-Clause Library + Risk Guide"),
        ("07", "Editable Markdown Templates (ZIP)"),
        ("08", "6-Sheet Proposal & Scope Workbook"),
    ]
    y = PAGE_H - 330
    for num, label in items:
        c.setFillColor(C_ACCENT)
        c.setFont("Helvetica-Bold", 9)
        c.drawString(M, y, num)
        c.setFillColor(C_WHITE)
        c.setFont("Helvetica-Bold", 10.5)
        c.drawString(M + 30, y, label)
        c.setStrokeColor(colors.HexColor("#27272A"))
        c.line(M, y - 10, PAGE_W - M, y - 10)
        y -= 29
    c.setFillColor(colors.HexColor("#18181B"))
    c.roundRect(M, 62, PAGE_W - 2 * M, 54, 8, stroke=0, fill=1)
    c.setFillColor(C_WHITE)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(M + 16, 95, "One-time purchase  |  PDF + XLSX + Editable Markdown  |  Instant ZIP")
    c.setFont("Helvetica", 7.8)
    c.setFillColor(colors.HexColor("#A1A1AA"))
    c.drawString(M + 16, 78, "Templates for general business use. Not legal advice. Have a qualified lawyer review contracts for your jurisdiction.")
    c.showPage()

    # How to use + proposal anatomy
    page += 1
    y = pdf_header(c, "How to Assemble a Winning Proposal", "A repeatable structure: context, scope, price, proof, terms, signature.", "Playbook")
    steps = [
        ("1. Open with the client's problem", "Show you listened. Summarize the goal, audience and constraint in two or three sentences before mentioning deliverables or price."),
        ("2. Present three tiers, recommend one", "Use the Tier_Builder sheet. Make the middle tier the obvious fit for most clients and keep the differences concrete: pages, revisions, support, timeline."),
        ("3. Make scope and exclusions explicit", "List what is included with quantities, and add a short 'not included' list (copywriting, stock licenses, third-party fees, extra rounds)."),
        ("4. Show the payment schedule", "Milestones must total exactly 100%. A 40/30/30 schedule tied to real approval events is easier to collect than '50% upfront, rest later'."),
        ("5. Attach only clauses that fit the deal", "Use the Clause_Selector sheet. Mark high-risk clauses and customize governing law, jurisdiction and payment days."),
        ("6. Give a clear next step", "State the validity date, the deposit amount and exactly how to accept: sign, return the agreement and pay the deposit invoice."),
    ]
    for head, body in steps:
        c.setFillColor(C_ACCENT_SOFT)
        c.roundRect(M, y - 44, PAGE_W - 2 * M, 42, 6, stroke=0, fill=1)
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 10.2)
        c.drawString(M + 12, y - 13, head)
        wrap(c, body, M + 12, y - 27, PAGE_W - 2 * M - 24, "Helvetica", 8.7, 11.2, C_MUTED)
        y -= 52
    y -= 8
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 12.5)
    c.drawString(M, y, "Proposal Anatomy Checklist")
    y -= 20
    checks = ["Client problem, goal and success metrics", "Three tiers with recommended option", "Explicit deliverables + exclusions", "Timeline and client feedback SLA", "Fee, tax, validity date and deposit", "Milestone schedule totaling 100%", "Relevant clauses from the library", "Signature block and clear next step"]
    for i, item in enumerate(checks):
        xx = M + (i % 2) * ((PAGE_W - 2 * M) / 2)
        yy = y - (i // 2) * 24
        c.setStrokeColor(C_BORDER)
        c.roundRect(xx, yy, 9, 9, 1.5, stroke=1, fill=0)
        c.setFillColor(C_INK)
        c.setFont("Helvetica", 9.2)
        c.drawString(xx + 16, yy + 1.5, item)
    y -= 4 * 24 + 18
    c.setFillColor(C_SOFT)
    c.roundRect(M, y - 86, PAGE_W - 2 * M, 84, 6, stroke=0, fill=1)
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(M + 12, y - 16, "Important: templates are not legal advice")
    wrap(c, "These templates cover common commercial terms in plain English. Employment law, consumer rights, privacy, tax and limitation periods vary by country and project. For high-value or regulated work, have a qualified lawyer review your final agreement. Replace every {PLACEHOLDER} before sending.", M + 12, y - 32, PAGE_W - 2 * M - 24, "Helvetica", 8.7, 12, C_MUTED)
    pdf_footer(c, page, "Playbook")
    c.showPage()

    # Contract templates
    for idx, contract in enumerate(CONTRACTS, start=1):
        page += 1
        y = pdf_header(c, contract["title"], contract["subtitle"], f"Template {idx:02d} of 05")
        # placeholder strip
        c.setFillColor(C_SOFT)
        c.roundRect(M, y - 26, PAGE_W - 2 * M, 26, 4, stroke=0, fill=1)
        c.setFillColor(C_MUTED)
        c.setFont("Helvetica", 7.6)
        c.drawString(M + 8, y - 17, "PLACEHOLDERS: {PROVIDER_NAME}  {CLIENT_NAME}  {EFFECTIVE_DATE}  {PROJECT_TITLE}  {DELIVERABLES}  {TOTAL_FEE}  {PAYMENT_SCHEDULE}  {JURISDICTION}")
        y -= 40
        for head, body in contract["sections"]:
            c.setFillColor(C_INK)
            c.setFont("Helvetica-Bold", 9.8)
            c.drawString(M, y, head)
            y -= 13
            y = wrap(c, body, M, y, PAGE_W - 2 * M, "Helvetica", 8.7, 11.4, C_MUTED)
            y -= 7
            if y < 132:
                pdf_footer(c, page, f"Template {idx:02d}")
                c.showPage()
                page += 1
                y = PAGE_H - 64
        # Signature block
        if y < 150:
            pdf_footer(c, page, f"Template {idx:02d}")
            c.showPage()
            page += 1
            y = PAGE_H - 70
        y -= 6
        c.setStrokeColor(C_BORDER)
        c.line(M, y + 8, PAGE_W - M, y + 8)
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 10.5)
        c.drawString(M, y - 8, "Acceptance & Signatures")
        c.setFont("Helvetica", 8.2)
        c.setFillColor(C_MUTED)
        c.drawString(M, y - 21, "By signing below, each party agrees to the terms above. Typed or electronic signatures are recorded as intent to sign.")
        col_w = (PAGE_W - 2 * M - 18) / 2
        for side, label in enumerate(["PROVIDER", "CLIENT"]):
            xx = M + side * (col_w + 18)
            c.setFillColor(C_INK)
            c.setFont("Helvetica-Bold", 8)
            c.drawString(xx, y - 44, label)
            for k, line in enumerate(["Name / Entity:", "Signature:", "Title:", "Date:"]):
                ly = y - 60 - k * 20
                c.setFillColor(C_MUTED)
                c.setFont("Helvetica", 7.5)
                c.drawString(xx, ly, line)
                c.setStrokeColor(C_BORDER)
                c.line(xx + 62, ly - 2, xx + col_w, ly - 2)
        pdf_footer(c, page, f"Template {idx:02d}")
        c.showPage()

    # Clause library (2 pages)
    page += 1
    y = pdf_header(c, "Clause Library — Part 1", "18 plain-English clauses with risk ratings. Toggle them in the Excel Clause_Selector.", "Reference")
    for name, cat, risk, use, text in CLAUSES[:9]:
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 9.8)
        c.drawString(M, y, name)
        c.setFillColor(C_ACCENT if risk == "High" else C_MUTED)
        c.setFont("Helvetica-Bold", 7.5)
        c.drawRightString(PAGE_W - M, y, f"{cat.upper()}  |  {risk.upper()} RISK  |  {use.upper()}")
        y -= 13
        y = wrap(c, text, M, y, PAGE_W - 2 * M, "Helvetica", 8.7, 11.3, C_MUTED)
        y -= 13
    pdf_footer(c, page, "Clause library 1/2")
    c.showPage()
    page += 1
    y = pdf_header(c, "Clause Library — Part 2", "Continue through the remaining clauses and adapt governing law for your jurisdiction.", "Reference")
    for name, cat, risk, use, text in CLAUSES[9:]:
        c.setFillColor(C_INK)
        c.setFont("Helvetica-Bold", 9.8)
        c.drawString(M, y, name)
        c.setFillColor(C_ACCENT if risk == "High" else C_MUTED)
        c.setFont("Helvetica-Bold", 7.5)
        c.drawRightString(PAGE_W - M, y, f"{cat.upper()}  |  {risk.upper()} RISK  |  {use.upper()}")
        y -= 13
        y = wrap(c, text, M, y, PAGE_W - 2 * M, "Helvetica", 8.7, 11.3, C_MUTED)
        y -= 13
    c.setFillColor(C_SOFT)
    c.roundRect(M, y - 76, PAGE_W - 2 * M, 74, 6, stroke=0, fill=1)
    c.setFillColor(C_INK)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(M + 12, y - 16, "Signature & record-keeping best practices")
    tips = ["Keep the signed PDF, the accepted proposal, and every change order in one project folder.",
            "Make sure the signer has authority to bind the client company; record their name, title and date.",
            "Send invoices referencing the milestone name and contract date so payments reconcile cleanly."]
    yy = y - 31
    for tip in tips:
        c.setFillColor(C_ACCENT)
        c.circle(M + 15, yy + 3, 1.6, stroke=0, fill=1)
        yy = wrap(c, tip, M + 23, yy, PAGE_W - 2 * M - 36, "Helvetica", 8.5, 11, C_MUTED)
        yy -= 2
    pdf_footer(c, page, "Clause library 2/2")
    c.showPage()

    c.save()
    raw = out_path.read_bytes()
    assert raw.startswith(b"%PDF-")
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
    d.rectangle((64, 64, 116, 70), fill="#3B82F6")
    d.text((64, 84), "FORGEDESK  /  CLIENT OPERATIONS", font=font("segoeuib", 22, True), fill="#93C5FD")
    d.text((64, 150), "Client Contract &", font=font("segoeuib", 64, True), fill="#FFFFFF")
    d.text((64, 224), "Proposal Pack", font=font("segoeuib", 64, True), fill="#FFFFFF")
    d.text((64, 322), "Proposals, contracts and change orders that protect scope.", font=font("segoeui", 24), fill="#D4D4D8")
    feats = [("5 contract templates", "Web, brand, SEO retainer, consulting and video production"),
             ("18-clause library", "Plain-English clauses with risk ratings and inclusion toggles"),
             ("6-sheet Excel workbook", "Pricing calculator, tiers, milestones, clause selector, QA and change orders"),
             ("Editable Markdown files", "Adapt every template in any text editor, then export to PDF")]
    y = 396
    for head, body in feats:
        d.ellipse((66, y + 8, 78, y + 20), fill="#3B82F6")
        d.text((94, y), head, font=font("segoeuib", 19, True), fill="#FFFFFF")
        d.text((94, y + 27), body, font=font("segoeui", 16), fill="#A1A1AA")
        y += 64
    d.rounded_rectangle((770, 130, 1216, 584), radius=18, fill="#111114", outline="#27272A", width=2)
    d.rounded_rectangle((798, 162, 1188, 552), radius=10, fill="#FAFAFA")
    d.text((822, 186), "CLIENT AGREEMENT", font=font("segoeuib", 17, True), fill="#09090B")
    d.text((822, 214), "Website Design & Development", font=font("segoeuib", 14, True), fill="#1D4ED8")
    for i in range(8):
        yy = 250 + i * 26
        d.rounded_rectangle((822, yy, 838, yy + 10), radius=2, outline="#5B5B64", width=2)
        d.line((850, yy + 5, 1160 - (i % 3) * 45, yy + 5), fill="#D4D4D8", width=3)
    d.line((822, 478, 1164, 478), fill="#E4E4E7", width=2)
    d.text((822, 494), "Provider signature", font=font("segoeui", 12), fill="#5B5B64")
    d.text((1000, 494), "Client signature", font=font("segoeui", 12), fill="#5B5B64")
    d.rounded_rectangle((798, 574, 1188, 622), radius=8, fill="#1D4ED8")
    d.text((820, 587), "PDF + XLSX + MD  ·  $19 ONE-TIME", font=font("segoeuib", 17, True), fill="#FFFFFF")
    d.text((64, 664), "One-time purchase  ·  PDF + XLSX + Editable Templates  ·  Instant ZIP download  ·  Not legal advice", font=font("segoeui", 16), fill="#A1A1AA")
    img.save(out_path, "PNG")


def write_markdown_templates(base: Path) -> list[Path]:
    base.mkdir(parents=True, exist_ok=True)
    files = []
    for idx, ct in enumerate(CONTRACTS, start=1):
        lines = [f"# {ct['title']}", "", f"*{ct['subtitle']}*", "", "> Template for general business use. Not legal advice. Replace every {PLACEHOLDER} and have a qualified lawyer review for your jurisdiction.", ""]
        for head, body in ct["sections"]:
            lines += [f"## {head}", "", body, ""]
        lines += ["## Acceptance & Signatures", "", "By signing below, each party agrees to the terms above. Typed or electronic signatures are recorded as intent to sign.", "",
                  "**Provider**  ", "Name / Entity: ______________________  ", "Signature: ______________________  ", "Title: ______________________  ", "Date: ______________________", "",
                  "**Client**  ", "Name / Entity: ______________________  ", "Signature: ______________________  ", "Title: ______________________  ", "Date: ______________________", ""]
        p = base / f"{idx:02d}_{ct['title'].lower().replace(' & ', '_').replace(' ', '_')}.md"
        p.write_text("\n".join(lines), encoding="utf-8")
        files.append(p)
    cl = ["# Clause Library — 18 Plain-English Clauses", "", "> Not legal advice. Adapt governing law, notice periods and liability limits for your jurisdiction.", ""]
    for i, (name, cat, risk, use, text) in enumerate(CLAUSES, start=1):
        cl += [f"## {i}. {name}", f"*Category: {cat} · Risk if missing: {risk} · Use in: {use}*", "", text, ""]
    p = base / "clause_library.md"
    p.write_text("\n".join(cl), encoding="utf-8")
    files.append(p)
    outline = ["# Proposal Outline (Copy into your proposal document)", "",
               "## 1. The Client's Problem", "Summarize the goal, audience and constraint in 2-3 sentences.", "",
               "## 2. Recommended Approach", "Explain the plan and why it fits the goal. Keep it concrete.", "",
               "## 3. Three Tiers", "| Tier | Price | Timeline | Best for |", "| --- | --- | --- | --- |",
               "| Essentials | $1,800 | 2 weeks | New businesses |", "| Recommended | $3,200 | 4 weeks | Growing teams |", "| Premium | $5,200 | 6 weeks | Complex launches |", "",
               "## 4. Scope & Exclusions", "List deliverables with quantities. Add what is not included.", "",
               "## 5. Timeline & Milestones", "List milestone, date/trigger, percent and amount. Percentages must total 100%.", "",
               "## 6. Investment & Payment Terms", "State currency, tax, deposit, balance and late-fee policy.", "",
               "## 7. Why Me / Proof", "Two or three relevant outcomes, testimonials or portfolio links.", "",
               "## 8. Next Step", "Validity date, how to accept, and what happens after signature.", ""]
    p = base / "proposal_outline.md"
    p.write_text("\n".join(outline), encoding="utf-8")
    files.append(p)
    return files


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main() -> None:
    xlsx = OUTPUT_DIR / XLSX_NAME
    pdf = OUTPUT_DIR / PDF_NAME
    cover = OUTPUT_DIR / COVER_NAME
    qs = OUTPUT_DIR / QS_NAME
    xlsx_info = build_excel(xlsx)
    pdf_info = build_pdf(pdf)
    build_cover(cover)
    md_dir = OUTPUT_DIR / MD_ZIP_DIR
    md_files = write_markdown_templates(md_dir)
    qs_text = """# ForgeDesk Client Contract & Proposal Pack — Quick Start

## What is inside
- `ForgeDesk_Contract_Templates.pdf` — 5 ready-to-print contract templates (Web Design & Development, Brand Identity, SEO & Content Retainer, Consulting & Advisory, Video Production & Editing) plus the 18-clause library with risk ratings.
- `ForgeDesk_Proposal_Workbook.xlsx` — 6-sheet Excel workbook: Proposal_Calculator, Milestone_Schedule, Tier_Builder, Clause_Selector, Scope_Checklist, Change_Order_Log.
- `editable_markdown_templates/` — editable Markdown versions of all 5 contracts, the 18-clause library and a proposal outline.

## First 15 minutes
1. Open the Excel workbook and fill the blue-tinted inputs in `Proposal_Calculator`.
2. Select exactly one tier (1 in the Select column). Set add-ons, discount, tax and deposit.
3. In `Milestone_Schedule`, enter labels, percentages and triggers. Confirm the status cell says "Valid: totals 100%".
4. In `Clause_Selector`, mark each clause 1 or 0. Review the "High-Risk Clauses Missing" counter.
5. Copy your chosen contract from `editable_markdown_templates/`, replace every {PLACEHOLDER}, and export to PDF.
6. Complete `Scope_Checklist` before sending anything to the client.

## Important notice
These templates are general business documents, not legal advice. Laws vary by country, state and project type. For high-value or regulated work, have a qualified lawyer review the final agreement before signing.

## License
Personal commercial-use license for your own client work. Do not resell or redistribute the templates as a competing template pack.
"""
    qs.write_text(qs_text, encoding="utf-8")
    pack_files = [xlsx, pdf, qs] + md_files
    zip_path = OUTPUT_DIR / ZIP_NAME
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in pack_files:
            arc = f"{MD_ZIP_DIR}/{p.name}" if p.parent == md_dir else p.name
            zi = zipfile.ZipInfo(filename=arc, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zf.writestr(zi, p.read_bytes())
    with zipfile.ZipFile(zip_path, "r") as zf:
        assert zf.testzip() is None
        names = zf.namelist()
        assert len(names) == len(pack_files)
    files = [{"name": p.name, "size_bytes": p.stat().st_size, "sha256": sha256_file(p)} for p in [xlsx, pdf, cover, qs, zip_path]]
    manifest = {
        "product": PRODUCT_NAME, "sku": "T039", "version": "v1.0", "price_usd": 19,
        "built_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "files": files, "zip_contents": names, "excel_verification": xlsx_info, "pdf_verification": pdf_info,
        "markdown_templates": [f"{MD_ZIP_DIR}/{p.name}" for p in md_files],
    }
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[OK] Built {PRODUCT_NAME} - {ZIP_NAME} ({zip_path.stat().st_size:,} bytes)")
    print("Excel:", xlsx_info)
    print("PDF:", pdf_info)


if __name__ == "__main__":
    main()
