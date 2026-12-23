"""Build the three instant examples used on the funding page."""

import json
from pathlib import Path

from quarterplan.funding import Funding, funding

OUTPUT = Path(__file__).resolve().parents[1] / "web/data/funding.json"
CASES = [
    (
        "首季备货",
        "Q1 要留足 5,000 元。借款额度不够，哪几笔货款值得提前收？",
        Funding(
            cash=10000,
            reserve=5000,
            limit=40000,
            net=[-62000, 15000, 18000, 16000, 20000, -5000],
            due=[20000, 12000, 25000, 15000],
        ),
    ),
    (
        "先还后收",
        "Q1 借的钱在 Q4 还，货款到 Q5 才收。利率低的方案能撑到回款吗？",
        Funding(
            cash=6000,
            reserve=2000,
            limit=50000,
            net=[-23000, 4000, 2000, -4000, 12000, 1000],
            due=[0, 0, 0, 30000],
        ),
    ),
    (
        "末季缺口",
        "最后一季有大笔支出。提前拿到货款，能不能补上期末的缺口？",
        Funding(
            cash=18000,
            reserve=3000,
            limit=60000,
            net=[-18000, -11000, 7000, 6000, 9000, -46000],
            due=[5000, 3000, 8000, 15000],
        ),
    ),
]


def examples():
    return [
        {"name": name, "question": question, "case": case.model_dump(), "plans": funding(case)}
        for name, question, case in CASES
    ]


if __name__ == "__main__":
    OUTPUT.write_text(json.dumps(examples(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
