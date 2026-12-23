import csv
from itertools import islice

import pytest

from experiments import attribution
from experiments.holdout import design
from experiments.report import ROOT, markets, model, reconstruction
from quarterplan.research import windows


def sample(file, count):
    with (ROOT / file).open(encoding="utf-8", newline="") as f:
        return list(islice(csv.DictReader(f), count))


@pytest.fixture
def groups():
    return markets(sample("holdout.csv", 20), list(design(1)))


def test_each_order_is_replayed_from_its_own_seed():
    rows = sample("holdout.csv", 20)
    for r in rows[:5]:
        r["spot"] = "100|100|100|100"
    with pytest.raises(ValueError, match="seed"):
        markets(rows, list(design(1)))


def test_review_rejects_a_different_source_before_writing(tmp_path):
    src = tmp_path / "private-study.csv"
    rows = sample("holdout.csv", 15)
    with src.open("w", encoding="utf-8", newline="") as dest:
        writer = csv.DictWriter(dest, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    dest = tmp_path / "attribution.csv"
    with pytest.raises(ValueError, match="holdout path: FS-0001"):
        attribution.generate(dest, 1, source=src)
    assert not dest.exists()


def test_rolling_length_and_filtering(groups):
    rows = sample("lookahead.csv", 12)
    regular, slump, factory, _ = windows(groups, rows)
    assert [r["horizon"] for r in regular["points"]] == [1, 2, 3, 4]
    assert [r["paired"]["median"] for r in regular["points"]] == [-10726, 0, 0, 0]
    assert regular["common"] == 1 and slump["common"] == 0
    assert factory["points"][0]["gaps"] == 0
    assert factory["points"][0]["paired"]["median"] is None
    assert factory["points"][2]["gaps"] == 1
    with pytest.raises(ValueError, match="duplicate"):
        windows(groups, [*rows, rows[0]])
    with pytest.raises(ValueError, match="Missing"):
        windows(groups, rows[:-1])
    rows[0]["status"] = "unproven"
    point = windows(groups, rows)[0]["points"][1]
    assert point["paired"]["count"] == 0 and point["unproven"] == 1 and point["gaps"] == 0


def test_switching_lookahead_reference_preserves_the_same_markets():
    groups = markets(sample("holdout.csv", 80), list(design(4)))
    for group in windows(groups, sample("lookahead.csv", 48), interactive=True):
        for point in group["points"]:
            h = point["horizon"]
            for ref, stats in point["vs"].items():
                reverse = group["points"][ref - 1]["vs"][h]
                assert (
                    stats["paired"]["count"] + stats["only"] + stats["other"] + stats["neither"]
                    == 4
                )
                assert stats["common"]["count"] == group["common"]
                assert stats["only"] == reverse["other"]
                for basis in ("paired", "common"):
                    if stats[basis]["median"] is not None:
                        assert stats[basis]["median"] == -reverse[basis]["median"]
                illustration = stats["example"]
                if stats["only"] + stats["other"]:
                    assert illustration["id"] == reverse["example"]["id"]
                    assert illustration["selected"] == reverse["example"]["reference"]
                    assert bool(illustration["selected"]["gap"]) != bool(
                        illustration["reference"]["gap"]
                    )
                else:
                    assert illustration is None


def test_earlier_means_strictly_before_first_breach(groups):
    rows = sample("attribution.csv", 20)
    stats = reconstruction(groups, rows)[1]["stats"]
    assert stats["rolling"]["earlier"] == 0  # 0 | 0 | 19 | 523; first breach Q3
    rows[7]["effects"] = "0|19|0|523"
    assert reconstruction(groups, rows)[1]["stats"]["rolling"]["earlier"] == 1
    rows[7]["effects"] = "0|19|0|524"
    with pytest.raises(ValueError, match="reconcile"):
        reconstruction(groups, rows)


def test_no_cross_policy_disagreement_on_the_unrestricted_bound(groups):
    rows = sample("attribution.csv", 20)
    rows[0]["upper"] = (
        "1"  # a failed plan uses the cash comparison, so its own sum still checks out
    )
    with pytest.raises(ValueError, match="Different starting bounds"):
        reconstruction(groups, rows)
    with pytest.raises(ValueError, match="Incomplete"):
        reconstruction(groups, rows[5:])


def test_formulation_recreates_the_problem_before_comparing_bounds():
    rows = sample("formulation.csv", 8)
    assert sum(g["count"] for g in model(rows, 1)) == 4
    with pytest.raises(ValueError, match="tolerance"):
        model([{**rows[0], "mip_feasibility_tolerance": "1e-6"}, *rows[1:]], 1)
    rows[0]["seconds"] = "nan"
    with pytest.raises(ValueError, match="Non-finite"):
        model(rows, 1)
    rows[0]["input_hash"] = "another instance"
    with pytest.raises(ValueError, match="inputs"):
        model(rows, 1)


def test_node_counts_are_not_a_substitute_for_wall_time():
    rows = sample("formulation.csv", 8)
    group = model(rows, 1)[0]
    assert [group[k]["median_nodes"] for k in ("base", "prefix")] == [138, 143]
    rows[0].update(seconds="0.1", nodes="180")
    rows[1].update(seconds="0.2", nodes="30")
    group = model(rows, 1)[0]
    assert group["fewer_nodes"] == group["slower_with_fewer"] == 1
    assert group["faster"] == 0
    rows[1]["seconds"] = "0.05"
    group = model(rows, 1)[0]
    assert group["prefix"]["median_nodes"] == 30
    assert group["slower_with_fewer"] == 0 and group["faster"] == 1


def test_conflicts_need_real_witnesses_and_stay_out_of_timing(tmp_path):
    rows = sample("numerical-pilot.csv", 8 * 10)
    with pytest.raises(ValueError, match="without a saved plan"):
        model(rows, 10, tmp_path, pilot=True)
    large = model(rows, 10, pilot=True)[-1]
    assert large["conflicts"] == ["F48-009", "F48-010"]
    assert large["both"] == 8 and large["faster"] <= 8
    selected = [r for r in rows if r["id"] == "F48-009" and r["form"] == "base"]
    selected[0]["seconds"] = "10000"
    assert model(rows, 10, pilot=True)[-1]["base"]["seconds"] == large["base"]["seconds"]
    selected[0].update(incumbent="171320", dual_upper="171320")
    with pytest.raises(ValueError, match="matching integer witness"):
        model(rows, 10, pilot=True)
