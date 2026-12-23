import asyncio
import json

from httpx import ASGITransport, AsyncClient

from quarterplan.api import app
from quarterplan.browser import handle
from quarterplan.catalog import example


async def request(method, url, **kwargs):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return await client.request(method, url, **kwargs)


def post(data):
    return asyncio.run(request("POST", "/api/solve", json=data))


def test_funding_api():
    data = {
        "cash": 0,
        "reserve": 0,
        "limit": 10000,
        "net": [-9500, 0, 0, 10000, 0, 0],
        "due": [0] * 4,
    }
    r = asyncio.run(request("POST", "/api/funding", json=data))
    assert r.status_code == 200
    assert r.json()["loan"]["cost"] == 500
    assert r.json()["loan"]["gap"] == 0
    data["limit"] = 200001
    assert asyncio.run(request("POST", "/api/funding", json=data)).status_code == 422


def test_hindsight_accepts_only_observed_actions_and_preserves_all_inputs():
    plan = {"scenario": example("repayment").model_dump()}
    failed = asyncio.run(request("POST", "/api/review", json=plan))
    assert failed.status_code == 422
    plan["manual"] = [[{"make": 100, "spot": 20, "credit": 80}]]
    response = asyncio.run(request("POST", "/api/review", json=plan))
    assert response.status_code == 200
    report = response.json()
    assert report["total"] == report["gap"] == 1000
    assert report["steps"][0]["alternative"]["actions"][0][0]["spot"] == 27
    assert report == json.loads(handle("review", json.dumps(plan)))["result"]


def test_export_serves_same_lp_on_both_paths_without_future_orders():
    payload = {"scenario": example("repayment").model_dump(), "policy": "single"}
    response = asyncio.run(request("POST", "/api/window", json=payload))
    assert response.status_code == 200
    assert response.json() == json.loads(handle("window", json.dumps(payload)))["result"]
    assert response.json()["profit"] == 7190
    for extra in (
        {"shocks": [{"spot": 15, "credit": 20}]},
        {"policy": "manual"},
        {"policy": "greedy"},
    ):
        assert (
            asyncio.run(request("POST", "/api/window", json={**payload, **extra})).status_code
            == 422
        )


def test_solve_built_in_case():
    examples = asyncio.run(request("GET", "/api/examples")).json()
    response = post({"scenario": examples["repayment"]})
    assert response.status_code == 200
    assert response.json()["rolling"]["summary"]["profit"] == 7190
    assert response.headers["Cache-Control"] == "no-store"


def test_reject_bad_numbers_dimensions_and_manual_plan():
    s = asyncio.run(request("GET", "/api/examples")).json()["repayment"]
    for data in [
        {"scenario": s, "horizon": 0},
        {"scenario": s, "manual": []},
        {"scenario": {**s, "cash": -1}},
        {"scenario": {**s, "cash": 1.5}},
        {"scenario": s, "manual": [[{"make": 101, "spot": 0, "credit": 0}]]},
    ]:
        assert post(data).status_code == 422
    assert post({"x": "a" * 66000}).status_code == 413
