import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CircleCheck,
  ClipboardList,
  Download,
  ImageDown,
  RotateCcw,
  Send,
  TriangleAlert,
  X,
} from "lucide-react";
import { int, money, policies, saveFile, type Plan, type Scenario } from "./domain";
import { ProductTag, Segment } from "./ui";
import {
  fixed,
  manualPlan,
  methods,
  played,
  restore,
  summary,
  turningPoint,
  type Game,
  type Method,
  type Offer,
  type SeasonBook,
  type Course,
} from "./seasonTree";
import { seasonImage } from "./seasonImage";

import url from "../data/seasons.json?url";
import "./seasons.css";

type Props = {
  n: number;
  busy: boolean;
  review: (next: Plan) => Promise<void>;
  notify: (text: string) => void;
};
type ScreenProps = Props & { book: SeasonBook; g: Game };
type Basis = "normal" | "stress";
const short: Record<Method, string> = {
  single: "只算这季",
  rolling: "按预测排产",
  guarded: "按八成排产",
  protected: "现金保护",
};
const detail: Record<Method, string> = {
  single: "只考虑本季利润，不为后面几季专门备货。",
  rolling: "按原预测规划至多三季，只执行第一季的安排。",
  guarded: "先把两类订单都调到预测的八成，再规划至多三季。",
  protected: "按原预测争取利润，同时核算订单只有八成时的资金需求。",
};
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const label = (o: Offer) => short[o.methods[0]];
const signed = (n: number) => (n > 0 ? "+" + money(n) : money(n));

export function Seasons(props: Props) {
  const [book, setBook] = useState<SeasonBook>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    fail(false);
    fetch(url, { signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data: SeasonBook = await r.json();
        if (!data.games?.length) throw Error();
        if (!ctl.signal.aborted) setBook(data);
      })
      .catch(() => {
        if (!ctl.signal.aborted) fail(true);
      });
    return () => ctl.abort();
  }, [attempt]);
  if (error)
    return (
      <div className="notice">
        未能读取四季练习。
        <button className="link" onClick={() => retry(attempt + 1)}>
          重新加载
        </button>
      </div>
    );
  if (!book)
    return (
      <div className="notice" role="status">
        正在准备四季订单…
      </div>
    );
  const g = book.games[props.n];
  return <Round key={g.id} book={book} g={g} {...props} />;
}

function Round(props: ScreenProps) {
  const { g, n, book, notify } = props;
  const key = "quarterplan.seasons.v1." + g.id;
  const [session, setSession] = useState<Course>(() => {
    try {
      return restore(g, localStorage.getItem(key));
    } catch {
      return restore(g, null);
    }
  });
  const [confirm, ask] = useState(false);
  const { trail, reveal } = session;
  const t = trail.length - (reveal ? 1 : 0);
  const end = t === g.shocks.length;
  const record = played(g, trail);
  const change = (next: Course) => {
    setSession(next);
    ask(false);
    try {
      if (!next.trail) localStorage.removeItem(key);
      else localStorage.setItem(key, next.trail + (next.reveal ? "!" : ""));
    } catch {
      notify("此浏览器无法保存练习进度");
    }
    window.scrollTo(0, 0);
  };
  return (
    <>
      <div className="season-strip">
        <strong>第 {n + 1} 组 · 旺季备货</strong>
        <ol aria-label="经营进度">
          {g.shocks.map((_, i) => (
            <li
              key={i}
              aria-current={t === i ? "step" : undefined}
              className={record[i] ? "settled" : ""}
            >
              {record[i] && <Check size={13} />}Q{i + 1}
            </li>
          ))}
        </ol>
        {trail &&
          (confirm ? (
            <div className="season-reset">
              <button className="link negative" onClick={() => change({ trail: "", reveal: false })}>
                确认重来
              </button>
              <button className="icon" aria-label="取消重来" onClick={() => ask(false)}>
                <X size={15} />
              </button>
            </div>
          ) : (
            <button className="link" onClick={() => ask(true)}>
              <RotateCcw size={14} />
              重来
            </button>
          ))}
      </div>
      {end ? (
        <Final {...props} trail={trail} />
      ) : reveal ? (
        <Settlement
          g={g}
          s={book.scenario}
          trail={trail}
          next={() => change({ trail, reveal: false })}
        />
      ) : (
        <Decision
          key={trail}
          s={book.scenario}
          offers={g.nodes[trail]}
          record={record}
          submit={(i) => change({ trail: trail + i, reveal: true })}
        />
      )}
    </>
  );
}

