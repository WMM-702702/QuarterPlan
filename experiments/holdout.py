"""Pre-specified paired tests. Each (case, regime, replication) shares an order path.

Default: 2 factories x 2 regimes x 600 independent paths. The sample size gives
about a four percentage point worst-case half-width for a 95% binomial interval
within each stratum. This describes the simulator, not real-world frequency.
"""

import argparse
import csv
import json
import random
import sys
from pathlib import Path
from statistics import median
from time import monotonic

from quarterplan.catalog import example
from quarterplan.optimizer import SolveError
from quarterplan.schema import Request, Shock
from quarterplan.simulation import simulate

CASES = ("peak", "factory")
REGIMES = ("regular", "slump")
POLICIES = ("greedy", "single", "rolling", "guarded", "protected")
BASE_SEED = 73_000_000
N = 600
HORIZON = 3
FLOOR = 80
OUT = Path(__file__).with_name("holdout.csv")
FIELDS = [
    "id",
    "case",
    "regime",
    "seed",
    "spot",
    "credit",
    "policy",
    "status",
    "profit",
    "gap",
    "minimum",
    "unsold",
]


def design(reps=N):
    for index in range(reps):
        for c, case in enumerate(CASES):
            for r, regime in enumerate(REGIMES):
                tag = f"{case[0].upper()}{regime[0].upper()}-{index + 1:04d}"
                yield tag, case, regime, BASE_SEED + c * 1_000_000 + r * 100_000 + index


def make_request(case, regime, seed):
    s = example(case)
    rng = random.Random(seed)
    n = len(s.periods)
    start = rng.randrange(n - 1) if regime == "slump" else -2
    shocks = []
    for t in range(n):
        lo, hi = (60, 80) if t in (start, start + 1) else (85, 115)
        shocks.append(Shock(spot=rng.randint(lo, hi), credit=rng.randint(lo, hi)))
    return Request(scenario=s, shocks=shocks, horizon=HORIZON, guard=FLOOR)


def sample(spec, cache):
    tag, case, regime, seed = spec
    req = make_request(case, regime, seed)
    prefix = {
        "id": tag,
        "case": case,
        "regime": regime,
        "seed": seed,
        "spot": "|".join(str(a.spot) for a in req.shocks),
        "credit": "|".join(str(a.credit) for a in req.shocks),
    }
    rows = []
    for policy in POLICIES:
        row = {**prefix, "policy": policy}
        try:
            result = simulate(req, policy, decision_cache=cache)
        except SolveError as error:
            print(f"{tag}/{policy}: {error}", file=sys.stderr, flush=True)
            rows.append({**row, "status": "unproven"})
            continue
        summary = result["summary"]
        row.update(
            status="shortfall" if summary["gap"] else "feasible",
            profit=summary["profit"],
            gap=summary["gap"],
            minimum=summary["low"],
            unsold=summary["stock"],
        )
        rows.append(row)
    return rows


def summarize(rows):
    by_path = {}
    for row in rows:
        bucket = by_path.setdefault(row["id"], {})
        if row["policy"] in bucket:
            raise ValueError("Duplicate path and policy")
        bucket[row["policy"]] = row
    if any(set(group) != set(POLICIES) for group in by_path.values()):
        raise ValueError("Incomplete paired observations")
    reports = []
    for case in CASES:
        for regime in REGIMES:
            group = [
                g
                for g in by_path.values()
                if g["rolling"]["case"] == case and g["rolling"]["regime"] == regime
            ]
            if not group:
                continue
            results = {}
            for policy in POLICIES:
                data = [g[policy] for g in group]
                diffs = [
                    int(g[policy]["profit"]) - int(g["rolling"]["profit"])
                    for g in group
                    if g[policy]["status"] == g["rolling"]["status"] == "feasible"
                ]
                results[policy] = {
                    "shortfalls": sum(row["status"] == "shortfall" for row in data),
                    "unproven": sum(row["status"] == "unproven" for row in data),
                    "paired": len(diffs),
                    "median_profit_delta": median(diffs) if diffs else None,
                }
            reports.append({"case": case, "regime": regime, "n": len(group), "results": results})
    return reports


def generate(dest: Path, reps: int, resume=False):
    if not 1 <= reps <= 10000:
        raise ValueError("--reps must be in [1,10000]")
    if dest.exists() and not resume:
        raise FileExistsError("Choose a new --out or resume the same run with --resume")
    specs = list(design(reps))
    previous = 0
    if resume and dest.exists():
        with dest.open(newline="", encoding="utf-8") as src:
            data = list(csv.DictReader(src))
        summarize(data)
        previous = len(data) // len(POLICIES)
        if previous > len(specs) or any(
            (r["id"], r["case"], r["regime"], int(r["seed"])) != specs[i // len(POLICIES)]
            for i, r in enumerate(data)
        ):
            raise ValueError("Resume file does not match design")
    cache = {}
    start = monotonic()
    with dest.open("a", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=FIELDS, lineterminator="\n")
        if not previous:
            writer.writeheader()
        for step, spec in enumerate(specs[previous:], previous + 1):
            if len(cache) > 4000:
                cache.clear()
            writer.writerows(sample(spec, cache))
            stream.flush()
            if step % 10 == 0 or step == previous + 1 or step == len(specs):
                elapsed = monotonic() - start
                print(
                    f"{step}/{len(specs)} | {spec[0]} | elapsed {elapsed:.1f}s | {elapsed / (step - previous):.2f}s per path",
                    flush=True,
                )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--reps", type=int, default=N, help="independent paths per case and regime")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--summary-only", action="store_true")
    parser.add_argument("--replay", help="rerun one paired path, e.g. FR-0001")
    opts = parser.parse_args()
    if opts.replay:
        spec = next((item for item in design(opts.reps) if item[0] == opts.replay.upper()), None)
        if spec is None:
            parser.error("unknown replay id")
        print(json.dumps(sample(spec, {}), ensure_ascii=False, indent=2))
        return
    if not opts.summary_only:
        generate(opts.out, opts.reps, opts.resume)
    with opts.out.open(newline="", encoding="utf-8") as stream:
        print(json.dumps(summarize(csv.DictReader(stream)), ensure_ascii=False))


if __name__ == "__main__":
    main()
