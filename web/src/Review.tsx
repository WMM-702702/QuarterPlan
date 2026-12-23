import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Minus,
  Plus,
  Undo2,
  Download,
  History,
  LoaderCircle,
  RotateCw,
  Wallet,
} from "lucide-react";
import {
  int,
  money,
  policies,
  request,
  saveFile,
  toManual,
  type Action,
  type Workspace,
} from "./domain";
import { tableText } from "./planTable";
import { currentProgress, inBrowser, subscribeLoad } from "./transport";
import { ProductTag, Tip } from "./ui";
import "./review.css";

type Settlement = { profit: number; cash: number; gap: number };
type Contrast = {
  q: number;
  free: Settlement;
  fixed: Settlement;
  sales: { spot: number; credit: number; margin: number }[];
  saved: { setup: number; holding: number; writeoff: number };
};

type LockedOrder = { caps: number[]; points: [number, number][] };
type OrderTest = { spot: number; free: LockedOrder; fixed: LockedOrder };

type Step = {
  q: number;
  before: number;
  after: number;
  effect: number;
  alternative: null | {
    cash: number;
    gap: number;
    profit: number;
    actions: Action[][];
    contrast: Contrast[];
    last_order: OrderTest | null;
  };
};
type Trace = {
  mode: "gap" | "profit";
  profit: number;
  gap: number;
  first_gap: number | null;
  initial: number;
  total: number;
  steps: Step[];
};

function Quantity({ old, next }: { old: number; next: number }) {
  return (
    <span className="review-change">
      {old === next ? (
        int(old)
      ) : (
        <>
          <span>{int(old)}</span>
          <ArrowRight size={13} aria-label="改为" />
          <b>{int(next)}</b>
        </>
      )}
    </span>
  );
}

function AmountChange({ amount }: { amount: number }) {
  return (
    <b className={amount > 0 ? "positive" : amount < 0 ? "negative" : ""}>
      {amount > 0 ? "+" : ""}
      {money(amount)}
    </b>
  );
}

function LastOrder({ test, w, q }: { test: OrderTest; w: Workspace; q: number }) {
  const [pct, change] = useState(test.spot);
  const s = w.plan.scenario;
  const market = s.periods.at(-1)!;
  const [a, gapA] = test.fixed.points[pct],
    [b, gapB] = test.free.points[pct];
  const loss = s.products
    .map((p, i) => {
      const units = (rate: number) => Math.floor((market.demands[i].spot * rate) / 100);
      const extra = (rate: number) =>
        Math.min(units(rate), test.free.caps[i]) - Math.min(units(rate), test.fixed.caps[i]);
      const count = extra(pct) - extra(test.spot);
      return {
        name: p.name,
        from: extra(test.spot),
        to: extra(pct),
        units: units(pct),
        count,
        amount: count * (p.spot_price + p.holding),
        price: p.spot_price,
        holding: p.holding,
      };
    })
    .filter((x) => x.count);
  return (
    <section className="tail-order" aria-label="两份固定计划的末季对照">
      <div className="tail-tools">
        <label htmlFor="tail-spot">Q{s.periods.length} 现款订单占预测的比例</label>
        <div className="tail-step">
          <button
            className="icon"
            disabled={!pct}
            onClick={() => change(pct - 1)}
            title="减少 1 个百分点"
            aria-label="末季现款减少一个百分点"
          >
            <Minus size={15} />
          </button>
          <output htmlFor="tail-spot">{pct}%</output>
          <button
            className="icon"
            disabled={pct === 200}
            onClick={() => change(pct + 1)}
            title="增加 1 个百分点"
            aria-label="末季现款增加一个百分点"
          >
            <Plus size={15} />
          </button>
          <button
            className="icon"
            onClick={() => change(test.spot)}
            disabled={pct === test.spot}
            title={"恢复原订单 " + test.spot + "%"}
            aria-label="恢复末季现款订单"
          >
            <Undo2 size={15} />
          </button>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={200}
        step={1}
        value={pct}
        id="tail-spot"
        aria-valuetext={pct + "%"}
        onChange={(e) => change(+e.target.value)}
      />
      <div className="tail-marks">
        <span>0%</span>
        <span>100%</span>
        <span>200%</span>
      </div>
      <div className="tail-summary" aria-live="polite">
        <div>
          <small>保留 Q{q} · 全期利润</small>
          <b>{money(a)}</b>
          <span className={gapA ? "negative" : ""}>{gapA ? "缺 " + money(gapA) : "能付清"}</span>
        </div>
        <div>
          <small>重排 Q{q} · 全期利润</small>
          <b>{money(b)}</b>
          <span className={gapB ? "negative" : ""}>{gapB ? "缺 " + money(gapB) : "能付清"}</span>
        </div>
        <div>
          <small>{gapA || gapB ? "测算利润差" : "全期利润差"}</small>
          <AmountChange amount={b - a} />
          <span>
            {gapA || gapB
              ? "存在资金缺口"
              : b === a
                ? "利润相同"
                : b > a
                  ? "重排后更高"
                  : "保留原决定更高"}
          </span>
        </div>
      </div>
      <p>两份计划都已锁定，只改最后一季的现款订单。赊销和更早的订单不变。</p>
      {pct !== test.spot &&
        (loss.length ? (
          loss.map((x) => (
            <div key={x.name} className="tail-effect">
              <span>
                {x.name} 的现款订单为 {int(x.units)} 件。
                {x.from > 0 && x.to === 0 ? (
                  <>重排后原本多卖 {int(x.from)} 件，现在两边卖得一样多。</>
                ) : (
                  <>
                    两份计划的现款销量差由 {int(x.from)} 件变为 {int(x.to)} 件。
                  </>
                )}
                每件货款 {money(x.price)}，仓储费 {money(x.holding)}。
              </span>
              <AmountChange amount={x.amount} />
            </div>
          ))
        ) : (
          <p>两份计划的现款销量差没变，利润差也不变。</p>
        ))}
    </section>
  );
}

