"""The small-case oracle deliberately shares neither PuLP constraints nor the ledger."""

import itertools
import random

import pulp as lp
import pytest

from quarterplan.catalog import example
from quarterplan.ledger import State
from quarterplan.optimizer import SolveError, WindowModel, optimize
from quarterplan.schema import Demand, Period, Product, Scenario


def test_time_limit_incumbent_is_not_a_proven_optimum(monkeypatch):
    # PuLP can return "Optimal" plus "IntegerFeasible" on a HiGHS time limit.
    def stop_early(model, _solver):
        model.sol_status = lp.LpSolutionIntegerFeasible
        return lp.LpStatusOptimal

    monkeypatch.setattr(lp.LpProblem, "solve", stop_early)
    s = example("repayment")
    with pytest.raises(SolveError, match="未能证明"):
        optimize(s, 0, State.initial(s), 1)


def test_expired_deadline_is_not_treated_as_a_cash_problem():
    s = example("repayment")
    with pytest.raises(SolveError, match="时限"):
        optimize(s, 0, State.initial(s), 1, deadline=-1)


def test_forecast_rejects_a_corrupt_future_quarter_even_before_it_executes(monkeypatch):
    original = WindowModel.quantities

    def altered(self):
        actions = original(self)
        actions[1][0].make += 1000
        return actions

    monkeypatch.setattr(WindowModel, "quantities", altered)
    s = example("factory")
    with pytest.raises(SolveError, match="Q2.*产能"):
        optimize(s, 0, State.initial(s), 3)


def test_feasible_but_wrong_integer_profit_is_not_reported(monkeypatch):
    original = WindowModel.quantities

    def altered(self):
        actions = original(self)
        actions[0][0].spot += 1
        actions[0][0].credit -= 1
        return actions

    monkeypatch.setattr(WindowModel, "quantities", altered)
    s = example("repayment")
    with pytest.raises(SolveError, match="预计利润"):
        optimize(s, 0, State.initial(s), 1)


def oracle(s):
    (p,) = s.products

    def enumerate_plans(t, cash, due, stock, gap, profit):
        if t == len(s.periods):
            yield gap, -(profit - p.cost * stock)
            return
        q = s.periods[t]
        d = q.demands[0]
        for make, spot, credit in itertools.product(
            range(q.capacity // p.hours + 1), range(d.spot + 1), range(d.credit + 1)
        ):
            end = stock + make - spot - credit
            if end < 0:
                continue
            fee = p.setup if make else 0
            paid = cash + due - make * p.cost - fee
            balance = paid + spot * p.spot_price - q.debt - q.overhead - end * p.holding
            missing = max(gap, s.production_floor - paid, s.reserve - balance)
            earned = spot * (p.spot_price - p.cost) + credit * (p.credit_price - p.cost)
            yield from enumerate_plans(
                t + 1,
                balance,
                credit * p.credit_price,
                end,
                missing,
                profit + earned - fee - q.overhead - end * p.holding,
            )

    return min(enumerate_plans(0, s.cash, s.receivable, p.stock, 0, 0))


@pytest.mark.parametrize("seed", range(60))
def test_optimum_and_minimum_cash_match_exhaustive_enumeration(seed):
    draw = random.Random(seed).randint
    p = Product(
        name="X",
        cost=draw(2, 7),
        hours=draw(1, 2),
        setup=draw(0, 4),
        holding=draw(0, 3),
        stock=draw(0, 2),
        spot_price=draw(3, 9),
        credit_price=draw(4, 12),
    )
    periods = [
        Period(
            capacity=draw(0, 4),
            overhead=draw(0, 4),
            debt=draw(0, 6),
            demands=[Demand(spot=draw(0, 3), credit=draw(0, 3))],
        )
        for _ in range(2)
    ]
    s = Scenario(
        name="tiny",
        cash=draw(0, 18),
        reserve=draw(0, 7),
        receivable=draw(0, 5),
        production_floor=draw(0, 3),
        products=[p],
        periods=periods,
    )
    best = optimize(s, 0, State.initial(s), 2)
    assert (best.required_cash, -best.forecast_profit) == oracle(s)


@pytest.mark.parametrize("reserve,spot,profit,closing", [(0, 27, 7190, 50), (2000, 40, 6800, 2000)])
def test_hand_calculated_repayment(reserve, spot, profit, closing):
    s = example("repayment")
    s.reserve = reserve
    choice = optimize(s, 0, State.initial(s), 1)
    action = choice.actions[0]
    assert (action.make, action.spot, action.credit) == (100, spot, 100 - spot)
    assert choice.forecast_profit == profit
    assert s.cash - action.make * 100 + action.spot * 150 - 6000 == closing


def test_no_production_does_not_hide_cash_shortfall():
    s = example("repayment")
    s.periods[0].capacity = 0
    s.cash = 0
    s.reserve = 500
    choice = optimize(s, 0, State.initial(s), 1)
    assert choice.required_cash == 6500
    assert choice.actions[0].make == 0
