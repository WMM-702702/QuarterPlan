"""Six-quarter financing exercise based on the public wristband practice rules."""

from typing import Annotated

import pulp as lp
from pydantic import Field

from .optimizer import SolveError, _engine
from .schema import Inputs, Money

LOT = 1000
INTEREST = 50  # Paid up front, per lot.
FEES = (30, 60, 80, 100)
TERM = 3
QUARTERS = range(1, 7)
MODES = ("none", "loan", "discount", "both")
Flow = Annotated[int, Field(ge=-100_000_000, le=100_000_000)]


class Funding(Inputs):
    cash: Money
    reserve: Money
    limit: int = Field(ge=0, le=200_000)
    net: list[Flow] = Field(min_length=6, max_length=6)
    due: list[Money] = Field(min_length=4, max_length=4)  # Q2 through Q5


def _ledger(case: Funding, loans: dict, early: dict) -> dict:
    """Replay whole-yuan transactions independently of the solver's cash constraints."""
    pending = dict(enumerate(case.due, 2))
    cash, debt, cost = case.cash, 0, 0
    rows = []
    for q in QUARTERS:
        opening = cash
        collected = pending.pop(q, 0)
        borrowed = loans.get(q, 0) * LOT
        interest = borrowed * INTEREST // LOT
        principal = loans.get(q - TERM, 0) * LOT
        debt += borrowed
        if not 0 <= debt <= case.limit or borrowed < 0:
            raise SolveError("借款额超出可用额度")
        debt -= principal
        bills = []
        face = fee = 0
        for due, available in pending.items():
            lots = early.get((q, due), 0)
            if not lots:
                continue
            amount = lots * LOT
            if not 0 < amount <= available:
                raise SolveError("提前收款超过可用应收款")
            pending[due] = available - amount
            charge = lots * FEES[due - q - 1]
            bills.append({"due": due, "face": amount, "fee": charge})
            face += amount
            fee += charge
        net = case.net[q - 1]
        cash += collected + borrowed - interest + face - fee + net - principal
        cost += fee + interest
        rows.append(
            {
                "q": q,
                "opening": opening,
                "collected": collected,
                "borrowed": borrowed,
                "interest": interest,
                "face": face,
                "fee": fee,
                "bills": bills,
                "net": net,
                "principal": principal,
                "debt": debt,
                "closing": cash,
            }
        )
    if debt or pending or cash + cost != case.cash + sum(case.due) + sum(case.net):
        raise SolveError("期末债务或收支未结清")
    low = min(rows, key=lambda r: r["closing"])
    gap = max(0, case.reserve - low["closing"])
    return {"rows": rows, "gap": gap, "low": low["q"], "cost": cost, "closing": cash}


def _plan(case: Funding, mode: str) -> dict:
    if mode == "none":
        return _ledger(case, {}, {})
    problem = lp.LpProblem("funding", lp.LpMinimize)
    loan = {}
    early = {}
    if mode in ("loan", "both") and case.limit >= LOT:
        # All eligible loans overlap at Q3; subsequent loans would mature past Q6.
        loan = {
            q: problem.add_variable(f"loan_{q}", 0, case.limit // LOT, lp.LpInteger)
            for q in range(1, 7 - TERM)
        }
        problem += lp.lpSum(loan.values()) <= case.limit // LOT
    if mode in ("discount", "both"):
        for due, amount in enumerate(case.due, 2):
            if amount < LOT:
                continue
            for q in range(1, due):
                early[q, due] = problem.add_variable(
                    f"bill_{q}_{due}", 0, amount // LOT, lp.LpInteger
                )
            problem += lp.lpSum(early[q, due] for q in range(1, due)) <= amount // LOT
    if not loan and not early:
        return _ledger(case, {}, {})
    gap = problem.add_variable("shortfall", 0, cat=lp.LpInteger)
    fees = lp.lpSum(INTEREST * x for x in loan.values()) + lp.lpSum(
        FEES[d - t - 1] * x for (t, d), x in early.items()
    )
    for q in QUARTERS:
        # After maturity only the fee remains. Before maturity the face amount is available.
        base = case.cash + sum(case.net[:q]) + sum(case.due[: q - 1])
        balance = (
            base
            + lp.lpSum((LOT * (q < t + TERM) - INTEREST) * x for t, x in loan.items() if t <= q)
            + lp.lpSum(
                (LOT * (q < d) - FEES[d - t - 1]) * x for (t, d), x in early.items() if t <= q
            )
        )
        problem += balance + gap >= case.reserve

    def minimize(expr):
        problem.setObjective(expr)
        with _engine("highs", 3.0) as engine:
            status = problem.solve(engine)
        if status != lp.LpStatusOptimal or problem.sol_status != lp.LpSolutionOptimal:
            raise SolveError("未能确认最小缺口和费用，请调整金额后重试")
        return round(lp.value(expr))

    shortfall = minimize(gap)
    problem += gap == shortfall
    cost = minimize(fees)
    result = _ledger(
        case,
        {k: round(v.value()) for k, v in loan.items()},
        {k: round(v.value()) for k, v in early.items()},
    )
    if (result["gap"], result["cost"]) != (shortfall, cost):
        raise SolveError("逐季对账结果与求解结果不符")
    return result


def funding(case: Funding) -> dict:
    return {mode: _plan(case, mode) for mode in MODES}
