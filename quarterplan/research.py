"""Summarise the published pairs without running a solver or using private plans."""

import csv
import math
import re
from collections import defaultdict
from itertools import groupby
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1] / "experiments"
FILES = {
    "orders": "holdout.csv",
    "model": "formulation.csv",
    "floors": "sensitivity.csv",
    "pilot": "numerical-pilot.csv",
    "windows": "lookahead.csv",
    "stock": "stock.csv",
}
POLICIES = ("greedy", "single", "rolling", "guarded", "protected")
FLOORS = (60, 65, 70, 75, 85, 90, 95)
METHODS = ("guarded", "protected")
CHECK_FILE = "integer-checks.csv"
CHECK_FIELDS = (
    "id",
    "seed",
    "input_hash",
    "target",
    "status",
    "better_profit",
    "better_plan",
    "seconds",
    "budget_s",
    "ortools",
)


def _unique(rows, key):
    values = {r[key] for r in rows}
    if len(values) != 1:
        raise ValueError(f"Unmatched {key}")
    return values.pop()


def paired(rows, keys, field):
    seen = set()
    for tag, items in groupby(rows, key=lambda r: r["id"]):
        batch = list(items)
        selected = {r[field]: r for r in batch}
        if tag in seen or len(selected) != len(batch) or set(selected) != set(keys):
            raise ValueError(f"Incomplete or duplicate pair {tag}")
        seen.add(tag)
        _unique(batch, "seed")
        yield tag, batch, selected


def outcome(r):
    if r["status"] == "unproven":
        return None
    gap = int(r["gap"])
    if gap < 0 or r["status"] != ("shortfall" if gap else "feasible"):
        raise ValueError(f"Inconsistent gap {r['id']}")
    return {"gap": gap, "profit": int(r["profit"])}


def orders(rows):
    grouped = defaultdict(list)
    for tag, batch, selected in paired(rows, POLICIES, "policy"):
        case = _unique(batch, "case")
        regime = _unique(batch, "regime")
        paths = {k: [int(x) for x in _unique(batch, k).split("|")] for k in ("spot", "credit")}
        if case not in ("factory", "peak") or regime not in ("regular", "slump"):
            raise ValueError(f"Unknown environment {tag}")
        if any(len(a) != (6 if case == "factory" else 4) for a in paths.values()):
            raise ValueError(f"Unexpected path length {tag}")
        results = {key: outcome(r) for key, r in selected.items()}
        grouped[case, regime].append(
            {"id": tag, "seed": int(batch[0]["seed"]), **paths, "results": results}
        )

    def summary(data, key):
        available = [x["results"][key] for x in data if x["results"][key] is not None]
        return {
            "gaps": sum(r["gap"] > 0 for r in available),
            "unproven": len(data) - len(available),
        }

    return [
        {
            "case": case,
            "regime": regime,
            "paths": data,
            "stats": {k: summary(data, k) for k in POLICIES},
        }
        for (case, regime), data in grouped.items()
    ]


def _funded(result):
    return result is not None and not result["gap"]


def profit_differences(pairs):
    diffs = []
    for a, b in pairs:
        if _funded(a) and _funded(b):
            diffs.append(a["profit"] - b["profit"])
    return {
        "count": len(diffs),
        "median": median(diffs) if diffs else None,
        "wins": sum(x > 0 for x in diffs),
        "ties": diffs.count(0),
    }


def matched_profits(paths, policy, reference):
    return profit_differences((p["results"][policy], p["results"][reference]) for p in paths)


def order_report(rows):
    groups = orders(rows)
    for group in groups:
        for policy in POLICIES:
            group["stats"][policy]["relative"] = {
                ref: matched_profits(group["paths"], policy, ref)
                for ref in ("guarded", "rolling", "protected", "single")
            }
    return groups


