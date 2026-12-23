"""Assemble a tagged source snapshot, class exercises, downloads and checksums."""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from experiments.holdout import make_request
from quarterplan import __version__
from quarterplan.catalog import example
from quarterplan.schema import Request

WORKBOOK = ROOT / "web/public/QuarterPlan-factory.xlsx"
WINDOWS = "QuarterPlan-Windows-x64.zip"
SITE = "QuarterPlan-site.zip"
SOURCE = "QuarterPlan-Source.zip"
EXAMPLES = "QuarterPlan-Examples.zip"
FILES = (WINDOWS, SITE, SOURCE, EXAMPLES, WORKBOOK.name)


def lessons():
    return {
        "01-repayment.json": Request(scenario=example("repayment")),
        "02-peak.json": Request(scenario=example("peak")),
        "03-factory.json": Request(scenario=example("factory")),
        "04-q2-air.json": Request.model_validate_json(
            (ROOT / "docs/cases/q2-air.json").read_bytes()
        ),
        "05-FS-0021.json": make_request("factory", "slump", 74100020).model_copy(
            update={"include_protected": True}
        ),
    }


def exercises(path: Path):
    with ZipFile(path, "w", compression=ZIP_DEFLATED) as package:
        for name, case in lessons().items():
            data = case.model_dump_json(indent=2, exclude_none=True)
            if Request.model_validate_json(data) != case:
                raise ValueError(f"Invalid plan: {name}")
            package.writestr(name, data + "\n")
        package.write(WORKBOOK, WORKBOOK.name)
        package.write(ROOT / "docs/cases/练习说明.txt", "练习说明.txt")
        package.write(ROOT / "LICENSE", "LICENSE")


def assemble(dest: Path, tag: str):
    if (
        tag != f"v{__version__}"
        or json.loads((ROOT / "web/package.json").read_bytes())["version"] != __version__
    ):
        raise ValueError("Tag, web and Python versions must agree")
    if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT):
        raise ValueError("Commit tracked changes before packaging")
    for name, required in ((WINDOWS, "QuarterPlan/Start QuarterPlan.cmd"), (SITE, "runtime.json")):
        with ZipFile(dest / name) as package:
            if required not in package.namelist() or package.testzip() is not None:
                raise ValueError(f"Invalid package: {name}")
    subprocess.run(
        [
            "git",
            "archive",
            "--format=zip",
            f"--prefix=QuarterPlan-{__version__}/",
            f"--output={dest / SOURCE}",
            "HEAD",
        ],
        cwd=ROOT,
        check=True,
    )
    exercises(dest / EXAMPLES)
    shutil.copyfile(WORKBOOK, dest / WORKBOOK.name)
    lines = []
    for name in FILES:
        with (dest / name).open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        lines.append(f"{digest}  {name}\n")
    (dest / "SHA256SUMS.txt").write_text("".join(lines), encoding="ascii", newline="\n")
    print(f"QuarterPlan {tag}: {len(lines)} downloads verified")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", required=True)
    parser.add_argument("--output", type=Path, default=ROOT / "work")
    opts = parser.parse_args()
    assemble(opts.output.resolve(), opts.tag)
