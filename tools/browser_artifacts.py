"""Check files as downloaded by a user, in both packaged editions."""

import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import highspy
from playwright.sync_api import expect


def inspect_forecast(page, click):
    click("模型说明")
    expect(page.locator(".model-stats")).to_contain_text("¥122,411")
    click("复算并查看模型")
    expect(page.locator(".model-match")).to_contain_text("一致")
    click("Q2")
    expect(page.locator(".alternate-funds")).to_contain_text("Q2 结算")
    page.locator(".lp-preview summary").click()
    preview = page.locator(".lp-preview pre").inner_text()
    with page.expect_download() as file:
        click("最高利润 LP")
    assert file.value.suggested_filename == "QuarterPlan-rolling-Q1-profit.lp"
    with TemporaryDirectory() as directory:
        model = Path(directory) / file.value.suggested_filename
        file.value.save_as(model)
        text = model.read_text(encoding="ascii")
        assert text.strip() == preview.strip()
        assert all(term in text for term in ("fixed_overhead = 61500", "make_q0_p1", "Binaries"))
        solver = highspy.Highs()
        solver.setOptionValue("output_flag", False)
        solver.setOptionValue("threads", 1)
        solver.setOptionValue("mip_rel_gap", 0.0)
        assert solver.readModel(str(model)) == highspy.HighsStatus.kOk
        solver.run()
        assert solver.getModelStatus() == highspy.HighsModelStatus.kOptimal
        assert abs(solver.getObjectiveValue() - 122411) < 1e-5
    click("经营总览")


def inspect_season_image(page, tag):
    with page.expect_download() as export:
        page.get_by_role("button", name="保存复盘图").click()
    assert export.value.suggested_filename == f"QuarterPlan-{tag}-复盘.png"
    data = export.value.path().read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) > 25000
    assert int.from_bytes(data[16:20]) == 1080
    assert int.from_bytes(data[20:24]) == 1350


def inspect_replanning(page):
    detail = page.locator(".settle-contrast")
    expect(detail.locator("summary")).to_contain_text("¥229")
    detail.locator("summary").click()
    expect(detail.locator(".settle-line b:last-of-type.negative")).to_have_text(
        ["−¥11", "−¥13", "−¥13"]
    )
    expect(detail.locator(".settle-reasons")).to_contain_text("现款多卖 2 件")
    expect(detail.locator(".settle-reasons")).to_contain_text("+¥118")
    experiment = detail.locator(".tail-order")
    expect(experiment.locator(".tail-summary")).to_contain_text("+¥229")
    experiment.get_by_role("button", name="末季现款减少一个百分点").click()
    expect(experiment.locator(".tail-summary b")).to_have_text(["¥319,983", "¥319,909", "−¥74"])
    expect(experiment.locator(".tail-effect")).to_contain_text("现款订单为 166 件")
    expect(experiment.locator(".tail-effect")).to_contain_text("−¥303")
    experiment.get_by_role("button", name="恢复末季现款订单").click()
    expect(experiment.locator(".tail-summary")).to_contain_text("+¥229")
    detail.get_by_role("button", name="核对 Q3利润明细").click()
    expect(detail.locator(".settle-reasons")).to_contain_text("仓储费增加")
    detail.locator("summary").click()
    page.get_by_label("查看重排季度").select_option("3")
    expect(page.locator(".review-alternative .panel-foot")).to_contain_text(
        "Q6 季末现金：原方案 ¥153,414，重排后 ¥153,643"
    )


def inspect_payments(page):
    panel = page.locator(".payment-details")
    expect(panel.locator("summary")).to_contain_text("Q3 季末，余额多了 ¥9,603")
    panel.locator("summary").click()
    table = page.get_by_role("table", name="对应季度现金差额")
    expect(table).to_be_visible()
    expect(table.locator("tbody tr").nth(1).locator("td")).to_have_text(
        ["收回上季货款", "¥101,314", "¥110,054", "+¥8,740"]
    )
    expect(table.locator("tfoot td")).to_have_text(["季末余额", "¥6,547", "¥16,150", "+¥9,603"])
    panel.locator("summary").click()
    expect(table).not_to_be_visible()


