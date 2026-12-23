"""The dashboard must never compare profit on different orders by accident."""

import pytest

from experiments.holdout import make_request
from experiments.sensitivity import FLOORS, METHODS, design_sweep
from quarterplan import research
from quarterplan.simulation import simulate


def test_sweep_reuses_holdout_and_has_no_repeated_endpoints():
    assert FLOORS == research.FLOORS and METHODS == research.METHODS
    specs = list(design_sweep(2))
    assert len({(tag, floor) for tag, _, _, _, floor in specs}) == 4 * 2 * 7
    assert sorted((*FLOORS, 80, 100)) == list(range(60, 101, 5))
    req = make_request("peak", "slump", 73100012)
    req.guard = 100
    reference = simulate(req, "rolling")
    for policy in METHODS:
        result = simulate(req, policy)
        assert result["summary"] | {"elapsed_ms": 0} == reference["summary"] | {"elapsed_ms": 0}
        assert result["periods"] == reference["periods"]


def records():
    holdout, sweep = [], []
    for i in range(3):
        meta = {"id": f"PS-{i}", "seed": 100 + i, "gap": 0, "status": "feasible"}
        for p in research.POLICIES:
            row = dict(
                meta,
                case="peak",
                regime="slump",
                policy=p,
                profit=10 * i,
                spot="65|73|89|99",
                credit="61|70|94|90",
            )
            if p == "rolling" and i == 1:
                row.update(status="shortfall", gap=500, profit=99999)
            holdout.append(row)
        for floor in FLOORS:
            for p in METHODS:
                row = dict(meta, floor=floor, policy=p, profit=10 * i + floor + i)
                if (i, floor, p) == (2, 75, "protected"):
                    row.update(status="unproven", profit="", gap="")
                sweep.append(row)
    return holdout, sweep


def test_reference_is_fixed_and_missing_results_are_not_compared():
    holdout, sweep = records()
    report = research.sensitivity_report(holdout, reversed(sweep))[0]
    levels = {p["floor"]: p for p in report["points"]}
    assert (report["count"], report["common"]) == (3, 1)
    assert levels[100]["guarded"] == levels[100]["protected"]
    assert levels[100]["guarded"]["gaps"] == 1
    assert levels[100]["guarded"]["paired"]["count"] == 2
    assert levels[80]["guarded"]["paired"]["ties"] == 3
    stats = levels[75]["protected"]
    assert stats["unproven"] == 1 and stats["gaps"] == 0
    assert stats["paired"] == {"count": 2, "median": 75.5, "wins": 2, "ties": 0}
    assert stats["common"] == {"count": 1, "median": 75, "wins": 1, "ties": 0}
    assert levels[75]["guarded"]["paired"]["count"] == 3


def test_funding_switch_uses_the_same_method_and_preserves_both_directions():
    h, s = records()
    next(r for r in h if r["id"] == "PS-0" and r["policy"] == "protected").update(
        status="shortfall", gap=50
    )
    next(
        r for r in s if r["id"] == "PS-1" and r["policy"] == "protected" and r["floor"] == 75
    ).update(status="shortfall", gap=500)
    point = next(p for p in research.sensitivity_report(h, s)[0]["points"] if p["floor"] == 75)
    x = point["funding"]["protected"]
    assert point["reference"] == 80
    assert (x["only"], x["other"], x["neither"], x["both"]) == (1, 1, 0, 0)
    # PS-2 is unresolved, and the earliest example is not the largest deficit.
    assert x["example"]["id"] == "PS-0"
    assert x["example"]["reference"]["gap"] == 50 and x["example"]["selected"]["gap"] == 0
    assert point["funding"]["guarded"]["both"] == 3


def test_published_85_percent_switch_replays_the_same_slump_orders():
    group = next(
        g for g in research.report("floors") if g["case"] == "factory" and g["regime"] == "slump"
    )
    switch = next(p for p in group["points"] if p["floor"] == 85)["funding"]["protected"]
    assert [switch[k] for k in ("both", "only", "other", "neither")] == [300, 55, 0, 245]
    assert switch["example"]["id"] == "FS-0021"
    assert switch["example"]["reference"]["gap"] == 9453
    assert switch["example"]["selected"]["profit"] == 228606


@pytest.mark.parametrize(
    "kind",
    ["missing", "duplicate", "seed", "id", "floor", "policy", "negative", "status", "holdout"],
)
def test_bad_pairing_is_rejected(kind):
    h, s = records()
    if kind == "missing":
        s.pop()
    elif kind == "duplicate":
        s[-1] = s[0]
    elif kind == "negative":
        s[0].update(gap=-1, status="shortfall")
    elif kind == "holdout":
        h[1]["spot"] = "86|74|85|90"
    else:
        s[0][kind] = 80
    with pytest.raises(ValueError):
        research.sensitivity_report(h, s)


def test_empty_intersection_has_no_invented_zero_profit():
    h, s = records()
    for r in h:
        if r["policy"] == "rolling":
            r.update(status="shortfall", gap=100)
    report = research.sensitivity_report(h, s)[0]
    assert report["common"] == 0
    assert all(pt["protected"]["common"]["median"] is None for pt in report["points"])
