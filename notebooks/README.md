# Python 算例

[项目首页](../README.md) · [数学模型](../docs/model.md) · [实验数据](../docs/experiments.md)

点标题直接看代码和输出。右侧的 Google Colab 链接可在浏览器里逐段运行，首次执行会下载本项目 v0.2.0 的源码和依赖。每一篇都可以单独打开。

| 算例 | 关键问题 | 在线运行 |
| :--- | :--- | :--- |
| [01 · 生产计划](01-production-planning.ipynb) | 100 件订单中，为什么要接 27 件现款单？ | [Colab](https://colab.research.google.com/github/WMM-702702/QuarterPlan/blob/main/notebooks/01-production-planning.ipynb) |
| [02 · 逐季重排](02-rolling-horizon.ipynb) | 最后一季少 1% 的订单，为什么会改变提前备货的收益？ | [Colab](https://colab.research.google.com/github/WMM-702702/QuarterPlan/blob/main/notebooks/02-rolling-horizon.ipynb) |
| [03 · 订单波动](03-demand-uncertainty.ipynb) | 都按八成订单做准备，为什么一家能还款，另一家差 9,453 元？ | [Colab](https://colab.research.google.com/github/WMM-702702/QuarterPlan/blob/main/notebooks/03-demand-uncertainty.ipynb) |
| [04 · 验证最优解](04-model-verification.ipynb) | 两种写法都报最优，为什么利润差 1 元？ | [Colab](https://colab.research.google.com/github/WMM-702702/QuarterPlan/blob/main/notebooks/04-model-verification.ipynb) |

## 本机复算

在项目根目录使用 Python 3.12，无需安装笔记软件。

```bash
python -m pip install -r requirements.txt
python -X utf8 tools/replay_notebook.py --book 1
python -X utf8 tools/replay_notebook.py --all --check
```

最后一条命令会把四份笔记在独立进程中分别跑一遍，对照保存的输出。第四篇默认核对公开的验证记录，要再运行一次独立求解器，见[单组验证](../docs/experiments.md#one-case)。
