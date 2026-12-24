"""Optional end-to-end checks against a running app and a fresh browser profile."""

import argparse
import csv
import json
import tempfile
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

if __package__:
    from .browser_artifacts import (
        inspect_early_split,
        inspect_forecast,
        inspect_market,
        inspect_one_yuan,
        inspect_payments,
        inspect_replanning,
        inspect_season_image,
    )
else:
    from browser_artifacts import (
        inspect_early_split,
        inspect_forecast,
        inspect_market,
        inspect_one_yuan,
        inspect_payments,
        inspect_replanning,
        inspect_season_image,
    )


def practice_grid(path):
    """Read the cached cells in our published template, just as a spreadsheet copy does."""
    with ZipFile(path) as workbook:
        sheet = ElementTree.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
        assert not any(
            "vbaProject" in name or "externalLinks" in name for name in workbook.namelist()
        )
    cells = {c.get("r"): c.findtext("{*}v") for c in sheet.findall(".//{*}c")}
    assert (cells["E5"], cells["G5"], cells["I5"]) == ("298770", "7566", "Q2")
    return "\n".join(
        "\t".join(cells[f"{column}{row}"] for column in "BCDEF") for row in range(9, 28)
    )


def edited_book(path, *, decisions=None, conditions=None):
    """Change numeric input cells only. Deliberately leave the old formula caches behind."""
    edits = {
        "xl/worksheets/sheet1.xml": decisions or {},
        "xl/worksheets/sheet3.xml": conditions or {},
    }
    output = BytesIO()
    with ZipFile(path) as source, ZipFile(output, "w") as target:
        for entry in source.infolist():
            data = source.read(entry.filename)
            wanted = edits.get(entry.filename)
            if wanted:
                sheet = ElementTree.fromstring(data)
                cells = {c.get("r"): c.find("{*}v") for c in sheet.findall(".//{*}c")}
                for address, value in wanted.items():
                    cells[address].text = str(value)
                data = ElementTree.tostring(sheet, encoding="utf-8", xml_declaration=True)
            target.writestr(entry, data)
    return {
        "name": "六季练习.xlsx",
        "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "buffer": output.getvalue(),
    }


