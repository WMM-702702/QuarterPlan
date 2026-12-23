"""Explain paired differences at the exact payment when one policy runs shortest."""

import argparse
import json
from pathlib import Path

from quarterplan.catalog import example
from quarterplan.research import METHODS, report
from quarterplan.schema import Request, Shock
from quarterplan.simulation import simulate

DATA = Path(__file__).resolve().parents[1] / "web/data/payments.json"


def payment_table(s, first, second):
    """The worst deficit in either plan chooses the quarter, then the settlement step."""
    if bool(first["summary"]["gap"]) == bool(second["summary"]["gap"]):
        raise ValueError("Exactly one plan must have a funding gap")
    failed = first if first["summary"]["gap"] else second
    gap = failed["summary"]["gap"]
    t = next(i for i, x in enumerate(failed["periods"]) if x["gap"] == gap)
    events = failed["periods"][t]["events"]
    pos, minimum = next(
        (j, k)
        for j, k in ((0, 0), (2, s.production_floor), (5, s.reserve))
        if k - events[j]["balance"] == gap
    )
    amounts = []
    for run in (first, second):
        ledger = run["periods"][t]["events"]
        values = [ledger[0]["balance"]] + [e["amount"] for e in ledger[1 : pos + 1]]
        if sum(values) != ledger[pos]["balance"]:
            raise ArithmeticError("Receipt and payment totals disagree with the ledger")
        amounts.append(values)
    if [max(0, minimum - sum(v)) for v in amounts] != [
        first["summary"]["gap"],
        second["summary"]["gap"],
    ]:
        raise ArithmeticError("Incorrect worst payment")
    return {"q": t + 1, "minimum": minimum, "amounts": amounts}


def paths():
    for group in report("floors"):
        for point in group["points"]:
            for method in METHODS:
                item = point["funding"][method]["example"]
                if item:
                    yield group["case"], point["reference"], point["floor"], method, item


def build():
    results = {}
    cache = {}
    for key, ref, selected, method, item in paths():
        tag = item["id"]
        s = example(key)
        shocks = [
            Shock(spot=a, credit=b) for a, b in zip(item["spot"], item["credit"], strict=True)
        ]
        pair = []
        for level, side in ((ref, "reference"), (selected, "selected")):
            run = simulate(
                Request(scenario=s, shocks=shocks, guard=level), method, decision_cache=cache
            )
            if any(run["summary"][k] != item[side][k] for k in ("profit", "gap")):
                raise ArithmeticError(
                    f"The order study differs from the rebuilt path: {tag} {level} {method}"
                )
            pair.append(run)
        result = payment_table(s, *pair)
        results[f"{tag}/{method}/{ref}/{selected}"] = result
        print(tag, method, ref, selected, result["q"], flush=True)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DATA)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = build()
    if args.check:
        if data != json.loads(args.out.read_bytes()):
            raise SystemExit("Incorrect payment breakdown")
    else:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(
            json.dumps(data, indent=None, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
            newline="\n",
        )
