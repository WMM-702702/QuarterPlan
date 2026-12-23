"""Publish deterministic GitHub-safe vector figures from the checked experiment records."""

import argparse
from pathlib import Path
from xml.etree import ElementTree as et

from .report import report

ASSETS = Path(__file__).resolve().parents[1] / "docs/assets"
INK, MUTED, HAIR = "#162d3e", "#51687b", "#dfe7eb"
TEAL, BLUE, RED = "#007b63", "#436ab0", "#bc4826"


class Plot:
    def __init__(self, name, title, subtitle, height):
        self.name = name
        self.root = et.Element(
            "svg",
            xmlns="http://www.w3.org/2000/svg",
            viewBox=f"0 0 1080 {height}",
            width="1080",
            height=str(height),
            role="img",
            attrib={
                "aria-labelledby": "title desc",
                "font-family": "Inter, Arial, PingFang SC, Microsoft YaHei, sans-serif",
            },
        )
        et.SubElement(self.root, "title", id="title").text = title
        et.SubElement(self.root, "desc", id="desc").text = subtitle
        self.bar(0, 0, 1080, height, "#ffffff")
        self.bar(34, 30, 5, 26, TEAL)
        self.text(54, 52, title, 26, weight=700)
        self.text(54, 84, subtitle, 17, MUTED)
        self.bar(34, 108, 1012, 1, HAIR)

    def bar(self, x, y, w, h, c):
        et.SubElement(
            self.root, "rect", x=str(x), y=str(y), width=f"{w:.2f}", height=str(h), fill=c
        )

    def text(self, x, y, text, size=18, c=INK, anchor="start", weight=400):
        et.SubElement(
            self.root,
            "text",
            x=str(x),
            y=str(y),
            fill=c,
            attrib={"font-size": str(size), "text-anchor": anchor, "font-weight": str(weight)},
        ).text = str(text)

    def render(self):
        et.indent(self.root)
        return et.tostring(self.root, encoding="unicode") + "\n"


def orders(rows):
    fig = Plot(
        "strategy-risk",
        "同样按八成订单做准备，现金保护还是保守滚动？",
        "每种市场各 600 组模拟订单。左侧统计所有订单，右侧只比较两种方法都能按时付款的订单。",
        484,
    )
    for i, (title, c) in enumerate([("保守滚动", BLUE), ("现金保护", TEAL)]):
        fig.bar(214 + 128 * i, 133, 20, 10, c)
        fig.text(242 + 128 * i, 145, title, 17, c)
    fig.text(39, 145, "出现缺口的组数", 17, MUTED)
    fig.text(761, 145, "共同可付款", 17, MUTED, "end")
    fig.text(1040, 145, "利润差中位数（保护 − 保守）", 17, MUTED, "end")
    for i, row in enumerate(rows):
        y = 193 + i * 74
        market = ("四季" if row["case"] == "peak" else "六季") + (
            "日常" if row["regime"] == "regular" else "下滑"
        )
        fig.text(39, y + 6, market, 19, INK, weight=600)
        for j, (key, color) in enumerate([("guarded", BLUE), ("protected", TEAL)]):
            n = row["stats"][key]["gaps"]
            top = y - 18 + j * 24
            fig.bar(170, top, 390, 12, "#eff3f5")
            fig.bar(170, top, 390 * n / row["count"], 12, color)
            fig.text(613, top + 12, n, 17, color, "end", 600)
        pair = row["stats"]["protected"]["relative"]["guarded"]
        fig.text(761, y + 6, f"{pair['count']} 组", 19, INK, "end")
        d = pair["median"]
        label = f"{d:+,.1f}".removesuffix(".0").replace("-", "−")
        fig.text(1040, y + 7, label + " 元", 22, TEAL if d >= 0 else RED, "end", 600)
        if i < 3:
            fig.bar(34, y + 36, 1012, 1, HAIR)
    fig.text(
        38,
        464,
        "日常：每季订单为预测的 85% 至 115%。下滑：其中相邻两季降到 60% 至 80%。",
        16,
        MUTED,
    )
    return fig


