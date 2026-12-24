# QuarterPlan

[![Checks](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/WMM-702702/QuarterPlan?color=007b63)](https://github.com/WMM-702702/QuarterPlan/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/WMM-702702/QuarterPlan/total?color=4069ab)](https://github.com/WMM-702702/QuarterPlan/releases)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab)](https://www.python.org/downloads/)
[![License: MIT](https://img.shields.io/github/license/WMM-702702/QuarterPlan)](LICENSE)

QuarterPlan 是面向“学创杯”创业综合模拟赛项的开源经营决策工具，涵盖广告投放、生产排程、订单分配和现金流管理。支持在线试算、导入 Excel 方案和逐季复盘。

项目源自 **2025 年第十二届“学创杯”创业综合模拟赛项全国特等奖** 获奖团队使用的 Excel 决策表。开源版在原有广告投放和备货测算的基础上，加入了对手投放模拟、多季度排产和现金流优化。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/cover.webp">
  <img src="docs/assets/cover.gif" width="100%" alt="QuarterPlan 学创杯经营决策训练">
</picture>

<p align="center">
  <a href="https://wmm-702702.github.io/QuarterPlan/"><strong>在线体验</strong></a> ·
  <a href="https://wmm-702702.github.io/QuarterPlan/#market">广告与排产</a> ·
  <a href="https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Windows-x64.zip">Windows 下载</a> ·
  <a href="docs/guide.md">使用指南</a> ·
  <a href="docs/model.md">数学模型</a> ·
  <a href="docs/experiments.md">实验结果</a> ·
  <a href="README.en.md">English</a>
</p>

## 快速开始

[打开网页版](https://wmm-702702.github.io/QuarterPlan/)即可试算。广告与排产直接在浏览器中运行。首次求解多季度工厂模型时，浏览器会下载约 19 MB 的计算组件。

- **用自己的数据**：下载 [Excel 练习表](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-factory.xlsx)，改好生产量和接单量，从「导入导出」导回网页。也可以直接载入[五份练习方案](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Examples.zip)。
- **离线使用**：下载 [Windows x64 版](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Windows-x64.zip)，完整解压后双击 `Start QuarterPlan.cmd`。

## 功能与效果

以下五项功能对应《创业之星》智能手环模拟中的经营决策。表中每组对比使用相同的市场需求、产能和资金条件。

| 功能 | 决策内容 | 训练案例对比 |
| :--- | :--- | :--- |
| [广告与排产](https://wmm-702702.github.io/QuarterPlan/#market) | 四款产品各投多少钱、做多少件 | 与四款平分广告预算相比，第二季最低收益从 41,787 元升至 46,338 元，**提高 10.9%** |
| [广告回本测算](https://wmm-702702.github.io/QuarterPlan/#market) | 哪款值得再投 1,000 元 | 同一款手环，备货 32 件时加投会**少赚 465 元**，备货 34 件时会**多赚 605 元** |
| [跨季排产](https://wmm-702702.github.io/QuarterPlan/#production) | 哪些货提前做，哪些留到下季 | 从只排当季改为每次安排三季，六季累计利润**增加 21,094 元（7.0%）** |
| [现款与赊销](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1) | 至少收多少现款能按时还债 | 接 27 件现款、73 件赊销，比各接 50 件**多赚 690 元** |
| [资金周转](https://wmm-702702.github.io/QuarterPlan/#funding) | 借多少、哪笔货款提前收 | 借款搭配提前收款，比只提前收款**节省 1,120 元（30.1%）** |

### 1. 广告与排产

填入广告预算、可用产能和对手的供货上限，QuarterPlan 会列出各款产品的广告费和生产数量。「全组合保底」会比较两队可能的投法，选出最坏情况下收益最高的方案。

以《创业之星》[智能手环公开训练模板](http://www.xcbds.com/cyds/article/detail_view?id=586)的华东零售市场第二季度为例。三队各有 12,000 元广告预算，我方最多生产 170 件。广告费按 1,000 元一档分配，两队各有 455 种花完预算的投法，合计 **207,025 种组合**。

| 决策方法 | 实际广告支出 | 最低收益 | 平均收益 |
| :--- | ---: | ---: | ---: |
| 四款各投 3,000 元，再安排生产 | 12,000 元 | 41,787 元 | 45,023 元 |
| 按三种常见投法，选择平均收益最高的方案 | 6,000 元 | 44,730 元 | 50,056 元 |
| 考虑两队各自的投法，选择最低收益最高的方案 | 5,000 元 | **46,338 元** | 49,945 元 |

三份计划都按这 207,025 种组合逐一计算，取最低值和平均值。收益是销售毛利减去广告费和压货损失。需求来自公开模板，成本、供货上限和分单公式为训练设定。

保底方案比四款均投少花 7,000 元广告费，最低收益高 **4,551 元（10.9%）**。与按三种常见投法排产相比，最低收益高 **1,608 元（3.6%）**，平均收益低 **111 元**。具体分配如下：

| 我方决策 | 康护款 | 运动款 | 轻薄款 | 商务款 | 合计 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| 广告费（元） | 0 | 1,000 | 2,000 | 2,000 | 5,000 |
| 生产量（件） | 62 | 40 | 32 | 34 | 168 |
| 最不利投法下的销量（件） | 62 | 34 | 26 | 34 | 156 |

康护款没有投广告。市场需要 135 件，另外两队最多分别供应 28 件和 45 件，余下的 **62 件**不投广告也能卖完。产能还剩两件，是因为保持其他决策不变，任一款再做一件，最低收益都会下降 47 至 90 元。

[![对手广告组合、九轮求解的收益上下限和各款多做一件的收益变化](docs/assets/market-rivals.webp)](https://wmm-702702.github.io/QuarterPlan/#market/rivals)

把第一季到第六季分别作为起点，固定产能和预算，期初库存、结转需求和历史广告都从零开始。与均投相比，保底方案在[六个单季案例](docs/market.md#experiments)中的最低收益提高了 **4,237 至 4,883 元**。

[比较五种方案](https://wmm-702702.github.io/QuarterPlan/#market/compare) · [查看两队的投法](https://wmm-702702.github.io/QuarterPlan/#market/rivals) · [分单规则与排产算法](docs/market.md) · [Python 实现](experiments/defense.py)

### 2. 广告回本测算

选中一款产品，决策表会显示再投 1,000 元预计能多卖几件、至少多卖几件才能回本。轻薄款每件毛利 445 元，每多卖一件还能省下 90 元压货费，所以**至少多卖 2 件**才值得加投。

沿用第二季度的数据，假设另外两队均分广告预算。轻薄款的投放从 2,000 元增加到 3,000 元后，能接的订单从 31 件增至 34 件，实际多卖多少取决于有多少货：

| 备货量 | 加投前销量 | 加投后销量 | 扣除新增广告费后的收益变化 |
| ---: | ---: | ---: | ---: |
| 32 件 | 31 件 | 32 件 | 535 × 1 − 1,000 = **−465 元** |
| 34 件 | 31 件 | 34 件 | 535 × 3 − 1,000 = **+605 元** |

[![轻薄款的广告费、产量与收益，右下角显示多投一千元的回本门槛](docs/assets/market-plan.webp)](https://wmm-702702.github.io/QuarterPlan/#market)

### 3. 跨季排产

在六季手环工厂中，每次开工都要付一笔固定费用。提前生产会增加仓储费，推迟生产则可能多付一次开工费。下表比较两种计划：一种只安排当季生产，另一种把当季和随后两季的订单、工时和付款安排一起考虑。

| 方案 | 六季累计利润 | 期间最低现金余额 |
| :--- | ---: | ---: |
| 每次只安排当季 | 300,088 元 | 306 元 |
| 每次安排三季 | 321,182 元 | 1 元 |

三季计划每次只执行第一季，下一季再根据实际库存和现金重新计算，这种做法称为滚动优化。在这组订单下，六季累计利润增加了 **21,094 元**，但第二季付完生产款后，账上只剩 **1 元**。

如果把第一季备好的 137 件 Air 手环推迟到第二季再做，其他决定不变，多付一次开工费后，生产付款时就会差 **3,214 元**。现金流水图把这笔缺口标在了「开工与生产」这一行。

[![第二季现金流水：生产付款后余额降至负 3,214 元](docs/assets/q2-cash.webp)](docs/guide.md#stock)

[调整第一季的库存上限](https://wmm-702702.github.io/QuarterPlan/#experiment/stock/3/136) · [查看工作台演示](docs/assets/tour.webp) · [逐季复盘](https://wmm-702702.github.io/QuarterPlan/#review) · [排产与现金流模型](docs/model.md)

### 4. 现款与赊销

100 件手环，现款每件收 150 元，赊销每件能收 180 元，但要到下季才到账。付完生产款后，账上有 2,000 元，本季还要还款 6,000 元。要补足 4,000 元，至少有 **27 件**得收现款。

| 现款 / 赊销 | 本季利润 | 还款后余额 |
| :--- | ---: | ---: |
| 50 件 / 50 件 | 6,500 元 | 3,500 元 |
| 27 件 / 73 件 | **7,190 元** | 50 元 |
| 26 件 / 74 件 | 7,220 元 | 缺 100 元 |

[![现款订单从 20 件增加到 60 件时，资金缺口和利润如何变化](docs/repayment.webp)](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)

### 5. 资金周转

第一季要付 62,000 元，账上有 10,000 元，季末还要留 5,000 元。即使借满 40,000 元，扣息后实际到账 38,000 元，仍差 19,000 元。

把第二季到期的 20,000 元货款提前收回，扣除手续费后能拿到 19,400 元。这样第一季末还剩 **5,400 元**。借款利息和提前收款手续费合计 **2,600 元**，只提前收款则要花 3,720 元。

[![四种周转方案的资金缺口、总费用和逐季流水](docs/assets/funding.webp)](https://wmm-702702.github.io/QuarterPlan/#funding)

[调整收支和借款上限](https://wmm-702702.github.io/QuarterPlan/#funding) · [借款与提前收款的计算方法](docs/model.md#funding)

## 算法与实验数据

| 实验内容 | 数据规模 | 结果 |
| :--- | :--- | :--- |
| [平均收益与最坏损失的权衡](docs/market.md#experiments) | [72 组广告与产能组合](experiments/market.csv)，288 次独立整数求解 | 与追求平均收益相比，63 组的最坏损失更小，9 组持平；平均每组少赚约 191 元 |
| [订单下滑时的资金缺口](docs/experiments.md#orders) | 2,400 组模拟订单，5 种策略 | 六季下滑的 600 组里，保守滚动有 232 组缺钱，现金保护有 300 组 |
| [计划周期对利润的影响](docs/experiments.md#windows) | 六季日常波动，比较 6 种规划长度 | 在各长度都能付款的 139 组里，三季比单季多赚的中位数为 15,840 元 |
| [两种模型的求解效率](docs/experiments.md#formulation) | 1,600 家模拟工厂，3,200 次求解 | 1,588 对利润相同，其中 631 对改写后更快 |

**最优利润的独立核验。** [工厂 F38-246](https://wmm-702702.github.io/QuarterPlan/#experiment/model/F38-246) 的两个模型分别报出 101,323 元和 101,322 元。逐季核账确认前者可行，另一套独立模型又排除了 101,324 元。[查看两份计划的核验过程](notebooks/04-model-verification.ipynb) · [全部 1,600 组验证记录](docs/experiments.md#independent)

## 从源码运行

使用 Python 3.12、PuLP 和开源求解器 HiGHS，无需商业授权。

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example factory --horizon 3
```

[安装本机工作台](docs/guide.md#build) · [四份 Python 算例](notebooks/README.md) · [提交案例或问题](https://github.com/WMM-702702/QuarterPlan/issues/new/choose) · [参与开发](CONTRIBUTING.md) · [更新记录](CHANGELOG.md)

## 许可证

[MIT](LICENSE)
