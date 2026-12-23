import { useState } from "react";
import {
  ArrowRight,
  ArrowRightLeft,
  BadgeCheck,
  CircleAlert,
  FlaskConical,
  History,
  LockKeyhole,
  PencilLine,
  RotateCcw,
} from "lucide-react";
import {
  int,
  money,
  plans,
  policies,
  rate,
  replayUrl,
  type Demand,
  type Policy,
  type ReplayRecord,
  type Workspace,
} from "./domain";
import { Mark, Numeric, Quarters, Tip } from "./ui";
import { ProductionTable } from "./Dashboard";
import { Attribution } from "./Decision";
import { SplitLink } from "./TieStudy";

export function Production({ w }: { w: Workspace }) {
  const r = w.run.periods[w.q];
  const n = r.items.reduce((s, i) => s + i.make, 0);
  return (
    <>
      <section className="panel production-grid">
        {[
          ["本季产量", int(n) + " 件"],
          ["生产支出", money(r.production + r.setup)],
          ["剩余工时", int(r.capacity - r.hours) + " 小时"],
          ["结转库存", int(r.items.reduce((a, i) => a + i.stock, 0)) + " 件"],
        ].map(([l, v]) => (
          <div key={l}>
            <span>{l}</span>
            <b>{v}</b>
          </div>
        ))}
      </section>
      <ProductionTable w={w} />
      <section className="panel">
        <div className="panel-head">
          <h2>各季生产安排</h2>
          <span className="muted">单位：件</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>季度</th>
                {w.plan.scenario.products.map((p) => (
                  <th key={p.name}>{p.name}</th>
                ))}
                <th>总生产量</th>
                <th>实际交付</th>
                <th>产能利用率</th>
              </tr>
            </thead>
            <tbody>
              {w.run.periods.map((p, i) => (
                <tr
                  className={"clickable " + (i === w.q ? "chosen" : "")}
                  key={i}
                  onClick={() => w.setQ(i)}
                >
                  <td>
                    <button className="link" onClick={() => w.setQ(i)}>
                      Q{p.q}
                    </button>
                  </td>
                  {p.items.map((it) => (
                    <td key={it.name}>{int(it.make)}</td>
                  ))}
                  <td>{int(p.items.reduce((s, j) => s + j.make, 0))}</td>
                  <td>{int(p.items.reduce((s, j) => s + j.spot + j.credit, 0))}</td>
                  <td>{p.capacity ? rate(p.hours / p.capacity) : "暂无"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="notice">
        <LockKeyhole size={17} />
        <span>
          生产和接单上限在获单前确定。Q{r.q} 已付开工费 {money(r.setup)}，生产成本 {money(r.production)}
          ，仓储费 {money(r.holding)}。
          {r.writeoff > 0 && "最后一季剩余成品按零残值处理，扣除 " + money(r.writeoff) + "。"}
        </span>
      </div>
    </>
  );
}

export function Cash({ w }: { w: Workspace }) {
  const r = w.run.periods[w.q],
    s = w.plan.scenario;
  const lowest = w.run.periods.reduce((a, b) => (a.low <= b.low ? a : b));
  const event = lowest.events.find((e) => e.balance === lowest.low)!;
  const max = Math.max(1, ...r.events.map((x) => Math.abs(x.balance)));
  return (
    <>
      <div className="panel production-grid">
        {[
          ["全期最低余额", money(lowest.low)],
          ["最后一季现金", money(w.run.summary.cash)],
          ["最后一季未收货款", money(w.run.summary.due)],
          ["全部回款后余额", money(w.run.summary.settled)],
        ].map(([l, v]) => (
          <div key={l}>
            <span>{l}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="panel-head">
          <h2>逐笔现金流水</h2>
          <Quarters w={w} />
        </div>
        <div className="table-wrap">
          <table className="ledger">
            <thead>
              <tr>
                <th>收付环节</th>
                <th>金额变动</th>
                <th>现金余额</th>
                <th className="left">余额绝对值对比</th>
                <th>最低要求</th>
              </tr>
            </thead>
            <tbody>
              {r.events.map((e, i) => {
                const floor = i === 2 ? s.production_floor : i === 5 ? s.reserve : 0;
                const risk = e.balance < floor;
                return (
                  <tr key={e.label} className={risk ? "bad-row" : ""}>
                    <td>{e.label}</td>
                    <td className={e.amount > 0 ? "positive" : ""}>
                      {e.amount > 0 ? "+" : ""}
                      {money(e.amount)}
                    </td>
                    <td className={risk ? "negative strong" : "strong"}>{money(e.balance)}</td>
                    <td>
                      <div className="usage widebar">
                        <div
                          style={{
                            width: rate(Math.abs(e.balance) / max),
                            background: risk ? "#df654e" : "#0ba884",
                          }}
                        />
                      </div>
                    </td>
                    <td>{money(floor)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>本季赊销 {money(r.due)}，下季初到账</span>
          <Mark warning={r.gap > 0}>{r.gap ? "缺口 " + money(r.gap) : "本季资金充足"}</Mark>
        </div>
      </section>
      <div className="notice">
        <CircleAlert size={17} />
        <span>
          全期最低余额出现在 Q{lowest.q} 的「{event.label}」，剩余 {money(lowest.low)}
          。期末还本减少现金，不扣经营利润。
        </span>
        <button className="link" onClick={() => w.setQ(lowest.q - 1)}>
          定位 Q{lowest.q}
          <ArrowRight size={15} />
        </button>
      </div>
      <section className="panel">
        <div className="panel-head">
          <h2>季度资金表</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>季度</th>
                <th>期初余额</th>
                <th>上季回款</th>
                <th>本季最低</th>
                <th>期末余额</th>
                <th>应收货款</th>
                <th>资金缺口</th>
              </tr>
            </thead>
            <tbody>
              {w.run.periods.map((p) => (
                <tr key={p.q} className={p.q === w.q + 1 ? "chosen" : ""}>
                  <td>
                    <button className="link" onClick={() => w.setQ(p.q - 1)}>
                      Q{p.q}
                    </button>
                  </td>
                  {[p.events[0].balance, p.events[1].amount, p.low, p.cash, p.due, p.gap].map((v, i) => (
                    <td key={i} className={v < 0 || (i === 5 && v > 0) ? "negative" : ""}>
                      {money(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function Comparison({ w, short = false }: { w: Workspace; short?: boolean }) {
  const list = plans(w.results);
  const [left, setLeft] = useState<Policy>("rolling");
  const [right, setRight] = useState<Policy>(
    w.results.manual ? "manual" : w.run.periods.length === 1 ? "greedy" : "single",
  );
  const a = w.results[left] ?? w.results.rolling;
  const b = w.results[right] ?? (a.policy === "single" ? w.results.rolling : w.results.single);
  const feasible = list
    .filter((p) => !p.summary.gap)
    .sort((a, b) => b.summary.profit - a.summary.profit);
  const best = feasible[0];
  const winners = feasible.filter((r) => r.summary.profit === best.summary.profit);
  const range = Math.max(1, ...list.map((r) => Math.abs(r.summary.profit)));
  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <h2>{short ? "压力下的方案表现" : "同条件方案对比"}</h2>
          {!short && (
            <button className="btn compact" onClick={() => w.open("manual")}>
              <PencilLine size={15} />
              {w.results.manual ? "修改我的方案" : "录入我的方案"}
            </button>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>决策策略</th>
                <th>经营利润</th>
                <th>产能利用率</th>
                <th>销量 / 潜在订单</th>
                <th>最低余额</th>
                <th>
                  资金缺口{" "}
                  <Tip text="补足所有现金限制至少所需的一次性额外期初现金，按当前执行路径计算。" />
                </th>
                <th>查看</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.policy} className={p.policy === w.active ? "chosen" : ""}>
                  <td>
                    <strong>{policies[p.policy]}</strong>
                    {winners.includes(p) && (
                      <BadgeCheck
                        size={17}
                        className="positive inline"
                        aria-label="资金可行方案中利润最高"
                      />
                    )}
                  </td>
                  <td className="strong">{money(p.summary.profit)}</td>
                  <td>{rate(p.summary.utilization)}</td>
                  <td>
                    {int(p.summary.sold)} / {int(p.summary.available)}
                  </td>
                  <td>{money(p.summary.low)}</td>
                  <td className={p.summary.gap > 0 ? "negative" : "positive"}>
                    {p.summary.gap ? money(p.summary.gap) : "无缺口"}
                  </td>
                  <td>
                    <button
                      className="link"
                      onClick={() => {
                        w.setActive(p.policy);
                        w.navigate("overview");
                      }}
                    >
                      总览
                      <ArrowRight size={14} />
                    </button>
                    <button
                      className="icon review-shortcut"
                      aria-label={"逐季复盘：" + policies[p.policy]}
                      title={"逐季复盘：" + policies[p.policy]}
                      onClick={() => {
                        w.setActive(p.policy);
                        w.navigate("review");
                      }}
                    >
                      <History size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            {best ? (
              <>
                <BadgeCheck size={16} className="positive" />
                {winners.length === 1
                  ? "满足资金限制的方案中，" + policies[best.policy] + "的利润最高"
                  : winners.map((r) => policies[r.policy]).join("、") + "并列最高可行利润"}
                ：{money(best.summary.profit)}
              </>
            ) : (
              "所有方案均有缺口，请调整资金或产能。"
            )}
          </span>
        </div>
      </section>
      {!short && (
        <>
          <Attribution
            w={w}
            aRun={a}
            bRun={b}
            select={(x, y) => {
              setLeft(x);
              setRight(y);
            }}
          />
          <section className="panel">
            <div className="panel-head">
              <h2>累计经营利润</h2>
              <span className="muted">单位：元</span>
            </div>
            <div className="profitbars">
              {list.map((p) => (
                <div key={p.policy}>
                  <span>{policies[p.policy]}</span>
                  <div className="usage">
                    <div
                      style={{
                        width: rate(Math.abs(p.summary.profit) / range),
                        background:
                          p.summary.profit < 0 ? "#d75b50" : p.summary.gap ? "#e3a245" : "#0ba884",
                      }}
                    />
                  </div>
                  <strong>{money(p.summary.profit)}</strong>
                </div>
              ))}
            </div>
            <div className="panel-foot">
              <span>橙色代表有资金缺口，红色代表亏损。存在缺口的计划只用于诊断。</span>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2>每季度的差异</h2>
              <Mark>
                {policies[a.policy]}与{policies[b.policy]}
              </Mark>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>季度</th>
                    <th>{policies[a.policy]}利润</th>
                    <th>{policies[b.policy]}利润</th>
                    <th>利润差</th>
                    <th>{policies[a.policy]}库存</th>
                    <th>{policies[b.policy]}库存</th>
                  </tr>
                </thead>
                <tbody>
                  {a.periods.map((r, i) => {
                    const other = b.periods[i],
                      diff = r.profit - other.profit;
                    return (
                      <tr key={i}>
                        <td>Q{i + 1}</td>
                        <td>{money(r.profit)}</td>
                        <td>{money(other.profit)}</td>
                        <td className={diff < 0 ? "negative" : diff > 0 ? "positive" : ""}>
                          {diff > 0 ? "+" : ""}
                          {money(diff)}
                        </td>
                        <td>{int(r.items.reduce((n, p) => n + p.stock, 0))}</td>
                        <td>{int(other.items.reduce((n, p) => n + p.stock, 0))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

export function ReplayCheck({ w, record }: { w: Workspace; record: ReplayRecord }) {
  const rows = plans(w.results)
    .filter(({ policy }) => policy in record.results)
    .map(({ policy, summary }) => {
      const saved = record.results[policy];
      const same = saved?.profit === summary.profit && saved.gap === summary.gap;
      return { policy, saved, summary, same };
    });
  const matched = rows.filter((r) => r.same).length;
  const missing = rows.filter((r) => !r.saved).length;
  const changed = matched + missing < rows.length;
  const Icon = changed || missing ? CircleAlert : BadgeCheck;
  return (
    <section
      className={"replay-check" + (changed || missing ? " has-difference" : "")}
      aria-label="复算核对"
    >
      <div className="replay-summary">
        <Icon size={18} />
        <strong>
          复算 {record.id}
          {record.study === "windows"
            ? " · 规划 " + w.plan.horizon + " 季"
            : record.study === "floors"
              ? " · 订单下限 " + w.plan.guard + "%"
              : ""}
        </strong>
        <span>
          {matched} / {rows.length} 种方案的利润和资金缺口与记录一致
        </span>
        <a className="link" href={replayUrl(record)}>
          返回原组
          <ArrowRight size={14} />
        </a>
      </div>
      <details open={!!(changed || missing)}>
        <summary>逐项核对</summary>
        <div className="table-wrap replay-wide">
          <table>
            <thead>
              <tr>
                <th>方案</th>
                <th>记录利润</th>
                <th>本次利润</th>
                <th>记录缺口</th>
                <th>本次缺口</th>
                <th>核对</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ policy, saved, summary, same }) => (
                <tr key={policy} className={same ? undefined : "different"}>
                  <td>{policies[policy]}</td>
                  <td>{saved ? money(saved.profit) : "未完成"}</td>
                  <td>{money(summary.profit)}</td>
                  <td>{saved ? money(saved.gap) : "未完成"}</td>
                  <td>{money(summary.gap)}</td>
                  <td>{!saved ? "缺记录" : same ? "一致" : "有差异"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="replay-narrow">
          <div className="replay-cols">
            <span>方案</span>
            <span>经营利润</span>
            <span>资金缺口</span>
          </div>
          {rows.map(({ policy, saved, summary, same }) => (
            <div className={same ? "" : "different"} key={policy}>
              <strong>
                {policies[policy]} · {!saved ? "缺记录" : same ? "一致" : "有差异"}
              </strong>
              <div className="replay-cols">
                <span>记录</span>
                <span>{saved ? money(saved.profit) : "未完成"}</span>
                <span>{saved ? money(saved.gap) : "未完成"}</span>
              </div>
              <div className="replay-cols">
                <span>本次</span>
                <span>{money(summary.profit)}</span>
                <span>{money(summary.gap)}</span>
              </div>
            </div>
          ))}
        </div>
        {changed && (
          <p>
            同一季可能有多套方案的预计利润并列最高。不同版本的求解器可能选中不同方案，后续的库存、回款和实际利润也可能不同。下方显示本次计算结果。
          </p>
        )}
        {changed && <SplitLink record={record} />}
      </details>
    </section>
  );
}

export function Stress({ w }: { w: Workspace }) {
  const normal = () => w.plan.scenario.periods.map(() => ({ spot: 100, credit: 100 }));
  const [path, setPath] = useState<Demand[]>(w.plan.shocks ?? normal());
  const [guard, setGuard] = useState(w.plan.guard);
  const [include, setInclude] = useState(!!w.plan.include_protected);
  const change = (t: number, key: keyof Demand, v: number) =>
    setPath(path.map((item, i) => (i === t ? { ...item, [key]: v } : item)));
  const changed =
    JSON.stringify(path) !== JSON.stringify(w.plan.shocks ?? normal()) ||
    guard !== w.plan.guard ||
    include !== !!w.plan.include_protected;
  return (
    <>
      <form
        id="run-stress"
        className="panel stress"
        onSubmit={(e) => {
          e.preventDefault();
          void w.solve(
            {
              ...w.plan,
              guard,
              include_protected: include,
              shocks: path.every((p) => p.spot === 100 && p.credit === 100) ? null : path,
            },
            w.active,
          );
        }}
      >
        <div className="panel-head">
          <h2>实际获单情景</h2>
          <button
            type="button"
            className="link"
            onClick={() => {
              setPath(normal());
              setGuard(80);
            }}
          >
            <RotateCcw size={15} />
            恢复预测值
          </button>
        </div>
        <div className="presets">
          {[
            ["现款订单减少 30%", 70, 100],
            ["赊销订单减少 20%", 100, 80],
            ["需求双降 20%", 80, 80],
            ["旺季订单增加 20%", 120, 120],
          ].map(([label, a, b]) => (
            <button
              type="button"
              className="btn compact"
              key={label}
              onClick={() => setPath(path.map(() => ({ spot: Number(a), credit: Number(b) })))}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="table-wrap">
          <table className="inputs">
            <thead>
              <tr>
                <th>实际 / 预计</th>
                {path.map((_, i) => (
                  <th key={i}>Q{i + 1}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(["spot", "credit"] as const).map((key, j) => (
                <tr key={key}>
                  <td>{j ? "赊销市场" : "现款市场"} (%)</td>
                  {path.map((p, i) => (
                    <td key={i}>
                      <Numeric
                        label={"Q" + (i + 1) + (j ? "赊销" : "现款") + "兑现比例"}
                        value={p[key]}
                        set={(v) => change(i, key, v)}
                        max={200}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="guard">
          <label>
            保守估计的订单比例{" "}
            <Tip text="保守滚动用调低的订单数安排产销。现金保护保留原预测，同时检查低订单下的每笔付款。" />
          </label>
          <input
            aria-label="保守订单比例"
            type="range"
            min={10}
            max={100}
            step={1}
            value={guard}
            onChange={(e) => setGuard(+e.target.value)}
          />
          <b>{guard}%</b>
        </div>
        <label className="checkbox include-protection">
          <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} />
          <span>
            同时计算现金保护方案：每季重新规划，按预测的 {guard}% 检查未来 {w.plan.horizon} 季内的付款。
          </span>
        </label>
        <div className="panel-foot">
          <span>
            {changed
              ? "参数已修改，下方仍为上次运行结果。"
              : "各策略使用同一组实际订单，决定生产后才揭晓。"}
          </span>
          <button type="submit" className="btn primary" disabled={w.busy}>
            <FlaskConical size={16} />
            运行压力测试
          </button>
        </div>
      </form>
      <Comparison w={w} short />
      <div className="notice">
        <ArrowRightLeft size={18} />
        <span>
          预计份额增加不会突破事先承诺的接单上限。实际订单不足时，未卖出的成品转为库存。改变本季执行结果后，下季才会按新状态调整生产。
        </span>
      </div>
    </>
  );
}
