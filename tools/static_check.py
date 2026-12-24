"""Browser edition checks: no model on first paint, local solve, then offline edits."""

import argparse
from pathlib import Path
from time import perf_counter
from urllib.parse import urlsplit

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


def offline_restart(browser, url):
    """Opt-in storage survives a closed tab. Deleting the cache leaves the user's plan alone."""
    context = browser.new_context(viewport={"width": 390, "height": 844})
    context.set_default_timeout(60000)
    page = context.new_page()
    page.goto(url)
    expect(page.locator(".value").first).to_have_text("¥321,182")
    page.get_by_role("button", name="关于项目").click()
    assert not page.evaluate("navigator.serviceWorker.controller !== null")
    page.get_by_role("button", name="保存离线包").click()
    expect(page.get_by_text("已可离线使用", exact=True)).to_be_visible()
    page.wait_for_function("navigator.serviceWorker.controller!==null")
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    scope = page.evaluate("new URL('./',document.baseURI).href")
    assert scope == url
    urls = page.evaluate("""async () => {
        const keys=await caches.keys(); const stored=await caches.open(keys[0]);
        return (await stored.keys()).map(request=>request.url);
    }""")
    assert any(x.endswith(".wasm") for x in urls)
    assert all(x.startswith(url) and "/api/" not in x for x in urls)
    session = context.new_cdp_session(page)
    session.send("Network.clearBrowserCache")
    page.close()
    context.set_offline(True)
    page = context.new_page()
    page.goto(url + "#practice/cash/1")
    page.get_by_role("button", name="提交决定").click()
    expect(page.locator(".lesson-score")).to_contain_text("¥1,000")
    page.get_by_role("button", name="四季经营").click()
    expect(page.locator("button.offer-row")).to_have_count(4)
    page.get_by_role("button", name="提交 Q1 方案").click()
    expect(page.locator(".season-receipt")).to_contain_text("108%")
    for quarter in range(2, 5):
        page.get_by_role("button", name=f"进入 Q{quarter}").click()
        page.get_by_role("button", name=f"提交 Q{quarter} 方案").click()
    page.get_by_role("button", name="查看四季结果").click()
    inspect_season_image(page, "PR-0001")
    page.goto(url + "#funding")
    expect(page.locator(".fund-notes")).to_contain_text("5,400")
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    page.get_by_role("button", name="调整收支").click()
    page.get_by_label("期初余额").fill("100000")
    page.get_by_role("button", name="比较四种方案").click()
    expect(page.locator(".fund-notes")).to_contain_text("38,000", timeout=60000)
    with page.expect_download() as download:
        page.get_by_role("button", name="导出流水").click()
    assert len(download.value.path().read_text(encoding="utf-8-sig").splitlines()) == 25
    page.get_by_role("button", name="返回经营总览").click()
    page.locator("input[type=file]").first.set_input_files(
        Path(__file__).resolve().parents[1] / "web/public/QuarterPlan-factory.xlsx"
    )
    expect(page.locator(".book-note")).to_contain_text("18 行已匹配")
    page.get_by_role("button", name="核算并对比").click()
    expect(page.locator("tbody").first.locator("tr").filter(has_text="我的方案")).to_contain_text(
        "¥7,566", timeout=60000
    )
    page.get_by_role("button", name="切换训练场景").click()
    page.get_by_role("button", name="还款前的 100 件订单 · 1 季度").click()
    expect(page.locator(".value").first).to_have_text("¥7,190")
    page.get_by_role("button", name="调整参数").click()
    page.get_by_label("场景名称").fill("不进入离线包的方案")
    page.get_by_label("每季末最低余额").fill("2000")
    page.get_by_role("button", name="应用并优化").click()
    expect(page.locator(".value").first).to_have_text("¥6,800")
    before = page.evaluate("localStorage.getItem('quarterplan.plan.v1')")
    assert "不进入离线包的方案" in before
    page.get_by_role("button", name="关于项目").click()
    page.get_by_role("button", name="移除离线包").click()
    expect(page.get_by_role("button", name="保存离线包")).to_be_visible()
    assert not page.evaluate("caches.keys()")
    assert page.evaluate("localStorage.getItem('quarterplan.plan.v1')") == before
    context.close()
    print(
        f"Offline restart: {len(urls)} public assets; recalculation and removal passed", flush=True
    )


def slow_start(browser, url):
    # Keep the runtime pending, without consuming two minutes in CI.
    context = browser.new_context()
    context.route(
        "**/runtime/pyodide.mjs",
        lambda route: route.fulfill(
            content_type="text/javascript",
            body="export const loadPyodide = () => new Promise(() => {});",
        ),
    )
    page = context.new_page()
    page.clock.install()
    page.goto(url + "#funding")
    page.get_by_role("button", name="调整收支").click()
    page.get_by_label("期初余额").fill("12345")
    page.get_by_role("button", name="比较四种方案").click()
    cancel = page.get_by_role("button", name="取消求解")
    expect(cancel).to_be_visible()
    page.clock.fast_forward(125_000)
    expect(cancel).to_be_visible()
    cancel.click()
    expect(page.get_by_label("期初余额")).to_have_value("12345")
    assert not page.get_by_role("alert").count()
    context.close()
    print("Slow startup: still loading after 125s; cancel kept the input", flush=True)


