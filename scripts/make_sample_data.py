"""Fake client data for trying Data & Operation Analysis, in the shapes of the real samples (D-0550 GSM
Depot, D-0590 Eclipse Stores): a sales export, transfer orders, an inventory snapshot, purchase orders, a
SKU master, a French CSV, a tab-separated receiving log, an RFQ form, an old copy of a report and a PDF.

Nothing here is real. The data is generated from a fixed seed, so every run gives the same files, and
`sample_GROUND_TRUTH.md` lists the figures that the files contain, to compare with what the analysis
reports: every number of a report must be found there (or be a plain sum of numbers found there).

    python scripts/make_sample_data.py [--out data/samples/sample_demo] [--seed 7]

The standard library only (the xlsx, the SpreadsheetML .xls and the PDF are written by hand).
"""

import argparse
import csv
import datetime as dt
import io
import json
import math
import random
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.sax.saxutils import escape

SEED = 20261119
FIRST_MONTH = dt.date(2025, 9, 1)
MONTHS = [dt.date(2025 + (8 + i) // 12, (8 + i) % 12 + 1, 1) for i in range(12)]  # 2025-09 .. 2026-08
PARTIAL_UNTIL = dt.date(2026, 8, 9)  # the last month stops here: a partial month on purpose
SEASON = {9: 0.9, 10: 1.0, 11: 1.45, 12: 1.7, 1: 0.8, 2: 0.75, 3: 0.9, 4: 0.95, 5: 1.0, 6: 1.05, 7: 1.0, 8: 1.0}
CATEGORIES = {
    # category: (unit dims range in, weight range lb, units per case, cases per pallet)
    "Hand tools": ((3, 14), (0.4, 6), (6, 24), (30, 120)),
    "Safety": ((4, 12), (0.2, 4), (10, 50), (20, 80)),
    "Garden": ((8, 30), (1, 25), (2, 8), (8, 40)),
    "Electronics": ((2, 10), (0.1, 3), (6, 40), (30, 150)),
    "Home": ((5, 20), (0.5, 12), (4, 16), (15, 70)),
    "Automotive": ((4, 24), (0.5, 30), (2, 12), (10, 60)),
}
BRANDS = ["Northfield", "Stanhope", "Brightway", "Kestrel", "Ridgeline", "Halden", "Orbis", "Tamarack"]
NOUNS = ["Wrench", "Hammer", "Gloves", "Goggles", "Rake", "Hose", "Charger", "Cable", "Lamp", "Shelf", "Filter", "Wiper"]
UNITS = "in"


def serial(day: dt.date) -> int:
    return (day - dt.date(1899, 12, 30)).days


# --- the catalog -------------------------------------------------------------------------------


def make_catalog(rng: random.Random, count: int = 420) -> list[dict]:
    skus = []
    for i in range(count):
        category = rng.choice(list(CATEGORIES))
        dims, weight, per_case, per_pallet = CATEGORIES[category]
        length, width, height = (round(rng.uniform(*dims), 1) for _ in range(3))
        case_units = rng.randint(*per_case)
        brand, noun = rng.choice(BRANDS), rng.choice(NOUNS)
        skus.append(
            {
                "code": f"SKU-{i + 1:04d}",
                "item": f"{brand}-{noun}-{i + 1:04d}",
                "name": f"{brand} {noun} {rng.choice(['S', 'M', 'L', 'XL', 'Pro', 'Kit'])}",
                "upc": f"06{rng.randint(10**9, 10**10 - 1)}",
                "category": category,
                "l": length,
                "w": width,
                "h": height,
                "weight": round(rng.uniform(*weight), 1),
                "case_units": case_units,
                "case_l": round(length * 2 + 1, 1),
                "case_w": round(width * 2 + 1, 1),
                "case_h": round(height * math.ceil(case_units / 4) + 1, 1),
                "case_weight": round(rng.uniform(*weight) * case_units * 0.9, 1),
                "per_pallet": rng.randint(*per_pallet),
                # a few products sell much more than the others: 1 / rank, shuffled
                "pull": 1 / (i + 1) ** 1.05,
            }
        )
    rng.shuffle(skus)  # popularity does not follow the code order
    return skus


def pick(rng: random.Random, skus: list[dict], weights: list[float]) -> dict:
    return rng.choices(skus, weights=weights)[0]


# --- the orders ----------------------------------------------------------------------------------


def month_days(month: dt.date) -> list[dt.date]:
    last = (month.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)
    end = min(last, PARTIAL_UNTIL)
    days = [month + dt.timedelta(days=n) for n in range((end - month).days + 1)]
    return [d for d in days if d.weekday() < 5]  # shipped on working days


def make_sales(rng, skus, weights, prefix, per_month, channels, first_number, b2b_share):
    """Order lines: [{doc, date, month, sku, qty, channel}]. Many small orders and a few big ones."""
    lines, number = [], first_number
    for month in MONTHS:
        days = month_days(month)
        factor = SEASON[month.month]
        orders = round(per_month * factor * len(days) / 21)
        for _ in range(orders):
            number += 1
            day = rng.choice(days)
            channel = rng.choices(channels, weights=b2b_share)[0]
            big = channel in ("B2B", "Walmart", "Amazon", "Transfer to USA Warehouse")
            count = rng.randint(3, 22) if big else min(8, 1 + int(rng.expovariate(1.3)))
            for sku in {pick(rng, skus, weights)["code"]: None for _ in range(count)}:
                item = next(s for s in skus if s["code"] == sku)
                qty = item["case_units"] * rng.randint(1, 6) if big else rng.choice([1, 1, 1, 2, 2, 3, 4])
                lines.append(
                    {
                        "doc": f"{prefix}-{number}",
                        "date": day,
                        "month": day.strftime("%Y-%m"),
                        "sku": item,
                        "qty": qty,
                        "channel": channel,
                    }
                )
    return lines


# --- writers ---------------------------------------------------------------------------------------


def column(n: int) -> str:
    letters = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        letters = chr(65 + r) + letters
    return letters


def clean(text: str) -> str:
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)


def cell_xml(ref: str, value, style: int = 0) -> str:
    if value is None or value == "":
        return ""
    if isinstance(value, bool):
        return f'<c r="{ref}" t="b"><v>{int(value)}</v></c>'
    if isinstance(value, dt.date):
        return f'<c r="{ref}" s="2"><v>{serial(value)}</v></c>'
    if isinstance(value, (int, float)):
        return f'<c r="{ref}" s="{style or 0}"><v>{value}</v></c>'
    return f'<c r="{ref}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{escape(clean(str(value)))}</t></is></c>'


def write_xlsx(path: Path, sheets: list[tuple[str, list[list]]]) -> None:
    """A workbook of sheets (name, rows). The first row of a sheet is its bold header."""
    path.parent.mkdir(parents=True, exist_ok=True)
    names = [name[:31] for name, _ in sheets]
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            + "".join(
                f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                for i in range(len(sheets))
            )
            + "</Types>",
        )
        z.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>",
        )
        z.writestr(
            "xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
            + "".join(
                f'<sheet name="{escape(n)}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, n in enumerate(names)
            )
            + "</sheets></workbook>",
        )
        z.writestr(
            "xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + "".join(
                f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>'
                for i in range(len(sheets))
            )
            + f'<Relationship Id="rId{len(sheets) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            "</Relationships>",
        )
        z.writestr(
            "xl/styles.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
            '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
            "</styleSheet>",
        )
        for i, (_, rows) in enumerate(sheets):
            body = []
            for r, row in enumerate(rows):
                cells = "".join(cell_xml(f"{column(c)}{r + 1}", v, 1 if r == 0 else 0) for c, v in enumerate(row))
                body.append(f'<row r="{r + 1}">{cells}</row>')
            z.writestr(
                f"xl/worksheets/sheet{i + 1}.xml",
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
                + "".join(body)
                + "</sheetData></worksheet>",
            )


