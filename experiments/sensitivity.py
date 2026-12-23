"""Paired sensitivity study, reusing the holdout paths, not an extra validation set.

Only new floor values are solved. The original 80% rows and the common 100%
policy (rolling) are joined from holdout.csv when building the published report.
"""

import argparse
import csv
import sys
from pathlib import Path
from time import monotonic

from experiments.holdout import N, design, make_request
from quarterplan.optimizer import SolveError
from quarterplan.simulation import simulate

FLOORS = (60, 65, 70, 75, 85, 90, 95)
METHODS = ("guarded", "protected")
FIELDS = ("id", "seed", "floor", "policy", "status", "gap", "profit")


def design_sweep(reps):
    for floor in FLOORS:
        for tag, case, regime, seed in design(reps):
            yield tag, case, regime, seed, floor


def sample(spec, cache):
    tag, case, regime, seed, floor = spec
    req = make_request(case, regime, seed)
    req.guard = floor
    rows = []
    for method in METHODS:
        row = {"id": tag, "seed": seed, "policy": method, "floor": floor}
        try:
            r = simulate(req, method, decision_cache=cache)["summary"]
        except SolveError as error:
            print(tag, floor, method, error, file=sys.stderr, flush=True)
            row["status"] = "unproven"
        else:
            row.update(
                status="shortfall" if r["gap"] else "feasible", gap=r["gap"], profit=r["profit"]
            )
        rows.append(row)
    return rows


def checkpoint(dest, specs):
    with dest.open(newline="", encoding="utf-8") as src:
        reader = csv.DictReader(src)
        if tuple(reader.fieldnames or ()) != FIELDS:
            raise ValueError("Mismatched CSV header")
        count = 0
        for idx, row in enumerate(reader):
            if idx // 2 >= len(specs):
                raise ValueError("More rows than expected")
            tag, _, _, seed, floor = specs[idx // 2]
            if (row["id"], int(row["seed"]), row["policy"], int(row["floor"])) != (
                tag,
                seed,
                METHODS[idx % 2],
                floor,
            ):
                raise ValueError("Cannot resume a different design")
            if row["status"] != "unproven":
                int(row["profit"])
                if row["status"] != ("shortfall" if int(row["gap"]) else "feasible"):
                    raise ValueError("Invalid result")
            count += 1
        if count % 2:
            raise ValueError("Missing half of a pair")
        return count // 2


def generate(dest, reps=N, resume=False):
    if not 1 <= reps <= N:
        raise ValueError("Use 1 to 600 paths per group")
    if dest.exists() and not resume:
        raise FileExistsError("Choose a new --out or use --resume for the same run")
    specs = list(design_sweep(reps))
    previous = checkpoint(dest, specs) if dest.exists() else 0
    cache = {}
    start = monotonic()
    with dest.open("a", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=FIELDS, lineterminator="\n")
        if out.tell() == 0:
            writer.writeheader()
        for i, spec in enumerate(specs[previous:], previous + 1):
            if len(cache) > 5000:
                cache.clear()
            writer.writerows(sample(spec, cache))
            out.flush()
            if i == previous + 1 or i % 10 == 0 or i == len(specs):
                elapsed = monotonic() - start
                print(
                    f"{i}/{len(specs)} | floor={spec[-1]} {spec[0]} | elapsed {elapsed:.1f}s | {elapsed / (i - previous):.3f}s per pair",
                    flush=True,
                )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path, default=Path(__file__).with_suffix(".csv"))
    p.add_argument("--reps", type=int, default=N)
    p.add_argument("--resume", action="store_true")
    args = p.parse_args()
    generate(args.out, args.reps, args.resume)
