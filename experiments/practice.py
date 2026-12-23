"""Build the twelve small classroom cases. Regenerate with python -m experiments.practice."""

import json
from pathlib import Path

from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.optimizer import optimize
from quarterplan.schema import Action, Demand, Period, Product, Scenario, Shock

OUTPUT = Path(__file__).resolve().parents[1] / "web/data/practice.json"


def repayment(cash, reserve, debt, price):
    s = example("repayment")
    s.cash = cash
    s.reserve = reserve
    s.periods[0].debt = debt
    s.products[0].spot_price = price
    return s


def peak(today, later, capacity, holding):
    sku = Product(
        name="运动手环 Air", cost=100, hours=1, holding=holding, spot_price=160, credit_price=180
    )
    return Scenario(
        name="旺季前的库存",
        cash=30000,
        products=[sku],
        periods=[
            Period(capacity=today + 70, demands=[Demand(spot=today, credit=0)]),
            Period(capacity=capacity, demands=[Demand(spot=later, credit=0)]),
        ],
    )


def line(capacity, limit, setup, price):
    lite = Product(name="轻享手环 Lite", cost=100, hours=2, spot_price=150, credit_price=165)
    pro = Product(
        name="旗舰手环 Pro",
        cost=170,
        hours=3,
        spot_price=price,
        credit_price=price + 30,
        setup=setup,
    )
    return Scenario(
        name="第二条生产线",
        cash=30000,
        products=[lite, pro],
        periods=[
            Period(
                capacity=capacity,
                demands=[Demand(spot=capacity // 2, credit=0), Demand(spot=limit, credit=0)],
            )
        ],
    )


def drills():
    return {
        "cash": [
            repayment(*v)
            for v in (
                (12000, 0, 6000, 150),
                (12000, 2000, 6000, 150),
                (12800, 800, 9100, 165),
                (11700, 1200, 7200, 140),
            )
        ],
        "stock": [
            peak(*v)
            for v in ((60, 140, 100, 5), (90, 128, 105, 6), (75, 120, 65, 8), (50, 160, 142, 12))
        ],
        "line": [
            line(*v)
            for v in (
                (180, 44, 900, 270),
                (180, 44, 1250, 270),
                (192, 51, 650, 265),
                (171, 43, 900, 268),
            )
        ],
    }


def decisions(kind, s):
    """Fix one classroom decision. The remaining commitments follow the printed rules."""
    q = s.periods[0]
    if kind == "cash":
        for x in range(q.capacity - q.demands[0].credit, q.demands[0].spot + 1):
            yield x, [[Action(make=q.capacity, spot=x, credit=q.capacity - x)]]
    elif kind == "stock":
        now = q.demands[0].spot
        later = s.periods[1].demands[0].spot
        for x in range(q.capacity - now + 1):
            new = min(s.periods[1].capacity, later - x)
            yield (
                x,
                [
                    [Action(make=now + x, spot=now, credit=0)],
                    [Action(make=new, spot=x + new, credit=0)],
                ],
            )
    elif kind == "line":
        a, b = s.products
        for x in range(q.demands[1].spot + 1):
            y = min(q.demands[0].spot, (q.capacity - b.hours * x) // a.hours)
            yield x, [[Action(make=y, spot=y, credit=0), Action(make=x, spot=x, credit=0)]]
    else:
        raise ValueError(kind)


def build(kind, s):
    points = []
    for x, actions in decisions(kind, s):
        state = State.initial(s)
        profit = gap = 0
        for t, choices in enumerate(actions):
            state, row = execute(s, t, state, choices, Shock())
            profit += row["profit"]
            gap = max(gap, row["gap"])
        points.append(
            {
                "x": x,
                "profit": profit,
                "gap": gap,
                "cash": state.cash,
                "actions": [[a.model_dump() for a in batch] for batch in actions],
            }
        )
    best = max(pt["profit"] for pt in points if not pt["gap"])
    full = optimize(s, 0, State.initial(s), len(s.periods))
    if full.required_cash or full.forecast_profit != best:
        raise ValueError(f"Decision controls exclude the optimum in {s.name}")
    return {"scenario": s.model_dump(), "points": points}


def pack():
    return {key: [build(key, s) for s in variations] for key, variations in drills().items()}


if __name__ == "__main__":
    data = pack()
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    for key, group in data.items():
        print(key, len(group), "cases,", sum(len(s["points"]) for s in group), "choices verified")
