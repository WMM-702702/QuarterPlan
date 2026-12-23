import csv
import json

import pytest

from experiments.stock import frontier
from quarterplan.catalog import example
from quarterplan.research import ROOT, report
from quarterplan.stock import stock_report


def load_rows():
    with (ROOT / "stock.csv").open(encoding="utf-8", newline="") as src:
        return list(csv.DictReader(src))


def test_inventory_intervals_reconstruct_all_caps_and_factory_profit():
    for study, count, zero, high, switch in zip(
        report("stock"), (31, 30), (120692, 318997), (122411, 321411), (99, 100), strict=True
    ):
        steps = study["steps"]
        assert len(steps) == count
        rows = {cap: row for row in steps for cap in range(row["low"], row["high"] + 1)}
        assert list(rows) == list(range(138))
        assert rows[0]["profit"] == rows[switch - 1]["profit"] == zero
        assert rows[switch]["profit"] > zero
        assert rows[136]["low"] == 128
        assert rows[136]["profit"] == rows[128]["profit"] == high - 3
        assert rows[137]["profit"] == high
        assert rows[0]["periods"][0]["items"][2]["stock"] > 0
        assert rows[0]["periods"][1]["items"][1]["make"] > 0
        assert rows[137]["periods"][1]["items"][1]["make"] == 0


def test_first_jump_uses_actual_optimal_stock_not_the_old_limit():
    stream = frontier(example("factory"), 3, 1)
    assert [
        (r["cap"], r["used"], r["profit"]) for r in (next(stream), next(stream), next(stream))
    ] == [(None, 137, 122411), (136, 128, 122408), (127, 126, 122394)]


def test_extra_inventory_is_worth_the_net_of_next_period_and_holding():
    for g in report("stock"):
        prior, best = g["steps"][-2:]
        assert best["periods"][0]["holding"] - prior["periods"][0]["holding"] == 45
        assert [
            b["profit"] - a["profit"]
            for a, b in zip(prior["periods"], best["periods"], strict=True)
        ] == [-45, 48] + [0] * (g["horizon"] - 2)


def test_independent_challenge_exists_for_every_cap_and_unrestricted_case():
    with (ROOT / "stock-checks.csv").open(encoding="utf-8", newline="") as stream:
        checks = list(csv.DictReader(stream))
    expected = []
    for g in report("stock"):
        for step in g["steps"]:
            expected.extend(
                (g["horizon"], str(n), step["profit"] + 1)
                for n in range(step["low"], step["high"] + 1)
            )
        expected.append((g["horizon"], "", g["steps"][-1]["profit"] + 1))
    assert len(checks) == len(expected) == 278
    assert [(int(c["horizon"]), c["cap"], int(c["target"])) for c in checks] == expected
    assert all(c["status"] == "excluded" and not c["better_profit"] for c in checks)


@pytest.mark.parametrize(
    "fault",
    [
        "interval",
        "missing",
        "duplicate",
        "profit",
        "quantity",
        "hours",
        "demand",
        "horizon",
        "incomplete",
    ],
)
def test_inventory_rejects_altered_record(fault):
    rows = load_rows()
    if fault == "interval":
        rows[1]["cap"] = "135"
    elif fault == "missing":
        rows.pop(1)
    elif fault == "duplicate":
        rows.insert(1, dict(rows[0]))
    elif fault == "profit":
        rows[1]["profit"] = "122409"
    elif fault == "quantity":
        rows[1]["used"] = "136"
    elif fault in ("hours", "demand"):
        plan = json.loads(rows[0]["plan"])
        if fault == "hours":
            plan[0][1]["make"] += 100
        else:
            plan[0][1]["credit"] += 1
        rows[0]["plan"] = json.dumps(plan)
    elif fault == "horizon":
        rows[0]["horizon"] = "6"
    else:
        rows.pop()
    with pytest.raises(ValueError):
        stock_report(rows)
