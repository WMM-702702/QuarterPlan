import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { manualConflict, parsePlanTable, tableText } from "../src/planTable.ts";

const bank = JSON.parse(readFileSync(new URL("../data/practice.json", import.meta.url), "utf-8"));
const cash = bank.cash[0];
const stock = bank.stock[0];
const line = bank.line[0];

test("a financial change preserves a schedule, incompatible dimensions or capacity do not", () => {
  const previous = { scenario: cash.scenario, manual: cash.points[7].actions };
  const next = structuredClone(previous);
  next.scenario.reserve = 2000;
  assert.equal(manualConflict(previous, next), "");
  next.scenario.periods[0].capacity = 98;
  assert.match(manualConflict(previous, next), /Q1 超出产能 2 小时/);
  next.scenario.products[0].name = "另一款";
  assert.match(manualConflict(previous, next), /产品名称/);
  next.scenario.periods.push(next.scenario.periods[0]);
  assert.match(manualConflict(previous, next), /季度数/);
});

test("every classroom decision survives an Excel round trip", () => {
  for (const cases of Object.values(bank))
    for (const c of cases)
      for (const point of c.points) {
        const text = tableText(c.scenario, point.actions);
        assert.deepEqual(parsePlanTable(text, c), point.actions);
      }
});
test("rows and labelled columns can be rearranged, with optional extra measures", () => {
  const t =
    "产品,季度,赊销上限,生产量,其余列,现款上限\n运动手环 Air,Q2,0,100,x,140\n运动手环 Air,Q1,0,100,y,60";
  assert.deepEqual(parsePlanTable(t, stock), stock.points[40].actions);
  assert.deepEqual(parsePlanTable("1\t轻享手环 Lite\t100\t27\t73", cash), cash.points[7].actions);
});
test("errors are specific, not silent zeros or inferred duplicates", () => {
  const rows = tableText(line.scenario, line.points[12].actions).split("\r\n");
  assert.throws(() => parsePlanTable(rows[1], line), /缺少 Q1 旗舰/);
  assert.throws(() => parsePlanTable([rows[1], rows[1]].join("\n"), line), /重复/);
  assert.throws(() => parsePlanTable("Q1\t轻享手环 Lite\t101\t28\t73", cash), /超出产能 1 小时/);
  assert.throws(() => parsePlanTable("Q1\t轻享手环 Lite\t98\t27\t73", cash), /库存 2 件/);
  assert.throws(() => parsePlanTable("Q1\t轻享手环 Lite\t0.5\t27\t73", cash), /整数/);
  assert.throws(() => parsePlanTable("Q1\t轻享手环 Lite\t\t27\t73", cash), /整数/);
  assert.throws(() => parsePlanTable("Q3\t轻享手环 Lite\t10\t0\t0", cash), /季度应在/);
  assert.throws(() => parsePlanTable("Q1\t不存在\t100\t0\t0", cash), /没有产品/);
});
test("quoted names and formula-like text remain literal", () => {
  const c = structuredClone(cash);
  c.scenario.products[0].name = '=新品,"绿"';
  const raw = tableText(c.scenario, c.points[0].actions);
  assert.ok(raw.includes("'=新品"));
  assert.deepEqual(parsePlanTable(raw, c), c.points[0].actions);
});
test("a previous demand miss leaves stock that can be delivered next quarter", () => {
  const text = "Q1\t运动手环 Air\t60\t60\t0\nQ2\t运动手环 Air\t100\t130\t0";
  assert.throws(() => parsePlanTable(text, stock), /库存 30 件/);
  const plan = {
    ...stock,
    shocks: [
      { spot: 50, credit: 100 },
      { spot: 100, credit: 100 },
    ],
  };
  assert.equal(parsePlanTable(text, plan)[1][0].spot, 130);
});
