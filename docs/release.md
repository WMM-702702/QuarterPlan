## QuarterPlan v0.3.0

新增[广告与排产](https://wmm-702702.github.io/QuarterPlan/#market)。四款手环各投多少广告、做多少件，才能在两队分别出价时保住尽可能多的收益？

[看对手的投法](https://wmm-702702.github.io/QuarterPlan/#market/rivals) · [比较五种方案](https://wmm-702702.github.io/QuarterPlan/#market/compare) · [算法与复现](https://github.com/WMM-702702/QuarterPlan/blob/v0.3.0/docs/market.md) · [使用指南](https://github.com/WMM-702702/QuarterPlan/blob/v0.3.0/docs/guide.md)

第二季度训练样例中，三队各有 12,000 元广告预算。我方只投 5,000 元，做 168 件。经过 9 轮求解，方案在 207,025 种对手投法下的最低净贡献为 **46,338 元**，与理论上限一致。市场需求取自公开训练模板，广告响应和分单是赛后建立的模型。

网页可改广告、产量和对手供货上限，查看多投 1,000 元需要多卖多少件才能回本。支持六季连续结算、撤回和导出决策记录。标准样例由 Python 预先求解，浏览器可独立重算。

### 下载哪个文件？

| 文件 | 用途 |
| :--- | :--- |
| `QuarterPlan-Windows-x64.zip` | Windows 10/11 免安装版，完整解压后双击 `Start QuarterPlan.cmd`。 |
| `QuarterPlan-factory.xlsx` | 只想改一张排产表时下载这个，改好能导回工作台。 |
| `QuarterPlan-Examples.zip` | 一份 Excel、五个可导入的案例和练习说明。 |
| `QuarterPlan-Source.zip` | 本版本源码、实验数据和四份可运行笔记。 |
| `QuarterPlan-site.zip` | 供自行部署，或解压后用 Python 3.12 运行 `python preview.py`。 |
| `SHA256SUMS.txt` | 对照每个下载文件的校验值，检查文件是否完整。 |

### 算法与数据

- 比较五种策略处理 2,400 组模拟订单的结果，区分资金缺口与可付款时的利润。
- 对 1,600 家工厂做两种模型的对照，并独立检查最优利润。可直接查看[两种写法相差一元的案例](https://wmm-702702.github.io/QuarterPlan/#experiment/model/F38-246)。
- 三道资金周转题取自公开手环模板中的借款与贴现规则，经营数据自拟。
