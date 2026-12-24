import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { int, money } from "./domain";
import {
  type Action,
  type Analysis,
  type Book,
  type Quote,
  earnings,
  market,
  reference,
  stressRivals,
  sum,
  worst,
  SCALE,
  profiles,
  marginalFloor,
} from "./market";

const colors = [
  [232, 119, 62],
  [249, 196, 130],
  [251, 238, 208],
  [187, 231, 212],
  [94, 192, 166],
  [14, 144, 123],
  [3, 84, 81],
];
function color(t: number) {
  const z = Math.max(0, Math.min(1, t)) * (colors.length - 1),
    i = Math.min(Math.floor(z), colors.length - 2);
  return (
    "rgb(" + colors[i].map((v, j) => Math.round(v + (z - i) * (colors[i + 1][j] - v))).join(",") + ")"
  );
}
type Cell = [number, number];
const ticks = (n: number, steps: number) =>
  Array.from({ length: Math.min(steps, n) + 1 }, (_, i) =>
    Math.round((n * i) / (Math.min(steps, n) || 1)),
  );
// Canvas draws one exact integer cell at a time. Axis positions and keyboard focus use the same grid.
function Surface({
  values,
  selected,
  select,
  xTitle,
  yTitle,
  name,
  ridge,
  describe,
}: {
  values: number[][];
  selected: Cell;
  select: (c: Cell) => void;
  xTitle: string;
  yTitle: string;
  name: string;
  ridge?: number[];
  describe: (c: Cell) => string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<Cell>();
  const X = values.length,
    Y = values[0].length;
  const lo = Math.min(...values.map((row) => Math.min(...row))),
    hi = Math.max(...values.map((row) => Math.max(...row)));
  const active = hover && hover[0] < X && hover[1] < Y ? hover : selected;
  const px = (a: number) => (100 * (a + 0.5)) / X,
    py = (q: number) => (100 * (q + 0.5)) / Y;
  useEffect(() => {
    const canvas = ref.current!;
    const paint = () => {
      const ratio = window.devicePixelRatio || 1;
      const w = (canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio))),
        h = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio)));
      const ctx = canvas.getContext("2d")!;
      for (let i = 0; i < X; i++)
        for (let j = 0; j < Y; j++) {
          const x = Math.round((i * w) / X),
            y = Math.round(((Y - 1 - j) * h) / Y);
          ctx.fillStyle = color(hi === lo ? 0.6 : (values[i][j] - lo) / (hi - lo));
          ctx.fillRect(x, y, Math.round(((i + 1) * w) / X) - x, Math.round(((Y - j) * h) / Y) - y);
        }
      ctx.strokeStyle = "rgba(255,255,255,.26)";
      ctx.lineWidth = ratio;
      for (let i = 1; i < X; i++) {
        ctx.beginPath();
        ctx.moveTo((i * w) / X, 0);
        ctx.lineTo((i * w) / X, h);
        ctx.stroke();
      }
      if (!ridge)
        for (let j = 1; j < Y; j++) {
          ctx.beginPath();
          ctx.moveTo(0, (j * h) / Y);
          ctx.lineTo(w, (j * h) / Y);
          ctx.stroke();
        }
      if (ridge) {
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 2 * ratio;
        ctx.setLineDash([4 * ratio, 3 * ratio]);
        ctx.beginPath();
        ridge.forEach((q, i) => {
          const y = h - Math.min(h - ratio, ((q + 0.5) * h) / Y);
          ctx.lineTo((i * w) / X, y);
          ctx.lineTo(((i + 1) * w) / X, y);
        });
        ctx.stroke();
      }
    };
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    paint();
    return () => observer.disconnect();
  }, [values, ridge, X, Y, lo, hi]);
  function cell(e: PointerEvent<HTMLCanvasElement>): Cell {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(X - 1, Math.floor(((e.clientX - r.left) * X) / r.width))),
      Math.max(0, Math.min(Y - 1, Math.floor(((r.bottom - e.clientY) * Y) / r.height))),
    ];
  }
  function key(e: KeyboardEvent<HTMLCanvasElement>) {
    const delta: Record<string, Cell> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    if (!delta[e.key]) return;
    e.preventDefault();
    setHover(undefined);
    const [dx, dy] = delta[e.key];
    select([
      Math.max(0, Math.min(X - 1, selected[0] + dx)),
      Math.max(0, Math.min(Y - 1, selected[1] + dy)),
    ]);
  }
  return (
    <div className="mk-surface">
      <div className="mk-axis">
        <span>{yTitle}</span>
        <div>
          {money(lo)}
          <i />
          {money(hi)}
        </div>
      </div>
      <div className="mk-plot">
        <canvas
          ref={ref}
          aria-label={name + "，" + describe(selected)}
          tabIndex={0}
          onPointerMove={(e) => {
            if (e.pointerType === "mouse") setHover(cell(e));
          }}
          onPointerLeave={() => setHover(undefined)}
          onPointerUp={(e) => {
            if (e.button === 0) select(cell(e));
          }}
          onKeyDown={key}
        />
        {ticks(Y - 1, 4).map((q) => (
          <span key={q} style={{ bottom: py(q) + "%" }} className="mk-ytick">
            {q}
          </span>
        ))}
        {ticks(X - 1, 6).map((a) => (
          <span key={a} style={{ left: px(a) + "%" }} className="mk-xtick">
            {a}
          </span>
        ))}
        <i className="mk-point" style={{ left: px(selected[0]) + "%", bottom: py(selected[1]) + "%" }} />
        {hover && (
          <i className="mk-cursor" style={{ left: px(active[0]) + "%", bottom: py(active[1]) + "%" }} />
        )}
      </div>
      <div className="mk-xlabel">{xTitle}</div>
      <div className="mk-readout">
        <span>{describe(active)}</span>
        <b>{money(values[active[0]][active[1]])}</b>
      </div>
    </div>
  );
}

