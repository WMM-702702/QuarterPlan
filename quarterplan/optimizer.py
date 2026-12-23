"""Fixed-charge lot sizing with capacity, cash timing and two payment terms."""

from contextlib import contextmanager
from dataclasses import dataclass
from time import monotonic

import pulp as lp

from .ledger import State, execute
from .schema import Action, Scenario, Shock

# Match the default LP feasibility tolerance. See the numerical study in docs/experiments.md.
MIP_TOL = 1e-7


class SolveError(RuntimeError):
    pass


@dataclass
class Decision:
    actions: list[Action]
    forecast_profit: int | None = None
    required_cash: int | None = None
    variables: int = 0
    constraints: int = 0
    window: int = 1
    edits: int | None = None
    future: tuple[list[Action], ...] = ()


def greedy(s: Scenario, start: int, state: State) -> Decision:
    """Fill orders by contribution per machine-hour, spending only available cash."""
    q = s.periods[start]
    plan = [Action(make=0, spot=0, credit=0) for _ in s.products]
    stock = list(state.stock)
    cash, hours = max(state.cash + state.due, 0), q.capacity
    offers = []
    for i, p in enumerate(s.products):
        for side in ("spot", "credit"):
            margin = getattr(p, side + "_price") - p.cost
            offers.append((margin / p.hours, i, side, margin))
    for _, i, side, margin in sorted(offers, key=lambda item: -item[0]):
        p, a = s.products[i], plan[i]
        demand = getattr(q.demands[i], side)
        existing = min(stock[i], demand)
        stock[i] -= existing
        startup = p.setup if a.make == 0 else 0
        make = min(demand - existing, hours // p.hours, max(0, cash - startup) // p.cost)
        if make and margin * make > startup:
            cash -= make * p.cost + startup
            hours -= make * p.hours
            a.make += make
        else:
            make = 0
        setattr(a, side, existing + make)
    return Decision(plan)


def cbc_solver(limit=60.0):
    # A full PuLP 3 installation ships a binary; newer releases use the system CBC.
    path = getattr(getattr(lp, "PULP_CBC_CMD", None), "pulp_cbc_path", None)
    # CBC's bundled Windows build can stall in its threaded mode, even at 1.
    return lp.COIN_CMD(path=path, msg=False, timeLimit=limit, gapRel=0, gapAbs=0, threads=0)


@contextmanager
def _engine(name: str, limit: float):
    if name == "highs":
        yield lp.HiGHS(
            msg=False,
            timeLimit=limit,
            gapRel=0,
            gapAbs=0,
            threads=1,
            random_seed=0,
            mip_feasibility_tolerance=MIP_TOL,
        )
    elif name == "cbc":
        solver = cbc_solver(limit)
        if not solver.available():
            raise SolveError("当前环境没有 CBC，请用源码版安装完整 PuLP 或切换到 HiGHS")
        yield solver
    elif name == "gurobi":
        try:
            import gurobipy as gp
        except ImportError as exc:
            raise SolveError("请先安装 gurobipy 并配置有效授权，或使用默认的 HiGHS") from exc
        try:
            with gp.Env(params={"OutputFlag": 0}) as env:
                solver = lp.GUROBI(env=env, msg=False, timeLimit=limit, gapRel=0, Threads=1, Seed=0)
                try:
                    yield solver
                finally:
                    if solver.model is not None:
                        solver.close()
        except gp.GurobiError as exc:
            raise SolveError(f"Gurobi 错误 {exc.errno}，请核对本机授权或使用默认的 HiGHS") from exc
    else:
        raise ValueError("未知求解器")


@dataclass
class WindowModel:
    model: lp.LpProblem
    profit: lp.LpAffineExpression
    support: lp.LpVariable
    deviations: list[lp.LpVariable]
    choices: list[list[tuple[lp.LpVariable, lp.LpVariable, lp.LpVariable]]]

    def quantities(self) -> list[list[Action]]:
        return [
            [
                Action(make=round(lp.value(x)), spot=round(lp.value(a)), credit=round(lp.value(b)))
                for x, a, b in row
            ]
            for row in self.choices
        ]


def _tighten_sales(model, s, start, state, planned, runs):
    """Bound the contribution of each production lot to each sales prefix.

    A lot made in t can cover at most demand[t:e] by the end of e. The two
    bounds on v implement min(x[t], demand[t:e]*run[t]) without a new binary.
    At integer solutions every unit shipped has a source lot or initial stock.
    """
    for i in range(len(s.products)):
        demand_prefix = 0
        cumulative = []
        for e, batch in enumerate(planned):
            demand = s.periods[start + e].demands[i]
            cumulative.append(demand_prefix)
            demand_prefix += demand.spot + demand.credit
            available = []
            any_bound = False
            for t in range(e + 1):
                make = planned[t][i][0]
                upper = demand_prefix - cumulative[t]
                if (t, i) not in runs or upper >= make.upBound:
                    available.append(make)
                elif upper:
                    key = f"p{i}_t{t}_e{e}"
                    cover = model.add_variable(f"cover_{key}", 0)
                    model += cover <= make, f"cover_make_{key}"
                    model += cover <= upper * runs[t, i], f"cover_open_{key}"
                    available.append(cover)
                    any_bound = True
                else:
                    any_bound = True
            if any_bound:
                sold = lp.lpSum(a + b for _, a, b in (row[i] for row in planned[: e + 1]))
                model += sold <= state.stock[i] + lp.lpSum(available), f"prefix_p{i}_e{e}"


def _repair_cap(model, sales, forecast, previous, key):
    """The edited cap may exceed the forecast; sales are min(cap, forecast)."""
    if previous <= forecast:
        # Increasing beyond the forecast would only add edits and tie up stock.
        return sales
    cap = model.add_variable(f"cap_{key}", 0, previous, cat=lp.LpInteger)
    if forecast:
        full = model.add_variable(f"full_{key}", cat=lp.LpBinary)
        model += sales <= cap, f"accept_{key}"
        model += sales >= forecast * full, f"filled_{key}"
        model += cap - sales <= (previous - forecast) * full, f"excess_{key}"
    return cap


def formulate(
    s: Scenario,
    start: int,
    state: State,
    horizon: int,
    *,
    reference: list[Action] | None = None,
    lock_production: bool = False,
    demand_floor: int = 100,
    strengthen: bool = False,
    nominal_cash_limit: int | None = None,
) -> WindowModel:
    """Maximize nominal profit, requiring liquidity down to a demand floor (%).

    The same production and order caps must work throughout the uncertainty box.
    A unit lost in a low-demand path cannot increase a subsequent cash balance:
    receipts are lower and inventory costs weakly higher. It is therefore sufficient
    to enforce the cash constraints on the all-low path and inventory on the all-high
    path. Future actions are returned for independent verification, not execution.
    """
    stop = min(start + horizon, len(s.periods))
    if not 0 <= start < stop or not 0 <= demand_floor <= 100:
        raise ValueError("无效求解区间")
    model = lp.LpProblem("QuarterPlan", lp.LpMaximize)
    cash, due = state.cash, state.due
    nominal_cash, nominal_due = cash, due
    stock = list(state.stock)
    profit = 0
    planned = []
    choices = []
    runs = {}
    unsold = [0 for _ in s.products]
    deviations = []
    # Fixed at zero unless the strict problem is infeasible. Not actual loan proceeds.
    support = model.add_variable("initial_shortfall", 0, 0)
    model += support + cash >= 0, "opening_balance"
    for t in range(start, stop):
        q = s.periods[t]
        batch = []
        planned.append(batch)
        actions = []
        choices.append(actions)
        hours = setup = variable = immediate = deferred = holding = cogs = 0
        missing_now = missing_next = extra_holding = 0
        for i, (p, d) in enumerate(zip(s.products, q.demands)):
            key = f"q{t}_p{i}"
            # No product can use more than the entire shop or the remaining market.
            remaining = sum(
                row.demands[i].spot + row.demands[i].credit for row in s.periods[t:stop]
            )
            bound = min(q.capacity // p.hours, remaining)
            if reference is not None and t == start:
                bound = max(bound, reference[i].make)
            make = model.add_variable(f"make_{key}", 0, bound, cat=lp.LpInteger)
            spot = model.add_variable(f"spot_{key}", 0, d.spot, cat=lp.LpInteger)
            credit = model.add_variable(f"credit_{key}", 0, d.credit, cat=lp.LpInteger)
            end = model.add_variable(f"inventory_{key}", 0)
            batch.append((make, spot, credit))
            if t == start and reference is not None:
                old = reference[i]
                spot_cap = _repair_cap(model, spot, d.spot, old.spot, f"spot_{key}")
                credit_cap = _repair_cap(model, credit, d.credit, old.credit, f"credit_{key}")
                if spot_cap is not spot or credit_cap is not credit:
                    model += spot_cap + credit_cap <= stock[i] + make, f"promised_{key}"
                actions.append((make, spot_cap, credit_cap))
                if lock_production:
                    model += make == old.make, f"committed_{i}"
                for field, var in zip(("make", "spot", "credit"), actions[-1]):
                    dev = model.add_variable(f"delta_{i}_{field}", 0)
                    model += dev >= var - getattr(old, field)
                    model += dev >= getattr(old, field) - var
                    deviations.append(dev)
            else:
                actions.append(batch[-1])
            if demand_floor < 100:
                # These loss bounds occur only with non-positive signs in liquidity.
                # Their smallest admissible values implement max(0, cap - low demand).
                lost_a = model.add_variable(f"lost_spot_{key}", 0)
                lost_b = model.add_variable(f"lost_credit_{key}", 0)
                model += lost_a >= spot - d.spot * demand_floor // 100
                model += lost_b >= credit - d.credit * demand_floor // 100
                missing_now += lost_a * p.spot_price
                missing_next += lost_b * p.credit_price
                unsold[i] = unsold[i] + lost_a + lost_b
                extra_holding += p.holding * unsold[i]
            if p.setup and bound:
                run = model.add_variable(f"run_{key}", cat=lp.LpBinary)
                runs[t - start, i] = run
                model += make <= bound * run, f"lot_max_{key}"
                model += make >= run, f"lot_min_{key}"
                setup += run * p.setup
            model += end == stock[i] + make - spot - credit, f"flow_{key}"
            stock[i] = end
            hours += make * p.hours
            variable += make * p.cost
            immediate += spot * p.spot_price
            deferred += credit * p.credit_price
            cogs += (spot + credit) * p.cost
            holding += end * p.holding
        model += hours <= q.capacity, f"hours_q{t}"
        paid = cash + due - variable - setup
        model += paid + support >= s.production_floor, f"before_sales_q{t}"
        cash = paid + immediate - missing_now - q.debt - q.overhead - holding - extra_holding
        model += cash + support >= s.reserve, f"reserve_q{t}"
        due = deferred - missing_next
        # For an equal-profit comparison, a larger buffer on the adverse path
        # must not relax the original payment requirements under normal orders.
        if nominal_cash_limit is not None:
            paid_normal = nominal_cash + nominal_due - variable - setup
            normal_end = paid_normal + immediate - q.debt - q.overhead - holding
            model += paid_normal + nominal_cash_limit >= s.production_floor, f"nominal_paid_q{t}"
            model += normal_end + nominal_cash_limit >= s.reserve, f"nominal_end_q{t}"
            nominal_cash, nominal_due = normal_end, deferred
        profit += immediate + deferred - cogs - setup - holding - q.overhead
    if stop == len(s.periods):
        profit -= lp.lpSum(end * p.cost for end, p in zip(stock, s.products))
    if strengthen:
        _tighten_sales(model, s, start, state, planned, runs)
    model.setObjective(profit)
    return WindowModel(model, profit, support, deviations, choices)


def _check_forecast(s, start, state, actions, demand_floor, profit, gap):
    """Replay only public forecasts, including the still-uncommitted future quarters."""
    nominal = stressed = state
    income = shortfall = 0
    expected = Shock()
    adverse = Shock(spot=demand_floor, credit=demand_floor)
    try:
        for t, row in enumerate(actions, start):
            nominal, settled = execute(s, t, nominal, row, expected)
            income += settled["profit"]
            if demand_floor < 100:
                stressed, settled = execute(s, t, stressed, row, adverse)
            shortfall = max(shortfall, settled["gap"])
    except ValueError as exc:
        raise SolveError(f"整数方案无法执行：{exc}") from exc
    if (income, shortfall) != (profit, gap):
        raise SolveError(
            "按整件重新结算后，预计利润或资金缺口与求解结果不一致。请核对输入或缩短规划期。"
        )


def optimize(
    s: Scenario,
    start: int,
    state: State,
    horizon: int,
    *,
    engine="highs",
    deadline: float | None = None,
    reference: list[Action] | None = None,
    lock_production: bool = False,
    demand_floor: int = 100,
    strengthen: bool = False,
    tie_to: Decision | None = None,
) -> Decision:
    if tie_to is not None and reference is not None:
        raise ValueError("同利润方案筛选不能与最少改动同时使用")
    problem = formulate(
        s,
        start,
        state,
        horizon,
        reference=reference,
        lock_production=lock_production,
        demand_floor=demand_floor,
        strengthen=strengthen,
        nominal_cash_limit=None if tie_to is None else tie_to.required_cash,
    )
    model, profit, support, deviations = (
        problem.model,
        problem.profit,
        problem.support,
        problem.deviations,
    )

    def solve(objective):
        remaining_time = 60.0 if deadline is None else min(3.0, deadline - monotonic())
        if remaining_time < 0.01:
            raise SolveError("已达到计算时限，请减少产品数或缩短前瞻期")
        model.setObjective(objective)
        with _engine(engine, remaining_time) as solver:
            status = model.solve(solver)
        if status == lp.LpStatusInfeasible:
            return False
        if status != lp.LpStatusOptimal or model.sol_status != lp.LpSolutionOptimal:
            raise SolveError("求解器未能证明本窗口最优，请缩短前瞻期或减少产品数")
        return True

    gap, edits = 0, None
    objective = -lp.lpSum(deviations) if deviations else profit
    if tie_to is not None:
        model += profit == tie_to.forecast_profit, "hold_optimal_profit"
        support.upBound = None
        if not solve(-support):
            raise SolveError("无法复核相同利润下的最小资金缺口")
        gap = round(lp.value(support))
    elif not solve(objective):
        # Lexicographic recovery: prove the least extra cash first, then maximize profit.
        support.upBound = None
        if not solve(-support):
            raise SolveError("增加期初现金也无法满足当前限制")
        gap = round(lp.value(support))
        support.bounds(gap, gap)
        if not solve(objective):
            raise SolveError("无法核实最小资金缺口")
    if deviations:
        edits = round(lp.value(lp.lpSum(deviations)))
        model += lp.lpSum(deviations) == edits, "minimum_edits"
        if not solve(profit):
            raise SolveError("无法在最小改动下核实利润")
    actions = problem.quantities()
    forecast_profit = round(lp.value(profit))
    _check_forecast(s, start, state, actions, demand_floor, forecast_profit, gap)
    return Decision(
        actions[0],
        forecast_profit,
        gap,
        model.numVariables(),
        model.numConstraints(),
        len(actions),
        edits,
        tuple(actions[1:]),
    )
