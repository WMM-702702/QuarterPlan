"""Enumerate both decisions and the uncertain order box; no solver in the oracle."""

from itertools import product
from random import Random

import pytest

from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.optimizer import optimize
from quarterplan.schema import Demand, Period, Product, Request, Scenario, Shock
from quarterplan.simulation import simulate


def small_case(seed):
    rand = Random(seed).randint
    sku = Product(
        name="A",
        hours=1,
        cost=rand(1, 4),
        setup=rand(0, 3),
        stock=rand(0, 1),
        holding=rand(0, 2),
        spot_price=rand(2, 6),
        credit_price=rand(2, 8),
    )
    periods = [
        Period(
            capacity=rand(1, 3),
            debt=rand(0, 4),
            overhead=rand(0, 2),
            demands=[Demand(spot=rand(0, 2), credit=rand(0, 2))],
        )
        for _ in range(2)
    ]
    return Scenario(
        name="enumeration",
        cash=rand(0, 12),
        reserve=rand(0, 4),
        receivable=rand(0, 4),
        production_floor=rand(0, 3),
        products=[sku],
        periods=periods,
    )


def all_schedules(s, t=0, stock=None):
    if t == len(s.periods):
        yield ()
        return
    q = s.periods[t]
    d = q.demands[0]
    if stock is None:
        stock = s.products[0].stock
    for x, a, b in product(range(q.capacity + 1), range(d.spot + 1), range(d.credit + 1)):
        end = stock + x - a - b
        if end >= 0:
            for later in all_schedules(s, t + 1, end):
                yield ((x, a, b), *later)


def evaluate_fixed(s, schedule, availability):
    p = s.products[0]
    cash, due, inventory, deficit = s.cash, s.receivable, p.stock, 0
    for t, (x, a, b) in enumerate(schedule):
        cash += due - p.cost * x - (p.setup if x else 0)
        deficit = max(deficit, s.production_floor - cash)
        shipped_now = min(a, availability[2 * t])
        shipped_late = min(b, availability[2 * t + 1])
        inventory += x - shipped_now - shipped_late
        assert inventory >= 0
        due = shipped_late * p.credit_price
        cash += (
            shipped_now * p.spot_price
            - s.periods[t].overhead
            - s.periods[t].debt
            - inventory * p.holding
        )
        deficit = max(deficit, s.reserve - cash)
    net = cash + due - s.cash - s.receivable - p.stock * p.cost + sum(t.debt for t in s.periods)
    return deficit, net


@pytest.mark.parametrize("seed", range(48))
def test_cash_protection_against_independent_joint_enumeration(seed):
    s = small_case(seed)
    pct = (0, 50, 67, 80, 100)[seed % 5]
    forecast = tuple(
        n for period in s.periods for n in (period.demands[0].spot, period.demands[0].credit)
    )
    paths = list(product(*(range(n * pct // 100, n + 1) for n in forecast)))
    candidates = list(all_schedules(s))

    def score(decisions):
        worst = max(evaluate_fixed(s, decisions, orders)[0] for orders in paths)
        nominal_profit = evaluate_fixed(s, decisions, forecast)[1]
        return worst, -nominal_profit

    exact = min(map(score, candidates))
    normal = min(evaluate_fixed(s, path, forecast)[0] for path in candidates)
    tied = [path for path in candidates if evaluate_fixed(s, path, forecast)[0] == normal]
    best_profit = max(evaluate_fixed(s, path, forecast)[1] for path in tied)
    least_gap = min(
        score(path)[0] for path in tied if evaluate_fixed(s, path, forecast)[1] == best_profit
    )
    baseline = optimize(s, 0, State.initial(s), 2)
    closest = optimize(s, 0, State.initial(s), 2, demand_floor=pct, tie_to=baseline)
    held_plan = [(a[0].make, a[0].spot, a[0].credit) for a in [closest.actions, *closest.future]]
    assert evaluate_fixed(s, held_plan, forecast) == (normal, best_profit)
    assert closest.required_cash == least_gap == score(held_plan)[0]
    for stronger in (False, True):
        solution = optimize(s, 0, State.initial(s), 2, demand_floor=pct, strengthen=stronger)
        plan = [(a[0].make, a[0].spot, a[0].credit) for a in [solution.actions, *solution.future]]
        assert (solution.required_cash, -solution.forecast_profit) == exact
        assert score(plan) == exact


def test_protection_is_not_a_production_haircut():
    req = Request(scenario=example("repayment"), guard=80)
    assert simulate(req, "guarded")["summary"]["produced"] == 100
    safe = simulate(req, "protected")
    # The higher-margin order cap may exceed its low-demand value, while same-day cash is covered.
    assert safe["periods"][0]["items"][0]["credit_cap"] == 73
    req.shocks = [Shock(spot=80, credit=80)]
    actual = simulate(req, "protected")
    assert actual["summary"]["cash"] == 50
    assert actual["summary"]["stock"] == 9
    assert actual["summary"]["gap"] == 0


def test_two_products_protected_schedule_covers_all_window_corners():
    s = example("peak")
    state = State.initial(s)
    protected = optimize(s, 0, state, 2, demand_floor=80)
    assert protected.required_cash == 0
    for shocks in product((80, 100, 125), repeat=4):
        current = state
        for t, batch in enumerate([protected.actions, *protected.future]):
            current, row = execute(
                s, t, current, batch, Shock(spot=shocks[2 * t], credit=shocks[2 * t + 1])
            )
            assert row["gap"] == 0


def test_demand_floor_does_not_know_realized_orders():
    s = example("peak")
    req = Request(scenario=s, horizon=1)
    a = simulate(req, "protected")["periods"][0]["items"]
    req.shocks = [Shock(spot=10, credit=25) for _ in s.periods]
    b = simulate(req, "protected")["periods"][0]["items"]
    assert [(x["make"], x["spot_cap"], x["credit_cap"]) for x in a] == [
        (x["make"], x["spot_cap"], x["credit_cap"]) for x in b
    ]
