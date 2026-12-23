import json
from itertools import product

import pytest
from pydantic import ValidationError

from experiments.funding import CASES, OUTPUT, examples
from quarterplan.browser import handle
from quarterplan.funding import Funding, funding


def test_instant_funding_examples():
    records = examples()
    assert json.loads(OUTPUT.read_text(encoding="utf-8")) == records
    first, second, third = [r["plans"] for r in records]
    assert [first[m]["gap"] for m in first] == [57000, 19000, 0, 0]
    assert first["discount"]["cost"] == 3720
    assert first["both"]["cost"] == 2600
    assert first["both"]["rows"][0]["closing"] == 5400
    assert first["both"]["rows"][1]["collected"] == 0
    assert first["both"]["rows"][3]["principal"] == 40000
    assert second["both"]["rows"][3]["bills"] == [{"due": 5, "face": 19000, "fee": 570}]
    assert third["both"]["gap"] == 7060
    assert third["both"]["closing"] == -4060  # No invisible cash injection.
    assert json.loads(handle("funding", CASES[0][2].model_dump_json()))["result"] == first


@pytest.mark.parametrize(
    "field, value",
    [("cash", True), ("limit", 200001), ("net", [1] * 5), ("due", [-1] * 4), ("reserve", 1.5)],
)
def test_funding_validation(field, value):
    with pytest.raises(ValidationError):
        Funding.model_validate({**CASES[0][2].model_dump(), field: value})


@pytest.mark.parametrize("distance,fee", [(1, 30), (2, 60), (3, 80), (4, 100)])
def test_rates_and_partial_bills(distance, fee):
    due = [0] * 4
    due[distance - 1] = 1555
    plan = funding(Funding(cash=0, reserve=0, limit=999, net=[-900, 0, 0, 0, 0, 0], due=due))[
        "both"
    ]
    assert plan["gap"] == 0
    assert plan["cost"] == fee
    assert plan["rows"][distance]["collected"] == 555
    assert plan["closing"] == 655 - fee


@pytest.mark.parametrize(
    "cash, net",
    [
        (800, [-2600, 0, -1400, 700, 1000, 0]),
        (1500, [-500, -1950, -1100, 2100, -2000, -500]),
        (100, [100, -1300, -1900, 500, 500, 1000]),
        (9000, [0] * 6),
    ],
)
def test_against_enumeration(cash, net):
    # At most two loans; three individual 1,000-yuan bills due Q2, Q3 and Q5.
    case = Funding(cash=cash, reserve=300, limit=2500, net=net, due=[1000, 1000, 0, 1000])
    for mode, plan in funding(case).items():
        best = (10**9, 10**9)
        loans = range(4) if mode in ("loan", "both") else [0]
        bills = [range(1, d + 1) if mode in ("discount", "both") else [d] for d in (2, 3, 5)]
        for a, b, *dates in product(loans, loans, *bills):
            flow, cost = net.copy(), 0
            for q in (a, b):
                if q:
                    flow[q - 1] += 950
                    flow[q + 2] -= 1000
                    cost += 50
            for due, q in zip((2, 3, 5), dates):
                fee = [0, 30, 60, 80, 100][due - q]
                flow[q - 1] += 1000 - fee
                cost += fee
            worst = min(cash + sum(flow[:q]) for q in range(1, 7))
            best = min(best, (max(0, 300 - worst), cost))
        assert (plan["gap"], plan["cost"]) == best
        assert plan["closing"] == cash + sum(net) + 3000 - plan["cost"]
