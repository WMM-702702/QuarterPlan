"""Stateless local and container server. Built-in samples are the only cached data."""

import csv
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from threading import BoundedSemaphore
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi import Request as HTTPRequest
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .catalog import EXAMPLES, example
from .funding import Funding, funding
from .hindsight import review
from .optimizer import SolveError
from .protection import protect
from .research import CHECK_FILE, FILES, ROOT, report
from .schema import ProtectionRequest, RepairRequest, Request, WindowRequest
from .simulation import compare, repair
from .window import inspect_window

app = FastAPI(title="QuarterPlan", version=__version__, redoc_url=None)
slots = BoundedSemaphore(2)
public = Path(__file__).resolve().parents[1] / "web" / "dist"


@app.middleware("http")
async def limits(request: HTTPRequest, call_next):
    if request.method == "POST":
        size = request.headers.get("content-length", "")
        if not size.isdigit() or len(size) > 8 or int(size) > 65536:
            return JSONResponse({"detail": "方案需为 64 KB 以内的 JSON"}, status_code=413)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
async def invalid(_: HTTPRequest, exc: RequestValidationError):
    err = exc.errors()[0]
    field = ".".join(str(k) for k in err["loc"][1:])
    text = err["msg"].removeprefix("Value error, ")
    return JSONResponse({"detail": f"{field}：{text}" if field else text}, status_code=422)


@app.get("/api/health")
def health():
    return {"version": __version__, "status": "ok"}


@app.get("/api/examples")
def examples():
    return {k: example(k) for k in EXAMPLES}


@app.get("/api/experiment")
def experiment():
    path = Path(__file__).resolve().parents[1] / "experiments" / "paired.csv"
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


@app.get("/api/raw-checks")
def integer_checks():
    return FileResponse(ROOT / CHECK_FILE, filename=CHECK_FILE, media_type="text/csv")


Study = Literal["orders", "model", "floors", "pilot", "windows", "stock"]


@app.get("/api/research-{study}")
def research(study: Study):
    return JSONResponse(report(study))


@app.get("/api/raw-{study}")
def observations(study: Study):
    return FileResponse(ROOT / FILES[study], filename=FILES[study], media_type="text/csv")


@lru_cache(maxsize=len(EXAMPLES))
def public_case(key: str):
    return compare(Request(scenario=example(key)))


@contextmanager
def solver_slot():
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "求解任务较多，请稍后再试")
    try:
        yield
    except SolveError as exc:
        raise HTTPException(503, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    finally:
        slots.release()


@app.post("/api/solve")
def solve(req: Request, refresh: bool = False):
    with solver_slot():
        for key in EXAMPLES:
            if not refresh and req == Request(scenario=example(key)):
                return public_case(key)
        return compare(req)


@app.post("/api/validate")
def validate(req: Request):
    return req


@app.post("/api/repair")
def diagnose(req: RepairRequest):
    with solver_slot():
        return repair(req)


@app.post("/api/protect")
def protection(req: ProtectionRequest):
    with solver_slot():
        return protect(req)


@app.post("/api/review")
def hindsight(req: Request):
    with solver_slot():
        return review(req)


@app.post("/api/window")
def window(req: WindowRequest):
    with solver_slot():
        return inspect_window(req)


@app.post("/api/funding")
def finance(req: Funding):
    with solver_slot():
        return funding(req)


if public.is_dir():
    app.mount("/", StaticFiles(directory=public, html=True), name="app")
