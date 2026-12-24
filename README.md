# QuarterPlan

[![Checks](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/WMM-702702/QuarterPlan?color=007b63)](https://github.com/WMM-702702/QuarterPlan/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/WMM-702702/QuarterPlan/total?color=4069ab)](https://github.com/WMM-702702/QuarterPlan/releases)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab)](https://www.python.org/downloads/)
[![License: MIT](https://img.shields.io/github/license/WMM-702702/QuarterPlan)](LICENSE)

QuarterPlan 是为“学创杯”创业综合模拟赛项开发的经营决策训练工具。每个季度，四款产品各投多少广告、生产多少件？拿到订单以后，怎样分配现款和赊销，才能按时还款？可以直接在网页里试算，也可以导入 Excel 对比两份计划。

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

本项目作者获 **2025 年第十二届“学创杯”创业综合模拟赛项全国特等奖**，在队内负责整体经营决策。QuarterPlan 以团队参赛时的决策方法为基础，用 Python 实现了多季度排产、接单与现金流的联合优化。源码采用 [MIT 开源许可证](LICENSE)。

## 广告与排产

比赛时，我们用 Excel 算广告和备货的参考值。赛后把这个问题单独拿出来做了一个模型：**不知道另外两队会怎么投，只能交一份排产表，怎样让最坏情况下也能赚得尽量多？**

以公开手环训练模板的华东零售市场第二季度为例。三队各有 12,000 元广告预算，我方能生产 170 件。按每千元一档计算，两队各有 455 种花完预算的投法，合起来有 207,025 种。

| 我方决策 | 康护款 | 运动款 | 轻薄款 | 商务款 | 合计 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| 广告费（元） | 0 | 1,000 | 2,000 | 2,000 | 5,000 |
| 生产量（件） | 62 | 40 | 32 | 34 | 168 |
| 最不利投法下的销量（件） | 62 | 34 | 26 | 34 | 156 |

康护款一分钱也没投，却安排了最多产量。原因在对手那边：市场要 135 件，两队各自最多供 28 和 45 件，剩下的 **62 件**不用再花钱争。至于空下来的两件产能，固定其他决策后，任一款多做一件，保底收益反而会降 47 至 90 元。

[![第二季度：两队的投放组合、逐轮收紧的收益上下限，以及多生产一件的影响](docs/assets/market-rivals.webp)](https://wmm-702702.github.io/QuarterPlan/#market/rivals)

从三种投法开始，每轮找一组能让当前方案赚得更少的对手，加入下一轮排产。第 9 轮只需同时考虑 11 组投法，就把最低净贡献的理论上限压到 **46,338 元**。逐一检查全部组合，表中方案最少也能赚到这个数。作为对照，花完预算、四款均投再优化产量，最低为 41,787 元。

[在线改投放和产量](https://wmm-702702.github.io/QuarterPlan/#market) · [比较五种方案](https://wmm-702702.github.io/QuarterPlan/#market/compare) · [规则出处、算法推导与复现](docs/market.md) · [Python 源码](experiments/defense.py)

需求取自公开训练模板；成本、对手供货量和广告分单公式为自拟训练参数。以上结果来自赛后模型，金额为当季销售毛利扣除广告费与压货损失。

## 快速开始

直接[打开网页版](https://wmm-702702.github.io/QuarterPlan/)，不用安装软件。广告与排产可直接计算。首次求解多季度工厂模型时，浏览器会下载约 19 MB 的计算组件。订单和方案在本机计算。

- **第一次参赛**：[试做 100 件手环的接单题](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)。赊销每件多赚 30 元，为什么还要留 27 件收现款？
- **已经有排产表**：下载 [Excel 练习表](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-factory.xlsx)，改完生产量和接单量，从「导入导出」导回网页。另有[五份练习方案](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Examples.zip)。
- **练资金周转**：[比较借款和提前收款](https://wmm-702702.github.io/QuarterPlan/#funding)。第一题里，只借款还差 19,000 元；借款配合提前收款，费用比只提前收款少 1,120 元。

没有稳定网络时，可[下载 Windows x64 版](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Windows-x64.zip)，完整解压后双击 `Start QuarterPlan.cmd`。

[![六季手环工厂的经营总览，点击查看工作台演示](docs/assets/overview.webp)](docs/assets/tour.webp)

## 六季手环工厂

同样的订单和设备，每次只安排当季，和每次安排三季、只执行第一季，结果有什么区别？后者在下一季会根据库存和现金重新安排，叫滚动优化。

| 方案 | 六季累计利润 | 期间最低现金余额 |
| :--- | ---: | ---: |
| 每次只安排当季 | 300,088 元 | 306 元 |
| 每次安排三季 | 321,182 元 | 1 元 |

在这组订单下，滚动优化多赚了 21,094 元，但第二季付完生产款后只剩 1 元。如果把 137 件手环从第一季推迟到第二季生产，其他决定不变，就要多付一次开工费，付款时会[差 3,214 元](docs/assets/q2-cash.webp)。

工厂和订单均为自拟练习，参考《创业之星》[智能手环公开模板](http://www.xcbds.com/cyds/article/detail_view?id=586)。赛时团队用 Excel 比较方案，Python 版是赛后开发的独立训练工具，不计算官方得分。

## 实验与复现

| 研究问题 | 实验记录 | 结果 |
| :--- | :--- | :--- |
| [对手投向不确定，应该保平均还是防失手？](docs/market.md#experiments) | [72 组广告与产能组合](experiments/market.csv)，288 次独立整数求解 | 最小后悔方案在 63 组里缩小了最坏差距，另 9 组持平；平均每组少赚约 191 元 |
| [订单下滑时，哪种方案更稳？](docs/experiments.md#orders) | 2,400 组模拟订单，5 种策略 | 六季下滑的 600 组里，保守滚动有 232 组缺钱，现金保护有 300 组 |
| [多看两季能多赚多少？](docs/experiments.md#windows) | 六季日常波动，比较 6 种规划长度 | 在各长度都能付款的 139 组里，三季比单季多赚的中位数为 15,840 元 |
| [改写模型能加快求解吗？](docs/experiments.md#formulation) | 1,600 家模拟工厂，3,200 次求解 | 1,588 对利润相同，其中 631 对改写后更快 |

**两个“最优解”差了 1 元。** [工厂 F38-246](https://wmm-702702.github.io/QuarterPlan/#experiment/model/F38-246) 的两个模型分别报出 101,323 元和 101,322 元。逐季核账确认前者可行，另一套独立模型又排除了 101,324 元。[查看计划并复算](notebooks/04-model-verification.ipynb) · [全部 1,600 组验证记录](docs/experiments.md#independent)

## 从源码运行

使用 Python 3.12、PuLP 和开源求解器 HiGHS，无需商业授权。

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example factory --horizon 3
```

[安装本机工作台](docs/guide.md#build) · [四份 Python 算例](notebooks/README.md) · [提交案例或问题](https://github.com/WMM-702702/QuarterPlan/issues/new/choose) · [参与开发](CONTRIBUTING.md) · [更新记录](CHANGELOG.md)

## 许可证

[MIT](LICENSE)
