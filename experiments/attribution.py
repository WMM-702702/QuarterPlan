"""Hindsight bounds for the same five policies and the same paths as holdout.csv.

The oracle sees realised orders; the policies never do. Each realised market gets
its own suffix cache, shared only across policies with identical starting states.
"""

import argparse
import csv
import json
import sys
from pathlib import Path
from time import monotonic

from experiments.holdout import OUT, POLICIES, N, design, make_request
from quarterplan.hindsight import Hindsight, decisions
from quarterplan.ledger import State
from quarterplan.optimizer import SolveError
from quarterplan.research import orders
from quarterplan.simulation import simulate

FIELDS = (
    "id",
    "seed",
    "policy",
    "status",
    "gap",
    "profit",
    "first_gap",
    "min_gap",
    "upper",
    "effects",
)


def reference(path=OUT):
    with path.open(newline="", encoding="utf-8") as data:
        return {p["id"]: p for g in orders(csv.DictReader(data)) for p in g["paths"]}


def experiment(spec, original, cache):
    tag, case, regime, seed = spec
    req = make_request(case, regime, seed)
    if original["seed"] != seed or any(
        [getattr(x, k) for x in req.shocks] != original[k] for k in ("spot", "credit")
    ):
        raise ValueError(f"Mismatched order path: {tag}")
    market = Hindsight(req.scenario, req.shocks)
    results = []
    for policy in POLICIES:
        expected = original["results"][policy]
        row = {"id": tag, "seed": seed, "policy": policy, "status": "unproven"}
        results.append(row)
        if expected is None:
            continue
        try:
            actual = simulate(req, policy, decision_cache=cache)
            trace = market.trace(decisions(actual))
            # The first suffix starts at the opening state and is common to all policies.
            bound = market.best(0, State.initial(req.scenario))
        except SolveError as error:
            print(tag, policy, error, file=sys.stderr, flush=True)
            continue
        if any(
            expected[k] != trace[k] or actual["summary"][k] != trace[k] for k in ("gap", "profit")
        ):
            raise ArithmeticError(f"Policy outcome differs from holdout: {tag} {policy}")
        row.update(
            status="complete",
            profit=trace["profit"],
            gap=trace["gap"],
            first_gap=trace["first_gap"] or 0,
            min_gap=bound.required_cash,
            upper=bound.forecast_profit if not bound.required_cash else "",
            effects="|".join(str(step["effect"]) for step in trace["steps"]),
        )
    return results


def check_row(row, source, expected_method):
    if (row["id"], int(row["seed"]), row["policy"]) != (
        source["id"],
        source["seed"],
        expected_method,
    ):
        raise ValueError("Unexpected order or policy")
    if row["status"] == "unproven":
        return
    if row["status"] != "complete":
        raise ValueError("Invalid hindsight status")
    observed = {key: int(row[key]) for key in ("gap", "profit")}
    if observed != source["results"][expected_method]:
        raise ValueError("Mismatched policy outcome")
    gap, required, first = observed["gap"], int(row["min_gap"]), int(row["first_gap"])
    impacts = list(map(int, row["effects"].split("|")))
    if len(impacts) != len(source["spot"]) or min(impacts) < 0:
        raise ValueError("Invalid decomposition")
    if not (0 <= required <= gap) or bool(gap) != bool(first) or not 0 <= first <= len(impacts):
        raise ValueError("Invalid cash bound or first breach")
    if bool(required) == (row["upper"] != ""):
        raise ValueError("Profit bound requires a feasible reference")
    total = gap - required if gap else int(row["upper"]) - observed["profit"]
    if sum(impacts) != total:
        raise ValueError("Decomposition does not reconcile")


def checkpoint(path, specs, sources):
    count = 0
    with path.open(encoding="utf-8", newline="") as f:
        stream = csv.DictReader(f)
        if tuple(stream.fieldnames or ()) != FIELDS:
            raise ValueError("Mismatched CSV header")
        for row in stream:
            index, method = divmod(count, len(POLICIES))
            if index >= len(specs):
                raise ValueError("Unexpected additional rows")
            check_row(row, sources[specs[index][0]], POLICIES[method])
            count += 1
    if count % len(POLICIES):
        raise ValueError("Incomplete set of policies")
    return count // len(POLICIES)


def generate(dest, reps, resume=False, source=OUT):
    if dest.exists() and not resume:
        raise FileExistsError("Choose a new --out or use --resume for the same study")
    if not 1 <= reps <= N:
        raise ValueError("Choose 1 to 600 paths per group")
    specs = list(design(reps))
    sources = reference(source)
    for tag, _, _, seed in specs:
        if tag not in sources or sources[tag]["seed"] != seed:
            raise ValueError(f"Missing or mismatched holdout path: {tag}")
    first = checkpoint(dest, specs, sources) if dest.exists() else 0
    start = monotonic()
    cache = {}
    with dest.open("a", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=FIELDS, lineterminator="\n")
        if not out.tell():
            writer.writeheader()
        for i, spec in enumerate(specs[first:], first + 1):
            if len(cache) > 5000:
                cache.clear()
            tag = spec[0]
            rows = experiment(spec, sources[tag], cache)
            for method, row in zip(POLICIES, rows, strict=True):
                check_row(row, sources[tag], method)
            writer.writerows(rows)
            out.flush()
            if i == first + 1 or i % 4 == 0 or i == len(specs):
                elapsed = monotonic() - start
                print(
                    f"{i}/{len(specs)} {tag} | elapsed {elapsed:.1f}s | {elapsed / (i - first):.2f}s per path",
                    flush=True,
                )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--out", type=Path)
    mode.add_argument("--replay", help="one holdout id, e.g. FS-0021")
    p.add_argument("--reps", type=int, default=1)
    p.add_argument(
        "--orders", type=Path, default=OUT, help="holdout.csv with the policy decisions to compare"
    )
    p.add_argument("--resume", action="store_true")
    args = p.parse_args()
    if args.out:
        generate(args.out, args.reps, args.resume, args.orders)
    else:
        spec = next((s for s in design() if s[0] == args.replay.upper()), None)
        if spec is None:
            p.error("Unknown path id")
        records = reference(args.orders)
        if spec[0] not in records:
            p.error("Path missing from the specified holdout file")
        print(json.dumps(experiment(spec, records[spec[0]], {}), indent=2))


if __name__ == "__main__":
    main()
