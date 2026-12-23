"""Enumerate feasible physical commitments independently of both PuLP and the ledger."""

import random

import pytest

from quarterplan.hindsight import Hindsight, review
from quarterplan.schema import Action, Demand, Period, Product, Request, Scenario, Shock


def scenarios(seed):
    rng = random.Random(seed)
    p = Product(
        name="A",
        cost=4,
        hours=1,
        stock=rng.randrange(2),
        holding=rng.randrange(3),
        setup=rng.randrange(5),
        spot_price=7,
        credit_price=9,
    )
    periods = [
        Period(
            capacity=2,
            overhead=rng.randrange(3),
            debt=rng.randrange(9),
            demands=[Demand(spot=rng.randrange(3), credit=rng.randrange(3))],
        )
        for _ in range(2)
    ]
    s = Scenario(
        name="tiny",
        cash=rng.randrange(5, 30),
        receivable=rng.randrange(3),
        reserve=rng.randrange(5),
        production_floor=rng.randrange(4),
        products=[p],
        periods=periods,
    )
    shocks = [
        Shock(spot=rng.choice((0, 65, 100, 150)), credit=rng.choice((50, 100, 200)))
        for _ in range(2)
    ]
    return s, shocks


def outcomes(s, shocks):
    p = s.products[0]

    def branch(t, actions, stock, cash, due, gap, profit):
        if t == len(shocks):
            yield tuple(actions), gap, profit - stock * p.cost
            return
        q = s.periods[t]
        d = q.demands[0]
        for x in range(q.capacity + 1):
            on_hand = stock + x
            cost = p.setup if x else 0
            paid = cash + due - p.cost * x - cost
            for a in range(on_hand + 1):
                for b in range(on_hand + 1 - a):
                    now = min(a, d.spot * shocks[t].spot // 100)
                    later = min(b, d.credit * shocks[t].credit // 100)
                    end = on_hand - now - later
                    closing = paid + now * p.spot_price - q.debt - q.overhead - p.holding * end
                    earnings = now * 3 + later * 5 - cost - p.holding * end - q.overhead
                    missing = max(gap, s.production_floor - paid, s.reserve - closing)
                    yield from branch(
                        t + 1,
                        actions + [(x, a, b)],
                        end,
                        closing,
                        later * 9,
                        missing,
                        profit + earnings,
                    )

    yield from branch(0, [], p.stock, s.cash, s.receivable, 0, 0)


@pytest.mark.parametrize("seed", range(30))
def test_every_fixed_prefix_matches_enumeration(seed):
    s, shocks = scenarios(seed)
    snapshot = s.model_dump()
    all_plans = list(outcomes(s, shocks))
    chosen, gap, profit = random.Random(77 + seed).choice(all_plans)
    actions = [[Action(make=x, spot=a, credit=b)] for x, a, b in chosen]
    h = Hindsight(s, shocks)
    trace = h.trace(actions)
    assert s.model_dump() == snapshot
    assert (trace["gap"], trace["profit"]) == (gap, profit)
    observed = [trace["initial"], *(step["after"] for step in trace["steps"])]
    for i, actual in enumerate(observed):
        remaining = [(g, v) for candidate, g, v in all_plans if candidate[:i] == chosen[:i]]
        expected = min(g for g, _ in remaining) if gap else max(v for g, v in remaining if not g)
        assert actual == expected
    for step in trace["steps"]:
        alt = step["alternative"]
        if not step["effect"]:
            assert alt is None
            continue
        prefix = chosen[: step["q"] - 1]
        other = prefix + tuple((r[0]["make"], r[0]["spot"], r[0]["credit"]) for r in alt["actions"])
        (outcome,) = [(g, v) for plan, g, v in all_plans if plan == other]
        assert (outcome[0] if gap else outcome[1]) == step["before"]
        rows = alt["contrast"]
        assert [r["q"] for r in rows] == list(range(step["q"], len(chosen) + 1))
        for row in rows:
            change = sum(c["margin"] for c in row["sales"]) + sum(row["saved"].values())
            assert change == row["free"]["profit"] - row["fixed"]["profit"]
        if not gap:
            assert sum(r["free"]["profit"] - r["fixed"]["profit"] for r in rows) == step["effect"]


@pytest.mark.parametrize("debt,base,cause", [(8, 0, 8), (18, 3, 15)])
def test_cash_is_lost_one_quarter_before_the_bill_arrives(debt, base, cause):
    p = Product(name="A", cost=1, hours=1, stock=1, spot_price=10, credit_price=15)
    s = Scenario(
        name="one unit",
        cash=0,
        products=[p],
        periods=[
            Period(capacity=0, demands=[Demand(spot=1, credit=1)]),
            Period(capacity=0, debt=debt, demands=[Demand(spot=0, credit=0)]),
        ],
    )
    r = review(Request(scenario=s, manual=[[Action(make=0, spot=0, credit=0)] for _ in range(2)]))
    assert (r["mode"], r["initial"], r["first_gap"], r["total"]) == ("gap", base, 2, cause)
    assert [x["effect"] for x in r["steps"]] == [cause, 0]
    diffs = r["steps"][0]["alternative"]["contrast"]
    assert r["steps"][0]["alternative"]["last_order"] is None
    assert [(row["free"]["gap"], row["fixed"]["gap"]) for row in diffs] == [(0, 0), (base, debt)]


def test_replanning_q3_costs_three_quarters_of_storage_to_sell_three_more_units():
    from quarterplan.catalog import example
    from quarterplan.hindsight import decisions
    from quarterplan.simulation import simulate

    scenario = example("factory")
    actual = simulate(Request(scenario=scenario), "rolling")
    plan = decisions(actual)
    result = review(Request(scenario=scenario, manual=plan), budget=None)
    stress = result["steps"][2]["alternative"]["last_order"]
    assert stress["spot"] == 100
    assert stress["fixed"]["points"][99:101] == [[319983, 0], [321182, 0]]
    assert stress["free"]["points"][99:101] == [[319909, 0], [321411, 0]]
    diffs = [
        b[0] - a[0]
        for a, b in zip(stress["fixed"]["points"], stress["free"]["points"], strict=True)
    ]
    assert diffs == [-470] * 27 + [-272] + [-74] * 72 + [229] * 101
    assert plan == decisions(actual)
    contrast = result["steps"][2]["alternative"]["contrast"]
    assert [r["q"] for r in contrast] == [3, 4, 5, 6]
    assert [r["free"]["profit"] - r["fixed"]["profit"] for r in contrast] == [-11, -13, -13, 266]
    assert sum(r["saved"]["holding"] for r in contrast) == -37
    assert contrast[-1]["sales"] == [
        {"spot": 2, "credit": 0, "margin": 148},
        {"spot": 1, "credit": 0, "margin": 118},
        {"spot": 0, "credit": 0, "margin": 0},
    ]
    assert contrast[-1]["free"]["cash"] - contrast[-1]["fixed"]["cash"] == result["total"] == 229


def test_locked_orders_can_turn_a_funded_plan_into_a_shortfall_without_reoptimizing():
    from quarterplan.catalog import example
    from quarterplan.simulation import simulate

    scenario = example("repayment")
    plan = [[Action(make=100, spot=30, credit=70)]]
    req = Request(scenario=scenario, manual=plan, shocks=[Shock(spot=125, credit=100)])
    contrast = review(req)["steps"][0]["alternative"]["last_order"]
    assert contrast["spot"] == 125
    assert contrast["fixed"]["caps"] == [30]
    assert contrast["free"]["caps"] == [27]
    for pct, point in enumerate(contrast["fixed"]["points"]):
        req.shocks[0].spot = pct
        check = simulate(req, "manual")["summary"]
        assert point == [check["profit"], check["gap"]]
    assert contrast["free"]["points"][44][1] == 100
    assert contrast["free"]["points"][45] == [7190, 0]


def test_high_orders_do_not_exceed_the_allowed_cap():
    p = Product(name="A", cost=1, hours=1, stock=100000, spot_price=3, credit_price=4)
    q = Period(capacity=100000, demands=[Demand(spot=100000, credit=0)])
    s = Scenario(name="legal commitments", cash=200000, products=[p], periods=[q])
    h = Hindsight(s, [Shock(spot=200)])
    r = h.trace([[Action(make=0, spot=100000, credit=0)]])
    assert r["initial"] == 200000 and r["total"] == 0
    with pytest.raises(ValueError, match="要复盘"):
        review(Request(scenario=s))
