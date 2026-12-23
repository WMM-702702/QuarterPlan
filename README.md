# QuarterPlan

[![Checks](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/WMM-702702/QuarterPlan/actions/workflows/checks.yml)
[![Release](https://img.shields.io/github/v/release/WMM-702702/QuarterPlan?color=007b63)](https://github.com/WMM-702702/QuarterPlan/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/WMM-702702/QuarterPlan/total?color=4069ab)](https://github.com/WMM-702702/QuarterPlan/releases)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776ab)](https://www.python.org/downloads/)
[![License: MIT](https://img.shields.io/github/license/WMM-702702/QuarterPlan)](LICENSE)

QuarterPlan 是为“学创杯”创业综合模拟赛项开发的经营决策训练工具。输入订单预测、可用工时和还款计划，程序会逐季安排生产和接单，算出利润和现金余额。也可以导入自己的 Excel 方案，逐笔对比两份计划的收支。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/cover.webp">
  <img src="docs/assets/cover.gif" width="100%" alt="QuarterPlan 学创杯经营决策训练">
</picture>

<p align="center">
  <a href="https://wmm-702702.github.io/QuarterPlan/"><strong>在线体验</strong></a> ·
  <a href="https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Windows-x64.zip">Windows 下载</a> ·
  <a href="docs/guide.md">使用指南</a> ·
  <a href="docs/model.md">数学模型</a> ·
  <a href="docs/experiments.md">实验结果</a> ·
  <a href="README.en.md">English</a>
</p>

本项目作者获 **2025 年第十二届“学创杯”创业综合模拟赛项全国特等奖**，在队内负责整体经营决策。QuarterPlan 以团队参赛时的决策方法为基础，用 Python 实现了多季度排产、接单与现金流的联合优化。源码采用 [MIT 开源许可证](LICENSE)。

## 快速开始

直接[打开网页版](https://wmm-702702.github.io/QuarterPlan/)，不用安装软件。第一次修改参数并求解时，浏览器会下载约 19 MB 的计算组件。订单和方案在本机计算。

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
