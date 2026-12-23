"""Click the public replay buttons and compare the rendered outcomes to the published CSVs.

Run against a local preview with a fresh browser profile. Different optimisers can
break ties differently, so this check records discrepancies rather than silently
replacing the observations. Use --strict when testing a matching reference build.
"""

import argparse
import csv
from collections import defaultdict
from pathlib import Path
from time import perf_counter

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
KEYS = {
    "滚动优化": "rolling",
    "单季优化": "single",
    "保守滚动": "guarded",
    "收益优先": "greedy",
    "现金保护": "protected",
}
CASES = ("PR-0001", "PS-0002", "FR-0001", "FS-0003", "FS-0021")


def requests():
    for table, field, view in (("paired", "seed", "tutorial"), ("holdout", "id", "orders")):
        groups = defaultdict(dict)
        with (ROOT / f"experiments/{table}.csv").open(newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                key = row[field]
                if table == "holdout" and key not in CASES:
                    continue
                groups[key][row["policy"]] = (int(row["profit"]), int(row["gap"]))
        if table == "holdout" and set(groups) != set(CASES):
            raise ValueError("Incomplete example set")
        for key, expected in groups.items():
            yield (view if table == "paired" else view + "/" + key), key, expected


def amount(cell):
    if cell == "无缺口":
        return 0
    return int(cell.replace("¥", "").replace(",", "").replace("−", "-"))


def check(url, executable=None):
    tested = changed = different_gap = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=executable, headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 960}, locale="zh-CN")
        page.set_default_timeout(125000)
        expect.set_options(timeout=125000)
        for view, key, expected in requests():
            start = perf_counter()
            page.goto(url + "#experiment/" + view)
            page.get_by_role("button", name="复算 " + key, exact=True).click()
            expect(page.locator("h1")).to_have_text("压力测试")
            observations = {}
            rows = page.locator("table").last.locator("tbody tr")
            expect(rows).to_have_count(len(expected))
            for row in rows.all():
                cells = row.locator("td").all_inner_texts()
                observations[KEYS[cells[0]]] = (amount(cells[1]), amount(cells[5]))
            assert observations.keys() == expected.keys()
            differences = {}
            for policy, reference in expected.items():
                actual = observations[policy]
                tested += 1
                if reference != actual:
                    differences[policy] = reference, actual
                    changed += 1
                    different_gap += bool(reference[1]) != bool(actual[1])
            check_panel = page.get_by_role("region", name="复算核对")
            expect(check_panel).to_contain_text(f"复算 {key}")
            expect(check_panel).to_contain_text(
                f"{len(expected) - len(differences)} / {len(expected)}"
            )
            expect(check_panel.locator(".replay-wide .different")).to_have_count(len(differences))
            if differences:
                expect(check_panel.locator(".replay-wide")).to_be_visible()
            print(f"{key} {perf_counter() - start:.1f}s {differences or 'match'}", flush=True)
        browser.close()
    print(
        f"Policy results: {tested}, different profit or cash need: {changed}, different feasibility: {different_gap}",
        flush=True,
    )
    return changed


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default="http://127.0.0.1:8767/")
    p.add_argument("--executable")
    p.add_argument("--strict", action="store_true")
    args = p.parse_args()
    if check(args.url, args.executable) and args.strict:
        raise SystemExit(1)
