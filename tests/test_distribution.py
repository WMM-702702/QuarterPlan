"""Checks that run without a network, browser or Windows wheel download."""

import argparse
import json
import socket
from pathlib import Path
from zipfile import ZipFile

import pytest

from quarterplan import __version__
from tools.build_pages import add_offline_support, archive
from tools.launcher import bind_local, port_number
from tools.serve_pages import Site

ROOT = Path(__file__).resolve().parents[1]


def test_release_identity_and_training_table():
    manifest = json.loads((ROOT / "web/package.json").read_text(encoding="utf-8"))
    assert manifest["version"] == __version__
    with ZipFile(ROOT / "web/public/QuarterPlan-factory.xlsx") as xlsx:
        assert xlsx.testzip() is None
        assert "xl/worksheets/sheet3.xml" in xlsx.namelist()
        assert not any("externalLinks" in name or "vbaProject" in name for name in xlsx.namelist())


def test_port_fallback_remains_local(capsys):
    with socket.socket() as occupied, socket.socket() as other:
        primary = bind_local(occupied, port_number("0"))
        occupied.listen(1)
        fallback = bind_local(other, occupied.getsockname()[1])
        assert fallback != primary
        assert fallback == f"http://127.0.0.1:{other.getsockname()[1]}/"
        assert "临时地址" in capsys.readouterr().out
    for raw in ("-1", "65536"):
        with pytest.raises(argparse.ArgumentTypeError):
            port_number(raw)


def test_offline_version_tracks_content_and_archive_starts_at_site_root(tmp_path):
    site = tmp_path / "浏览器 练习包"
    runtime = site / "runtime"
    runtime.mkdir(parents=True)
    (site / "index.html").write_text("QuarterPlan", encoding="utf-8")
    (site / ".nojekyll").touch()
    asset = runtime / "app.mjs"
    asset.write_bytes(b"demo")

    def release():
        add_offline_support(site)
        return json.loads((site / "offline.json").read_bytes())

    before = release()
    assert before == release()
    assert before["bytes"] == len(b"QuarterPlandemo")
    asset.write_bytes(b"edit")
    assert before["id"] != release()["id"]
    assert Site.extensions_map[".mjs"] == "text/javascript"
    assert Site.extensions_map[".wasm"] == "application/wasm"
    with pytest.raises(ValueError, match="outside"):
        archive(site, site / "recursive.zip")
    output = tmp_path / "site.zip"
    archive(site, output)
    with ZipFile(output) as bundle:
        assert set(bundle.namelist()) == {
            ".nojekyll",
            "index.html",
            "offline.json",
            "preview.py",
            "qp-offline.js",
            "runtime/app.mjs",
        }
        assert b"sha256-" in bundle.read("qp-offline.js")
        assert b"preview.py" not in bundle.read("qp-offline.js")
        assert b'".mjs": "text/javascript"' in bundle.read("preview.py")
    (site / "preview.py").touch()
    with pytest.raises(ValueError, match="reserves preview.py"):
        archive(site, output)
