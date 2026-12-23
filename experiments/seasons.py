"""Materialise four small decision trees for the offline classroom.

Each menu uses only today's public forecast and the balances left by the learner.
Apply the realised orders after choosing. Equal actions are a single branch even
when two or more policies recommend them. The best leaf is a hindsight comparison
within this menu, not an optimum over arbitrary integer production decisions.
"""

import argparse
import json
from functools import cache
from pathlib import Path

from experiments.holdout import FLOOR, HORIZON, design, make_request
from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.optimizer import optimize
from quarterplan.schema import Shock
from quarterplan.simulation import forecast_for

METHODS = ("single", "rolling", "guarded", "protected")
DATA = Path(__file__).resolve().parents[1] / "web/data/seasons.json"


def estimate(row):
    return {
        **{key: row[key] for key in ("profit", "cash", "gap", "due")},
        "stock": [item["stock"] for item in row["items"]],
    }


def menus(s):
    forecasts = {m: forecast_for(s, m, FLOOR) for m in METHODS}

    @cache
    def proposals(t, state):
        distinct = {}
        for m in METHODS:
            horizon = 1 if m == "single" else min(HORIZON, len(s.periods) - t)
            fixed = optimize(
                forecasts[m],
                t,
                state,
                horizon,
                demand_floor=FLOOR if m == "protected" else 100,
            ).actions
            key = tuple((a.make, a.spot, a.credit) for a in fixed)
            if key in distinct:
                distinct[key][1]["methods"].append(m)
                continue
            _, normal = execute(s, t, state, fixed, Shock())
            _, stress = execute(s, t, state, fixed, Shock(spot=FLOOR, credit=FLOOR))
            distinct[key] = (
                fixed,
                {
                    "methods": [m],
                    "actions": [a.model_dump() for a in fixed],
                    "normal": estimate(normal),
                    "stress": estimate(stress),
                    "hours": normal["hours"],
                    "payment": normal["setup"] + normal["production"],
                },
            )
        return list(distinct.values())

    return proposals


def tree(s, order_id, shocks, proposals):
    nodes = {}
    leaves = []

    def visit(state, trail, profit, gap):
        t = len(trail)
        if t == len(s.periods):
            leaves.append((gap, -profit, trail))
            return
        nodes[trail] = []
        for index, (actions, offer) in enumerate(proposals(t, state)):
            next_state, row = execute(s, t, state, actions, shocks[t])
            settled = {
                **estimate(row),
                "spot": [item["spot"] for item in row["items"]],
                "credit": [item["credit"] for item in row["items"]],
            }
            nodes[trail].append({**offer, "actual": settled})
            visit(next_state, trail + str(index), profit + row["profit"], max(gap, row["gap"]))

    visit(State.initial(s), "", 0, 0)
    return {
        "id": order_id,
        "shocks": [shock.model_dump() for shock in shocks],
        "nodes": nodes,
        "best": min(leaves)[2],
        "count": len(leaves),
        "feasible": sum(gap == 0 for gap, _, _ in leaves),
    }


def build():
    s = example("peak")
    proposals = menus(s)
    games = []
    for tag, case, regime, seed in sorted(design(2)):
        if case != "peak":
            continue
        market = make_request(case, regime, seed)
        game = tree(s, tag, market.shocks, proposals)
        games.append(game)
        print(f"{tag}: {game['feasible']}/{game['count']} feasible", flush=True)
    return {"scenario": s.model_dump(), "horizon": HORIZON, "guard": FLOOR, "games": games}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=DATA)
    p.add_argument("--check", action="store_true", help="Recompute and compare without overwriting")
    opts = p.parse_args()
    data = build()
    if opts.check:
        if data != json.loads(opts.out.read_bytes()):
            raise SystemExit(
                "Published exercise differs from this solve, check the solver version and ties"
            )
    else:
        opts.out.parent.mkdir(parents=True, exist_ok=True)
        opts.out.write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
            newline="\n",
        )
