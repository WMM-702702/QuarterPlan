## QuarterPlan v0.2.1

修复慢网络下首次运行过早中断的问题。浏览器先下载计算组件，再单独计时求解。内置案例无需等待组件下载，正在进行的计算可随时取消。

[在线打开](https://wmm-702702.github.io/QuarterPlan/) · [操作指南](https://github.com/WMM-702702/QuarterPlan/blob/v0.2.1/docs/guide.md) · [Python 算例](https://github.com/WMM-702702/QuarterPlan/tree/v0.2.1/notebooks)

**第一次使用**，可以从[还款前的 100 件订单](https://wmm-702702.github.io/QuarterPlan/#practice/cash/1)开始。再到[资金周转](https://wmm-702702.github.io/QuarterPlan/#funding)试试：Q1 要备货，Q4 要还款，Q5 才收回货款，什么时候借、什么时候提前收更划算？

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
