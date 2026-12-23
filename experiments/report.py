"""Validate and summarise published CSVs without rerunning the optimisation study.

Example: python -m experiments.report --study windows --json
"""

import argparse
import csv
import hashlib
import json
from itertools import groupby
from math import isfinite
from pathlib import Path
from statistics import median

from experiments import attribution, counterexample, formulation, holdout, lookahead, sensitivity
from quarterplan.research import (
    CHECK_FIELDS,
    CHECK_FILE,
    POLICIES,
    ROOT,
    model_report,
    order_report,
    sensitivity_report,
    windows,
)
from quarterplan.schema import Action

STUDIES = ("orders", "floors", "windows", "review", "model", "pilot")


def read_rows(path, fields):
    with path.open(encoding="utf-8", newline="") as handle:
        rows = csv.DictReader(handle)
        if tuple(rows.fieldnames or ()) != tuple(fields):
            raise ValueError(f"Unexpected columns: {path.name}")
        data = list(rows)
    if any(None in row or None in row.values() for row in data):
        raise ValueError(f"Malformed row in {path.name}")
    return data


def markets(rows, design):
    groups = order_report(rows)
    expected = {tag: (case, regime, seed) for tag, case, regime, seed in design}
    if len(rows) != len(expected) * len(POLICIES):
        raise ValueError("Wrong number of paired policy results")
    for group in groups:
        for path in group["paths"]:
            tag = path["id"]
            spec = group["case"], group["regime"], path["seed"]
            if expected.get(tag) != spec:
                raise ValueError(f"Unexpected market: {tag}")
            shocks = holdout.make_request(*spec).shocks
            for kind in ("spot", "credit"):
                if path[kind] != [getattr(x, kind) for x in shocks]:
                    raise ValueError(f"Orders differ from the seed: {tag}")
    return groups


def reconstruction(groups, rows):
    """Only a positive effect strictly before first_gap counts as an earlier loss of flexibility."""
    expected = {p["id"]: p for g in groups for p in g["paths"]}
    traces = {}
    for tag, batch in groupby(rows, key=lambda r: r["id"]):
        block = list(batch)
        if tag in traces or tag not in expected or [r["policy"] for r in block] != list(POLICIES):
            raise ValueError(f"Unexpected review group: {tag}")
        bounds = set()
        traces[tag] = {}
        for method, row in zip(POLICIES, block):
            attribution.check_row(row, expected[tag], method)
            if row["status"] == "complete":
                bounds.add((int(row["min_gap"]), row["upper"]))
                traces[tag][method] = row
        if len(bounds) > 1:
            raise ValueError(f"Different starting bounds for the same market: {tag}")
    if traces.keys() != expected.keys():
        raise ValueError("Incomplete hindsight study")
    output = []
    for group in groups:
        tags = [p["id"] for p in group["paths"]]
        stats = {}
        for m in POLICIES:
            records = [traces[tag][m] for tag in tags if m in traces[tag]]
            failed = [r for r in records if int(r["gap"])]
            feasible = [int(r["upper"]) - int(r["profit"]) for r in records if not int(r["gap"])]
            early = [
                r
                for r in failed
                if any(int(x) > 0 for x in r["effects"].split("|")[: int(r["first_gap"]) - 1])
            ]
            stats[m] = {
                "unproven": len(tags) - len(records),
                "gaps": len(failed),
                "avoidable": sum(int(r["gap"]) > int(r["min_gap"]) for r in failed),
                "earlier": len(early),
                "first_example": early[0]["id"] if early else None,
                "feasible": len(feasible),
                "median_regret": median(feasible) if feasible else None,
            }
        output.append(
            {"case": group["case"], "regime": group["regime"], "count": len(tags), "stats": stats}
        )
    return output


