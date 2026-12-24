import { useEffect, useRef, useMemo, useState } from "react";
import {
  ArrowRight,
  Calculator,
  X,
  ChartColumn,
  Download,
  FileCheck2,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  Users,
  Workflow,
} from "lucide-react";
import { int, money, saveFile } from "./domain";
import { Numeric, Segment, Sheet, Tip, useRoute } from "./ui";
import {
  type Position,
  type Action,
  type defend,
  type Defense,
  analyze,
  fresh,
  evaluate,
  market,
  profiles,
  settle,
  stressRivals,
  sum,
  worst,
} from "./market";
import { EvidenceView, ProductSurface, RivalView } from "./MarketCharts";

const products = market.products;
const names = ["我方", "甲队", "乙队", "未满足"];
const tones = ["#098a72", "#4779c9", "#e69642", "#d9e0e6"];
const guide = "https://github.com/WMM-702702/QuarterPlan/blob/main/docs/market.md";
const tabs = [
  ["plan", "本季决策", Workflow],
  ["rivals", "对手拆解", Users],
  ["compare", "方案对照", ChartColumn],
] as const;
type Outcome = ReturnType<typeof settle>;
type Entry = { pos: Position; outcome: Outcome; name: string };
function bars(vals: number[], total: number) {
  return (
    <div className="mk-split">
      {[...vals, total - sum(vals)].map(
        (n, i) =>
          n > 0 && (
            <span
              key={i}
              className={i === 3 ? "unmet" : ""}
              style={{ width: (100 * n) / total + "%", background: tones[i] }}
              title={names[i] + " " + n + " 件"}
            >
              {n / total >= 0.1 ? n : ""}
            </span>
          ),
      )}
    </div>
  );
}
function Allocation({ outcome, index }: { outcome: Outcome; index: number }) {
  const r = outcome.rows[index],
    delta = r.final[0] - r.first[0];
  return (
    <section className="panel mk-panel mk-allocation">
      <div className="mk-title">
        <h2>{products[index].short} · 订单去向</h2>
        <small>市场需求 {r.total} 件</small>
      </div>
      <div className="mk-flow">
        {r.total > 0 ? (
          <div>
            <div className="mk-team">
              {names.map((n, i) => (
                <span key={n}>
                  <i style={{ background: tones[i] }} />
                  {n}
                </span>
              ))}
            </div>
            <div>
              <b>不限量</b>
              {bars(r.first, r.total)}
            </div>
            <div>
              <b>按上限分配</b>
              {bars(r.final, r.total)}
            </div>
          </div>
        ) : (
          <p>本季没有该款需求。</p>
        )}
        <div>
          <p className="mk-note">
            甲队最多供应 {r.caps[1]} 件，乙队最多供应 {r.caps[2]} 件，我方可供 {r.units} 件。
            {delta === 0
              ? "我方分到的订单数不变。"
              : "考虑供货上限后，我方从 " +
                r.first[0] +
                " 件变成 " +
                r.final[0] +
                " 件，" +
                (delta > 0 ? "多拿到 " : "少拿到 ") +
                Math.abs(delta) +
                " 件。"}
            {r.unmet > 0 ? " 剩余 " + r.unmet + " 件需求未满足。" : ""}
          </p>
          <p className="mk-note">
            每件售价 {money(products[index].price)}，成本 {money(products[index].cost)}。每季每件压货损失{" "}
            {money(products[index].hold)}。
          </p>
        </div>
      </div>
    </section>
  );
}
function InputCell({
  label,
  value,
  max,
  set,
}: {
  label: string;
  value: number;
  max: number;
  set: (n: number) => void;
}) {
  const [text, edit] = useState<string>();
  function commit() {
    const n = Number(text);
    edit(undefined);
    if (text?.trim() && Number.isSafeInteger(n)) set(Math.min(max, Math.max(0, n)));
  }
  return (
    <input
      type="number"
      aria-label={label}
      value={text ?? value}
      min={0}
      max={max}
      step={1}
      inputMode="numeric"
      onChange={(e) => edit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") edit(undefined);
      }}
      onBlur={commit}
    />
  );
}
function Settings({
  pos,
  close,
  apply,
}: {
  pos: Position;
  close: () => void;
  apply: (p: Position) => void;
}) {
  const [v, set] = useState(pos);
  const fields = [
    ["budget", "我方广告预算（千元）", 18],
    ["capacity", "本季合格产能（件）", 300],
    ["rivalBudget", "每队广告预算（千元）", 18],
    ["lift", "广告影响强度（%）", 200],
  ] as const;
  return (
    <Sheet
      title="市场参数"
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" type="submit" form="mk-settings">
            重新计算
          </button>
        </>
      }
    >
      <form
        id="mk-settings"
        className="mk-settings"
        onSubmit={(e) => {
          e.preventDefault();
          apply(v);
        }}
      >
        <h3>第 {v.quarter} 季度 · 华东零售</h3>
        {fields.map(([k, n, max]) => (
          <label key={k}>
            {n}
            <Numeric label={n} value={v[k]} set={(val) => set({ ...v, [k]: val })} max={max} />
          </label>
        ))}
        <h3>
          两队分别能供多少货？ <small>件</small>
        </h3>
        <div className="mk-limits">
          <span>产品</span>
          <span>甲队</span>
          <span>乙队</span>
        </div>
        {products.map((p, i) => (
          <div key={p.short} className="mk-limits">
            <span>{p.short}</span>
            {v.caps[i].map((n, j) => (
              <Numeric
                key={j}
                label={names[j + 1] + p.short + "供货上限"}
                value={n}
                max={500}
                set={(val) =>
                  set({
                    ...v,
                    caps: v.caps.map((row, r) =>
                      i === r ? row.map((c, t) => (j === t ? val : c)) : row,
                    ),
                  })
                }
              />
            ))}
          </div>
        ))}
        <p>
          广告按 1,000 元一档试算。100% 对应默认的广告效果，0%
          表示广告不再影响分单。两队按同一类打法投放时用于排产，分别投放时用于检查最低收益。
        </p>
        <p>
          修改后保留库存、前期广告和转入需求，先按三种典型投法排产。“求保底方案”会进一步考虑两队各自分配广告的全部可能。
        </p>
        <button
          type="button"
          className="link"
          onClick={() =>
            set({ ...fresh(pos.quarter), stock: pos.stock, unmet: pos.unmet, history: pos.history })
          }
        >
          <RotateCcw size={14} />
          恢复标准参数
        </button>
      </form>
    </Sheet>
  );
}
function download(records: Entry[]) {
  const rows = [
    [
      "季度",
      "方案",
      "对手投法",
      "产品",
      "广告费(元)",
      "期初库存",
      "生产量",
      "市场需求",
      "我方销售",
      "甲队销售",
      "乙队销售",
      "未满足",
      "期末库存",
      "本季净贡献(元)",
      "甲队供货上限",
      "乙队供货上限",
      "各队广告预算(元)",
      "广告影响强度(%)",
      "我方预算(元)",
      "我方产能",
    ],
  ];
  for (const { pos, outcome: o, name } of records)
    o.rows.forEach((r, i) =>
      rows.push(
        [
          pos.quarter,
          name,
          profiles[o.scenario],
          products[i].short,
          1000 * o.plan.ads[i],
          pos.stock[i],
          o.plan.make[i],
          r.total,
          ...r.final,
          r.unmet,
          r.stock,
          r.profit,
          ...pos.caps[i],
          pos.rivalBudget * 1000,
          pos.lift,
          pos.budget * 1000,
          pos.capacity,
        ].map(String),
      ),
    );
  saveFile(
    "QuarterPlan-广告排产-Q" + records.at(-1)!.pos.quarter + ".csv",
    "\uFEFF" + rows.map((r) => r.join(",")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}

export function Market() {
  const [, route] = useRoute();
  const tab = tabs.find((t) => t[0] === route)?.[0] ?? "plan";
  const [pos, setPos] = useState(() => fresh());
  const [records, record] = useState<Entry[]>([]);
  const [ended, finish] = useState(false);
  const [scenario, face] = useState(1),
    [index, inspect] = useState(2);
  const [editing, settings] = useState(false);
  const [manual, choose] = useState<Action>();
  const [live, store] = useState<ReturnType<typeof defend>>();
  const [running, busy] = useState(false),
    [message, report] = useState("");
  const worker = useRef<Worker | null>(null);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  const base = useMemo(() => analyze(pos), [pos]);
  const analysis = useMemo(
    () =>
      live
        ? {
            ...base,
            defense: live.record,
            plans: [
              { key: "floor", name: live.certified ? "全组合保底" : "保底候选", plan: live.plan },
              ...base.plans.filter((p) => p.key !== "floor"),
            ],
          }
        : base,
    [live, base],
  );
  const { book, plans, game } = analysis;
  const plan = useMemo(() => (manual ? evaluate(book, manual) : plans[0].plan), [manual, book, plans]);
  const current = plans.find((r) =>
    r.plan.ads.every((a, i) => a === plan.ads[i] && r.plan.make[i] === plan.make[i]),
  );
  const name = current?.name ?? "手动调整";
  const v = useMemo(() => stressRivals(book, plan), [book, plan]);
  const outcome = useMemo(() => settle(book, plan, scenario), [book, plan, scenario]);
  const { quarter: q, capacity, budget } = pos;
  const spare = capacity - sum(plan.make),
    left = budget - sum(plan.ads);
  const entry = { pos, outcome, name };
  function stop(message = "") {
    worker.current?.terminate();
    worker.current = null;
    busy(false);
    report(message);
  }
  function runDefense() {
    if (worker.current) return;
    const fail = () => stop("本次求解未完成，已保留原方案。");
    try {
      const thread = new Worker(new URL("./market.worker.ts", import.meta.url), { type: "module" });
      worker.current = thread;
      busy(true);
      report("正在检查对手投法…");
      thread.onerror = () => {
        if (worker.current === thread) fail();
      };
      thread.onmessage = ({
        data,
      }: {
        data: { row?: Defense["rounds"][number]; result?: ReturnType<typeof defend>; error?: boolean };
      }) => {
        if (worker.current !== thread) return;
        const { row, result } = data;
        if (row) {
          report(
            "第 " + (row.size - 2) + " 轮 · 已守住 " + money(row.lower) + "，上限 " + money(row.upper),
          );
          return;
        }
        if (!result) return fail();
        const last = result.record.rounds.at(-1)!;
        if (
          stressRivals(book, result.plan).min !== last.lower ||
          (base.defense && result.certified && base.defense.rounds.at(-1)!.lower !== last.lower)
        )
          return fail();
        if (!result.certified && base.defense) {
          stop("已达搜索上限，保留已验证的标准方案。");
          return;
        }
        store(result);
        choose(undefined);
        stop(
          result.certified
            ? "经 " + result.record.rounds.length + " 轮求解，最优保底为 " + money(last.lower) + "。"
            : "已达搜索上限。最优保底在 " + money(last.lower) + " 至 " + money(last.upper) + " 之间。",
        );
      };
      thread.postMessage(pos);
    } catch {
      fail();
    }
  }
  function load(p: Position) {
    stop();
    store(undefined);
    setPos(p);
    choose(undefined);
    settings(false);
    finish(false);
  }
  function start(t: number) {
    if ((records.length || manual || ended) && !window.confirm("重新开始会清空本次决策记录，确定继续？"))
      return;
    record([]);
    face(1);
    load(fresh(t));
  }
  function next() {
    stop();
    record([...records, entry]);
    if (q === 6) finish(true);
    else load(outcome.next);
    window.scrollTo(0, 0);
  }
  function undo() {
    const last = records.at(-1);
    if (!last) return;
    record(records.slice(0, -1));
    load(last.pos);
    choose(last.outcome.plan);
    face(last.outcome.scenario);
  }
  function change(i: number, a: number, m: number) {
    const ads = plan.ads.slice(),
      make = plan.make.slice();
    ads[i] = a;
    make[i] = m;
    inspect(i);
    choose({ ads, make });
  }
  const stats = [
    ["本季净贡献", money(outcome.profit), "按当前选定的对手投法，销售毛利扣掉广告和剩货损失。"],
    ["最低净贡献", money(v.min), "对两支对手各自的全部 " + int(v.count) + " 种组合逐一计算，取最低值。"],
    ["广告支出", money(1000 * sum(plan.ads)), "本季最多可投 " + money(budget * 1000) + "，不必花完。"],
    [
      "计划生产",
      int(sum(plan.make)) + " / " + capacity + " 件",
      "只统计本季新增的合格成品，每款占用同样产能。",
    ],
  ];
  return (
    <div className="mk">
      <div className="mk-heading">
        <div>
          <h1>广告与排产</h1>
          <span>智能手环 · 华东零售 · 三队同场</span>
        </div>
        <div className="mk-actions">
          <select aria-label="起始季度" value={q} onChange={(e) => start(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((t) => (
              <option value={t} key={t}>
                第 {t} 季度
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => settings(true)} disabled={ended}>
            <SlidersHorizontal size={16} />
            市场参数
          </button>
          <button
            className="icon"
            title="导出决策记录"
            aria-label="导出决策记录"
            onClick={() => download(ended ? records : [...records, entry])}
          >
            <Download size={18} />
          </button>
          <button className="icon" title="重开本季" aria-label="重开本季" onClick={() => start(q)}>
            <RotateCcw size={17} />
          </button>
        </div>
      </div>
      {records.length > 0 && (
        <section className="mk-history">
          <div>
            <FileCheck2 size={18} />
            <b>{ended ? "本轮已结束" : "已结算 " + records.length + " 季"}</b>
            <span>累计净贡献 {money(sum(records.map((r) => r.outcome.profit)))}</span>
          </div>
          <button className="link" onClick={undo}>
            <Undo2 size={14} />
            撤回上季
          </button>
          <div>
            {records.map((r) => (
              <span key={r.pos.quarter} title={r.name + " · " + profiles[r.outcome.scenario]}>
                Q{r.pos.quarter}　{money(r.outcome.profit)}
              </span>
            ))}
          </div>
          {!ended && (
            <p>
              转入 {sum(pos.stock)} 件库存，{sum(pos.unmet)} 件未满足需求。已计入前 {pos.history.length}{" "}
              季广告的延续效果。
            </p>
          )}
        </section>
      )}
      {ended ? (
        <div className="mk-ending">
          <button className="btn primary" onClick={() => start(1)}>
            从第一季重开
          </button>
          <button className="btn" onClick={() => download(records)}>
            <Download size={16} />
            导出复盘表
          </button>
        </div>
      ) : (
        <>
          <div className="mk-switch">
            <nav aria-label="广告决策视图">
              {tabs.map(([k, n, Icon]) => (
                <a
                  aria-current={tab === k ? "page" : undefined}
                  href={"#market" + (k === "plan" ? "" : "/" + k)}
                  key={k}
                >
                  <Icon size={16} />
                  {n}
                </a>
              ))}
            </nav>
            <div className="mk-choose">
              <button
                className="link"
                onClick={() => (running ? stop("已取消，保留当前方案。") : runDefense())}
              >
                {running ? <X size={15} /> : <Calculator size={15} />}
                {running ? "取消计算" : base.defense || live ? "复算保底" : "求保底方案"}
              </button>
              <label>
                当前方案
                <select
                  aria-label="当前方案"
                  value={current?.key ?? "manual"}
                  onChange={(e) => choose(plans.find((p) => p.key === e.target.value)?.plan)}
                >
                  {!current && (
                    <option value="manual" disabled>
                      手动调整
                    </option>
                  )}
                  {plans.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {message && (
            <div role="status" className="mk-progress">
              {message}
            </div>
          )}
          <div className="mk-stats">
            {stats.map(([title, value, help]) => (
              <div key={title}>
                <span>
                  {title} <Tip text={help} />
                </span>
                <b>{value}</b>
              </div>
            ))}
          </div>
          {tab === "plan" ? (
            <>
              <div className="mk-grid">
                <section className="panel mk-panel mk-decision">
                  <div className="mk-title">
                    <h2>本季决策表</h2>
                    <small>
                      广告余款 {money(left * 1000)} · 余量 {spare} 件
                    </small>
                  </div>
                  <div className="mk-track" aria-label="产能分配">
                    {plan.make.map(
                      (n, i) =>
                        n > 0 && (
                          <button
                            key={i}
                            title={products[i].short + " " + n + " 件"}
                            aria-label={"查看" + products[i].short + " " + n + " 件"}
                            style={{
                              width: (100 * n) / capacity + "%",
                              background: ["#158d78", "#5080d2", "#df943a", "#7669b6"][i],
                            }}
                            onClick={() => inspect(i)}
                          >
                            {n / capacity > 0.09 ? n : ""}
                          </button>
                        ),
                    )}
                  </div>
                  <div className="mk-table">
                    <div>
                      <span>款式</span>
                      <span>广告 / 千元</span>
                      <span>生产 / 件</span>
                      <span>售出</span>
                      <span>剩货</span>
                    </div>
                    {products.map((p, i) => (
                      <div key={p.short} className={i === index ? "selected" : ""}>
                        <button
                          aria-pressed={i === index}
                          title={p.name + "，期初库存 " + pos.stock[i] + " 件"}
                          onClick={() => inspect(i)}
                        >
                          <img src={"./band" + i + ".webp"} alt="" />
                          <span>
                            {p.short}
                            <small>{p.name}</small>
                          </span>
                        </button>
                        <InputCell
                          key={q + "a" + plan.ads[i]}
                          label={p.short + "广告千元"}
                          value={plan.ads[i]}
                          max={plan.ads[i] + left}
                          set={(a) => change(i, a, plan.make[i])}
                        />
                        <InputCell
                          key={q + "q" + plan.make[i]}
                          label={p.short + "排产件数"}
                          value={plan.make[i]}
                          max={plan.make[i] + spare}
                          set={(n) => change(i, plan.ads[i], n)}
                        />
                        <b>{outcome.rows[i].final[0]}</b>
                        <span>{outcome.rows[i].stock}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mk-scenario">
                    <div className="mk-title">
                      <b>对手投向</b>
                      <small>各投 {book.rivals[scenario].join(" / ")} 千元</small>
                    </div>
                    <Segment
                      value={scenario}
                      title="对手投向"
                      options={profiles.map((n, i) => [i, n])}
                      onChange={face}
                    />
                  </div>
                  <div className="mk-submit">
                    <button className="link" disabled={!manual} onClick={() => choose(undefined)}>
                      <RotateCcw size={14} />
                      恢复推荐
                    </button>
                    <button className="btn primary" onClick={next}>
                      {q === 6 ? "结算最后一季" : "结算并进入第 " + (q + 1) + " 季"}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </section>
                <ProductSurface
                  book={book}
                  plan={plan}
                  index={index}
                  scenario={scenario}
                  change={(a, n) => change(index, a, n)}
                />
              </div>
              <Allocation outcome={outcome} index={index} />
            </>
          ) : tab === "rivals" ? (
            <RivalView key={q + ":" + Boolean(live)} analysis={analysis} plan={plan} choose={choose} />
          ) : (
            <EvidenceView analysis={analysis} plan={plan} choose={choose} />
          )}
          <div className="mk-footnote">
            <span>
              {current?.key === "floor"
                ? (live
                    ? "浏览器现场求解，已逐一核对 "
                    : "标准季度由 Python 预先求解，当前方案已逐一核对 ") +
                  int(v.count) +
                  " 种投法。"
                : current?.key === "safe"
                  ? "最小后悔：三种典型投法下，事先知道对手策略最多能多赚 " +
                    money(worst(plan, game.ideal)) +
                    "。"
                  : "单季优化，广告按每千元一档计算。"}{" "}
              华东需求来自公开训练模板，分单公式与成本为训练假设。
            </span>
            <a href={guide} target="_blank" rel="noreferrer">
              规则与算法
            </a>
          </div>
        </>
      )}
      {editing && <Settings pos={pos} close={() => settings(false)} apply={load} />}
    </div>
  );
}
