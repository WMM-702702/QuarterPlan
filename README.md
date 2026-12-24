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
  <a href="README.en.md">English</a>
</p>

## 快速开始

[打开网页版](https://wmm-702702.github.io/QuarterPlan/)即可试算。广告与排产直接在浏览器中运行。首次求解多季度工厂模型时，浏览器会下载约 19 MB 的计算组件。

- **用自己的数据**：下载 [Excel 练习表](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-factory.xlsx)，改好生产量和接单量，从「导入导出」导回网页。也可以直接载入[五份练习方案](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Examples.zip)。
- **离线使用**：下载 [Windows x64 版](https://github.com/WMM-702702/QuarterPlan/releases/latest/download/QuarterPlan-Windows-x64.zip)，完整解压后双击 `Start QuarterPlan.cmd`。

## 经营决策练习

第一次用，建议先做[接单与还款](#1-接单与还款)。只改一个数，就能看出利润和账上现金的区别。再练[广告投放](#2-广告投放)和[四款产品的排产](#3-四款产品的排产)，最后看[跨季备货](#4-跨季备货)和[资金周转](#5-资金周转)。

第 2、3 节共用一张决策表，建议连着做。其他练习可以单独打开。

### 1. 接单与还款

打开[还款日的 100 件订单](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)，把现款订单调到 **26 件**，点「提交决定」。「决策复盘」里显示利润 7,220 元，还款却差 100 元。把现款订单从 26 件加到 **27 件**，对照「决策复盘」里的利润和还款后余额。

一件赊销单能卖 180 元，下季才到账。换成现款单，这季就能收到 150 元。多接这一件现款单，利润少了 30 元，还款后却能剩下 50 元。

[![现款订单从 20 件增加到 60 件时，资金缺口和利润如何变化](docs/repayment.webp)](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)

这类题可以从还款日往前倒推：

1. 期初有 12,000 元，先付 10,000 元生产款，手里还剩 2,000 元。
2. 本季要还 6,000 元，季末允许一分不留，所以还要收回 4,000 元。
3. 4,000 ÷ 150 = 26.67，现款单至少接 27 件。剩下 73 件都能赊销，利润是 7,190 元。

试着把现款单再调到 50 件。多收的 23 件现款每件少赚 30 元，合计少赚 690 元。如果题目要求季末留一笔钱，记得把它也加到第二步。

### 2. 广告投放

打开[广告与排产](https://wmm-702702.github.io/QuarterPlan/#market)，保持第二季度和对手「四款均投」，选中「轻薄款」。广告栏的单位是千元，填 2 就是投 2,000 元。

先看图下方的「回本至少多卖」。轻薄款每卖一件赚 445 元，卖掉一件已经做好的货还能省下 90 元压货费。要收回新增的 1,000 元广告费，至少得多卖 **2 件**。

[![轻薄款的广告费、产量与收益，右下角显示多投一千元的回本门槛](docs/assets/market-plan.webp)](https://wmm-702702.github.io/QuarterPlan/#market)

现在只改轻薄款，按顺序试三次。每次改完按回车，看图下方的销量和金额。这里的「净贡献」就是卖货赚的毛利，扣掉广告费和压货损失。

| 广告栏（千元） | 生产栏（件） | 售出 | 轻薄款净贡献 |
| ---: | ---: | ---: | ---: |
| 2 | 32 | 31 件 | 11,705 元 |
| 3 | 32 | 32 件 | 11,240 元 |
| 3 | 34 | 34 件 | 12,130 元 |

第二行能接到 34 件订单，手里却只有 32 件货。广告多花了 1,000 元，只多卖一件，少赚了 **465 元**。第三行把剩余两件产能也给了轻薄款，比最初方案多赚 **425 元**。

再把广告改回 2，产量留在 34。此时页面提示再投 1,000 元能多赚 **605 元**。这个数是和「做 34 件、投 2,000 元」相比。投 2,000 元时只能卖 31 件，做 34 件比做 32 件多压了两件货，多花了 2 × 90 = 180 元。两次对比差的正是这 180 元。

### 3. 四款产品的排产

把轻薄款的广告改回 3，产量保持 34 件。看页面顶部的两个数：「本季净贡献」从 49,142 元升到 49,567 元，「最低净贡献」却从 46,338 元降到 46,263 元。

前一个数按你选的对手投法算，后一个数按对本队最不利的投法算。要是另外两队都均投，这次调整多赚 425 元；换一种投法，多做的货就可能卖不掉。两份方案各自最差的结果相比，调整后的方案少赚 75 元。

点「恢复推荐」，选「康护款」，看下方的「订单去向」。市场需要 135 件。假设三队都供得上货，按当前投法只能分到 40 件；但甲队最多供 28 件，乙队最多供 45 件，剩下的 62 件都能分给本队。这就是推荐表里康护款广告填 0、产量却填 62 的原因。

[打开方案对照](https://wmm-702702.github.io/QuarterPlan/#market/compare)，对比三种安排：

| 方案 | 排产时考虑什么 | 最低收益 | 平均收益 |
| :--- | :--- | ---: | ---: |
| 均投全部预算 | 先给每款分 3,000 元，再定产量 | 41,787 元 | 45,023 元 |
| 三类等权 | 假设对手主攻大众款、均投、主攻高端款的机会相同 | 44,730 元 | 50,056 元 |
| 全组合保底 | 两队可以各自分配广告费，尽量提高最差情况下的收益 | 46,338 元 | 49,945 元 |

另外两队各有 12,000 元预算，按千元分给四款产品，每队有 455 种花完预算的分法。两队各自选择，就有 455 × 455 = 207,025 种组合。保底方案比均投的最低收益高 4,551 元。和「三类等权」相比，它把最低收益提高了 1,608 元，平均却少赚 111 元。表里的平均数把每种组合都算了一次。

打开[对手拆解](https://wmm-702702.github.io/QuarterPlan/#market/rivals)，把轮次滑杆拖到第 1 轮，点「试用本轮方案」，再点「定位最坏组合」。程序先按三种常见投法排产，再找出让这份计划赚得最少的两队投法，下一轮就把它也考虑进去。拖到第 9 轮再试一次。轻薄款的 1,000 元广告费挪到了商务款，商务款的产量从 30 件加到 34 件。四款合计的最低收益从 44,957 元变成了 46,338 元。

[![对手广告组合、九轮求解的收益上下限和各款多做一件的收益变化](docs/assets/market-rivals.webp)](https://wmm-702702.github.io/QuarterPlan/#market/rivals)

回到「本季决策」，点「市场参数」，把甲、乙两队的康护款上限从 28、45 改为 60、72，点「重新计算」后再点「求保底方案」。现在推荐产量从 62 件降到了 45 件。甲、乙两队能接下更多订单，原先因它们供货不足而重新分给本队的订单就少了。

如果拿不准对手能供多少，分别按偏低和偏高的估计排一次。重点看两次产量差得最大的那一款，先确认备货依据，再决定是否开工。练下一季时，在「本季决策」选好对手投向再结算，剩货、没分完的市场需求和前两季的广告影响都会带过去。

这两节的市场需求取自《创业之星》[智能手环公开训练模板](http://www.xcbds.com/cyds/article/detail_view?id=586)。产品成本、对手供货上限和广告分单公式采用[练习设定](docs/market.md)。

### 4. 跨季备货

打开[第一季的 Air 库存上限](https://wmm-702702.github.io/QuarterPlan/#experiment/stock/3/136)，选「前三季」。先把上限放在 136 件，记下「实际保留」，再调到 137 件。

| 第一季末最多能存 | 实际留到下季 | 前三季合计利润 |
| ---: | ---: | ---: |
| 136 件 | 128 件 | 122,408 元 |
| 137 件 | 137 件 | 122,411 元 |

[![库存上限、实际备货量和下一季开工安排](docs/assets/stock.webp)](https://wmm-702702.github.io/QuarterPlan/#experiment/stock/3/136)

上限只放宽了 1 件，实际备货却多了 9 件。因为工厂每次开工都要付固定费用，几款产品又共用工时。把上限改到 137 件后，程序会重新安排各款的产量和开工时间。往下对照「第一季的备货」和「第二季的开工」，再看两季各自的利润变化。

判断这个仓位值多少钱，看的是两份计划的总利润差。第一季少赚 45 元，第二季多赚 48 元，合计只多 **3 元**。如果租这个额外仓位要 5 元，在这组三季计划里就不值得租。切到「全部六季」时，再比较一次，别把三季的答案直接带过去。

### 5. 资金周转

打开[资金周转](https://wmm-702702.github.io/QuarterPlan/#funding)，选「首季备货」。先看「资金缺口」这一列。第一季要付 62,000 元，账上只有 10,000 元，季末还得留 5,000 元，合计要补 **57,000 元**。

1. 选「只借款」。借满 40,000 元，先扣 2,000 元利息，真正到账 38,000 元，还差 19,000 元。
2. 选「两者可组合」。把下季到期的 20,000 元货款提前收回，扣掉 600 元手续费，到账 19,400 元。季末剩 5,400 元，比要求多留了 400 元。
3. 再选「只提前收款」。两份方案都能按时付款，这时才比较费用：只提前收款要花 3,720 元，组合方案花 2,600 元，相差 1,120 元。

[![四种周转方案的资金缺口、总费用和逐季流水](docs/assets/funding.webp)](https://wmm-702702.github.io/QuarterPlan/#funding)

最后往下看「逐季流水」。选回「两者可组合」，第二季的「到期收款」里已经没有那 20,000 元了。把货款提前收回，只是换了到账日期。换成「先还后收」那道题，先找还本金的季度和客户付款的季度，再决定什么时候提前收款。

## 同组练习

在[四季经营](https://wmm-702702.github.io/QuarterPlan/#practice/seasons/1)里点「复制邀请」，队友会拿到同一道题。各自提交前，先记下这季最担心哪一笔钱付不出，或者哪一款可能压货。结束后从大家第一次做出不同决定的季度开始看，比较那一季的库存、下季能收到的货款和还款后的余额。

## 从源码运行

使用 Python 3.12、PuLP 和开源求解器 HiGHS，无需商业授权。

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example factory --horizon 3
```

[安装本机工作台](docs/guide.md#build) · [排产与现金流模型](docs/model.md) · [Python 算例](notebooks/README.md) · [提交案例或问题](https://github.com/WMM-702702/QuarterPlan/issues/new/choose) · [参与开发](CONTRIBUTING.md) · [更新记录](CHANGELOG.md)

## 许可证

[MIT](LICENSE)
