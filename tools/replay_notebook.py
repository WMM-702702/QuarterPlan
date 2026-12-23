"""Run the published notebooks without installing a notebook server."""

import argparse
import json
import subprocess
import sys
from difflib import unified_diff
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOOKS = sorted((ROOT / "notebooks").glob("[0-9][0-9]-*.ipynb"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="compare with the published output")
    parser.add_argument("--all", action="store_true", help="run every numbered notebook")
    parser.add_argument("--book", type=int, default=2, help="number of the notebook to run")
    args = parser.parse_args()
    selected = BOOKS if args.all else [p for p in BOOKS if p.name.startswith(f"{args.book:02d}-")]
    if not selected or (args.all and len(selected) < 4):
        parser.error("Missing numbered notebook(s)")
    for path in selected:
        print(path.name, flush=True)
        if replay(path, args.check):
            return 1
    return 0


def replay(path: Path, check: bool) -> int:
    notebook = json.loads(path.read_text(encoding="utf-8"))
    cells = [cell for cell in notebook["cells"] if cell["cell_type"] == "code"]
    if not cells:
        raise ValueError(f"No code in {path.name}")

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
    if result.returncode or not check:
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
