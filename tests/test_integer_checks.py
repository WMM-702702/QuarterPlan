import pytest

from quarterplan.research import join_checks, model_report


def records():
    base = {
        "id": "F24-001",
        "seed": "810000",
        "input_hash": "same",
        "sku": "2",
        "periods": "4",
        "budget_s": "45",
        "highs": "1.16.1",
        "mip_feasibility_tolerance": "1e-07",
        "status": "kOptimal",
        "incumbent": "35",
        "dual_upper": "35",
        "lp_upper": "50",
        "seconds": "1",
        "nodes": "4",
    }
    models = [{**base, "form": "base"}, {**base, "form": "prefix", "lp_upper": "46"}]
    check = {
        "id": base["id"],
        "seed": base["seed"],
        "input_hash": "same",
        "target": "36",
        "status": "excluded",
        "better_profit": "",
        "better_plan": "",
        "seconds": "0.1",
        "budget_s": "45",
        "ortools": "9.14.6206",
    }
    return models, check


@pytest.mark.parametrize(
    "change",
    [
        {"input_hash": "other"},
        {"target": "35"},
        {"target": "37"},
        {"status": "unknown"},
        {"status": "better_optimal"},
        {"better_profit": "36"},
        {"seconds": "nan"},
        {"status": "better_feasible", "better_profit": "35", "better_plan": "[]"},
    ],
)
def test_wrong_input_cutoff_status_and_missing_witness_are_rejected(change):
    models, check = records()
    with pytest.raises(ValueError):
        join_checks(models, [{**check, **change}])


def test_undecided_is_not_an_exclusion_and_a_better_plan_invalidates_equal_scores():
    models, check = records()
    results = model_report(models, [check])[0]
    assert results["checks"] == {"excluded": 1, "undecided": 0, "better": []}
    assert results["both"] == 1
    check["status"] = "undecided"
    assert model_report(models, [check])[0]["checks"]["undecided"] == 1
    check.update(status="better_optimal", better_profit="36", better_plan="[[]]")
    improved = model_report(models, [check])[0]
    assert improved["checks"]["better"] == [check["id"]]
    assert improved["both"] == 0 and improved["base"]["seconds"] is None


def test_threshold_uses_the_higher_profit_even_if_the_other_run_timed_out():
    models, check = records()
    models[0].update(status="kTimeLimit", incumbent="31", dual_upper="40")
    result = model_report(models, [check])[0]
    assert result["both"] == 0 and result["checks"]["excluded"] == 1
    check["target"] = "32"
    with pytest.raises(ValueError, match="strongest profit"):
        join_checks(models, [check])
