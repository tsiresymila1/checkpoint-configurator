"""The fake sample set (scripts/make_sample_data.py): every file is readable by the analysis and holds what
its ground truth says."""

import importlib.util
import re
import sys
from pathlib import Path

from backend.features.data_analysis import samples
from backend.features.data_analysis.documents import read_pdf
from backend.features.data_analysis.tables import read_tables

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "make_sample_data.py"


def generate(folder: Path) -> Path:
    spec = importlib.util.spec_from_file_location("make_sample_data", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    out = folder / "sample_demo"
    argv, sys.argv = sys.argv, ["make_sample_data", "--out", str(out)]
    try:
        module.main()
    finally:
        sys.argv = argv
    return out


def test_the_fake_sample_set_is_listed_and_every_file_reads_as_its_ground_truth_says(tmp_path):
    out = generate(tmp_path)
    truth = (out / "sample_GROUND_TRUTH.md").read_text(encoding="utf-8")

    def lines_of(section: str) -> int:
        block = truth.split(f"## {section}", 1)[1].split("\n## ", 1)[0]
        return int(re.search(r"(?:lines|rows|receipts): ([\d,]+)", block).group(1).replace(",", ""))

    expected = {
        "Orders/sample_SalesOrders.xlsx": lines_of("sample_SalesOrders.xlsx"),
        "Orders/sample_TransferOrders.xlsx": lines_of("sample_TransferOrders.xlsx"),
        "Orders/Old/sample_SalesOrders_old copy.xlsx": lines_of("sample_SalesOrders_old copy.xlsx"),
        "Orders/sample_Commandes_Web_2026.csv": lines_of("sample_Commandes_Web_2026.csv"),
        "Inventory/sample_Inventory_Snapshot.xls": lines_of("sample_Inventory_Snapshot.xls"),
        "Purchasing/sample_PurchaseOrders.xlsx": lines_of("sample_PurchaseOrders.xlsx"),
        "Purchasing/sample_Receiving_Log.tsv": lines_of("sample_Receiving_Log.tsv"),
    }
    for relative, count in expected.items():
        path = out / relative
        assert path.name.startswith("sample_")
        tables = read_tables(path.name, path.read_bytes())
        assert len(tables) == 1 and len(tables[0].rows) == count, relative
    # A total row ends the exports, as in the real ones: it is left out, not counted.
    sales = read_tables("x.xlsx", (out / "Orders/sample_SalesOrders.xlsx").read_bytes())[0]
    assert sales.notes == ["1 total row(s) at the end were left out."]
    # The French CSV keeps its accents (Windows encoding) and its ';' separator.
    web = read_tables("x.csv", (out / "Orders/sample_Commandes_Web_2026.csv").read_bytes())[0]
    assert web.header[:3] == ["Numéro de commande", "Date de commande", "Référence"]
    assert "3,000" in " ".join(read_pdf("x.pdf", (out / "RFQ/sample_RFQ_Summary.pdf").read_bytes()).pages)

    # The set is where the server looks for them (<data dir>/samples/<set>) and is preselected as said.
    (tmp_path / "samples").mkdir()
    out.rename(tmp_path / "samples" / "sample_demo")
    listed = samples.listing(type("Settings", (), {"data_dir": tmp_path})())
    assert [s["id"] for s in listed] == ["sample_demo"]
    assert listed[0]["deal"]["number"] == "D-FAKE"
    names = {f["name"] for f in listed[0]["files"]}
    assert len(names) == 11 and all(name.startswith("sample_") for name in names)
    assert {f["name"] for f in listed[0]["files"] if f["selected"]} == {
        "sample_SalesOrders.xlsx",
        "sample_TransferOrders.xlsx",
        "sample_Inventory_Snapshot.xls",
        "sample_SKU_Master.xlsx",
        "sample_RFQ_Summary.pdf",
    }
