"""Reconstruct each inventory experiment from actual production and order decisions."""

from itertools import groupby

from pydantic import TypeAdapter

from .catalog import example
from .ledger import State, execute
from .schema import Action, Shock


def stock_report(rows):
    factory = example("factory")
    plans = TypeAdapter(list[list[Action]])
    groups = []
    for horizon, batch in groupby(rows, key=lambda r: int(r["horizon"])):
        if horizon not in (3, 6):
            raise ValueError("Unknown inventory horizon")
        steps = []
        previous = None
        for raw in batch:
            cap = int(raw["cap"]) if raw["cap"] else None
            if cap != previous:
                raise ValueError("Missing or overlapping inventory interval")
            actions = plans.validate_json(raw["plan"])
            if len(actions) != horizon:
                raise ValueError("Wrong number of factory periods")
            state = State.initial(factory)
            periods = []
            for t, decisions in enumerate(actions):
                state, q = execute(factory, t, state, decisions, Shock())
                if q["gap"] or any(
                    line["spot"] != line["spot_cap"] or line["credit"] != line["credit_cap"]
                    for line in q["items"]
                ):
                    raise ValueError("Plan cannot be settled as recorded")
                periods.append(
                    {
                        **{
                            k: q[k]
                            for k in (
                                "profit",
                                "setup",
                                "holding",
                                "hours",
                                "capacity",
                                "cash",
                                "due",
                            )
                        },
                        "items": [
                            {
                                k: line[k]
                                for k in ("name", "initial", "make", "spot", "credit", "stock")
                            }
                            for line in q["items"]
                        ],
                    }
                )
            profit = sum(q["profit"] for q in periods)
            used = periods[0]["items"][1]["stock"]
            if used != int(raw["used"]) or (cap is not None and used > cap):
                raise ValueError("Invalid inventory interval")
            if profit != int(raw["profit"]) or (steps and profit > steps[-1]["profit"]):
                raise ValueError("Inconsistent inventory profit")
            steps.append(
                {
                    "low": used,
                    "high": used if cap is None else cap,
                    "profit": profit,
                    "periods": periods,
                }
            )
            previous = used - 1
        if previous != -1:
            raise ValueError("Missing zero stock case")
        groups.append({"horizon": horizon, "steps": steps[::-1]})
    if [g["horizon"] for g in groups] != [3, 6]:
        raise ValueError("Missing or repeated inventory study")
    return groups
