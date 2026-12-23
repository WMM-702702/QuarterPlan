import { useEffect, useRef, useState } from "react";
import { useRoute } from "./ui";
import { Seasons } from "./Seasons";
import {
  ArrowRight,
  ArrowLeftRight,
  Boxes,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDollarSign,
  CalendarRange,
  Clock3,
  Coins,
  Factory,
  Copy,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { axis, money, type Action, type Plan, type Scenario } from "./domain";
import bank from "../data/practice.json";
import "./practice.css";

type Kind = keyof typeof bank;
type Point = { x: number; profit: number; cash: number; gap: number; actions: Action[][] };
type Props = { busy: boolean; review: (next: Plan) => Promise<void>; notify: (text: string) => void };
const lessons: { id: Kind; name: string; icon: LucideIcon; decision: string; question: string }[] = [
  {
    id: "cash",
    name: "接单与还款",
    icon: Wallet,
    decision: "接多少件现款订单？",
    question: "还款日的 100 件订单",
  },
  {
    id: "stock",
    name: "旺季备货",
    icon: Boxes,
    decision: "本季额外备货多少件？",
    question: "旺季前要备多少货？",
  },
  {
    id: "line",
    name: "固定开工费",
    icon: Factory,
    decision: "生产多少件 Pro？",
    question: "要不要开第二条生产线？",
  },
];
const route = (id: Kind | "seasons", n: number) => "#practice/" + id + "/" + (n + 1);

function setup(kind: Kind, s: Scenario) {
  const [a, b] = s.products,
    [q, f] = s.periods,
    d = q.demands[0];
  if (kind === "cash")
    return {
      lead: "产量已定，100 件全部交付。赊销单价更高，货款下季才到。还清本季的贷款后，怎样让利润最高？",
      terms: [
        ["期初现金", money(s.cash)],
        ["生产先付", money(q.capacity * a.cost)],
        ["到期还本", money(q.debt)],
        ["季末至少留", money(s.reserve)],
      ],
      labels: ["现款订单", "赊销订单"],
      details: [
        ["现款 · 本季到账", money(a.spot_price) + " / 件", "最多 " + d.spot + " 件"],
        ["赊销 · 下季到账", money(a.credit_price) + " / 件", "最多 " + d.credit + " 件"],
      ],
      rule: "货款在交付时计入收入，还贷时只能用已到账的钱。生产成本为每件 " + money(a.cost) + "。",
    };
  if (kind === "stock")
    return {
      lead: "本季交完订单后，产线还有空。提前做的货能留到下季，但要付仓储费。怎样让两季总利润最高？",
      terms: [
        ["每件售价", money(a.spot_price)],
        ["每件成本", money(a.cost)],
        ["每件仓储费", money(a.holding) + " / 季"],
        ["期初库存", "0 件"],
      ],
      labels: ["本季交付", "提前备货"],
      details: [
        ["Q1 · 本季", "订单 " + d.spot + " 件", "能做 " + q.capacity + " 件"],
        ["Q2 · 旺季", "订单 " + f.demands[0].spot + " 件", "能做 " + f.capacity + " 件"],
      ],
      rule: "本季订单全部交付。旺季先用库存，再按需生产到产能上限。没交上的订单直接流失。",
    };
  return {
    lead: "两款手环共用一批工时。Pro 每件赚得更多，但只要生产一件就要付全额开工费。怎样安排利润最高？",
    terms: [
      ["可用工时", q.capacity + " 小时"],
      ["Pro 开工费", money(b.setup)],
      ["Lite 开工费", money(a.setup)],
      ["Pro 订单上限", q.demands[1].spot + " 件"],
    ],
    labels: ["Lite 工时", "Pro 工时"],
    details: [
      ["轻享手环 Lite", a.hours + " 小时 / 件", "每件赚 " + money(a.spot_price - a.cost)],
      ["旗舰手环 Pro", b.hours + " 小时 / 件", "每件赚 " + money(b.spot_price - b.cost)],
    ],
    rule: "先为 Pro 排产，余下工时尽量做 Lite，不足一件的工时闲置。所有产出都能当季卖完，单件收益未扣开工费。",
  };
}

function explanation(kind: Kind, s: Scenario, p: Point, best: Point, points: Point[]) {
  const [a, b] = s.products,
    [q, f] = s.periods;
  if (kind === "cash") {
    const needed = q.debt + s.reserve + q.capacity * a.cost - s.cash;
    const d = best.x - p.x;
    return [
      "生产后还要收回 " +
        money(needed) +
        "。每笔现款收 " +
        money(a.spot_price) +
        "，最少要 " +
        best.x +
        " 件。",
      d > 0
        ? "把 " +
          d +
          " 件赊销改成现款，少赚 " +
          money(d * (a.credit_price - a.spot_price)) +
          "，但能多收回 " +
          money(d * a.spot_price) +
          "，还款后剩 " +
          money(best.cash) +
          "。"
        : d < 0
          ? "多接的 " +
            -d +
            " 件现款可以改成赊销，每件多赚 " +
            money(a.credit_price - a.spot_price) +
            "，仍能满足季末余额要求。"
          : "若再少收一件现款，季末就会差 " +
            money(s.reserve - (best.cash - a.spot_price)) +
            "。多收一件则少赚 " +
            money(a.credit_price - a.spot_price) +
            "。",
    ];
  }
  if (kind === "stock") {
    const extra = p.x - best.x,
      unit = a.spot_price - a.cost;
    return [
      "下季订单 " + f.demands[0].spot + " 件，产能 " + f.capacity + " 件，刚好差 " + best.x + " 件。",
      extra > 0
        ? "多备的 " +
          extra +
          " 件只替代了下季生产，没有增加销量，反而多付 " +
          money(extra * a.holding) +
          " 仓储费。"
        : extra < 0
          ? "少备 " +
            -extra +
            " 件，就少卖 " +
            -extra +
            " 件。每件扣掉仓储费还能赚 " +
            money(unit - a.holding) +
            "。"
          : "再多备一件只会增加 " +
            money(a.holding) +
            " 仓储费，少备一件则少赚 " +
            money(unit - a.holding) +
            "。",
    ];
  }
  const bestOpen = points.slice(1).reduce((u, v) => (v.profit > u.profit ? v : u));
  const lost = points[0].actions[0][0].make - bestOpen.actions[0][0].make;
  const diff = bestOpen.profit - points[0].profit;
  const last = points[points.length - 1];
  return [
    "开 Pro 线时最好做 " +
      bestOpen.x +
      " 件：增加 " +
      money(bestOpen.x * (b.spot_price - b.cost)) +
      "，少做 " +
      lost +
      " 件 Lite，损失 " +
      money(lost * (a.spot_price - a.cost)) +
      "，再付开工费 " +
      money(b.setup) +
      "。",
    "合计比只做 Lite " +
      (diff < 0 ? "少赚 " : "多赚 ") +
      money(Math.abs(diff)) +
      "。" +
      (bestOpen.x < last.x
        ? "做满 " +
          last.x +
          " 件会挤掉两件 Lite 的工时，反而少赚 " +
          money(bestOpen.profit - last.profit) +
          "。"
        : diff < 0
          ? "单件收益再高，也要先补回开工费。"
          : "这笔开工费值得付。"),
  ];
}

function Allocation({ kind, s, p, labels }: { kind: Kind; s: Scenario; p: Point; labels: string[] }) {
  const actions = p.actions[0],
    cap = s.periods[0].capacity;
  const values =
    kind === "cash"
      ? [p.x, actions[0].credit]
      : kind === "stock"
        ? [actions[0].spot, p.x]
        : actions.map((a, i) => a.make * s.products[i].hours);
  const remaining = cap - values[0] - values[1];
  const unit = kind === "line" ? " 小时" : " 件";
  return (
    <div className="allocation">
      <div className="parts" aria-hidden="true">
        {values.map((v, i) => (
          <i key={i} style={{ width: (100 * v) / cap + "%" }} />
        ))}
      </div>
      <div className="parts-key">
        {values.map((v, i) => (
          <span key={i}>
            <i />
            {labels[i]}{" "}
            <strong>
              {v}
              {unit}
            </strong>
          </span>
        ))}
        {kind !== "cash" && (
          <span>
            <i />
            {kind === "line" ? "闲置" : "空余"}{" "}
            <strong>
              {remaining}
              {unit}
            </strong>
          </span>
        )}
      </div>
    </div>
  );
}

function Curve({
  points,
  p,
  best,
  title,
  choose,
}: {
  points: Point[];
  p: Point;
  best: Point;
  title: string;
  choose: (x: number) => void;
}) {
  const data = points.map((pt) => ({
    ...pt,
    ok: pt.gap ? null : pt.profit,
    short: pt.gap ? pt.profit : null,
  }));
  return (
    <div className="practice-curve">
      <div>
        <h3>每种选择的利润</h3>
        <span>单位：元</span>
      </div>
      <div className="curve-key">
        <span>
          <i />
          能执行
        </span>
        {points.some((r) => r.gap > 0) && (
          <span className="warn">
            <i />
            资金不足
          </span>
        )}
        <span className="mine">
          <i />
          你的决定
        </span>
      </div>
      <div className="curve-plot" role="img" aria-label={title + "，最高可行利润" + money(best.profit)}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 12, right: 13, left: 0, bottom: 0 }}
            onClick={(e) => {
              const i = e.activeTooltipIndex;
              if (i != null && data[Number(i)]) choose(data[Number(i)].x);
            }}
          >
            <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="#dfe6eb" />
            <XAxis
              dataKey="x"
              axisLine={false}
              tickLine={false}
              minTickGap={18}
              interval="preserveStartEnd"
              tick={{ fontSize: 11, fill: "#647689" }}
              tickFormatter={(x) => x + "件"}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={52}
              domain={["auto", "auto"]}
              tickCount={4}
              tickFormatter={axis}
              tick={{ fontSize: 11, fill: "#647689" }}
            />
            <Tooltip
              content={({ active, payload }) => {
                const d = payload?.[0]?.payload;
                return active && d ? (
                  <div className="chart-tooltip">
                    <b>
                      {d.x} 件 · {money(d.profit)}
                    </b>
                    {d.gap > 0 && <div className="negative">资金缺口 {money(d.gap)}</div>}
                  </div>
                ) : null;
              }}
            />
            <Line
              dataKey="short"
              stroke="#d37644"
              strokeDasharray="4 3"
              strokeWidth={2.2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="ok"
              stroke="#009675"
              strokeWidth={2.4}
              dot={false}
              isAnimationActive={false}
            />
            <ReferenceDot
              x={best.x}
              y={best.profit}
              r={5.5}
              stroke="white"
              strokeWidth={2}
              fill="#00896d"
            />
            <ReferenceDot
              x={p.x}
              y={p.profit}
              r={6}
              stroke="#416de3"
              strokeWidth={2.5}
              fill="white"
              fillOpacity={p.x === best.x ? 0 : 1}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Challenge({
  lesson,
  n,
  busy,
  review,
}: { lesson: (typeof lessons)[number]; n: number } & Omit<Props, "notify">) {
  const kind = lesson.id;
  const { scenario: s, points } = bank[kind][n];
  const setupData = setup(kind, s);
  const { lead, terms, details, labels, rule } = setupData;
  const min = points[0].x,
    max = points[points.length - 1].x;
  const [value, setValue] = useState(min);
  const [editing, setEditing] = useState<string>();
  const [first, setFirst] = useState<number>();
  const result = useRef<HTMLElement>(null);
  const revealed = first !== undefined;
  const best = points.filter((r) => r.gap === 0).reduce((u, v) => (v.profit > u.profit ? v : u));
  const p = points[value - min];
  const same = p.profit === best.profit && !p.gap;
  const [why, delta] = explanation(kind, s, p, best, points);
  const choose = (v: number) => {
    setEditing(undefined);
    setValue(Math.max(min, Math.min(max, Math.round(v))));
  };
  const next = lessons[(lessons.indexOf(lesson) + 1) % lessons.length];
  const nextGroup = next.id === "cash" ? (n + 1) % bank.cash.length : n;
  const answerLabel = kind === "cash" ? "现款" : kind === "stock" ? "备货" : "Pro";
  const submit = () => {
    setFirst(value);
    requestAnimationFrame(() => {
      if (result.current && result.current.getBoundingClientRect().top > innerHeight * 0.6)
        result.current.scrollIntoView({ block: "start", behavior: "instant" });
    });
  };
  const reset = () => {
    setFirst(undefined);
    choose(min);
    window.scrollTo(0, 0);
  };
  return (
    <div className="lesson-grid">
      <section className="panel challenge" aria-labelledby="question">
        <div className="challenge-topic">
          <span>
            第 {n + 1} 组 · 0{lessons.indexOf(lesson) + 1}
          </span>
          <h2 id="question">{lesson.question}</h2>
          <p>{lead}</p>
          <img src={"./band" + (kind === "cash" ? 0 : kind === "stock" ? 1 : 2) + ".webp"} alt="" />
        </div>
        <dl className="lesson-facts">
          {terms.map(([a, b]) => (
            <div key={a}>
              <dt>{a}</dt>
              <dd>{b}</dd>
            </div>
          ))}
        </dl>
        <div className="lesson-market">
          {details.map(([label, cost, limit], i) => (
            <div key={label}>
              <span>
                <i />
                {label}
              </span>
              <b>{cost}</b>
              <span>{limit}</span>
              {kind === "line" && <em>{p.actions[0][i].make} 件</em>}
            </div>
          ))}
        </div>
        <div className="choice-area">
          <div className="choice-label">
            <h3>{lesson.decision}</h3>
            <div className="count-stepper">
              <button
                aria-label="减少一件"
                title="减少一件"
                disabled={value <= min}
                onClick={() => choose(value - 1)}
              >
                <Minus size={15} />
              </button>
              <input
                aria-label="决策数量"
                inputMode="numeric"
                value={editing ?? value}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const v = e.target.value;
                  if (/^\d{0,3}$/.test(v)) {
                    setEditing(v);
                    if (v && +v >= min && +v <= max) setValue(+v);
                  }
                }}
                onBlur={() => choose(editing ? +editing : value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault();
                    choose(value + (e.key === "ArrowUp" ? 1 : -1));
                  }
                }}
              />
              <button
                aria-label="增加一件"
                title="增加一件"
                disabled={value >= max}
                onClick={() => choose(value + 1)}
              >
                <Plus size={15} />
              </button>
            </div>
          </div>
          <input
            className="choice-range"
            type="range"
            min={min}
            max={max}
            value={value}
            aria-label={lesson.decision}
            onChange={(e) => choose(+e.target.value)}
          />
          <div className="choice-limits">
            <span>{min} 件</span>
            <span>{max} 件</span>
          </div>
          <Allocation kind={kind} s={s} p={p} labels={labels} />
        </div>
        <div className="challenge-actions">
          <button className="link" onClick={reset}>
            <RotateCcw size={15} />
            {revealed ? "重新作答" : "重置"}
          </button>
          {!revealed ? (
            <button className="btn primary" onClick={submit}>
              <Send size={15} />
              提交决定
            </button>
          ) : (
            <button
              className="btn primary"
              onClick={() => {
                location.hash = route(next.id, nextGroup);
              }}
            >
              下一题
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      </section>
      <section
        className={"panel lesson-feedback" + (revealed ? " revealed" : "")}
        aria-label="决策复盘"
        ref={result}
      >
        {!revealed ? (
          <>
            <div className="lesson-head">
              <h2>经营条件</h2>
              <span>{points.length} 种选择</span>
            </div>
            <div className="lesson-timeline">
              {briefing(kind, s).map(([Icon, title, text]) => (
                <div key={title}>
                  <span>
                    <Icon size={18} />
                  </span>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="lesson-rule">
              <p>{rule}</p>
            </div>
          </>
        ) : (
          <>
            <div className="lesson-head">
              <h2>决策复盘</h2>
              <span>
                首次{answerLabel} {first} 件
              </span>
            </div>
            <div className={"lesson-score" + (p.gap ? " deficit" : "")} role="status">
              {p.gap ? (
                <TriangleAlert size={20} />
              ) : same ? (
                <CircleCheck size={20} />
              ) : (
                <ChartNoAxesCombined size={20} />
              )}
              <b>
                {p.gap
                  ? "资金缺口 " + money(p.gap)
                  : same
                    ? "已达到最高可行利润"
                    : "还可以多赚 " + money(best.profit - p.profit)}
              </b>
            </div>
            <div className="score-table">
              <div>
                <span>
                  当前{answerLabel} {value} 件
                </span>
                <b>{money(p.profit)}</b>
              </div>
              <div>
                <span>
                  最优{answerLabel} {best.x} 件
                </span>
                <b>{money(best.profit)}</b>
              </div>
            </div>
            <p className="why-answer">
              {why}
              {delta}
            </p>
            <Curve points={points} best={best} p={p} title={answerLabel} choose={choose} />
            <div className="lesson-actions">
              <button
                className="link"
                disabled={busy}
                onClick={() => void review({ scenario: s, manual: p.actions, horizon: 3, guard: 80 })}
              >
                <ArrowLeftRight size={16} />
                {busy ? "正在计算" : "带入方案对比"}
                <ChevronRight size={15} />
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function briefing(kind: Kind, s: Scenario): [LucideIcon, string, string][] {
  const [a, b] = s.products,
    [q, f] = s.periods;
  if (kind === "cash")
    return [
      [Factory, "先生产", "100 件需先付 " + money(q.capacity * a.cost) + "，此时还没有销售回款。"],
      [
        CircleDollarSign,
        "再收款",
        "现款每件收 " + money(a.spot_price) + "，赊销每件 " + money(a.credit_price) + " 留到下季到账。",
      ],
      [
        Wallet,
        "最后还本",
        "本季还款 " + money(q.debt) + "，还款后余额不能低于 " + money(s.reserve) + "。",
      ],
    ];
  if (kind === "stock")
    return [
      [
        Factory,
        "本季生产",
        "交付 " +
          q.demands[0].spot +
          " 件订单后，最多还能生产 " +
          (q.capacity - q.demands[0].spot) +
          " 件。",
      ],
      [Boxes, "库存过季", "每件只收一次仓储费 " + money(a.holding) + "，没有报废或折价。"],
      [Clock3, "旺季交付", "下季最多生产 " + f.capacity + " 件，交货量由当季产量和上季库存共同决定。"],
    ];
  return [
    [Clock3, "共用工时", "两款手环合计不超过 " + q.capacity + " 小时，每件产品都要完整加工。"],
    [Factory, "按款开工", "生产 Pro 就要一次性支付 " + money(b.setup) + "，做得再多也只付一次。"],
    [Coins, "最后结算", "两款产品各自的单件收益乘销量，再减去实际发生的开工费。"],
  ];
}

export function Practice({ busy, review, notify }: Props) {
  const [, id, group] = useRoute();
  const seasons = id === "seasons";
  const lesson = lessons.find((l) => l.id === id) ?? lessons[0];
  const n = Number.isInteger(+group) && +group >= 1 && +group <= bank[lesson.id].length ? +group - 1 : 0;
  const [copied, mark] = useState(false);
  useEffect(() => mark(false), [id, group]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => mark(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);
  const share = async () => {
    const url = new URL(location.href);
    url.hash = route(seasons ? "seasons" : lesson.id, n);
    url.search = "";
    const { lead, terms, details, rule } = setup(lesson.id, bank[lesson.id][n].scenario);
    const lines = seasons
      ? [
          "QuarterPlan · 四季经营 · 第 " + (n + 1) + " 组",
          "开一家手环工厂，每季在几份产销方案里选一份。先让四季现金都达标，再比累计利润。",
          "入口：决策练习 → 四季经营 → 第 " + (n + 1) + " 组",
        ]
      : [
          "QuarterPlan · 第 " + (n + 1) + " 组 · " + lesson.question,
          lead,
          terms.map((row) => row.join(" ")).join("，"),
          ...details.map((row) => row.join("，")),
          rule,
          lesson.decision,
        ];
    if (url.protocol === "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
      lines.push(url.href);
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      mark(true);
      notify(seasons ? "已复制本组练习邀请，不含答案" : "已复制完整题目，不含答案");
    } catch {
      window.prompt("题目内容", text);
    }
  };
  return (
    <>
      <div className="page-header lesson-header">
        <h1>决策练习</h1>
        <div className="lesson-controls">
          {seasons ? (
            <select
              aria-label="四季经营组别"
              value={n}
              onChange={(e) => {
                location.hash = route("seasons", Number(e.target.value));
              }}
            >
              {[0, 1, 2, 3].map((k) => (
                <option key={k} value={k}>
                  第 {k + 1} 组
                </option>
              ))}
            </select>
          ) : (
            <button
              className="btn"
              onClick={() => {
                location.hash = route(lesson.id, (n + 1) % bank[lesson.id].length);
              }}
              title="换一组数据"
            >
              <RefreshCw size={15} />
              换组数据
            </button>
          )}
          <button
            className="btn"
            onClick={() => void share()}
            title={seasons ? "邀请同学做同一组练习" : "复制题目"}
            aria-label={seasons ? "复制练习邀请" : "复制题目"}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span>{copied ? "已复制" : seasons ? "复制邀请" : "复制题目"}</span>
          </button>
        </div>
      </div>
      <div className="lesson-nav exercise-tabs" role="group" aria-label="选择练习">
        {lessons.map(({ id, name, icon: Icon }, idx) => (
          <button
            key={id}
            aria-pressed={!seasons && lesson.id === id}
            onClick={() => {
              location.hash = route(id, n);
            }}
          >
            <Icon size={16} />
            <span>0{idx + 1}</span>
            {name}
          </button>
        ))}
        <button
          aria-pressed={seasons}
          onClick={() => {
            location.hash = route("seasons", n);
          }}
        >
          <CalendarRange size={16} />
          <span>04</span>四季经营
        </button>
      </div>
      {seasons ? (
        <Seasons n={n} review={review} busy={busy} notify={notify} />
      ) : (
        <Challenge key={lesson.id + n} lesson={lesson} n={n} busy={busy} review={review} />
      )}
    </>
  );
}
