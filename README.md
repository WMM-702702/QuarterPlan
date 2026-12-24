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

## 决策案例

以下五个案例均可在线复算。前两个共用一组市场数据，先看单款手环的广告回报，再给四款产品分配广告预算和产能。跨季备货、接单回款和资金周转各用一组独立数据。

### 1. 备货量对广告回报的影响

《创业之星》[智能手环公开训练模板](http://www.xcbds.com/cyds/article/detail_view?id=586)给出了华东零售市场的季度需求。以第二季度为例，假设另外两队都把广告费均分给四款手环。轻薄款的广告费从 2,000 元增加到 3,000 元后，可接订单从 31 件增加到 34 件。

轻薄款每件毛利 445 元，每多卖一件还能省下 90 元压货费。备货 32 件时，新增的 3 件订单只能交付 1 件，扣掉多投的 1,000 元，收益减少 **465 元**。备货 34 件时，3 件都能交付，收益增加 **605 元**。

下图横轴是广告费，纵轴是产量。颜色越绿，扣除广告费和压货损失后的收益越高。点击图片可打开对应的试算表。

[![轻薄款的广告费、产量与收益，右下角显示多投一千元的回本门槛](docs/assets/market-plan.webp)](https://wmm-702702.github.io/QuarterPlan/#market)

### 2. 三队竞争下的广告投放与排产

沿用上例的市场需求，这次需要在其他两队公布投放方案前确定广告费和产量。三队各有 12,000 元广告预算，按 1,000 元一档分给四款产品。每队有 455 种花完预算的投法，另外两队的投法共有 **207,025 种组合**。我方产能为 170 件。

QuarterPlan 先按三种常见投法排产。每轮找出让当前方案收益最低的对手组合，加入下一轮计算。第 9 轮得到以下方案：

| 我方决策 | 康护款 | 运动款 | 轻薄款 | 商务款 | 合计 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| 广告费（元） | 0 | 1,000 | 2,000 | 2,000 | 5,000 |
| 生产量（件） | 62 | 40 | 32 | 34 | 168 |
| 最不利投法下的销量（件） | 62 | 34 | 26 | 34 | 156 |

康护款的市场需求为 135 件，两队最多分别供应 28 件和 45 件。即使不投广告，剩下的 **62 件**也能全部售出。整份计划还剩 2 件产能。固定其他决策后，任一款多做一件，最低收益都会下降 47 至 90 元。

只考虑算法找出的 11 组投法，任何方案能保证的净贡献都不超过 **46,338 元**。把上表的方案放到全部 207,025 种组合中逐一检验，最低净贡献恰好也是 **46,338 元**。作为对照，四款均分全部预算后再优化产量，最低净贡献为 41,787 元。

[![对手广告组合、九轮求解的收益上下限和各款多做一件的收益变化](docs/assets/market-rivals.webp)](https://wmm-702702.github.io/QuarterPlan/#market/rivals)

[比较五种方案](https://wmm-702702.github.io/QuarterPlan/#market/compare) · [分单规则、排产算法与最优性证明](docs/market.md) · [Python 实现](experiments/defense.py)

前两个案例的市场需求取自公开训练模板，成本、对手供货量和广告分单公式为练习设定。净贡献按当季销售毛利减去广告费和压货损失计算。

### 3. 跨季度备货与开工成本

在六季手环工厂中，每次开工都要付一笔固定费用。提前生产会增加仓储费，推迟生产则可能多付一次开工费。下表比较两种计划：一种只安排当季生产，另一种把当季和随后两季的订单、工时和付款安排一起考虑。

| 方案 | 六季累计利润 | 期间最低现金余额 |
| :--- | ---: | ---: |
| 每次只安排当季 | 300,088 元 | 306 元 |
| 每次安排三季 | 321,182 元 | 1 元 |

三季计划每次只执行第一季，下一季再根据实际库存和现金重新计算，这种做法称为滚动优化。在这组订单下，六季累计利润增加了 **21,094 元**，但第二季付完生产款后，账上只剩 **1 元**。

如果把第一季备好的 137 件 Air 手环推迟到第二季再做，其他决定不变，多付一次开工费后，生产付款时就会差 **3,214 元**。现金流水图把这笔缺口标在了「开工与生产」这一行。

[![第二季现金流水：生产付款后余额降至负 3,214 元](docs/assets/q2-cash.webp)](docs/guide.md#stock)

[调整第一季的库存上限](https://wmm-702702.github.io/QuarterPlan/#experiment/stock/3/136) · [查看工作台演示](docs/assets/tour.webp) · [逐季复盘](https://wmm-702702.github.io/QuarterPlan/#review) · [排产与现金流模型](docs/model.md)

### 4. 还款日前的现款与赊销分配

100 件手环，现款每件收 150 元，赊销每件能收 180 元，但要到下季才到账。期初有 12,000 元，付完 10,000 元生产款后，还要在本季还款 6,000 元。程序先算出按时还款至少要接多少现款单，再把其余产量留给利润更高的赊销单。

接 26 件现款，仍差 100 元；接 **27 件现款、73 件赊销**，还款后剩 50 元，利润为 7,190 元。再多接一件现款，利润就少 30 元。图中橙线标出了这个分界点。

[![现款订单从 20 件增加到 60 件时，资金缺口和利润如何变化](docs/repayment.webp)](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)

### 5. 借款与提前收款的成本比较

第一季要付 62,000 元，账上有 10,000 元，季末还要留 5,000 元。即使借满 40,000 元，扣息后实际到账 38,000 元，仍差 19,000 元。

程序按每笔货款的到期日，比较不融资、只借款、只提前收款和两者组合的六季流水。这个例子里，借 40,000 元，再提前收回 20,000 元货款，季末剩 **5,400 元**。利息和手续费合计 2,600 元，比只提前收款少花 **1,120 元**。

[![四种周转方案的资金缺口、总费用和逐季流水](docs/assets/funding.webp)](https://wmm-702702.github.io/QuarterPlan/#funding)

[调整收支和借款上限](https://wmm-702702.github.io/QuarterPlan/#funding) · [借款与提前收款的计算方法](docs/model.md#funding)

## 实验与复现

| 实验内容 | 数据规模 | 结果 |
| :--- | :--- | :--- |
| [平均收益与最坏损失的权衡](docs/market.md#experiments) | [72 组广告与产能组合](experiments/market.csv)，288 次独立整数求解 | 与追求平均收益相比，63 组的最坏损失更小，9 组持平；平均每组少赚约 191 元 |
| [订单下滑时的资金缺口](docs/experiments.md#orders) | 2,400 组模拟订单，5 种策略 | 六季下滑的 600 组里，保守滚动有 232 组缺钱，现金保护有 300 组 |
| [计划周期对利润的影响](docs/experiments.md#windows) | 六季日常波动，比较 6 种规划长度 | 在各长度都能付款的 139 组里，三季比单季多赚的中位数为 15,840 元 |
| [两种模型的求解效率](docs/experiments.md#formulation) | 1,600 家模拟工厂，3,200 次求解 | 1,588 对利润相同，其中 631 对改写后更快 |

**最优利润的独立核验。** [工厂 F38-246](https://wmm-702702.github.io/QuarterPlan/#experiment/model/F38-246) 的两个模型分别报出 101,323 元和 101,322 元。逐季核账确认前者可行，另一套独立模型又排除了 101,324 元。[查看计划并复算](notebooks/04-model-verification.ipynb) · [全部 1,600 组验证记录](docs/experiments.md#independent)

## 从源码运行

使用 Python 3.12、PuLP 和开源求解器 HiGHS，无需商业授权。

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example factory --horizon 3
```

[安装本机工作台](docs/guide.md#build) · [四份 Python 算例](notebooks/README.md) · [提交案例或问题](https://github.com/WMM-702702/QuarterPlan/issues/new/choose) · [参与开发](CONTRIBUTING.md) · [更新记录](CHANGELOG.md)

## 许可证

[MIT](LICENSE)
