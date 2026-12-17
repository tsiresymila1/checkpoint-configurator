"""Compare candidate formulas with recorded Omnione UI/export observations."""

import json
import math
from pathlib import Path


def main():
    root = Path(__file__).resolve().parent
    observations = json.loads((root / "formula-observations.json").read_text(encoding="utf-8"))
    checks = 0

    def equal(actual, expected, label):
        nonlocal checks
        if not math.isclose(actual, expected, rel_tol=1e-12, abs_tol=1e-9):
            raise AssertionError(f"{label}: calculated {actual}, observed {expected}")
        checks += 1

    # JS Math.round for the positive values used in these observations.
    def rounded(value):
        return math.floor(value + 0.5)

    for row in observations["grid"]:
        spans = math.floor(row["length"] / row["spacing_x"])
        equal(spans + 1, row["lines_x"], "grid lines")
        equal((spans + 1) * row["lines_y"], row["posts"], "posts")
        equal(rounded(row["length"] / spans * 10) / 10, row["actual_x_displayed"], "actual spacing")
        equal(row["length"] * row["width"], row["area"], "floor area")
        equal(row["area"] * row["height"], row["volume"], "volume")

    for row in observations["operations"]:
        daily_in = sum(pph * hours for pph, hours in zip(row["in"], row["hours"], strict=True))
        equal(daily_in, row["daily_in"], "daily inbound")
        equal(max(row["in"] + row["out"]), row["peak"], "peak PPH")
        equal(sum(row["hours"]) * row["days"], row["weekly_hours"], "weekly hours")
        equal(math.ceil(daily_in / row["per_truck"]), row["trucks"], "road trucks")

    for row in observations["fleet"]:
        pph = rounded(3600 / row["cycle"])
        fleet = math.ceil(row["peak"] / pph)
        equal(pph, row["pph"], "truck PPH")
        equal(fleet, row["fleet"], "fleet")
        equal(rounded(100 * row["peak"] / (fleet * pph)), row["utilization"], "utilization")

    for row in observations["budget"]:
        storage = row["positions"] * row["storage_rate"]
        mhe = row["fleet"] * row["truck_rate"]
        shell = row["area"] * row["shell_rate"]
        subtotal = storage + mhe + shell
        equal(storage, row["storage"], "storage cost")
        equal(mhe, row["mhe"], "MHE cost")
        equal(shell, row["shell"], "shell cost")
        equal(subtotal, row["subtotal"], "subtotal")
        equal(subtotal * (1 + (row["install_pct"] + row["freight_pct"] + row["contingency_pct"]) / 100), row["total"], "total")

    for row in observations["levels_candidate_only"]:
        candidate = math.floor((row["building_ft"] * 12 - 24) / (row["product_in"] + 12))
        equal(candidate, row["observed_max"], "candidate max levels")

    reference = json.loads((root / "reference-internal.json").read_text(encoding="utf-8"))
    c = reference["calc"]
    layout = c["storageLayout"]
    equal(2 * layout["bayDepth"] + layout["aisleW"], layout["aislePitch"], "aisle pitch R0")
    equal(sum(p["bayCapacityPositions"] for p in layout["positions"]), 2003, "physical capacity R0")
    equal(sum(p["allocatedPositions"] for p in layout["positions"]), c["totalPallets"], "allocated positions R0")
    for p in layout["positions"]:
        equal(p["palletsPerBeam"] * p["levels"] * p["depthMultiplier"], p["bayCapacityPositions"], "bay capacity R0")
    equal(100 * c["blockedBays"] / (c["blockedBays"] + c["totalRackBays"]), c["blockedPct"], "blocked percentage R0")
    equal(c["totalCapex"] / c["totalPallets"], c["costPerPallet"], "cost per pallet R0")
    equal(c["totalCapex"] / c["sqft"], c["costPerSqft"], "cost per sqft R0")
    print(f"PASS: {checks} comparisons against recorded observations. Level formula remains a candidate; placement logic is unverified.")


if __name__ == "__main__":
    main()
