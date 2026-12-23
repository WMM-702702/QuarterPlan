import { useState } from "react";
import { ArrowLeft, ArrowRight, Download, GitFork } from "lucide-react";
import history from "../data/ties.json";
import { int, money, policies, saveFile, type Plan, type ReplayRecord, type Scenario } from "./domain";
import { ProductTag, Segment, Tip } from "./ui";
import "./ties.css";

type Pair = (typeof history.cases)[number];
type Source = "reference" | "browser";
type Basis = "forecast" | "realized";
const sides: Source[] = ["reference", "browser"];
const label = { reference: "A · 本机版", browser: "B · 浏览器版" };
const path = (id: string) => "#experiment/tutorial/ties/" + id;
const delta = (d: number) => (!d ? "相同" : (d > 0 ? "+" : "") + money(d));

function terms(r: Pair, s: Scenario, basis: Basis, i: number) {
  const t = r.first - 1,
    p = s.products[i];
  const a = r.reference[basis].sales[i],
    b = r.browser[basis].sales[i];
  const entries: string[] = [];
  for (const [field, title, price] of [
    ["spot", "现款", p.spot_price],
    ["credit", "赊销", p.credit_price],
  ] as const) {
    const n = b[field] - a[field];
    if (n)
      entries.push(
        title + (n > 0 ? "多卖" : "少卖") + int(Math.abs(n)) + " 件 × " + money(price - p.cost),
      );
  }
  const fee = (name: string, d: number) => {
    if (d) entries.push(name + (d > 0 ? "少付 " : "多付 ") + money(Math.abs(d)));
  };
  fee("仓储费", (a.stock - b.stock) * p.holding);
  fee(
    "开工费",
    (Number(r.reference.actions[t][i].make > 0) - Number(r.browser.actions[t][i].make > 0)) * p.setup,
  );
  if (r.first === s.periods.length && a.stock !== b.stock)
    entries.push(
      "报废损失" + (a.stock > b.stock ? "减少 " : "增加 ") + money(Math.abs(a.stock - b.stock) * p.cost),
    );
  return entries.join("，");
}

export function SplitLink({ record }: { record?: ReplayRecord }) {
  if (record && record.study !== "tutorial" && record.study !== "orders") return null;
  const id = record?.id ?? "2048";
  const r = history.cases.find((c) => c.id === id);
  if (!r) return null;
  if (record)
    return (
      <a className="link split-link" href={path(id)}>
        查看该组两套并列方案 <ArrowRight size={15} />
      </a>
    );
  const diff = Math.abs(r.browser.realized.profit - r.reference.realized.profit);
  return (
    <a className="stock-entry split-entry" href={path(id)}>
      <GitFork size={18} />
      <b>
        两套安排都预计赚 {money(r.profit)}，为何 Q{r.first} 实际差了 {money(diff)}？
      </b>
      <span>对照第 {r.id} 组的接单明细</span>
      <ArrowRight size={17} />
    </a>
  );
}

export function TieStudy({ id, scenarios }: { id?: string; scenarios: Record<string, Scenario> }) {
  const r = history.cases.find((c) => c.id === (id ?? "2048"));
  if (!r)
    return (
      <div className="notice">
        没有这组对照。
        <a className="link" href="#experiment/tutorial">
          返回逐组复算
        </a>
      </div>
    );
  return <Comparison key={r.id} r={r} s={scenarios[r.case]} />;
}