def _contrast(paths, inputs, h, ref):
    """Pick the first difference in funding, not the most striking result."""
    only = other = neither = 0
    first = None
    for path, source in zip(paths, inputs, strict=True):
        a, b = path[h], path[ref]
        if a is None or b is None:
            continue
        ok, ref_ok = not a["gap"], not b["gap"]
        only += ok and not ref_ok
        other += ref_ok and not ok
        neither += not ok and not ref_ok
        if ok != ref_ok and first is None:
            first = {k: source[k] for k in ("id", "spot", "credit")}
            first.update(selected=a, reference=b)
    return {"only": only, "other": other, "neither": neither, "example": first}


def windows(groups, rows, *, interactive=False):
    """Keep different window lengths on the same order path. 1 and 3 are existing controls."""
    expected = {p["id"]: p["seed"] for g in groups for p in g["paths"]}
    extra = {}
    for r in rows:
        tag = r["id"]
        key = tag, int(r["horizon"])
        if expected.get(tag) != int(r["seed"]) or key in extra:
            raise ValueError(f"Unexpected or duplicate window: {key}")
        extra[key] = outcome(r)
    output = []
    for group in groups:
        paths = []
        horizons = range(1, len(group["paths"][0]["spot"]) + 1)
        for path in group["paths"]:
            record = {1: path["results"]["single"], 3: path["results"]["rolling"]}
            for h in horizons:
                if h in (1, 3):
                    continue
                key = path["id"], h
                if key not in extra:
                    raise ValueError(f"Missing window: {key}")
                record[h] = extra.pop(key)
            paths.append(record)
        common = [p for p in paths if all(_funded(r) for r in p.values())]
        points = []
        for h in horizons:
            complete = [r[h] for r in paths if r[h] is not None]
            point = {
                "horizon": h,
                "gaps": sum(r["gap"] > 0 for r in complete),
                "unproven": len(paths) - len(complete),
            }
            comparisons = {}
            for ref in horizons if interactive else (3,):
                comparisons[ref] = {
                    "paired": profit_differences((p[h], p[ref]) for p in paths),
                    "common": profit_differences((p[h], p[ref]) for p in common),
                }
                if interactive:
                    comparisons[ref].update(_contrast(paths, group["paths"], h, ref))
            if interactive:
                point["vs"] = comparisons
            else:
                point.update(comparisons[3])
            points.append(point)
        output.append(
            {
                "case": group["case"],
                "regime": group["regime"],
                "count": len(paths),
                "common": len(common),
                "points": points,
            }
        )
    if extra:
        raise ValueError("Unrequested windows in study")
    return output


def sensitivity_report(holdout, rows, *, floors=FLOORS):
    """Join each sweep to the original path. Reject partial or mismatched experiments."""
    groups = orders(holdout)
    seeds = {}
    results = {}
    for group in groups:
        for p in group["paths"]:
            tag = p["id"]
            seeds[tag] = p["seed"]
            for method in METHODS:
                results[tag, 80, method] = p["results"][method]
                # At 100% both methods become ordinary rolling optimisation.
                results[tag, 100, method] = p["results"]["rolling"]
    if not seeds or len(set(seeds.values())) != len(seeds):
        raise ValueError("Empty study or duplicate path seeds")
    for r in rows:
        tag, level, method = r["id"], int(r["floor"]), r["policy"]
        if tag not in seeds or seeds[tag] != int(r["seed"]):
            raise ValueError(f"Unmatched path or seed {tag}")
        if level not in floors or method not in METHODS or (tag, level, method) in results:
            raise ValueError(f"Unexpected or duplicate observation {tag} {level} {method}")
        results[tag, level, method] = outcome(r)
    levels = sorted((*floors, 80, 100))
    if len(results) != len(seeds) * len(levels) * len(METHODS):
        raise ValueError("Incomplete sensitivity study")

    output = []
    for group in groups:
        tags = [p["id"] for p in group["paths"]]
        common = [
            t
            for t in tags
            if all(_funded(results[t, level, m]) for level in levels for m in METHODS)
        ]
        points = []
        for level in levels:
            ref = 80 if level != 80 else next((v for v in levels if v > 80), 100)
            point = {"floor": level, "reference": ref, "funding": {}}
            for m in METHODS:
                # Compare the same policy at two settings, separately from the profit benchmark.
                cases = [{v: results[t, v, m] for v in (level, ref)} for t in tags]
                switch = _contrast(cases, group["paths"], level, ref)
                switch["both"] = sum(_funded(r[level]) and _funded(r[ref]) for r in cases)
                point["funding"][m] = switch
                pairs = [(results[t, level, m], results[t, 80, "guarded"]) for t in tags]
                point[m] = {
                    "gaps": sum(a is not None and a["gap"] > 0 for a, _ in pairs),
                    "unproven": sum(a is None for a, _ in pairs),
                    "paired": profit_differences(pairs),
                    "common": profit_differences(
                        (results[t, level, m], results[t, 80, "guarded"]) for t in common
                    ),
                }
            points.append(point)
        output.append(
            {
                "case": group["case"],
                "regime": group["regime"],
                "count": len(tags),
                "common": len(common),
                "points": points,
            }
        )
    return output


