"""Rebuild one forecast from settled history and export solver-readable LP files."""

from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

import pulp as lp

from .ledger import after_history, execute
from .optimizer import formulate, optimize
from .schema import Shock, WindowRequest
from .simulation import forecast_for


def _lp(model):
    # PuLP writes LP files by path, also supported by Pyodide's in-memory filesystem.
    with TemporaryDirectory(prefix="qp-") as folder:
        file = Path(folder) / "window.lp"
        model.writeLP(str(file))
        return file.read_text(encoding="ascii")


def inspect_window(req: WindowRequest, *, budget=10.0):
    start = len(req.history)
    state = after_history(req)
    s = forecast_for(req.scenario, req.policy, req.guard)
    horizon = 1 if req.policy == "single" else min(req.horizon, len(s.periods) - start)
    floor = req.guard if req.policy == "protected" else 100
    choice = optimize(
        s,
        start,
        state,
        horizon,
        demand_floor=floor,
        deadline=monotonic() + budget if budget is not None else None,
    )
    forecast = state
    periods = []
    for t, actions in enumerate((choice.actions, *choice.future), start):
        forecast, row = execute(s, t, forecast, actions, Shock())
        periods.append(row)

    rebuilt = formulate(s, start, state, horizon, demand_floor=floor)
    model = rebuilt.model
    model.name = f"QuarterPlan_{req.policy}_Q{start + 1}_to_Q{start + horizon}"
    funding = None
    gap = choice.required_cash
    if gap:
        rebuilt.support.upBound = None
        model.sense = lp.LpMinimize
        model.setObjective(lp.lpSum([rebuilt.support]))
        funding = _lp(model)
        rebuilt.support.bounds(gap, gap)

    # LP writers omit constant objective terms. Carry fixed overhead as a fixed
    # column so the objective read by another solver equals operating profit.
    model.sense = lp.LpMaximize
    income = lp.LpAffineExpression(rebuilt.profit)
    fixed = -int(income.constant)
    if fixed:
        income.constant = 0
        income -= model.add_variable("fixed_overhead", fixed, fixed)
    model.setObjective(income)
    return {
        "start": start + 1,
        "policy": req.policy,
        "horizon": horizon,
        "demand_floor": floor,
        "opening": {"cash": state.cash, "due": state.due, "stock": list(state.stock)},
        "profit": choice.forecast_profit,
        "required_cash": gap,
        "periods": periods,
        "funding_lp": funding,
        "profit_lp": _lp(model),
        "fixed_overhead": fixed,
    }
