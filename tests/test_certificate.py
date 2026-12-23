import json

import pytest
from pydantic import ValidationError

from quarterplan.browser import handle
from quarterplan.catalog import example
from quarterplan.protection import protect
from quarterplan.schema import Action, History, ProtectionRequest, Request, Shock


def test_integer_threshold_repayment():
    s = example("repayment")
    req = ProtectionRequest(scenario=s, floor=44)
    result = protect(req)
    original = result["regular"]
    assert original["threshold"] == 45
    assert original["stress"]["gap"] == 100
    assert original["stress"]["limiting"]["step"] == "到期还本"
    assert result["protected"]["stress"]["gap"] == 0
    assert result["protected"]["threshold"] <= 44


def test_impossible_cash_floor_is_reported():
    s = example("repayment")
    s.cash = 0
    s.periods[0].capacity = 0
    result = protect(ProtectionRequest(scenario=s))
    for key in ("protected", "regular"):
        assert result[key]["threshold"] is None
        assert result[key]["stress"]["gap"] == 6000
        assert result[key]["stress"]["margin"] == -6000


def test_every_order_can_disappear_when_liquidity_is_abundant():
    s = example("repayment")
    s.cash = 1_000_000
    assert protect(ProtectionRequest(scenario=s, floor=0))["protected"]["threshold"] == 0


def test_protected_and_reference_converge_at_full_orders():
    req = ProtectionRequest(scenario=example("peak"), floor=100, horizon=2)
    result = protect(req)
    assert result["regular"] == result["protected"]
    assert result["regular"]["nominal"] == result["regular"]["stress"]


def test_normal_profit_tie_has_the_least_adverse_cash_shortage():
    result = protect(ProtectionRequest(scenario=example("factory"), floor=80), budget=None)
    assert result["regular"]["nominal"]["profit"] == 122411
    assert result["regular"]["stress"]["gap"] == 42278
    assert result["protected"]["nominal"]["profit"] == 99562
    assert result["protected"]["stress"]["gap"] == 0
    assert result["protected"]["stress"]["margin"] == 3


def test_progress_uses_the_actual_requested_policy_set():
    plan = Request(scenario=example("repayment"), include_protected=True)
    updates = []
    result = json.loads(handle("solve", plan.model_dump_json(), lambda *args: updates.append(args)))
    assert updates == [(name, i, 5) for i, name in enumerate(result["result"])]
    assert result["result"]["protected"]["summary"]["gap"] == 0


def test_protection_replays_known_history_from_ledger():
    s = example("peak")
    history = [
        History(
            actions=[Action(make=100, spot=60, credit=40), Action(make=0, spot=0, credit=0)],
            actual=Shock(),
        )
    ]
    req = ProtectionRequest(scenario=s, history=history, horizon=1)
    first = protect(req)
    assert first["q"] == 2 and first["window"] == 1
    req.history[0].actual.spot = 5
    second = protect(req)
    assert first["regular"]["nominal"] != second["regular"]["nominal"]
    with pytest.raises(ValidationError):
        ProtectionRequest(scenario=s, history=history * 4)


@pytest.mark.parametrize("endpoint", ["validate", "solve", "protect", "repair"])
def test_browser_dispatcher_returns_valid_serializable_data(endpoint):
    s = example("repayment")
    plan = Request(scenario=s).model_dump()
    payload = {
        "protect": {"scenario": s.model_dump(), "floor": 44},
        "repair": {"plan": plan, "quarter": 1, "policy": "greedy"},
    }.get(endpoint, plan)
    result = json.loads(handle(endpoint, json.dumps(payload)))["result"]
    if endpoint == "solve":
        assert result["rolling"]["summary"]["profit"] == 7190
    else:
        assert result


def test_browser_bad_inputs_have_no_side_effects():
    assert "error" in json.loads(handle("unknown", "{}"))
    assert "error" in json.loads(handle("solve", "{"))
    assert "error" in json.loads(handle("validate", "x" * 66000))
