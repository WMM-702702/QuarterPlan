"""An exported window must re-solve to operating profit, not just to a plausible schedule."""

import subprocess

import highspy as hp
import pytest

from quarterplan.catalog import example
from quarterplan.hindsight import decisions
from quarterplan.optimizer import MIP_TOL, cbc_solver
from quarterplan.schema import History, Request, Shock, WindowRequest
from quarterplan.simulation import simulate
from quarterplan.window import inspect_window


def read_back(text, tmp_path, expected, *, cbc=False):
    filename = tmp_path / "window.lp"
    filename.write_text(text, encoding="ascii")
    model = hp.Highs()
    for option, val in (
        ("output_flag", False),
        ("threads", 1),
        ("mip_rel_gap", 0.0),
        ("mip_abs_gap", 0.0),
        ("mip_feasibility_tolerance", MIP_TOL),
    ):
        model.setOptionValue(option, val)
    assert model.readModel(str(filename)) == hp.HighsStatus.kOk
    assert model.run() == hp.HighsStatus.kOk
    assert model.getModelStatus() == hp.HighsModelStatus.kOptimal
    assert model.getObjectiveValue() == pytest.approx(expected, abs=1e-4)
    if cbc:
        solver = cbc_solver()
        if not solver.available():
            pytest.skip("CBC binary is unavailable on this platform")
        subprocess.run(
            [solver.path, "window.lp", "-solve", "-solu", "window.sol", "-quit"],
            cwd=tmp_path,
            check=True,
            timeout=60,
            capture_output=True,
        )
        status = (tmp_path / "window.sol").read_text(encoding="ascii").splitlines()[0]
        assert status.startswith("Optimal")
        assert float(status.split()[-1]) == pytest.approx(expected, abs=1e-4)


@pytest.mark.parametrize("policy,profit", [("rolling", 122411), ("protected", 99562)])
def test_fixed_cost_is_preserved_by_export_and_both_readers(tmp_path, policy, profit):
    view = inspect_window(WindowRequest(scenario=example("factory"), policy=policy))
    assert view["funding_lp"] is None
    assert view["fixed_overhead"] == 61500
    assert view["profit"] == sum(q["profit"] for q in view["periods"]) == profit
    assert "fixed_overhead = 61500" in view["profit_lp"]
    read_back(view["profit_lp"], tmp_path, profit, cbc=True)


def test_minimum_funding_then_maximum_profit(tmp_path):
    s = example("repayment")
    s.reserve = 20000
    view = inspect_window(WindowRequest(scenario=s))
    assert view["fixed_overhead"] == 0
    assert view["required_cash"] == 11000
    assert view["profit"] == 3000
    read_back(view["funding_lp"], tmp_path, 11000, cbc=True)
    read_back(view["profit_lp"], tmp_path, 3000, cbc=True)


@pytest.mark.parametrize("policy", ["rolling", "guarded", "single", "protected"])
def test_only_settled_orders_determine_next_quarter(tmp_path, policy):
    s = example("peak")
    shocks = [Shock(spot=90, credit=78), Shock(), Shock(), Shock()]
    req = Request(scenario=s, shocks=shocks, horizon=2)
    original = simulate(req, policy)
    req.shocks[1] = Shock(spot=0, credit=15)
    req.shocks[2] = Shock(spot=120, credit=150)
    changed = simulate(req, policy)
    views = []
    for run in (original, changed):
        history = [History(actions=decisions(run)[0], actual=shocks[0])]
        step = inspect_window(WindowRequest(scenario=s, history=history, horizon=2, policy=policy))
        q1, q2 = run["periods"][:2]
        assert step["profit"] == q2["forecast_profit"]
        assert step["required_cash"] == q2["required_cash"]
        assert step["opening"] == {
            "cash": q1["cash"],
            "due": q1["due"],
            "stock": [x["stock"] for x in q1["items"]],
        }
        assert step["horizon"] == (1 if policy == "single" else 2)
        assert "make_q0_p0" not in step["profit_lp"]
        views.append(step)
    assert views[0] == views[1]
    read_back(views[0]["profit_lp"], tmp_path, views[0]["profit"])


def test_remaining_horizon_truncation_and_chinese_names(tmp_path):
    s = example("repayment")
    s.products[0].name = "测试产品 A（示例）"
    view = inspect_window(WindowRequest(scenario=s, horizon=8))
    assert view["horizon"] == 1 and view["start"] == 1
    assert view["profit_lp"].isascii() and "make_q0_p0" in view["profit_lp"]
    read_back(view["profit_lp"], tmp_path, 7190)