function Comparison({ r, s }: { r: Pair; s: Scenario }) {
  const [basis, pick] = useState<Basis>("realized");
  const t = r.first - 1;
  const shock = basis === "realized" ? r.shocks[t] : { spot: 100, credit: 100 };
  const a = r.reference[basis],
    b = r.browser[basis];
  const at = "Q" + r.first;
  const fields = [
    ["profit", "经营利润"],
    ["cash", "季末现金"],
    ["due", "下季待收"],
    ["gap", "资金缺口"],
  ] as const;
  const download = (side: Source) => {
    const plan: Plan = {
      scenario: s,
      manual: r[side].actions,
      shocks: r.shocks,
      horizon: 3,
      guard: 80,
      include_protected: r.policy === "protected",
    };
    saveFile(
      "QuarterPlan-" + r.id + "-" + (side === "reference" ? "A" : "B") + ".json",
      JSON.stringify(plan, null, 2),
      "application/json",
    );
  };
  return (
    <>
      <div className="split-nav">
        <a className="link" href="#experiment/tutorial">
          <ArrowLeft size={15} />
          逐组复算
        </a>
        <label>
          对照案例
          <select
            value={r.id}
            onChange={(e) => {
              location.hash = path(e.target.value);
            }}
          >
            {history.cases.map((x) => (
              <option key={x.id} value={x.id}>
                {x.id} · {x.policy === "rolling" ? policies.rolling : policies.protected}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="panel split-study">
        <div className="panel-head">
          <h2>同一份预测，两种最优安排</h2>
          <span className="muted">
            {s.name} · 首次不同在 {at}
          </span>
        </div>
        <p className="split-intro">
          站在 {at} 开始时，分别固定 A 和 B 的当季决定，余下季度重新排产。两者都能达到 Q{r.first} 至 Q
          {r.first + r.window - 1} 的最高预计利润 <b>{money(r.profit)}</b>，最低补款均为{" "}
          {money(r.required)}。{r.policy === "protected" && "两套安排还须满足八成订单下的付款限制。"}
        </p>
        <div className="split-start">
          <span>
            期初现金 <b>{money(r.opening.cash)}</b>
          </span>
          <span>
            到期货款 <b>{money(r.opening.due)}</b>
          </span>
          <span>
            季末底线 <b>{money(s.reserve)}</b>
          </span>
        </div>
        <div className="split-head">
          <h3>{at} 单季结算</h3>
          <Segment
            title="订单情况"
            value={basis}
            onChange={pick}
            options={[
              ["forecast", "按预测成交"],
              ["realized", "按实际成交"],
            ]}
          />
        </div>
        <div className="split-demand" aria-live="polite">
          现款订单 <b>{shock.spot}%</b> · 赊销订单 <b>{shock.credit}%</b> <span>占原预测的比例</span>
        </div>
        <div className="split-grid" role="table" aria-label="当季结算对照">
          <div role="row">
            <span role="columnheader">项目</span>
            <b role="columnheader">{label.reference}</b>
            <b role="columnheader">{label.browser}</b>
            <span role="columnheader">B 减 A</span>
          </div>
          {fields.map(([k, text]) => (
            <div key={k} role="row">
              <span role="rowheader">{text}</span>
              <b role="cell">{money(a[k])}</b>
              <b role="cell">{money(b[k])}</b>
              <span role="cell">{delta(b[k] - a[k])}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="panel split-items">
        <div className="panel-head">
          <h2>{at} 每款产品差在哪？</h2>
          <span className="muted">件数 · 接单上限 → 成交</span>
        </div>
        <div className="split-lines">
          {s.products.map((p, i) => {
            const diff = b.sales[i].contribution - a.sales[i].contribution;
            const detail = terms(r, s, basis, i);
            return (
              <div key={p.name} className="split-product">
                <div>
                  <ProductTag name={p.name} index={i} />
                  <span>期初 {int(r.opening.stock[i])} 件</span>
                  <strong>{diff ? "利润差 " + delta(diff) : "利润相同"}</strong>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>方案</th>
                      <th>生产</th>
                      <th>现款</th>
                      <th>赊销</th>
                      <th>库存</th>
                      <th>
                        利润
                        <Tip text="销售收入扣除已售成本、开工费、仓储费和期末报废损失。工厂的固定支出在各产品加总后再扣。" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sides.map((side) => {
                      const action = r[side].actions[t][i],
                        sale = r[side][basis].sales[i];
                      return (
                        <tr key={side}>
                          <td>{side === "reference" ? "A" : "B"}</td>
                          <td>{int(action.make)}</td>
                          {(["spot", "credit"] as const).map((m) => (
                            <td key={m} className={action[m] !== sale[m] ? "unfilled" : ""}>
                              {int(action[m])} → {int(sale[m])}
                            </td>
                          ))}
                          <td>{int(sale.stock)}</td>
                          <td>{money(sale.contribution)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {detail && (
                  <p className="split-math">
                    <b>B 比 A</b>
                    {detail}。
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <div className="split-sum">
          <span>共同固定支出 {money(s.periods[t].overhead)}，两边各扣一次。</span>
          <strong>
            {at} 利润差（B 减 A）{b.profit === a.profit ? money(0) : delta(b.profit - a.profit)}
          </strong>
        </div>
      </section>
      <section className="panel split-final">
        <div className="panel-head">
          <h2>全部 {int(s.periods.length)} 季按实际订单结算</h2>
        </div>
        <p className="split-intro">
          下表保留两版随后各自重排的结果。切换上方的成交条件，只改变 {at} 的单季对照。
        </p>
        <div className="split-records">
          {sides.map((side) => (
            <div key={side}>
              <span>
                <b>{label[side]}</b>HiGHS {history.versions[side]}
              </span>
              <span>
                累计利润 <b>{money(r[side].profit)}</b>
              </span>
              <span>
                资金缺口 <b>{money(r[side].gap)}</b>
              </span>
              <button className="btn compact" onClick={() => download(side)}>
                <Download size={15} />
                下载方案 {side === "reference" ? "A" : "B"}
              </button>
            </div>
          ))}
        </div>
        <div className="panel-foot">
          <span>
            {history.cases.length}{" "}
            个对照案例均来自两版实测。下载文件可作为「我的方案」导入，逐季核对当时的实际决定。
          </span>
        </div>
      </section>
    </>
  );
}