export function EvidenceView({
  analysis,
  plan,
  choose,
}: {
  analysis: Analysis;
  plan: Quote;
  choose: (x: Action) => void;
}) {
  const { game, plans, book } = analysis;
  const options = useMemo(() => {
    const all = plans.map((p) => ({ ...p, stress: stressRivals(book, p.plan) }));
    return all;
  }, [book, plans]);
  const matches = (v: Quote) => v.ads.every((a, i) => a === plan.ads[i] && v.make[i] === plan.make[i]);
  const rows = options.some((o) => matches(o.plan))
    ? options
    : [...options, { key: "manual", name: "我的方案", plan, stress: stressRivals(book, plan) }];
  const min = Math.min(...rows.map((r) => r.stress.min)),
    max = Math.max(...rows.map((r) => r.stress.max));
  const scale = (v: number) => (100 * (v - min)) / Math.max(1, max - min) + "%";
  const { pure } = game;
  return (
    <>
      <section className="panel mk-panel">
        <div className="mk-title">
          <h2>同一场比赛，不同决策</h2>
          <small>金额单位：元</small>
        </div>
        <p className="mk-note">
          横线是面对全部 {int(rows[0].stress.count)}{" "}
          种投法的收益范围，圆点是算术平均。最后一列只看三种典型投法，比较事先知道对手投向时最多能多赚多少。
        </p>
        <div className="mk-compare">
          <div>
            <span>方案</span>
            <span>广告支出</span>
            <span>最低收益</span>
            <span>全部组合</span>
            <span>平均收益</span>
            <span>最高收益</span>
            <span>最大后悔值</span>
          </div>
          {rows.map((r) => (
            <button key={r.key} aria-pressed={matches(r.plan)} onClick={() => choose(r.plan)}>
              <b>{r.name}</b>
              <span>{int(sum(r.plan.ads) * 1000)}</span>
              <strong>{int(r.stress.min)}</strong>
              <span className="mk-interval">
                <i
                  style={{
                    left: scale(r.stress.min),
                    right: 100 - parseFloat(scale(r.stress.max)) + "%",
                  }}
                />
                <em style={{ left: scale(r.stress.mean) }} />
              </span>
              <span>{int(r.stress.mean)}</span>
              <span>{int(r.stress.max)}</span>
              <span>{int(worst(r.plan, game.ideal))}</span>
            </button>
          ))}
        </div>
        <p className="mk-note">
          对手每队各花 {int(book.pos.rivalBudget * 1000)}{" "}
          元。“三类等权”让典型投法下的平均净贡献最高；均投和不投两组的产量也经过优化。各组合等权只用于比较，不代表真实出现频率。
        </p>
      </section>
      <div className="mk-grid">
        <section className="panel mk-panel">
          <div className="mk-title">
            <h2>如果只能交一份方案</h2>
            <small>三种典型投法</small>
          </div>
          <p className="mk-note">
            先算出知道对手投向后能达到的最好成绩。我方提前交表，少赚的那部分叫后悔值。让其中最大的一个尽量小，就是“最小后悔”。
          </p>
          <div className="mk-pairs mk-loss">
            <div>
              <span>对手</span>
              <span>事先知道</span>
              <span>当前方案</span>
              <span>少赚</span>
            </div>
            {profiles.map((n, i) => (
              <div key={n}>
                <b>{n}</b>
                <span>{int(game.ideal[i])}</span>
                <span>{int(plan.profit[i])}</span>
                <strong>{int(game.ideal[i] - plan.profit[i])}</strong>
              </div>
            ))}
          </div>
          <h3>确定方案 · {pure.certified ? "已证最优" : "搜索已到上限"}</h3>
          <p className="mk-note">
            {pure.certified
              ? "最小的最大后悔值为 " + money(pure.upper) + "。"
              : "最优值在 " + money(pure.lower) + " 和 " + money(pure.upper) + " 之间。"}{" "}
            这个方案投 {game.safe.ads.join(" / ")} 千元，产 {game.safe.make.join(" / ")} 件。
          </p>
          <div className="mk-ref">
            <div>
              <span>检查的分支</span>
              <strong>{int(pure.examined)}</strong>
            </div>
            <div>
              <span>提前排除</span>
              <strong>{int(pure.cut)}</strong>
            </div>
            <div>
              <span>排除比例</span>
              <strong>
                {pure.examined ? ((100 * pure.cut) / pure.examined).toFixed(1) + "%" : "无需搜索"}
              </strong>
            </div>
          </div>
        </section>
        <section className="panel mk-panel">
          <div className="mk-title">
            <h2>如果允许随机选方案</h2>
            <small>理论对照</small>
          </div>
          <p className="mk-note">
            对手看不到本次抽签结果时，最坏情况下的平均后悔值落在 {game.lower.toFixed(4)} 至{" "}
            {game.upper.toFixed(4)} 元之间。每次抽到的仍是一整份可执行方案。
          </p>
          <div className="mk-key">
            <span>当前组合的上限</span>
            <span>任何组合的下限</span>
          </div>
          <BoundChart data={game.path} />
          <div className="mk-mix">
            {game.choices.map((choice, j) => (
              <button key={j} onClick={() => choose(choice.plan)}>
                <b>{((100 * choice.weight) / SCALE).toFixed(2)}%</b>
                <span>投 {choice.plan.ads.join(" / ")} 千元</span>
                <span>产 {choice.plan.make.join(" / ")} 件</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

export function ProductSurface({
  book,
  plan,
  index,
  scenario,
  change,
}: {
  book: Book;
  plan: Quote;
  index: number;
  scenario: number;
  change: (a: number, q: number) => void;
}) {
  const i = index,
    s = scenario,
    p = market.products[i],
    ref = reference(book, plan, i, s);
  const maxAd = plan.ads[i] + ref.left,
    maxQ = book.pos.capacity - sum(plan.make) + plan.make[i];
  const { values, ridge } = useMemo(() => {
    const rows = book.offers[i].slice(0, maxAd + 1);
    return {
      values: rows.map((o) =>
        Array.from({ length: maxQ + 1 }, (_, q) =>
          earnings(i, book.pos.stock[i] + q, o.orders[s], o.ad),
        ),
      ),
      ridge: rows.map((o) => Math.max(0, o.orders[s] - book.pos.stock[i])),
    };
  }, [book, i, s, maxQ, maxAd]);
  return (
    <section className="panel mk-panel mk-prodchart">
      <div className="mk-title">
        <h2>{p.short} · 单款净贡献</h2>
        <small>虚线为可售上限</small>
      </div>
      <Surface
        values={values}
        ridge={ridge}
        selected={[plan.ads[i], plan.make[i]]}
        select={([a, q]) => change(a, q)}
        xTitle="广告费（千元）"
        yTitle="生产量（件）"
        name={p.short + "净贡献图"}
        describe={([a, q]) =>
          "投 " +
          int(a * 1000) +
          " 元，产 " +
          q +
          " 件，售 " +
          Math.min(q + book.pos.stock[i], book.offers[i][a].orders[s]) +
          " 件"
        }
      />
      <div className="mk-ref">
        <div>
          <span>再投 1,000 元</span>
          <strong>{ref.delta === null ? "预算已满" : "多卖 " + ref.delta + " 件"}</strong>
        </div>
        <div>
          <span>回本至少多卖</span>
          <strong>{ref.required} 件</strong>
        </div>
        <div>
          <span>净贡献变化</span>
          <strong className={(ref.value ?? 0) < 0 ? "mk-neg" : "mk-pos"}>
            {ref.value === null ? "无余款" : money(ref.value)}
          </strong>
        </div>
      </div>
      <p className="mk-note">
        {ref.next === undefined
          ? "在本季广告上限内，继续加投也接不到更多订单。"
          : "投至 " +
            int(ref.next * 1000) +
            " 元才有新增订单。" +
            (ref.next > maxAd
              ? "需从其他款调出预算。"
              : ref.units <= ref.orders
                ? "还要有货才能多卖。"
                : "")}{" "}
        目前可接 {ref.orders} 件，手上有 {ref.units} 件。
      </p>
    </section>
  );
}

function BoundChart({ data }: { data: { lower: number; upper: number }[] }) {
  const points = data.map((r, i) => ({ step: i + 1, 上限: r.upper, 下限: r.lower }));
  return (
    <div className="mk-lines" role="img" aria-label="每轮计算得到的上限和下限">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ left: 2, right: 16, top: 15, bottom: 1 }}>
          <CartesianGrid vertical={false} stroke="#e4eaed" strokeDasharray="4 4" />
          <XAxis
            dataKey="step"
            tickLine={false}
            axisLine={false}
            tickFormatter={(n) => "第" + n + "轮"}
            minTickGap={12}
            tick={{ fontSize: 11, fill: "#637282" }}
          />
          <YAxis
            width={57}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "#637282" }}
            domain={["auto", "auto"]}
            tickFormatter={int}
          />
          <Tooltip formatter={(v) => money(Number(v))} labelFormatter={(n) => "第 " + n + " 轮"} />
          {["上限", "下限"].map((k, i) => (
            <Line
              key={k}
              dataKey={k}
              type="linear"
              isAnimationActive={false}
              strokeWidth={2.3}
              stroke={i ? "#008870" : "#cf692c"}
              dot={{ r: 3, fill: "white", strokeWidth: 2 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RivalView({
  analysis,
  plan,
  choose,
}: {
  analysis: Analysis;
  plan: Quote;
  choose: (x: Action) => void;
}) {
  const { book, defense } = analysis;
  const v = useMemo(() => stressRivals(book, plan), [book, plan]);
  const chart = useMemo(() => v.grid.map((row) => row.map((cell) => cell.min)), [v]);
  const [mark, setMark] = useState<{ data: typeof v; at: Cell }>();
  const at: Cell = mark?.data === v ? mark.at : [v.lo[0], v.lo[1]];
  const result = v.grid[at[0]][at[1]];
  const [step, setStep] = useState<number>();
  const rounds = defense?.rounds ?? [];
  const j = step !== undefined && step < rounds.length ? step : rounds.length - 1;
  const row = rounds[j];
  const marginal = useMemo(() => marginalFloor(book, plan), [book, plan]);
  return (
    <div className="mk-grid mk-stress">
      <section className="panel mk-panel">
        <div className="mk-title">
          <h2>对手各自出价</h2>
          <button className="link" onClick={() => setMark(undefined)}>
            定位最坏组合
          </button>
        </div>
        <p className="mk-note">
          两队各花 {int(book.pos.rivalBudget * 1000)}{" "}
          元。按轻薄款和商务款的广告总额分组，颜色表示组内我方最低净贡献。
        </p>
        <Surface
          name="对手广告组合图"
          values={chart}
          selected={at}
          select={(cell) => setMark({ data: v, at: cell })}
          xTitle="甲队高端款投放（千元）"
          yTitle="乙队高端款投放（千元）"
          describe={([a, b]) =>
            "甲 " + a + " 千，乙 " + b + " 千 · " + int(v.grid[a][b].count) + " 种组合"
          }
        />
        <div className="mk-pairs">
          <div>
            <span>组内最坏投法</span>
            {market.products.map((p) => (
              <span key={p.short}>{p.short}</span>
            ))}
          </div>
          {[...result.pair, -1].map((n, k) => (
            <div key={k}>
              <b>{["甲队", "乙队", "我方"][k]}（千元）</b>
              {(n < 0 ? plan.ads : v.splits[n]).map((a, i) => (
                <strong key={i}>{a}</strong>
              ))}
            </div>
          ))}
        </div>
        <p className="mk-note">
          这组的净贡献范围：{money(result.min)} 至 {money(result.max)}。全部 {int(v.count)}{" "}
          种组合各算一次，平均 {money(v.mean)}。
        </p>
      </section>
      <section className="panel mk-panel">
        <div className="mk-title">
          <h2>{defense ? "保底方案是怎么找出来的" : "当前方案的最坏结果"}</h2>
          {defense && (
            <small>
              第 {book.pos.quarter} 季 ·{" "}
              {rounds.at(-1)!.upper === rounds.at(-1)!.lower ? "已证最优" : "达到搜索上限"}
            </small>
          )}
        </div>
        {defense ? (
          <>
            <p className="mk-note">
              先按三种常见投法排产，再逐轮加入让当前方案收益最低的投法。上下限相等时，保底收益达到最优。
            </p>
            <div className="mk-key">
              <span>可达到的上限</span>
              <span>已守住的下限</span>
            </div>
            <BoundChart data={rounds} />
            <div className="mk-round">
              <b>
                第 {j + 1} / {rounds.length} 轮
              </b>
              <input
                type="range"
                min={0}
                max={rounds.length - 1}
                value={j}
                onChange={(e) => setStep(e.target.valueAsNumber)}
                aria-label="保底求解轮次"
              />
              <button className="link" onClick={() => choose(row)}>
                试用本轮方案
              </button>
            </div>
            <div className="mk-ref">
              <div>
                <span>已加入的投法</span>
                <strong>{row.size} 组</strong>
              </div>
              <div>
                <span>本轮实际保底</span>
                <strong>{money(row.floor)}</strong>
              </div>
              <div>
                <span>理论上限</span>
                <strong>{money(row.upper)}</strong>
              </div>
            </div>
            <p className="mk-note">
              本轮广告 {row.ads.join(" / ")} 千元，排产 {row.make.join(" / ")} 件。最不利的一组投法：甲{" "}
              {row.pair[0].join(" / ")}，乙 {row.pair[1].join(" / ")} 千元。
            </p>
          </>
        ) : (
          <p className="mk-note">
            已计算当前方案在 {int(v.count)} 种投法下的结果。当前还没有求出本季的最优保底值。
          </p>
        )}
        <h3>多做一件，保底收益怎么变？</h3>
        {marginal.length ? (
          <div className="mk-extra">
            {marginal.map((n, i) => (
              <div key={i}>
                <img src={"./band" + i + ".webp"} alt="" />
                <span>{market.products[i].short}</span>
                <b className={n < 0 ? "mk-neg" : "mk-pos"}>{money(n)}</b>
              </div>
            ))}
          </div>
        ) : (
          <p className="mk-note">本季产能已用完。再生产一件，需要先减少其他款的产量。</p>
        )}
      </section>
    </div>
  );
}
