"""Independent execution model. No solver or future information is used here."""

from dataclasses import dataclass

from .schema import Action, PlanningRequest, Scenario, Shock


@dataclass(frozen=True)
class State:
    cash: int
    due: int
    stock: tuple[int, ...]

    @classmethod
    def initial(cls, s: Scenario):
        return cls(s.cash, s.receivable, tuple(p.stock for p in s.products))


def after_history(req: PlanningRequest) -> State:
    """Replay only observed orders and commitments, never the test path ahead."""
    state = State.initial(req.scenario)
    for i, entry in enumerate(req.history):
        state, _ = execute(req.scenario, i, state, entry.actions, entry.actual)
    return state


def execute(s: Scenario, t: int, state: State, actions: list[Action], actual: Shock):
    """Settle committed caps. A shortfall remains visible; never silently add credit."""
    q = s.periods[t]
    if len(actions) != len(s.products):
        raise ValueError("生产计划与产品数不一致")
    used = sum(p.hours * a.make for p, a in zip(s.products, actions))
    if used > q.capacity:
        raise ValueError(f"Q{t + 1} 超出可用产能 {used - q.capacity:,} 小时")
    lines = []
    setup = variable = holding = immediate = due = book_cost = 0
    for i, (p, a, d) in enumerate(zip(s.products, actions, q.demands)):
        available = state.stock[i] + a.make
        if a.spot + a.credit > available:
            raise ValueError(
                f"Q{t + 1} {p.name} 承诺超过可交付库存 {a.spot + a.credit - available} 件"
            )
        spot_available = d.spot * actual.spot // 100
        credit_available = d.credit * actual.credit // 100
        spot, credit = min(a.spot, spot_available), min(a.credit, credit_available)
        end = available - spot - credit
        setup += p.setup if a.make else 0
        variable += a.make * p.cost
        holding += p.holding * end
        immediate += spot * p.spot_price
        due += credit * p.credit_price
        book_cost += (spot + credit) * p.cost
        lines.append(
            {
                "name": p.name,
                "initial": state.stock[i],
                "make": a.make,
                "spot_cap": a.spot,
                "credit_cap": a.credit,
                "spot": spot,
                "credit": credit,
                "available_spot": spot_available,
                "available_credit": credit_available,
                "stock": end,
                "hours": p.hours * a.make,
                "revenue": spot * p.spot_price + credit * p.credit_price,
            }
        )
    stock = tuple(line["stock"] for line in lines)
    events = []
    balance = state.cash
    for label, amount in (
        ("期初现金", 0),
        ("收回上季货款", state.due),
        ("开工与生产", -variable - setup),
        ("现款销售到账", immediate),
        ("仓储与固定费用", -holding - q.overhead),
        ("到期还本", -q.debt),
    ):
        balance += amount
        events.append({"label": label, "amount": amount, "balance": balance})
    # Last-period inventory has no resale market in this training model.
    writeoff = sum(n * p.cost for n, p in zip(stock, s.products)) if t == len(s.periods) - 1 else 0
    profit = immediate + due - book_cost - setup - holding - q.overhead - writeoff
    low = min(e["balance"] for e in events)
    return State(balance, due, stock), {
        "q": t + 1,
        "items": lines,
        "events": events,
        "revenue": immediate + due,
        "profit": profit,
        "cash": balance,
        "due": due,
        "low": low,
        "production": variable,
        "setup": setup,
        "holding": holding,
        "writeoff": writeoff,
        "hours": used,
        "capacity": q.capacity,
        "gap": max(0, -low, s.reserve - balance, s.production_floor - events[2]["balance"]),
    }
