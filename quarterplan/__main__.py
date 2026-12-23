"""Run the optimizer without starting a web server."""

import argparse
import json
from pathlib import Path

from pydantic import ValidationError

from . import __version__
from .catalog import EXAMPLES, example
from .hindsight import decisions, review
from .optimizer import SolveError
from .protection import protect
from .schema import ProtectionRequest, Request
from .simulation import simulate, strategies

POLICY_NAMES = {
    "manual": "我的方案",
    "greedy": "收益优先",
    "single": "单季优化",
    "rolling": "滚动优化",
    "guarded": "保守滚动",
    "protected": "现金保护",
}


def show_comparison(req, results, engine):
    s = req.scenario
    solver = {"highs": "HiGHS", "cbc": "CBC", "gurobi": "Gurobi"}[engine]
    print(f"QuarterPlan  |  {s.name}  |  {len(s.periods)} 个季度  |  {solver}  |  元")
    print()
    print("方案          累计利润    最低现金    最大缺口    期末现金   用时(ms)")
    for name, result in results.items():
        row = result["summary"]
        print(
            f"{POLICY_NAMES[name]} {row['profit']:>13,} {row['low']:>11,} {row['gap']:>11,} "
            f"{row['cash']:>11,} {row['elapsed_ms']:>10.2f}"
        )
    if any(run["summary"]["gap"] for run in results.values()):
        print("有缺口的方案需先补足资金。利润中没有扣除补款成本。")

    first = results["rolling"]["periods"][0]
    print(f"\n滚动优化  |  Q1 决定  |  本次规划 {first['window']} 季")
    for item in first["items"]:
        print(
            f"  {item['name']}：生产 {item['make']:,} 件，"
            f"现款上限 {item['spot_cap']:,} 件，赊销上限 {item['credit_cap']:,} 件"
        )
        if item["spot"] != item["spot_cap"] or item["credit"] != item["credit_cap"]:
            print(f"    实际成交：现款 {item['spot']:,} 件，赊销 {item['credit']:,} 件")
    print(f"Q1 季末现金 {first['cash']:,} 元，下季待收 {first['due']:,} 元。")
    if first["gap"]:
        print(f"Q1 最大资金缺口 {first['gap']:,} 元。")


def show_certificate(result):
    print(f"Q1-Q{result['window']}  |  固定计划  |  订单为预测的 {result['floor']}%  |  元")
    print("方案            预计利润      最大缺口      最小余量    资金最紧时点")
    for name, label in (("regular", "利润优先"), ("protected", "现金保护")):
        run = result[name]
        stress = run["stress"]
        key = stress["limiting"]
        print(
            f"{label} {run['nominal']['profit']:>15,} {stress['gap']:>13,} "
            f"{stress['margin']:>13,}    Q{key['q']} {key['step']}"
        )


def show_review(result):
    gap = result["mode"] == "gap"
    label = "最低补款" if gap else "最高利润"
    print(f"逐季复盘  |  已知所有实际订单  |  {label}  |  元")
    print("锁定到哪季         锁定前        锁定后      当季影响")
    for row in result["steps"]:
        print(f"Q{row['q']:<12} {row['before']:>13,} {row['after']:>13,} {row['effect']:>13,}")
    print(f"{'可避免的补款' if gap else '全期利润差'}：{result['total']:,} 元")


def main():
    parser = argparse.ArgumentParser(description="QuarterPlan: compare planning policies")
    parser.add_argument("--version", action="version", version=f"QuarterPlan {__version__}")
    src = parser.add_mutually_exclusive_group()
    src.add_argument("--example", choices=EXAMPLES, default="factory")
    src.add_argument("--input", type=Path, help="JSON plan exported from the web app")
    parser.add_argument("--horizon", type=int, help="number of quarters to look ahead")
    parser.add_argument("--engine", choices=("highs", "cbc", "gurobi"), default="highs")
    parser.add_argument("--json", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--review",
        choices=("greedy", "single", "rolling", "guarded", "protected", "manual"),
        help="fix observed decisions one at a time with future orders revealed only in hindsight",
    )
    mode.add_argument(
        "--protect", action="store_true", help="also simulate rolling cash protection"
    )
    mode.add_argument(
        "--cash-check",
        type=int,
        metavar="PCT",
        help="compare fixed plans before Q1 at 0-100%% of expected orders; ignore future realizations",
    )
    args = parser.parse_args()
    try:
        data = (
            json.loads(args.input.read_bytes())
            if args.input
            else {"scenario": example(args.example)}
        )
        if not isinstance(data, dict):
            parser.error("方案必须是带有 scenario 字段的 JSON 对象")
        if args.horizon is not None:
            data["horizon"] = args.horizon
        if args.protect:
            data["include_protected"] = True
        req = Request.model_validate(data)
        if args.review:
            run = simulate(req, args.review, engine=args.engine)
            req.manual = decisions(run)
            results = review(req, budget=None, engine=args.engine)
        elif args.cash_check is not None:
            study = ProtectionRequest(
                scenario=req.scenario, horizon=req.horizon, floor=args.cash_check
            )
            results = protect(study, budget=None, engine=args.engine)
        else:
            results = {name: simulate(req, name, engine=args.engine) for name in strategies(req)}
    except OSError as exc:
        parser.error(f"读取文件失败：{exc}")
    except json.JSONDecodeError as exc:
        parser.error(f"无效 JSON：第 {exc.lineno} 行第 {exc.colno} 列")
    except ValidationError as exc:
        err = exc.errors(include_input=False)[0]
        field = ".".join(map(str, err["loc"])) or "方案"
        parser.error(f"{field}：{err['msg'].removeprefix('Value error, ')}")
    except (ValueError, SolveError) as exc:
        parser.error(str(exc))
    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
        return
    if args.review:
        show_review(results)
        return
    if args.cash_check is not None:
        show_certificate(results)
        return
    show_comparison(req, results, args.engine)


if __name__ == "__main__":
    main()
