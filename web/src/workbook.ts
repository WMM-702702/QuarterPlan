import type { Sheet } from "read-excel-file/browser";
import type { Plan, Product, Scenario } from "./domain";

const templateError = "请使用六季工厂练习表，并保留原来的工作表、表头和行列位置。";
const cell = (sheet: Sheet, r: number, c: number) =>
  sheet.sheet + "！" + String.fromCharCode(65 + c) + r;
function label(sheet: Sheet, r: number, c: number) {
  const value = sheet.data[r - 1]?.[c];
  if (typeof value !== "string" || !value.trim() || value.length > 32)
    throw Error(cell(sheet, r, c) + " 缺少有效名称，请在 Excel 中重新计算并保存。");
  return value.trim();
}
function qty(sheet: Sheet, r: number, c: number, max = 100_000_000, min = 0) {
  const raw = sheet.data[r - 1]?.[c];
  const value = typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : raw;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
    throw Error(cell(sheet, r, c) + " 需要填写 " + min + " 到 " + max + " 之间的整数。");
  return value;
}
function heading(sheet: Sheet, row: number, expected: string[]) {
  if (expected.some((name, i) => sheet.data[row - 1]?.[i + 1] !== name)) throw Error(templateError);
}

// Only the two input areas are authoritative. Excel's formula results are not the ledger.
export function decodeWorkbook(sheets: Sheet[]): Plan {
  const plan = sheets.find((s) => s.sheet === "我的方案"),
    basis = sheets.find((s) => s.sheet === "工厂条件");
  if (!plan || !basis) throw Error(templateError);
  heading(plan, 9, ["季度", "产品", "生产量", "现款上限", "赊销上限"]);
  heading(basis, 9, [
    "产品",
    "单位成本",
    "单件工时",
    "开工费",
    "每件仓储费",
    "现款单价",
    "赊销单价",
    "期初库存",
  ]);
  heading(basis, 16, [
    "季度",
    "可用工时",
    "固定支出",
    "到期还本",
    "Lite 现款",
    "Lite 赊销",
    "Air 现款",
    "Air 赊销",
    "Pro 现款",
    "Pro 赊销",
  ]);
  ["期初现金", "上季待收货款", "生产后至少保留", "季末至少保留"].forEach((k, i) =>
    heading(basis, 26 + i, [k]),
  );
  const products: Product[] = [10, 11, 12].map((r) => ({
    name: label(basis, r, 1),
    cost: qty(basis, r, 2, 100_000, 1),
    hours: qty(basis, r, 3, 1000, 1),
    setup: qty(basis, r, 4),
    holding: qty(basis, r, 5),
    stock: qty(basis, r, 8, 100_000),
    spot_price: qty(basis, r, 6, 1_000_000, 1),
    credit_price: qty(basis, r, 7, 1_000_000, 1),
  }));
  if (new Set(products.map((p) => p.name)).size !== 3) throw Error("工厂条件中有重复的产品名称。");
  const periods = Array.from({ length: 6 }, (_, i) => {
    const r = i + 17;
    if (label(basis, r, 1) !== "Q" + (i + 1))
      throw Error(cell(basis, r, 1) + " 应为 Q" + (i + 1) + "。");
    return {
      capacity: qty(basis, r, 2, 1_000_000),
      overhead: qty(basis, r, 3),
      debt: qty(basis, r, 4),
      demands: products.map((_, j) => ({
        spot: qty(basis, r, 5 + j * 2, 100_000),
        credit: qty(basis, r, 6 + j * 2, 100_000),
      })),
    };
  });
  const scenario: Scenario = {
    name: "智能手环工厂",
    cash: qty(basis, 26, 2),
    reserve: qty(basis, 29, 2),
    production_floor: qty(basis, 28, 2),
    receivable: qty(basis, 27, 2),
    products,
    periods,
  };
  const manual = periods.map((_, i) =>
    products.map((p, j) => {
      const r = 10 + i * 3 + j;
      if (label(plan, r, 1) !== "Q" + (i + 1) || label(plan, r, 2) !== p.name)
        throw Error("我的方案第 " + r + " 行与工厂条件不一致，请检查产品和季度并重新计算。");
      return {
        make: qty(plan, r, 3, 1_000_000),
        spot: qty(plan, r, 4, 100_000),
        credit: qty(plan, r, 5, 100_000),
      };
    }),
  );
  return { scenario, manual, horizon: 3, guard: 80 };
}

export function sameConditions(a: Scenario, b: Scenario) {
  return (
    a.cash === b.cash &&
    a.receivable === b.receivable &&
    a.reserve === b.reserve &&
    a.production_floor === b.production_floor &&
    a.products.length === b.products.length &&
    a.periods.length === b.periods.length &&
    a.products.every((p, i) =>
      (Object.keys(p) as (keyof Product)[]).every((k) => p[k] === b.products[i][k]),
    ) &&
    a.periods.every((p, i) => {
      const t = b.periods[i];
      return (
        p.capacity === t.capacity &&
        p.overhead === t.overhead &&
        p.debt === t.debt &&
        p.demands.every((d, j) => d.spot === t.demands[j].spot && d.credit === t.demands[j].credit)
      );
    })
  );
}
