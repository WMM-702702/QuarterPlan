"""Run the repository's worked example without installing a notebook server."""

import argparse
import json
import subprocess
import sys
from difflib import unified_diff
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOOK = ROOT / "notebooks" / "three-units.ipynb"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare with the published output")
    args = parser.parse_args()
    notebook = json.loads(BOOK.read_text(encoding="utf-8"))
    cells = [cell for cell in notebook["cells"] if cell["cell_type"] == "code"]
    if not cells:
        parser.error("No code in three-units.ipynb")

    # One interpreter preserves the state shared by successive cells.
    result = subprocess.run(
        [sys.executable, "-X", "utf8", "-"],
        cwd=ROOT,
        check=False,
        input="\n\n".join("".join(cell["source"]) for cell in cells),
        encoding="utf-8",
        stdout=subprocess.PIPE,
    )
    sys.stdout.write(result.stdout)
    if result.returncode or not args.check:
        return result.returncode

    saved = "".join("".join(out["text"]) for cell in cells for out in cell["outputs"])
    if saved == result.stdout:
        return 0
    diff = unified_diff(
        saved.splitlines(True), result.stdout.splitlines(True), "published", "recomputed"
    )
    sys.stderr.writelines(diff)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
