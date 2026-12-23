"""Liquidity certificates for fixed decisions before orders are revealed."""

from time import monotonic

from .ledger import State, after_history, execute
from .optimizer import Decision, optimize
from .schema import ProtectionRequest, Scenario, Shock


def _evaluate(s: Scenario, start: int, initial: State, choice: Decision, pct: int) -> dict:
    state = initial
    rows = []
    smallest_margin = None
    limiting = None
    for t, actions in enumerate((choice.actions, *choice.future), start):
        state, r = execute(s, t, state, actions, Shock(spot=pct, credit=pct))
        for index, floor in ((0, 0), (2, s.production_floor), (5, s.reserve)):
            event = r["events"][index]
            margin = event["balance"] - floor
            if smallest_margin is None or margin < smallest_margin:
                smallest_margin = margin
                limiting = {
                    "q": t + 1,
                    "step": event["label"],
                    "balance": event["balance"],
                    "floor": floor,
                }
        rows.append(
            {
                "q": t + 1,
                "paid": r["events"][2]["balance"],
                "cash": r["cash"],
                "due": r["due"],
                "gap": r["gap"],
                "profit": r["profit"],
                "holding": r["holding"],
                "stock": sum(state.stock),
                "spot": sum(i["spot"] for i in r["items"]),
                "credit": sum(i["credit"] for i in r["items"]),
            }
        )
    return {
        "gap": max(row["gap"] for row in rows),
        "margin": smallest_margin,
        "limiting": limiting,
        "profit": sum(r["profit"] for r in rows),
        "rows": rows,
    }


def certificate(s: Scenario, start: int, initial: State, choice: Decision, floor: int) -> dict:
    # Higher order volumes can only add receipts or lower carrying cost for this fixed plan.
    # Binary search here uses independent ledger replay, not values of solver slack variables.
    def realized(pct):
        return _evaluate(s, start, initial, choice, pct)

    expected = realized(100)
    adverse = realized(floor)
    if expected["profit"] != choice.forecast_profit:
        raise ArithmeticError("计划利润和逐笔重放不一致")
    if expected["gap"]:
        threshold = None
    else:
        left, right = -1, 100
        while right - left > 1:
            mid = (left + right) // 2
            if realized(mid)["gap"]:
                left = mid
            else:
                right = mid
        threshold = right
    return {
        "nominal": expected,
        "stress": adverse,
        "threshold": threshold,
        "actions": [[a.model_dump() for a in row] for row in (choice.actions, *choice.future)],
        "variables": choice.variables,
        "constraints": choice.constraints,
    }


def protect(req: ProtectionRequest, *, budget: float | None = 12.0, engine="highs") -> dict:
    s = req.scenario
    t = len(req.history)
    state = after_history(req)
    deadline = monotonic() + budget if budget is not None else None
    fixed = optimize(s, t, state, req.horizon, deadline=deadline, engine=engine)
    cautious = (
        optimize(s, t, state, req.horizon, deadline=deadline, demand_floor=req.floor, engine=engine)
        if req.floor < 100
        else fixed
    )
    # Give the normal plan the most favourable possible cash tie-break. A solver's
    # arbitrary choice among equal-profit schedules must not inflate the benefit.
    initial_gap = _evaluate(s, t, state, fixed, req.floor)["gap"]
    reference = fixed
    if initial_gap > cautious.required_cash:
        reference = optimize(
            s,
            t,
            state,
            req.horizon,
            deadline=deadline,
            demand_floor=req.floor,
            tie_to=fixed,
            engine=engine,
        )
    regular = certificate(s, t, state, reference, req.floor)
    defended = certificate(s, t, state, cautious, req.floor)
    if regular["stress"]["gap"] != reference.required_cash and reference is not fixed:
        raise ArithmeticError("同利润方案的资金缺口与逐笔重放不一致")
    if not cautious.required_cash <= regular["stress"]["gap"] <= initial_gap:
        raise ArithmeticError("资金缺口对照顺序异常")
    if (
        defended["stress"]["gap"] != cautious.required_cash
        or regular["nominal"]["gap"] != fixed.required_cash
    ):
        raise ArithmeticError("规划的资金下限与逐笔重放不一致")
    return {
        "q": t + 1,
        "window": cautious.window,
        "floor": req.floor,
        "regular": regular,
        "protected": defended,
    }
