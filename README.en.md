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

## Practice guide

Start with [cash and credit orders](#1-cash-and-credit-orders). One change to an order is enough to see why a profitable plan can still miss a payment. The advertising and production exercises share the same market. The other exercises use separate data.

### 1. Cash and credit orders

Open [the 100-order exercise](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1). Set cash orders to **26** and click **提交决定** (Submit). Profit is CNY 7,220, but the factory is CNY 100 short on repayment day. Move the slider to **27** without leaving the results screen. Profit falls by CNY 30, yet the factory now has CNY 50 left after repayment.

A credit sale earns CNY 180 next quarter. A cash sale brings in CNY 150 today. Work backwards from the payment date:

1. The factory starts with CNY 12,000 and spends CNY 10,000 on production. That leaves CNY 2,000.
2. The loan repayment is CNY 6,000. With no required closing reserve, the factory must collect another CNY 4,000 this quarter.
3. Divide 4,000 by 150 and round up. Sell 27 units for cash and the remaining 73 on credit.

[![Cash shortfall and profit at different cash order volumes](docs/repayment.webp)](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)

Try 50 cash orders. The extra 23 cash sales give up CNY 30 each, or CNY 690 in total. When the next exercise requires a closing reserve, add it to the amount due in step 2 before dividing by the cash price.

### 2. Advertising spend

Open [advertising and production](https://wmm-702702.github.io/QuarterPlan/#market). Keep Q2 and **四款均投** (both rivals spend equally across products). Select **轻薄款**, the lightweight band. The advertising column is in thousands of yuan, so 2 means CNY 2,000.

Each extra unit sold earns CNY 445 in margin and saves CNY 90 in holding costs if it is already in stock. That makes CNY 535 per extra sale. Another CNY 1,000 of advertising must sell at least **two more units** to pay for itself.

[![Ad spend, production and the break-even sales threshold](docs/assets/market-plan.webp)](https://wmm-702702.github.io/QuarterPlan/#market)

Change only the lightweight band. Press Enter after each edit and read the sales and contribution below the chart. Contribution is sales margin minus ad spend and holding costs.

| Ad entry (CNY thousands) | Units made | Units sold | Contribution (CNY) |
| ---: | ---: | ---: | ---: |
| 2 | 32 | 31 | 11,705 |
| 3 | 32 | 32 | 11,240 |
| 3 | 34 | 34 | 12,130 |

The second row attracts 34 orders but can fill only 32. Spending more without making more cuts contribution by CNY 465. Using the last two units of capacity as well raises contribution by CNY 425 relative to the first row.

Now put the ad entry back to 2 and leave production at 34. The calculator says another CNY 1,000 in advertising would earn CNY 605. Why the difference? This time the comparison starts with 34 units already made. With only 31 buyers, those extra two units cost CNY 180 to hold. That accounts for the entire difference between CNY 605 and CNY 425.

### 3. Production across four products

Set the ad entry to 3 again and keep production at 34. With both rivals spending equally, the extra CNY 425 looks attractive. Check **最低净贡献** (minimum contribution) at the top of the page. Across all four products, the worst case falls from CNY 46,338 to CNY 46,263. The same decision costs CNY 75 in the worst case.

Click **恢复推荐** (Restore recommendation), select **康护款**, and look at **订单去向** (Order allocation). With no supply limits, the factory gets 40 orders. In this exercise, the two rivals can supply only 28 and 45 of the 135 units demanded. That leaves 62 orders to fill without spending anything on ads for this product.

[Compare plans](https://wmm-702702.github.io/QuarterPlan/#market/compare) using both the minimum and the average contribution:

| Plan in the app | How the plan is chosen | Minimum (CNY) | Average (CNY) |
| :--- | :--- | ---: | ---: |
| 均投全部预算 | Spend CNY 3,000 per product, then plan production. | 41,787 | 45,023 |
| 三类等权 | Give three common rival strategies equal weight. | 44,730 | 50,056 |
| 全组合保底 | Protect the lowest contribution across all rival pairs. | 46,338 | 49,945 |

Each rival has 455 ways to split CNY 12,000 across four products in CNY 1,000 increments. The table counts each of the 207,025 pairs once. The last plan improves the minimum by CNY 1,608 over the three-strategy plan, but gives up CNY 111 on average.

[![Worst rival allocations and the upper and lower bounds by round](docs/assets/market-rivals.webp)](https://wmm-702702.github.io/QuarterPlan/#market/rivals)

Open [the rival view](https://wmm-702702.github.io/QuarterPlan/#market/rivals). Move the round slider to 1, click **试用本轮方案** (Try this plan), then **定位最坏组合** (Find the worst pair). The planner starts with three common strategies, finds the pair that hurts the current plan most and includes that pair in the next round. Repeat at round 9. CNY 1,000 has moved from the lightweight band to the business band, whose production rises from 30 to 34 units. Minimum contribution rises from CNY 44,957 to CNY 46,338.

Return to **本季决策** and open **市场参数** (Market settings). Change the rivals' supply limits for the first product from 28 and 45 to 60 and 72. Click **重新计算**, then **求保底方案**. Recommended production falls from 62 to 45. When you are unsure of rival capacity, try low and high estimates before committing to the products whose quantities change most.

These two exercises use the [public wristband demand forecasts](http://www.xcbds.com/cyds/article/detail_view?id=586). Costs, supply limits and the order allocation formula are [practice assumptions](docs/market.md).

### 4. Inventory across quarters

Open [the Q1 Air inventory exercise](https://wmm-702702.github.io/QuarterPlan/#experiment/stock/3/136) and select **前三季** (First three quarters). Compare the inventory limit with **实际保留**, the actual number carried forward. Raise the limit from 136 to 137.

| Q1 limit | Actual inventory | Three-quarter profit (CNY) |
| ---: | ---: | ---: |
| 136 | 128 | 122,408 |
| 137 | 137 | 122,411 |

[![Air inventory limit, actual stock and the following quarter’s production](docs/assets/stock.webp)](https://wmm-702702.github.io/QuarterPlan/#experiment/stock/3/136)

One extra slot changes actual inventory by nine units. Products share machine hours, and each production run incurs a setup fee. The planner reschedules all products after a change. Compare the profit in each quarter: Q1 loses CNY 45 and Q2 gains CNY 48. The extra slot is worth just **CNY 3** over three quarters. If it costs CNY 5 to rent, pass on it. Switch to **全部六季** (All six quarters) and check again before taking the same decision over a longer period.

### 5. Financing

Open [financing](https://wmm-702702.github.io/QuarterPlan/#funding) and select **首季备货**. The factory needs CNY 62,000 for operations plus a CNY 5,000 closing reserve. With CNY 10,000 on hand, the gap is CNY 57,000.

1. Select **只借款** (Borrow only). The CNY 40,000 loan brings in CNY 38,000 after interest, leaving a CNY 19,000 gap.
2. Select **两者可组合** (Combine both). Collecting a CNY 20,000 invoice early brings in CNY 19,400 after fees. Q1 closes with CNY 5,400.
3. Select **只提前收款** (Collect early only). Both this plan and the combined plan meet every payment. Now compare costs: CNY 3,720 versus CNY 2,600, a difference of CNY 1,120.

[![Funding alternatives, costs and payment dates](docs/assets/funding.webp)](https://wmm-702702.github.io/QuarterPlan/#funding)

Return to the combined plan and read the Q2 ledger. The CNY 20,000 invoice is gone because it was collected in Q1. Try **先还后收** next. Mark the loan repayment date and the customer's payment date before deciding when to collect early.

## Team practice

Open [the four-quarter exercise](https://wmm-702702.github.io/QuarterPlan/#practice/seasons/1) and click **复制邀请** (Copy invitation) to give each teammate the same problem. Before submitting, note the payment or inventory risk behind each choice. Afterwards, start with the first quarter in which your decisions differed. Compare stock on hand, payments due from customers next quarter and the balance after repaying debt.

## Run from source

Use Python 3.12 from the repository root. No commercial solver license is required.

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example factory --horizon 3
```

To serve the local interface, also install Node.js 24 and pnpm 11:

```bash
pnpm --dir web install --frozen-lockfile
pnpm --dir web run build
python -m uvicorn quarterplan.api:app --host 127.0.0.1 --port 8765
```

Open [localhost](http://127.0.0.1:8765/).

[Model](docs/model.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
