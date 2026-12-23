"""Preview the static edition locally, including Windows hosts that map .mjs to text/plain."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import ClassVar


class Site(SimpleHTTPRequestHandler):
    extensions_map: ClassVar[dict[str, str]] = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
        ".webp": "image/webp",
    }


def serve(path: Path, port: int):
    if not (path / "index.html").is_file() or not (path / "runtime.json").is_file():
        raise SystemExit(
            "找不到浏览器版文件，请先运行 python tools/build_pages.py，或用 --site 指定已解压的网站目录。"
        )
    handler = partial(Site, directory=str(path.resolve()))
    with ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"QuarterPlan  |  http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    here = Path(__file__).resolve().parent
    default_site = here if (here / "runtime.json").is_file() else here.parent / "web/pages"
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=default_site)
    parser.add_argument("--port", type=int, default=8767)
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口应在 0 到 65535 之间。")
    serve(args.site, args.port)
