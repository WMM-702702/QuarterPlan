"""Common fixed-demand inputs. No optimizer imports in this module."""

import random

from quarterplan.schema import Demand, Period, Product, Scenario

SIZES = ((2, 4), (3, 6), (3, 8), (4, 8))
BASE = 810000


def instance(n: int, periods: int, seed: int) -> Scenario:
    """Make repeatable factories. The no-production plan is always cash feasible."""
    rng = random.Random(seed)
    products = []
    for i in range(n):
        cost = rng.randrange(70, 221, 5)
        spot = cost + rng.randint(27, 85)
        products.append(
            Product(
                name=f"SKU {i + 1}",
                cost=cost,
                hours=rng.randint(1, 4),
                holding=rng.randint(1, 8),
                setup=rng.randrange(900, 6500, 100),
                stock=rng.randrange(0, 25),
                spot_price=spot,
                credit_price=spot + rng.randrange(12, 40),
            )
        )
    forecast = []
    for t in range(periods):
        seasonal = (78, 118, 83, 135)[t % 4]
        demands = [
            Demand(
                spot=seasonal * rng.randint(30, 95) // 100,
                credit=seasonal * rng.randint(30, 95) // 100,
            )
            for _ in products
        ]
        forecast.append(demands)
    workload = (
        sum(p.hours * (d.spot + d.credit) for items in forecast for p, d in zip(products, items))
        // periods
    )
    periods_data = [
        Period(
            capacity=workload * rng.randint(76, 108) // 100,
            overhead=500 * n,
            debt=1500 * n if t % 3 == 1 else 0,
            demands=ds,
        )
        for t, ds in enumerate(forecast)
    ]
    # Even with no production, initial stock can be stored and commitments paid.
    obligation = sum(q.overhead + q.debt for q in periods_data) + periods * sum(
        p.holding * p.stock for p in products
    )
    reserve = 1700 * n
    cash = obligation + reserve + rng.randint(10000, 16000) * n
    return Scenario(
        name=f"F-{n}x{periods}-{seed}",
        cash=cash,
        receivable=0,
        reserve=reserve,
        products=products,
        periods=periods_data,
    )


def design(count, base=BASE):
    for rep in range(count):
        for idx, (n, t) in enumerate(SIZES):
            seed = base + idx * 10000 + rep
            yield f"F{n}{t}-{rep + 1:03d}", n, t, seed, bool((idx + rep) % 2)