def model(rows, count, witnesses=ROOT / "witnesses", *, pilot=False, checks=None):
    specs = list(formulation.design(count))
    tolerance = formulation.PILOT_TOL if pilot else formulation.MIP_TOL
    if pilot:
        specs = specs[: formulation.PILOT_PAIRS]
    if len(rows) != 2 * len(specs):
        raise ValueError("Incomplete formulation study")
    for i, (tag, n, t, seed, order) in enumerate(specs):
        scenario = formulation.instance(n, t, seed)
        fingerprint = hashlib.sha256(scenario.model_dump_json().encode()).hexdigest()[:16]
        for row, first in zip(rows[2 * i : 2 * i + 2], (order, not order)):
            expected = tag, seed, n, t, fingerprint, "prefix" if first else "base"
            observed = (
                row["id"],
                int(row["seed"]),
                int(row["sku"]),
                int(row["periods"]),
                row["input_hash"],
                row["form"],
            )
            if expected != observed:
                raise ValueError(f"Model inputs or solution order changed: {tag}")
            if float(row.get("mip_feasibility_tolerance", "nan")) != tolerance:
                raise ValueError(f"Different feasibility tolerance: {tag}")
            if any(
                not isfinite(float(row[key]))
                for key in ("seconds", "budget_s", "lp_upper", "dual_upper")
                if row[key]
            ):
                raise ValueError(f"Non-finite measurement: {tag}")
            if float(row["seconds"]) < 0 or float(row["budget_s"]) <= 0 or int(row["nodes"]) < 0:
                raise ValueError(f"Invalid timings or nodes: {tag}")
    results = model_report(rows, checks)
    if checks is not None:
        for r, (tag, n, t, seed, _) in zip(checks, specs, strict=True):
            if not r["better_plan"]:
                continue
            plan = [
                [Action.model_validate(a) for a in batch] for batch in json.loads(r["better_plan"])
            ]
            value, _ = counterexample.verify(plan, formulation.instance(n, t, seed))
            if value != int(r["better_profit"]):
                raise ValueError(f"Invalid independent witness: {tag}")
    for g in results:
        pairs = g.pop("pairs")
        for pair in pairs:
            if not pair["conflict"]:
                continue
            tag = pair["id"]
            path = witnesses / (tag.lower() + ".csv")
            if not path.is_file():
                raise ValueError(f"Conflicting bounds without a saved plan: {tag}")
            plan = counterexample.load(path, g["sku"], g["periods"])
            s = formulation.instance(g["sku"], g["periods"], pair["seed"])
            value, _ = counterexample.verify(plan, s)
            if value != max(
                pair[k]["value"] for k in ("base", "prefix") if pair[k]["value"] is not None
            ):
                raise ValueError(f"Conflicting bounds without a matching integer witness: {tag}")
        g["count"] = len(pairs)
        if not pilot:
            held_out = [p for p in pairs if int(p["id"].split("-")[1]) > formulation.SELECTION_REPS]
            g["held_out"] = {
                "count": len(held_out),
                "conflicts": [p["id"] for p in held_out if p["conflict"]],
                "equal_optima": sum(p["comparable"] for p in held_out),
                "excluded": sum(p["check"]["status"] == "excluded" for p in held_out)
                if checks is not None
                else None,
            }
        g["strictly_tighter"] = sum(
            p["base"]["upper"] - p["prefix"]["upper"] > 0.001 for p in pairs
        )
    return results


