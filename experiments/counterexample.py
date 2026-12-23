"""Verify a feasible profit using only integer arithmetic, then optionally solve.

A better feasible plan is enough to disprove a smaller upper bound. No particular
HiGHS release needs to reproduce the old result for this check to be meaningful.
"""

import argparse
import csv
from pathlib import Path

import pulp as lp

from experiments.formulation import MIP_TOL, _solve, design, instance
from quarterplan.ledger import State, execute
from quarterplan.optimizer import cbc_solver, formulate
from quarterplan.schema import Action, Shock

WITNESSES = Path(__file__).with_name("witnesses")
DEFAULT = "F48-345"
PLAN = WITNESSES / "f48-345.csv"


def load(path=PLAN, n=4, periods=8):
    with path.open(encoding="utf-8", newline="") as data:
        rows = list(csv.DictReader(data))
    if [(int(r["quarter"]), int(r["sku"])) for r in rows] != [
        (t, i) for t in range(1, periods + 1) for i in range(1, n + 1)
    ]:
        raise ValueError("Expected one entry per quarter and product, ordered by quarter then SKU")
    return [
        [Action(**{k: int(r[k]) for k in ("make", "spot", "credit")}) for r in rows[t : t + n]]
        for t in range(0, periods * n, n)
    ]


def integer(value):
    if int(value) != value:
        raise ValueError("Expected an integer coefficient")
    return int(value)


def check_model(form, values, profit):
    def evaluate(expr):
        return integer(expr.constant) + sum(integer(k) * values[v.name] for v, k in expr.items())

    for v in form.model.variables():
        x = values[v.name]
        if (v.lowBound is not None and x < integer(v.lowBound)) or (
            v.upBound is not None and x > integer(v.upBound)
        ):
            raise ValueError(f"Variable outside bounds: {v.name}")
    for constraint in form.model.constraints():
        residual = evaluate(constraint)
        if residual and (constraint.sense == lp.LpConstraintEQ or constraint.sense * residual < 0):
            raise ValueError(f"Violated constraint: {constraint.name}")
    if evaluate(form.profit) != profit:
        raise ValueError("Model and settlement profit differ")
    return form.model.numConstraints()


def verify(plan, s=None):
    if s is None:
        s = instance(4, 8, 840344)
    state = State.initial(s)
    profit = 0
    values = {"initial_shortfall": 0}
    for t, (_, actions) in enumerate(zip(s.periods, plan, strict=True)):
        state, row = execute(s, t, state, actions, Shock())
        if row["gap"]:
            raise ValueError(f"Unfunded decision: Q{t + 1}")
        profit += row["profit"]
        for i, action in enumerate(actions):
            key = f"q{t}_p{i}"
            values.update({f"{name}_{key}": x for name, x in action.model_dump().items()})
            values[f"inventory_{key}"] = state.stock[i]
            values[f"run_{key}"] = int(action.make > 0)
            # Construct a feasible extension of this lot for every sales prefix.
            demand = 0
            for e in range(t, len(s.periods)):
                d = s.periods[e].demands[i]
                demand += d.spot + d.credit
                values[f"cover_p{i}_t{t}_e{e}"] = min(action.make, demand)
    counts = [
        check_model(
            formulate(s, 0, State.initial(s), len(s.periods), strengthen=strong), values, profit
        )
        for strong in (False, True)
    ]
    return profit, counts


def compare(s, cbc=False):
    for engine, tol in [("HiGHS", 1e-6), ("HiGHS", 1e-8), ("HiGHS", MIP_TOL)] + (
        [("CBC", None)] if cbc else []
    ):
        for strong in (False, True):
            f = formulate(s, 0, State.initial(s), len(s.periods), strengthen=strong)
            if tol is not None:
                raw, status, _ = _solve(f, False, 45, tol)
                name = f"{engine} {raw.version()} tol={tol:g}"
                optimal = status == "kOptimal"
            else:
                f.model.solve(cbc_solver(120))
                name = engine
                status = lp.LpSolution[f.model.sol_status]
                optimal = f.model.sol_status == lp.LpSolutionOptimal
            tag = "prefix" if strong else "base"
            if not optimal:
                print(name, tag, status, "no optimal result")
                continue
            value, _ = verify(f.quantities(), s)
            if value != round(lp.value(f.profit)):
                raise ArithmeticError("Objective differs from independent settlement")
            print(name, tag, status, value, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--case", type=str.upper, default=DEFAULT, help="id of a saved plan, e.g. F48-009"
    )
    parser.add_argument("--witnesses", type=Path, default=WITNESSES)
    parser.add_argument(
        "--solve", action="store_true", help="also solve using all three HiGHS settings"
    )
    parser.add_argument("--cbc", action="store_true", help="include CBC in the solver comparison")
    options = parser.parse_args()
    entry = next((row for row in design(1000) if row[0] == options.case), None)
    if not entry:
        parser.error("Unknown case id")
    tag, n, periods, seed, _ = entry
    path = options.witnesses / (tag.lower() + ".csv")
    if not path.is_file():
        parser.error(f"No saved witness for {tag}")
    s = instance(n, periods, seed)
    profit, (base, prefix) = verify(load(path, n, periods), s)
    print(
        f"{tag}: feasible profit {profit}; {base} base and {prefix} strengthened rows checked",
        flush=True,
    )
    if options.solve or options.cbc:
        compare(s, options.cbc)


if __name__ == "__main__":
    main()
