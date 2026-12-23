"""How much does the number of quarters planned ahead change the outcome?

Use the same markets as holdout.csv. The one- and three-quarter controls are
already there. Only simulate the other windows. Replanning never sees realised
orders from the future, even when the horizon reaches the end of the game.
"""

import argparse
import csv
import sys
from pathlib import Path
from time import monotonic

from experiments.holdout import N, design, make_request
from quarterplan.optimizer import SolveError
from quarterplan.simulation import simulate

FIELDS = ("id", "seed", "horizon", "status", "gap", "profit")


def extra_windows(case):
    return (2, 4) if case == "peak" else (2, 4, 5, 6)


def sample(spec, cache):
    tag, case, regime, seed = spec
    req = make_request(case, regime, seed)
    output = []
    for horizon in extra_windows(case):
        req.horizon = horizon
        row = {"id": tag, "seed": seed, "horizon": horizon}
        try:
            result = simulate(req, "rolling", decision_cache=cache)["summary"]
        except SolveError as exc:
            row["status"] = "unproven"
            print(tag, horizon, exc, file=sys.stderr, flush=True)
        else:
            row.update(
                status="shortfall" if result["gap"] else "feasible",
                gap=result["gap"],
                profit=result["profit"],
            )
        output.append(row)
    return output


def checkpoint(path, specs):
    with path.open(encoding="utf-8", newline="") as f:
        rows = csv.DictReader(f)
        if tuple(rows.fieldnames or ()) != FIELDS:
            raise ValueError("Mismatched CSV header")
        for index, (tag, case, _, seed) in enumerate(specs):
            for j, w in enumerate(extra_windows(case)):
                row = next(rows, None)
                if row is None and not j:
                    return index
                if row is None or (row["id"], int(row["seed"]), int(row["horizon"])) != (
                    tag,
                    seed,
                    w,
                ):
                    raise ValueError("Cannot resume an incomplete or different design")
                if row["status"] != "unproven":
                    int(row["profit"])
                    if int(row["gap"]) < 0 or row["status"] != (
                        "shortfall" if int(row["gap"]) else "feasible"
                    ):
                        raise ValueError("Invalid scenario result")
        if next(rows, None) is not None:
            raise ValueError("Unexpected additional observations")
    return len(specs)


def generate(dest, reps, resume):
    if not 1 <= reps <= N:
        raise ValueError("Choose 1..600 paths per group")
    if dest.exists() and not resume:
        raise FileExistsError("Choose a new destination or explicitly request --resume")
    specs = list(design(reps))
    first = checkpoint(dest, specs) if dest.exists() else 0
    start = monotonic()
    cache = {}
    with dest.open("a", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, lineterminator="\n")
        if not stream.tell():
            writer.writeheader()
        for i, spec in enumerate(specs[first:], first + 1):
            if len(cache) > 5000:
                cache.clear()
            writer.writerows(sample(spec, cache))
            stream.flush()
            if i == first + 1 or i % 8 == 0 or i == len(specs):
                elapsed = monotonic() - start
                print(
                    f"{i}/{len(specs)} {spec[0]} | elapsed {elapsed:.1f}s | {elapsed / (i - first):.2f}s per path",
                    flush=True,
                )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reps", type=int, default=1)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--resume", action="store_true")
    opts = parser.parse_args()
    generate(opts.out, opts.reps, opts.resume)
