"""Independent integer model for the fresh-quarter experiments. Run: python -m experiments.market."""

from __future__ import annotations

import csv
import json
from functools import cache
from itertools import product
from pathlib import Path
from typing import NamedTuple

import pulp as lp

HERE = Path(__file__).resolve().parent
CONFIG = json.loads((HERE.parent / "web/data/market.json").read_text("utf-8"))
PRODUCTS = CONFIG["products"]
I = range(len(PRODUCTS))
S = range(len(CONFIG["profiles"]))


class Result(NamedTuple):
    ads: tuple[int, ...]
    make: tuple[int, ...]
    profit: tuple[int, ...]
    loss: int


def divide(amount: int, split: list[int]) -> tuple[int, ...]:
    parts = [divmod(amount * x, sum(split)) for x in split]
    order = sorted(I, key=lambda i: -parts[i][1])
    extra = amount - sum(x[0] for x in parts)
    return tuple(parts[i][0] + int(i in order[:extra]) for i in I)


@cache
def quota(quarter: int, i: int, ads: tuple[int, int, int]) -> int:
    """Assign each order explicitly; no ranking formula or binary search from the UI."""
    p = PRODUCTS[i]
    demand = 3 * p["trend"][quarter - 1]
    limits = [demand, *p["limits"]]
    scores = [
        base + p["brand"] * 10 * a // (CONFIG["half"] + 10 * a)
        for base, a in zip(p["base"], ads, strict=True)
    ]
    sold = [0, 0, 0]
    for _ in range(demand):
        j = max(
            (t for t in range(3) if sold[t] < limits[t]), key=lambda t: scores[t] / (1 + sold[t])
        )
        sold[j] += 1
    return sold[0]


def contribution(i: int, q: int, a: int, orders: int) -> int:
    p = PRODUCTS[i]
    return (p["price"] - p["cost"] + p["hold"]) * min(orders, q) - p["hold"] * q - 1000 * a


Pair = tuple[tuple[int, ...], tuple[int, ...]]
TYPICAL = [(v, v) for v in (divide(CONFIG["rivalBudget"], w) for w in CONFIG["split"])]


def evaluate(
    quarter: int, ads: tuple[int, ...], make: tuple[int, ...], rivals: list[Pair] = TYPICAL
) -> tuple[int, ...]:
    return tuple(
        sum(contribution(i, make[i], ads[i], quota(quarter, i, (ads[i], r[i], t[i]))) for i in I)
        for r, t in rivals
    )


def solve(
    quarter: int,
    budget: int,
    capacity: int,
    *,
    scenario: int | None = None,
    ideal: tuple[int, ...] | None = None,
    rivals: list[Pair] = TYPICAL,
) -> Result:
    """Maximize one scenario or minimize the largest opportunity loss across scenarios."""
    if (scenario is None) == (ideal is None):
        raise ValueError("specify one of scenario and ideal")
    scenarios = range(len(rivals)) if scenario is None else [scenario]
    model = lp.LpProblem("market", lp.LpMinimize)
    levels = range(budget + 1)
    x = lp.LpVariable.dicts("ad", list(product(I, levels)), cat="Binary")
    q = lp.LpVariable.dicts("make", list(I), lowBound=0, cat="Integer")
    y = lp.LpVariable.dicts("sold", list(product(I, scenarios)), lowBound=0, cat="Integer")
    z = lp.LpVariable("loss", lowBound=None, cat="Integer")
    model += z
    spend = lp.lpSum(a * x[i, a] for i in I for a in levels)
    model += spend <= budget
    model += lp.lpSum(q.values()) <= capacity
    for i in I:
        model += lp.lpSum(x[i, a] for a in levels) == 1
    for s in scenarios:
        r, t = rivals[s]
        payoff = -1000 * spend
        for i, p in enumerate(PRODUCTS):
            model += y[i, s] <= q[i]
            model += y[i, s] <= lp.lpSum(
                quota(quarter, i, (a, r[i], t[i])) * x[i, a] for a in levels
            )
            payoff += (p["price"] - p["cost"] + p["hold"]) * y[i, s] - p["hold"] * q[i]
        model += z >= (ideal[s] if ideal is not None else 0) - payoff
    status = model.solve(lp.HiGHS(msg=False, threads=1, gapRel=0, gapAbs=0))
    if status != lp.LpStatusOptimal or model.sol_status != lp.LpSolutionOptimal:
        raise RuntimeError(lp.LpStatus[status])
    ads = tuple(next(a for a in levels if x[i, a].value() > 0.5) for i in I)
    make = tuple(round(q[i].value()) for i in I)
    profits = evaluate(quarter, ads, make, rivals)
    loss = max((ideal[s] if ideal is not None else 0) - profits[s] for s in scenarios)
    if abs(z.value() - loss) > 1e-5 or sum(ads) > budget or sum(make) > capacity:
        raise ArithmeticError("inconsistent solution")
    return Result(ads, make, profits, loss)


def verify(row: dict[str, str]) -> None:
    args = tuple(int(row[k]) for k in ("quarter", "budget", "capacity"))

    def vector(k: str):
        return tuple(map(int, row[k].split("/")))

    ideal = tuple(-solve(*args, scenario=s).loss for s in S)
    optimal = solve(*args, ideal=ideal)
    a, q = vector("ads"), vector("make")
    profit = evaluate(args[0], a, q)
    loss = max(ideal[s] - profit[s] for s in S)
    if not (
        len(a) == len(q) == len(I)
        and min(*a, *q) >= 0
        and sum(a) <= args[1]
        and sum(q) <= args[2]
        and ideal == vector("ideal")
        and profit == vector("profit")
        and loss == optimal.loss == int(row["safe"])
    ):
        raise ValueError(f"Failed independent check at {args}: {optimal}")


def main() -> None:
    with (HERE / "market.csv").open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    tested = {(int(r["quarter"]), int(r["budget"]), int(r["capacity"])) for r in rows}
    if tested != set(product(range(1, 7), [0, 6, 12, 18], [90, 130, 170])) or len(tested) != len(
        rows
    ):
        raise ValueError("Unexpected test grid")
    for row in rows:
        verify(row)
    print(f"{len(rows)} cases verified against {4 * len(rows)} independent integer programs.")


if __name__ == "__main__":
    main()
