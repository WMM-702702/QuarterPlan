"""Each branch is a feasible production commitment, not a script of invented outcomes."""

import csv
import json

import pytest

from experiments.holdout import OUT, design, make_request
from experiments.seasons import DATA, METHODS, estimate, menus
from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.schema import Action, Shock
from quarterplan.simulation import simulate

BANK = json.loads(DATA.read_bytes())
ORIGINAL = {tag: (case, regime, seed) for tag, case, regime, seed in design(2) if case == "peak"}


def test_opening_recommendations_use_no_realised_information():
    s = example("peak")
    assert BANK["scenario"] == s.model_dump()
    assert [game["id"] for game in BANK["games"]] == sorted(ORIGINAL)
    first = [x for _, x in menus(s)(0, State.initial(s))]
    for game in BANK["games"]:
        public = [{k: v for k, v in offer.items() if k != "actual"} for offer in game["nodes"][""]]
        assert public == first


@pytest.mark.parametrize("market", BANK["games"], ids=lambda market: market["id"])
def test_all_quarterly_choices_reconcile_with_the_full_ledger_and_holdout(market):
    plan = make_request(*ORIGINAL[market["id"]])
    s = plan.scenario
    assert [k.model_dump() for k in plan.shocks] == market["shocks"]
    assert (plan.horizon, plan.guard) == (BANK["horizon"], BANK["guard"])
    nodes = market["nodes"]
    leaves = {}
    visited = set()

    def walk(state, trail, history):
        t = len(trail)
        if t == len(s.periods):
            plan.manual = history
            run = simulate(plan, "manual")
            for j, row in enumerate(run["periods"]):
                actual = nodes[trail[:j]][int(trail[j])]["actual"]
                assert all(actual[k] == v for k, v in estimate(row).items())
                for kind in ("spot", "credit"):
                    assert actual[kind] == [item[kind] for item in row["items"]]
            leaves[trail] = (run["summary"]["gap"], run["summary"]["profit"])
            return
        visited.add(trail)
        offers = nodes[trail]
        assert sorted(m for o in offers for m in o["methods"]) == sorted(METHODS)
        assert len({json.dumps(o["actions"]) for o in offers}) == len(offers)
        for i, offer in enumerate(offers):
            actions = [Action(**a) for a in offer["actions"]]
            for key, pct in (("normal", 100), ("stress", plan.guard)):
                _, forecast = execute(s, t, state, actions, Shock(spot=pct, credit=pct))
                assert offer[key] == estimate(forecast)
                assert offer["payment"] == forecast["production"] + forecast["setup"]
                assert offer["hours"] == forecast["hours"]
            after, _ = execute(s, t, state, actions, plan.shocks[t])
            walk(after, trail + str(i), [*history, actions])

    walk(State.initial(s), "", [])
    assert visited == set(nodes)
    assert len(leaves) == market["count"]
    feasible = [profit for gap, profit in leaves.values() if not gap]
    assert len(feasible) == market["feasible"]
    assert leaves[market["best"]] == (0, max(feasible))
    with OUT.open(encoding="utf-8", newline="") as stream:
        fixed = {r["policy"]: r for r in csv.DictReader(stream) if r["id"] == market["id"]}
    for policy in METHODS:
        trail = ""
        while trail in nodes:
            i = next(i for i, offer in enumerate(nodes[trail]) if policy in offer["methods"])
            trail += str(i)
        assert leaves[trail] == (int(fixed[policy]["gap"]), int(fixed[policy]["profit"]))
