import pytest

from quarterplan.catalog import example
from quarterplan.schema import Action, RepairRequest, Request, Shock
from quarterplan.simulation import repair, simulate


def test_locked_reallocation_costs_210_not_1000():
    data = Request(scenario=example("repayment"))
    r = repair(RepairRequest(plan=data, quarter=1, policy="greedy"))
    assert r["edits"] == 14  # Seven units move: one cap goes up, the other down.
    assert r["before"]["gap"] == 1000
    assert r["before"]["profit"] - r["after"]["profit"] == 210
    assert r["after"]["cash"] == 50 and r["after"]["gap"] == 0
    assert r["after"]["items"][0]["make"] == 100


def test_repair_prioritizes_stability_over_higher_profit():
    s = example("repayment")
    manual = [[Action(make=100, spot=50, credit=50)]]
    data = Request(scenario=s, manual=manual)
    r = repair(RepairRequest(plan=data, quarter=1, policy="manual"))
    assert r["edits"] == 0
    assert r["before"] == r["after"]
    assert r["after"]["profit"] < simulate(data, "single")["summary"]["profit"]


def test_zero_cash_and_no_production_is_reported_not_fabricated():
    s = example("repayment")
    s.cash = 0
    r = repair(RepairRequest(plan=Request(scenario=s), quarter=1, policy="greedy"))
    assert r["after"]["gap"] == 6000 and r["edits"] == 0


def test_repair_sees_past_not_current_realizations():
    req = RepairRequest(plan=Request(scenario=example("peak")), quarter=2, policy="greedy")
    normal = repair(req)
    req.plan.shocks = [Shock(), Shock(spot=0), Shock(), Shock()]
    assert repair(req) == normal
    req.plan.shocks[0] = Shock(spot=0)
    assert repair(req)["before"]["events"][0] != normal["before"]["events"][0]


def test_invalid_reference():
    req = RepairRequest(plan=Request(scenario=example("peak")), quarter=1, policy="manual")
    with pytest.raises(ValueError):
        repair(req)


def test_buffered_forecast_does_not_mutate_input():
    req = Request(scenario=example("peak"), guard=100)
    before = req.model_dump()
    assert simulate(req, "rolling")["periods"] == simulate(req, "guarded")["periods"]
    req.guard = 80
    simulate(req, "guarded")
    assert req.scenario.model_dump() == before["scenario"]


def test_an_unfilled_commitment_is_not_an_edit():
    s = example("repayment")
    plan = Request(scenario=s, manual=[[Action(make=100, spot=70, credit=30)]])
    out = repair(RepairRequest(plan=plan, quarter=1, policy="manual"))
    item = out["after"]["items"][0]
    assert (item["spot_cap"], item["spot"]) == (70, 60)
    assert out["edits"] == 0 and out["before"] == out["after"]


@pytest.mark.parametrize("lock", [False, True])
@pytest.mark.parametrize("spot,credit", [(0, 0), (1, 4), (3, 0), (2, 1), (3, 3)])
@pytest.mark.parametrize("cash", [350, 775, 1500])
def test_edits_match_enumeration_including_caps_above_demand(lock, spot, credit, cash):
    s = example("repayment")
    s.cash, s.reserve, s.production_floor = cash, 90, 15
    p, q = s.products[0], s.periods[0]
    p.stock, p.holding, p.setup = 1, 12, 20
    q.capacity, q.debt = 5, 500
    q.demands[0].spot, q.demands[0].credit = spot, credit
    original = Action(make=4, spot=2, credit=3)
    plan = Request(scenario=s, manual=[[original]])
    out = repair(RepairRequest(plan=plan, quarter=1, policy="manual", lock_production=lock))
    # Enumerate every pair of commitments, even if one market has no buyers.
    alternatives = []
    for make in [4] if lock else range(6):
        paid = cash - make * 100 - (20 if make else 0)
        for a in range(make + 2):
            for b in range(make + 2 - a):
                x, y = min(a, spot), min(b, credit)
                remaining = 1 + make - x - y
                end = paid + 150 * x - 500 - 12 * remaining
                missing = max(0, 15 - paid, 90 - end)
                edits = abs(make - 4) + abs(a - 2) + abs(b - 3)
                value = end + 180 * y + 500 - cash - 100
                alternatives.append((missing, edits, -value))
    assert (out["after"]["gap"], out["edits"], -out["after"]["profit"]) == min(alternatives)
