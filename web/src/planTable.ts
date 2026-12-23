import { parse } from "csv-parse/browser/esm/sync";
import type { Action, Plan, Scenario } from "./domain";

const names = ["季度", "产品", "生产量", "现款上限", "赊销上限"];
function safeName(name: string) {
  const text = /^[=+@'-]/.test(name.trim()) ? "'" + name : name;
  return /[\r\n\t"]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}
export function tableText(s: Scenario, rows: Action[][]) {
  const lines = rows.flatMap((period, t) =>
    period.map(({ make, spot, credit }, i) =>
      ["Q" + (t + 1), safeName(s.products[i].name), make, spot, credit].join("\t"),
    ),
  );
  return [names.join("\t"), ...lines].join("\r\n");
}
function integer(v: string, field: string, max: number, where: string) {
  const value = v.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value) || Number(value.replaceAll(",", "")) > max)
    throw Error(where + "的" + field + "需填写 0 到 " + max.toLocaleString("zh-CN") + " 之间的整数");
  return Number(value.replaceAll(",", ""));
}
export function parsePlanTable(input: string, plan: Plan): Action[][] {
  if (input.length > 65536) throw Error("内容过长，请仅粘贴当前工厂的生产与接单表");
  const s = plan.scenario;
  let lines: string[][];
  try {
    lines = parse(input, {
      delimiter: input.includes("\t") ? "\t" : ",",
      bom: true,
      trim: true,
      skip_empty_lines: true,
      max_record_size: 4096,
    });
  } catch {
    throw Error("各行列数或引号不匹配，请从表格中选择一块完整区域");
  }
  if (!lines.length) throw Error("表格为空");
  const first = lines[0];
  const labels = first.map((x) => x.trim());
  const header = labels.includes("季度") || !/^Q?\d+$/i.test(labels[0]);
  const columns = header ? names.map((name) => labels.indexOf(name)) : [0, 1, 2, 3, 4];
  if (
    columns.includes(-1) ||
    (!header && first.length !== 5) ||
    (header && names.some((k) => labels.lastIndexOf(k) !== labels.indexOf(k)))
  )
    throw Error("需要五列：" + names.join("、") + "。可以保留表头或按此顺序只贴数据");
  const rows: Action[][] = s.periods.map(() => []);
  for (let j = header ? 1 : 0; j < lines.length; j++) {
    const [q, name, make, spot, credit] = columns.map((idx) => lines[j][idx].trim());
    const pos = "第 " + (j + 1) + " 行";
    const t = /^Q?[1-8]$/i.test(q) ? Number(q.replace(/^q/i, "")) - 1 : -1;
    if (t < 0 || t >= rows.length) throw Error(pos + "：季度应在 Q1 至 Q" + rows.length + " 之间");
    const i = s.products.findIndex(
      (p) => p.name === name || ("'" + p.name === name && /^[=+@'-]/.test(p.name)),
    );
    if (i < 0) throw Error(pos + "：当前场景没有产品「" + name + "」");
    const where = pos + " · Q" + (t + 1) + " " + s.products[i].name;
    if (rows[t][i]) throw Error(where + " 重复出现");
    rows[t][i] = {
      make: integer(make, names[2], 1000000, where),
      spot: integer(spot, names[3], 100000, where),
      credit: integer(credit, names[4], 100000, where),
    };
  }
  validateSchedule(plan, rows);
  return rows;
}

export function validateSchedule(plan: Plan, rows: Action[][]) {
  const s = plan.scenario;
  const stock = s.products.map((p) => p.stock);
  for (const [t, period] of s.periods.entries()) {
    let used = 0;
    for (const [i, p] of s.products.entries()) {
      const act = rows[t][i];
      const where = "Q" + (t + 1) + " " + p.name;
      if (!act) throw Error("缺少 " + where + " 的数据");
      used += act.make * p.hours;
      const difference = stock[i] + act.make - act.spot - act.credit;
      if (difference < 0) throw Error(where + " 承诺超过可交付库存 " + -difference + " 件");
      const d = period.demands[i],
        shock = plan.shocks?.[t];
      stock[i] +=
        act.make -
        Math.min(act.spot, Math.floor((d.spot * (shock?.spot ?? 100)) / 100)) -
        Math.min(act.credit, Math.floor((d.credit * (shock?.credit ?? 100)) / 100));
    }
    if (used > period.capacity)
      throw Error("Q" + (t + 1) + " 超出产能 " + (used - period.capacity) + " 小时");
  }
}

export function manualConflict(previous: Plan, next: Plan): string {
  const rows = previous.manual;
  if (!rows) return "";
  if (rows.length !== next.scenario.periods.length) return "季度数改变，原表不再覆盖全部季度。";
  const products = previous.scenario.products;
  if (
    products.length !== next.scenario.products.length ||
    products.some((v, i) => v.name !== next.scenario.products[i].name.trim())
  )
    return "产品名称、数量或顺序改变，无法按原表对应产品。";
  try {
    validateSchedule(next, rows);
  } catch (error) {
    return error instanceof Error ? error.message : "原表与新参数不兼容";
  }
  return "";
}
