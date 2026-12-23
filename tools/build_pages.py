"""Add the unmodified Python model, pre-solved examples and local WASM runtime to Vite output.

Run after pnpm --dir web run build:pages. Only immutable public assets are
fetched. There are no third-party runtime requests once the site is published.
"""

import argparse
import base64
import csv
import hashlib
import importlib.metadata
import json
import shutil
import sys
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if __package__ in (None, ""):
    sys.path.insert(0, str(ROOT))

from quarterplan import __version__
from quarterplan.catalog import EXAMPLES, example
from quarterplan.research import CHECK_FILE, FILES, report
from quarterplan.schema import Request
from quarterplan.simulation import compare

VERSION = "314.0.8"
CDN = f"https://cdn.jsdelivr.net/pyodide/v{VERSION}/full/"
CORE = {
    "pyodide-lock.json": "5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010",
    "pyodide.mjs": "1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70",
    "pyodide.asm.mjs": "22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972",
    "python_stdlib.zip": "2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28",
    "pyodide.asm.wasm": "e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329",
}
LICENSES = {
    "LICENSE-Python.txt": (
        "https://cdn.jsdelivr.net/gh/python/cpython@v3.14.2/LICENSE",
        "b0e25a78cffb43f4d92de8b61ccfa1f1f98ecbc22330b54b5251e7b6ba010231",
    ),
    "LICENSE-Pyodide.txt": (
        f"https://cdn.jsdelivr.net/gh/pyodide/pyodide@{VERSION}/LICENSE",
        "1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5",
    ),
}
CACHE = ROOT / "work" / f"pyodide-{VERSION}"


def download(name, digest, url=None):
    path = CACHE / name
    if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
        return path
    with urllib.request.urlopen(url or CDN + name, timeout=120) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Distribution digest did not match for {name}")
    path.write_bytes(data)
    return path


def runtime(dest):
    CACHE.mkdir(parents=True, exist_ok=True)
    lock = download("pyodide-lock.json", CORE["pyodide-lock.json"])
    packages = json.loads(lock.read_bytes())["packages"]
    required = {"highspy", "pydantic"}
    while True:
        deps = {d.lower().replace("_", "-") for k in required for d in packages[k]["depends"]}
        if deps <= required:
            break
        required |= deps
    checksums = dict(CORE)
    for key in required:
        pkg = packages[key]
        checksums[pkg["file_name"]] = pkg["sha256"]
    jobs = [(k, v, None) for k, v in checksums.items()] + [
        (k, v[1], v[0]) for k, v in LICENSES.items()
    ]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for src in pool.map(lambda args: download(*args), jobs):
            shutil.copyfile(src, dest / src.name)
    return packages["highspy"]["version"]


def model_archive(dest):
    dist = importlib.metadata.distribution("PuLP")
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as bundle:
        for module in sorted((ROOT / "quarterplan").glob("*.py")):
            if module.name not in {"__main__.py", "api.py"}:
                bundle.write(module, module.relative_to(ROOT).as_posix())
        for module in sorted(dist.files or []):
            name = module.as_posix()
            if name.startswith("pulp/") and name.endswith(".py") and "/tests/" not in name:
                bundle.write(dist.locate_file(module), name)
            if name.endswith("/licenses/LICENSE"):
                bundle.write(dist.locate_file(module), "pulp/LICENSE")
        if "pulp/LICENSE" not in bundle.namelist():
            raise ValueError("Missing PuLP license")
        bundle.write(ROOT / "LICENSE", "quarterplan/LICENSE")


def write_json(path, value):
    path.write_text(
        json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")),
        encoding="utf-8",
    )


def add_offline_support(site):
    # One cache per site path and content version. No user inputs are in this list.
    worker = site / "qp-offline.js"
    meta = site / "offline.json"
    paths = [
        p
        for p in sorted(site.rglob("*"))
        if p.is_file()
        and p not in (worker, meta)
        and not p.relative_to(site).as_posix().startswith(".")
    ]
    template = (ROOT / "web/offline-worker.js").read_bytes()
    digest = hashlib.sha256(template)
    for p in paths:
        digest.update(p.relative_to(site).as_posix().encode())
        digest.update(hashlib.sha256(p.read_bytes()).digest())
    write_json(meta, {"id": digest.hexdigest()[:18], "bytes": sum(p.stat().st_size for p in paths)})
    manifest = {
        "id": digest.hexdigest()[:18],
        "files": {
            p.relative_to(site).as_posix(): "sha256-"
            + base64.b64encode(hashlib.sha256(p.read_bytes()).digest()).decode("ascii")
            for p in [*paths, meta]
        },
    }
    worker.write_bytes(b"const release = " + json.dumps(manifest).encode() + b";\n" + template)


def build(site):
    if not (site / "index.html").is_file():
        raise FileNotFoundError("Run pnpm --dir web run build:pages first")
    assets = site / "runtime"
    assets.mkdir(exist_ok=True)
    highs = runtime(assets)
    model_archive(assets / "quarterplan.zip")
    write_json(site / "examples.json", {k: example(k).model_dump() for k in EXAMPLES})
    with (ROOT / "experiments/paired.csv").open(encoding="utf-8", newline="") as stream:
        write_json(site / "experiment.json", list(csv.DictReader(stream)))
    for study, name in FILES.items():
        write_json(site / f"research-{study}.json", report(study))
        shutil.copyfile(ROOT / "experiments" / name, site / name)
    shutil.copyfile(ROOT / "experiments" / CHECK_FILE, site / CHECK_FILE)
    for key in EXAMPLES:
        plan = Request(scenario=example(key))
        write_json(site / f"example-{key}.json", compare(plan, time_budget=None))
    write_json(
        site / "runtime.json",
        {
            "version": __version__,
            "pyodide": VERSION,
            "highs": highs,
            "reference": importlib.metadata.version("highspy"),
        },
    )
    shutil.copyfile(ROOT / "LICENSE", site / "LICENSE.txt")
    shutil.copyfile(
        ROOT / "web/node_modules/@fontsource-variable/inter/LICENSE", site / "LICENSE-Inter.txt"
    )
    if not (site / "THIRD-PARTY.md").is_file():
        raise FileNotFoundError("The Vite build is missing third-party notices")
    add_offline_support(site)
    (site / ".nojekyll").touch()
    print(
        "Self-contained static site:",
        site,
        sum(p.stat().st_size for p in site.rglob("*") if p.is_file()),
        "bytes",
    )


def archive(site: Path, output: Path):
    """Keep the site at the archive root for hosts serving from a subdirectory."""
    if output.resolve().is_relative_to(site.resolve()):
        raise ValueError("Write the site ZIP outside the public directory")
    if (site / "preview.py").exists():
        raise ValueError("The archive reserves preview.py for the local preview command")
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for path in sorted(site.rglob("*")):
            if path.is_file():
                bundle.write(path, path.relative_to(site).as_posix())
        # Standalone helper for Windows MIME defaults. It is not part of the deployed site.
        bundle.write(ROOT / "tools/serve_pages.py", "preview.py")
    print(output, output.stat().st_size, "bytes")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--site", type=Path, default=ROOT / "web/pages")
    p.add_argument("--archive", type=Path)
    options = p.parse_args()
    build(options.site)
    if options.archive:
        archive(options.site, options.archive)
