<p align="center">
  <img src="docs/assets/cover.webp" width="100%" alt="QuarterPlan  多季度产销与现金流联合优化">
</p>

<p align="center">
  <a href="web/public/QuarterPlan-factory.xlsx?raw=true"><strong>下载 Excel 练习表</strong></a> ·
  <a href="docs/guide.md#seasons">四季经营</a> ·
  <a href="#run">运行项目</a> ·
  <a href="notebooks/three-units.ipynb">Python 算例</a> ·
  <a href="docs/model.md">数学模型与证明</a> ·
  <a href="docs/experiments.md">复现实验</a> ·
  <a href="docs/guide.md">使用指南</a>
</p>

一家工厂共用一条生产线。每季要决定：**每种产品做多少、接多少现款单、赊销多少，才能按时付款并尽量多赚？**

QuarterPlan 用 Python 把开工费、工时、库存和回款日期放进同一份计划。六季示例中，只优化当季可赚 300,088 元；每次安排未来三季、只执行第一季，合计多赚 **21,094 元（7.0%）**，距离提前知道全部订单时的最高利润还差 **229 元**。[这 229 元出在哪一季？](#review)

[拿 2,400 组订单检验策略](#cash) · [两份“最优”答案相差 1 元](#checks) · [哪家工厂搜索量减半反而慢了？](docs/experiments.md#formulation)

> **项目起点**　2025 年参加“学创杯”创业综合模拟赛项时，我负责团队整体决策，和队友用 Excel 测算经营方案，获得全国特等奖。QuarterPlan 是赛后重新建模的独立项目，使用自拟的工厂和订单数据。

## 赊销每件多赚 30 元，为什么还要接现款单？

今天有 12,000 元。生产 100 件要先付 10,000 元，季末还要偿还 6,000 元本金。现款每件 150 元，赊销每件 180 元，但要等到下季才到账。现款最多 60 单，赊销最多 80 单。你会怎么接？

![还款题实录：调整订单组合、提交决定，再查看逐笔余额](docs/assets/cash-demo.gif)

接满 80 件赊销时，账面利润有 7,400 元，季末却差 1,000 元。把 **7 件** 换成现款，少赚 210 元，就能还完钱并剩下 50 元。只换 6 件还差 100 元。[手算过程与代码](docs/model.md#repayment)

<a id="run"></a>
## 开始使用

**做练习**　Windows x64 便携包解压后双击 `Start QuarterPlan.cmd`。从「决策练习」进入 12 道短题或 [4 组四季经营挑战](docs/guide.md#seasons)。先选生产和接单方案，提交后才揭晓订单。第 4 组中，119 条走法只有 3 条能全程付清款项。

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
## 为什么第一季要多做 137 件？

![六季度工厂的真实求解结果，第二季生产付款后只剩 1 元](docs/overview.webp)

第一季的 Air 订单已经交完，工厂还剩一部分工时。只看这一季，提前生产会多付仓储费。把第二季的旺季订单也算进去，最优的第一步变成了**多做 137 件 Air**。

| 六季度工厂，订单按预测兑现 | 累计经营利润 | 比单季决策多赚 |
| :--- | ---: | ---: |
| 每次只算当季 | 300,088 元 | 参照 |
| 每次规划三季，只执行第一季 | 321,182 元 | 21,094 元 |
| 一次规划六季，HiGHS 与 CBC 结果一致 | 321,411 元 | 21,323 元 |

**前两季多赚的 3,489 元来自哪里？** 提前备货腾出了旺季的工时。两季合计多卖 202 件 Lite、少卖 129 件 Air，销售收入减去产品成本后多出 2,774 元。再加上少付的 1,400 元开工费，扣掉 685 元仓储费，正好是 3,489 元。[按产品查看利润差](docs/comparison.webp)

**仓库只能再留 136 件 Air 呢？** 重新排产后，工厂只留下 128 件。多给最后一个位置，工厂反而会多做 9 件：第一季多付 45 元仓储费，第二季多赚 48 元，净收益只有 **3 元**。如果租这个位置要花 10 元，就不值得租。

[为什么 128 到 136 件的最高利润相同？](docs/experiments.md#stock) · [逐件核对记录](experiments/stock-checks.csv)

<details>
<summary>看库存上限和利润的关系</summary>

![三季计划中，上限 136 件，实际备货 128 件，利润只少 3 元](docs/assets/stock.webp)

</details>

**还差的 229 元呢？** 事后把六季订单全部给模型，固定前两季的原决定，重排后四季，仍能赚到 321,411 元。再固定第三季，最高利润降至 321,182 元。后三季的决定没再拉大差额。[逐季复盘的计算方法](docs/model.md#hindsight) · [用另一款求解软件核对](experiments/horizon.py)

<details>
<summary>逐季对账：为什么第三季多花钱，第六季才赚回来？</summary>

![第三到第五季多付 37 元仓储费，第六季多卖三件，增加 266 元销售毛利](docs/assets/quarter-bridge.webp)

</details>

**最后一季的现款订单少 1%，结果会反过来。** 固定两份排产与接单决定，原来多赚 229 元的方案，改成少赚 74 元。一件多备的 Air 没卖掉，少收 298 元，还要多付 5 元仓储费。两份计划都能付款。

[逐步看 Python 算例](notebooks/three-units.ipynb) · [在网页上把 100% 调到 99%](docs/guide.md#three-units)

只装了 Python 和上面的依赖，也能运行 `python -X utf8 tools/replay_notebook.py --check`。它会重新计算从 0% 到 100% 的 101 种情形，并把输出与笔记逐行对照。

<a id="cash"></a>

## 现金保护的代价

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
## 求解器说已找到最优，怎么核对？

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

**English.** QuarterPlan is a reproducible production planning lab for fixed setup costs, shared capacity and delayed payments. It compares rolling policies on matched synthetic demand paths and verifies each plan with a separate cash and inventory ledger. Run `python -m quarterplan --example factory --protect` for a command-line comparison.
