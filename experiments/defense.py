"""Find the best single guaranteed contribution against two independent rival budgets."""

from __future__ import annotations

import argparse
import json
from functools import cache
from math import comb

from experiments.market import (
    CONFIG,
    HERE,
    TYPICAL,
    I,
    Pair,
    Result,
    contribution,
    evaluate,
    quota,
    solve,
)


def adversary(quarter: int, plan: Result, amount: int) -> tuple[int, Pair]:
    """Cheapest completion with remaining budgets u, v. Backtrack the minimizing split."""
    costs = [
        [
            [
                contribution(i, plan.make[i], plan.ads[i], quota(quarter, i, (plan.ads[i], a, b)))
                for b in range(amount + 1)
            ]
            for a in range(amount + 1)
        ]
        for i in I
    ]

    @cache
    def value(i: int, u: int, v: int) -> tuple[int, int, int]:
        if i == len(I) - 1:
            return costs[i][u][v], u, v
        return min(
            (costs[i][a][b] + value(i + 1, u - a, v - b)[0], a, b)
            for a in range(u + 1)
            for b in range(v + 1)
        )

    u = v = amount
    a_plan, b_plan = [], []
    for i in I:
        _, a, b = value(i, u, v)
        a_plan.append(a)
        b_plan.append(b)
        u -= a
        v -= b
    pair = (tuple(a_plan), tuple(b_plan))
    worst = value(0, amount, amount)[0]
    if worst != evaluate(quarter, plan.ads, plan.make, [pair])[0]:
        raise ArithmeticError("Inconsistent response")
    return worst, pair


def defend(quarter: int, budget: int, capacity: int, amount: int) -> dict:
    rivals = TYPICAL.copy() if amount == CONFIG["rivalBudget"] else [((amount, 0, 0, 0),) * 2]
    rounds = []
    lower = None
    while True:
        plan = solve(quarter, budget, capacity, ideal=(0,) * len(rivals), rivals=rivals)
        upper = -plan.loss
        floor, pair = adversary(quarter, plan, amount)
        lower = floor if lower is None else max(lower, floor)
        rounds.append(
            {
                "size": len(rivals),
                "upper": upper,
                "lower": lower,
                "floor": floor,
                "ads": plan.ads,
                "make": plan.make,
                "pair": pair,
            }
        )
        if floor == upper:
            return {
                "quarter": quarter,
                "budget": budget,
                "capacity": capacity,
                "rivalBudget": amount,
                "count": comb(amount + 3, 3) ** 2,
                "rounds": rounds,
            }
        if lower > upper or pair in rivals:
            raise ArithmeticError("Inconsistent bounds or duplicate adversary")
        rivals.append(pair)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--write", action="store_true", help="refresh the six independent reference cases"
    )
    args = parser.parse_args()
    target = HERE.parent / "web/data/defense.json"
    results = []
    for t in range(1, 7):
        result = defend(t, CONFIG["budget"], CONFIG["capacity"], CONFIG["rivalBudget"])
        print("Q", t, "rounds", len(result["rounds"]), result["rounds"][-1], flush=True)
        results.append(result)
    if args.write:
        target.write_text(
            json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    else:
        # Different solver versions can select different tied plans and witnesses.
        saved = json.loads(target.read_text(encoding="utf-8"))
        if len(saved) != len(results):
            raise ValueError("Missing case")
        for old, new in zip(saved, results, strict=True):
            step = old["rounds"][-1]
            score = new["rounds"][-1]["upper"]
            q = new["quarter"]
            check = Result(tuple(step["ads"]), tuple(step["make"]), (), 0)
            if step["upper"] != score or adversary(q, check, new["rivalBudget"])[0] != score:
                raise ValueError(f"Defense does not match for Q{q}")


if __name__ == "__main__":
    main()
