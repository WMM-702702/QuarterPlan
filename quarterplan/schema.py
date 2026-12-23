"""Units are whole CNY, units of product and machine-hours throughout."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Money = Annotated[int, Field(ge=0, le=100_000_000)]
MAX_ORDERS = 100_000
Quantity = Annotated[int, Field(ge=0, le=MAX_ORDERS)]
Name = Annotated[str, Field(min_length=1, max_length=32)]
Policy = Literal["greedy", "single", "rolling", "guarded", "protected", "manual"]


class Inputs(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)


class Product(Inputs):
    name: Name
    cost: int = Field(ge=1, le=100_000)
    hours: int = Field(ge=1, le=1000)
    setup: Money = 0
    holding: Money = 0
    stock: Quantity = 0
    spot_price: int = Field(ge=1, le=1_000_000)
    credit_price: int = Field(ge=1, le=1_000_000)


class Demand(Inputs):
    spot: Quantity
    credit: Quantity


class Period(Inputs):
    capacity: int = Field(ge=0, le=1_000_000)
    overhead: Money = 0
    debt: Money = 0
    demands: list[Demand] = Field(min_length=1, max_length=4)


class Scenario(Inputs):
    name: Name
    cash: Money
    reserve: Money = 0
    production_floor: Money = 0
    receivable: Money = 0
    products: list[Product] = Field(min_length=1, max_length=4)
    periods: list[Period] = Field(min_length=1, max_length=8)

    @model_validator(mode="after")
    def check_products(self):
        if len({p.name for p in self.products}) != len(self.products):
            raise ValueError("产品名称不能重复")
        if any(len(t.demands) != len(self.products) for t in self.periods):
            raise ValueError("每个季度都需要填写所有产品的两类预计订单")
        return self


class Action(Inputs):
    make: int = Field(ge=0, le=1_000_000)
    spot: Quantity
    credit: Quantity


class Shock(Inputs):
    spot: int = Field(default=100, ge=0, le=200)
    credit: int = Field(default=100, ge=0, le=200)


class Request(Inputs):
    scenario: Scenario
    horizon: int = Field(default=3, ge=1, le=8)
    guard: int = Field(default=80, ge=10, le=100)
    include_protected: bool = False
    shocks: list[Shock] | None = Field(default=None, max_length=8)
    manual: list[list[Action]] | None = Field(default=None, max_length=8)

    @model_validator(mode="after")
    def check_windows(self):
        count = len(self.scenario.periods)
        if self.shocks is not None and len(self.shocks) != count:
            raise ValueError("每个季度需要一组订单兑现比例")
        if self.manual is not None and (
            len(self.manual) != count
            or any(len(row) != len(self.scenario.products) for row in self.manual)
        ):
            raise ValueError("自定方案必须覆盖全部季度与产品")
        return self


class RepairRequest(Inputs):
    plan: Request
    quarter: int = Field(ge=1, le=8)
    policy: Literal["manual", "greedy"]
    lock_production: bool = True


class History(Inputs):
    actions: list[Action] = Field(min_length=1, max_length=4)
    actual: Shock


class PlanningRequest(Inputs):
    scenario: Scenario
    history: list[History] = Field(default_factory=list, max_length=7)
    horizon: int = Field(default=3, ge=1, le=8)

    @model_validator(mode="after")
    def check_start(self):
        if len(self.history) >= len(self.scenario.periods):
            raise ValueError("没有可供规划的后续季度")
        return self


class ProtectionRequest(PlanningRequest):
    floor: int = Field(default=80, ge=0, le=100)


class WindowRequest(PlanningRequest):
    policy: Literal["single", "rolling", "guarded", "protected"] = "rolling"
    guard: int = Field(default=80, ge=10, le=100)
