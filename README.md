<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/cover.webp">
  <img src="docs/assets/cover.gif" width="100%" alt="QuarterPlan 学创杯经营决策训练：在六个季度里安排生产、接单和回款。工厂里的小车在仓库和生产线之间运货。">
</picture>

## 2025 学创杯全国特等奖，从我们队的 Excel 表说起

第十二届“学创杯”全国总决赛，我和队友拿到了**创业综合模拟赛项全国特等奖**。我在队里负责整体决策。我们在《创业之星》里经营公司，在 Excel 里拉表算账。每季做决定前，我们会把几种方案列在一起，算出参考值再拍板。

今年带学弟学妹备赛，我想让大家拿同一批订单再做一遍，**第二遍只改一个决定**。比如第一季少做 137 件手环，等第二季真有订单了再做。省下了仓储费，手里的钱就一定更多吗？

**QuarterPlan** 就是我赛后用 Python 写的《创业之星》经营决策训练工具。它沿用了队里用 Excel 比方案的办法。你填一份生产和接单计划，程序再排一份，逐笔算到第六季。哪一季少赚了钱，哪笔生产款付不起，都能翻开流水核对。

下面三道练习，第一道改两格 Excel，第二道换一季生产，第三道和队友分头做完再对账。[源码](quarterplan/)和[实验数据](experiments/)按 [MIT 许可](LICENSE)分享。