def join_checks(rows, checks):
    """Match every integer challenge to exactly one completed pair and its incumbent."""
    version = _unique(checks, "ortools")
    limit = float(_unique(checks, "budget_s"))
    if not version or not math.isfinite(limit) or limit <= 0:
        raise ValueError("Invalid independent verification settings")
    paired_rows = paired(rows, ("base", "prefix"), "form")
    index = {}
    for (tag, batch, _), r in zip(paired_rows, checks, strict=True):
        if (
            r["id"] != tag
            or r["seed"] != batch[0]["seed"]
            or r["input_hash"] != _unique(batch, "input_hash")
        ):
            raise ValueError(f"Different input in independent check: {tag}")
        target = 1 + max(int(b["incumbent"]) for b in batch if b["incumbent"])
        if int(r["target"]) != target:
            raise ValueError(f"Check must challenge the strongest profit plus one: {tag}")
        status = r["status"]
        if status not in ("excluded", "undecided", "better_feasible", "better_optimal"):
            raise ValueError(f"Unknown independent status: {tag}")
        if not math.isfinite(float(r["seconds"])) or float(r["seconds"]) < 0:
            raise ValueError(f"Invalid time for independent check: {tag}")
        improved = status.startswith("better_")
        if bool(r["better_plan"]) != improved or bool(r["better_profit"]) != improved:
            raise ValueError(f"Missing or unexpected improved plan: {tag}")
        value = int(r["better_profit"]) if improved else None
        if value is not None and value < target:
            raise ValueError(f"Improved plan below cutoff: {tag}")
        index[tag] = {"status": status, "target": target, "value": value}
    return index


