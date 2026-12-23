import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Download, FileCode2, LoaderCircle } from "lucide-react";
import {
  historyBefore,
  int,
  money,
  policies,
  request,
  saveFile,
  type Row,
  type Run,
  type Workspace,
} from "./domain";
import { ProductTag, Segment, Tip } from "./ui";
import "./model.css";

type Strategy = "rolling" | "single" | "guarded" | "protected";
type Rebuilt = {
  start: number;
  policy: Strategy;
  horizon: number;
  demand_floor: number;
  opening: { cash: number; due: number; stock: number[] };
  profit: number;
  required_cash: number;
  periods: Row[];
  funding_lp: string | null;
  profit_lp: string;
  fixed_overhead: number;
};
const strategies: Strategy[] = ["rolling", "single", "guarded", "protected"];
const commitments = (p: Row) =>
  p.items.map((item) => [item.make, item.spot_cap, item.credit_cap]).flat();
const same = (a: Row, b: Row) => commitments(a).join(",") === commitments(b).join(",");

function ForecastTable({ data, original, q }: { data: Rebuilt; original: Run; q: number }) {
  const [idx, choose] = useState(0);
  const first = original.periods[q];
  const sameValue = data.profit === first.forecast_profit && data.required_cash === first.required_cash;
  const sameDecision = same(data.periods[0], first);
  const selected = data.periods[idx],
    executed = original.periods[q + idx];
  const changed = (a: number, b: number) =>
    a === b ? (
      int(a)
    ) : (
      <span className="replan-qty">
        {int(a)} → <b>{int(b)}</b>
      </span>
    );
  const filename = "QuarterPlan-" + data.policy + "-Q" + data.start;
  return (
    <div className="model-return">
      <div className={"model-match" + (sameValue && sameDecision ? "" : " note-diff")} role="status">
        {sameValue && sameDecision ? (
          <>
            <Check size={16} />
            预计利润、最低补款和当季决定与原记录一致
          </>
        ) : sameValue ? (
          "预计利润和最低补款一致，复算选中了另一种当季安排。"
        ) : (
          "本次预计利润 " +
          money(data.profit) +
          "，最低补款 " +
          money(data.required_cash) +
          "，与原记录有差异。"
        )}
      </div>
      <div className="lp-actions">
        <h3>
          求解模型文件{" "}
          <Tip text="LP 是求解软件可直接读取的文本文件，里面包含目标、变量、等式和不等式。" />
        </h3>
        <div>
          {data.funding_lp && (
            <button
              className="btn compact"
              onClick={() => saveFile(filename + "-funding.lp", data.funding_lp!, "text/plain")}
            >
              <Download size={15} />
              最低补款 LP
            </button>
          )}
          <button
            className="btn compact"
            onClick={() => saveFile(filename + "-profit.lp", data.profit_lp, "text/plain")}
          >
            <Download size={15} />
            最高利润 LP
          </button>
        </div>
      </div>
      {data.funding_lp && (
        <p className="model-caption">
          先求最少需要补的 {money(data.required_cash)}，再固定这个金额求最高利润。下表保留未补款的余额。
        </p>
      )}
      <details className="lp-preview">
        <summary>
          <ChevronDown size={15} />
          查看模型原文
        </summary>
        <p>
          变量从 0 编号。<code>q{q}_p0</code> 表示 Q{q + 1} 的「{selected.items[0].name}」。
          <code>make</code> 为产量，<code>spot</code> 和 <code>credit</code> 为现款、赊销接单量。
          {data.fixed_overhead > 0 && (
            <>
              固定支出 <code>fixed_overhead</code> 是 {money(data.fixed_overhead)}
              ，用固定数值列保留在利润中。
            </>
          )}
        </p>
        {data.funding_lp && (
          <>
            <h4>第一步 · 最低补款</h4>
            <pre>{data.funding_lp}</pre>
          </>
        )}
        {data.funding_lp && <h4>第二步 · 最高利润</h4>}
        <pre>{data.profit_lp}</pre>
      </details>
      <div className="panel-head">
        <h3>当时的计划和后来的执行</h3>
        <Segment
          title="查看执行季度"
          options={data.periods.map((p, i) => [i, "Q" + p.q])}
          value={idx}
          onChange={choose}
        />
      </div>
      <p className="model-caption">
        Q{data.start} 只执行当季决定。{data.horizon > 1 ? "往后每季都能重新安排。" : ""}
        箭头左边是当时的预案，右边是后来执行的决定。数值相同时只列一次。
      </p>
      <div className="table-wrap">
        <table className="replan-table">
          <thead>
            <tr>
              <th>产品</th>
              <th>生产量</th>
              <th>现款上限</th>
              <th>赊销上限</th>
              <th>实际卖出</th>
            </tr>
          </thead>
          <tbody>
            {selected.items.map((item, i) => {
              const sold = executed.items[i];
              return (
                <tr key={i}>
                  <td>
                    <ProductTag name={item.name} index={i} />
                  </td>
                  <td data-name="生产量">{changed(item.make, sold.make)}</td>
                  <td data-name="现款上限">{changed(item.spot_cap, sold.spot_cap)}</td>
                  <td data-name="赊销上限">{changed(item.credit_cap, sold.credit_cap)}</td>
                  <td data-name="实际卖出">{int(sold.spot + sold.credit)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-wrap alternate-funds">
        <table>
          <thead>
            <tr>
              <th>Q{selected.q} 结算</th>
              <th>经营利润</th>
              <th>季末现金</th>
              <th>下季应收</th>
              <th>占用工时</th>
            </tr>
          </thead>
          <tbody>
            {[selected, executed].map((p, i) => (
              <tr key={i}>
                <td>{i === 0 ? "原预案" : "实际执行"}</td>
                <td>{money(p.profit)}</td>
                <td>{money(p.cash)}</td>
                <td>{money(p.due)}</td>
                <td>{int(p.hours)} h</td>
              </tr>
            ))}
            <tr>
              <td>执行减预案</td>
              {(["profit", "cash", "due", "hours"] as const).map((k) => {
                const diff = executed[k] - selected[k];
                return (
                  <td className={diff ? "strong" : "muted"} key={k}>
                    {diff === 0
                      ? "0"
                      : (diff > 0 ? "+" : "−") +
                        (k === "hours" ? int(Math.abs(diff)) + " h" : money(Math.abs(diff)))}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {selected.profit === executed.profit &&
        selected.due !== executed.due &&
        selected.cash + selected.due === executed.cash + executed.due && (
          <p className="model-caption same-profit">
            利润相同。实际执行时，{money(Math.abs(selected.due - executed.due))} 货款
            {executed.due > selected.due ? "推迟到下季才收。" : "提前到本季收回。"}
          </p>
        )}
    </div>
  );
}

function WindowBody({ w, policy, run, q }: { w: Workspace; policy: Strategy; run: Run; q: number }) {
  const [view, show] = useState<Rebuilt>();
  const [loading, setLoading] = useState(false);
  const [error, fail] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const inspect = async () => {
    const ctl = new AbortController();
    pending.current = ctl;
    setLoading(true);
    fail("");
    try {
      const data = await request<Rebuilt>(
        "window",
        {
          scenario: w.plan.scenario,
          history: historyBefore(w, q, run),
          policy,
          horizon: w.plan.horizon,
          guard: w.plan.guard,
        },
        ctl.signal,
      );
      if (!ctl.signal.aborted) show(data);
    } catch (e) {
      if (!ctl.signal.aborted) fail(e instanceof Error ? e.message : "未能重建这次计划");
    } finally {
      if (!ctl.signal.aborted) setLoading(false);
    }
  };
  const row = run.periods[q],
    through = q + row.window;
  return (
    <>
      <dl className="model-stats">
        <div>
          <dt>这次安排的季度</dt>
          <dd>
            Q{q + 1}
            {through !== q + 1 && " 至 Q" + through}
          </dd>
        </div>
        <div>
          <dt>预计经营利润</dt>
          <dd>{money(row.forecast_profit!)}</dd>
        </div>
        <div>
          <dt>至少补款</dt>
          <dd>{money(row.required_cash!)}</dd>
        </div>
        <div>
          <dt>
            变量 / 限制条件
            <Tip text="包括生产量、接单上限、是否开工等未知量。文件中的固定支出另外用一个不能变化的数表示。" />
          </dt>
          <dd>
            {int(row.variables)} / {int(row.constraints)}
          </dd>
        </div>
      </dl>
      <div className="model-inputs">
        <p>
          Q{q + 1} 期初现金 <b>{money(row.events[0].balance)}</b>，将收回上季货款{" "}
          <b>{money(row.events[1].amount)}</b>。
          {policy === "protected"
            ? "按原预测计算利润，同时检查只有 " + w.plan.guard + "% 订单时的付款。"
            : policy === "guarded"
              ? "按 " + w.plan.guard + "% 的预计订单排产。"
              : "用原始订单预测排产。"}
          {q > 0 ? "只带入前 " + q + " 季的实际订单。" : "还不知道任何一季的实际订单。"}
        </p>
        {!view && (
          <button className="btn primary" onClick={inspect} disabled={loading || w.busy}>
            {loading ? <LoaderCircle size={16} className="spin" /> : <FileCode2 size={16} />}
            {loading ? "正在复算…" : "复算并查看模型"}
          </button>
        )}
      </div>
      {error && (
        <div className="notice alert" role="alert">
          {error}
        </div>
      )}
      {view && <ForecastTable data={view} original={run} q={q} />}
      <div className="panel-foot">
        <span>
          HiGHS · {policies[policy]}全程用时 {int(run.summary.elapsed_ms)} 毫秒。
          {w.origin === "example"
            ? "原记录来自构建环境，复算在当前浏览器中完成。"
            : w.origin === "browser"
              ? "由当前浏览器计算。"
              : "内置案例可复用首次计算的记录。"}
        </span>
      </div>
    </>
  );
}

export function WindowInspector({ w }: { w: Workspace }) {
  const [policy, select] = useState<Strategy>(strategies.find((p) => w.active === p) ?? "rolling");
  const [q, change] = useState(w.q);
  const run = w.results[policy]!;
  return (
    <section className="panel window-inspector">
      <div className="panel-head">
        <h2>还原一次排产决定</h2>
        <div className="model-controls">
          <label>
            方法
            <select
              aria-label="复算决策方法"
              value={policy}
              onChange={(e) => select(e.target.value as Strategy)}
            >
              {strategies
                .filter((k) => w.results[k])
                .map((k) => (
                  <option key={k} value={k}>
                    {policies[k]}
                  </option>
                ))}
            </select>
          </label>
          <label>
            起始季度
            <select aria-label="复算起始季度" value={q} onChange={(e) => change(+e.target.value)}>
              {run.periods.map((p, i) => (
                <option key={p.q} value={i}>
                  Q{p.q}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <WindowBody key={policy + q} w={w} policy={policy} run={run} q={q} />
    </section>
  );
}
