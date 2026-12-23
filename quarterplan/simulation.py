"""Compare policies on the same realized path. Re-plan only after each settlement."""

from time import monotonic, perf_counter

from .ledger import State, execute
from .optimizer import Decision, greedy, optimize
from .schema import Policy, RepairRequest, Request, Scenario, Shock


def forecast_for(scenario: Scenario, policy: Policy, guard: int) -> Scenario:
    """Only the guarded policy replaces the nominal forecast itself."""
    if policy != "guarded":
        return scenario
    forecast = scenario.model_copy(deep=True)
    for period in forecast.periods:
        for demand in period.demands:
            demand.spot = demand.spot * guard // 100
            demand.credit = demand.credit * guard // 100
    return forecast


def simulate(
    req: Request,
    policy: Policy,
    *,
    engine="highs",
    deadline=None,
    decision_cache: dict[tuple, Decision] | None = None,
) -> dict:
    s = req.scenario
    state = State.initial(s)
    forecast = forecast_for(s, policy, req.guard)
    # Repeated simulations may share identical public problem states. Future
    # realizations are never part of a decision, including when the cache is off.
    problem = forecast.model_dump_json() if decision_cache is not None else None
    rows = []
    start = perf_counter()
    for t in range(len(s.periods)):
        if policy == "greedy":
            choice = greedy(s, t, state)
        elif policy == "manual" and req.manual is not None:
            choice = Decision(req.manual[t])
        elif policy in ("rolling", "single", "guarded", "protected"):
            horizon = 1 if policy == "single" else min(req.horizon, len(s.periods) - t)
            floor = req.guard if policy == "protected" else 100
            key = (problem, t, state, horizon, floor, engine)
            if decision_cache is not None and key in decision_cache:
                choice = decision_cache[key]
            else:
                choice = optimize(
                    forecast,
                    t,
                    state,
                    horizon,
                    engine=engine,
                    deadline=deadline,
                    demand_floor=floor,
                )
                if decision_cache is not None:
                    decision_cache[key] = choice
        else:
            raise ValueError("缺少指定方案的决策数据")
        realized = req.shocks[t] if req.shocks else Shock()
        state, row = execute(s, t, state, choice.actions, realized)
        row.update(
            window=choice.window,
            forecast_profit=choice.forecast_profit,
            required_cash=choice.required_cash,
            variables=choice.variables,
            constraints=choice.constraints,
        )
        rows.append(row)
    items = [item for row in rows for item in row["items"]]
    capacity = sum(q.capacity for q in s.periods)
    available = sum(i["available_spot"] + i["available_credit"] for i in items)
    sold = sum(i["spot"] + i["credit"] for i in items)
    total = sum(r["profit"] for r in rows)
    # Independent identity: cash + receivables - opening assets + principal repayments.
    reconciled = (
        state.cash
        + state.due
        - s.cash
        - s.receivable
        - sum(p.stock * p.cost for p in s.products)
        + sum(q.debt for q in s.periods)
    )
    if total != reconciled:
        raise ArithmeticError("资金表与经营收益不一致")
    summary = {
        "profit": total,
        "revenue": sum(r["revenue"] for r in rows),
        "low": min(r["low"] for r in rows),
        "gap": max(r["gap"] for r in rows),
        "cash": state.cash,
        "due": state.due,
        "settled": state.cash + state.due,
        "stock": sum(state.stock),
        "sold": sold,
        "available": available,
        "produced": sum(i["make"] for i in items),
        "utilization": sum(r["hours"] for r in rows) / capacity if capacity else None,
        "coverage": sold / available if available else None,
        "elapsed_ms": round(1000 * (perf_counter() - start), 2),
    }
    return {"policy": policy, "summary": summary, "periods": rows}


def strategies(req: Request) -> list[Policy]:
    policies: list[Policy] = ["manual"] if req.manual is not None else []
    policies.extend(["greedy", "single", "rolling", "guarded"])
    if req.include_protected:
        policies.append("protected")
    return policies


def compare(req: Request, *, time_budget: float | None = 14.0, progress=None) -> dict:
    deadline = monotonic() + time_budget if time_budget is not None else None
    methods = strategies(req)
    output = {}
    for i, name in enumerate(methods):
        if progress is not None:
            progress(name, i, len(methods))
        output[name] = simulate(req, name, deadline=deadline)
    return output


def repair(req: RepairRequest) -> dict:
    """Replay only settled quarters. Compare both choices on today's public forecast."""
    plan = req.plan
    s = plan.scenario
    index = req.quarter - 1
    if index >= len(s.periods) or (req.policy == "manual" and not plan.manual):
        raise ValueError("未找到该季度的原方案")
    state = State.initial(s)
    for t in range(index + 1):
        actions = plan.manual[t] if req.policy == "manual" else greedy(s, t, state).actions
        if t < index:
            actual = plan.shocks[t] if plan.shocks else Shock()
            state, _ = execute(s, t, state, actions, actual)
    _, before = execute(s, index, state, actions, Shock())
    decision = optimize(
        s,
        index,
        state,
        1,
        reference=actions,
        lock_production=req.lock_production,
        deadline=monotonic() + 8,
    )
    _, after = execute(s, index, state, decision.actions, Shock())
    if after["gap"] != decision.required_cash:
        raise ArithmeticError("资金缺口与优化模型不符")
    edits = sum(
        abs(getattr(old, name) - getattr(new, name))
        for old, new in zip(actions, decision.actions)
        for name in ("make", "spot", "credit")
    )
    if edits != decision.edits or after["profit"] != decision.forecast_profit:
        raise ArithmeticError("调整量或利润与实际结算不符")
    return {"before": before, "after": after, "edits": decision.edits}