[下载 Excel 练习表](web/public/QuarterPlan-factory.xlsx?raw=true) · [运行工作台](#run) · [四季经营挑战](#challenge) · [看六季复盘](#review) · [Python 算例](notebooks/three-units.ipynb) · [数学模型](docs/model.md) · [复现实验](docs/experiments.md)

### 我们那届怎么比

[2025 年总决赛通知](http://www.xcbds.com/cyds/article/detail_view?id=2073)把创业综合模拟分为软件对抗和创业计划书两部分，小组第一名分别计 70 分和 30 分。软件对抗要连续经营**六个虚拟季度**，开赛前抽签决定模板和数据。[第 9 页：六季赛制与分值](http://www.xcbds.com/cyds/dam/userfiles/images/20250928-173446341.jpg) · [第 10 页：软件成绩怎么算](http://www.xcbds.com/cyds/dam/userfiles/images/20250928-173502182.jpg)

我挑了队里最需要一起算的一件事：**销售答应了交货，生产来得及做，财务能不能按时付钱？** 以下练习参考《创业之星》公开的智能手环模板，使用自拟的工厂、订单和金额。

<a id="excel"></a>
## 第二季还款前：把多少件赊销改成现款？

在《创业之星》里，下一季一开头就到账的钱，能拿来还这一季末到期的借款吗？按[智能手环标准练习规则](http://www.xcbds.com/cyds/dam/userfiles/files/20260106-145223798.pdf)第 16 页，本季末第 16 步是**银行还贷**，下季初第 3 步才是**收回应收账款**。第 17 页说明，比赛按当场抽到的模板执行。

打开[六季工厂练习表](web/public/QuarterPlan-factory.xlsx?raw=true)，看「我的方案」第 14 行。第二季已经安排生产 160 件 Air，现款卖 26 件，赊销 134 件。还本后预计剩 8,434 元，离练习表设的 16,000 元留款要求差 **7,566 元**。

每件赊销能卖 334 元，下季才收钱。现款只卖 298 元，本季就能用。保持总件数不变，**你会把多少件改成现款？** 可以先改 `E14` 和 `F14`，再对答案。

<details>
<summary>展开对账：改 25 件和改 26 件，差在哪儿？</summary>

| 第二季 Air | E14 现款 | F14 赊销 | 还本后余额 | 比 16,000 元多或少 |
| :--- | ---: | ---: | ---: | ---: |
| 原计划 | 26 | 134 | 8,434 元 | −7,566 元 |
| 换 25 件 | 51 | 109 | 15,884 元 | −116 元 |
| 换 26 件 | 52 | 108 | 16,182 元 | +182 元 |

每换一件，第二季就多收到 298 元。7,566 ÷ 298 约等于 25.39，整件销售得向上取整，**至少换 26 件**。代价也算得出来：每件少卖 36 元，合计少赚 936 元。

在「导入导出 → 导入方案或练习表」选中改好的表，程序会指出改动的单元格。[查看 Excel 操作步骤](docs/guide.md#excel)

![第二季两格的调整：现款从 26 增到 52，赊销从 134 减到 108](docs/assets/workbook.webp)

</details>

<a id="timing"></a>
## 回到第一季：为什么偏要提前做 137 件？

换一份计划。让程序先排第一到第三季，只执行第一季；拿到实际余额和库存，再排第二到第四季。这种做法叫**滚动优化**。

第一季开始时有 20 件 Air，当季要交 171 件，做 151 件就够了。程序却排了 **288 件**，多做的 137 件要多交 685 元仓储费。把这 137 件移到第二季，其他生产和接单决定完全不动，看看两份计划的第二季：

| 第二季的流水 | 第一季提前做 | 第二季再做 |
| :--- | ---: | ---: |
| 可用工时 | 1,940 小时 | 1,940 小时 |
| 计划占用 | 1,316 小时 | 1,727 小时 |
| 收回上季货款后 | 91,221 元 | 116,566 元 |
| 本季开工和生产要付 | 91,220 元 | 119,780 元 |
| **付完这笔钱** | **剩 1 元** | **差 3,214 元** |

晚做一季，机器还空着 **213 小时**。真正卡住的是开工费。提前做时，第一季已经为 Air 付过开工费，第二季可以直接从仓库发货。晚做就得再付一次 3,900 元开工费。省下 685 元，反而多花 3,215 元，原来那 1 元余额就变成了 3,214 元缺口。

[下载晚一季生产的方案](docs/cases/q2-air.json?raw=true) · [查看输入明细](docs/cases/q2-air.json) · [核对两份计划的测试](tests/test_simulation.py)

<details>
<summary>在工作台复算：找到第二季那笔付不出的钱</summary>

1. 用「导入导出 → 导入方案或练习表」打开 `q2-air.json`。
2. 在「资金流水」里把「滚动优化」切到「我的方案」，点「定位 Q2」。第三行是开工和生产，第四行才是当季现款到账。
3. 切回「滚动优化」，第三行余额变成 1 元。两次对比固定了接单数量，允许重新选订单时，还能找到别的排法。

![第二季开工要付 119,780 元，收回上季货款后只有 116,566 元](docs/assets/q2-cash.webp)

也可以在仓库根目录运行 `python -m quarterplan --input docs/cases/q2-air.json`。缺款后的数字用来定位问题，这份计划不能原样执行。

</details>

<a id="challenge"></a>
## 跟队友分头做一局：第三季缺钱，最迟哪季改？

在「决策练习 → 四季经营」选**第 4 组 · 旺季备货**。这组把备货问题缩成四季。第一季都选「只算这季」，第二季各自选。以下是提交前按预测看到的数，提交后才知道实际订单。

| 第二季的选择 | 本季生产 Pro | 预计季末现金 | 预计留下的 Pro |
| :--- | ---: | ---: | ---: |
| 只算这季 | 52 件 | 29,122 元 | 0 件 |
| 按预测排产 | 159 件 | 7,187 元 | 107 件 |
| 按八成排产 | 151 件 | 6,926 元 | 112 件 |

<details>
<summary>做完再看：全组 119 条走法，只有 3 条既能按时付款，又能在每季末至少留下 5,000 元</summary>

第二季选「只算这季」，实际留下 28,603 元和 5 件 Pro。第三季只有 340 个工时，还要还 15,000 元本金。接下来的两种安排，一种季末只剩 420 元，另一种连款都付不完，还差 163 元。**等到第三季再调整，已经晚了。**

第二季改选「按预测排产」，手里只剩 6,668 元，却有 112 件 Pro。第三季选「按八成排产」，这一季不用再生产 Pro，钱可以拿去生产 Lite。季末刚好留下 **5,027 元**，比要求多 27 元。

第四季继续「按八成排产」，四季累计利润 **29,731 元**，是这一组备选走法中资金达标的最高值。做完可以点「保存复盘图」，对照队友的选择，看第一次分歧出在哪一季。

[本组原始记录 PS-0002](web/data/seasons.json) · [四季经营玩法](docs/guide.md#seasons) · [逐条核算程序](tests/test_seasons.py)

</details>

<a id="run"></a>
## 开始使用

[使用指南](docs/guide.md) · [安装、离线运行和 Windows 打包](docs/guide.md#build) · [练习表](web/public/QuarterPlan-factory.xlsx?raw=true)

**做练习**　Windows x64 便携包解压后双击 `Start QuarterPlan.cmd`。从「决策练习」进入 12 道短题或 [4 组四季经营挑战](docs/guide.md#seasons)。先选生产和接单方案，提交后才揭晓订单。第 4 组中，119 条走法只有 3 条能全程付清款项。

<details>
<summary>第一次接触赊销？先试试工作台里的「还款日的 100 件订单」</summary>

今天有 12,000 元。生产 100 件要先付 10,000 元，季末还要偿还 6,000 元本金。现款每件 150 元，赊销每件 180 元，但要等到下季才到账。现款最多 60 单，赊销最多 80 单。你会怎么接？

![还款题实录：调整订单组合、提交决定，再查看逐笔余额](docs/assets/cash-demo.gif)

接满 80 件赊销时，账面利润有 7,400 元，季末却差 1,000 元。把 **7 件** 换成现款，少赚 210 元，就能还完钱并剩下 50 元。只换 6 件还差 100 元。[手算过程与代码](docs/model.md#repayment)

</details>

**用 Excel 练习**　修改练习表的 `D10:F27` 并保存，在「导入导出 → 导入方案或练习表」打开文件。工作台会指出改动的格子，并用表中工厂条件重新算账。只想换接单方案，也能[直接粘贴五列](docs/guide.md#excel)。

**看算法**　在仓库根目录使用 Python 3.12 执行以下命令。默认用开源软件 HiGHS 求最优方案，无需商业授权。

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example repayment
python -m quarterplan --example factory --horizon 3 --protect
python -m quarterplan --example factory --horizon 3 --cash-check 80
python -m quarterplan --example factory --review rolling
```

**从源码运行网页**　在上述环境中安装 Node.js 24 和 pnpm 11，再执行：

```bash
pnpm --dir web install --frozen-lockfile
pnpm --dir web run build
python -m uvicorn quarterplan.api:app --host 127.0.0.1 --port 8765
```

打开 [本机工作台](http://127.0.0.1:8765/)。另有[不需要服务器计算的浏览器版、Windows 打包与 Docker 说明](docs/guide.md#build)。

<a id="review"></a>
## 六季复盘：多赚的 21,094 元和没赚到的 229 元

![六季度工厂的真实求解结果，第二季生产付款后只剩 1 元](docs/overview.webp)

上面那份[晚一季生产的方案](#timing)故意锁住了接单数。现在允许每种方法自己选产量和订单。用同一份[六季工厂数据](quarterplan/examples/factory.json)，每次安排三季，比只安排当季多赚 **7.0%**。

| 六季度工厂，订单按预测兑现 | 累计经营利润 | 比单季决策多赚 |
| :--- | ---: | ---: |
| 每次只算当季 | 300,088 元 | 参照 |
| 每次规划三季，只执行第一季 | 321,182 元 | 21,094 元 |
| 一次规划六季，HiGHS 与 CBC 结果一致 | 321,411 元 | 21,323 元 |

**第一、二季：换了产品组合。** 这次比较的是滚动优化和单季优化。第二季，前者不生产 Air，后者不生产 Lite。两季合计，前者多卖 202 件 Lite、少卖 129 件 Air，销售收入减去产品成本后多出 2,774 元。再加上少付的 1,400 元开工费，扣掉 685 元仓储费，前两季净多赚 **3,489 元**。[按产品查看利润差](docs/comparison.webp)

**仓库只能再留 136 件 Air 呢？** 重新排产后，工厂只留下 128 件。多给最后一个位置，工厂反而会多做 9 件：第一季多付 45 元仓储费，第二季多赚 48 元，净收益只有 **3 元**。如果租这个位置要花 10 元，就不值得租。

[为什么 128 到 136 件的最高利润相同？](docs/experiments.md#stock) · [逐件核对记录](experiments/stock-checks.csv)

<details>
<summary>看库存上限和利润的关系</summary>

![三季计划中，上限 136 件，实际备货 128 件，利润只少 3 元](docs/assets/stock.webp)

</details>

**第三季：哪一步让我们少赚了 229 元？** 事后把六季订单全部给模型，固定前两季的原决定，重排后四季，仍能赚到 321,411 元。再固定第三季，最高利润降至 321,182 元。后三季的决定没再拉大差额。[逐季复盘的计算方法](docs/model.md#hindsight) · [用另一款求解软件核对](experiments/horizon.py)

<details>
<summary>逐季对账：为什么第三季多花钱，第六季才赚回来？</summary>

![第三到第五季多付 37 元仓储费，第六季多卖三件，增加 266 元销售毛利](docs/assets/quarter-bridge.webp)

</details>

**第六季：现款订单少 1%，提前备货的收益就反过来了。** 固定两份排产与接单决定，原来多赚 229 元的方案，改成少赚 74 元。一件多备的 Air 没卖掉，少收 298 元，还要多付 5 元仓储费。两份计划都能付款。

[逐步看 Python 算例](notebooks/three-units.ipynb) · [在网页上把 100% 调到 99%](docs/guide.md#three-units)

只装了 Python 和上面的依赖，也能运行 `python -X utf8 tools/replay_notebook.py --check`。它会重新计算从 0% 到 100% 的 101 种情形，并把输出与笔记逐行对照。

<a id="cash"></a>

## 当订单只来八成，留足还款的钱要少赚多少？

假设前三季的生产和接单上限一旦排定就不能改。下表让同一份计划分别遇到正常订单、只有八成的订单。两列回答的是不同问题。

| 前三季固定计划 | 正常订单下的利润 | 订单只有八成时，最多缺多少钱 |
| :--- | ---: | ---: |
| 正常利润最高，若并列再选缺口最小的 | 122,411 元 | 42,278 元 |
| 还要保证八成订单时付得起每笔钱 | 99,562 元 | 0 元 |

正常利润少了 **22,849 元**。换来的是第二季还本后仍有 **16,003 元**，比要求多 3 元。[为什么只需检查订单最低的情形？](docs/model.md#protection)

**如果每季还能重新排产呢？** 用 2,400 组模拟订单对比五种方法，每种方法都在做完当季决定后才看到实际订单。下面只取六季度工厂，对比两种都使用八成假设的方法。

| 同一批订单，每行 600 组 | 直接把预测打八折，出现缺口 | 保留原预测并保护现金，出现缺口 | 双方都可行 | 现金保护的利润差中位数 |
| :--- | ---: | ---: | ---: | ---: |
| 日常波动 | 0 | 0 | 600 | +23,379 元 |
| 连续两季下滑 | 232 | 300 | 299 | −1,863 元 |

每组里两者都能完成时才比较利润，先相减再取中间值。订单连续下滑时，现金保护反而更常缺钱。用 `python -m experiments.holdout --replay FS-0021` 可以看一个具体反例：第三季现款订单只有预测的 60%，现金保护方案差 9,453 元，直接打折的方案仍能执行。

**三季预计利润都是 149,070 元，为什么当季实际相差 636 元？** 两份计划对现款和赊销的取舍不同。看[第 2048 组的两份决定](docs/guide.md#same-value)，切换预测和实际订单，逐款核对哪件货卖掉了。

[全部实验与复现方法](docs/experiments.md) · [2,400 组原始订单及结果](experiments/holdout.csv) · [订单下限的影响](experiments/sensitivity.csv)

<a id="checks"></a>
## 两份“最优”方案差了 1 元，怎么核对？

同一批产品和订单，用两种[数学上等价的写法](docs/model.md#prefix)求解。工厂 `F38-246` 的两个结果都显示已最优，却分别是 **101,323 元**和 **101,322 元**。差一元，究竟信谁？

1. **先查能不能做到。** 把[24 行生产和接单决定](experiments/witnesses/f38-246.csv)逐季结算，再用整数代回两套模型的 97 条和 212 条限制。全部满足，101,323 元可以实现。
2. **再查能不能超过。** 换一种方法，用期末现金和待收货款反推利润。另写一个整数模型，查找能赚到 101,324 元的计划，结果是不可行。金额按整元计，101,323 元就是最高利润。

这套检查覆盖了 **1,600 家自拟工厂**。11 对结果相互矛盾，1 对在时限内没完成证明。保留原始输出，逐家核对后，全部排除了比已知较好方案再高一元的可能。[核对程序和全部结果](docs/experiments.md#independent) · [精度设置与差 4 元的早期反例](docs/experiments.md#pilot)

```bash
python -m experiments.counterexample --case F38-246
python -m experiments.counterexample --case F38-246 --cbc
python -m experiments.report
```

第一条只验算已保存的决定。第二条用三种误差设置和 CBC 重算。第三条按原始记录重建输入并汇总结果。要独立验证 101,324 元不可行，可以[只重算这一家](docs/experiments.md#one-case)，不必跑完 1,600 家。

**改写模型后算得更快吗？** 两边利润一致且都证明最优的 1,588 对中，有 862 对在改写后搜索的子问题更少，其中 366 对反而更慢。[逐组计时和搜索记录](docs/experiments.md#formulation)

**从页面拿到真正求解的模型。** 在「模型说明」选择滚动优化、Q1，点「复算并查看模型」。[下载计算文件并独立读回](docs/model.md#window)，可复算三季利润 122,411 元。再看 [Q2 预案和实际执行](docs/guide.md#window)：生产量和利润没变，为何季末现金少了 56 元？

## 模型与实现

- [建模](quarterplan/optimizer.py)：把“是否开工”表示成 0 或 1，件数取整数，联合选择产量、现款和赊销上限。这类模型称为混合整数线性规划。用 PuLP 表达，默认交给 HiGHS 求解。
- [执行与纠偏](quarterplan/simulation.py)：每季按最新库存和余额重新规划。修改手填方案时，先让资金缺口最小，再让改动件数最少，最后比较利润。
- [独立结算](quarterplan/ledger.py)：不读取求解器内部余额，按真实收付顺序重算现金和存货。[现金保护](quarterplan/protection.py)再逐季重放固定计划，找出最紧的付款时点。
- [模型效率](experiments/formulation.py)：给原模型加入按开工季度限制累计销量的条件。在同一批工厂上分别比较利润上限、求解用时和是否证明最优。
- [正确性检验](tests/)：小规模问题列出所有选择，与求解结果核对；另测决策时能看到的信息、并列最优、资金不足与人工调整。

## 使用范围

本项目用于获准的日常训练与赛后复盘。价格给定，材料计入单位成本，产品共用工时。模型不连接比赛平台，不计算其他队报价、官方分单、税费或比赛得分。实际参赛遵守当届规则。

[公开操作手册与手环模板](http://www.xcbds.com/cyds/article/detail_view?id=586) · [2025 赛制](http://www.xcbds.com/cyds/article/detail_view?id=2073) · [2026 通知](http://www.xcbds.com/cyds/article/detail_view?id=2228) · [MIT 许可](LICENSE)

欢迎提交自拟训练题和反例。请附上已知条件、原决定，以及第一笔与预期不同的收付金额。不要提交账号、个人信息或未获授权的比赛资料。

**English.** QuarterPlan is a training and replay tool for the Xuechuang Cup business simulation. It grew out of our team’s Excel calculations for the 2025 competition. The Python model uses synthetic orders, fixed setup costs, shared capacity and delayed payments. It compares rolling policies on matched synthetic demand paths and verifies each plan with a separate cash and inventory ledger. Run `python -m quarterplan --example factory --protect` for a command-line comparison.
