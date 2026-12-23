import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  ChevronDown,
  FileDown,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import {
  int,
  money,
  policies,
  request,
  saveFile,
  historyBefore,
  type Action,
  type Workspace,
} from "./domain";
import { Mark, Segment, Tip } from "./ui";
import { inBrowser } from "./transport";
import "./protection.css";

type Check = { q: number; step: string; balance: number; floor: number };
type PeriodCheck = {
  q: number;
  paid: number;
  cash: number;
  gap: number;
  profit: number;
  holding: number;
  due: number;
  stock: number;
  spot: number;
  credit: number;
};
type Replay = { gap: number; margin: number; limiting: Check; profit: number; rows: PeriodCheck[] };
type Certificate = {
  stress: Replay;
  nominal: Replay;
  threshold: number | null;
  actions: Action[][];
  variables: number;
  constraints: number;
};
type Solution = {
  q: number;
  floor: number;
  window: number;
  regular: Certificate;
  protected: Certificate;
};
const pct = (v: number | null) => (v == null ? "预测下仍有缺口" : v + "%");
const short = (v: number) => (v > 0 ? "缺 " + money(v) : "无缺口");
const cases = ["regular", "protected"] as const;
const labels = { regular: "原预测方案", protected: "现金保护方案" };

function Threshold({ solution: r }: { solution: Solution }) {
  return (
    <div className="protect-threshold">
      <div className="scale-head">
        <h3>
          不缺钱的最低兑现率{" "}
          <Tip text="锁定这一窗口内的产量和接单上限，逐个整数百分比验证。所有市场至少达到这一比例时，两笔现金限制都满足。" />
        </h3>
        <span>订单下限 {r.floor}%</span>
      </div>
      {cases.map((k) => (
        <div className="threshold-row" key={k}>
          <span>{labels[k]}</span>
          <div className="risk-track">
            <span style={{ width: (r[k].threshold ?? 100) + "%" }} />
            <i style={{ left: r.floor + "%" }} />
            {r[k].threshold != null && <b style={{ left: r[k].threshold + "%" }} />}
          </div>
          <strong>{pct(r[k].threshold)}</strong>
        </div>
      ))}
      <div className="protect-legend">
        <span>
          <i />
          可能有缺口
        </span>
        <span>
          <i />
          满足资金要求
        </span>
      </div>
    </div>
  );
}

