"""Build an offline ZIP from an official embedded CPython and binary PyPI wheels."""

import argparse
import hashlib
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
if __package__ in (None, ""):
    sys.path.insert(0, str(ROOT))

from quarterplan import __version__
from quarterplan.research import CHECK_FILE, FILES

CACHE = ROOT / "work" / "portable"
URL = "https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip"
SHA256 = "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3"


def prepare():
    CACHE.mkdir(parents=True, exist_ok=True)
    embedded = CACHE / "python.zip"
    if not embedded.is_file():
        urllib.request.urlretrieve(URL, embedded)
    if hashlib.sha256(embedded.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Unexpected digest for the official Python embedded distribution")
    wheels = CACHE / "wheels"
    subprocess.run(
        [
            sys.executable,
            "-m",
            "pip",
            "download",
            "-q",
            "--disable-pip-version-check",
            "--only-binary=:all:",
            "--dest",
            str(wheels),
            "-r",
            str(ROOT / "requirements.txt"),
        ],
        check=True,
    )
    return embedded, wheels


def bundle(output: Path, dist: Path = ROOT / "web/dist"):
    if sys.platform != "win32" or sys.version_info[:2] != (3, 12) or sys.maxsize <= 2**32:
        raise SystemExit("Build on Windows x64 using Python 3.12 x64")
    if not all(
        (dist / file).is_file()
        for file in ("index.html", "THIRD-PARTY.md", "QuarterPlan-factory.xlsx")
    ):
        raise SystemExit("Build web/ first")
    embedded, wheels = prepare()
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        base = Path(tmp) / "QuarterPlan"
        runtime = base / "runtime"
        runtime.mkdir(parents=True)
        with ZipFile(embedded) as archive:
            archive.extractall(runtime)
        (runtime / "python312._pth").write_text(
            "python312.zip\n.\n..\n../vendor\nimport site\n", encoding="ascii"
        )
        subprocess.run(
            [
                sys.executable,
                "-m",
                "pip",
                "install",
                "-q",
                "--disable-pip-version-check",
                "--ignore-installed",
                "--no-index",
                "--no-compile",
                "--find-links",
                str(wheels),
                "-r",
                str(ROOT / "requirements.txt"),
                "--target",
                str(base / "vendor"),
            ],
            check=True,
        )
        shutil.copytree(dist, base / "web" / "dist")
        shutil.copytree(
            ROOT / "quarterplan", base / "quarterplan", ignore=shutil.ignore_patterns("__pycache__")
        )
        (base / "experiments").mkdir()
        for dataset in ("paired.csv", CHECK_FILE, *FILES.values()):
            shutil.copy2(ROOT / "experiments" / dataset, base / "experiments")
        shutil.copytree(ROOT / "experiments" / "witnesses", base / "experiments" / "witnesses")
        launcher = "Start QuarterPlan.cmd"
        (base / launcher).write_text(
            (ROOT / "tools" / launcher).read_text(encoding="ascii"),
            encoding="ascii",
            newline="\r\n",
        )
        shutil.copy2(ROOT / "tools/launcher.py", base)
        shutil.copy2(ROOT / "LICENSE", base)
        shutil.copy2(
            ROOT / "web/node_modules/@fontsource-variable/inter/LICENSE", base / "Inter-LICENSE.txt"
        )
        (base / "使用说明.txt").write_text(
            f"QuarterPlan  v{__version__}  |  多季度产销与现金流联合优化\n\n"
            "1. 在 Windows 10 或 11（64 位）上解压全部文件。无需安装 Python，也不需要联网。\n"
            "2. 双击 Start QuarterPlan.cmd。若浏览器未弹出，请打开窗口显示的本机地址。\n"
            "3. 点‘决策练习’，先试试第一道还款题：100 件产品，你打算接多少现款单？\n"
            "4. 回到经营总览，点「导入导出 → 六季工厂练习表 (.xlsx)」。\n"
            "   在 Excel 里修改 D10:F27 的生产和接单数量，保存后不必复制粘贴。\n"
            "   选「导入导出 → 导入方案或练习表」，打开这份表，核对改动并计算。\n\n"
            "浏览器按本机地址保留上次成功计算的输入。换电脑、浏览器或地址前，先点\n"
            "「导入导出 → 导出方案 (.json)」。恢复时用「导入方案或练习表」打开。\n"
            "退出时关闭启动窗口。程序只在本机运行，计算不使用外部服务。\n\n"
            "案例由作者独立设计，供赛前练习与赛后复盘，非官方软件或评分规则。\n"
            "授权见 LICENSE。网页依赖许可见 web/dist/THIRD-PARTY.md，其他许可见各组件目录。\n",
            encoding="utf-8-sig",
            newline="\r\n",
        )
        output.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(output, "w", compression=ZIP_DEFLATED, compresslevel=6) as z:
            for path in sorted(base.rglob("*")):
                rel = path.relative_to(base).as_posix()
                # Ship HiGHS only. Bundled executable frontends and CBC are not needed.
                if path.is_file() and not rel.startswith(("vendor/bin/", "vendor/pulp/solverdir/")):
                    z.write(path, "QuarterPlan/" + rel)
        print(output, output.stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--output", type=Path, default=ROOT / "work" / "QuarterPlan-Windows-x64.zip"
    )
    bundle(parser.parse_args().output)