def check(url, executable=None):
    if not url.endswith("/"):
        raise ValueError("Use the site root including its trailing slash")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=executable)
        slow_start(browser, url)
        context = browser.new_context(viewport={"width": 1376, "height": 900})
        page = context.new_page()
        page.set_default_timeout(60000)
        expect.set_options(timeout=60000)
        errors = []
        requests = []
        context.on("request", lambda req: requests.append((req.method, req.url)))
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda c: errors.append(c.text[:120]) if c.type == "error" else None)

        def click(label):
            page.get_by_role("button", name=label, exact=True).first.click()

        def ready():
            expect(page.locator(".origin-status")).to_have_text("浏览器求解")

        start = perf_counter()
        page.goto(url)
        expect(page.locator(".value").first).to_have_text("¥321,182")
        expect(page.locator(".origin-status")).to_have_text("预计算案例")
        expect(page.locator(".trend svg.recharts-surface")).to_be_visible()
        assert not any("/runtime/" in u for _, u in requests)
        print(f"Initial view {perf_counter() - start:.2f}s, no WASM download", flush=True)
        inspect_market(page, click)
        assert not any("/runtime/" in u for _, u in requests)
        click("决策练习")
        click("提交决定")
        expect(page.locator(".lesson-score")).to_contain_text("¥1,000")
        click("返回经营总览")
        assert not any("/runtime/" in u for _, u in requests)
        click("调整参数")
        page.get_by_label("场景名称").fill("未提交的草稿")
        click("应用并优化")
        click("取消求解")
        expect(page.get_by_label("场景名称")).to_have_value("未提交的草稿")
        click("取消")
        expect(page.locator(".origin-status")).to_have_text("预计算案例")
        print("Cancelled cold startup and preserved the draft", flush=True)
        start = perf_counter()
        click("运行优化")
        expect(page.locator(".solve-progress progress")).to_be_visible()
        ready()
        expect(page.locator(".value").first).to_have_text("¥321,182")
        assert any(u.endswith(".wasm") for _, u in requests)
        print(f"Engine cold start + 6 periods {perf_counter() - start:.2f}s", flush=True)
        inspect_forecast(page, click)

        click("现金保护")
        click("计算现金保护")
        expect(page.locator(".protect-values")).to_contain_text("¥42,278")
        expect(page.locator(".protect-values")).to_contain_text("¥22,849")
        click("逐季复盘")
        click("开始复盘")
        expect(page.locator(".review-totals")).to_contain_text("¥321,411")
        expect(page.locator(".review-totals")).to_contain_text("¥229")
        inspect_replanning(page)
        click("实验记录")
        expect(page.locator(".risk-table tbody tr")).to_have_count(5)
        click("备货价值")
        expect(page.locator(".stock-kpis")).to_contain_text("¥122,408")
        click("增加一件库存上限")
        click("全部六季")
        expect(page.locator(".stock-kpis")).to_contain_text("¥321,411")
        click("规划几季")
        expect(page.locator(".window-table tbody tr")).to_have_count(6)
        click("仅比较双方可行")
        expect(page.locator(".window-example")).to_contain_text("FR-0001")
        click("订单下限")
        expect(page.locator(".floor-table tbody tr")).to_have_count(9)
        expect(page.locator(".floor-switch dd")).to_have_text(["300 组", "55 组", "0 组", "245 组"])
        expect(page.locator(".floor-switch")).to_contain_text("FS-0021")
        inspect_payments(page)

        click("所有档位都可行")
        click("100%")
        expect(page.locator(".floor-table tr.chosen")).to_contain_text("100%")
        click("模型效率")
        expect(page.locator(".scale-table tbody tr")).to_have_count(4)
        expect(page.locator(".integer-checks tbody tr")).to_have_count(4)
        page.get_by_label("查看工厂").select_option("F48-048")
        expect(page.locator(".challenge-case dl")).to_contain_text("¥184,155")
        with page.expect_download() as ledger:
            page.get_by_role("link", name="核对记录").click()
        assert ledger.value.suggested_filename == "integer-checks.csv"
        assert "F48-048" in ledger.value.path().read_text(encoding="utf-8")
        inspect_one_yuan(page, click)

        click("误差排查")
        expect(page.get_by_role("button", name="下载 F48-009 可行方案")).to_be_visible()
        inspect_early_split(page, click)
        click("切换训练场景")
        click("还款前的 100 件订单 · 1 季度")
        expect(page.locator(".value").first).to_have_text("¥7,190")
        context.set_offline(True)
        start = perf_counter()
        click("调整参数")
        page.get_by_label("场景名称").fill("本机私有案例")
        page.get_by_label("每季末最低余额").fill("2000")
        click("应用并优化")
        ready()
        expect(page.locator(".value").first).to_have_text("¥6,800")
        click("最少改动测算")
        expect(page.get_by_role("dialog")).to_contain_text("调换 20 件")
        click("完成")
        print(f"Offline edit + repair {perf_counter() - start:.2f}s", flush=True)
        click("压力测试")
        click("现款订单减少 30%")
        click("运行压力测试")
        expect(page.get_by_text("清除压力情景")).to_be_visible()
        click("决策练习")
        click("提交决定")
        expect(page.locator(".lesson-score")).to_contain_text("¥1,000")
        wrong = [
            (m, u)
            for m, u in requests
            if urlsplit(u).scheme in {"http", "https"}
            and (m != "GET" or not u.startswith(url) or "/api/" in u or urlsplit(u).query)
        ]
        assert not wrong, wrong
        assert not errors, errors
        print(f"PASS: {len(requests)} same-site reads. No API requests.")
        offline_restart(browser, url)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:18771/pages/")
    parser.add_argument("--executable")
    opts = parser.parse_args()
    check(opts.url, opts.executable)
