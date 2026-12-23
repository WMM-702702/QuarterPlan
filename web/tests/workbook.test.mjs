import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import readExcelFile from "read-excel-file/web-worker";
import { decodeWorkbook, sameConditions } from "../src/workbook.ts";
import { validateSchedule } from "../src/planTable.ts";

const bytes = await readFile(new URL("../public/QuarterPlan-factory.xlsx", import.meta.url));
const sheets = await readExcelFile(new Uint8Array(bytes).buffer);
const factory = JSON.parse(
  await readFile(new URL("../../quarterplan/examples/factory.json", import.meta.url), "utf-8"),
);
factory.production_floor ??= 0;
const edit = (sheet, row, col, value) => {
  const changed = structuredClone(sheets);
  changed.find((w) => w.sheet === sheet).data[row - 1][col.charCodeAt(0) - 65] = value;
  return changed;
};

test("shipped workbook has the same starting conditions as the built-in factory", () => {
  const plan = decodeWorkbook(sheets);
  assert.deepEqual(plan.scenario, factory);
  assert.ok(sameConditions(factory, plan.scenario));
  assert.equal(plan.manual.flat().length, 18);
  assert.deepEqual(plan.manual[1][1], { make: 160, spot: 26, credit: 134 });
  validateSchedule(plan, plan.manual);
});

test("workbook reads actual decisions, not stale calculated profit or cash cells", () => {
  assert.deepEqual(decodeWorkbook(edit("我的方案", 5, "E", 1)), decodeWorkbook(sheets));
  assert.deepEqual(decodeWorkbook(edit("逐季结算", 11, "C", 1)), decodeWorkbook(sheets));
  const price = decodeWorkbook(edit("工厂条件", 11, "H", 335));
  assert.ok(!sameConditions(factory, price.scenario));
  assert.equal(price.scenario.products[1].credit_price, 335);
  const loan = decodeWorkbook(edit("工厂条件", 18, "E", 50000));
  assert.ok(!sameConditions(factory, loan.scenario));
  assert.equal(loan.scenario.periods[1].debt, 50000);
  const changed = decodeWorkbook(edit("工厂条件", 22, "K", 76));
  assert.ok(!sameConditions(factory, changed.scenario));
  assert.equal(changed.scenario.periods[5].demands[2].credit, 76);
});

test("blank, fractional, negative and misplaced values cannot silently become valid", () => {
  for (const x of [null, "", -1, 1.5, false, 100001, "1.0", "4+2"])
    assert.throws(() => decodeWorkbook(edit("我的方案", 14, "E", x)), /E14/);
  assert.throws(() => decodeWorkbook(edit("我的方案", 14, "C", "轻享手环 Lite")), /14 行/);
  assert.throws(() => decodeWorkbook(edit("工厂条件", 26, "C", null)), /C26/);
  assert.throws(() => decodeWorkbook(edit("工厂条件", 10, "C", 0)), /C10/);
  assert.throws(() => decodeWorkbook(edit("我的方案", 9, "F", "赊销单价")), /表头/);
  assert.throws(() => decodeWorkbook(edit("工厂条件", 12, "B", "运动手环 Air")), /重复/);
  assert.throws(() => decodeWorkbook(sheets.slice(0, 1)), /工作表/);
});

test("a valid workbook grid still has to fit current stock and factory hours", () => {
  const missing = decodeWorkbook(edit("我的方案", 10, "D", 0));
  assert.throws(() => validateSchedule(missing, missing.manual), /库存/);
  const hours = decodeWorkbook(edit("工厂条件", 17, "C", 100));
  assert.throws(() => validateSchedule(hours, hours.manual), /产能/);
});
