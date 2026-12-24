# QuarterPlan

[![Checks](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/WMM-702702/QuarterPlan?color=007b63)](https://github.com/WMM-702702/QuarterPlan/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/WMM-702702/QuarterPlan/total?color=4069ab)](https://github.com/WMM-702702/QuarterPlan/releases)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab)](https://www.python.org/downloads/)
[![License: MIT](https://img.shields.io/github/license/WMM-702702/QuarterPlan)](LICENSE)

[简体中文](README.md) · **English**

QuarterPlan plans what to make, which orders to accept and when cash will arrive. It combines production capacity, setup costs, inventory and delayed payments in a single model. The Chinese-language web app can also replay a plan imported from Excel.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/cover.webp">
  <img src="docs/assets/cover.gif" width="100%" alt="QuarterPlan: production and cash planning for a wristband factory">
</picture>

[Live app](https://wmm-702702.github.io/QuarterPlan/) · [Windows x64](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Windows-x64.zip) · [Workbook](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-factory.xlsx) · [Example plans](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Examples.zip) · [Notebooks](notebooks/README.md)

The author led operating decisions for a team that won the **National Special Prize in the 2025 Xuechuang Cup entrepreneurship simulation**. The team compared alternatives in Excel during the competition. QuarterPlan is a subsequent Python implementation of that approach, using original practice data and the [public wristband training rules](http://www.xcbds.com/cyds/article/detail_view?id=586). It does not reproduce the competition's scoring system.

## Advertising and production under competition

In the [Q2 wristband exercise](https://wmm-702702.github.io/QuarterPlan/#market), one team must commit to a production plan before seeing two rivals' ad allocations. With four products and twelve advertising units per rival, there are 455² = 207,025 pairs. The algorithm starts with three pairs, optimizes against them and repeatedly adds a worst response. After nine rounds the restricted model's upper bound and the plan's verified floor both reach **CNY 46,338**, versus CNY 41,787 for equal ad spending with optimized production.

The exercise uses public demand forecasts and a post-competition model of ad response and order allocation, not the contest scoring engine. [Explore the response surface](https://wmm-702702.github.io/QuarterPlan/#market/rivals) · [Python model](experiments/defense.py) · [Method and replication (Chinese)](docs/market.md)

## Try it

Open the [six-quarter factory](https://wmm-702702.github.io/QuarterPlan/), or extract the Windows archive and run `Start QuarterPlan.cmd`. The web edition loads about 19 MB of solver components on the first custom solve. Plans are evaluated on your device.

[![Overview of the six-quarter factory. Click for a short product tour.](docs/assets/overview.webp)](docs/assets/tour.webp)

| Decision | What to check |
| :--- | :--- |
| [Cash or credit?](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1) | Selling on credit earns CNY 30 more per unit. Of 100 orders, 27 must be paid immediately to cover the debt due this quarter. |
| [Borrow or collect early?](https://wmm-702702.github.io/QuarterPlan/#funding) | Compare four financing options. Combining a CNY 40,000 loan with early collection on a CNY 20,000 invoice saves CNY 1,120 over early collection alone. |
| [How far ahead?](https://wmm-702702.github.io/QuarterPlan/#review) | Planning three quarters ahead and executing only the first raises profit from CNY 300,088 to 321,182 on the fixed factory instance. Cash after production in Q2 falls to CNY 1. |

## Model and evidence

The mixed-integer linear model includes fixed production charges, machine hours, inventory balances and distinct payment dates. Python builds it with PuLP and solves it with HiGHS. An independent ledger settles the chosen actions against actual demand before the next decision.

- **Demand uncertainty.** [2,400 simulated paths](experiments/holdout.csv), five policies and 12,000 settlements. In all 600 regular six-quarter paths, both the cash-protected and conservative policies met every payment. The median paired profit advantage of cash protection was CNY 23,379. In the 600 downturn paths the same policies missed payments on 300 and 232 paths respectively.
- **Formulation study.** [3,200 solves](experiments/formulation.csv) on 1,600 factories. Of 1,588 pairs reporting the same optimal profit, the strengthened model visited fewer nodes in 862 but ran slower in 366 of those. Eleven pairs disagreed on profit and one hit a time limit.
- **A one-yuan discrepancy.** On [F38-246](https://wmm-702702.github.io/QuarterPlan/#experiment/model/F38-246), both formulations reported optimality at different values. The [saved plan](experiments/witnesses/f38-246.csv) satisfies both sets of constraints at CNY 101,323. An independent integer model ruled out CNY 101,324. See the [worked example](notebooks/04-model-verification.ipynb) and [all 1,600 checks](experiments/integer-checks.csv).

## Run from source

Use Python 3.12 from the repository root. No commercial solver license is required.

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example factory --horizon 3
python -X utf8 tools/replay_notebook.py --all --check
python -m experiments.figures --check
```

To serve the local interface, also install Node.js 24 and pnpm 11:

```bash
pnpm --dir web install --frozen-lockfile
pnpm --dir web run build
python -m uvicorn quarterplan.api:app --host 127.0.0.1 --port 8765
```

Open [localhost](http://127.0.0.1:8765/). For the optional OR-Tools check use a **separate** Python 3.12 environment, install `requirements-verify.txt` and run `python -m experiments.independent --case F38-246`.

[Model](docs/model.md) · [Experiments](docs/experiments.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
