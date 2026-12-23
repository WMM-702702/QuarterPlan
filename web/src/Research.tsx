import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3,
  Boxes,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Play,
  Search,
  Timer,
  SlidersHorizontal,
} from "lucide-react";
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from "recharts";
import {
  int,
  money,
  policies,
  rate,
  request,
  saveFile,
  type Plan,
  type ReplayRecord,
  type Scenario,
} from "./domain";
import { Segment, Tip, useRoute } from "./ui";
import { inBrowser } from "./transport";
import { WindowStudy, type WindowGroup } from "./WindowStudy";
import { StockStudy, type StockGroup } from "./StockStudy";
import cashTables from "../data/payments.json";
import "./research.css";

export type ResearchProps = {
  scenarios: Record<string, Scenario>;
  busy: boolean;
  replay: (p: Plan, record: ReplayRecord) => void;
};
type Study = "orders" | "floors" | "model" | "pilot" | "tutorial" | "windows" | "stock";
const tabs = [
  { id: "orders", name: "订单波动", icon: BarChart3 },
  { id: "windows", name: "规划几季", icon: CalendarRange },
  { id: "stock", name: "备货价值", icon: Boxes },
  { id: "floors", name: "订单下限", icon: SlidersHorizontal },
  { id: "model", name: "模型效率", icon: Timer },
  { id: "tutorial", name: "逐组复算", icon: Search },
];
const methods = ["rolling", "protected", "guarded", "single", "greedy"] as const;
type Method = (typeof methods)[number];
type Control = Exclude<Method, "greedy">;
export type PairStats = { count: number; median: number | null; wins: number; ties: number };
type PathRecord = {
  id: string;
  seed: number;
  spot: number[];
  credit: number[];
  results: Record<Method, { profit: number; gap: number } | null>;
};
type OrderGroup = {
  case: "factory" | "peak";
  regime: "regular" | "slump";
  paths: PathRecord[];
  stats: Record<Method, { gaps: number; unproven: number; relative: Record<Control, PairStats> }>;
};
type ModelStats = { seconds: number | null; solved: number; upper: number; median_nodes: number | null };
type Limit = {
  seconds: number;
  optimal: boolean;
  upper: number;
  value: number | null;
  bound: number | null;
  nodes: number;
};
type Challenge = {
  status: "excluded" | "undecided" | "better_feasible" | "better_optimal";
  target: number;
  value: number | null;
};
type ModelPair = {
  id: string;
  seed: number;
  reduction: number;
  base: Limit;
  prefix: Limit;
  conflict: boolean;
  comparable: boolean;
  witness?: string;
  check?: Challenge;
};
type ModelGroup = {
  sku: number;
  periods: number;
  budget: number;
  version: string;
  tolerance: number;
  both: number;
  reduction: number;
  faster: number;
  fewer_nodes: number;
  slower_with_fewer: number;
  base: ModelStats;
  prefix: ModelStats;
  verifier: { version: string; seconds: number } | null;
  checks: { excluded: number; undecided: number; better: string[] } | null;
  pairs: ModelPair[];
};