function SettlementComparison({ step, gap, w }: { step: Step; gap: boolean; w: Workspace }) {
  const rows = step.alternative!.contrast;
  const diff = (row: Contrast) =>
    gap ? row.fixed.gap - row.free.gap : row.free.profit - row.fixed.profit;
  const [index, select] = useState(() =>
    rows.reduce((pick, row, i) => (Math.abs(diff(row)) > Math.abs(diff(rows[pick])) ? i : pick), 0),
  );
  const row = rows[index];
  const field = gap ? "gap" : "profit";
  const units = (channel: string, n: number) =>
    !n ? "" : channel + (n < 0 ? "少卖 " : "多卖 ") + int(Math.abs(n)) + " 件";
  const label = gap ? "缺口" : "利润";
  const costs = { setup: "开工费", holding: "仓储费", writeoff: "期末库存损失" };
  const feeKeys = (Object.keys(costs) as Array<keyof typeof costs>).filter((k) => row.saved[k] !== 0);
  const margin = rows.reduce((sum, r) => sum + r.sales.reduce((v, c) => v + c.margin, 0), 0);
  return (
    <details className="settle-contrast">
      <summary>
        <ChevronDown size={16} />
        <span>
          {gap ? "缺口为何增加 " : "利润差 "}
          {money(step.effect)}
          {gap ? "？" : "，分别出在哪几季？"}
        </span>
        {!gap && (
          <span className="settle-callout">
            销售毛利 <AmountChange amount={margin} /> · 费用影响{" "}
            <AmountChange amount={step.effect - margin} />
          </span>
        )}
      </summary>
      <p className="settle-basis">
        只改变 Q{step.q} 能否重新安排。此前的决定相同，此后都按已知订单重排。
        {gap ? "补款取全期最大缺口，不能把各季缺口相加。" : "销售毛利是收入扣掉已售产品成本后的金额。"}
      </p>
      <div className="settle-body">
        <div className="settle-list" role="group" aria-label="锁定前后逐季结算">
          <div className="settle-line">
            <span>季度</span>
            <span>固定 Q{step.q}</span>
            <span>可改 Q{step.q}</span>
            <span>{gap ? "缺口缩小" : "利润差"}</span>
            <span />
          </div>
          {rows.map((r, i) => (
            <button
              key={r.q}
              className="settle-line"
              aria-label={"核对 Q" + r.q + label + "明细"}
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              <b>Q{r.q}</b>
              <span>{money(r.fixed[field])}</span>
              <span>{money(r.free[field])}</span>
              <AmountChange amount={diff(r)} />
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
        <div className="settle-reasons" aria-live="polite">
          <h3>
            Q{row.q} · {gap ? "缺口缩小" : "利润变化"}
            <AmountChange amount={diff(row)} />
          </h3>
          {gap ? (
            <p>
              本季缺口从 {money(row.fixed.gap)} 变为 {money(row.free.gap)}。
            </p>
          ) : (
            <>
              {row.sales.map((change, i) =>
                change.spot || change.credit ? (
                  <div key={i}>
                    <span>
                      {w.plan.scenario.products[i].name}
                      <small>
                        {[units("现款", change.spot), units("赊销", change.credit)]
                          .filter(Boolean)
                          .join("，")}
                      </small>
                    </span>
                    <AmountChange amount={change.margin} />
                  </div>
                ) : null,
              )}
              {feeKeys.map((k) => (
                <div key={k}>
                  <span>
                    {costs[k]}
                    {row.saved[k] > 0 ? "减少" : "增加"}
                  </span>
                  <AmountChange amount={row.saved[k]} />
                </div>
              ))}
              {!feeKeys.length && row.sales.every((s) => !s.spot && !s.credit) && (
                <p>两种排法的实际销量和各项费用相同。</p>
              )}
            </>
          )}
          <p className="settle-cash">
            季末现金：{money(row.fixed.cash)} → {money(row.free.cash)}
          </p>
        </div>
      </div>
      {step.alternative!.last_order && (
        <LastOrder test={step.alternative!.last_order} w={w} q={step.q} />
      )}
    </details>
  );
}

function Alternative({ w, step, gap }: { w: Workspace; step: Step; gap: boolean }) {
  const [offset, set] = useState(0);
  const alt = step.alternative,
    t = step.q - 1;
  const original = w.run.periods[t + offset];
  const cash = () => {
    w.setQ(t + offset);
    w.navigate("cash");
  };
  const ledger = (
    <button type="button" className="link" onClick={cash}>
      <Wallet size={15} />
      原方案流水
      <ChevronRight size={14} />
    </button>
  );
  if (!alt)
    return (
      <section className="panel review-alternative">
        <div className="panel-head">
          <h2>
            Q{step.q} · {gap ? "没有新增不可避免的缺口" : "利润上限不变"}
          </h2>
          {ledger}
        </div>
        <p className="inset note">
          {gap
            ? "锁定本季决定前后，全期至少要补的金额相同。实际付款时点仍可能在本季。"
            : "锁定本季决定后，后续季度仍可达到相同的全期利润。"}
        </p>
      </section>
    );
  const actions = toManual(w.run),
    alternative = alt.actions[offset];
  const download = () => {
    const rows = [...actions.slice(0, t), ...alt.actions];
    saveFile(
      "QuarterPlan-事后重排-Q" + step.q + ".tsv",
      "\ufeff" + tableText(w.plan.scenario, rows),
      "text/tab-separated-values;charset=utf-8",
    );
  };
  return (
    <section className="panel review-alternative">
      <div className="panel-head">
        <h2>从 Q{step.q} 起重新安排</h2>
        <button
          type="button"
          className="btn compact"
          onClick={download}
          title="保留更早季度，导出含全部季度的事后参考方案"
        >
          <Download size={15} />
          下载重排表
        </button>
      </div>
      <SettlementComparison w={w} step={step} gap={gap} />
      <div className="review-context">
        <div>
          {t ? "保留前 " + t + " 季的决定。" : "从初始库存和现金开始。"}若已知后续实际订单，
          {gap ? "全期最低缺口" : "全期最高利润"}为 <b>{money(step.before)}</b>。锁定原 Q{step.q}{" "}
          决定后，{gap ? "缺口增至" : "上限降至"} <b>{money(step.after)}</b>。
        </div>
        <label>
          查看
          <select aria-label="查看重排季度" value={offset} onChange={(e) => set(+e.target.value)}>
            {alt.actions.map((_, i) => (
              <option key={i} value={i}>
                Q{step.q + i}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-wrap">
        <table className="review-table">
          <thead>
            <tr>
              <th>Q{step.q + offset} · 产品</th>
              <th>生产量</th>
              <th>现款上限</th>
              <th>赊销上限</th>
            </tr>
          </thead>
          <tbody>
            {alternative.map((a, i) => {
              const old = actions[t + offset][i];
              return (
                <tr key={i}>
                  <td>
                    <ProductTag name={w.plan.scenario.products[i].name} index={i} />
                  </td>
                  {(["make", "spot", "credit"] as const).map((k, j) => (
                    <td key={k}>
                      <small>{["生产量", "现款上限", "赊销上限"][j]}</small>
                      <Quantity old={old[k]} next={a[k]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="panel-foot">
        <span>
          Q{step.q + offset} 季末现金：原方案 {money(original.cash)}，重排后{" "}
          {money(alt.contrast[offset].free.cash)}。
          {alt.actions.length > 1 ? "差额包含后续最优安排的影响。" : ""}
        </span>
        {ledger}
      </div>
    </section>
  );
}

function Breakdown({ w, r }: { w: Workspace; r: Trace }) {
  const largest = r.steps.reduce((a, b) => (b.effect > a.effect ? b : a));
  const [chosen, select] = useState(largest.q);
  const gap = r.mode === "gap",
    step = r.steps[chosen - 1];
  const label = gap ? "最低缺口" : "利润上限";
  return (
    <>
      <section className="panel review-impact">
        <div className="panel-head">
          <h2>{gap ? "缺口是在哪一季形成的？" : "哪一季的决定限制了最终利润？"}</h2>
          <span className="muted">{policies[w.active]} · 单位：元</span>
        </div>
        <div className="review-totals">
          <div>
            <span>{gap ? "实际最大缺口" : "实际全期利润"}</span>
            <strong>{money(gap ? r.gap : r.profit)}</strong>
          </div>
          <div>
            <span>{gap ? "从头重排的最低缺口" : "从头重排的利润上限"}</span>
            <strong>{money(r.initial)}</strong>
          </div>
          <div>
            <span>
              {gap ? "可以避免的缺口" : "与上限的差额"}{" "}
              <Tip
                text={
                  gap
                    ? "用原方案的最大缺口，减去事先知道所有订单时仍免不了的缺口。"
                    : "知道全部实际订单、满足同样资金限制时，最高能取得的利润减去实际利润。"
                }
              />
            </span>
            <strong>{money(r.total)}</strong>
          </div>
        </div>
        <div className="review-timing" role="group" aria-label="逐季锁定决定后的变化">
          <div className="review-columns">
            <span>锁定至</span>
            <span>{gap ? "新增缺口" : "上限减少"}</span>
            <span>锁定前{label}</span>
            <span>锁定后{label}</span>
            <span>本季影响</span>
            <span />
          </div>
          {r.steps.map((item) => (
            <button
              type="button"
              key={item.q}
              aria-label={"锁定至 Q" + item.q + "，本季影响 " + int(item.effect) + " 元"}
              aria-pressed={item === step}
              onClick={() => select(item.q)}
            >
              <b>Q{item.q}</b>
              <span className="review-meter">
                <i style={{ width: (100 * item.effect) / Math.max(1, r.total) + "%" }} />
              </span>
              <span>{money(item.before)}</span>
              <span>{money(item.after)}</span>
              <strong>{money(item.effect)}</strong>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
        <div className="panel-foot">
          <span>
            {gap ? "原方案在 Q" + r.first_gap + " 首次出现资金缺口。" : ""}
            {r.total
              ? "影响最大的是 Q" +
                largest.q +
                "，" +
                (gap ? "最低缺口增加 " : "利润上限减少 ") +
                money(largest.effect) +
                "。"
              : gap
                ? "即使从头重排，仍需要相同金额的额外资金。"
                : "当前方案已达到这批订单的全期最优利润。"}
          </span>
        </div>
      </section>
      <Alternative key={chosen} w={w} step={step} gap={gap} />
    </>
  );
}

export function Review({ w }: { w: Workspace }) {
  const [result, show] = useState<Trace>();
  const [pending, setPending] = useState(false);
  const [error, fail] = useState("");
  const controller = useRef<AbortController | null>(null);
  const stage = useSyncExternalStore(subscribeLoad, currentProgress);
  useEffect(() => () => controller.current?.abort(), []);
  const run = async () => {
    controller.current?.abort();
    const ctl = new AbortController();
    controller.current = ctl;
    setPending(true);
    fail("");
    try {
      const result = await request<Trace>(
        "review",
        { scenario: w.plan.scenario, shocks: w.plan.shocks, manual: toManual(w.run) },
        ctl.signal,
      );
      if (!ctl.signal.aborted) show(result);
    } catch (e) {
      if (!ctl.signal.aborted) fail(e instanceof Error ? e.message : "无法完成事后复盘");
    } finally {
      if (!ctl.signal.aborted) setPending(false);
    }
  };
  const risk = w.run.summary.gap > 0;
  return (
    <>
      <section className="panel review-open">
        <div className="panel-head">
          <h2>按实际订单回看每次决定</h2>
          {pending ? (
            <button
              className="btn compact"
              onClick={() => {
                controller.current?.abort();
                setPending(false);
              }}
            >
              <LoaderCircle size={15} className="spin" />
              {inBrowser ? "取消复盘" : "停止等待"}
            </button>
          ) : (
            <button
              className={"btn compact" + (result ? "" : " primary")}
              disabled={w.busy}
              onClick={() => void run()}
            >
              {result ? <RotateCw size={15} /> : <History size={16} />}
              {result ? "重新复盘" : "开始复盘"}
            </button>
          )}
        </div>
        <p className="note inset">
          复盘时已知全部实际订单。先从头重排，再逐季固定原决定，重新计算剩余季度。
          {risk
            ? "比较每固定一季，全期至少要补的钱增加了多少。"
            : "比较每固定一季，全期能赚的最高利润减少了多少。"}
        </p>
        {pending && (
          <div className="review-pending" role="status">
            {stage?.policy === "hindsight"
              ? "正在核对 Q" + ((stage.done ?? 0) + 1) + " / " + stage.total
              : (stage?.stage ?? "正在求解后续季度并核对现金和库存…")}
          </div>
        )}
        {error && (
          <div className="notice alert" role="alert">
            {error}
          </div>
        )}
      </section>
      {result ? (
        <Breakdown r={result} w={w} />
      ) : (
        <section className="panel initial-review">
          <div className="panel-head">
            <h2>原方案逐季记录</h2>
            <span className="muted">{policies[w.active]}</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>季度</th>
                  <th>产量</th>
                  <th>实际交付</th>
                  <th>本季利润</th>
                  <th>季末现金</th>
                  <th>资金缺口</th>
                </tr>
              </thead>
              <tbody>
                {w.run.periods.map((r) => (
                  <tr key={r.q}>
                    <td>Q{r.q}</td>
                    <td>{int(r.items.reduce((n, a) => n + a.make, 0))}</td>
                    <td>{int(r.items.reduce((n, a) => n + a.spot + a.credit, 0))}</td>
                    <td>{money(r.profit)}</td>
                    <td>{money(r.cash)}</td>
                    <td className={r.gap ? "negative strong" : ""}>{r.gap ? money(r.gap) : "无缺口"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="panel-foot">
            <span>
              累计利润 {money(w.run.summary.profit)}，全期最大资金缺口 {money(w.run.summary.gap)}。
            </span>
          </div>
        </section>
      )}
    </>
  );
}