def model_report(rows, checks=None):
    groups = defaultdict(list)
    cross = join_checks(rows, checks) if checks is not None else None
    verifier = (
        None
        if checks is None
        else {"version": _unique(checks, "ortools"), "seconds": float(_unique(checks, "budget_s"))}
    )
    budget = float(_unique(rows, "budget_s"))
    version = _unique(rows, "highs")
    tolerance = float(_unique(rows, "mip_feasibility_tolerance"))
    if not 0 < tolerance < 1:
        raise ValueError("Invalid feasibility tolerance")
    for tag, batch, selected in paired(rows, ("base", "prefix"), "form"):
        _unique(batch, "input_hash")
        size = (int(_unique(batch, "sku")), int(_unique(batch, "periods")))
        case = {"id": tag, "seed": int(batch[0]["seed"])}
        for k, r in selected.items():
            if r["status"] not in ("kOptimal", "kTimeLimit"):
                raise ValueError(f"Unexpected solver status {tag}")
            optimum = r["status"] == "kOptimal"
            value = int(r["incumbent"]) if r["incumbent"] else None
            bound = float(r["dual_upper"]) if r["dual_upper"] else None
            upper = float(r["lp_upper"])
            if optimum and (value is None or bound is None or abs(value - bound) > 0.001):
                raise ValueError(f"Inconsistent optimality certificate {tag}")
            if value is not None and (
                value > upper + 0.001 or bound is not None and value > bound + 0.001
            ):
                raise ValueError(f"Incumbent outside bounds {tag}")
            case[k] = {
                "seconds": float(r["seconds"]),
                "optimal": optimum,
                "upper": upper,
                "value": value,
                "bound": bound,
                "nodes": int(r["nodes"]),
            }
        a, b = case["base"], case["prefix"]
        if b["upper"] > a["upper"] + 0.001 or a["upper"] <= 0:
            raise ValueError(f"Unexpected upper bounds {tag}")
        case["conflict"] = any(
            x["value"] is not None and y["bound"] is not None and x["value"] > y["bound"] + 0.001
            for x, y in ((a, b), (b, a))
        )
        if cross is not None:
            case["check"] = cross[tag]
        case["comparable"] = (
            not case["conflict"]
            and a["optimal"]
            and b["optimal"]
            and a["value"] == b["value"]
            and (cross is None or cross[tag]["value"] is None)
        )
        case["reduction"] = 1 - b["upper"] / a["upper"]
        groups[size].append(case)
    output = []
    for (sku, periods), pairs in sorted(groups.items()):
        solved = [r for r in pairs if r["comparable"]]
        smaller = [r for r in solved if r["prefix"]["nodes"] < r["base"]["nodes"]]
        summary = {
            k: {
                "seconds": median(r[k]["seconds"] for r in solved) if solved else None,
                "median_nodes": median(r[k]["nodes"] for r in solved) if solved else None,
                "solved": sum(r[k]["optimal"] for r in pairs),
                "upper": median(r[k]["upper"] for r in pairs),
            }
            for k in ("base", "prefix")
        }
        output.append(
            {
                "sku": sku,
                "periods": periods,
                "pairs": pairs,
                "budget": budget,
                "version": version,
                "tolerance": tolerance,
                "verifier": verifier,
                "conflicts": [r["id"] for r in pairs if r["conflict"]],
                "checks": None
                if cross is None
                else {
                    "excluded": sum(r["check"]["status"] == "excluded" for r in pairs),
                    "undecided": sum(r["check"]["status"] == "undecided" for r in pairs),
                    "better": [r["id"] for r in pairs if r["check"]["value"] is not None],
                },
                "both": len(solved),
                "reduction": median(r["reduction"] for r in pairs),
                "faster": sum(r["prefix"]["seconds"] < r["base"]["seconds"] for r in solved),
                "fewer_nodes": len(smaller),
                "slower_with_fewer": sum(
                    r["prefix"]["seconds"] > r["base"]["seconds"] for r in smaller
                ),
                **summary,
            }
        )
    return output


def report(name, root=ROOT):
    with (root / FILES[name]).open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    if name == "stock":
        from .stock import stock_report

        return stock_report(rows)
    if name in ("floors", "windows"):
        with (root / FILES["orders"]).open(encoding="utf-8", newline="") as stream:
            if name == "windows":
                return windows(orders(csv.DictReader(stream)), rows, interactive=True)
            return sensitivity_report(csv.DictReader(stream), rows)
    if name == "orders":
        return order_report(rows)
    checks = None
    if name == "model":
        with (root / CHECK_FILE).open(encoding="utf-8", newline="") as stream:
            checks = list(csv.DictReader(stream))
    groups = model_report(rows, checks)
    for group in groups:
        for pair in group["pairs"]:
            if pair["conflict"]:
                if not re.fullmatch(r"F[1-4][1-8]-[0-9]{3,4}", pair["id"]):
                    raise ValueError("Invalid factory id")
                path = root / "witnesses" / (pair["id"].lower() + ".csv")
                pair["witness"] = path.read_text(encoding="utf-8")
    return groups
