import json

from experiments.practice import OUTPUT, pack
from quarterplan.schema import Request
from quarterplan.simulation import simulate


def test_all_practice_states_use_real_ledgers_and_contain_full_optimum():
    bank = json.loads(OUTPUT.read_text(encoding="utf-8"))
    assert bank == pack()
    assert set(bank) == {"cash", "stock", "line"}
    for group in bank.values():
        for case in group:
            points = case["points"]
            assert [p["x"] for p in points] == list(range(points[0]["x"], points[-1]["x"] + 1))
            for pt in points:
                req = Request.model_validate(
                    {"scenario": case["scenario"], "manual": pt["actions"]}
                )
                outcome = simulate(req, "manual")["summary"]
                assert (outcome["profit"], outcome["gap"], outcome["cash"]) == (
                    pt["profit"],
                    pt["gap"],
                    pt["cash"],
                )


def test_teaching_examples_have_exact_integer_breakpoints():
    bank = json.loads(OUTPUT.read_text(encoding="utf-8"))
    debt = bank["cash"][0]["points"]
    assert [(p["x"], p["profit"], p["gap"]) for p in (debt[0], debt[6], debt[7])] == [
        (20, 7400, 1000),
        (26, 7220, 100),
        (27, 7190, 0),
    ]
    carry = bank["stock"][0]["points"]
    assert [p["profit"] for p in carry[39:42]] == [11745, 11800, 11795]
    setup = bank["line"][2]["points"]
    assert [(p["x"], p["profit"]) for p in setup[-2:]] == [(50, 5150), (51, 5145)]