function Findings({ r, w }: { r: Solution; w: Workspace }) {
  const [view, choose] = useState<"stress" | "nominal">("stress");
  const gap = r.protected.stress.gap;
  const limiting = r.protected.stress.limiting;
  const cost = r.regular.nominal.profit - r.protected.nominal.profit;
  const first = r.q - 1;
  const end = first + r.window;
  return (
    <>
      <section className="panel protection-results">
        <div className="panel-head">
          <h2>兑现率降至 {r.floor}% 时</h2>
          <Mark warning={!!gap}>{gap ? "额外资金不足" : "保护方案通过核对"}</Mark>
        </div>
        <div className="protect-values">
          <div>
            <span>
              原方案资金缺口{" "}
              <Tip text="保持正常订单下的最低缺口和最高利润，再从并列计划中取压力下缺口最小的一个。" />
            </span>
            <b className={r.regular.stress.gap ? "negative" : ""}>{money(r.regular.stress.gap)}</b>
          </div>
          <div>
            <span>保护后资金缺口</span>
            <b className={gap ? "negative" : "positive"}>{money(gap)}</b>
          </div>
          <div>
            <span>正常订单下的利润代价</span>
            <b>{gap || r.regular.nominal.gap ? "不可比较" : money(cost)}</b>
          </div>
        </div>
        <Threshold solution={r} />
        <div className="panel-foot">
          <span>
            {gap ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}
            保护方案最紧的时点：Q{limiting.q} · {limiting.step}，余额 {money(limiting.balance)}，要求至少{" "}
            {money(limiting.floor)}。
          </span>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>逐季核账</h2>
          <Segment<"stress" | "nominal">
            title="对照订单兑现率"
            value={view}
            onChange={choose}
            options={[
              ["stress", r.floor + "% 兑现"],
              ["nominal", "正常兑现"],
            ]}
          />
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>季度</th>
                <th>方案</th>
                <th>生产后余额</th>
                <th>季末现金</th>
                <th>待收货款</th>
                <th>剩余库存</th>
                <th>资金状态</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: r.window }, (_, t) =>
                cases.map((k) => {
                  const q = r[k][view].rows[t];
                  return (
                    <tr key={t + k} className={k === "protected" ? "chosen" : ""}>
                      <td>Q{q.q}</td>
                      <td>{labels[k]}</td>
                      <td>{money(q.paid)}</td>
                      <td>{money(q.cash)}</td>
                      <td>{money(q.due)}</td>
                      <td>{int(q.stock)}</td>
                      <td className={q.gap ? "negative" : "positive"}>{short(q.gap)}</td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel protect-decisions">
        <div className="panel-head">
          <h2>生产与接单调整</h2>
          <span className="muted">
            原预测 <ArrowRight size={13} /> 现金保护
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>季度 / 产品</th>
                <th>生产量</th>
                <th>现款上限</th>
                <th>赊销上限</th>
              </tr>
            </thead>
            <tbody>
              {r.protected.actions.map((row, t) =>
                row.map((p, i) => {
                  const previous = r.regular.actions[t][i];
                  return (
                    <tr key={t + "-" + i}>
                      <td>
                        Q{t + r.q} · {w.plan.scenario.products[i].name}
                      </td>
                      {(["make", "spot", "credit"] as const).map((k) => (
                        <td key={k}>
                          {p[k] === previous[k] ? (
                            int(p[k])
                          ) : (
                            <span>
                              {int(previous[k])} → <strong className="positive">{int(p[k])}</strong>
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            原预测利润 {money(r.regular.nominal.profit)} · 保护方案预计利润{" "}
            {money(r.protected.nominal.profit)}
          </span>
          <button
            className="link"
            onClick={() =>
              saveFile(
                "QuarterPlan-Cash-Q" + r.q + ".json",
                JSON.stringify(
                  { scenario: w.plan.scenario, history: historyBefore(w, first), report: r },
                  null,
                  2,
                ),
                "application/json",
              )
            }
          >
            <FileDown size={15} />
            导出核对记录
          </button>
        </div>
      </section>
      <details className="panel proof">
        <summary>
          <ArrowRightLeft size={16} />
          为什么只验证最低订单就够了？
          <ChevronDown size={16} />
        </summary>
        <p>
          本次测算固定 Q{r.q} 至 Q{end}{" "}
          每一季的生产量和接单上限。在回款时间、成本和价格不变的前提下，获单减少会让到账金额变少，未售出的库存也可能增加仓储费。因此，同时把每个产品、每个市场的订单都降到设定下限，就是现金最紧的情况。
        </p>
        <p>
          正常订单下若有多个最优计划，原方案选取其中在这次压力下资金缺口最小的一个。两边都按各自的完整计划结算，中途不改产量。
        </p>
        <p>
          程序先排产，再用独立账本逐笔复算；按整数百分比寻找最低可行兑现率。低于下限、延迟付款或中途改产量后，应按新条件重新计算。当前窗口有{" "}
          {r.protected.variables} 个变量，{r.protected.constraints} 条约束。
        </p>
      </details>
    </>
  );
}
export function Protection({ w }: { w: Workspace }) {
  const [floor, setFloor] = useState(w.plan.guard);
  const [q, start] = useState(w.q);
  const [horizon, setHorizon] = useState(Math.min(w.plan.horizon, w.plan.scenario.periods.length - q));
  const [solution, show] = useState<Solution>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);
  const calculate = async () => {
    control.current?.abort();
    const ctl = new AbortController();
    control.current = ctl;
    setPending(true);
    setError("");
    try {
      const res = await request<Solution>(
        "protect",
        { scenario: w.plan.scenario, history: historyBefore(w, q), horizon, floor },
        ctl.signal,
      );
      if (!ctl.signal.aborted) show(res);
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "计算失败");
    } finally {
      if (!ctl.signal.aborted) setPending(false);
    }
  };
  const stale =
    solution && (solution.floor !== floor || solution.q !== q + 1 || solution.window !== horizon);
  return (
    <>
      <section className="panel shield-input">
        <div className="panel-head">
          <h2>订单缩水，现金能撑到哪一季？</h2>
          <span className="muted">{q ? "此前按" + policies[w.active] + "结算" : "从初始资金开始"}</span>
        </div>
        <div className="shield-row">
          <label>
            从哪季开始
            <select
              value={q}
              disabled={pending}
              onChange={(e) => {
                const next = +e.target.value;
                start(next);
                setHorizon(Math.min(horizon, w.run.periods.length - next));
              }}
            >
              {w.run.periods.map((r, i) => (
                <option key={i} value={i}>
                  Q{r.q}
                </option>
              ))}
            </select>
          </label>
          <label>
            固定几季计划
            <select value={horizon} disabled={pending} onChange={(e) => setHorizon(+e.target.value)}>
              {w.run.periods.slice(q).map((_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1} 季度
                </option>
              ))}
            </select>
          </label>
          <label className="shield-range">
            订单至少兑现 <strong>{floor}%</strong>
            <input
              disabled={pending}
              type="range"
              aria-label="订单至少兑现"
              min={0}
              max={100}
              step={1}
              value={floor}
              onChange={(e) => setFloor(+e.target.value)}
            />
          </label>
          {pending ? (
            <button
              className="btn"
              onClick={() => {
                control.current?.abort();
                setPending(false);
              }}
            >
              <LoaderCircle className="spin" size={16} />
              取消测算
            </button>
          ) : (
            <button className="btn primary" onClick={() => void calculate()}>
              <ShieldCheck size={16} />
              计算现金保护
            </button>
          )}
        </div>
        <div className="panel-foot">
          <span>
            {pending
              ? inBrowser
                ? "浏览器正在计算固定窗口的两种方案…"
                : "正在比较两种方案并核对最低兑现率…"
              : stale
                ? "条件已调整，下方为上一次测算。"
                : "按正常订单争取更高利润，同时要求订单缩减时仍能付清生产费和到期款。"}
          </span>
        </div>
      </section>
      {error && (
        <div className="notice alert" role="alert">
          {error}
        </div>
      )}
      {solution ? (
        <Findings key={[solution.floor, solution.q, solution.window].join()} r={solution} w={w} />
      ) : (
        <section className="panel initial-protection">
          <div className="panel-head">
            <h2>
              Q{q + 1} 至 Q{q + horizon} · 订单假设
            </h2>
            <span className="muted">单位：件</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>季度</th>
                  <th>预计现款</th>
                  <th>现款下限</th>
                  <th>预计赊销</th>
                  <th>赊销下限</th>
                  <th>到期还本</th>
                </tr>
              </thead>
              <tbody>
                {w.plan.scenario.periods.slice(q, q + horizon).map((t, i) => {
                  const sum = (key: "spot" | "credit", pct: number) =>
                    int(t.demands.reduce((a, d) => a + Math.floor((d[key] * pct) / 100), 0));
                  return (
                    <tr key={i}>
                      <td>Q{q + i + 1}</td>
                      <td>{sum("spot", 100)}</td>
                      <td className="strong">{sum("spot", floor)}</td>
                      <td>{sum("credit", 100)}</td>
                      <td className="strong">{sum("credit", floor)}</td>
                      <td>{money(t.debt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span>每款产品分别向下取整。计划期内的实际订单不会提前参与本次优化。</span>
          </div>
        </section>
      )}
    </>
  );
}