function Outlook({ s, t, record }: { s: Scenario; t: number; record: Offer[] }) {
  const projected = s.periods.map((q, i) => ({
    t: i,
    hours: sum(q.demands.map((d, j) => (d.spot + d.credit) * s.products[j].hours)),
    capacity: q.capacity,
  }));
  const peak = projected
    .slice(t)
    .reduce((a, b) => (a.hours - a.capacity >= b.hours - b.capacity ? a : b));
  const [product, selectProduct] = useState(0);
  const p = s.products[product];
  const scale = Math.max(...projected.flatMap((p) => [p.hours, p.capacity]));
  const cash = record.at(-1)?.actual.cash ?? s.cash;
  const due = record.at(-1)?.actual.due ?? s.receivable;
  const q = s.periods[t];
  return (
    <div className="season-aside">
      <section className="panel">
        <div className="panel-head">
          <h2>Q{t + 1} 资金安排</h2>
          <span className="muted">单位：元</span>
        </div>
        <dl className="season-finance">
          <div>
            <dt>期初现金</dt>
            <dd>{money(cash)}</dd>
          </div>
          <div>
            <dt>收回上季货款</dt>
            <dd>{signed(due)}</dd>
          </div>
          <div className="balance">
            <dt>开工前可用</dt>
            <dd>{money(cash + due)}</dd>
          </div>
          <div>
            <dt>本季固定费用</dt>
            <dd>{money(q.overhead)}</dd>
          </div>
          <div>
            <dt>季末还本</dt>
            <dd>{money(q.debt)}</dd>
          </div>
          <div>
            <dt>季末至少保留</dt>
            <dd>{money(s.reserve)}</dd>
          </div>
        </dl>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>四季订单预测</h2>
          <span className="muted">所需 / 可用工时</span>
        </div>
        <div className="season-chart">
          {projected.map((p) => (
            <div key={p.t} className={p.t < t ? "past" : p.t === t ? "now" : ""}>
              <b>Q{p.t + 1}</b>
              <div>
                <span
                  style={{ width: (100 * p.hours) / scale + "%" }}
                  className={p.hours > p.capacity ? "excess" : ""}
                />
                <i style={{ left: (100 * p.capacity) / scale + "%" }} />
              </div>
              <span>
                {int(p.hours)} / {int(p.capacity)}
              </span>
            </div>
          ))}
        </div>
        <p className="season-hint">
          {peak.hours > peak.capacity ? (
            <>
              若全部按预测交货，Q{peak.t + 1} 的订单需要 {int(peak.hours)} 小时，比当季产能多{" "}
              <b>{int(peak.hours - peak.capacity)} 小时</b>。这里还没扣掉库存。
            </>
          ) : (
            "按预测交货，剩余季度的工时够用。"
          )}
        </p>
        <details className="season-catalog">
          <summary>查看产品成本和各季订单</summary>
          <Segment<number>
            title="查看产品"
            options={s.products.map((v, j) => [j, v.name])}
            value={product}
            onChange={selectProduct}
          />
          <p>
            每件需 {p.hours} 小时，生产成本 {money(p.cost)}，每季仓储费 {money(p.holding)}
            。当季生产这款产品，另付开工费 {money(p.setup)}。
          </p>
          <table className="season-table">
            <thead>
              <tr>
                <th>预计订单</th>
                <th>现款 · {money(p.spot_price)}</th>
                <th>赊销 · {money(p.credit_price)}</th>
              </tr>
            </thead>
            <tbody>
              {s.periods.map((period, j) => (
                <tr key={j} className={j === t ? "picked" : ""}>
                  <td>Q{j + 1}</td>
                  <td>{period.demands[product].spot} 件</td>
                  <td>{period.demands[product].credit} 件</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
    </div>
  );
}

function Decision({
  s,
  offers,
  record,
  submit,
}: {
  s: Scenario;
  offers: Offer[];
  record: Offer[];
  submit: (i: number) => void;
}) {
  const t = record.length;
  const [i, pick] = useState(0);
  const [basis, setBasis] = useState<Basis>("normal");
  const selected = offers[i],
    estimate = selected[basis];
  const q = s.periods[t];
  return (
    <div className="season-layout">
      <section className="panel season-desk">
        <div className="panel-head">
          <h2>Q{t + 1} 选一份产销方案</h2>
          <Segment<Basis>
            title="预计订单量"
            value={basis}
            onChange={setBasis}
            options={[
              ["normal", "按预测"],
              ["stress", "只有八成"],
            ]}
          />
        </div>
        <p className="season-sub">
          {t === 0
            ? "经营四季，先守住每季的现金要求，再争取更高的总利润。"
            : "上季结余已带入，本季方案按新的库存和现金重新计算。"}
          提交后才知道实际订单。
        </p>
        <div className="season-options" role="group" aria-label="备选产销方案">
          <div className="offer-row labels">
            <span>备选方案</span>
            <span>预计利润</span>
            <span>季末现金</span>
            <span>余货</span>
          </div>
          {offers.map((o, k) => {
            const r = o[basis];
            return (
              <button
                key={k}
                type="button"
                aria-pressed={k === i}
                onClick={() => pick(k)}
                className="offer-row"
              >
                <strong>
                  <span className="season-radio">{k === i && <Check size={12} strokeWidth={3} />}</span>
                  {label(o)}
                </strong>
                <span>{money(r.profit)}</span>
                <span className={r.gap ? "negative" : ""}>{money(r.cash)}</span>
                <span>{int(sum(r.stock))} 件</span>
              </button>
            );
          })}
        </div>
        <div className="offer-explain">
          <p>
            {detail[selected.methods[0]]}{" "}
            {selected.methods.length > 1 && (
              <span>
                本季与
                {selected.methods
                  .slice(1)
                  .map((m) => policies[m])
                  .join("、")}
                的安排相同。
              </span>
            )}
          </p>
          {estimate.gap > 0 && (
            <p className="negative">
              <TriangleAlert size={15} />
              这批订单下需补 {money(estimate.gap)} 才能满足资金要求。
            </p>
          )}
        </div>
        <table className="season-items">
          <thead>
            <tr>
              <th>产品</th>
              <th>期初库存</th>
              <th>生产量</th>
              <th>现款上限</th>
              <th>赊销上限</th>
            </tr>
          </thead>
          <tbody>
            {selected.actions.map((a, j) => (
              <tr key={j}>
                <td>
                  <ProductTag name={s.products[j].name} index={j} />
                </td>
                <td>{record.at(-1)?.actual.stock[j] ?? s.products[j].stock}</td>
                <td>{a.make}</td>
                <td>{a.spot}</td>
                <td>{a.credit}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="season-terms">
          <span>
            占用工时{" "}
            <b>
              {selected.hours} / {q.capacity}
            </b>
          </span>
          <span>
            开工与生产 <b>{money(selected.payment)}</b>
          </span>
          <span>
            下季回款 <b>{money(estimate.due)}</b>
          </span>
        </div>
        <div className="panel-foot season-cta">
          <span>
            {t === s.periods.length - 1
              ? "末季余货按成本计损，赊销仍计收入。"
              : "未卖出的产品转入下季，每季收取仓储费。"}
          </span>
          <button className="btn primary" onClick={() => submit(i)}>
            <Send size={15} />
            提交 Q{t + 1} 方案
          </button>
        </div>
      </section>
      <Outlook s={s} t={t} record={record} />
    </div>
  );
}

function Settlement({ s, g, trail, next }: { s: Scenario; g: Game; trail: string; next: () => void }) {
  const history = played(g, trail);
  const chosen = history.at(-1)!;
  const r = chosen.actual,
    t = trail.length - 1,
    shock = g.shocks[t],
    total = summary(g, trail);
  const difference = r.profit - chosen.normal.profit;
  const stock = sum(r.stock);
  return (
    <div className="season-layout season-reveal">
      <section className="panel season-desk">
        <div className={"season-receipt" + (r.gap ? " risk" : "")} role="status">
          <div>
            <b>
              Q{t + 1} 结算 · {label(chosen)}
            </b>
            <h2>
              {r.gap ? (
                <>
                  <TriangleAlert size={21} />
                  还差 {money(r.gap)}
                </>
              ) : (
                <>
                  <CircleCheck size={21} />
                  本季资金达标
                </>
              )}
            </h2>
            <p>
              现款订单为预测的 {shock.spot}%，赊销订单为 {shock.credit}%。
            </p>
          </div>
          <img src={stock ? "./stock.webp" : "./cart.webp"} alt="" />
        </div>
        <dl className="season-metrics">
          <div>
            <dt>本季利润</dt>
            <dd>{money(r.profit)}</dd>
          </div>
          <div>
            <dt>季末现金</dt>
            <dd>{money(r.cash)}</dd>
          </div>
          <div>
            <dt>下季回款</dt>
            <dd>{money(r.due)}</dd>
          </div>
        </dl>
        <table className="season-items">
          <thead>
            <tr>
              <th>产品</th>
              <th>产量</th>
              <th>现款交货</th>
              <th>赊销交货</th>
              <th>余货</th>
            </tr>
          </thead>
          <tbody>
            {chosen.actions.map((a, i) => (
              <tr key={i}>
                <td>
                  <ProductTag name={s.products[i].name} index={i} />
                </td>
                <td>{a.make}</td>
                <td>{r.spot[i]}</td>
                <td>{r.credit[i]}</td>
                <td>{r.stock[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="season-note">
          {difference === 0 ? (
            "本季利润与预测一致。"
          ) : (
            <>
              与订单按预测兑现相比，本季{difference > 0 ? "多赚" : "少赚"}了{" "}
              <b>{money(Math.abs(difference))}</b>。
            </>
          )}
          {stock > 0
            ? t + 1 === g.shocks.length
              ? "末季剩余 " + stock + " 件，已经按成本计损。"
              : "还有 " + stock + " 件转入下季。 "
            : "本季没有余货。"}
          {r.gap > 0 && "缺口会保留在记录中，后续按实际余额继续推算。"}
        </p>
        <div className="panel-foot season-cta">
          <span>累计利润 {money(total.profit)}</span>
          <button className="btn primary" onClick={next}>
            {trail.length === g.shocks.length ? "查看四季结果" : "进入 Q" + (t + 2)}
            <ArrowRight size={15} />
          </button>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>若本季换个选择</h2>
        </div>
        <p className="season-sub">沿用相同的期初现金、库存和刚揭晓的订单。</p>
        <table className="season-table">
          <thead>
            <tr>
              <th>方案</th>
              <th>本季利润</th>
              <th>资金缺口</th>
            </tr>
          </thead>
          <tbody>
            {g.nodes[trail.slice(0, -1)].map((o, i) => (
              <tr key={i} className={o === chosen ? "picked" : ""}>
                <td>{label(o)}</td>
                <td>{money(o.actual.profit)}</td>
                <td className={o.actual.gap ? "negative" : ""}>{money(o.actual.gap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="season-hint">这张表只比较当季。不同的库存和待收货款，会改变下一季能接的订单。</p>
      </section>
    </div>
  );
}

function Final({ book, g, n, trail, busy, review, notify }: ScreenProps & { trail: string }) {
  const rows = played(g, trail),
    outcome = summary(g, trail);
  const top = summary(g, g.best);
  const { q, lost, alternative } = turningPoint(g, trail);
  const firstGap = rows.findIndex((o) => o.actual.gap > 0) + 1;
  const plan = manualPlan(book, g, trail);
  const path = played(g, alternative);
  const [drawing, setDrawing] = useState(false);
  const exportImage = async () => {
    setDrawing(true);
    try {
      const image = await seasonImage(book, n, trail, label);
      saveFile("QuarterPlan-" + g.id + "-复盘.png", image, "image/png");
    } catch {
      notify("图片未能生成，请重新尝试或导出本组方案");
    } finally {
      setDrawing(false);
    }
  };

  const exportInput = () =>
    saveFile("QuarterPlan-" + g.id + ".json", JSON.stringify(plan, null, 2), "application/json");
  return (
    <div className="season-layout season-final">
      <section className="panel season-desk">
        <div className={"season-receipt" + (outcome.gap ? " risk" : "")}>
          <div>
            <b>四季结果 · {g.id}</b>
            <h2>
              {outcome.gap ? (
                <>
                  <TriangleAlert size={21} />
                  最大资金缺口 {money(outcome.gap)}
                </>
              ) : (
                <>
                  <CircleCheck size={21} />
                  四季资金全部达标
                </>
              )}
            </h2>
            <p>
              累计经营利润 {money(outcome.profit)}，末季现金 {money(rows.at(-1)!.actual.cash)}。
            </p>
          </div>
          <img src="./cart.webp" alt="" />
        </div>
        <table className="season-table">
          <thead>
            <tr>
              <th>季度</th>
              <th>你的选择</th>
              <th>利润</th>
              <th>资金缺口</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o, i) => (
              <tr key={i} className={q === i + 1 ? "picked" : ""}>
                <td>Q{i + 1}</td>
                <td>{label(o)}</td>
                <td>{money(o.actual.profit)}</td>
                <td className={o.actual.gap ? "negative" : ""}>{money(o.actual.gap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="season-turn">
          <h3>{q ? "关键选择在 Q" + q : "已达到本组备选方案中的最高可行利润"}</h3>
          {lost === null ? (
            <p>
              首次资金不足在 Q{firstGap}。
              {q === firstGap
                ? "回到这一季换个选择，还有机会全程达标。"
                : "但在 Q" + q + " 决定后，剩下的备选方案中，就已经没有能让四季全部达标的组合了。"}
            </p>
          ) : lost > 0 ? (
            <p>
              按实际订单回看，在四季都达标的前提下，确定 Q{q} 的选择后，能拿到的最高总利润少了{" "}
              <b>{money(lost)}</b>，是影响最大的一次。
            </p>
          ) : null}
          {q > 0 && (
            <p>
              保留此前的决定，若从 Q{q} 起改选{" "}
              <b>
                {path
                  .slice(q - 1)
                  .map(label)
                  .join(" → ")}
              </b>
              ，四季都能达标，总利润 {money(summary(g, alternative).profit)}。
            </p>
          )}
        </div>
        <div className="panel-foot season-cta">
          <div className="season-files">
            <button className="link" onClick={exportImage} disabled={drawing}>
              <ImageDown size={15} />
              保存复盘图
            </button>
            <button className="link" onClick={exportInput}>
              <Download size={15} />
              导出本组方案
            </button>
          </div>
          <button className="btn primary" disabled={busy} onClick={() => void review(plan)}>
            <ClipboardList size={15} />
            带入方案对比
          </button>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>同一组订单，四季都用一种方法</h2>
        </div>
        <table className="season-table">
          <thead>
            <tr>
              <th>方法</th>
              <th>累计利润</th>
              <th>资金缺口</th>
            </tr>
          </thead>
          <tbody>
            {methods.map((m) => {
              const r = fixed(g, m);
              return (
                <tr key={m}>
                  <td title={policies[m]}>{short[m]}</td>
                  <td>{money(r.profit)}</td>
                  <td className={r.gap ? "negative" : ""}>{money(r.gap)}</td>
                </tr>
              );
            })}
            <tr className="picked">
              <td>你的组合</td>
              <td>{money(outcome.profit)}</td>
              <td>{money(outcome.gap)}</td>
            </tr>
          </tbody>
        </table>
        <p className="season-hint">
          本组有 <b>{g.count}</b> 条不同走法，<b>{g.feasible}</b>{" "}
          条全程资金达标。事后知道所有订单，在这些走法中最多可赚 <b>{money(top.profit)}</b>
          。存在资金缺口的利润只作测算。
        </p>
      </section>
    </div>
  );
}
