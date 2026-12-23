from experiments.holdout import CASES, POLICIES, REGIMES, design, make_request, summarize
from quarterplan.simulation import simulate


def test_sampling_plan_is_balanced_and_separate_from_tutorial():
    specs = list(design())
    assert len(specs) == len({s[0] for s in specs}) == len({s[3] for s in specs}) == 2400
    assert not {s[3] for s in specs}.intersection(range(2026, 2050))
    for case in CASES:
        for regime in REGIMES:
            assert sum(1 for _, c, r, _ in specs if (c, r) == (case, regime)) == 600
    for _, case, regime, seed in list(design(3)):
        req = make_request(case, regime, seed)
        bad = [t for t, d in enumerate(req.shocks) if d.spot <= 80 and d.credit <= 80]
        if regime == "regular":
            assert not bad
        else:
            assert len(bad) == 2 and bad[1] == bad[0] + 1


def test_memo_matches_independent_runs_and_respects_changed_inputs():
    cache = {}
    req = make_request("peak", "regular", 123)
    req.horizon = 1
    for policy in ("single", "guarded", "protected"):
        fast = simulate(req, policy, decision_cache=cache)["periods"]
        plain = simulate(req, policy)["periods"]
        assert fast == plain
    req.scenario.reserve = 56000
    req.guard = 70
    assert (
        simulate(req, "protected", decision_cache=cache)["periods"]
        == simulate(req, "protected")["periods"]
    )


def test_report_never_counts_shortfall_or_timeout_as_funded_profit():
    rows = []
    for i, status in enumerate(("feasible", "shortfall", "unproven")):
        for p in POLICIES:
            rows.append(
                {
                    "id": str(i),
                    "case": "peak",
                    "regime": "slump",
                    "policy": p,
                    "profit": 40 if not i or p == "rolling" else 9000,
                    "status": "feasible" if p == "rolling" else status,
                }
            )
    res = summarize(rows)[0]["results"]["protected"]
    assert res == {"shortfalls": 1, "unproven": 1, "paired": 1, "median_profit_delta": 0}
