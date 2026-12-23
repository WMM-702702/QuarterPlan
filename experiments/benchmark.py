"""Paired scenario replay. Run from repository root: python -m experiments.benchmark."""

import argparse
import csv
import random
from pathlib import Path
from statistics import median

from quarterplan.catalog import example
from quarterplan.schema import Request, Shock
from quarterplan.simulation import simulate

POLICIES = ("greedy", "single", "rolling", "guarded")


def trials(n=24, seed=2026):
    for index in range(n):
        rng = random.Random(seed + index)
        key = "factory" if index % 2 == 0 else "peak"
        s = example(key)
        # Public forecasts are fixed. Only the execution layer sees this paired path.
        path = [Shock(spot=rng.randint(60, 120), credit=rng.randint(60, 120)) for _ in s.periods]
        req = Request(scenario=s, shocks=path)
        for policy in POLICIES:
            summary = simulate(req, policy)["summary"]
            yield {
                "seed": seed + index,
                "case": key,
                "policy": policy,
                "spot_pct": "|".join(str(a.spot) for a in path),
                "credit_pct": "|".join(str(a.credit) for a in path),
                **{k: summary[k] for k in ["profit", "gap", "low", "cash", "stock", "sold"]},
            }


def report(rows):
    for p in POLICIES:
        group = [a for a in rows if a["policy"] == p]
        print(
            p,
            "n=",
            len(group),
            "median profit=",
            median(a["profit"] for a in group),
            "paths with funding gaps=",
            sum(a["gap"] > 0 for a in group),
        )
    pair = {}
    for r in rows:
        pair.setdefault(r["seed"], {})[r["policy"]] = r
    matched = [
        (k, p["rolling"]["profit"] - p["single"]["profit"])
        for k, p in pair.items()
        if not p["rolling"]["gap"] and not p["single"]["gap"]
    ]
    if matched:
        print(
            "jointly feasible=",
            len(matched),
            "rolling wins=",
            sum(d > 0 for _, d in matched),
            "losses=",
            sum(d < 0 for _, d in matched),
            "median paired delta=",
            median(d for _, d in matched),
            "worst (seed, delta)=",
            min(matched, key=lambda x: x[1]),
        )
    safe = [
        p["guarded"]["profit"] - p["rolling"]["profit"]
        for p in pair.values()
        if not p["rolling"]["gap"] and not p["guarded"]["gap"]
    ]
    if safe:
        print("guarded vs rolling jointly feasible=", len(safe), "median delta=", median(safe))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", type=int, default=24)
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--csv", type=Path)
    args = parser.parse_args()
    if args.runs < 1:
        parser.error("--runs must be positive")
    rows = list(trials(args.runs, args.seed))
    if args.csv:
        with args.csv.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=rows[0], lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
    report(rows)


if __name__ == "__main__":
    main()
