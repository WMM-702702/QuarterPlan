# 参与 QuarterPlan

## 提交一道算例

一道题也能帮到项目。[提交案例或报告计算差异](https://github.com/WMM-702702/QuarterPlan/issues/new/choose)时，把问题写成别人能重新算一遍的形式。例如：

> 首季有 10,000 元，经营净支出 62,000 元，季末至少留 5,000 元。最多能借 40,000 元，Q2 有 20,000 元到期。若都在 Q1 办理，扣完利息和费用后应该剩 5,400 元。我的结果是……

附上版本、使用方式和出错的季度。上传前请把队名、账号、学校、真实订单和未公开赛题换成自拟数字。想讨论某一种策略，可到[讨论区](https://github.com/WMM-702702/QuarterPlan/discussions)。

## 开发与检查

在项目根目录使用 Python 3.12。先运行和改动有关的测试，提交前检查格式和已有算例。

```bash
python -m pip install -r requirements-dev.txt
python -m pytest
python -m ruff check quarterplan experiments tests tools
python -m ruff format --check quarterplan experiments tests tools
python -X utf8 tools/replay_notebook.py --all --check
python -m experiments.figures --check
```

网页使用 Node.js 24 和 pnpm 11。运行 `pnpm --dir web install --frozen-lockfile` 后，依次执行 `pnpm --dir web run test`、`pnpm --dir web run format:check` 和 `pnpm --dir web run build`。启动方法见[使用指南](docs/guide.md#build)。

- 改动结算规则时，请提供一组能手算的输入、逐笔余额和预期输出。改动资金题后用 `python -m experiments.funding` 刷新三个内置案例。
- 比较策略时请保留同一组订单、随机数起点、求解器版本与时限。单独列出未完成、资金不足和利润不同的记录。新实验先写入 `trial/`，不要覆盖已经发布的结果。
- 一个合并请求解决一个具体问题，说明改了什么、怎么验证。涉及网页时请附桌面或手机截图。

<a id="roadmap"></a>
## 后续计划

| 问题 | 下一步要验证的内容 |
| :--- | :--- |
| 备货与借款能否一起安排？ | 让生产计划直接产生逐季付款需求，再与当前先排产后借款的做法比较。 |
| 生产线买早了是否划算？ | 从一条生产线的交付时间、折旧和新增产能开始，列出哪一季购入最合适。 |
| 采购折扣能省多少钱？ | 比较集中采购和分批采购，分别列出采购支出、库存占款与现金缺口。 |

这些是准备验证的问题，当前功能见[版本记录](CHANGELOG.md)。

## 发布版本

维护者同步更新 Python 和网页版本、笔记中的版本地址、引用信息及 `docs/release.md`，再推送对应的 `vX.Y.Z` 标签。GitHub 会检验代码和网页、在 Windows 上启动便携包，并生成带下载文件的版本草稿。核对草稿后才正式发布。网站部署使用已发布版本中的同一份压缩包，发布前核对文件校验值。
