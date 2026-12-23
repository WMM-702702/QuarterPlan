"""Try to beat every point on the stock-profit curve by one yuan, with no jumps."""

import argparse
import csv
from pathlib import Path
from time import monotonic

import ortools

from experiments.independent import challenge
from quarterplan.catalog import example
from quarterplan.stock import stock_report


def targets(groups):
    for group in groups:
        horizon = group["horizon"]
        for step in group["steps"]:
            for cap in range(step["low"], step["high"] + 1):
                yield horizon, cap, step["profit"] + 1
        yield horizon, None, group["steps"][-1]["profit"] + 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path(__file__).with_name("stock.csv"))
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--limit", type=float, default=45)
    args = parser.parse_args()
    with args.source.open(encoding="utf-8", newline="") as f:
        groups = stock_report(csv.DictReader(f))
    factory = example("factory")
    challenges = list(targets(groups))
    args.out.parent.mkdir(exist_ok=True, parents=True)
    pending = []
    with args.out.open("x", encoding="utf-8", newline="") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(
            [
                "horizon",
                "cap",
                "target",
                "status",
                "better_profit",
                "seconds",
                "budget_s",
                "ortools",
            ]
        )
        for i, (horizon, cap, target) in enumerate(challenges, 1):
            start = monotonic()
            status, profit, _ = challenge(
                factory,
                target,
                args.limit,
                horizon=horizon,
                first_stock=None if cap is None else (1, cap),
            )
            writer.writerow(
                [
                    horizon,
                    cap,
                    target,
                    status,
                    profit,
                    round(monotonic() - start, 5),
                    args.limit,
                    ortools.__version__,
                ]
            )
            out.flush()
            if status != "excluded":
                pending.append((horizon, cap, target, status, profit))
            if i % 20 == 0 or cap is None or status != "excluded":
                print(
                    f"{i}/{len(challenges)} horizon={horizon} cap={cap} target={target} {status}",
                    flush=True,
                )
    if pending:
        raise RuntimeError(f"Unchecked stock optima: {pending}")


if __name__ == "__main__":
    main()
