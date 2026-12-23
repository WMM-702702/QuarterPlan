from pathlib import Path

import pytest

from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.schema import Action, Request, Shock
from quarterplan.simulation import compare, simulate


def test_readme_air_case_delays_output_without_changing_sales():
    path = Path(__file__).resolve().parents[1] / "docs/cases/q2-air.json"
    plan = Request.model_validate_json(path.read_bytes())
    assert plan.scenario == example("factory")
    late = simulate(plan, "manual")["periods"]
    early = simulate(plan, "rolling")["periods"]
    assert early[0]["items"][1]["stock"] == 137
    assert late[0]["items"][1]["stock"] == 0
    assert early[1]["events"][2]["balance"] == 1
    assert late[1]["capacity"] - late[1]["hours"] == 213
    assert late[1]["events"][2]["balance"] == -3214
    assert late[1]["gap"] == 3214
    for a, b in zip(early, late, strict=True):
        for x, y in zip(a["items"], b["items"], strict=True):
            assert (x["spot"], x["credit"]) == (y["spot"], y["credit"])


def test_late_payment_does_not_fund_current_production_or_debt():
    s = example("repayment")
    result = simulate(Request(scenario=s), "greedy")
    row = result["periods"][0]
    assert [e["balance"] for e in row["events"]] == [12000, 12000, 2000, 5000, 5000, -1000]
    assert row["profit"] == 7400
    assert row["due"] == 14400
    assert result["summary"]["gap"] == 1000


def test_short_sales_leave_unsold_inventory_and_unchanged_production():
    s = example("repayment")
    r = simulate(Request(scenario=s, shocks=[Shock(spot=34)]), "rolling")
    line = r["periods"][0]["items"][0]
    assert (line["make"], line["spot_cap"], line["spot"], line["credit"]) == (100, 27, 20, 73)
    assert (line["stock"], r["summary"]["gap"], r["periods"][0]["writeoff"]) == (7, 1000, 700)
    assert r["summary"]["profit"] == 6140


@pytest.mark.parametrize("policy", ["greedy", "single", "rolling", "guarded"])
def test_forecast_cannot_read_realizations(policy):
    s = example("peak")
    normal = simulate(Request(scenario=s), policy)["periods"]
    shocks = [Shock(), Shock(spot=5, credit=0), Shock(spot=10), Shock(credit=0)]
    changed = simulate(Request(scenario=s, shocks=shocks), policy)["periods"]
    assert normal[0] == changed[0]
    for old, new in zip(normal[1]["items"], changed[1]["items"]):
        assert all(old[k] == new[k] for k in ("make", "spot_cap", "credit_cap"))
    assert normal[1]["revenue"] != changed[1]["revenue"]


def test_manual_plan_respects_capacity_and_cannot_commit_stock_twice():
    s = example("repayment")
    with pytest.raises(ValueError, match="产能"):
        execute(s, 0, State.initial(s), [Action(make=101, spot=20, credit=80)], Shock())
    with pytest.raises(ValueError, match="库存"):
        execute(s, 0, State.initial(s), [Action(make=100, spot=21, credit=80)], Shock())


def test_rolling_one_is_single_and_full_window_reconciles():
    s = example("peak")
    results = compare(Request(scenario=s, horizon=1))
    assert results["single"]["periods"] == results["rolling"]["periods"]
    full = simulate(Request(scenario=s, horizon=4), "rolling")
    assert full["periods"][0]["forecast_profit"] == full["summary"]["profit"]
    assert full["summary"]["profit"] >= results["single"]["summary"]["profit"]
    assert full["summary"]["gap"] == 0


def test_manual_production_can_be_fixed_before_revealing_orders():
    s = example("repayment")
    req = Request(scenario=s, manual=[[Action(make=100, spot=20, credit=80)]])
    r = compare(req)
    assert r["manual"]["periods"] == r["greedy"]["periods"]
    assert r["manual"]["summary"]["gap"] == 1000