def check(url, executable=None):
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        browser = pw.chromium.launch(executable_path=executable, headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 960})
        page.set_default_timeout(15000)
        expect.set_options(timeout=15000)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)

        def click(text):
            page.get_by_role("button", name=text, exact=True).first.click()

        def navigate(text):
            if page.viewport_size["width"] <= 960:
                click("打开导航")
            click(text)
            expect(page.locator("h1")).to_have_text(text)

        def ready():
            expect(page.get_by_role("button", name="运行优化", exact=True)).to_be_enabled()

        def solve_with(label):
            with page.expect_response("**/api/solve") as response:
                click(label)
            assert response.value.ok, response.value.text()
            if not label.startswith("复算 "):
                ready()

        page.goto(url)
        ready()
        expect(page.locator(".value").first).to_have_text("¥321,182")
        expect(page.locator(".trend path.recharts-area-curve")).to_have_count(2)
        expect(page.locator(".trend svg.recharts-surface")).to_be_visible()
        expect(page.locator(".bottleneck")).to_contain_text("Q2 生产付款后余额 ¥1")
        inspect_market(page, click)
        inspect_forecast(page, click)

        page.locator(".stock-entry").click()
        expect(page.locator(".stock-kpis")).to_contain_text("¥122,408")
        expect(page.locator(".stock-kpis")).to_contain_text("128 件")
        click("增加一件库存上限")
        expect(page.locator(".stock-kpis")).to_contain_text("¥122,411")
        click("0 件")
        expect(page.locator(".stock-explain")).to_contain_text("114 件 Pro")
        click("全部六季")
        page.locator("#stock-cap").press("End")
        page.locator("#stock-cap").press("ArrowLeft")
        page.reload()
        expect(page.locator(".stock-kpis")).to_contain_text("¥321,408")
        click("Q6")
        expect(page.locator(".stock-plan tbody tr")).to_have_count(3)
        with page.expect_download() as stock:
            page.get_by_role("link", name="原始计划").click()
        with stock.value.path().open(encoding="utf-8-sig", newline="") as stream:
            assert len(list(csv.DictReader(stream))) == 61
        navigate("经营总览")
        page.locator(".bottleneck").click()
        expect(page.locator("h1")).to_have_text("资金流水")
        expect(page.locator(".ledger tbody tr").nth(2).locator("td").nth(2)).to_have_text("¥1")
        click("Q1")
        expect(page.locator(".ledger")).to_contain_text("¥22,560")
        click("定位 Q2")
        expect(page.locator(".ledger tbody tr").nth(2).locator("td").nth(2)).to_have_text("¥1")
        navigate("经营总览")
        page.wait_for_function(
            "Array.from(document.images).every(im=>im.complete&&im.naturalWidth>0)"
        )
        click("现金流")
        expect(page.locator(".legend")).to_contain_text("下季回款")
        click("Q2")
        page.locator(".production tbody tr").nth(1).click()
        expect(page.get_by_role("dialog")).to_contain_text("期初 137")
        page.keyboard.press("Escape")
        navigate("方案对比")
        expect(page.locator(".bridge")).to_contain_text("+¥3,489")
        click("逐季复盘：滚动优化")
        click("开始复盘")
        expect(page.locator(".review-totals")).to_contain_text("¥321,411", timeout=30000)
        selected = page.locator(".review-timing [aria-pressed=true]")
        expect(selected).to_contain_text("Q3")
        expect(selected).to_contain_text("¥229")
        inspect_replanning(page)
        with page.expect_download() as reference:
            click("下载重排表")
        schedule = reference.value.path().read_text(encoding="utf-8-sig").splitlines()
        assert len(schedule) == 19 and schedule[2].endswith("\t288\t96\t75")
        page.locator(".review-timing button").first.click()
        expect(page.locator(".review-alternative")).to_contain_text("利润上限不变")
        navigate("方案对比")
        click("最少改动测算")
        expect(page.get_by_role("dialog")).to_contain_text("调换 26 件")
        click("完成")
        click("导入或导出方案")
        with page.expect_download() as template_file:
            page.get_by_role("link", name="六季工厂练习表 (.xlsx)").click()
        downloaded = Path(tmp) / template_file.value.suggested_filename
        assert downloaded.suffix == ".xlsx"
        template_file.value.save_as(downloaded)
        actual_grid = practice_grid(downloaded)
        assert "Q2\t运动手环 Air\t160\t26\t134" in actual_grid
        file_input = page.locator("input[type=file]").first
        book = page.get_by_role("dialog")
        original = page.evaluate("localStorage.getItem('quarterplan.plan.v1')")
        file_input.set_input_files(edited_book(downloaded, conditions={"C29": 17000}))
        expect(book).to_contain_text("当前场景或订单与练习表不同")
        expect(book).to_contain_text("¥17,000")
        click("取消")
        assert page.evaluate("localStorage.getItem('quarterplan.plan.v1')") == original
        file_input.set_input_files(edited_book(downloaded, decisions={"E14": 52, "F14": 108}))
        expect(book).to_contain_text("2 个数字有改动")
        expect(book.locator(".book-quarters [aria-pressed=true]")).to_have_text("Q2")
        assert book.locator(".book-change strong").all_text_contents() == ["52", "108"]
        click("填入草稿")
        expect(book).to_contain_text("已编辑的草稿")
        page.get_by_label("选择 Excel 练习表").set_input_files(
            edited_book(downloaded, decisions={"F14": -1})
        )
        expect(book).to_contain_text("F14")
        click("取消")
        expect(book).to_contain_text("已编辑的草稿")
        solve_with("核算并对比")
        expect(page.locator("tbody").first).to_contain_text("¥297,834")
        file_input.set_input_files(downloaded)
        expect(book).to_contain_text("2 个数字有改动")
        solve_with("核算并对比")
        expect(
            page.locator("tbody").first.locator("tr").filter(has_text="我的方案")
        ).to_contain_text("¥7,566")
        click("修改我的方案")
        click("粘贴表格")
        page.get_by_label("Excel 方案数据").fill(
            actual_grid.replace("\t160\t26\t134", "\t160\t52\t108")
        )
        click("填入草稿")
        solve_with("核算并对比")
        expect(page.locator("tbody").first).to_contain_text("¥297,834")
        click("切换训练场景")
        solve_with("还款前的 100 件订单 · 1 季度")
        expect(page.locator(".value").first).to_have_text("¥7,190")
        navigate("方案对比")
        click("最少改动测算")
        expect(page.get_by_role("dialog")).to_contain_text("调换 7 件")
        click("完成")
        click("录入我的方案")
        page.context.grant_permissions(["clipboard-read", "clipboard-write"])
        click("复制到 Excel")
        template = page.evaluate("navigator.clipboard.readText()")
        click("粘贴表格")
        paste = page.get_by_label("Excel 方案数据")
        paste.fill(template.replace("\t100\t", "\t101\t"))
        expect(page.get_by_role("alert")).to_contain_text("超出产能")
        expect(page.get_by_role("button", name="填入草稿")).to_be_disabled()
        paste.fill(template)
        submitted = []

        def collect(req):
            if req.method == "POST" and "/api/solve" in req.url:
                submitted.append(req.url)

        page.on("request", collect)
        click("填入草稿")
        expect(page.get_by_role("button", name="核算并对比")).to_be_enabled()
        assert not submitted
        page.get_by_label("Q1轻享手环 Lite现款上限").fill("27")
        page.get_by_label("Q1轻享手环 Lite赊销上限").fill("73")
        solve_with("核算并对比")
        assert len(submitted) == 1
        page.remove_listener("request", collect)
        expect(page.locator("tbody").first).to_contain_text("我的方案")
        click("调整参数")
        keep = page.get_by_label("保留我的方案", exact=False)
        expect(keep).to_be_checked()
        page.get_by_label("Q1可用工时").fill("98")
        expect(page.get_by_role("alert")).to_contain_text("Q1 超出产能 2 小时")
        expect(page.get_by_role("button", name="应用并优化")).to_be_disabled()
        keep.uncheck()
        expect(page.get_by_role("button", name="应用并优化")).to_be_enabled()
        click("还原")
        expect(keep).to_be_checked()
        expect(page.get_by_label("Q1可用工时")).to_have_value("100")
        page.get_by_label("每季末最低余额").fill("2000")
        solve_with("应用并优化")
        expect(page.locator("tbody").first).to_contain_text("我的方案")
        expect(page.locator("tbody").first).to_contain_text("¥1,950")
        navigate("经营总览")
        expect(page.locator(".value").first).to_have_text("¥6,800")
        expect(page.locator(".stock-entry")).to_have_count(0)
        click("导入或导出方案")
        with page.expect_download() as dl:
            click("导出方案 (.json)")
        filename = Path(tmp) / "test.json"
        dl.value.save_as(filename)
        assert json.loads(filename.read_text(encoding="utf-8"))["scenario"]["reserve"] == 2000
        click("导入或导出方案")
        with page.expect_download() as dl:
            click("导出明细表 (.csv)")
        assert "100,40,60" in dl.value.path().read_text(encoding="utf-8-sig")
        navigate("压力测试")
        click("现款订单减少 30%")
        solve_with("运行压力测试")
        expect(page.get_by_text("清除压力情景")).to_be_visible()
        navigate("实验记录")
        expect(page.locator(".risk-table tbody tr")).to_have_count(5)
        click("连续两季下滑")
        click("首组缺口结论不同的订单")
        expect(page.locator(".path-heading")).to_contain_text("FS-0021")
        expect(page.locator(".path-outcomes")).to_contain_text("缺 ¥9,453")
        solve_with("复算 FS-0021")
        expect(page.locator(".replay-check")).to_contain_text("复算 FS-0021")
        expect(page.get_by_label("同时计算现金保护方案", exact=False)).to_be_checked()
        expect(page.locator("table").last).to_contain_text("¥9,453")
        page.get_by_role("link", name="返回原组").click()
        expect(page.locator(".path-heading")).to_contain_text("FS-0021")
        click("规划几季")
        expect(page.locator(".window-table tbody tr")).to_have_count(6)
        click("比较规划 6 季")
        click("交换对照")
        expect(page.locator(".window-pair h2")).to_contain_text("规划 1 季与 6 季")
        click("四季度工厂")
        expect(page.locator(".window-table tbody tr")).to_have_count(4)
        click("六季度工厂")
        page.get_by_label("对照方案的规划长度").select_option("1")
        click("比较规划 3 季")
        expect(page.locator(".window-example")).to_contain_text("FR-0001")
        solve_with("复算 3 季")
        expect(page.locator(".replay-check")).to_contain_text("FR-0001 · 规划 3 季")
        page.get_by_role("link", name="返回原组").click()
        expect(page.locator(".window-pair h2")).to_contain_text("规划 3 季与 1 季")
        click("订单下限")
        expect(page.locator(".floor-table tbody tr")).to_have_count(9)
        expect(page.locator(".floor-switch dd")).to_have_text(["300 组", "55 组", "0 组", "245 组"])
        expect(page.locator(".floor-switch")).to_contain_text("FS-0021")
        inspect_payments(page)
        solve_with("复算 85%")
        expect(page.locator(".replay-check")).to_contain_text("FS-0021 · 订单下限 85%")
        expect(page.locator(".replay-check")).to_contain_text("1 / 1")
        page.get_by_role("link", name="返回原组").click()
        expect(page.locator(".floor-switch")).to_contain_text("FS-0021")

        click("所有档位都可行")
        click("100%")
        expect(page.locator(".floor-table tr.chosen")).to_contain_text("100%")
        click("模型效率")
        expect(page.locator(".scale-table tbody tr")).to_have_count(4)
        expect(page.locator(".scatter-plot .recharts-surface").first).to_be_visible()
        expect(page.locator(".integer-checks tbody tr")).to_have_count(4)
        with page.expect_download() as checks_file:
            page.get_by_role("link", name="核对记录").click()
        assert checks_file.value.suggested_filename == "integer-checks.csv"
        with checks_file.value.path().open(encoding="utf-8-sig", newline="") as stream:
            checks = list(csv.DictReader(stream))
        assert len(checks) == sum(
            map(int, page.locator(".scale-table td:nth-child(2)").all_text_contents())
        )
        selected = next(row for row in checks if row["id"] == "F48-048")
        page.get_by_label("查看工厂").select_option(selected["id"])
        expect(page.locator(".challenge-case dd").nth(2)).to_have_text(
            f"¥{int(selected['target']):,}"
        )
        expect(page.locator(".challenge-case dd").last).to_have_text("¥184,154 已是最高")
        for w in (320, 390, 768):
            page.set_viewport_size({"width": w, "height": 844})
            assert page.locator(".research-panel .table-wrap").evaluate_all(
                "els=>els.every(e => e.scrollWidth <= e.clientWidth + 1)"
            ), w
        page.set_viewport_size({"width": 1440, "height": 960})
        inspect_one_yuan(page, click)

        click("误差排查")
        expect(page.locator(".integer-checks")).to_have_count(0)
        with page.expect_download() as conflict_file:
            click("下载 F48-009 可行方案")
        assert conflict_file.value.suggested_filename == "f48-009.csv"
        assert len(conflict_file.value.path().read_text(encoding="utf-8").splitlines()) == 33
        inspect_early_split(page, click)
        solve_with("复算 2026")
        expect(page.locator(".replay-check")).to_contain_text("复算 2026")
        expect(page.locator("h1")).to_have_text("压力测试")
        expect(page.locator("table").last).to_contain_text("¥20,230")
        page.locator("input[type=file]").set_input_files(filename)
        expect(page.locator(".value").first).to_have_text("¥6,800")
        expect(page.locator(".replay-check")).to_have_count(0)
        page.reload()
        expect(page.locator(".value").first).to_have_text("¥6,800")
        click("切换训练场景")
        solve_with("智能手环工厂 · 6 季度")
        for width in (1440, 1280, 1024, 768, 412, 390, 320):
            page.set_viewport_size({"width": width, "height": 844})
            assert page.evaluate("document.body.scrollWidth<=innerWidth"), width
            page.evaluate(
                "new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))"
            )
            assert page.evaluate("document.body.scrollWidth<=innerWidth"), width
            graph = page.locator(".trend svg.recharts-surface").bounding_box()
            assert graph and graph["width"] >= 200 and graph["height"] >= 135, (width, graph)
        for text in ("生产计划", "资金流水", "方案对比", "实验记录", "模型说明", "经营总览"):
            navigate(text)
            assert page.evaluate("document.body.scrollWidth<=innerWidth"), text
        click("调整参数")
        click("产品与成本")
        click("新增产品")
        expect(page.get_by_label("产品 4 名称")).to_be_visible()
        click("订单预测")
        expect(page.get_by_text("新产品 4", exact=True)).to_be_visible()
        click("取消")
        navigate("决策练习")
        assert page.locator(".lesson-score").count() == 0
        click("提交决定")
        expect(page.locator(".lesson-score")).to_have_text("资金缺口 ¥1,000")
        expect(page.locator(".why-answer")).to_contain_text("把 7 件赊销改成现款")
        expect(page.locator(".curve-plot svg.recharts-surface")).to_be_visible()
        page.get_by_label("决策数量").fill("27")
        expect(page.locator(".lesson-score")).to_have_text("已达到最高可行利润")
        click("下一题")
        expect(page.locator("#question")).to_contain_text("旺季")
        assert page.locator(".lesson-score").count() == 0
        page.goto(url + "#practice/line/3")
        expect(page.locator("#question")).to_contain_text("第二条生产线")
        page.get_by_label("决策数量").fill("51")
        click("提交决定")
        expect(page.locator(".lesson-score")).to_have_text("还可以多赚 ¥5")
        click("带入方案对比")
        expect(page.get_by_label("参照方案")).to_have_value("manual")
        expect(page.locator(".bridge > div").last).to_contain_text("+¥5")
        page.locator(".product-diffs summary").click()
        expect(page.locator(".product-diffs tbody")).to_contain_text("−¥95")
        click("交换对比方案")
        expect(page.locator(".bridge > div").last).to_contain_text("−¥5")
        navigate("决策练习")
        page.get_by_role("button", name="四季经营").click()
        page.get_by_label("四季经营组别").select_option("3")
        expect(page.locator(".season-strip")).to_contain_text("第 4 组")
        offers = page.locator("button.offer-row")
        expect(offers).to_have_count(4)
        assert "107%" not in page.locator("main").inner_text()
        page.locator(".season-catalog summary").click()
        click("旗舰手环 Pro")
        expect(page.locator(".season-catalog")).to_contain_text("¥3,100")
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
        committed = page.locator(".season-items").inner_text()
        click("只有八成")
        expect(offers.first).to_contain_text("¥27,107")
        assert page.locator(".season-items").inner_text() == committed
        click("按预测")
        for t, index in enumerate([0, 1, 1, 1], start=1):
            offers.nth(index).click()
            click(f"提交 Q{t} 方案")
            if t == 1:
                expect(page.locator(".season-receipt")).to_contain_text("107%")
                page.reload()
                expect(page.locator(".season-receipt")).to_contain_text("Q1 结算")
            click(f"进入 Q{t + 1}" if t < 4 else "查看四季结果")
        expect(page.locator(".season-turn")).to_contain_text("最高可行利润")
        expect(page.locator(".season-receipt")).to_contain_text("¥29,731")
        inspect_season_image(page, "PS-0002")
        with page.expect_download() as download:
            click("导出本组方案")
        plan = json.loads(download.value.path().read_bytes())
        assert len(plan["manual"]) == 4 and plan["shocks"][2] == {"spot": 62, "credit": 61}
        with page.expect_response("**/api/solve") as result:
            click("带入方案对比")
        score = result.value.json()["manual"]["summary"]
        assert score["profit"] == 29731 and score["gap"] == 0
        expect(page.get_by_label("参照方案")).to_have_value("manual")
        page.goto(url + "#practice/seasons/4")
        expect(page.locator(".season-receipt")).to_contain_text("¥29,731")
        click("重来")
        click("确认重来")
        expect(offers).to_have_count(4)
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
        assert not errors, errors
        print(
            "PASS: desktop, mobile, drilldown, repair, manual inputs, JSON/CSV, stress replay, persistence"
        )
        browser.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--url", default="http://127.0.0.1:8765/")
    p.add_argument("--executable")
    options = p.parse_args()
    check(options.url, options.executable)
