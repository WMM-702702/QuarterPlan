"""Start an offline, loopback-only copy of QuarterPlan in the default browser."""

import argparse
import socket
import threading
import time
import urllib.request
import webbrowser

import uvicorn

from quarterplan import __version__
from quarterplan.api import app

HOST = "127.0.0.1"


def port_number(raw: str) -> int:
    port = int(raw)
    if not 0 <= port <= 65535:
        raise argparse.ArgumentTypeError("端口应在 0 到 65535 之间，0 表示自动分配。")
    return port


def bind_local(sock: socket.socket, port: int) -> str:
    try:
        sock.bind((HOST, port))
    except OSError:
        sock.bind((HOST, 0))
        print(f"端口 {port} 已被占用，已换用临时地址。", flush=True)
        print("浏览器按地址保存方案。请先导出方案文件，下次可从文件恢复。", flush=True)
    return f"http://{HOST}:{sock.getsockname()[1]}/"


def open_when_ready(url: str):
    local = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(60):
        try:
            with local.open(url + "api/health", timeout=1) as response:
                if response.status == 200:
                    webbrowser.open(url)
                    return
        except OSError:
            time.sleep(0.2)


def main():
    p = argparse.ArgumentParser(description="在本机启动 QuarterPlan")
    p.add_argument("--no-browser", action="store_true", help="只显示地址，不自动打开网页")
    p.add_argument("--port", type=port_number, default=8766, help="本机端口，默认 8766")
    args = p.parse_args()
    with socket.socket() as sock:
        url = bind_local(sock, args.port)
        print(f"\nQuarterPlan  v{__version__}  |  本机练习版\n", flush=True)
        print(f"浏览器地址：{url}", flush=True)
        print("若浏览器没有自动打开，请手动访问上面的地址。", flush=True)
        print("练习时请保留此窗口。按 Ctrl+C 或关闭窗口结束。\n", flush=True)
        if not args.no_browser:
            threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
        server = uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False))
        server.run(sockets=[sock])


if __name__ == "__main__":
    main()
