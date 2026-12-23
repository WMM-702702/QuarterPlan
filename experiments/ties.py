"""Rebuild the first split between recorded native and browser plans, retaining both."""

import argparse
import csv
import json
from pathlib import Path

import pulp as lp

from quarterplan.catalog import example
from quarterplan.ledger import State, execute
from quarterplan.optimizer import _check_forecast, _engine, formulate, optimize
from quarterplan.schema import Action, Shock

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "tie-actions.json"
DATA = ROOT.parent / "web/data/ties.json"


def inputs(keys):
    result = {}
    for name, key, spot, credit in (
        ("paired", "seed", "spot_pct", "credit_pct"),
        ("holdout", "id", "spot", "credit"),
    ):
        with (ROOT / (name + ".csv")).open(encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream):
                tag = row[key], row["policy"]
                if tag not in keys:
                    continue
                if tag in result:
                    raise ValueError(f"Duplicate order: {tag}")
                result[tag] = (
                    row["case"],
                    [
                        Shock(spot=int(a), credit=int(b))
                        for a, b in zip(row[spot].split("|"), row[credit].split("|"), strict=True)
                    ],
                    int(row["profit"]),
                    int(row["gap"]),
                )
    if result.keys() != keys:
        raise ValueError("A paired order is missing")
    return result


def decode(raw, scenario):
    if len(raw) != len(scenario.periods) or any(len(x) != len(scenario.products) for x in raw):
        raise ValueError("Incomplete schedule")
    return [[Action(make=qty, spot=a, credit=b) for qty, a, b in row] for row in raw]


def fixed_optimum(s, t, opening, w, floor, actions, best, engine):
    # Only fix the disputed quarter. Re-plan the rest without using the realized orders.
    f = formulate(s, t, opening, w, demand_floor=floor)
    f.support.bounds(best.required_cash, best.required_cash)
    for action, variables in zip(actions, f.choices[0], strict=True):
        for var, value in zip(variables, (action.make, action.spot, action.credit), strict=True):
            f.model += var == value
    with _engine(engine, 60) as solver:
        status = f.model.solve(solver)
    if status != lp.LpStatusOptimal or f.model.sol_status != lp.LpSolutionOptimal:
        raise ArithmeticError("Could not prove the optimum with this first action")
    if abs(lp.value(f.profit) - best.forecast_profit) > 1e-4:
        raise ArithmeticError("This action does not achieve the unrestricted optimum")
    plan = f.quantities()
    if plan[0] != actions:
        raise ArithmeticError("The solver changed the disputed action")
    _check_forecast(s, t, opening, plan, floor, best.forecast_profit, best.required_cash)


def settle(s, t, opening, actions, orders):
    _, row = execute(s, t, opening, actions, orders)
    result = {k: row[k] for k in ("profit", "cash", "due", "gap", "holding", "hours")}
    result["sales"] = []
    for p, item in zip(s.products, row["items"], strict=True):
        contribution = (
            item["revenue"]
            - p.cost * (item["spot"] + item["credit"])
            - p.holding * item["stock"]
            - (p.setup if item["make"] else 0)
            - (p.cost * item["stock"] if t + 1 == len(s.periods) else 0)
        )
        result["sales"].append(
            {"contribution": contribution, **{k: item[k] for k in ("spot", "credit", "stock")}}
        )
    if sum(x["contribution"] for x in result["sales"]) - s.periods[t].overhead != row["profit"]:
        raise ArithmeticError("Product contributions do not add up")
    return result


def compare(record, source, engine):
    key, shocks, profit, gap = source
    s = example(key)
    policy = record["policy"]
    if policy not in ("rolling", "protected"):
        raise ValueError("Unexpected comparison policy")
    if (record["reference_profit"], record["reference_gap"]) != (profit, gap):
        raise ValueError("Reference record differs from the published table")
    plans = {name: decode(record[name], s) for name in ("reference", "browser")}
    opening = State.initial(s)
    for t, (a, b) in enumerate(zip(*plans.values(), strict=True)):
        if a != b:
            break
        opening, _ = execute(s, t, opening, a, shocks[t])
    else:
        raise ValueError("Plans do not differ")
    if t + 1 != record["first"]:
        raise ValueError("Wrong first differing quarter")
    w = min(3, len(s.periods) - t)
    floor = 80 if policy == "protected" else 100
    best = optimize(s, t, opening, w, demand_floor=floor, engine=engine)
    if (best.required_cash, best.forecast_profit) != (
        record["required_cash"],
        record["forecast_profit"],
    ):
        raise ArithmeticError("Recorded forecast does not match the unrestricted optimum")
    out = {
        "id": record["id"],
        "case": key,
        "policy": policy,
        "first": t + 1,
        "window": w,
        "profit": best.forecast_profit,
        "required": best.required_cash,
        "opening": {"cash": opening.cash, "due": opening.due, "stock": list(opening.stock)},
        "shocks": [x.model_dump() for x in shocks],
    }
    for name, plan in plans.items():
        fixed_optimum(s, t, opening, w, floor, plan[t], best, engine)
        state = State.initial(s)
        total = missing = 0
        for j, (actions, orders) in enumerate(zip(plan, shocks, strict=True)):
            state, row = execute(s, j, state, actions, orders)
            total += row["profit"]
            missing = max(missing, row["gap"])
        if (total, missing) != (record[name + "_profit"], record[name + "_gap"]):
            raise ArithmeticError("Execution differs from the recorded totals")
        out[name] = {
            "actions": [[a.model_dump() for a in row] for row in plan],
            "forecast": settle(s, t, opening, plan[t], Shock()),
            "realized": settle(s, t, opening, plan[t], shocks[t]),
            "profit": total,
            "gap": missing,
        }
    return out


def build(engine="highs"):
    raw = json.loads(SOURCE.read_bytes())
    records = raw["records"]
    keys = {(r["id"], r["policy"]) for r in records}
    if not records or len({r["id"] for r in records}) != len(records):
        raise ValueError("Missing or duplicated replay case")
    paths = inputs(keys)
    return {
        "versions": raw["versions"],
        "cases": [compare(r, paths[r["id"], r["policy"]], engine) for r in records],
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--engine", choices=("highs", "cbc"), default="highs")
    p.add_argument("--out", type=Path, default=DATA)
    p.add_argument(
        "--check", action="store_true", help="Validate the saved exercise without changing it"
    )
    args = p.parse_args()
    table = build(args.engine)
    for result in table["cases"]:
        print(
            result["id"],
            result["policy"],
            "Q" + str(result["first"]),
            "same required cash and profit:",
            result["required"],
            result["profit"],
            flush=True,
        )
    if args.check:
        if json.loads(args.out.read_bytes()) != table:
            raise SystemExit("Published comparison differs from the reproduced one")
    else:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(
            json.dumps(table, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
            newline="\n",
        )
