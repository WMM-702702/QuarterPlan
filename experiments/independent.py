"""Check if any plan can improve the strongest published profit by a whole yuan.

Run this module in its own environment with requirements-verify.txt. It does not
import PuLP or HiGHS. The CP-SAT model has integer cash, stock and production;
profit follows the balance sheet, not the main model's income statement.
"""

import argparse
import csv
import hashlib
import json
from pathlib import Path
from time import monotonic

import ortools
from ortools.sat.python import cp_model as cp

from experiments.factories import design, instance
from quarterplan.ledger import State, execute
from quarterplan.research import CHECK_FIELDS as FIELDS
from quarterplan.schema import Action, Shock

ROOT = Path(__file__).resolve().parent


def challenge(s, target, limit, *, horizon=None, first_stock=None):
    horizon = len(s.periods) if horizon is None else horizon
    if not 1 <= horizon <= len(s.periods):
        raise ValueError("Invalid verification horizon")
    if first_stock is not None and not (
        0 <= first_stock[0] < len(s.products) and first_stock[1] >= 0
    ):
        raise ValueError("Invalid inventory allowance")
    m = cp.CpModel()
    cash = s.cash
    due = s.receivable
    stock = [p.stock for p in s.products]
    ceiling = [p.stock for p in s.products]
    plan = []
    for t, q in enumerate(s.periods[:horizon]):
        hours = spend = spot = credit = storage = 0
        row = []
        for i, (p, d) in enumerate(zip(s.products, q.demands, strict=True)):
            key = f"{t}_{i}"
            open_line = m.new_bool_var("open_" + key)
            made = m.new_int_var(0, q.capacity // p.hours, "made_" + key)
            m.add(made == 0).only_enforce_if(~open_line)
            m.add(made >= 1).only_enforce_if(open_line)
            a = m.new_int_var(0, d.spot, "a_" + key)
            b = m.new_int_var(0, d.credit, "b_" + key)
            ceiling[i] += q.capacity // p.hours
            end = m.new_int_var(0, ceiling[i], "end_" + key)
            m.add(end + a + b == stock[i] + made)
            if t == 0 and first_stock is not None and i == first_stock[0]:
                m.add(end <= first_stock[1])
            stock[i] = end
            row.append((made, a, b))
            hours += p.hours * made
            spend += p.cost * made + p.setup * open_line
            spot += p.spot_price * a
            credit += p.credit_price * b
            storage += p.holding * end
        plan.append(row)
        m.add(hours <= q.capacity)
        paid = cash + due - spend
        m.add(paid >= s.production_floor)
        cash = paid + spot - q.overhead - q.debt - storage
        m.add(cash >= s.reserve)
        due = credit
    profit = (
        cash
        + due
        - s.cash
        - s.receivable
        - sum(p.stock * p.cost for p in s.products)
        + sum(q.debt for q in s.periods[:horizon])
    )
    if horizon < len(s.periods):
        # Stock is still an asset at an intermediate forecast boundary.
        profit += sum(z * p.cost for z, p in zip(stock, s.products, strict=True))
    m.add(profit >= target)
    m.maximize(profit)
    solver = cp.CpSolver()
    solver.parameters.max_time_in_seconds = limit
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 0
    solver.parameters.linearization_level = 2
    result = solver.solve(m)
    if result == cp.INFEASIBLE:
        return "excluded", None, None
    if result == cp.UNKNOWN:
        return "undecided", None, None
    if result not in (cp.OPTIMAL, cp.FEASIBLE):
        raise RuntimeError(solver.status_name(result))
    start = State.initial(s)
    total = 0
    rows = []
    for t, batch in enumerate(plan):
        choices = [
            Action(make=solver.value(x), spot=solver.value(a), credit=solver.value(b))
            for x, a, b in batch
        ]
        start, settled = execute(s, t, start, choices, Shock())
        if t == 0 and first_stock is not None and start.stock[first_stock[0]] > first_stock[1]:
            raise ArithmeticError("Inventory above limit")
        total += settled["profit"]
        if settled["gap"]:
            raise ArithmeticError("Unfunded plan from CP-SAT")
        rows.append([a.model_dump() for a in choices])
    if total != solver.value(profit) or total < target:
        raise ArithmeticError("CP-SAT and independent settlement differ")
    return "better_optimal" if result == cp.OPTIMAL else "better_feasible", total, rows


def problem(spec, pair):
    tag, n, t, seed, order = spec
    s = instance(n, t, seed)
    fingerprint = hashlib.sha256(s.model_dump_json().encode()).hexdigest()[:16]
    for row, first in zip(pair, (order, not order), strict=True):
        if (row["id"], int(row["seed"]), row["input_hash"], row["form"]) != (
            tag,
            seed,
            fingerprint,
            "prefix" if first else "base",
        ):
            raise ValueError(f"Mismatched factory {tag}")
    values = [int(r["incumbent"]) for r in pair if r["incumbent"]]
    if not values:
        raise ValueError(f"No feasible reference for {tag}")
    return s, {"id": tag, "seed": seed, "input_hash": fingerprint, "target": max(values) + 1}


def check(s, meta, limit):
    start = monotonic()
    status, profit, plan = challenge(s, meta["target"], limit)
    return {
        **meta,
        "status": status,
        "better_profit": profit,
        "better_plan": json.dumps(plan, separators=(",", ":")) if plan else "",
        "seconds": round(monotonic() - start, 5),
        "budget_s": limit,
        "ortools": ortools.__version__,
    }


def check_case(source: Path, tag: str, limit: float = 45):
    """Challenge one pair without reading previous verification results or writing a batch."""
    if not 0.25 <= limit <= 300:
        raise ValueError("Choose a limit between 0.25 and 300 seconds")
    spec = next((row for row in design(1000) if row[0] == tag), None)
    if spec is None:
        raise ValueError(f"Unknown factory: {tag}")
    with source.open(encoding="utf-8", newline="") as stream:
        pair = [row for row in csv.DictReader(stream) if row["id"] == tag]
    if len(pair) != 2:
        raise ValueError(f"Expected exactly two records for {tag} in {source.name}")
    scenario, meta = problem(spec, pair)
    values = {r["form"]: int(r["incumbent"]) if r["incumbent"] else None for r in pair}
    return {"reported": values, **check(scenario, meta, limit)}


def run(source, dest, count, limit, resume=False):
    if not 1 <= count <= 1000 or not 0.25 <= limit <= 300:
        raise ValueError("Choose 1..1000 repetitions and 0.25..300 seconds")
    if dest.exists() and not resume:
        raise FileExistsError("Choose a new output or resume an identical run")
    specs = list(design(count))
    with source.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    if len(rows) != 2 * len(specs):
        raise ValueError("Expected a complete formulation study matching --reps")
    past = []
    if dest.exists():
        with dest.open(encoding="utf-8", newline="") as f:
            reader = csv.DictReader(f)
            past = list(reader)
            if tuple(reader.fieldnames or ()) != FIELDS or len(past) > len(specs):
                raise ValueError("Different verification design")
    with dest.open("a", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, lineterminator="\n")
        if not stream.tell():
            writer.writeheader()
        for i, spec in enumerate(specs):
            s, meta = problem(spec, rows[2 * i : 2 * i + 2])
            if i < len(past):
                row = past[i]
                if (
                    any(row[k] != str(v) for k, v in meta.items())
                    or float(row["budget_s"]) != limit
                    or row["ortools"] != ortools.__version__
                    or None in row.values()
                ):
                    raise ValueError("Verification settings or reference changed")
                continue
            record = check(s, meta, limit)
            writer.writerow(record)
            stream.flush()
            if (i + 1) % 10 == 0 or i == len(specs) - 1 or record["status"] != "excluded":
                print(f"{i + 1}/{len(specs)} {spec[0]} {record['status']}", flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source", type=Path, default=ROOT / "formulation.csv")
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--out", type=Path, help="CSV output for a full batch")
    mode.add_argument(
        "--case", type=str.upper, help="Check one factory, e.g. F38-246, and print JSON"
    )
    p.add_argument("--reps", type=int, help="Factories per size in batch mode (default: 400)")
    p.add_argument("--limit", type=float, default=45)
    p.add_argument("--resume", action="store_true")
    args = p.parse_args()
    if args.case is not None:
        if args.reps is not None or args.resume:
            p.error("--reps and --resume are only available with --out")
        try:
            result = check_case(args.source, args.case, args.limit)
        except (OSError, ValueError) as exc:
            p.error(str(exc))
        print(json.dumps(result, indent=2))
        return
    count = 400 if args.reps is None else args.reps
    run(args.source, args.out, count, args.limit, args.resume)


if __name__ == "__main__":
    main()
