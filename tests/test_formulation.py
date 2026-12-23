import csv

import pytest

from experiments.counterexample import load, verify
from experiments.formulation import FIELDS, MIP_TOL, design, instance, pair, run
from quarterplan.catalog import example


def test_relaxation_bound_is_tighter_but_integer_optimum_unchanged():
    base, strong = pair(example("peak"), "toy", 0, 10, False)
    assert base["lp_upper"] > strong["lp_upper"] > 51889
    for row in (base, strong):
        assert row["mip_feasibility_tolerance"] == MIP_TOL
        assert row["status"] == "kOptimal"
        assert row["dual_upper"] == pytest.approx(row["incumbent"]) == 51889
        assert row["input_hash"] == base["input_hash"]
    assert strong["constraints"] > base["constraints"]


def test_design_balances_run_order_within_each_size():
    specs = list(design(6))
    assert len({item[3] for item in specs}) == len(specs)
    for n, t in {(i[1], i[2]) for i in specs}:
        assert sum(order for _, k, h, _, order in specs if (k, h) == (n, t)) == 3
    for _, n, t, seed, _ in specs:
        s = instance(n, t, seed)
        assert s == instance(n, t, seed)
        assert s.cash >= s.reserve + sum(q.debt + q.overhead for q in s.periods) + t * sum(
            p.stock * p.holding for p in s.products
        )


def test_benchmark_refuses_mixed_design_or_overwrite(tmp_path):
    dest = tmp_path / "experiment.csv"
    dest.write_text(
        "id,seed,budget_s,form,input_hash\nF24-001,810000,45,base,BAD\nF24-001,810000,45,prefix,BAD\n",
        encoding="utf-8",
    )
    with pytest.raises(FileExistsError):
        run(dest, 1, 45, 810000)
    with pytest.raises(ValueError, match="design changed"):
        run(dest, 1, 30, 810000, True)
    with pytest.raises(ValueError, match="Inputs changed"):
        run(dest, 1, 45, 810000, True)
    with dest.open(encoding="utf-8") as stream:
        assert len(list(csv.DictReader(stream))) == 2


def test_witness_disproves_smaller_bound_without_calling_a_solver(monkeypatch):
    import pulp as lp

    monkeypatch.setattr(lp.LpProblem, "solve", lambda *args: pytest.fail("must not solve"))
    plan = load()
    profit, checked = verify(plan)
    assert profit - 226330 == 4
    assert checked == [121, 299]
    # There is stock for this extra unit, but the spot market is full.
    plan[0][3].spot += 1
    with pytest.raises(ValueError, match="outside bounds: spot_q0_p3"):
        verify(plan)


def test_resume_requires_matching_numerical_settings(tmp_path):
    tag, n, t, seed, order = next(design(1))
    rows = pair(instance(n, t, seed), tag, seed, 30, order)
    rows[1]["mip_feasibility_tolerance"] = 1e-6
    dest = tmp_path / "mixed.csv"
    with dest.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    with pytest.raises(ValueError, match="tolerance changed"):
        run(dest, 1, 30, 810000, resume=True)