def write_xls_xml(path: Path, name: str, rows: list[list]) -> None:
    """An old-style .xls saved as "XML Spreadsheet 2003", like the inventory exports of the real samples."""
    path.parent.mkdir(parents=True, exist_ok=True)

    def cell(v):
        if v is None or v == "":
            return "<Cell/>"
        if isinstance(v, dt.date):
            return f'<Cell><Data ss:Type="DateTime">{v.isoformat()}T00:00:00.000</Data></Cell>'
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return f'<Cell><Data ss:Type="Number">{v}</Data></Cell>'
        return f'<Cell><Data ss:Type="String">{escape(clean(str(v)))}</Data></Cell>'

    xml = (
        '<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" '
        'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
        f'<Worksheet ss:Name="{escape(name[:31])}"><Table>'
        + "".join("<Row>" + "".join(cell(v) for v in row) + "</Row>" for row in rows)
        + "</Table></Worksheet></Workbook>"
    )
    path.write_text(xml, encoding="utf-8")


def write_pdf(path: Path, title: str, lines: list[str]) -> None:
    """A text PDF (Helvetica, 11 pt), enough for the text layer to be read back."""
    path.parent.mkdir(parents=True, exist_ok=True)
    per_page = 46
    pages = [lines[i : i + per_page] for i in range(0, len(lines), per_page)] or [[]]

    def esc(s):
        return s.encode("latin-1", "replace").decode("latin-1").replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    objects = {1: "<< /Type /Catalog /Pages 2 0 R >>", 3: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"}
    kids = []
    for n, page in enumerate(pages):
        page_id, stream_id = 4 + n * 2, 5 + n * 2
        kids.append(f"{page_id} 0 R")
        text = ["BT /F1 11 Tf 14 TL 50 790 Td"]
        if n == 0:
            text.append(f"({esc(title)}) Tj T*")
            text.append("T*")
        text += [f"({esc(line)}) Tj T*" for line in page]
        text.append("ET")
        stream = "\n".join(text)
        objects[page_id] = (
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> "
            f"/Contents {stream_id} 0 R >>"
        )
        objects[stream_id] = f"<< /Length {len(stream.encode('latin-1', 'replace'))} >>\nstream\n{stream}\nendstream"
    objects[2] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {len(pages)} >>"
    out, offsets = io.BytesIO(), {}
    out.write(b"%PDF-1.4\n")
    for number in sorted(objects):
        offsets[number] = out.tell()
        out.write(f"{number} 0 obj\n{objects[number]}\nendobj\n".encode("latin-1", "replace"))
    start = out.tell()
    size = max(objects) + 1
    out.write(f"xref\n0 {size}\n0000000000 65535 f \n".encode())
    for number in range(1, size):
        out.write(f"{offsets[number]:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {size} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n".encode())
    path.write_bytes(out.getvalue())


# --- the files -------------------------------------------------------------------------------------


def order_rows(lines):
    """The columns of the Zoho/NetSuite-style exports of the real samples, with their odd names."""
    head = [
        "Document Number", "Month of Date", "Ship Date", "Item", "Display Name", "UPC Code", "Quantity",
        "Weight (lb)", "Maximum of Height (INCHES)", "Maximum of Width (INCHES)", "Maximum of Depth (INCHES)",
        "Maximum of Master Carton Width (INCHES)", "Maximum of Master Carton Height (INCHES)",
        "Maximum of Master Carton Depth (INCHES)", "Maximum of Master Carton Weight (LB)",
        "Maximum of Master Carton Quantity", "Maximum of Master Carton Per Pallet", "Formula (Text)",
    ]
    rows = [head]
    for line in lines:
        s = line["sku"]
        rows.append(
            [line["doc"], line["month"], line["date"], s["item"], s["name"], s["upc"], line["qty"], s["weight"],
             s["h"], s["w"], s["l"], s["case_w"], s["case_h"], s["case_l"], s["case_weight"], s["case_units"],
             s["per_pallet"], line["channel"]]
        )
    return rows


def with_total(rows, quantity_column):
    """The export ends with a grand-total row, as the real ones do: an analysis must not count it."""
    total = sum(r[quantity_column] for r in rows[1:])
    return [*rows, ["Overall Total", *[None] * (quantity_column - 1), total]]


def monthly(lines):
    out = defaultdict(lambda: [set(), 0])
    for line in lines:
        out[line["month"]][0].add(line["doc"])
        out[line["month"]][1] += line["qty"]
    return {m: (len(d), q) for m, (d, q) in sorted(out.items())}


def iso_week(day):
    year, week, _ = day.isocalendar()
    return f"{year}-W{week:02d}"


def abc(units_by_sku):
    ranked = sorted(units_by_sku.values(), reverse=True)
    total, running = sum(ranked), 0
    for count, units in enumerate(ranked, 1):
        running += units
        if running >= 0.8 * total:
            return count, len(ranked)
    return len(ranked), len(ranked)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", default="data/samples/sample_demo", help="the sample set folder")
    parser.add_argument("--seed", type=int, default=SEED, help="another seed gives other data (same shapes)")
    args = parser.parse_args()
    out = Path(args.out)
    rng = random.Random(args.seed)
    skus = make_catalog(rng)
    weights = [s["pull"] for s in skus]
    truth: list[str] = []

    sales = make_sales(rng, skus, weights, "SO-CA", 200, ["B2C", "B2B"], 20000, [82, 18])
    transfers = make_sales(rng, skus, weights, "TO-CA", 55, ["Amazon", "Walmart", "Local Transfer", "Transfer to USA Warehouse"], 11000, [30, 25, 30, 15])

    # 1. Sales orders (xlsx, a total row at the end, a date cell and a text month)
    write_xlsx(out / "Orders" / "sample_SalesOrders.xlsx", [("SalesOrderSKUdetail", with_total(order_rows(sales), 6))])
    write_xlsx(out / "Orders" / "sample_TransferOrders.xlsx", [("TransferOrderSKUdetail", with_total(order_rows(transfers), 6))])

    # 2. An old copy of the sales export: the first six months only (not to be added to the real one)
    first_half = [l for l in sales if l["month"] < "2026-03"]
    write_xlsx(out / "Orders" / "Old" / "sample_SalesOrders_old copy.xlsx", [("SalesOrderSKUdetail", order_rows(first_half))])

    # 3. The web store orders: a French CSV, ';' separated, Windows encoding (a channel the exports lack)
    web = []
    n = 70000
    for month in MONTHS[6:9]:  # 2026-03 .. 2026-05
        for _ in range(round(310 * SEASON[month.month])):
            n += 1
            day = rng.choice(month_days(month))
            for _ in range(min(5, 1 + int(rng.expovariate(1.6)))):
                s = pick(rng, skus, weights)
                web.append((f"WEB-{n}", day, s["code"], rng.choice([1, 1, 1, 2, 3]), rng.choice(["Particulier", "Particulier", "Entreprise"]), rng.choice(["QC", "ON", "NB", "NS"])))
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";", lineterminator="\r\n")
    writer.writerow(["Numéro de commande", "Date de commande", "Référence", "Quantité", "Type de client", "Province"])
    writer.writerows((a, d.isoformat(), c, q, t, p) for a, d, c, q, t, p in web)
    (out / "Orders").mkdir(parents=True, exist_ok=True)
    (out / "Orders" / "sample_Commandes_Web_2026.csv").write_bytes(buffer.getvalue().encode("cp1252"))

    # 4. Inventory snapshot (.xls in XML 2003, like the real one): the variants "-LN" are the same product
    on_hand = {s["code"]: max(0, int(rng.gauss(260, 220) * (1 + s["pull"] * 8))) for s in skus}
    inv = [["Name", "Display Name", "UPC Code", "MPN", "Qty On Hand", "Width (In)", "Depth (In)", "Height (In)", "Weight (lb)", "Master Carton Quantity", "Master Carton per Pallet"]]
    for s in skus:
        inv.append([s["item"], s["name"], s["upc"], s["code"], on_hand[s["code"]], s["w"], s["l"], s["h"], s["weight"], s["case_units"], s["per_pallet"]])
    variants = rng.sample(skus, 24)
    for s in variants:  # lot-tracked duplicate rows with a "-LN" suffix
        extra = rng.randint(1, 40)
        inv.append([s["item"] + "-LN", s["name"], s["upc"] + "-LN", s["code"], extra, s["w"], s["l"], s["h"], s["weight"], s["case_units"], s["per_pallet"]])
    write_xls_xml(out / "Inventory" / "sample_Inventory_Snapshot.xls", "InventorySKUdetail", inv)
    snapshot_units = sum(r[4] for r in inv[1:])

    # 5. SKU master (xlsx): categories, case and pallet data; some weights are blank on purpose
    master = [["SKU", "Description", "Category", "UPC", "Units per case", "Cases per pallet", "Case L (in)", "Case W (in)", "Case H (in)", "Unit weight (lb)", "Case weight (lb)"]]
    blank = set(rng.sample(range(len(skus)), 25))
    for i, s in enumerate(skus):
        master.append([s["code"], s["name"], s["category"], s["upc"], s["case_units"], s["per_pallet"], s["case_l"], s["case_w"], s["case_h"], None if i in blank else s["weight"], None if i in blank else s["case_weight"]])
    write_xlsx(out / "Inventory" / "sample_SKU_Master.xlsx", [("SKU", master)])

    # 6. Purchase orders (inbound) and a receiving log (tab separated)
    pos = []
    number = 5800
    for month in MONTHS:
        for _ in range(round(30 * SEASON[month.month] * (len(month_days(month)) / 21))):
            number += 1
            day = rng.choice(month_days(month))
            for _ in range(rng.randint(2, 10)):
                s = pick(rng, skus, weights)
                pos.append({"doc": f"PO-CA-{number}", "date": day, "month": day.strftime("%Y-%m"), "sku": s, "qty": s["case_units"] * rng.randint(2, 20), "channel": rng.choice(["Retail", "Wholesale", "Retail"])})
    po_rows = [["Document Number", "Month of Date", "Item", "Display Name", "UPC Code", "Quantity", "Master Carton Quantity", "Master Carton Per Pallet", "Sales Channels"]]
    po_rows += [[p["doc"], p["month"], p["sku"]["item"], p["sku"]["name"], p["sku"]["upc"], p["qty"], p["sku"]["case_units"], p["sku"]["per_pallet"], p["channel"]] for p in pos]
    write_xlsx(out / "Purchasing" / "sample_PurchaseOrders.xlsx", [("POdetail", po_rows)])
    receiving = []
    for p in pos:
        if rng.random() < 0.45:
            cases = p["qty"] // p["sku"]["case_units"]
            receiving.append((p["date"] + dt.timedelta(days=rng.randint(3, 20)), f"ASN-{rng.randint(100000, 999999)}", rng.choice(["Kestrel Supply", "Halden Foods", "Orbis Trading", "Ridge Imports"]), p["sku"]["code"], cases, max(1, math.ceil(cases / p["sku"]["per_pallet"])), rng.randint(1, 6)))
    receiving = [r for r in receiving if r[0] <= PARTIAL_UNTIL]
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter="\t", lineterminator="\n")
    writer.writerow(["Date", "ASN", "Supplier", "SKU", "Cases", "Pallets", "Dock door"])
    writer.writerows((d.isoformat(), *rest) for d, *rest in sorted(receiving))
    (out / "Purchasing").mkdir(parents=True, exist_ok=True)
    (out / "Purchasing" / "sample_Receiving_Log.tsv").write_text(buffer.getvalue(), encoding="utf-8")

    # 7. An RFQ form and a picking-profile workbook in the layout of the Eclipse sample, plus a PDF
    by_cat = Counter()
    for line in sales:
        by_cat[line["sku"]["category"]] += line["qty"]
    write_xlsx(
        out / "RFQ" / "sample_RFQ_Level1.xlsx",
        [
            ("Lvl1", [
                ["Item", "RFQ Level 1", "Details", "Comments"],
                [1, "End-User Information", "Details", "Comments"],
                [2, "Company Name", "Northwind Demo Co (fake)", None],
                [3, "Industry", "Home and garden retail", None],
                [4, "Site Location", "Laval, QC, Canada", "Existing DC, 120,000 sq ft"],
                [5, "Active SKUs today", 3000, "The client's own estimate"],
                [6, "Peak orders per day", 2500, "Black Friday week"],
                [7, "Annual growth", "8%", "For 5 years"],
                [8, "Order channels", "B2B, B2C, Transfers, Web store", None],
                [9, "Shifts", "2 shifts, 5 days", None],
                [10, "Pallet positions wanted", 6000, "Including 15% reserve"],
            ]),
            ("Additional Notes", [
                ["Day", "Avg Replenishment (units)", "Avg New Orders (units)"],
                ["Monday", 7000, 4200], ["Wednesday", 3500, 4900], ["Friday", 4200, 8400],
                ["Totals", 14700, 17500],
                ["The overall average number of units per week is estimated by the client; compare it with the order history."],
            ]),
        ],
    )
    families = {"Hanging": ["Garden", "Home"], "Shelves": ["Hand tools", "Safety"], "Boxes": ["Electronics", "Automotive"]}
    sheets = []
    for sheet, cats in families.items():
        units = Counter()
        for line in sales:
            if line["sku"]["category"] in cats:
                units[line["sku"]["code"]] += line["qty"]
        rows = [["SKU", "Quantity", f"{round(100 * sum(units.values()) / sum(by_cat.values()), 1)}% of total picking", "Summary", None]]
        for i, (code, qty) in enumerate(units.most_common()):
            rows.append([code, qty, None, "SKU's" if i == 0 else ("Units" if i == 1 else None), None])
        rows[1][4], rows[2][4] = len(units), sum(units.values())
        sheets.append((sheet, rows))
    write_xlsx(out / "RFQ" / "sample_Picking_Families.xlsx", sheets)

    write_pdf(
        out / "RFQ" / "sample_RFQ_Summary.pdf",
        "Northwind Demo Co - Request for quotation (FAKE DOCUMENT FOR TESTS)",
        [
            "1. Scope", "The client wants a new automated storage and picking system for its Laval distribution centre.",
            "The system must be live by 2027-09-01 and designed for five years of growth at 8% per year.", "",
            "2. Volumes stated by the client (to be checked against the order history)",
            "Active SKUs: about 3,000.", "Peak day: 2,500 orders.", "Average week: 17,500 units shipped.",
            "Pallet positions wanted: 6,000 including a 15% reserve.", "",
            "3. Channels", "B2C parcel orders, B2B pallet and case orders, transfers to Amazon, Walmart and a US warehouse,",
            "and a web store opened in March 2026 whose orders are in a separate export (Commandes Web).", "",
            "4. Constraints", "Ceiling height 32 ft. Two shifts, five days per week.", "Hazardous goods: none. Temperature: ambient.",
        ],
    )

    # --- the ground truth ---------------------------------------------------------------------------
    def block(title, lines_):
        docs = {l["doc"] for l in lines_}
        units = sum(l["qty"] for l in lines_)
        truth.append(f"## {title}\n- lines: {len(lines_):,}\n- orders (distinct document numbers): {len(docs):,}\n- units: {units:,}")
        return docs, units

    truth.insert(0, "# Ground truth of the fake sample set\n\nEvery figure below is computed from the generated files. A report is right when its figures can be found here.\n")
    docs, units = block("sample_SalesOrders.xlsx (Orders/)", sales)
    truth.append("- the last row \"Overall Total\" is a total row: it must not be counted")
    for channel in ("B2B", "B2C"):
        part = [l for l in sales if l["channel"] == channel]
        truth.append(f"- {channel}: {len({l['doc'] for l in part}):,} orders, {sum(l['qty'] for l in part):,} units")
    truth.append("- per month (orders, units); the last month is PARTIAL (data stops on " + PARTIAL_UNTIL.isoformat() + "):")
    for month, (o, q) in monthly(sales).items():
        truth.append(f"  - {month}: {o:,} orders, {q:,} units")
    by_week = defaultdict(lambda: [set(), 0])
    for l in sales:
        w = iso_week(l["date"])
        by_week[w][0].add(l["doc"])
        by_week[w][1] += l["qty"]
    full_weeks = [w for w in sorted(by_week) if w < iso_week(PARTIAL_UNTIL)]
    peak = max(full_weeks, key=lambda w: by_week[w][1])
    truth.append(f"- complete weeks: {len(full_weeks)}; average {sum(by_week[w][1] for w in full_weeks) / len(full_weeks):,.0f} units and {sum(len(by_week[w][0]) for w in full_weeks) / len(full_weeks):,.0f} orders per week; peak week {peak} with {by_week[peak][1]:,} units and {len(by_week[peak][0]):,} orders")
    day_orders = defaultdict(set)
    for l in sales:
        day_orders[l["date"]].add(l["doc"])
    best = max(day_orders, key=lambda d: len(day_orders[d]))
    truth.append(f"- peak day: {best.isoformat()} with {len(day_orders[best]):,} orders (the RFQ says 2,500)")
    units_by_sku = Counter()
    for l in sales:
        units_by_sku[l["sku"]["code"]] += l["qty"]
    top, _ = abc(units_by_sku)
    truth.append(f"- SKUs with sales: {len(units_by_sku):,} (the RFQ says about 3,000); {top:,} SKUs make 80% of the units (class A)")
    lines_per_order = len(sales) / len(docs)
    truth.append(f"- lines per order: {lines_per_order:.2f}; units per order: {units / len(docs):.1f}")
    truth.append("- units by category: " + ", ".join(f"{c} {n:,}" for c, n in by_cat.most_common()))

    block("sample_TransferOrders.xlsx (Orders/)", transfers)
    for channel in ("Amazon", "Walmart", "Local Transfer", "Transfer to USA Warehouse"):
        part = [l for l in transfers if l["channel"] == channel]
        truth.append(f"- {channel}: {len({l['doc'] for l in part}):,} orders, {sum(l['qty'] for l in part):,} units")
    block("sample_SalesOrders_old copy.xlsx (Orders/Old/): an OLD COPY, the months before 2026-03 only", first_half)
    truth.append("- do not add it to sample_SalesOrders.xlsx: it is a subset of it")

    truth.append(f"## sample_Commandes_Web_2026.csv (Orders/): a web store, French headers, ';' separated\n- lines: {len(web):,}\n- orders: {len({w[0] for w in web}):,}\n- units: {sum(w[3] for w in web):,}\n- period: 2026-03 to 2026-05; these orders are NOT in the sales export")
    for kind in ("Particulier", "Entreprise"):
        part = [w for w in web if w[4] == kind]
        truth.append(f"- {kind}: {len({w[0] for w in part}):,} orders, {sum(w[3] for w in part):,} units")

    truth.append(f"## sample_Inventory_Snapshot.xls (Inventory/)\n- rows: {len(inv) - 1:,} ({len(skus)} products plus {len(variants)} lot-tracked duplicates named '...-LN')\n- distinct products once the '-LN' variants are merged: {len(skus):,}\n- units on hand: {snapshot_units:,}")
    outbound = [l for l in [*sales, *transfers] if l["date"] <= PARTIAL_UNTIL]
    weekly = sum(l["qty"] for l in outbound if l["month"] <= "2026-07") / (len([m for m in MONTHS[:11]]) * 52 / 12)
    truth.append(f"- weekly outbound, sales plus transfers over the 11 full months: about {weekly:,.0f} units; weeks of inventory about {snapshot_units / weekly:.1f}")
    truth.append(f"## sample_SKU_Master.xlsx (Inventory/)\n- SKUs: {len(skus):,}\n- weights missing on purpose: {len(blank)} SKUs\n- categories: " + ", ".join(f"{c} {n}" for c, n in Counter(s['category'] for s in skus).most_common()))
    block("sample_PurchaseOrders.xlsx (Purchasing/)", pos)
    truth.append("- per month (orders, units):")
    for month, (o, q) in monthly(pos).items():
        truth.append(f"  - {month}: {o:,} orders, {q:,} units")
    truth.append(f"## sample_Receiving_Log.tsv (Purchasing/), tab separated\n- receipts: {len(receiving):,}\n- cases: {sum(r[4] for r in receiving):,}\n- pallets: {sum(r[5] for r in receiving):,}")
    truth.append("## RFQ (RFQ/)\n- sample_RFQ_Level1.xlsx and sample_RFQ_Summary.pdf state: 3,000 active SKUs, peak 2,500 orders/day, 17,500 units per week, 8% growth, 6,000 pallet positions\n- the order history does not support the first three: a good report says so\n- sample_Picking_Families.xlsx: units by product family (Hanging, Shelves, Boxes), each sheet with a summary column")
    (out / "sample_GROUND_TRUTH.md").write_text("\n".join(truth) + "\n", encoding="utf-8")

    selected = [
        "Orders/sample_SalesOrders.xlsx",
        "Orders/sample_TransferOrders.xlsx",
        "Inventory/sample_Inventory_Snapshot.xls",
        "Inventory/sample_SKU_Master.xlsx",
        "RFQ/sample_RFQ_Summary.pdf",
    ]
    (out / "sample.json").write_text(
        json.dumps(
            {
                "number": "D-FAKE",
                "name": "Northwind Demo DC - fake data",
                "account": "Northwind Demo Co",
                "pipeline": "Storage Solutions",
                "stage": "Data collection",
                "label": "SAMPLE · Fake data (generated)",
                "selected": selected,
            },
            indent=1,
        ),
        encoding="utf-8",
    )
    print(f"{out}: {sum(1 for p in out.rglob('*') if p.is_file())} files")


if __name__ == "__main__":
    main()