function ResearchData<T>({ name, children }: { name: Study; children: (data: T[]) => ReactNode }) {
  const [data, set] = useState<T[]>();
  const [error, fail] = useState(false);
  const [version, retry] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    fail(false);
    request<T[]>("research-" + name, undefined, ctl.signal)
      .then((result) => {
        if (!result.length) throw new Error();
        set(result);
      })
      .catch(() => {
        if (!ctl.signal.aborted) fail(true);
      });
    return () => ctl.abort();
  }, [name, version]);
  if (error)
    return (
      <div className="notice alert">
        暂时无法载入实验记录。
        <button className="link" onClick={() => retry(version + 1)}>
          重试
        </button>
      </div>
    );
  if (!data)
    return (
      <div className="notice" role="status">
        正在读取实验记录…
      </div>
    );
  return children(data);
}
export function StudyTabs({ children, ...props }: ResearchProps & { children: ReactNode }) {
  const [, part, detail] = useRoute();
  const batch = detail === "pilot" ? "pilot" : "model";
  const id =
    part === "model" ||
    part === "tutorial" ||
    part === "floors" ||
    part === "windows" ||
    part === "stock"
      ? part
      : "orders";
  return (
    <>
      <div className="lesson-nav research-nav" role="group" aria-label="选择实验">
        {tabs.map(({ id: name, name: label, icon: Icon }) => (
          <button
            key={name}
            aria-pressed={id === name}
            onClick={() => {
              location.hash = "#experiment/" + name;
            }}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>
      {id === "tutorial" ? (
        children
      ) : id === "orders" ? (
        <ResearchData<OrderGroup> key={id} name={id}>
          {(groups) => <Orders groups={groups} {...props} />}
        </ResearchData>
      ) : id === "stock" ? (
        <ResearchData<StockGroup> key={id} name={id}>
          {(groups) => <StockStudy groups={groups} download={<Raw name="stock" label="原始计划" />} />}
        </ResearchData>
      ) : id === "windows" ? (
        <ResearchData<WindowGroup> key={id} name={id}>
          {(groups) => (
            <WindowStudy
              groups={groups}
              {...props}
              formatDelta={delta}
              download={<Raw name="windows" label="分期数据" />}
              baseDownload={<Raw name="orders" label="原始订单" />}
            />
          )}
        </ResearchData>
      ) : id === "floors" ? (
        <ResearchData<FloorGroup> key={id} name={id}>
          {(groups) => <FloorStudy groups={groups} {...props} />}
        </ResearchData>
      ) : (
        <ResearchData<ModelGroup> key={batch} name={batch}>
          {(groups) => <Models groups={groups} batch={batch} />}
        </ResearchData>
      )}
    </>
  );
}
function Raw({
  name,
  label = "原始数据",
}: {
  name: Exclude<Study, "tutorial"> | "checks";
  label?: string;
}) {
  const file = {
    orders: "holdout.csv",
    floors: "sensitivity.csv",
    model: "formulation.csv",
    pilot: "numerical-pilot.csv",
    windows: "lookahead.csv",
    checks: "integer-checks.csv",
    stock: "stock.csv",
  }[name];
  return (
    <a
      className="btn compact study-download"
      download={file}
      href={inBrowser ? "./" + file : "/api/raw-" + name}
      title={"下载 " + file}
    >
      <Download size={15} />
      <span>{label}</span>
    </a>
  );
}
const delta = (v: number | null) =>
  v == null
    ? "无共同样本"
    : (v > 0 ? "+" : v < 0 ? "−" : "") +
      "¥" +
      Math.abs(v).toLocaleString("zh-CN", { maximumFractionDigits: 1 });
function Orders({ groups, scenarios, replay, busy }: { groups: OrderGroup[] } & ResearchProps) {
  const [, , sample] = useRoute();
  const first = groups.find((g) => g.paths.some((path) => path.id === sample));
  const [plant, choose] = useState<string>(first?.case ?? "factory");
  const [regime, select] = useState<string>(first?.regime ?? "regular");
  const [control, against] = useState<Control>("guarded");
  const group = groups.find((g) => g.case === plant && g.regime === regime) ?? groups[0];
  const { paths, stats } = group;
  const n = paths.length;
  const c = stats.protected.relative.guarded;
  const risk = stats.protected.gaps - stats.guarded.gaps;
  return (
    <>
      <section className="panel research-panel">
        <div className="panel-head">
          <h2>订单变化与资金缺口</h2>
          <Raw name="orders" />
        </div>
        <div className="study-settings">
          <Segment
            title="工厂案例"
            options={[
              ["factory", "六季度工厂"],
              ["peak", "四季度工厂"],
            ]}
            value={plant}
            onChange={choose}
          />
          <Segment
            title="需求变化"
            options={[
              ["regular", "日常波动"],
              ["slump", "连续两季下滑"],
            ]}
            value={regime}
            onChange={select}
          />
          <label>
            参照{" "}
            <select
              value={control}
              aria-label="参照策略"
              onChange={(e) => against(e.target.value as Control)}
            >
              {methods
                .filter((k) => k !== "greedy")
                .map((k) => (
                  <option key={k} value={k}>
                    {policies[k]}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <p className="note inset">
          {scenarios[group.case].name} · {int(n)} 组独立模拟。
          {regime === "regular"
            ? "各季订单在预测的 85% 至 115% 之间波动。"
            : "随机连续两季降至预测的 60% 至 80%，其余季度为 85% 至 115%。"}
          现款和赊销分别抽取，同一组订单交给五种方法。前瞻 3 季，保守估计为 80%。
        </p>
        <div className="table-wrap">
          <table className="risk-table">
            <thead>
              <tr>
                <th>决策方法</th>
                <th>
                  出现资金缺口 <Tip text="任一季度低于规定余额就记一次，每条订单序列最多计一次。" />
                </th>
                <th>未算完</th>
                <th>双方可行</th>
                <th>
                  利润差中位数{" "}
                  <Tip text="在两种方法都能执行的订单中，逐组减去参照策略的利润，再将差额排序，取中间的值。" />
                </th>
                <th>胜 / 平 / 负</th>
              </tr>
            </thead>
            <tbody>
              {methods.map((k) => {
                const r = stats[k],
                  d = r.relative[control],
                  a = k === control;
                return (
                  <tr key={k} className={a ? "chosen" : ""}>
                    <td>
                      <strong>{policies[k]}</strong>
                      {a && <span className="study-ref">参照</span>}
                    </td>
                    <td>
                      <div className="risk-ratio">
                        <div className="usage">
                          <i
                            style={{
                              width: rate(r.gaps / n),
                              background: r.gaps ? "#da8c48" : "#048570",
                            }}
                          />
                        </div>
                        <span>
                          {int(r.gaps)} / {int(n)}
                        </span>
                      </div>
                    </td>
                    <td>{r.unproven}</td>
                    <td>{int(d.count)}</td>
                    <td
                      className={
                        a
                          ? ""
                          : (d.median ?? 0) > 0
                            ? "positive strong"
                            : (d.median ?? 0) < 0
                              ? "negative"
                              : ""
                      }
                    >
                      {a ? "基准" : delta(d.median)}
                    </td>
                    <td>
                      {a || d.count === 0
                        ? "—"
                        : d.wins + " / " + d.ties + " / " + (d.count - d.wins - d.ties)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>只在双方都满足资金限制的订单中比较利润。每行样本数不同，不能跨行直接排名。</span>
        </div>
      </section>
      <section className="research-finding">
        <div>
          <h2>现金保护与保守滚动</h2>
          <p>一个保留原预测并检查低订单下的现金，另一个直接调低生产和接单目标。</p>
        </div>
        <div>
          <span>出现资金缺口的次数</span>
          <b>
            {risk === 0
              ? "相同 · " + stats.protected.gaps + " 次"
              : (risk > 0 ? "多 " : "少 ") + Math.abs(risk) + " 次"}
          </b>
        </div>
        <div>
          <span>现金保护的利润差 · {c.count} 组</span>
          <b>{delta(c.median)}</b>
        </div>
      </section>
      <PathViewer
        key={plant + regime}
        paths={paths}
        scenario={scenarios[group.case]}
        busy={busy}
        replay={replay}
        initial={sample}
      />
    </>
  );
}

function PathViewer({
  paths,
  scenario,
  busy,
  replay,
  initial,
}: { paths: PathRecord[]; scenario: Scenario; initial?: string } & Pick<
  ResearchProps,
  "busy" | "replay"
>) {
  const [index, set] = useState(() =>
    Math.max(
      0,
      paths.findIndex((x) => x.id === initial),
    ),
  );
  const [entry, edit] = useState<string>();
  useEffect(() => {
    if (initial && paths.some((r) => r.id === initial)) {
      document.getElementById("source-path")?.scrollIntoView({ block: "center" });
    }
  }, [initial, paths]);
  const choose = (i: number) => {
    const idx = Math.min(paths.length - 1, Math.max(0, Math.trunc(i)));
    set(idx);
    edit(undefined);
    history.replaceState(null, "", "#experiment/orders/" + paths[idx].id);
  };
  const row = paths[index];
  const show = () =>
    replay(
      {
        scenario,
        horizon: 3,
        guard: 80,
        include_protected: true,
        shocks: row.spot.map((spot, i) => ({ spot, credit: row.credit[i] })),
      },
      { id: row.id, study: "orders", results: row.results },
    );
  const contrast = paths.findIndex((x) => {
    const a = x.results.protected,
      b = x.results.guarded;
    return a && b && !!a.gap !== !!b.gap;
  });
  return (
    <section id="source-path" className="panel research-panel replay-panel">
      <div className="panel-head">
        <h2>逐次复算</h2>
        <div className="study-index">
          <button
            aria-label="上一组"
            title="上一组"
            className="icon"
            disabled={!index}
            onClick={() => choose(index - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <input
            aria-label="样本序号"
            type="number"
            min={1}
            max={paths.length}
            value={entry ?? index + 1}
            onChange={(e) => edit(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={() => choose(entry ? Number(entry) - 1 : index)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <span>/ {paths.length}</span>
          <button
            aria-label="下一组"
            title="下一组"
            className="icon"
            disabled={index === paths.length - 1}
            onClick={() => choose(index + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="path-heading">
        <strong>{row.id}</strong>
        <span>随机种子 {row.seed}</span>
        {contrast !== -1 && (
          <button className="link" onClick={() => choose(contrast)}>
            首组缺口结论不同的订单
          </button>
        )}
      </div>
      <div className="table-wrap">
        <table className="path-lines">
          <thead>
            <tr>
              <th>订单兑现比例</th>
              {row.spot.map((_, i) => (
                <th key={i}>Q{i + 1}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[row.spot, row.credit].map((series, i) => (
              <tr key={i}>
                <td>{i ? "赊销" : "现款"}</td>
                {series.map((pct, j) => (
                  <td key={j} className={pct < 80 ? "negative strong" : ""}>
                    {pct}%
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="path-outcomes">
        {methods.map((k) => {
          const r = row.results[k];
          return (
            <div key={k}>
              <span>{policies[k]}</span>
              <strong className={r?.gap ? "negative" : ""}>
                {!r ? "未完成" : r.gap ? "缺 " + money(r.gap) : money(r.profit)}
              </strong>
            </div>
          );
        })}
      </div>
      <div className="panel-foot">
        <span>
          有缺口时显示所缺金额，其余显示实际利润。季末至少保留 {money(scenario.reserve)}
          。相同利润可能对应不同计划，复算结果可能随求解器版本变化。
        </span>
        <button className="btn primary compact" disabled={busy} onClick={show}>
          <Play size={14} />
          {busy ? "计算中" : "复算 " + row.id}
        </button>
      </div>
    </section>
  );
}

type FloorStats = { gaps: number; unproven: number; paired: PairStats; common: PairStats };
type FloorMethod = "guarded" | "protected";
type FundingSplit = {
  both: number;
  only: number;
  other: number;
  neither: number;
  example: null | {
    id: string;
    spot: number[];
    credit: number[];
    selected: { profit: number; gap: number };
    reference: { profit: number; gap: number };
  };
};
type FloorGroup = Pick<OrderGroup, "case" | "regime"> & {
  count: number;
  common: number;
  points: {
    floor: number;
    guarded: FloorStats;
    protected: FloorStats;
    reference: number;
    funding: Record<FloorMethod, FundingSplit>;
  }[];
};
const floorMethods = ["guarded", "protected"] as const;
function PaymentDifference({ name, from, to }: { name: string; from: number; to: number }) {
  const saved: Record<string, { q: number; minimum: number; amounts: number[][] }> = cashTables;
  const pair = saved[name];
  if (!pair) return null;
  const [a, b] = pair.amounts;
  const labels = ["期初现金", "收回上季货款", "开工与生产", "现款销售到账", "仓储与固定费", "到期还本"];
  const total = (xs: number[]) => xs.reduce((sum, x) => sum + x, 0);
  const stage = a.length === 6 ? "季末" : a.length === 3 ? "生产付款后" : "期初";
  const difference = total(b) - total(a);
  return (
    <details className="payment-details">
      <summary>
        <ChevronDown size={16} />
        <span>
          Q{pair.q} {stage}，余额{difference > 0 ? "多" : "少"}了 {money(Math.abs(difference))}
        </span>
        <span>核对收支</span>
      </summary>
      <p>
        两套计划中，缺款最多的一次发生在 Q{pair.q} {stage}，当时至少要留 {money(pair.minimum)}
        。收款为正，付款为负。
      </p>
      <div className="table-wrap">
        <table aria-label="对应季度现金差额">
          <thead>
            <tr>
              <th>项目</th>
              <th>{from}%</th>
              <th>{to}%</th>
              <th>改后减改前</th>
            </tr>
          </thead>
          <tbody>
            {a.map((v, i) => (
              <tr key={i}>
                <td>{labels[i]}</td>
                <td>{money(v)}</td>
                <td>{money(b[i])}</td>
                <td>{delta(b[i] - v)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>{stage}余额</td>
              <td>{money(total(a))}</td>
              <td>{money(total(b))}</td>
              <td>{delta(difference)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </details>
  );
}
function FloorStudy({ groups, busy, scenarios, replay }: { groups: FloorGroup[] } & ResearchProps) {
  const [, , factory, market, level, strategy, cohort] = useRoute();
  const [plant, choose] = useState<string>(factory === "peak" ? "peak" : "factory");
  const [regime, select] = useState<string>(market === "regular" ? "regular" : "slump");
  const [floor, change] = useState(
    groups[0].points.some((p) => p.floor === Number(level)) ? Number(level) : 85,
  );
  const [method, setMethod] = useState<FloorMethod>(strategy === "guarded" ? "guarded" : "protected");
  const [sample, basis] = useState<"paired" | "common">(cohort === "common" ? "common" : "paired");
  const g = groups.find((x) => x.case === plant && x.regime === regime) ?? groups[0];
  const current = g.points.find((x) => x.floor === floor) ?? g.points[0];
  const ref = current.reference;
  const split = current.funding[method];
  const ex = split.example;
  const unknown = g.count - split.both - split.only - split.other - split.neither;
  const context = [plant, regime, current.floor, method, sample].join("/");
  useEffect(() => {
    if (location.hash.startsWith("#experiment/floors"))
      history.replaceState(null, "", "#experiment/floors/" + context);
  }, [context]);
  const solveExample = (guard: number, expected: { profit: number; gap: number }) => {
    if (!ex) return;
    replay(
      {
        scenario: scenarios[g.case],
        horizon: 3,
        guard,
        include_protected: method === "protected",
        shocks: ex.spot.map((spot, i) => ({ spot, credit: ex.credit[i] })),
      },
      { study: "floors", id: ex.id, context, results: { [method]: expected } },
    );
  };
  const chart = g.points.map((r) => ({
    floor: r.floor,
    guarded: r.guarded.gaps,
    protected: r.protected.gaps,
  }));
  const missing = g.points.some((r) => r.guarded.unproven + r.protected.unproven > 0);
  return (
    <>
      <section className="panel research-panel floor-panel">
        <div className="panel-head">
          <h2>按几成订单做计划，现金更稳？</h2>
          <Raw name="floors" label="分档数据" />
        </div>
        <div className="study-settings">
          <Segment
            title="工厂案例"
            options={[
              ["factory", "六季度工厂"],
              ["peak", "四季度工厂"],
            ]}
            value={plant}
            onChange={choose}
          />
          <Segment
            title="需求变化"
            options={[
              ["regular", "日常波动"],
              ["slump", "连续两季下滑"],
            ]}
            value={regime}
            onChange={select}
          />
        </div>
        <p className="note inset">
          沿用订单波动实验的 {int(g.count)} 组订单。各档只改变做计划时采用的假设，实际订单不变。
          {regime === "slump"
            ? "其中连续两季只到预测的 60% 至 80%，其余季度为 85% 至 115%。"
            : "各季实际订单在预测的 85% 至 115% 之间。"}
        </p>
        <div className="scatter-grid floor-grid">
          <div className="scatter-wrap">
            <div className="floor-legend">
              <span>出现资金缺口的组数</span>
              <span>保守滚动</span>
              <span>现金保护</span>
            </div>
            <div
              className="scatter-plot floor-chart"
              role="img"
              aria-label="各订单下限下，两种方法出现资金缺口的组数"
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chart}
                  margin={{ top: 12, right: 18, bottom: 4, left: 0 }}
                  onClick={(state) => {
                    const hit = chart[Number(state.activeTooltipIndex ?? -1)];
                    if (hit) change(hit.floor);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 4" stroke="#dfe6eb" vertical={false} />
                  <XAxis
                    dataKey="floor"
                    tickFormatter={(x) => x + "%"}
                    tick={{ fontSize: 11 }}
                    interval="preserveStartEnd"
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    domain={[0, g.count]}
                    width={38}
                    tick={{ fontSize: 11 }}
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                  />
                  <ReferenceLine x={current.floor} stroke="#7f909d" strokeDasharray="4 3" />
                  <Tooltip
                    content={({ active, payload }) => {
                      const r = payload?.[0]?.payload;
                      return active && r ? (
                        <div className="chart-tooltip">
                          <b>订单下限 {r.floor}%</b>
                          {floorMethods.map((m) => (
                            <div key={m}>
                              {policies[m]} {r[m]} / {g.count}
                            </div>
                          ))}
                        </div>
                      ) : null;
                    }}
                  />
                  <Line
                    dataKey="guarded"
                    name="保守滚动"
                    stroke="#3877c8"
                    strokeWidth={2.5}
                    dot={{ r: 3.8, strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                  <Line
                    dataKey="protected"
                    name="现金保护"
                    stroke="#018560"
                    strokeDasharray="6 3"
                    strokeWidth={2.5}
                    dot={{ r: 2.2, fill: "#018560" }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="scatter-label right">制定计划时的订单下限</div>
          </div>
          <div className="scale-text floor-detail">
            <label>
              订单下限
              <select
                aria-label="查看订单下限"
                value={current.floor}
                onChange={(e) => change(Number(e.target.value))}
              >
                {g.points.map((r) => (
                  <option key={r.floor} value={r.floor}>
                    {r.floor}%
                  </option>
                ))}
              </select>
            </label>
            <dl>
              {floorMethods.map((m) => (
                <div key={m}>
                  <dt>{policies[m]} · 资金缺口</dt>
                  <dd>
                    {current[m].gaps} / {g.count}
                  </dd>
                </div>
              ))}
            </dl>
            <p>
              {current.floor === 100 ? (
                "在 100% 档，两种方法都使用原预测，结果与普通滚动计划相同。"
              ) : (
                <>
                  保守滚动把预测订单直接调到 {current.floor}%。现金保护保留原预测，同时检查只有{" "}
                  {current.floor}% 的订单时，资金是否够用。
                </>
              )}
            </p>
            <p>每季只执行当季计划，再按新库存和余额重算。某季低于规定余额，这组就计一次。</p>
          </div>
        </div>
      </section>
      <section className="panel research-panel window-pair floor-switch">
        <div className="panel-head">
          <h2>
            从 {ref}% 调到 {current.floor}%，哪些订单能付清？
          </h2>
          <Segment
            title="比较同一种方法"
            options={[
              ["protected", "现金保护"],
              ["guarded", "保守滚动"],
            ]}
            value={method}
            onChange={setMethod}
          />
        </div>
        <div className="window-split">
          <dl>
            {(
              [
                ["两档都付清", split.both, "#10876e"],
                ["改后能付清", split.only, "#4175c9"],
                ["改后才缺钱", split.other, "#ce7426"],
                ["两档都缺钱", split.neither, "#697886"],
              ] as const
            ).map(([text, n, color]) => (
              <div key={text}>
                <dt>
                  <i style={{ background: color }} />
                  {text}
                </dt>
                <dd>{int(n)} 组</dd>
              </div>
            ))}
          </dl>
          {unknown > 0 && <p>另有 {unknown} 组未完成，未参与比较。</p>}
          <p className="window-finding">
            两档都用{policies[method]}，仅改变制定计划时的订单下限。
            {!ex ? "两档的付款结果一致。" : "下方列出编号最早、付款结果发生变化的一组。"}
          </p>
        </div>
        {ex && (
          <div className="window-example">
            <div>
              <strong>{ex.id}</strong>
              <span>{policies[method]} · 同一批实际订单</span>
            </div>
            {(
              [
                [ref, ex.reference],
                [current.floor, ex.selected],
              ] as const
            ).map(([guard, r]) => (
              <div key={guard}>
                <span>{guard}%</span>
                <strong className={r.gap ? "negative" : "positive"}>
                  {r.gap ? "缺 " + money(r.gap) : "可付清"}
                </strong>
                <button className="link" disabled={busy} onClick={() => solveExample(guard, r)}>
                  <Play size={13} />
                  复算 {guard}%
                </button>
              </div>
            ))}
          </div>
        )}
        {ex && (
          <PaymentDifference
            key={context}
            name={[ex.id, method, ref, current.floor].join("/")}
            from={ref}
            to={current.floor}
          />
        )}
      </section>
      <section className="panel research-panel floor-panel">
        <div className="panel-head">
          <h2>相对八成保守滚动的利润差</h2>
          <Segment<"paired" | "common">
            title="利润比较样本"
            value={sample}
            onChange={basis}
            options={[
              ["paired", "双方都可行"],
              ["common", "所有档位都可行"],
            ]}
          />
        </div>
        <p className="note inset">
          {sample === "paired"
            ? "每一档分别与参照逐组相减，取差额的中位数。各档能比较的订单不同，正负只表示相对参照的差异。"
            : g.common
              ? "固定使用两种方法在所有档位都没有资金缺口的 " +
                int(g.common) +
                " 组订单。各档比较同一批订单，结果只代表这一批。"
              : "没有一组订单能让两种方法在所有档位都符合资金要求，无法按此口径比较。"}
        </p>
        <div className="table-wrap">
          <table className="floor-table">
            <thead>
              <tr>
                <th>订单下限</th>
                {floorMethods.map((m) => (
                  <th className={m} key={m} colSpan={3}>
                    {policies[m]}
                  </th>
                ))}
              </tr>
              <tr className="floor-small">
                <th>下限</th>
                {floorMethods.map((m) => (
                  <th key={m} className={m}>
                    {policies[m]}
                  </th>
                ))}
              </tr>
              <tr>
                <th>预测的比例</th>
                {floorMethods.flatMap((m) => [
                  <th key={m + "g"}>缺口组数</th>,
                  <th key={m + "n"}>可比组数</th>,
                  <th key={m + "p"}>利润差中位数</th>,
                ])}
              </tr>
            </thead>
            <tbody>
              {g.points.map((row) => (
                <tr key={row.floor} className={row === current ? "chosen" : ""}>
                  <td>
                    <button
                      type="button"
                      className="link"
                      aria-pressed={row === current}
                      onClick={() => change(row.floor)}
                    >
                      {row.floor}%<ChevronRight size={14} />
                    </button>
                  </td>
                  {floorMethods.flatMap((m) => {
                    const s = row[m];
                    const d = s[sample];
                    return [
                      <td key={m + "g"}>
                        {s.gaps}
                        {s.unproven > 0 && <small> · {s.unproven} 未算完</small>}
                      </td>,
                      <td key={m + "n"}>{int(d.count)}</td>,
                      <td key={m + "p"}>
                        <span
                          className={
                            (d.median ?? 0) > 0
                              ? "positive strong"
                              : (d.median ?? 0) < 0
                                ? "negative"
                                : ""
                          }
                        >
                          {row.floor === 80 && m === "guarded" && d.count ? "参照" : delta(d.median)}
                        </span>
                        <small className="floor-small">
                          可比 {d.count} 组<br />
                          缺口 {s.gaps} 组
                          {s.unproven > 0 && (
                            <>
                              <br />
                              未算完 {s.unproven} 组
                            </>
                          )}
                        </small>
                      </td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            80% 和 100% 来自订单波动实验，其余档位分别重算。
            {missing && "未算完的记录单列，不参与利润比较。"}
          </span>
          <Raw name="orders" label="原始订单" />
        </div>
      </section>
    </>
  );
}

function checked(c: Challenge) {
  if (c.status === "excluded") return money(c.target - 1) + " 已是最高";
  if (c.status === "undecided") return money(c.target) + " 尚未确定";
  return (c.status === "better_optimal" ? "更高最优值 " : "可做到 ") + money(c.value!);
}

function ChallengeStudy({
  groups,
  idx,
  select,
  id,
  onChange,
}: {
  groups: ModelGroup[];
  idx: number;
  select: (index: number) => void;
  id: string;
  onChange: (id: string) => void;
}) {
  const { verifier, pairs } = groups[idx];
  if (!verifier) return null;
  const row =
    pairs.find((p) => p.id === id) ??
    pairs.find((p) => p.check?.value != null) ??
    pairs.find((p) => p.conflict) ??
    pairs.find((p) => !p.comparable) ??
    pairs[0];
  const check = row.check!;
  const value = (s: Limit) => (s.value === null ? "无方案" : money(s.value));
  return (
    <section className="panel research-panel integer-checks">
      <div className="panel-head">
        <h2>还能再多赚 1 元吗？</h2>
        <Raw name="checks" label="核对记录" />
      </div>
      <p className="note inset">
        取两种写法找到的较高利润，再加 1
        元。换用另一套算法，只用整数算现金和库存，寻找至少达到这个目标的计划。利润以整元计，如果这样的计划不存在，原来的高值就是最优值。
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>产品 × 季度</th>
              <th>已证最优</th>
              <th>找到更高</th>
              <th>未确定</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group, i) => (
              <tr key={i} className={i === idx ? "chosen" : ""}>
                <td>
                  <button className="link" onClick={() => select(i)}>
                    {group.sku} × {group.periods}
                    <ChevronRight size={14} />
                  </button>
                </td>
                <td className="strong">
                  {group.checks!.excluded} / {group.pairs.length}
                </td>
                <td>{group.checks!.better.length}</td>
                <td>{group.checks!.undecided}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="challenge-case">
        <div className="challenge-top">
          <label>
            查看工厂
            <select value={row.id} onChange={(e) => onChange(e.target.value)}>
              {pairs.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.id}
                  {p.check?.value != null
                    ? " · 更好方案"
                    : p.conflict
                      ? " · 冲突"
                      : p.check?.status === "undecided"
                        ? " · 未确定"
                        : !p.comparable
                          ? " · 限时"
                          : ""}
                </option>
              ))}
            </select>
          </label>
          <span>{row.comparable ? "纳入用时比较" : "未纳入用时比较"}</span>
          {row.witness && (
            <button
              className="link"
              onClick={() => saveFile(row.id.toLowerCase() + ".csv", row.witness!, "text/csv")}
            >
              <Download size={14} />
              下载可行计划
            </button>
          )}
        </div>
        <dl>
          <div>
            <dt>原写法{!row.base.optimal && " · 限时"}</dt>
            <dd>{value(row.base)}</dd>
          </div>
          <div>
            <dt>改写后{!row.prefix.optimal && " · 限时"}</dt>
            <dd>{value(row.prefix)}</dd>
          </div>
          <div>
            <dt>核对目标</dt>
            <dd>{money(check.target)}</dd>
          </div>
          <div>
            <dt>独立核对</dt>
            <dd>{checked(check)}</dd>
          </div>
        </dl>
      </div>
      <div className="panel-foot">
        <span>
          OR-Tools CP-SAT {verifier.version} · 每家限时 {verifier.seconds}{" "}
          秒。用期末现金、待收货款和已还本金反算利润；这次核对的时间不计入两种写法的用时。
        </span>
      </div>
    </section>
  );
}

function Models({ groups, batch }: { groups: ModelGroup[]; batch: "model" | "pilot" }) {
  const [, , detail] = useRoute();
  const [scale, setScale] = useState(groups.length - 1);
  const [id, setId] = useState(detail ?? "");
  const find = (tag: string) => groups.findIndex((g) => g.pairs.some((r) => r.id === tag));
  const chosen = find(id);
  const idx = chosen >= 0 ? chosen : scale;
  const select = (i: number) => {
    setScale(i);
    setId("");
    if (batch === "model") history.replaceState(null, "", "#experiment/model");
  };
  const inspect = (tag: string) => {
    setId(tag);
    history.replaceState(null, "", "#experiment/model/" + tag);
  };
  useEffect(() => {
    setId(detail ?? "");
    if (!detail || batch !== "model" || !groups.some((g) => g.pairs.some((p) => p.id === detail)))
      return;
    const frame = requestAnimationFrame(() =>
      document.querySelector(".challenge-case")?.scrollIntoView({ block: "center" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [groups, detail, batch]);
  const oneYuan = groups
    .flatMap((g) => g.pairs)
    .find(
      (p) =>
        p.conflict &&
        p.check?.status === "excluded" &&
        p.base.value != null &&
        p.prefix.value != null &&
        Math.abs(p.base.value - p.prefix.value) === 1,
    );
  const count = groups.reduce((sum, g) => sum + g.pairs.length, 0);
  const errors = groups.reduce((sum, g) => sum + g.pairs.filter((p) => p.conflict).length, 0);
  const g = groups[idx],
    n = g.pairs.length;
  const [metric, measure] = useState<"seconds" | "nodes">("seconds");
  const time = metric === "seconds";
  const axis = time ? "用时（秒）" : "搜索节点（个）";
  const showMetric = (v: number) => (time ? v.toFixed(3) + " 秒" : int(v) + " 个");
  const showMedian = (v: ModelStats) =>
    time ? duration(v.seconds) : (v.median_nodes?.toLocaleString("zh-CN") ?? "无共同样本");
  const data = g.pairs.map((row) => ({ ...row, x: row.base[metric], y: row.prefix[metric] }));
  const max = Math.max(1, Math.ceil(Math.max(...data.flatMap((r) => [r.x, r.y])) * 10) / 10);
  const both = data.filter((d) => d.comparable);
  const limited = data.filter((d) => !d.base.optimal || !d.prefix.optimal);
  const improved = data.filter((d) => !d.conflict && d.check?.value != null);
  const conflicts = data.filter((d) => d.conflict);
  const duration = (v: number | null) => (v === null ? "无共同样本" : v.toFixed(2) + " s");
  return (
    <>
      <section className="panel research-panel">
        <div className="panel-head">
          <h2>同一批订单，两种模型写法</h2>
          <Raw name={batch} />
        </div>
        <div className="study-settings model-settings">
          <Segment
            title="模型实验批次"
            value={batch}
            options={[
              ["model", "正式实验"],
              ["pilot", "误差排查"],
            ]}
            onChange={(v) => {
              location.hash = v === "pilot" ? "#experiment/model/pilot" : "#experiment/model";
            }}
          />
          <span>
            {int(count)} 家工厂 · {errors} 组结果冲突
          </span>
          {oneYuan && (
            <a className="link challenge-link" href={"#experiment/model/" + oneYuan.id}>
              看相差 1 元的案例
              <ChevronRight size={14} />
            </a>
          )}
        </div>
        <p className="note inset">
          {batch === "pilot"
            ? "这是选择误差设置时保留的早期记录，工厂与正式实验重叠。把允许的整数误差收紧到亿分之一后，有些工厂的两种写法都报告最优，利润却不同。下方可下载能推翻较低上限的生产明细。"
            : "先允许生产小数件、支付部分开工费，得到可能的利润上限。改写后还要检查：截至任一季度，能卖出的件数不能超过期初库存与各次开工能供应的数量。最后两种写法都按整件求解。"}
        </p>
        <div className="table-wrap">
          <table className="scale-table">
            <thead>
              <tr>
                <th>产品 × 季度</th>
                <th>案例数</th>
                <th>
                  利润上限降幅{" "}
                  <Tip text="同一工厂分别求出两种写法的上限。降幅等于两者之差除以原上限，这里取每组降幅的中间值。" />
                </th>
                <th>
                  纳入计时{" "}
                  <Tip text="两种写法都报告最优、整数利润相等，且独立核对没有找到更好的方案。误差排查批次未单独核对。" />
                </th>
                <th>原写法用时</th>
                <th>改写后用时</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((r, i) => (
                <tr key={i} className={idx === i ? "chosen" : ""}>
                  <td data-label="规模">
                    <button className="link" onClick={() => select(i)}>
                      {r.sku} × {r.periods}
                      <ChevronRight size={14} />
                    </button>
                  </td>
                  <td data-label="案例数">{r.pairs.length}</td>
                  <td data-label="上限下降" className="strong">
                    {rate(r.reduction, 2)}
                  </td>
                  <td data-label="纳入计时">
                    {r.both} / {r.pairs.length}
                  </td>
                  <td data-label="原写法">{duration(r.base.seconds)}</td>
                  <td data-label="改写后">{duration(r.prefix.seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            HiGHS {g.version} · 单线程 · 整数误差上限 {g.tolerance.toExponential(0)} · 每次限时{" "}
            {g.budget}{" "}
            秒。两种写法交替先算，比较用时的中位数。只有双方都报告最优且利润相等的案例才纳入比较。
            {g.checks && "独立核对找到更好方案的案例也会排除。"}计时包括传入模型和搜索。
          </span>
        </div>
      </section>
      <section className="panel research-panel scatter-panel">
        <div className="panel-head">
          <h2>逐家比较求解表现</h2>
          <Segment
            title="比较指标"
            options={[
              ["seconds", "求解用时"],
              ["nodes", "搜索节点"],
            ]}
            value={metric}
            onChange={measure}
          />
          <Segment
            title="工厂规模"
            options={groups.map((r, i) => [i, r.sku + "×" + r.periods])}
            value={idx}
            onChange={select}
          />
        </div>
        <div className="scatter-grid">
          <div className="scatter-wrap">
            <div className="scatter-label">改写后{axis}</div>
            <div className="scatter-plot" role="img" aria-label={"原写法和改写后每组的" + axis + "对比"}>
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 8, bottom: 4, right: 20, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="#dfe6eb" />
                  <XAxis
                    type="number"
                    dataKey="x"
                    name="原写法"
                    domain={[0, max]}
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(x) => Number(x.toFixed(2)).toString()}
                  />
                  <YAxis
                    type="number"
                    dataKey="y"
                    name="改写后"
                    domain={[0, max]}
                    width={time ? 43 : 50}
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(x) => Number(x.toFixed(2)).toString()}
                  />
                  <ReferenceLine
                    segment={[
                      { x: 0, y: 0 },
                      { x: max, y: max },
                    ]}
                    stroke="#899cae"
                    strokeDasharray="4 3"
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      const d = payload?.[0]?.payload;
                      return active && d ? (
                        <div className="chart-tooltip">
                          <b>{d.id}</b>
                          <div>
                            原写法 {showMetric(d.x)} ·{" "}
                            {d.base.value == null ? "无方案" : money(d.base.value)}
                          </div>
                          <div>
                            改写后 {showMetric(d.y)} ·{" "}
                            {d.prefix.value == null ? "无方案" : money(d.prefix.value)}
                          </div>
                          <div>上限降低 {rate(d.reduction, 2)}</div>
                          <div>
                            {d.conflict
                              ? "结果冲突"
                              : d.base.optimal && d.prefix.optimal
                                ? "利润一致"
                                : "达到时限"}
                          </div>
                          {d.check && <div>独立核对：{checked(d.check)}</div>}
                        </div>
                      ) : null;
                    }}
                  />
                  <Scatter data={both} fill="#159976" fillOpacity={0.63} isAnimationActive={false} />
                  <Scatter
                    data={limited.filter((r) => !r.conflict && r.check?.value == null)}
                    fill="#db8342"
                    shape="diamond"
                    isAnimationActive={false}
                  />
                  <Scatter data={improved} fill="#4760c6" shape="triangle" isAnimationActive={false} />
                  <Scatter data={conflicts} fill="#c34055" shape="cross" isAnimationActive={false} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <div className="scatter-label right">原写法{axis}</div>
          </div>
          <div className="scale-text">
            <h3>
              {g.sku} 种产品 · {g.periods} 季度
            </h3>
            <p>
              每个点代表一家工厂。{!time && "求解器把原问题拆成小问题，处理一个就记作一个搜索节点。"}
              虚线下方表示改写后{time ? "更快" : "处理的小问题更少"}。
              {limited.length > 0 && "橙色菱形表示达到时限。"}
              {conflicts.length > 0 && "红色十字表示结果冲突。"}
              {improved.length > 0 && "蓝色三角表示核对时找到更好方案。"}
            </p>
            <dl>
              <div>
                <dt>可比工厂</dt>
                <dd>
                  {g.both} / {n}
                </dd>
              </div>
              <div>
                <dt>{time ? "其中改写后更快" : "其中节点更少"}</dt>
                <dd>
                  {time ? g.faster : g.fewer_nodes} / {g.both}
                </dd>
              </div>
              <div>
                <dt>{time ? "用时" : "节点数"}中位数</dt>
                <dd>
                  {showMedian(g.base)} → {showMedian(g.prefix)}
                </dd>
              </div>
              <div>
                <dt>原写法达到时限</dt>
                <dd>{n - g.base.solved}</dd>
              </div>
              <div>
                <dt>改写后达到时限</dt>
                <dd>{n - g.prefix.solved}</dd>
              </div>
              <div>
                <dt>结果冲突</dt>
                <dd className={conflicts.length ? "negative" : ""}>{conflicts.length}</dd>
              </div>
            </dl>
            <p>
              {g.fewer_nodes
                ? g.fewer_nodes +
                  " 家工厂改写后处理的节点更少，其中 " +
                  g.slower_with_fewer +
                  " 家反而更慢。"
                : "增加限制也要花时间。"}
              总用时还取决于每个节点的计算量和求解前的准备工作。
            </p>
          </div>
        </div>
      </section>
      <ChallengeStudy groups={groups} idx={idx} select={select} id={id} onChange={inspect} />
      {limited.length > 0 && (
        <section className="panel research-panel limit-list">
          <div className="panel-head">
            <h2>到达时限时，还差多少？</h2>
            <span className="muted">{limited.length} 家工厂</span>
          </div>
          <p className="note inset">
            已找到的方案给出可实现的利润，求解器同时估计还可能达到的上限。两者之差是尚不能排除的改善空间。即使两边已找到相同利润，也可能有一边还没算完。
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>工厂编号</th>
                  <th>限时返回</th>
                  <th>已找到利润</th>
                  <th>当时的上限</th>
                  <th>当时差额</th>
                  {g.checks && <th>独立核对</th>}
                </tr>
              </thead>
              <tbody>
                {limited.flatMap((r) =>
                  (["base", "prefix"] as const)
                    .filter((k) => !r[k].optimal)
                    .map((k) => {
                      const item = r[k];
                      const upper = item.bound === null ? null : Math.floor(item.bound + 0.001);
                      return (
                        <tr key={r.id + k}>
                          <td data-label="工厂">{r.id}</td>
                          <td data-label="限时返回">{k === "base" ? "原写法" : "改写后"}</td>
                          <td data-label="已找到利润">
                            {item.value === null ? "无方案" : money(item.value)}
                          </td>
                          <td data-label="当时上限">{upper === null ? "未知" : money(upper)}</td>
                          <td data-label="相差">
                            {upper === null || item.value === null ? "未知" : money(upper - item.value)}
                          </td>
                          {r.check && <td data-label="独立核对">{checked(r.check)}</td>}
                        </tr>
                      );
                    }),
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {conflicts.length > 0 && (
        <section className="panel research-panel conflict-list">
          <div className="panel-head">
            <h2>当可行方案超过了求解器给出的上限</h2>
          </div>
          <p className="note inset">
            两种写法描述同一批整数方案。下面各组中，一方的方案已经超过另一方报告的利润上限。表中保留原始结果，较高的利润逐笔核过现金、库存和全部约束，这些组不参与速度比较。
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>工厂编号</th>
                  <th>原写法利润</th>
                  <th>改写后利润</th>
                  <th>超出上限</th>
                  {g.checks && <th>独立核对</th>}
                  <th>可行方案</th>
                </tr>
              </thead>
              <tbody>
                {conflicts.map((row) => {
                  const a = row.base,
                    b = row.prefix;
                  const bound =
                    a.bound != null && b.value != null && b.value > a.bound + 0.001 ? a.bound : b.bound!;
                  const better = Math.max(a.value ?? -Infinity, b.value ?? -Infinity);
                  return (
                    <tr key={row.id}>
                      <td data-label="工厂">
                        {row.check ? (
                          <a className="link" href={"#experiment/model/" + row.id}>
                            {row.id}
                          </a>
                        ) : (
                          row.id
                        )}
                      </td>
                      <td data-label="原写法">{a.value == null ? "无方案" : money(a.value)}</td>
                      <td data-label="改写后">{b.value == null ? "无方案" : money(b.value)}</td>
                      <td data-label="超出上限" className="negative">
                        {money(better - Math.floor(bound + 0.001))}
                      </td>
                      {row.check && <td data-label="独立核对">{checked(row.check)}</td>}
                      <td data-label="">
                        {row.witness && (
                          <button
                            className="link"
                            aria-label={"下载 " + row.id + " 可行方案"}
                            onClick={() =>
                              saveFile(row.id.toLowerCase() + ".csv", row.witness!, "text/csv")
                            }
                          >
                            <Download size={14} />
                            下载明细
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span>下载内容按季度列出每种产品的产量、现款销量和赊销销量。</span>
          </div>
        </section>
      )}
    </>
  );
}
