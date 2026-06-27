#!/usr/bin/env python3
import csv
import io
import json
import mimetypes
import os
import re
import base64
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote
import cgi

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


PORT = int(os.environ.get("PIPEBID_PORT", "4180"))
ROOT = os.path.dirname(os.path.abspath(__file__))

HEADER_ALIASES = {
    "item": {"item", "description", "work item", "boq item", "activity", "scope"},
    "quantity": {"qty", "quantity", "estimated quantity", "boq quantity", "amount"},
    "unit": {"unit", "uom", "measure", "unit of measure"},
    "rate": {"rate", "unit rate", "unit price", "price", "cost", "unit cost"},
}


def normalize_header(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").lower()).strip()


def to_number(value, default=0):
    if value is None:
        return default
    if isinstance(value, (int, float)):
        return value
    cleaned = re.sub(r"[^0-9.\-]", "", str(value))
    if cleaned in {"", ".", "-", "-."}:
        return default
    try:
        return float(cleaned)
    except ValueError:
        return default


def guess_rate(item, unit):
    text = f"{item} {unit}".lower()
    if "water" in text or "pipe" in text:
        return 1180 if "ea" not in text else 2400
    if "sewer" in text or "storm" in text:
        return 960
    if "manhole" in text or "catch basin" in text:
        return 22500
    if "valve" in text or "hydrant" in text:
        return 6800
    if "excavat" in text:
        return 74
    if "asphalt" in text or "pavement" in text:
        return 118
    if "service" in text:
        return 5200
    if "traffic" in text:
        return 185000
    return 500


def detect_columns(rows):
    for row_index, row in enumerate(rows[:20]):
        normalized = [normalize_header(cell) for cell in row]
        score = sum(
            1
            for header in normalized
            for aliases in HEADER_ALIASES.values()
            if header in aliases
        )
        if score >= 2:
            mapping = {}
            for col_index, header in enumerate(normalized):
                for field, aliases in HEADER_ALIASES.items():
                    if header in aliases and field not in mapping:
                        mapping[field] = col_index
            return row_index, mapping
    return 0, {"item": 0, "quantity": 1, "unit": 2, "rate": 3}


def rows_to_estimate(rows):
    header_index, mapping = detect_columns(rows)
    estimate = []

    for row in rows[header_index + 1 :]:
        if not row or not any(str(cell or "").strip() for cell in row):
            continue

        item = str(row[mapping.get("item", 0)] or "").strip()
        if not item or normalize_header(item) in HEADER_ALIASES["item"]:
            continue

        quantity = to_number(row[mapping.get("quantity", 1)], 1)
        unit = str(row[mapping.get("unit", 2)] or "ea").strip() or "ea"
        rate_index = mapping.get("rate")
        rate = to_number(row[rate_index], None) if rate_index is not None and rate_index < len(row) else None
        if rate is None:
            rate = guess_rate(item, unit)

        estimate.append(
            {
                "item": item,
                "quantity": quantity,
                "unit": unit,
                "rate": rate,
            }
        )

    return estimate


def parse_csv_bytes(file_bytes):
    text = file_bytes.decode("utf-8-sig", errors="replace")
    sample = text[:2048]
    dialect = csv.Sniffer().sniff(sample) if sample.strip() else csv.excel
    return [row for row in csv.reader(io.StringIO(text), dialect)]


def parse_xlsx_bytes(file_bytes):
    workbook = load_workbook(io.BytesIO(file_bytes), data_only=True)
    sheet = workbook.active
    return [list(row) for row in sheet.iter_rows(values_only=True)]


def parse_boq(filename, file_bytes):
    ext = os.path.splitext(filename.lower())[1]
    if ext in {".xlsx", ".xlsm"}:
        rows = parse_xlsx_bytes(file_bytes)
    elif ext in {".csv", ".tsv", ".txt"}:
        rows = parse_csv_bytes(file_bytes)
    else:
        raise ValueError("Please upload a CSV or XLSX bill of quantities.")

    estimate = rows_to_estimate(rows)
    if not estimate:
        raise ValueError("No estimate rows were found. Include item, quantity, unit, and rate columns.")
    return estimate


def risk_score(risks):
    weights = {"high": 22, "medium": 12, "low": 5}
    return min(100, sum(weights.get(str(risk.get("level", "")).lower(), 5) for risk in risks))


def style_title(sheet, title, subtitle=None):
    sheet["A1"] = title
    sheet["A1"].font = Font(size=18, bold=True, color="FFFFFF")
    sheet["A1"].fill = PatternFill("solid", fgColor="17201D")
    sheet.merge_cells("A1:H1")
    sheet["A1"].alignment = Alignment(vertical="center")
    sheet.row_dimensions[1].height = 30
    if subtitle:
        sheet["A2"] = subtitle
        sheet["A2"].font = Font(color="66736E", italic=True)
        sheet.merge_cells("A2:H2")


def style_table(sheet, header_row, max_col):
    header_fill = PatternFill("solid", fgColor="DCEEE5")
    border = Border(bottom=Side(style="thin", color="B9D8C8"))
    for col in range(1, max_col + 1):
        cell = sheet.cell(header_row, col)
        cell.font = Font(bold=True, color="17201D")
        cell.fill = header_fill
        cell.border = border
        cell.alignment = Alignment(horizontal="center")
    sheet.freeze_panes = f"A{header_row + 1}"


def autofit(sheet):
    for column_cells in sheet.columns:
        max_length = 0
        col_letter = get_column_letter(column_cells[0].column)
        for cell in column_cells:
            if cell.value is not None:
                max_length = max(max_length, len(str(cell.value)))
        sheet.column_dimensions[col_letter].width = min(max(max_length + 2, 12), 42)


def build_workbook(payload):
    project = payload.get("project", {})
    estimate = payload.get("estimate", [])
    quantities = payload.get("quantities", [])
    risks = payload.get("risks", [])
    files = payload.get("files", [])
    score = risk_score(risks)
    estimate_header_row = 4
    estimate_data_start = estimate_header_row + 1
    estimate_total_row = estimate_data_start + len(estimate)

    workbook = Workbook()
    summary = workbook.active
    summary.title = "Executive Summary"
    estimate_sheet = workbook.create_sheet("Estimate")
    quantity_sheet = workbook.create_sheet("Quantities")
    risk_sheet = workbook.create_sheet("Risks")
    files_sheet = workbook.create_sheet("Files")

    for sheet in workbook.worksheets:
        sheet.sheet_view.showGridLines = False

    style_title(summary, "PipeBid AI Executive Summary", "AI-generated draft estimate for estimator review")
    summary_rows = [
        ("Project", project.get("name", "Untitled Utility Estimate")),
        ("Region", project.get("region", "")),
        ("Bid due date", project.get("dueDate", "")),
        ("Generated", datetime.now().strftime("%Y-%m-%d %H:%M")),
        ("Risk score", score),
        ("Recommendation", "Pursue with qualifications" if score >= 65 else "Pursue"),
        ("Direct cost", f"=Estimate!E{estimate_total_row}"),
        ("Risk contingency", f"=Estimate!E{estimate_total_row + 1}"),
        ("OH & profit", f"=Estimate!E{estimate_total_row + 2}"),
        ("Recommended bid", f"=Estimate!E{estimate_total_row + 3}"),
    ]
    for row_idx, (label, value) in enumerate(summary_rows, start=4):
        summary.cell(row_idx, 1, label)
        summary.cell(row_idx, 2, value)
        summary.cell(row_idx, 1).font = Font(bold=True)
    summary["B10"].number_format = '"$"#,##0'
    summary["B11"].number_format = '"$"#,##0'
    summary["B12"].number_format = '"$"#,##0'
    summary["B13"].number_format = '"$"#,##0'

    style_title(estimate_sheet, "Estimate Workbook", "Editable quantities and rates with live formulas")
    headers = ["Cost item", "Quantity", "Unit", "Rate", "Total"]
    estimate_sheet.append([])
    estimate_sheet.append(headers)
    style_table(estimate_sheet, estimate_header_row, len(headers))
    for item in estimate:
        row = estimate_sheet.max_row + 1
        estimate_sheet.append([item.get("item"), item.get("quantity"), item.get("unit"), item.get("rate"), None])
        estimate_sheet.cell(row, 5, f"=B{row}*D{row}")
    total_row = estimate_sheet.max_row + 1
    estimate_sheet.cell(total_row, 4, "Direct cost")
    estimate_sheet.cell(total_row, 5, f"=SUM(E{estimate_data_start}:E{total_row - 1})")
    estimate_sheet.cell(total_row + 1, 4, "Risk contingency")
    estimate_sheet.cell(total_row + 1, 5, f"=E{total_row}*{0.075 if score >= 65 else 0.05}")
    estimate_sheet.cell(total_row + 2, 4, "OH & profit")
    estimate_sheet.cell(total_row + 2, 5, f"=(E{total_row}+E{total_row + 1})*0.18")
    estimate_sheet.cell(total_row + 3, 4, "Recommended bid")
    estimate_sheet.cell(total_row + 3, 5, f"=SUM(E{total_row}:E{total_row + 2})")
    for row in range(4, total_row + 4):
        estimate_sheet.cell(row, 4).number_format = '"$"#,##0'
        estimate_sheet.cell(row, 5).number_format = '"$"#,##0'
    for row in range(total_row, total_row + 4):
        estimate_sheet.cell(row, 4).font = Font(bold=True)
        estimate_sheet.cell(row, 5).font = Font(bold=True)

    style_title(quantity_sheet, "Quantity Takeoff", "Imported and AI-detected quantities")
    quantity_sheet.append([])
    quantity_sheet.append(["Item", "Quantity", "Unit", "Confidence"])
    style_table(quantity_sheet, 4, 4)
    for item in quantities:
        quantity_sheet.append([item.get("item"), item.get("quantity"), item.get("unit"), item.get("confidence")])
    for row in range(4, quantity_sheet.max_row + 1):
        quantity_sheet.cell(row, 4).number_format = '0"%"'

    style_title(risk_sheet, "Risk Register", "Estimator review items")
    risk_sheet.append([])
    risk_sheet.append(["Level", "Risk", "Notes", "Owner"])
    style_table(risk_sheet, 4, 4)
    for risk in risks:
        risk_sheet.append([risk.get("level"), risk.get("title"), risk.get("text"), risk.get("owner")])
    for row in range(4, risk_sheet.max_row + 1):
        risk_sheet.cell(row, 3).alignment = Alignment(wrap_text=True, vertical="top")

    style_title(files_sheet, "Tender Files", "Files included in the estimate session")
    files_sheet.append([])
    files_sheet.append(["Type", "File name", "Size"])
    style_table(files_sheet, 4, 3)
    for file_item in files:
        files_sheet.append([file_item.get("type"), file_item.get("name"), file_item.get("size")])

    for sheet in workbook.worksheets:
        autofit(sheet)

    output = io.BytesIO()
    workbook.save(output)
    output.seek(0)
    return output.read()


class PipeBidHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = unquote(path.split("?", 1)[0].split("#", 1)[0])
        if path == "/":
            path = "/index.html"
        return os.path.join(ROOT, path.lstrip("/"))

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        if self.path == "/api/health":
            self.send_json(
                {
                    "ok": True,
                    "service": "PipeBid workbook service",
                    "runtime": "local-python",
                    "supabaseConfigured": bool(
                        os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
                    ),
                }
            )
            return
        super().do_GET()

    def send_json(self, payload, status=200):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        try:
            if self.path == "/api/import-boq":
                self.handle_import_boq()
            elif self.path == "/api/export-workbook":
                self.handle_export_workbook()
            elif self.path == "/api/save-project":
                self.handle_save_project()
            else:
                self.send_json({"error": "Unknown endpoint"}, 404)
        except Exception as exc:
            self.send_json({"error": str(exc)}, 400)

    def handle_import_boq(self):
        content_type = self.headers.get("Content-Type", "")
        if "application/json" in content_type:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            filename = payload.get("filename")
            content = payload.get("content")
            encoding = payload.get("encoding", "base64")
            if not filename or content is None:
                raise ValueError("No BOQ file uploaded.")
            file_bytes = content.encode("utf-8") if encoding == "text" else base64.b64decode(content)
            estimate = parse_boq(filename, file_bytes)
            self.send_json({"estimate": estimate, "source": filename})
            return

        form = cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={
                "REQUEST_METHOD": "POST",
                "CONTENT_TYPE": self.headers.get("Content-Type", ""),
                "CONTENT_LENGTH": self.headers.get("Content-Length", "0"),
            },
        )
        upload = form["file"] if "file" in form else None
        if upload is None or not upload.filename:
            raise ValueError("No BOQ file uploaded.")
        file_bytes = upload.file.read()
        estimate = parse_boq(upload.filename, file_bytes)
        self.send_json({"estimate": estimate, "source": upload.filename})

    def handle_export_workbook(self):
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length).decode("utf-8"))
        workbook_bytes = build_workbook(payload)
        filename = "pipebid-estimate-workbook.xlsx"
        self.send_response(200)
        self.send_header(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Length", str(len(workbook_bytes)))
        self.end_headers()
        self.wfile.write(workbook_bytes)

    def handle_save_project(self):
        length = int(self.headers.get("Content-Length", "0"))
        self.rfile.read(length)
        self.send_json(
            {
                "stored": False,
                "reason": "Local Python server does not persist Supabase projects. Deploy to Vercel with Supabase env vars.",
            }
        )


if __name__ == "__main__":
    mimetypes.add_type("application/javascript", ".js")
    server = ThreadingHTTPServer(("127.0.0.1", PORT), PipeBidHandler)
    print(f"PipeBid AI running at http://127.0.0.1:{PORT}/")
    server.serve_forever()
