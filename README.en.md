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

## Features and results

The five examples below compare decisions under the same conditions within each wristband exercise.

| Feature | Decision | Example outcome |
| :--- | :--- | :--- |
| [Advertising and production](https://wmm-702702.github.io/QuarterPlan/#market) | Allocate the budget and production capacity across four products. | Worst-case contribution rises **10.9%** over splitting the full budget evenly. |
| [Advertising break-even point](https://wmm-702702.github.io/QuarterPlan/#market) | Decide whether to spend another CNY 1,000. | The extra spend loses **CNY 465** with 32 units available but earns **CNY 605** with 34. |
| [Production planning](https://wmm-702702.github.io/QuarterPlan/#production) | Decide which orders to produce early. | A three-quarter horizon adds **CNY 21,094 (7.0%)** in six-quarter profit over planning one quarter at a time. |
| [Cash and credit orders](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1) | Collect enough cash to repay the loan. | Selling 27 units for cash and 73 on credit earns **CNY 690 more** than a 50/50 split. |
| [Financing](https://wmm-702702.github.io/QuarterPlan/#funding) | Choose how much to borrow and which invoices to collect early. | Combining both options cuts fees by **CNY 1,120 (30.1%)** versus early collection alone. |

### 1. Advertising and production under competition

Enter the available capacity, advertising budgets and rival supply limits to get an advertising and production plan for each product. The Q2 factory can make 170 units. Each rival has 455 ways to split its CNY 12,000 budget among four products in CNY 1,000 increments.

| Planning method | Ad spend | Worst case | Average |
| :--- | ---: | ---: | ---: |
| Split the full budget evenly, then optimize production | 12,000 | 41,787 | 45,023 |
| Maximize average contribution against three typical rival strategies | 6,000 | 44,730 | 50,056 |
| Maximize the minimum contribution against all pairs of rival strategies | 5,000 | **46,338** | 49,945 |

All figures are in CNY. Each plan is evaluated against the same 207,025 pairs, with equal weight for each pair. Contribution is sales margin less advertising and holding costs. Compared with the three-strategy plan, the last plan raises the minimum by **CNY 1,608 (3.6%)** at a cost of **CNY 111** in average contribution.

The plan spends CNY 0 / 1,000 / 2,000 / 2,000 and produces 62 / 40 / 32 / 34 units. Demand for the first product is 135 units, but the two rivals can supply at most 28 and 45. The remaining 62 orders require no advertising.

[![Worst rival allocations and the upper and lower bounds by round](docs/assets/market-rivals.webp)](https://wmm-702702.github.io/QuarterPlan/#market/rivals)

Across [six independent quarterly exercises](docs/market.md#experiments), the improvement in worst-case contribution over equal spending ranges from **CNY 4,237 to 4,883**. Capacity and budgets are fixed, and each quarter starts with no inventory, unmet demand or advertising history.

Demand for the two advertising examples comes from the [public training template](http://www.xcbds.com/cyds/article/detail_view?id=586). Costs, rival supply limits and order allocation are modeling assumptions. [Compare five strategies](https://wmm-702702.github.io/QuarterPlan/#market/compare) · [Python model](experiments/defense.py) · [Allocation rules and algorithm (Chinese)](docs/market.md)

### 2. Inventory and advertising returns

In Q2, both rivals split their budgets evenly across four products. Raising the ad budget for the lightweight band from CNY 2,000 to 3,000 increases potential orders from 31 to 34. With only 32 units on hand, the extra sale earns CNY 445 and saves CNY 90 in holding costs. That leaves a **CNY 465 loss** on the extra advertising. With 34 units already in stock, the same decision **adds CNY 605**.

[![Ad spend, production and the break-even sales threshold](docs/assets/market-plan.webp)](https://wmm-702702.github.io/QuarterPlan/#market)

### 3. Inventory and setup costs across six quarters

The factory model weighs setup costs against storage costs and checks cash after each payment. Planning three quarters ahead and executing only the first raises profit from CNY 300,088 to **CNY 321,182** on the example factory. Only CNY 1 remains after the second quarter's production payment. Delaying 137 units of the Air band by one quarter would trigger another setup fee and leave a CNY 3,214 shortfall.

[![Q2 cash ledger showing the shortfall when production is delayed](docs/assets/q2-cash.webp)](docs/guide.md#stock)

[Open the factory](https://wmm-702702.github.io/QuarterPlan/) · [View the product tour](docs/assets/tour.webp) · [Replay quarterly decisions](https://wmm-702702.github.io/QuarterPlan/#review)

### 4. Cash and credit orders before a loan payment

Selling on credit earns CNY 30 more per unit, but payment arrives next quarter. The factory needs CNY 4,000 before the debt falls due. At CNY 150 per cash order, **27 of 100 units** must be sold for cash. The remaining 73 can be sold on credit. This earns CNY 7,190 versus CNY 6,500 for a 50/50 split, leaving CNY 50 after repayment.

[![Cash shortfall and profit at different cash order volumes](docs/repayment.webp)](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)

### 5. Borrowing and early collection costs

The financing exercise compares four ways to cover a shortfall against a six-quarter ledger. Borrowing CNY 40,000 leaves a CNY 19,000 gap after interest. Collecting CNY 20,000 of invoices early as well covers the gap and saves **CNY 1,120** in fees versus early collection alone. Total fees fall from CNY 3,720 to CNY 2,600.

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
