"""Trace the value of a Q1 Air stock allowance in the bundled factory.

Each optimum with end stock x under cap u is optimal for every cap in [x,u].
With --verify, independently solve every integer cap using CBC, without jumping.
"""

import argparse
import csv
import json
from pathlib import Path

import pulp as lp

from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.optimizer import _engine, formulate
from quarterplan.schema import Shock

FIELDS = ("horizon", "cap", "used", "profit", "plan")


def solve(s, horizon, product, cap, engine="highs"):
    state = State.initial(s)
    problem = formulate(s, 0, state, horizon)
    if cap is not None:
        made, a, b = problem.choices[0][product]
        problem.model += state.stock[product] + made - a - b <= cap, "stock_allowance"
    with _engine(engine, 300 if engine == "cbc" else 90) as solver:
        status = problem.model.solve(solver)
    if status != lp.LpStatusOptimal or problem.model.sol_status != lp.LpSolutionOptimal:
        raise ValueError(f"{engine} failed to prove the optimum: horizon={horizon}, cap={cap}")
    plan = problem.quantities()
    profit = 0
    for i, batch in enumerate(plan):
        state, row = execute(s, i, state, batch, Shock())
        if row["gap"]:
            raise ArithmeticError("Unfunded stock experiment")
        if i == 0:
            used = state.stock[product]
        profit += row["profit"]
    if (cap is not None and used > cap) or abs(profit - lp.value(problem.profit)) > 0.001:
        raise ArithmeticError("Stock limit or profit failed settlement")
    return {
        "horizon": horizon,
        "cap": cap,
        "used": used,
        "profit": profit,
        "plan": json.dumps(
            [[a.model_dump() for a in batch] for batch in plan], separators=(",", ":")
        ),
    }


def frontier(s, horizon, product):
    cap = previous = None
    while True:
        row = solve(s, horizon, product, cap)
        if previous is not None and row["profit"] > previous:
            raise ArithmeticError("Tighter limit increased profit")
        yield row
        if row["used"] == 0:
            break
        # The same plan attains the old upper bound throughout the skipped interval.
        cap = row["used"] - 1
        previous = row["profit"]


def verify(s, horizon, product, rows):
    end = rows[0]["used"]
    expected = {
        n: row["profit"]
        for row in rows
        for n in range(row["used"], (end if row["cap"] is None else row["cap"]) + 1)
    }
    for cap in range(end + 1):
        result = solve(s, horizon, product, cap, engine="cbc")
        if result["profit"] != expected[cap]:
            raise ArithmeticError(
                f"Q{horizon} cap {cap}: CBC {result['profit']} != {expected[cap]}"
            )
        if cap % 20 == 0 or cap == end:
            print(f"Q{horizon} CBC: {cap + 1}/{end + 1} limits agree", flush=True)
    if solve(s, horizon, product, None, engine="cbc")["profit"] != expected[end]:
        raise ArithmeticError("Unrestricted CBC optimum differs")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--verify", action="store_true")
    args = p.parse_args()
    factory = example("factory")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("x", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=FIELDS)
        writer.writeheader()
        studies = {}
        for horizon in (3, 6):
            rows = list(frontier(factory, horizon, 1))
            studies[horizon] = rows
            writer.writerows(rows)
            print(
                f"Q{horizon}: {len(rows)} solves cover 0..{rows[0]['used']} and unrestricted",
                flush=True,
            )
    if args.verify:
        for horizon, rows in studies.items():
            verify(factory, horizon, 1, rows)


if __name__ == "__main__":
    main()
