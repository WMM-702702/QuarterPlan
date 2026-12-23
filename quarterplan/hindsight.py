"""Attribute liquidity shortfalls or profit lost by fixing one observed decision at a time.

This deliberately uses realised future orders. It is isolated from policy selection.
"""

from time import monotonic

from .ledger import State, execute
from .optimizer import Decision, optimize
from .schema import MAX_ORDERS, Action, Request, Scenario, Shock


def decisions(run: dict) -> list[list[Action]]:
    """Recover commitments, not sales, from an executed simulation."""
    return [
        [Action(make=i["make"], spot=i["spot_cap"], credit=i["credit_cap"]) for i in q["items"]]
        for q in run["periods"]
    ]


class Hindsight:
    """One realised market. Only policies on this exact path may share cached suffixes."""

    def __init__(self, scenario: Scenario, shocks: list[Shock] | None = None, *, engine="highs"):
        self.scenario = scenario.model_copy(deep=True)
        self.realized = self.scenario.model_copy(deep=True)
        self.engine = engine
        self.shocks = (
            [x.model_copy() for x in shocks]
            if shocks is not None
            else [Shock() for _ in scenario.periods]
        )
        self.cache: dict[tuple[int, State], Decision] = {}
        if len(self.shocks) != len(scenario.periods):
            raise ValueError("逐季复盘需要全部季度的实际订单比例")
        for q, shock in zip(self.realized.periods, self.shocks):
            for d in q.demands:
                # An observed market can exceed the application's legal order-cap range.
                d.spot = min(MAX_ORDERS, d.spot * shock.spot // 100)
                d.credit = min(MAX_ORDERS, d.credit * shock.credit // 100)

    def best(self, t: int, state: State, deadline=None) -> Decision:
        key = t, state
        if key not in self.cache:
            outcome = optimize(
                self.realized, t, state, len(self.shocks) - t, engine=self.engine, deadline=deadline
            )
            # Replay against original demand and actual shocks, not the transformed instance.
            check = state
            gap = profit = 0
            for i, actions in enumerate((outcome.actions, *outcome.future), t):
                check, row = execute(self.scenario, i, check, actions, self.shocks[i])
                profit += row["profit"]
                gap = max(gap, row["gap"])
            if (gap, profit) != (outcome.required_cash, outcome.forecast_profit):
                raise ArithmeticError("事后最优计划未通过逐季结算")
            self.cache[key] = outcome
        return self.cache[key]

    def _settle_tail(self, state: State, start: int, actions: list[list[Action]]) -> list[dict]:
        rows = []
        for t, batch in enumerate(actions, start):
            state, row = execute(self.scenario, t, state, batch, self.shocks[t])
            rows.append(row)
        return rows

    def _last_order(self, state, actions, rows, value):
        """Vary only last-period cash orders. Earlier settlements and all choices are fixed."""
        if len(rows) > 1:
            previous = rows[-2]
            state = State(
                previous["cash"], previous["due"], tuple(i["stock"] for i in previous["items"])
            )
        prior_profit = value - rows[-1]["profit"]
        points = []
        for pct in range(201):
            order = Shock(spot=pct, credit=self.shocks[-1].credit)
            _, last = execute(self.scenario, len(self.shocks) - 1, state, actions[-1], order)
            points.append([prior_profit + last["profit"], last["gap"]])
        if points[self.shocks[-1].spot] != [value, 0]:
            raise ArithmeticError("原订单与锁定计划的结算不符")
        return {"caps": [a.spot for a in actions[-1]], "points": points}

    def _contrast(self, t, state, actual, free, fixed, before, after, funding, test_orders):
        # Both tails use the same observed orders. They differ only in whether Q(t) is fixed.
        first = self._settle_tail(state, t, free)
        second = self._settle_tail(state, t, fixed)
        for rows, expected in ((first, before), (second, after)):
            all_rows = [*actual[:t], *rows]
            gap = max(r["gap"] for r in all_rows)
            value = gap if funding else sum(r["profit"] for r in all_rows)
            if value != expected or (not funding and gap):
                raise ArithmeticError("重排明细与锁定前后的金额不符")
        result = []
        for a, b in zip(first, second, strict=True):
            changes = []
            for product, x, y in zip(self.scenario.products, a["items"], b["items"], strict=True):
                spot, credit = x["spot"] - y["spot"], x["credit"] - y["credit"]
                margin = spot * (product.spot_price - product.cost) + credit * (
                    product.credit_price - product.cost
                )
                changes.append({"spot": spot, "credit": credit, "margin": margin})
            saved = {k: b[k] - a[k] for k in ("setup", "holding", "writeoff")}
            if sum(c["margin"] for c in changes) + sum(saved.values()) != a["profit"] - b["profit"]:
                raise ArithmeticError("逐款销售与费用变化无法解释利润差额")
            result.append(
                {
                    "q": a["q"],
                    "free": {k: a[k] for k in ("profit", "cash", "gap")},
                    "fixed": {k: b[k] for k in ("profit", "cash", "gap")},
                    "sales": changes,
                    "saved": saved,
                }
            )
        test = None
        if test_orders and not funding:
            # Both plans are funded in every preceding quarter; only the last gap can change.
            test = {
                "spot": self.shocks[-1].spot,
                "fixed": self._last_order(state, fixed, second, after),
                "free": self._last_order(state, free, first, before),
            }
        return result, test

    def trace(
        self, commitments: list[list[Action]], *, budget=None, progress=None, test_orders=False
    ) -> dict:
        if len(commitments) != len(self.shocks):
            raise ValueError("必须给出每个季度的实际决定")
        deadline = None if budget is None else monotonic() + budget
        states = [State.initial(self.scenario)]
        actual = []
        for t, actions in enumerate(commitments):
            state, row = execute(self.scenario, t, states[-1], actions, self.shocks[t])
            states.append(state)
            actual.append(row)
        gap = max(r["gap"] for r in actual)
        profit = sum(r["profit"] for r in actual)
        first = next((r["q"] for r in actual if r["gap"]), None)
        prefix_gap = prefix_profit = 0
        boundaries = []
        alternatives = []
        for t, row in enumerate(actual):
            if progress is not None:
                progress("hindsight", t, len(actual))
            if gap and prefix_gap == gap:
                # This breach has already happened. The original tail proves no more is needed.
                boundaries.append(gap)
                alternatives.append(None)
            else:
                optimum = self.best(t, states[t], deadline)
                funding = max(prefix_gap, optimum.required_cash)
                if funding > gap:
                    raise ArithmeticError("最少补款不能超过原方案的全程缺口")
                boundaries.append(funding if gap else prefix_profit + optimum.forecast_profit)
                alternatives.append(optimum)
            prefix_profit += row["profit"]
            prefix_gap = max(prefix_gap, row["gap"])
        boundaries.append(gap or profit)
        steps = []
        for t, opt in enumerate(alternatives):
            before, after = boundaries[t : t + 2]
            effect = after - before if gap else before - after
            if effect < 0:
                raise ArithmeticError("锁定更多决定后，可选范围不应扩大")
            detail = None
            if effect:
                free = [opt.actions, *opt.future]
                # After a binding payment is locked in, the observed tail is already sufficient.
                next_best = alternatives[t + 1] if t + 1 < len(alternatives) else None
                fixed = (
                    [commitments[t], next_best.actions, *next_best.future]
                    if next_best is not None
                    else commitments[t:]
                )
                contrast, test = self._contrast(
                    t, states[t], actual, free, fixed, before, after, bool(gap), test_orders
                )
                detail = {
                    **contrast[0]["free"],
                    "actions": [[a.model_dump() for a in batch] for batch in free],
                    "contrast": contrast,
                    "last_order": test,
                }
            steps.append(
                {
                    "q": t + 1,
                    "before": before,
                    "after": after,
                    "effect": effect,
                    "alternative": detail,
                }
            )
        total = abs(boundaries[0] - boundaries[-1])
        if sum(r["effect"] for r in steps) != total:
            raise ArithmeticError("各季影响与全期差额不匹配")
        return {
            "mode": "gap" if gap else "profit",
            "profit": profit,
            "gap": gap,
            "first_gap": first,
            "initial": boundaries[0],
            "total": total,
            "steps": steps,
        }


def review(req: Request, *, budget=18.0, progress=None, engine="highs") -> dict:
    if req.manual is None:
        raise ValueError("请先选择要复盘的方案")
    return Hindsight(req.scenario, req.shocks, engine=engine).trace(
        req.manual, budget=budget, progress=progress, test_orders=True
    )
