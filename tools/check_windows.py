"""Run a Windows ZIP built by tools/windows_bundle.py without using the host Python runtime."""

import argparse
import json
import os
import re
import subprocess
import tempfile
import urllib.request
from pathlib import Path
from time import monotonic, sleep
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def check(zip_path: Path):
    expected = json.loads((ROOT / "web/package.json").read_bytes())["version"]
    with tempfile.TemporaryDirectory(prefix="QuarterPlan 练习 ") as scratch:
        with ZipFile(zip_path) as archive:
            assert archive.testzip() is None
            archive.extractall(scratch)
        base = Path(scratch) / "QuarterPlan"
        assert (base / "Start QuarterPlan.cmd").is_file()
        log = base / "startup.log"
        env = dict(os.environ, PATH=os.environ["SystemRoot"] + r"\System32")
        # Start outside the application directory, through the same file a student opens.
        args = r'cmd.exe /d /s /c ""QuarterPlan\Start QuarterPlan.cmd" --no-browser --port 0"'
        with (
            log.open("wb") as out,
            subprocess.Popen(
                args,
                cwd=scratch,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=out,
                stderr=out,
                creationflags=subprocess.CREATE_NO_WINDOW,
            ) as process,
        ):
            try:
                client = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                deadline = monotonic() + 40
                while monotonic() < deadline and process.poll() is None:
                    entry = re.search(
                        r"http://127\.0\.0\.1:\d+/",
                        log.read_text(encoding="utf-8", errors="replace"),
                    )
                    if entry:
                        url = entry.group()
                        try:
                            with client.open(url + "api/health", timeout=2) as response:
                                assert json.load(response) == {"status": "ok", "version": expected}
                            break
                        except OSError:
                            pass
                    sleep(0.2)
                else:
                    raise RuntimeError(log.read_text(encoding="utf-8", errors="replace"))

                with client.open(url + "QuarterPlan-factory.xlsx", timeout=5) as response:
                    assert (
                        response.read()
                        == (ROOT / "web/public/QuarterPlan-factory.xlsx").read_bytes()
                    )
                with client.open(url + "api/examples", timeout=5) as response:
                    plan = {"scenario": json.load(response)["repayment"]}
                with client.open(url + "api/research-model", timeout=12) as response:
                    groups = json.load(response)
                    assert sum(len(g["pairs"]) for g in groups) == 1600
                    sample = next(p for g in groups for p in g["pairs"] if p["id"] == "F38-246")
                    assert sample["conflict"] and len(sample["witness"].splitlines()) == 25
                    assert sample["check"]["status"] == "excluded"
                with client.open(url + "api/research-pilot", timeout=12) as response:
                    pilot = json.load(response)
                    assert sum(len(g["pairs"]) for g in pilot) == 182
                    sample = next(p for g in pilot for p in g["pairs"] if p["id"] == "F48-009")
                    assert sample["conflict"] and len(sample["witness"].splitlines()) == 33
                with client.open(url + "api/research-windows", timeout=12) as response:
                    assert sum(g["count"] for g in json.load(response)) == 2400
                with client.open(url + "api/research-stock", timeout=12) as response:
                    stock = json.load(response)
                    assert [group["steps"][-1]["profit"] for group in stock] == [122411, 321411]
                request = urllib.request.Request(
                    url + "api/solve",
                    json.dumps(plan).encode(),
                    {"Content-Type": "application/json"},
                )
                with client.open(request, timeout=15) as response:
                    result = json.load(response)["rolling"]["summary"]
                    assert (result["profit"], result["gap"]) == (7190, 0)
                case = {
                    "cash": 10000,
                    "reserve": 5000,
                    "limit": 40000,
                    "net": [-62000, 15000, 18000, 16000, 20000, -5000],
                    "due": [20000, 12000, 25000, 15000],
                }
                request = urllib.request.Request(
                    url + "api/funding",
                    json.dumps(case).encode(),
                    {"Content-Type": "application/json"},
                )
                with client.open(request, timeout=15) as response:
                    combo = json.load(response)["both"]
                    assert (combo["cost"], combo["gap"], combo["closing"]) == (2600, 0, 81400)
                print(
                    f"QuarterPlan {expected}: embedded Python, workbook, repayment and funding passed"
                )
            finally:
                if process.poll() is None:
                    subprocess.run(
                        ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                        check=True,
                        capture_output=True,
                        creationflags=subprocess.CREATE_NO_WINDOW,
                    )
                process.wait(10)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    check(parser.parse_args().zip)
