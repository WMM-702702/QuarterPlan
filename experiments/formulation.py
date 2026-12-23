"""Controlled comparison of fixed-charge lot-sizing formulations.

The only switch is the set of sales-prefix inequalities. Both models solve the
same preannounced demand forecast, with no receding horizon or demand shocks.
"""

import argparse
import csv
import hashlib
import json
import math
import sys
from pathlib import Path
from time import perf_counter

import highspy
import pulp as lp

from experiments.factories import BASE, SIZES, design, instance
from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.optimizer import MIP_TOL, formulate
from quarterplan.schema import Scenario, Shock

PILOT_PAIRS = 182
PILOT_TOL = 1e-8
# The original 1e-6 run encountered F48-345. Factory ids 346..400 in each
# size had not been solved when selecting the final numerical settings.
SELECTION_REPS = 345
FIELDS = [
    "id",
    "seed",
    "sku",
    "periods",
    "input_hash",
    "form",
    "variables",
    "constraints",
    "lp_upper",
    "incumbent",
    "dual_upper",
    "status",
    "nodes",
    "seconds",
    "budget_s",
    "highs",
    "mip_feasibility_tolerance",
]


def _solve(problem, continuous, limit, tolerance=MIP_TOL):
    solver = lp.HiGHS(
        mip=not continuous,
        msg=False,
        threads=1,
        random_seed=0,
        timeLimit=limit,
        gapRel=0,
        gapAbs=0,
        mip_feasibility_tolerance=tolerance,
    )
    st = perf_counter()
    problem.model.solve(solver)
    elapsed = perf_counter() - st
    raw = problem.model.solverModel
    if raw.getOptionValue("mip_feasibility_tolerance") != (highspy.HighsStatus.kOk, tolerance):
        raise RuntimeError("HiGHS did not apply the requested feasibility tolerance")
    return raw, raw.getModelStatus().name, elapsed


def measure(s: Scenario, strong: bool, limit: float, plans=None, tolerance=MIP_TOL) -> dict:
    state = State.initial(s)
    n = len(s.periods)
    relaxation = formulate(s, 0, state, n, strengthen=strong)
    _, status, _ = _solve(relaxation, True, limit, tolerance)
    if status != "kOptimal":
        raise RuntimeError(f"Relaxation not solved: {status}")
    upper = lp.value(relaxation.profit)
    f = formulate(s, 0, state, n, strengthen=strong)
    raw, status, elapsed = _solve(f, False, limit, tolerance)
    info = raw.getInfo()
    # PuLP sends a minimization of negated nonconstant terms to HiGHS.
    bound = -info.mip_dual_bound + f.profit.constant
    solution = None
    if info.primal_solution_status == highspy.SolutionStatus.kSolutionStatusFeasible:
        solution = round(lp.value(f.profit))
        # Accept a reported incumbent only after independent cash and inventory replay.
        replay = 0
        decisions = f.quantities()
        if plans is not None:
            plans[strong] = decisions
        for t, actions in enumerate(decisions):
            state, row = execute(s, t, state, actions, Shock())
            if row["gap"]:
                raise ArithmeticError(f"Unfunded decision: {s.name} Q{t + 1}")
            replay += row["profit"]
        if replay != solution or upper + 1e-4 < solution or bound + 1e-4 < solution:
            raise ArithmeticError(
                f"Invalid objective bound: {s.name} {replay} {solution} {bound} {upper}"
            )
    if status == "kOptimal" and (solution is None or abs(bound - solution) > 1e-3):
        raise ArithmeticError(f"Unverified objective: {status} {solution} {bound}")
    return {
        "form": "prefix" if strong else "base",
        "variables": f.model.numVariables(),
        "constraints": f.model.numConstraints(),
        "lp_upper": round(upper, 5),
        "incumbent": solution,
        "dual_upper": round(bound, 5) if math.isfinite(bound) else None,
        "status": status,
        "nodes": info.mip_node_count,
        "seconds": round(elapsed, 5),
        "budget_s": limit,
        "highs": raw.version(),
        "mip_feasibility_tolerance": tolerance,
    }


def save_witness(dest: Path, decisions):
    with dest.open("x", encoding="utf-8", newline="") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(("quarter", "sku", "make", "spot", "credit"))
        for t, row in enumerate(decisions, 1):
            for i, a in enumerate(row, 1):
                writer.writerow((t, i, a.make, a.spot, a.credit))