def horizon(rows):
    row = next(r for r in rows if r["case"] == "factory" and r["regime"] == "regular")
    fig = Plot(
        "planning-window",
        "六季工厂：把计划从一季延长到三季，发生了什么？",
        f"日常波动下的 {row['count']} 组订单。利润差只取六种规划长度都能付款的 {row['common']} 组，以三季计划为参照。",
        464,
    )
    fig.text(36, 150, "规划长度", 17, MUTED)
    fig.text(183, 150, "有过资金缺口的订单组数", 17, MUTED)
    fig.text(1040, 150, "相对三季的利润差中位数", 17, MUTED, "end")
    for i, p in enumerate(row["points"]):
        y = 185 + 44 * i
        h = p["horizon"]
        c = TEAL if h == 3 else BLUE
        fig.text(40, y + 5, f"看 {h} 季", 19, c, weight=600)
        fig.bar(183, y - 12, 460, 17, "#edf2f6")
        fig.bar(183, y - 12, 460 * p["gaps"] / row["count"], 17, c)
        fig.text(702, y + 4, p["gaps"], 18, c, "end", 600)
        d = p["paired"]["median"]
        label = f"{d:+,.1f}".removesuffix(".0").replace("-", "−") if d else "0"
        fig.text(
            1040, y + 5, "参照" if h == 3 else label + " 元", 19, c if h == 3 else INK, "end", 600
        )
    fig.text(
        38,
        446,
        "每季都按最新的库存与余额重算，只执行第一季。每根横条的全长代表 600 组。",
        16,
        MUTED,
    )
    return fig


def formulation(rows):
    total = sum(r["both"] for r in rows)
    fewer = sum(r["fewer_nodes"] for r in rows)
    slower = sum(r["slower_with_fewer"] for r in rows)
    fig = Plot(
        "solve-cost",
        "模型改写后，搜索次数和实际用时怎么变？",
        f"只比较两种写法都报告最优、且利润相同的 {total:,} 对。每行列出同一批工厂的两组中位数。",
        489,
    )
    fig.text(40, 148, "产品 × 季度", 17, MUTED)
    fig.text(210, 148, "用时（秒）", 17, MUTED)
    fig.text(660, 148, "搜索节点数", 17, MUTED)
    for j, (key, name, c) in enumerate([("base", "原写法", BLUE), ("prefix", "改写后", TEAL)]):
        fig.bar(855 + j * 104, 136, 18, 10, c)
        fig.text(880 + j * 104, 147, name, 16, c)
    for i, r in enumerate(rows):
        y = 191 + 72 * i
        fig.text(40, y + 1, f"{r['sku']} × {r['periods']}", 20, INK, weight=600)
        fig.text(40, y + 24, f"{r['both']} 对", 15, MUTED)
        for j, (key, c) in enumerate([("base", BLUE), ("prefix", TEAL)]):
            top = y - 15 + j * 24
            seconds = r[key]["seconds"]
            nodes = r[key]["median_nodes"]
            fig.bar(210, top, 300 * seconds / 5, 14, c)
            fig.text(575, top + 13, f"{seconds:.3f}", 17, c, "end", 600)
            fig.bar(660, top, 300 * nodes / 1700, 14, c)
            fig.text(1040, top + 13, f"{nodes:,.1f}".removesuffix(".0"), 17, c, "end", 600)
        if i < 3:
            fig.bar(34, y + 44, 1012, 1, HAIR)
    fig.text(
        38,
        469,
        f"逐对比较：改写后搜索节点更少的 {fewer} 对里，有 {slower} 对用时更长。HiGHS 1.16.1，每次限时 45 秒。",
        16,
        MUTED,
    )
    return fig


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    check = parser.parse_args().check
    data = report()
    for plot in (orders(data["orders"]), horizon(data["windows"]), formulation(data["model"])):
        dest = ASSETS / (plot.name + ".svg")
        if check:
            if not dest.exists() or dest.read_text(encoding="utf-8") != plot.render():
                raise SystemExit(f"Rebuild {dest.name} with python -m experiments.figures")
        else:
            dest.write_text(plot.render(), encoding="utf-8", newline="\n")
        print(dest.name)


if __name__ == "__main__":
    main()
