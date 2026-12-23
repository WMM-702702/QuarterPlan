import { useState, useRef, useEffect, type FormEvent, type ReactNode } from "react";
import {
  Download,
  SlidersHorizontal,
  RotateCcw,
  CheckCircle2,
  ArrowRight,
  Play,
  BookOpenText,
} from "lucide-react";
import records from "../data/funding.json";
import { int, money, request, saveFile } from "./domain";
import { Segment, Numeric } from "./ui";
import "./funding.css";

type Example = (typeof records)[number];
type Plans = Example["plans"];
type Input = Example["case"];
type Mode = keyof Plans;
type Plan = Plans["both"];
const modes: [Mode, string][] = [
  ["none", "不周转"],
  ["loan", "只借款"],
  ["discount", "只提前收款"],
  ["both", "两者可组合"],
];
const sums = (p: Plan) =>
  p.rows.reduce(
    (a, r) => [a[0] + r.borrowed, a[1] + r.face, a[2] + r.interest, a[3] + r.fee],
    [0, 0, 0, 0],
  );

function exportBook(plans: Plans, input: Input) {
  const rows = [
    [
      "方案",
      "季度",
      "期初余额",
      "到期收款",
      "借款本金",
      "预付利息",
      "提前收款面额",
      "贴现费",
      "经营净收支",
      "归还本金",
      "未还本金",
      "季末余额",
      "季末留款要求",
      "全程最少缺口",
      "六季费用",
      "提前收款明细（到期季:面额/费用）",
    ],
  ];
  for (const [key, name] of modes) {
    const p = plans[key];
    for (const r of p.rows)
      rows.push(
        [
          name,
          "Q" + r.q,
          r.opening,
          r.collected,
          r.borrowed,
          r.interest,
          r.face,
          r.fee,
          r.net,
          r.principal,
          r.debt,
          r.closing,
          input.reserve,
          p.gap,
          p.cost,
          r.bills.map((b) => "Q" + b.due + ":" + b.face + "/" + b.fee).join("; "),
        ].map(String),
      );
  }
  saveFile(
    "QuarterPlan-资金周转.csv",
    "\ufeff" + rows.map((r) => r.join(",")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}

function Explain({ plan, reserve }: { plan: Plan; reserve: number }) {
  const steps = plan.rows.filter((r) => r.borrowed || r.face || r.principal);
  return (
    <div className="fund-notes">
      {steps.map((r) => (
        <p key={r.q}>
          <b>Q{r.q}</b>{" "}
          {[
            r.borrowed
              ? "借入 " +
                money(r.borrowed) +
                "，扣息后到账 " +
                money(r.borrowed - r.interest) +
                "，Q" +
                (r.q + 3) +
                " 归还"
              : "",
            ...r.bills.map(
              (b) => "提前收回 Q" + b.due + " 货款 " + money(b.face) + "，付费 " + money(b.fee),
            ),
            r.principal ? "归还本金 " + money(r.principal) : "",
          ]
            .filter(Boolean)
            .join("；")}
          。
        </p>
      ))}
      <p className={plan.gap ? "fund-short" : "fund-ok"}>
        <b>Q{plan.low}</b> 季末余额最低，为 {money(plan.rows[plan.low - 1].closing)}。
        {plan.gap
          ? "要留足 " + money(reserve) + "，期初还差 " + money(plan.gap) + "。表中未补入这笔钱。"
          : "六季均满足留款要求。"}
      </p>
    </div>
  );
}

export function Funding({ progress }: { progress: (cancel: () => void) => ReactNode }) {
  const [index, setIndex] = useState(0);
  const [mode, select] = useState<Mode>("both");
  const [input, update] = useState<Input>(records[0].case);
  const [draft, edit] = useState<Input | null>(null);
  const [plans, setPlans] = useState<Plans>(records[0].plans);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);
  function preset(i: number) {
    setIndex(i);
    update(records[i].case);
    setPlans(records[i].plans);
    edit(null);
    select("both");
    setError("");
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft || loading) return;
    const c = new AbortController();
    ctrl.current = c;
    setLoading(true);
    setError("");
    try {
      const next = await request<Plans>("funding", draft, c.signal);
      if (!c.signal.aborted) {
        update(draft);
        setPlans(next);
        edit(null);
        select("both");
      }
    } catch (err) {
      if (!c.signal.aborted) setError(err instanceof Error ? err.message : "计算失败，请检查金额");
    } finally {
      setLoading(false);
    }
  }
  const selected: Plan = plans[mode];
  const original = input === records[index].case;
  const [, , interest, fees] = sums(selected);
  const maxCost = Math.max(1, ...modes.map(([k]) => plans[k].cost));
  return (
    <>
      <div className="page-header fund-header">
        <h1>资金周转</h1>
        <Segment
          title="周转练习"
          value={index}
          options={records.map((v, i) => [i, v.name])}
          onChange={(i) => {
            if (!loading) preset(i);
          }}
        />
      </div>
      <section className="panel fund-input">
        <div className="fund-intro">
          <div>
            <h2>
              {draft
                ? "调整收支（元）"
                : original
                  ? records[index].question
                  : "自定义收支 · 六季资金计划"}
            </h2>
            {!draft && (
              <p className="fund-summary">
                <span>期初 {money(input.cash)}</span>
                <span>季末至少留 {money(input.reserve)}</span>
                <span>可借 {money(input.limit)}</span>
                <span>应收 {money(input.due.reduce((a, b) => a + b, 0))}</span>
              </p>
            )}
          </div>
          {!draft && (
            <div className="fund-actions">
              {!original && (
                <button
                  className="icon"
                  title="恢复原题"
                  aria-label="恢复原题"
                  onClick={() => preset(index)}
                >
                  <RotateCcw size={16} />
                </button>
              )}
              <button className="btn" onClick={() => edit(input)}>
                <SlidersHorizontal size={16} />
                调整收支
              </button>
            </div>
          )}
        </div>
        {draft && (
          <form onSubmit={submit}>
            <fieldset disabled={loading}>
              <div className="fund-fields">
                {(
                  [
                    ["cash", "期初余额"],
                    ["reserve", "季末至少留"],
                    ["limit", "可借上限"],
                  ] as const
                ).map(([k, n]) => (
                  <label key={k}>
                    {n}
                    <Numeric
                      label={n}
                      value={draft[k]}
                      max={k === "limit" ? 200000 : undefined}
                      set={(v) => edit({ ...draft, [k]: v })}
                    />
                  </label>
                ))}
              </div>
              {(["net", "due"] as const).map((k) => (
                <div key={k}>
                  <h3>
                    {k === "net"
                      ? "每季经营净收支（支出多于收入时填负数，不含下列货款）"
                      : "期初已有的应收货款，按到期季填写"}
                  </h3>
                  <div className="fund-fields">
                    {draft[k].map((v, i) => {
                      const q = "Q" + (i + (k === "net" ? 1 : 2));
                      return (
                        <label key={q}>
                          {q}
                          <Numeric
                            value={v}
                            min={k === "net" ? -100000000 : 0}
                            label={q + (k === "net" ? "经营净收支" : "应收货款")}
                            set={(n) =>
                              edit({ ...draft, [k]: draft[k].map((a, j) => (i === j ? n : a)) })
                            }
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
              {error && (
                <p role="alert" className="fund-short">
                  {error}
                </p>
              )}
              <div className="fund-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    edit(null);
                    setError("");
                  }}
                >
                  取消
                </button>
                <button type="submit" className="btn primary">
                  <Play size={14} />
                  比较四种方案
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </section>
      {!draft && (
        <>
          <section className="panel fund-compare">
            <div className="panel-head">
              <h2>
                方案对比 <small>单位：元</small>
              </h2>
              <button className="btn compact" onClick={() => exportBook(plans, input)}>
                <Download size={15} />
                导出流水
              </button>
            </div>
            <div className="table-wrap">
              <table aria-label="周转方案对比">
                <thead>
                  <tr>
                    <th>方案</th>
                    <th>资金缺口</th>
                    <th>总费用</th>
                    <th>借款本金</th>
                    <th>提前收款面额</th>
                    <th>Q6 余额</th>
                  </tr>
                </thead>
                <tbody>
                  {modes.map(([k, name]) => {
                    const p = plans[k],
                      [loans, face] = sums(p);
                    return (
                      <tr key={k} className={mode === k ? "chosen" : ""} onClick={() => select(k)}>
                        <td>
                          <button aria-pressed={mode === k} onClick={() => select(k)}>
                            {mode === k ? <CheckCircle2 size={15} /> : <ArrowRight size={15} />}
                            {name}
                          </button>
                        </td>
                        <td className={p.gap ? "fund-short" : "fund-ok"}>
                          {p.gap ? int(p.gap) : "无缺口"}
                        </td>
                        <td>
                          <div className="fund-cost">
                            <span style={{ width: (76 * p.cost) / maxCost + "px" }} />
                            {int(p.cost)}
                          </div>
                        </td>
                        <td>{int(loans)}</td>
                        <td>{int(face)}</td>
                        <td>{int(p.closing)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="panel-foot">
              先让六季中最大的资金缺口尽量小，再选利息和贴现费合计最低的方案。
            </div>
          </section>
          <section className="panel fund-ledger" aria-live="polite">
            <div className="panel-head">
              <h2>{modes.find(([k]) => k === mode)?.[1]} · 逐季流水</h2>
              <span>
                利息 {money(interest)}　贴现费 {money(fees)}
              </span>
            </div>
            <div className="table-wrap">
              <table aria-label="资金周转逐季流水">
                <thead>
                  <tr>
                    {[
                      "季度",
                      "期初余额",
                      "到期收款",
                      "借款到账",
                      "提前到账",
                      "经营净收支",
                      "归还本金",
                      "季末余额",
                    ].map((n) => (
                      <th key={n}>{n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {selected.rows.map((r) => (
                    <tr key={r.q}>
                      <td>Q{r.q}</td>
                      {[
                        r.opening,
                        r.collected,
                        r.borrowed - r.interest,
                        r.face - r.fee,
                        r.net,
                        -r.principal,
                      ].map((n, i) => (
                        <td key={i} className={!n ? "fund-zero" : i === 2 || i === 3 ? "fund-ok" : ""}>
                          {n ? int(n) : "·"}
                        </td>
                      ))}
                      <td className={r.closing < input.reserve ? "fund-short" : ""}>
                        <strong>{int(r.closing)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Explain plan={selected} reserve={input.reserve} />
          </section>
        </>
      )}
      <details className="fund-rules">
        <summary>
          <BookOpenText size={16} /> 手环模板的规则与练习假设
        </summary>
        <p>
          普通借款期限 3 季，利息 5% 先扣，到期季末还本金，同时在借最多 20 万元。提前收回应收款叫贴现，早
          1、2、3、4 季分别收取面额的 3%、6%、8%、10%。未提前收的部分在到期季初到账。
        </p>
        <p>
          本题金额自拟。借款与贴现每份 1,000 元，只用期初已有的应收款；Q1 至 Q3 可借，Q6
          结束前还清，不用紧急贷款。每季按净收支结算，只检查季末留款。
        </p>
        <p>
          来源：
          <a
            href="http://www.xcbds.com/cyds/article/detail_view?id=586"
            target="_blank"
            rel="noreferrer"
          >
            《创业之星》公开练习材料
          </a>
          ，智能手环模板第 3、4、16 页，操作手册第 7 页。
        </p>
      </details>
      {loading && progress(() => ctrl.current?.abort())}
    </>
  );
}
