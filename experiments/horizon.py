"""Cost of limited lookahead on deterministic forecasts, plus an optional CBC cross-check."""

import argparse

from quarterplan.catalog import EXAMPLES, example
from quarterplan.ledger import State
from quarterplan.optimizer import optimize
from quarterplan.schema import Request
from quarterplan.simulation import simulate


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cross-check", choices=["cbc", "gurobi"])
    args = parser.parse_args()
    for name in EXAMPLES:
        scenario = example(name)
        count = len(scenario.periods)
        initial = State.initial(scenario)
        best = optimize(scenario, 0, initial, count)
        if best.required_cash:
            raise ValueError("Comparison requires a feasible full-horizon reference")
        print(
            f"{name}: full horizon {best.forecast_profit:,} CNY; "
            f"{best.variables} variables, {best.constraints} constraints"
        )
        if args.cross_check:
            reference = optimize(scenario, 0, initial, count, engine=args.cross_check)
            if (best.required_cash, best.forecast_profit) != (
                reference.required_cash,
                reference.forecast_profit,
            ):
                raise ArithmeticError(f"Solvers disagreed for {name}")
            print(f"  {args.cross_check}: same optimum and funding requirement")
        for h in sorted({1, min(2, count), min(3, count), count}):
            req = Request(scenario=scenario, horizon=h)
            row = simulate(req, "rolling")["summary"]
            difference = best.forecast_profit - row["profit"]
            if row["gap"] or difference < 0 or (h == count and difference != 0):
                raise ArithmeticError(f"Unexpected comparison for {name}, horizon={h}")
            print(f"  lookahead={h}: profit={row['profit']:,}, difference={difference:,} CNY")


if __name__ == "__main__":
    main()
