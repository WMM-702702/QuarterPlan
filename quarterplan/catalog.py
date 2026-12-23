from pathlib import Path

from .schema import Scenario

EXAMPLES = ("factory", "peak", "repayment")


def example(key: str) -> Scenario:
    if key not in EXAMPLES:
        raise ValueError("未知训练案例")
    return Scenario.model_validate_json(
        (Path(__file__).parent / "examples" / f"{key}.json").read_bytes()
    )
