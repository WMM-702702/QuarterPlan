# QuarterPlan

[![Checks](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/WMM-702702/QuarterPlan?color=007b63)](https://github.com/WMM-702702/QuarterPlan/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/WMM-702702/QuarterPlan/total?color=4069ab)](https://github.com/WMM-702702/QuarterPlan/releases)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab)](https://www.python.org/downloads/)
[![License: MIT](https://img.shields.io/github/license/WMM-702702/QuarterPlan)](LICENSE)

[简体中文](README.md) · **English**

QuarterPlan is an open-source planning tool for the Xuechuang Cup entrepreneurship simulation. It covers advertising, production scheduling, order allocation and cash flow. Plans can be tested in the browser, imported from Excel and reviewed quarter by quarter.

The project builds on the Excel worksheets used by a team that won the **National Special Prize in the 2025 Xuechuang Cup entrepreneurship simulation**. The original worksheets estimated advertising spend and inventory needs. The open-source version adds rival bidding scenarios, multi-quarter production planning and cash-flow optimization.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/cover.webp">
  <img src="docs/assets/cover.gif" width="100%" alt="QuarterPlan: production and cash planning for a wristband factory">
</picture>

[Live app](https://wmm-702702.github.io/QuarterPlan/) · [Windows x64](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Windows-x64.zip) · [Workbook](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-factory.xlsx) · [Example plans](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Examples.zip) · [Notebooks](notebooks/README.md)

## Try it

[Open the web app](https://wmm-702702.github.io/QuarterPlan/) or extract the Windows archive and run `Start QuarterPlan.cmd`. The advertising model runs directly in the browser. The first custom solve for the multi-quarter factory downloads about 19 MB of solver components. Plans stay on your device.

## Worked examples

These five examples can be reproduced in the web app. The first two use the same quarterly demand data to examine advertising returns for one product and then allocate spending and production across four products. The remaining examples cover inventory planning, order allocation and financing in separate exercises.

### 1. Inventory and advertising returns

In Q2, both rivals split their budgets evenly across four products. Raising the ad budget for the lightweight band from CNY 2,000 to 3,000 increases potential orders from 31 to 34. With only 32 units on hand, the extra sale earns CNY 445 and saves CNY 90 in holding costs. That leaves a **CNY 465 loss** on the extra advertising. With 34 units already in stock, the same decision **adds CNY 605**.

[![Ad spend, production and the break-even sales threshold](docs/assets/market-plan.webp)](https://wmm-702702.github.io/QuarterPlan/#market)

### 2. Advertising and production under competition

Demand is the same as in the first example, but the factory must commit to a plan before either rival reveals its advertising choices. Each rival has 455 ways to spend twelve advertising units on four products. The model starts with three pairs of rival plans, repeatedly finds a worst response and adds it to the next production problem. After nine rounds, just eleven pairs bound the best possible guaranteed contribution at **CNY 46,338**. The recommended plan achieves that floor across all **207,025 pairs**, compared with CNY 41,787 for equal spending with optimized production.

[![Worst rival allocations and the upper and lower bounds by round](docs/assets/market-rivals.webp)](https://wmm-702702.github.io/QuarterPlan/#market/rivals)

Demand for both examples comes from the [public training template](http://www.xcbds.com/cyds/article/detail_view?id=586). Costs, rival supply limits and order allocation are modeling assumptions. [Compare five strategies](https://wmm-702702.github.io/QuarterPlan/#market/compare) · [Python model](experiments/defense.py) · [Derivation and replication (Chinese)](docs/market.md)

### 3. Inventory and setup costs across six quarters

The factory model weighs setup costs against storage costs and checks cash after each payment. Planning three quarters ahead and executing only the first raises profit from CNY 300,088 to **CNY 321,182** on the example factory. Only CNY 1 remains after the second quarter's production payment. Delaying 137 units of the Air band by one quarter would trigger another setup fee and leave a CNY 3,214 shortfall.

[![Q2 cash ledger showing the shortfall when production is delayed](docs/assets/q2-cash.webp)](docs/guide.md#stock)

[Open the factory](https://wmm-702702.github.io/QuarterPlan/) · [View the product tour](docs/assets/tour.webp) · [Replay quarterly decisions](https://wmm-702702.github.io/QuarterPlan/#review)

### 4. Cash and credit orders before a loan payment

Selling on credit earns CNY 30 more per unit, but payment arrives next quarter. The factory needs CNY 4,000 before the debt falls due. At CNY 150 per cash order, **27 of 100 units** must be sold for cash. The remaining 73 can be sold on credit.

[![Cash shortfall and profit at different cash order volumes](docs/repayment.webp)](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)

### 5. Borrowing and early collection costs

The financing exercise compares four ways to cover a shortfall against a six-quarter ledger. Borrowing CNY 40,000 leaves a CNY 19,000 gap after interest. Collecting CNY 20,000 of invoices early as well covers the gap and saves **CNY 1,120** in fees versus early collection alone.

[![Funding alternatives, costs and payment dates](docs/assets/funding.webp)](https://wmm-702702.github.io/QuarterPlan/#funding)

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
