"""Narrow data-only boundary used by the browser Web Worker."""

import json

from pydantic import ValidationError

from .funding import Funding, funding
from .hindsight import review
from .optimizer import SolveError
from .protection import protect
from .schema import ProtectionRequest, RepairRequest, Request, WindowRequest
from .simulation import compare, repair
from .window import inspect_window


def handle(command: str, payload: str, progress=None) -> str:
    try:
        if len(payload.encode("utf-8")) > 65_536:
            raise ValueError("方案文件需小于 64 KB")
        if command == "funding":
            value = funding(Funding.model_validate_json(payload))
        elif command == "protect":
            value = protect(ProtectionRequest.model_validate_json(payload), budget=None)
        elif command == "review":
            value = review(Request.model_validate_json(payload), budget=None, progress=progress)
        elif command == "window":
            value = inspect_window(WindowRequest.model_validate_json(payload), budget=None)
        elif command == "repair":
            value = repair(RepairRequest.model_validate_json(payload))
        elif command == "validate":
            value = Request.model_validate_json(payload).model_dump()
        elif command == "solve":
            value = compare(
                Request.model_validate_json(payload), time_budget=None, progress=progress
            )
        else:
            raise ValueError("无法识别的计算请求")
        return json.dumps({"result": value}, ensure_ascii=False, allow_nan=False)
    except ValidationError as error:
        first = error.errors()[0]
        name = ".".join(str(key) for key in first["loc"])
        detail = first["msg"].removeprefix("Value error, ")
        return json.dumps({"error": f"{name}：{detail}" if name else detail}, ensure_ascii=False)
    except (ValueError, SolveError) as error:
        return json.dumps({"error": str(error)}, ensure_ascii=False)
