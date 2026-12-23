import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  LoaderCircle,
  WandSparkles,
} from "lucide-react";
import {
  int,
  money,
  plans,
  policies,
  request,
  type Policy,
  type Run,
  type Row,
  type Workspace,
} from "./domain";
import { Mark, Segment, Sheet } from "./ui";

const signed = (n: number) => (n > 0 ? "+" : "") + money(n);
const total = (rows: Row[], field: "profit" | "holding" | "setup" | "writeoff") =>
  rows.reduce((s, r) => s + r[field], 0);
export function Attribution({
  w,
  aRun,
  bRun,
  select,
}: {
  w: Workspace;
  aRun: Run;
  bRun: Run;
  select: (a: Policy, b: Policy) => void;
}) {
  const [through, choose] = useState(bRun.policy === "manual" ? w.run.periods.length : 2);
  const n = Math.min(through, w.run.periods.length);
  const a = aRun.periods.slice(0, n),
    b = bRun.periods.slice(0, n);
  const options = plans(w.results);
  const gain = total(a, "profit") - total(b, "profit");
  const opening = total(b, "setup") - total(a, "setup");
  const rent = total(b, "holding") - total(a, "holding");
  const end = total(b, "writeoff") - total(a, "writeoff");
  const contributions = w.plan.scenario.products.map((p, i) => {
    const sum = (rows: Row[], key: "make" | "spot" | "credit" | "stock") =>
      rows.reduce((acc, r) => acc + r.items[i][key], 0);
    const dif = (key: "make" | "spot" | "credit" | "stock") => sum(a, key) - sum(b, key);
    const setup = (rows: Row[]) => rows.filter((r) => r.items[i].make > 0).length * p.setup;
    const margin = dif("spot") * (p.spot_price - p.cost) + dif("credit") * (p.credit_price - p.cost);
    const terminal =
      n === aRun.periods.length ? p.cost * (a[n - 1].items[i].stock - b[n - 1].items[i].stock) : 0;
    const costs = setup(a) - setup(b) + dif("stock") * p.holding + terminal;
    return {
      name: p.name,
      make: dif("make"),
      spot: dif("spot"),
      credit: dif("credit"),
      margin,
      costs,
      gain: margin - costs,
    };
  });
  const units = contributions.reduce((acc, r) => acc + r.margin, 0);
  const quantity = (x: number) => (x > 0 ? "+" : "") + int(x);
  const charges: [string, number][] = [
    ["销售毛利差", units],
    ["开工费节省", opening],
    ["仓储费节省", rent],
    ["期末损失减少", end],
  ];
  const unsafe = [...a, ...b].some((q) => q.gap > 0);
  const kept = a[0].items
    .map((it, i) => ({ name: it.name, extra: it.stock - b[0].items[i].stock }))
    .filter((i) => i.extra > 0);
  return (
    <section className="panel attribution">
      <div className="panel-head">
        <h2>利润差额拆解</h2>
        <button className="btn compact" onClick={() => w.open("repair")}>
          <WandSparkles size={15} />
          最少改动测算
        </button>
      </div>
      <div className="through">
        <div className="compare-selectors">
          <select
            aria-label="对比方案"
            value={aRun.policy}
            onChange={(e) => select(e.target.value as Policy, bRun.policy)}
          >
            {options.map((r) => (
              <option value={r.policy} disabled={r.policy === bRun.policy} key={r.policy}>
                {policies[r.policy]}
              </option>
            ))}
          </select>
          <button
            className="icon"
            aria-label="交换对比方案"
            title="交换对比方案"
            onClick={() => select(bRun.policy, aRun.policy)}
          >
            <ArrowRightLeft size={15} />
          </button>
          <select
            aria-label="参照方案"
            value={bRun.policy}
            onChange={(e) => select(aRun.policy, e.target.value as Policy)}
          >
            {options.map((r) => (
              <option value={r.policy} disabled={r.policy === aRun.policy} key={r.policy}>
                {policies[r.policy]}
              </option>
            ))}
          </select>
        </div>
        {aRun.periods.length > 1 && (
          <>
            <span>累计至</span>
            <Segment
              value={n}
              title="累计至季度"
              options={w.run.periods.map((r) => [r.q, "Q" + r.q])}
              onChange={choose}
            />
          </>
        )}
      </div>
      <div className="bridge">
        {charges.map(([name, value]) => (
          <div key={name}>
            <span>{name}</span>
            <strong className={value > 0 ? "positive" : value < 0 ? "negative" : ""}>
              {value > 0 ? <ArrowUpRight size={17} /> : value < 0 ? <ArrowDownRight size={17} /> : null}
              {signed(value)}
            </strong>
          </div>
        ))}
        <div>
          <span>累计利润差</span>
          <strong>{signed(gain)}</strong>
        </div>
      </div>
      <details className="product-diffs">
        <summary>
          按产品核对差额 · {policies[aRun.policy]} 减 {policies[bRun.policy]}
        </summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>产品</th>
                <th>产量差</th>
                <th>现款销量差</th>
                <th>赊销量差</th>
                <th>销售毛利差</th>
                <th>费用与损失增量</th>
                <th>利润差</th>
              </tr>
            </thead>
            <tbody>
              {contributions.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{quantity(r.make)}</td>
                  <td>{quantity(r.spot)}</td>
                  <td>{quantity(r.credit)}</td>
                  <td>{signed(r.margin)}</td>
                  <td>{signed(r.costs)}</td>
                  <td className="strong">{signed(r.gain)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="panel-foot">
        <span>
          {unsafe
            ? "期间存在资金缺口，差额仅用于诊断。Q" +
              n +
              " 期末现金差 " +
              signed(a[n - 1].cash - b[n - 1].cash) +
              "。"
            : kept.length && n > 1
              ? "Q1 多留库存：" +
                kept.map((x) => x.name + " " + int(x.extra) + " 件").join("、") +
                "。Q1 利润差 " +
                signed(a[0].profit - b[0].profit) +
                "，Q2 利润差 " +
                signed(a[1].profit - b[1].profit) +
                "。"
              : "销售毛利是收入扣除已销产品成本后的差额。两种策略的固定费用相同。"}
        </span>
      </div>
    </section>
  );
}

type ChangeResult = { before: Row; after: Row; edits: number };
export function Repair({ w, close }: { w: Workspace; close: () => void }) {
  const [source, select] = useState<"manual" | "greedy">(w.results.manual ? "manual" : "greedy");
  const [idx, choose] = useState(() =>
    Math.max(
      0,
      w.results[source]!.periods.findIndex((r) => r.gap > 0),
    ),
  );
  const [locked, lock] = useState(true);
  const [result, show] = useState<ChangeResult>();
  const [error, setError] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    setError("");
    show(undefined);
    request<ChangeResult>(
      "repair",
      { plan: w.plan, quarter: idx + 1, policy: source, lock_production: locked },
      ctl.signal,
    )
      .then((v) => {
        if (!ctl.signal.aborted) show(v);
      })
      .catch((e) => {
        if (!ctl.signal.aborted) setError(e.message);
      });
    return () => ctl.abort();
  }, [w.plan, idx, source, locked]);
  return (
    <Sheet
      title="最少改动测算"
      onClose={close}
      wide
      footer={
        <button className="btn primary" onClick={close}>
          完成
        </button>
      }
    >
      <div className="field-grid">
        <label>
          对照方案
          <select
            value={source}
            onChange={(e) => {
              select(e.target.value as typeof source);
              choose(0);
            }}
          >
            <option value="greedy">{policies.greedy}</option>
            {w.results.manual && <option value="manual">{policies.manual}</option>}
          </select>
        </label>
        <label>
          调整季度
          <select value={idx} onChange={(e) => choose(+e.target.value)}>
            {w.run.periods.map((r, i) => (
              <option value={i} key={i}>
                Q{r.q}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={locked} onChange={(e) => lock(e.target.checked)} />
        锁定已经投产的数量
      </label>
      <p className="note">
        此前各季沿用原方案的实际记录，本季只使用当时的预计订单。先让资金缺口最小，再尽量少改数量，最后选利润更高的方案。测算不改写原计划。
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : !result ? (
        <div className="notice">
          <LoaderCircle size={16} className="spin" />
          正在计算…
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>计划变更</th>
                  <th>生产量</th>
                  <th>现款上限</th>
                  <th>赊销上限</th>
                </tr>
              </thead>
              <tbody>
                {result.after.items.map((it, i) => (
                  <tr key={i}>
                    <td>{it.name}</td>
                    {(["make", "spot_cap", "credit_cap"] as const).map((k) => {
                      const before = result.before.items[i][k];
                      return (
                        <td key={k}>
                          {before === it[k] ? (
                            int(before)
                          ) : (
                            <strong className="positive">
                              {int(before)} → {int(it[k])}
                            </strong>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="lines">
            {(
              [
                ["资金缺口", "gap"],
                ["季末余额", "cash"],
                ["本季利润", "profit"],
              ] as const
            ).map(([title, key]) => (
              <div key={key}>
                <dt>{title}</dt>
                <dd className="pair">
                  {money(result.before[key])}
                  <ArrowRight size={14} />
                  {money(result.after[key])}
                </dd>
              </div>
            ))}
          </dl>
          <div className="group-head">
            <h3>调整结果</h3>
            <Mark warning={result.after.gap > 0}>
              {result.after.gap ? "仍缺 " + money(result.after.gap) : "满足本季资金要求"}
            </Mark>
          </div>
          <div className="formula">
            {result.edits === 0
              ? "最少改动为 0，保留原方案。"
              : "各栏数量变化的绝对值合计 " + int(result.edits) + " 件次。"}
            {locked &&
            result.after.items.every(
              (it, i) =>
                it.spot_cap + it.credit_cap ===
                result.before.items[i].spot_cap + result.before.items[i].credit_cap,
            ) &&
            result.edits > 0
              ? "即在两个市场之间调换 " + int(result.edits / 2) + " 件。"
              : ""}
            本季利润变化 {signed(result.after.profit - result.before.profit)}。
          </div>
        </>
      )}
    </Sheet>
  );
}
