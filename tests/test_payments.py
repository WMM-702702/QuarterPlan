import json
from itertools import accumulate

import pytest

from experiments.payments import DATA, paths, payment_table
from quarterplan.catalog import example


def test_published_rows_balance_at_the_worst_payment():
    published = json.loads(DATA.read_bytes())
    expected = set()
    for key, ref, level, method, record in paths():
        scenario = example(key)
        tag = f"{record['id']}/{method}/{ref}/{level}"
        expected.add(tag)
        table = published[tag]
        first, second = table["amounts"]
        assert 1 <= table["q"] <= len(record["spot"])
        assert len(first) == len(second)
        minimum = {1: 0, 3: scenario.production_floor, 6: scenario.reserve}[len(first)]
        assert table["minimum"] == minimum
        for amounts, side in ((first, "reference"), (second, "selected")):
            assert max(0, minimum - sum(amounts)) == record[side]["gap"], tag
    assert expected == published.keys()
    assert len(expected) == 45


def _one_period(production):
    amounts = [400, 300, -production, 1200, -50, -25]
    events = [
        {"amount": change, "balance": balance}
        for change, balance in zip(amounts, accumulate(amounts), strict=True)
    ]
    gap = max(0, 100 - events[2]["balance"])
    return {"summary": {"gap": gap}, "periods": [{"gap": gap, "events": events}]}


@pytest.mark.parametrize("costs", [(600, 650), (650, 600)])
def test_later_receipts_cannot_pay_an_earlier_bill(costs):
    scenario = example("factory").model_copy(update={"production_floor": 100, "reserve": 500})
    plans = [_one_period(c) for c in costs]
    assert all(p["periods"][0]["events"][-1]["balance"] >= scenario.reserve for p in plans)
    assert payment_table(scenario, *plans) == {
        "q": 1,
        "minimum": 100,
        "amounts": [[400, 300, -c] for c in costs],
    }


@pytest.mark.parametrize("costs", [(590, 600), (650, 680)])
def test_only_a_change_in_ability_to_pay_can_be_a_case(costs):
    with pytest.raises(ValueError, match="Exactly one"):
        payment_table(example("factory"), *map(_one_period, costs))


def test_damaged_receipt_is_not_explained_as_a_policy_effect():
    scenario = example("factory").model_copy(update={"production_floor": 100, "reserve": 500})
    paid = _one_period(600)
    paid["periods"][0]["events"][1]["amount"] -= 1
    with pytest.raises(ArithmeticError, match="ledger"):
        payment_table(scenario, paid, _one_period(650))