def report(root: Path = ROOT, *, study="all", reps=holdout.N, instances=400):
    chosen = STUDIES if study == "all" else (study,)
    if study not in (*STUDIES, "all") or not 1 <= reps <= holdout.N or not 1 <= instances <= 1000:
        raise ValueError("Unknown study or invalid sample size")
    data = {}
    if study not in ("model", "pilot"):
        rows = read_rows(root / "holdout.csv", holdout.FIELDS)
        groups = markets(rows, list(holdout.design(reps)))
        if "orders" in chosen:
            data["orders"] = [
                {
                    "case": g["case"],
                    "regime": g["regime"],
                    "count": len(g["paths"]),
                    "stats": g["stats"],
                }
                for g in groups
            ]
        if "floors" in chosen:
            data["floors"] = sensitivity_report(
                rows, read_rows(root / "sensitivity.csv", sensitivity.FIELDS)
            )
        if "windows" in chosen:
            data["windows"] = windows(groups, read_rows(root / "lookahead.csv", lookahead.FIELDS))
        if "review" in chosen:
            data["review"] = reconstruction(
                groups, read_rows(root / "attribution.csv", attribution.FIELDS)
            )
    if "model" in chosen:
        checks = (
            read_rows(root / CHECK_FILE, CHECK_FIELDS)
            if study == "all" or (root / CHECK_FILE).exists()
            else None
        )
        data["model"] = model(
            read_rows(root / "formulation.csv", formulation.FIELDS),
            instances,
            root / "witnesses",
            checks=checks,
        )
    if "pilot" in chosen:
        data["pilot"] = model(
            read_rows(root / "numerical-pilot.csv", formulation.FIELDS),
            formulation.PILOT_PAIRS,
            root / "witnesses",
            pilot=True,
        )
    return data


def display(report):
    for study, groups in report.items():
        print(f"[{study}]")
        for g in groups:
            if study in ("model", "pilot"):
                times = "/".join(
                    f"{g[k]['seconds']:.3f}" if g[k]["seconds"] is not None else "n/a"
                    for k in ("base", "prefix")
                )
                print(
                    f"{g['sku']}x{g['periods']} n={g['count']} optimal and equal={g['both']} "
                    f"median upper reduction={g['reduction']:.2%} "
                    f"median seconds={times} prefix faster={g['faster']}/{g['both']} "
                    f"fewer nodes={g['fewer_nodes']} (of those, slower={g['slower_with_fewer']}) "
                    f"conflicts={g['conflicts']}"
                )
                if "held_out" in g and g["held_out"]["count"]:
                    print("  after setting selection:", g["held_out"])
                if g["checks"]:
                    print("  independent integer checks:", g["checks"])
                continue
            label = f"{g['case']}.{g['regime']} n={g['count']}"
            if study == "orders":
                stats = g["stats"]
                r = stats["protected"]["relative"]["guarded"]
                print(
                    label,
                    "gap/unproven",
                    *(f"{m}={v['gaps']}/{v['unproven']}" for m, v in stats.items()),
                )
                print(
                    f"  protected minus guarded: paired n={r['count']} median={r['median']} wins={r['wins']}"
                )
            elif study == "review":
                print(label, "earlier effect / cash breaches (unproven)")
                print(
                    " ",
                    *(
                        f"{m}={v['earlier']}/{v['gaps']} ({v['unproven']})"
                        for m, v in g["stats"].items()
                    ),
                )
            elif study == "windows":
                print(
                    label,
                    f"common n={g['common']}; horizon: gaps / unproven, paired n, median vs Q3 window",
                )
                print(
                    " ",
                    *(
                        f"{p['horizon']}: {p['gaps']}/{p['unproven']}, {p['paired']['count']}, {p['paired']['median']}"
                        for p in g["points"]
                    ),
                    sep="  ",
                )
            else:
                print(label, f"common n={g['common']}; floor: gaps guarded/protected (unproven)")
                print(
                    " ",
                    *(
                        f"{p['floor']}: {p['guarded']['gaps']}/{p['protected']['gaps']} ({p['guarded']['unproven'] + p['protected']['unproven']})"
                        for p in g["points"]
                    ),
                    sep="  ",
                )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=ROOT, help="Folder containing the experiment CSVs")
    p.add_argument("--study", choices=(*STUDIES, "all"), default="all")
    p.add_argument("--reps", type=int, default=holdout.N, help="Paths per case and market regime")
    p.add_argument("--instances", type=int, default=400, help="Model pairs per size")
    p.add_argument("--json", action="store_true")
    args = p.parse_args()
    try:
        result = report(args.root, study=args.study, reps=args.reps, instances=args.instances)
    except (ValueError, OSError, KeyError, csv.Error) as e:
        p.error(str(e))
    if args.json:
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    else:
        display(result)


if __name__ == "__main__":
    main()
