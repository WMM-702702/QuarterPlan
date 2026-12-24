export type Product = {
  name: string;
  cost: number;
  hours: number;
  stock: number;
  setup: number;
  holding: number;
  spot_price: number;
  credit_price: number;
};
export type Demand = { spot: number; credit: number };
export type Action = Demand & { make: number };
export type Scenario = {
  name: string;
  cash: number;
  receivable: number;
  reserve: number;
  production_floor: number;
  products: Product[];
  periods: { capacity: number; overhead: number; debt: number; demands: Demand[] }[];
};
export type Plan = {
  scenario: Scenario;
  horizon: number;
  guard: number;
  include_protected?: boolean;
  shocks?: Demand[] | null;
  manual?: Action[][] | null;
};
export type Policy = "greedy" | "single" | "rolling" | "guarded" | "protected" | "manual";
export type Item = Action & {
  name: string;
  initial: number;
  spot_cap: number;
  credit_cap: number;
  available_spot: number;
  available_credit: number;
  stock: number;
  revenue: number;
  hours: number;
};
export type Row = {
  q: number;
  items: Item[];
  events: { label: string; amount: number; balance: number }[];
  revenue: number;
  profit: number;
  cash: number;
  due: number;
  low: number;
  production: number;
  setup: number;
  holding: number;
  writeoff: number;
  hours: number;
  capacity: number;
  gap: number;
  window: number;
  forecast_profit: number | null;
  required_cash: number | null;
  variables: number;
  constraints: number;
};
export type Summary = {
  profit: number;
  revenue: number;
  low: number;
  cash: number;
  due: number;
  gap: number;
  settled: number;
  produced: number;
  sold: number;
  available: number;
  stock: number;
  utilization: number | null;
  coverage: number | null;
  elapsed_ms: number;
};
export type Run = { policy: Policy; periods: Row[]; summary: Summary };
export type ReplayRecord = {
  id: string;
  study: "tutorial" | "orders" | "windows" | "floors";
  context?: string;
  results: Partial<Record<Policy, Pick<Summary, "profit" | "gap"> | null>>;
};
export const replayUrl = (sample: ReplayRecord) =>
  "#experiment/" + sample.study + "/" + (sample.context ?? sample.id);
export type Results = Record<Exclude<Policy, "manual" | "protected">, Run> & {
  manual?: Run;
  protected?: Run;
};
export type Page =
  | "overview"
  | "market"
  | "production"
  | "cash"
  | "compare"
  | "practice"
  | "funding"
  | "stress"
  | "protect"
  | "experiment"
  | "review"
  | "model";
export type Panel = "parameters" | "manual" | "detail" | "repair" | "about" | null;
export type Workspace = {
  origin: import("./transport").Origin;
  plan: Plan;
  results: Results;
  active: Policy;
  run: Run;
  baseline: Run;
  q: number;
  setQ: (n: number) => void;
  setActive: (n: Policy) => void;
  navigate: (n: Page) => void;
  open: (panel: Panel) => void;
  inspect: (p: number) => void;
  solve: (plan: Plan, policy?: Policy) => Promise<boolean>;
  busy: boolean;
};
export const policies: Record<Policy, string> = {
  rolling: "滚动优化",
  single: "单季优化",
  greedy: "收益优先",
  guarded: "保守滚动",
  protected: "现金保护",
  manual: "我的方案",
};
export const palette = ["#0BA884", "#507CEC", "#F4AE46", "#9A72DF"];
export const int = (v: number) => v.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
export const money = (v: number) => (v < 0 ? "−¥" : "¥") + int(Math.abs(v));
export const rate = (v: number | null, digits = 1) =>
  v == null ? "暂无" : (100 * v).toFixed(digits) + "%";
export const axis = (v: number) =>
  Math.abs(v) >= 10000 ? Number((v / 10000).toFixed(2)) + "万" : int(v);
export const plans = (r: Results): Run[] => [
  r.rolling,
  r.guarded,
  ...(r.protected ? [r.protected] : []),
  r.single,
  r.greedy,
  ...(r.manual ? [r.manual] : []),
];
export const toManual = (run: Run): Action[][] =>
  run.periods.map((q) => q.items.map((i) => ({ make: i.make, spot: i.spot_cap, credit: i.credit_cap })));
export function historyBefore(w: Workspace, q: number, run = w.run) {
  return toManual(run)
    .slice(0, q)
    .map((actions, i) => ({
      actions,
      actual: w.plan.shocks?.[i] ?? { spot: 100, credit: 100 },
    }));
}
export const brandIndex = (name: string, i: number) =>
  name.includes("Pro") ? 2 : name.includes("Air") ? 1 : name.includes("Lite") ? 0 : i;
export const gapText = (row: Row, s: Scenario) => {
  const first = row.events.find(
    (e, i) => e.balance < (i === 2 ? s.production_floor : i === 5 ? s.reserve : 0),
  );
  return first
    ? "Q" + row.q + " · " + first.label + "后，余额 " + money(first.balance)
    : "本季满足资金限制";
};
export function saveFile(name: string, content: string | Blob, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function exportCSV(run: Run) {
  const data: (number | string)[][] = [
    [
      "季度",
      "策略",
      "产品",
      "期初库存",
      "生产量",
      "现款上限",
      "赊销上限",
      "现款交货",
      "赊销交货",
      "期末库存",
      "使用工时",
      "产品收入",
      "季度总利润",
      "季度末现金",
      "季度资金缺口",
    ],
  ];
  run.periods.forEach((q) =>
    q.items.forEach((i, index) =>
      data.push([
        "Q" + q.q,
        policies[run.policy],
        i.name,
        i.initial,
        i.make,
        i.spot_cap,
        i.credit_cap,
        i.spot,
        i.credit,
        i.stock,
        i.hours,
        i.revenue,
        ...(index === 0 ? [q.profit, q.cash, q.gap] : ["", "", ""]),
      ]),
    ),
  );
  const escape = (v: string | number) =>
    typeof v === "number"
      ? v
      : '"' + (/^[=+@-]/.test(v.trim()) ? "'" : "") + v.replaceAll('"', '""') + '"';
  saveFile(
    "QuarterPlan-" + policies[run.policy] + ".csv",
    "\uFEFF" + data.map((r) => r.map(escape).join(",")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
export { request } from "./transport";