def pair(s, tag, seed, limit, prefix_first, witnesses=None, tolerance=MIP_TOL):
    signature = hashlib.sha256(s.model_dump_json().encode()).hexdigest()[:16]
    meta = {
        "id": tag,
        "seed": seed,
        "sku": len(s.products),
        "periods": len(s.periods),
        "input_hash": signature,
    }
    plans = {}
    records = [
        {**meta, **measure(s, strong, limit, plans, tolerance)}
        for strong in (prefix_first, not prefix_first)
    ]
    base, strong = sorted(records, key=lambda row: row["form"])
    if strong["lp_upper"] > base["lp_upper"] + 1e-3:
        raise ArithmeticError("Strengthening unexpectedly loosened relaxation")
    for a, b in ((base, strong), (strong, base)):
        if (
            a["incumbent"] is not None
            and b["dual_upper"] is not None
            and a["incumbent"] > b["dual_upper"] + 0.001
        ):
            if witnesses is None:
                raise ArithmeticError(f"Conflicting bounds: {records}")
            # Never replace a reported objective. Preserve the stronger feasible plan separately.
            dest = witnesses / f"{tag.lower()}.csv"
            save_witness(dest, plans[a["form"] == "prefix"])
            print(
                f"CONFLICT {tag}: {a['incumbent']} > {b['dual_upper']}; witness {dest}",
                file=sys.stderr,
                flush=True,
            )
    return records


def run(
    dest: Path, reps: int, limit: float, base: int, resume=False, witnesses=None, *, pilot=False
):
    if not 1 <= reps <= 1000 or not 0.25 <= limit <= 300:
        raise ValueError("Choose 1..1000 repetitions and 0.25..300 seconds")
    if dest.exists() and not resume:
        raise FileExistsError("Output exists; pass --resume only for an identical design")
    if witnesses is not None:
        witnesses.mkdir(parents=True, exist_ok=True)
    tolerance = PILOT_TOL if pilot else MIP_TOL
    data = (
        list(design(math.ceil(PILOT_PAIRS / len(SIZES)), base))[:PILOT_PAIRS]
        if pilot
        else list(design(reps, base))
    )
    first = 0
    if resume and dest.exists():
        with dest.open(encoding="utf-8", newline="") as stream:
            past = list(csv.DictReader(stream))
        if len(past) % 2 or len(past) > len(data) * 2:
            raise ValueError("Output does not contain complete pairs")
        for i, row in enumerate(past):
            tag, n, t, seed, prefix = data[i // 2]
            expected = "prefix" if prefix != (i % 2 == 1) else "base"
            if (row["id"], int(row["seed"]), float(row["budget_s"]), row["form"]) != (
                tag,
                seed,
                limit,
                expected,
            ):
                raise ValueError("Experiment design changed")
            if (
                row["input_hash"]
                != hashlib.sha256(instance(n, t, seed).model_dump_json().encode()).hexdigest()[:16]
            ):
                raise ValueError("Inputs changed")
            if row.get("highs") != highspy.Highs().version() or row.get(
                "mip_feasibility_tolerance"
            ) != str(tolerance):
                raise ValueError("Solver version or feasibility tolerance changed")
        first = len(past) // 2
    with dest.open("a", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, lineterminator="\n")
        if not first:
            writer.writeheader()
        for i, (tag, n, t, seed, rev) in enumerate(data[first:], first + 1):
            rows = pair(instance(n, t, seed), tag, seed, limit, rev, witnesses, tolerance)
            writer.writerows(rows)
            stream.flush()
            print(
                f"{i}/{len(data)} {tag}",
                [(r["form"], r["status"], r["seconds"], r["nodes"]) for r in rows],
                flush=True,
            )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path)
    size = p.add_mutually_exclusive_group()
    size.add_argument("--reps", type=int, default=1)
    size.add_argument(
        "--pilot", action="store_true", help="Replay the separate 182-pair, 1e-8 numerical pilot"
    )
    p.add_argument("--limit", type=float, default=10)
    p.add_argument("--seed", type=int, default=BASE)
    p.add_argument("--resume", action="store_true")
    p.add_argument(
        "--witnesses",
        type=Path,
        help="Keep conflicting pairs verbatim and save the better feasible plans here",
    )
    p.add_argument("--example", choices=("factory", "peak", "repayment"))
    args = p.parse_args()
    if args.pilot and (args.example or not args.out or not args.witnesses):
        p.error("--pilot requires --out and a separate --witnesses directory")
    if args.example:
        print(
            json.dumps(pair(example(args.example), args.example, None, args.limit, False), indent=2)
        )
    elif args.out:
        run(
            args.out,
            args.reps,
            args.limit,
            args.seed,
            args.resume,
            args.witnesses,
            pilot=args.pilot,
        )
    else:
        p.error("Choose --example or --out")


if __name__ == "__main__":
    main()
