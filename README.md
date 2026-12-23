# QuarterPlan

QuarterPlan 是为“学创杯”创业综合模拟赛项开发的经营决策训练工具。输入订单预测、可用工时和还款计划，程序会逐季安排生产和接单，算出利润和现金余额。也可以导入自己的 Excel 方案，逐笔对比两份计划的收支。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/cover.webp">
  <img src="docs/assets/cover.gif" width="100%" alt="QuarterPlan 学创杯经营决策训练">
</picture>

本项目作者获 **2025 年第十二届“学创杯”创业综合模拟赛项全国特等奖**，在队内负责整体经营决策。QuarterPlan 以团队参赛时的决策方法为基础，用 Python 实现了多季度排产、接单与现金流的联合优化。源码采用 [MIT 开源许可证](LICENSE)。

## 快速开始

### 运行示例

推荐使用 Python 3.12。在项目根目录执行：

```bash
python -m pip install -r requirements.txt
python -m quarterplan --example factory --horizon 3
```

这个例子里，手环工厂要连续经营六个季度。`--horizon 3` 表示每次做三季计划，只执行当季的决定。下一季再根据实际库存和现金重新安排，这种做法叫滚动优化。

| 方案 | 六季累计利润 | 期间最低现金余额 |
| :--- | ---: | ---: |
| 每次只安排当季 | 300,088 元 | 306 元 |
| 每次安排三季 | 321,182 元 | 1 元 |

在这组订单下，滚动优化多赚了 21,094 元，但第二季付完生产款后只剩 1 元。如果把 137 件手环从第一季推迟到第二季生产，其他决定不变，就要多付一次开工费，付款时会[差 3,214 元](docs/assets/q2-cash.webp)。

### 启动网页

网页版还需要 Node.js 24 和 pnpm 11。安装好上面的 Python 依赖后，运行：

```bash
pnpm --dir web install --frozen-lockfile
pnpm --dir web run build
python -m uvicorn quarterplan.api:app --host 127.0.0.1 --port 8765
```

打开 [http://127.0.0.1:8765](http://127.0.0.1:8765/)。在「导入导出」中选择「导入方案或练习表」，可以打开[六季工厂练习表](web/public/QuarterPlan-factory.xlsx?raw=true)或[推迟生产的示例方案](docs/cases/q2-air.json?raw=true)。

## 模型与数据

模型同时考虑开工费、生产工时、库存成本、赊销回款和到期还款。每季决定是否开工、生产多少件、接多少现款单和赊销单。代码使用 PuLP 建模，默认用 HiGHS 求解，无需商业授权。

练习参考《创业之星》[公开的智能手环模板](http://www.xcbds.com/cyds/article/detail_view?id=586)。工厂和订单数据为自拟，程序不计算官方比赛得分。

## 文档

- [使用指南](docs/guide.md)：Excel 导入、四季经营练习、方案对比和逐季复盘。
- [数学模型](docs/model.md)：决策变量、约束条件和现金结算顺序。
- [Python 算例](notebooks/three-units.ipynb)：逐季计算两份计划的利润差。
- [实验与复现](docs/experiments.md)：比较五种策略在 2,400 组模拟订单下的表现。

## 许可证

[MIT](LICENSE)
