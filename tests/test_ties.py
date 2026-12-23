"""Same state, same best forecast, different settlement (teaching order 2048)."""

import json

import pulp as lp
import pytest

from experiments import ties
from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.optimizer import MIP_TOL, formulate, optimize
from quarterplan.schema import Action, Shock


def test_distinct_first_actions_can_share_optimal_forecast_and_settle_differently():
    s = example("factory")
    # Opening Q2 after the first season of order 2048. Q2 actual demand is still hidden.
    state = State(cash=4432, due=62040, stock=(34, 166, 19))
    best = optimize(s, 1, state, 3)
    assert (best.required_cash, best.forecast_profit) == (0, 149070)
    realised = []
    for lite, air in ((2, 38), (8, 34)):
        first = [
            Action(make=0, spot=lite, credit=34 - lite),
            Action(make=0, spot=air, credit=166 - air),
            Action(make=221, spot=120, credit=108),
        ]
        f = formulate(s, 1, state, 3)
        for a, variables in zip(first, f.choices[0], strict=True):
            for v, x in zip(variables, (a.make, a.spot, a.credit), strict=True):
                f.model += v == x
        f.model.solve(
            lp.HiGHS(msg=False, threads=1, gapRel=0, gapAbs=0, mip_feasibility_tolerance=MIP_TOL)
        )
        assert f.model.sol_status == lp.LpSolutionOptimal
        assert round(lp.value(f.profit)) == best.forecast_profit
        _, row = execute(s, 1, state, first, Shock(spot=93, credit=84))
        realised.append((row["profit"], row["gap"]))
    assert realised == [(40904, 4228), (40268, 4276)]


def test_browser_examples_replay_both_full_schedules_and_first_split():
    table = ties.build()
    assert table == json.loads(ties.DATA.read_bytes())
    rows = {r["id"]: r for r in table["cases"]}
    assert len(rows) == 7
    assert all(bool(r["reference"]["gap"]) == bool(r["browser"]["gap"]) for r in rows.values())
    r = rows["2048"]
    assert r["first"] == 2 and r["profit"] == 149070
    assert r["reference"]["forecast"]["profit"] == r["browser"]["forecast"]["profit"] == 49424
    assert [
        b["contribution"] - a["contribution"]
        for a, b in zip(
            r["reference"]["realized"]["sales"], r["browser"]["realized"]["sales"], strict=True
        )
    ] == [144, 492, 0]


def test_missing_or_misidentified_decisions_cannot_claim_a_tie():
    raw = json.loads(ties.SOURCE.read_bytes())["records"][0]
    key = raw["id"], raw["policy"]
    source = ties.inputs({key})[key]
    with pytest.raises(ValueError, match="first differing"):
        ties.compare({**raw, "first": 6}, source, "highs")
    with pytest.raises(ValueError, match="Incomplete"):
        ties.compare({**raw, "browser": raw["browser"][:-1]}, source, "highs")