def inspect_early_split(page, click):
    click("逐组复算")
    page.locator(".split-entry").click()
    expect(page.locator(".split-grid")).to_contain_text("+¥636")
    expect(page.locator(".split-product").nth(1)).to_contain_text("仓储费少付 ¥20")
    click("按预测成交")
    expect(page.locator(".split-sum")).to_contain_text("¥0")
    click("按实际成交")
    with page.expect_download() as schedule:
        click("下载方案 B")
    assert schedule.value.suggested_filename == "QuarterPlan-2048-B.json"
    plan = json.loads(schedule.value.path().read_bytes())
    assert plan["shocks"][1] == {"spot": 93, "credit": 84}
    assert plan["manual"][1][1] == {"make": 0, "spot": 38, "credit": 128}
    page.get_by_role("link", name="逐组复算", exact=True).click()
    expect(page.locator("#lesson-2048")).to_be_visible()


def inspect_one_yuan(page, click):
    click("搜索节点")
    expect(page.locator(".scale-text")).to_contain_text("1,631 → 1,183")
    click("求解用时")
    page.get_by_role("link", name="看相差 1 元的案例").click()
    expect(page.get_by_label("查看工厂")).to_have_value("F38-246")
    facts = page.locator(".challenge-case dd")
    expect(facts).to_have_text(["¥101,323", "¥101,322", "¥101,324", "¥101,323 已是最高"])
    with page.expect_download() as file:
        click("下载可行计划")
    assert file.value.suggested_filename == "f38-246.csv"
    with file.value.path().open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert [(int(r["quarter"]), int(r["sku"])) for r in rows] == [
        (q, p) for q in range(1, 9) for p in range(1, 4)
    ]


def inspect_market(page, click):
    """Exercise the same ad game in the packaged and static apps."""
    initial = page.viewport_size
    click("广告与排产")
    expect(page.locator(".mk-stats")).to_contain_text("¥46,338")
    expect(page.locator(".mk-ref")).to_contain_text("−¥465")
    canvas = page.locator(".mk-plot canvas")

    def check_plot():
        expect(canvas).to_be_visible()
        assert (
            canvas.evaluate("""e=>{
          const data=e.getContext('2d').getImageData(0,0,e.width,e.height).data;
          return new Set(new Uint32Array(data.buffer)).size;
        }""")
            > 10
        )

    check_plot()
    canvas.press("ArrowRight")
    expect(page.get_by_label("轻薄款广告千元")).to_have_value("3")
    click("恢复推荐")
    page.get_by_role("link", name="对手拆解", exact=True).click()
    expect(page.locator(".mk-pairs")).to_contain_text("甲队")
    check_plot()
    canvas.click(position={"x": 10, "y": 10})
    click("定位最坏组合")
    expect(page.locator(".mk-readout")).to_contain_text("¥46,338")
    page.get_by_role("link", name="方案对照", exact=True).click()
    expect(page.locator(".mk-compare")).to_contain_text("44,483")
    page.get_by_label("当前方案", exact=True).select_option("safe")
    expect(page.locator(".mk-stats")).to_contain_text("¥44,483")
    page.get_by_role("link", name="本季决策", exact=True).click()
    click("复算保底")
    expect(page.locator(".mk-progress")).to_contain_text("最优保底为 ¥46,338", timeout=45000)
    click("结算并进入第 3 季")
    expect(page.locator(".mk-history")).to_contain_text("转入 6 件库存")
    with page.expect_download() as saved:
        click("导出决策记录")
    with saved.value.path().open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 8
    assert sum(int(r["本季净贡献(元)"]) for r in rows[:4]) == 49142
    assert [r["期末库存"] for r in rows[:4]] == [r["期初库存"] for r in rows[4:]]
    click("撤回上季")
    click("市场参数")
    page.get_by_label("甲队康护款供货上限").fill("60")
    page.get_by_label("乙队康护款供货上限").fill("72")
    click("重新计算")
    click("求保底方案")
    expect(page.locator(".mk-progress")).to_contain_text("最优保底为 ¥42,786", timeout=60000)
    page.set_viewport_size({"width": 375, "height": 815})
    for label in ["对手拆解", "方案对照", "本季决策"]:
        page.get_by_role("link", name=label, exact=True).click()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.set_viewport_size(initial)
    click("返回经营总览")
    expect(page.locator(".value").first).to_have_text("¥321,182")
