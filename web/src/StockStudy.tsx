import { useState, type ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { int, money } from "./domain";
import { ProductTag, Segment, useRoute } from "./ui";
import "./stock.css";

type StockItem = {
  name: string;
  initial: number;
  make: number;
  spot: number;
  credit: number;
  stock: number;
};
type Period = {
  profit: number;
  setup: number;
  holding: number;
  hours: number;
  capacity: number;
  cash: number;
  due: number;
  items: StockItem[];
};
type Step = { low: number; high: number; profit: number; periods: Period[] };
export type StockGroup = { horizon: number; steps: Step[] };

const signed = (v: number) => (v === 0 ? money(0) : (v > 0 ? "+" : "−") + money(Math.abs(v)));
const schedule = (p: Period) =>
  p.items
    .filter((i) => i.make > 0)
    .map((i) => i.name.split(" ").at(-1))
    .join("、") || "不开工";

function StockPlot({ rows, cap, choose }: { rows: Step[]; cap: number; choose: (n: number) => void }) {
  const floor = rows[0].profit,
    max = rows.length - 1;
  const data = rows.map((row, index) => ({
    index,
    gain: row.profit - floor,
    used: row.low,
    profit: row.profit,
  }));
  return (
    <div className="allowance-plot" aria-label="多留库存与可实现的利润增量">
      <div className="allowance-axis">比不留 Air 库存多赚（元）</div>
      <div className="allowance-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ left: 0, right: 19, top: 14, bottom: 0 }}
            onClick={(e) => {
              if (e.activeIndex != null) choose(Number(e.activeIndex));
            }}
          >
            <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#dae3ea" />
            <XAxis
              dataKey="index"
              type="number"
              ticks={[0, 25, 50, 75, 100, max]}
              domain={[0, max]}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11 }}
              minTickGap={5}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11 }}
              width={47}
              tickFormatter={(v) => int(v)}
              domain={[0, "auto"]}
            />
            <Tooltip
              cursor={{ stroke: "#93a7b8" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload;
                return active && p ? (
                  <div className="chart-tooltip">
                    <b>
                      上限 {p.index} 件 · 实际 {p.used} 件
                    </b>
                    <div>总利润 {money(p.profit)}</div>
                    <div>比零库存多赚 {money(p.gain)}</div>
                  </div>
                ) : null;
              }}
            />
            <ReferenceLine x={cap} stroke="#415d78" strokeDasharray="4 3" />
            <Line
              dataKey="gain"
              stroke="#00876b"
              strokeWidth={2.6}
              dot={false}
              type="stepAfter"
              isAnimationActive={false}
            />
            <ReferenceDot
              x={cap}
              y={data[cap].gain}
              fill="#00876b"
              stroke="white"
              strokeWidth={2}
              r={5.5}
              ifOverflow="visible"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="allowance-axis right">第一季 Air 期末库存上限（件）</div>
    </div>
  );
}

export function StockStudy({ groups, download }: { groups: StockGroup[]; download: ReactNode }) {
  const [, , period, limit] = useRoute();
  const [horizon, setHorizon] = useState(period === "6" ? 6 : 3);
  const [requested, setRequested] = useState(limit && /^\d{1,3}$/.test(limit) ? Number(limit) : 136);
  const [q, setQ] = useState(0);
  const group = groups.find((g) => g.horizon === horizon)!;
  const rows = group.steps.flatMap((step) =>
    Array.from({ length: step.high - step.low + 1 }, () => step),
  );
  const max = rows.length - 1,
    cap = Math.min(max, requested),
    row = rows[cap],
    free = rows[max],
    first = rows[0];
  const next = group.steps.find((s) => s.profit > row.profit);
  const changes = next?.periods.flatMap((period, i) => {
    const delta = period.profit - row.periods[i].profit;
    return delta ? ["Q" + (i + 1) + " " + signed(delta)] : [];
  });
  const available = row.periods[0].items[1],
    second = row.periods[1],
    selected = row.periods[q];
  const choose = (n: number, h = horizon) => {
    if (!Number.isInteger(n) || n < 0 || n > max) return;
    setRequested(n);
    setHorizon(h);
    setQ((prev) => Math.min(h - 1, prev));
    history.replaceState(null, "", "#experiment/stock/" + h + "/" + n);
  };
  const checkpoints = [0, first.high, first.high + 1, max - 1, max];
  return (
    <>
      <section className="panel research-panel stock-control">
        <div className="panel-head">
          <h2>第一季，Air 该多做多少件？</h2>
          <Segment
            title="库存计划长度"
            value={horizon}
            options={[
              [3, "前三季"],
              [6, "全部六季"],
            ]}
            onChange={(h) => choose(cap, h)}
          />
        </div>
        <p className="note inset">
          内置手环工厂 · 订单按预测成交。只限制第一季末能留的 Air 件数，其他产品、产量和接单都重新安排。
          {horizon === 3
            ? "只看前三季的利润，与第一季做滚动计划时相同。"
            : "一次安排六季，期末未卖出的库存全部计入损失。"}
        </p>
        <div className="stock-split">
          <div className="allowance-control">
            <div className="allowance-line">
              <img src="./band1.webp" width="46" height="46" alt="" />
              <label htmlFor="stock-cap">Air 库存上限</label>
              <div className="stock-stepper">
                <button
                  className="icon"
                  aria-label="减少一件库存上限"
                  title="减少一件"
                  disabled={cap === 0}
                  onClick={() => choose(cap - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <output htmlFor="stock-cap">{cap} 件</output>
                <button
                  className="icon"
                  aria-label="增加一件库存上限"
                  title="增加一件"
                  disabled={cap === max}
                  onClick={() => choose(cap + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
            <input
              type="range"
              min="0"
              max={max}
              step="1"
              value={cap}
              id="stock-cap"
              onChange={(e) => choose(Number(e.currentTarget.value))}
            />
            <div className="stock-ticks">
              <span>0 件</span>
              <span>不限时用 {max} 件</span>
            </div>
            <div className="stock-marks" role="group" aria-label="库存临界值">
              {checkpoints.map((v) => (
                <button key={v} aria-pressed={v === cap} onClick={() => choose(v)}>
                  {v} 件
                </button>
              ))}
            </div>
            <dl className="stock-kpis" aria-live="polite">
              <div>
                <dt>实际保留</dt>
                <dd>{row.low} 件</dd>
              </div>
              <div>
                <dt>{horizon} 季合计利润</dt>
                <dd>{money(row.profit)}</dd>
              </div>
              <div>
                <dt>与不设限相比</dt>
                <dd>{signed(row.profit - free.profit)}</dd>
              </div>
            </dl>
            <div className="stock-delta">
              {next ? (
                <>
                  上限放宽到{" "}
                  <button className="link" onClick={() => choose(next.low)}>
                    {next.low} 件
                  </button>
                  ，合计多赚 <b>{money(next.profit - row.profit)}</b>。<div>{changes?.join("　")}</div>
                </>
              ) : (
                <>这份安排已达到不设上限时的利润。继续增加仓位也不会多赚。</>
              )}
            </div>
          </div>
          <StockPlot rows={rows} cap={cap} choose={choose} />
        </div>
        <div className="stock-explain">
          <div>
            <h3>第一季的备货</h3>
            <p>
              Air 期初有 {available.initial} 件，生产 {available.make} 件，卖掉{" "}
              {available.spot + available.credit} 件，余下 <strong>{row.low} 件</strong>。
              {row.periods[0].items[2].stock > 0 && (
                <>同季还备下 {row.periods[0].items[2].stock} 件 Pro。</>
              )}
            </p>
          </div>
          <div>
            <h3>第二季的开工</h3>
            <p>
              生产 {schedule(second)}，合计付开工费 <strong>{money(second.setup)}</strong>。
              {second.items[1].make === 0
                ? "Air 用上季库存交货，不用再付这款手环的开工费。"
                : "Air 需要重新开工。"}
            </p>
          </div>
        </div>
      </section>
      <section className="panel research-panel stock-plan">
        <div className="panel-head">
          <h2>对应的生产和接单计划</h2>
          {download}
        </div>
        <div className="stock-plan-nav">
          <Segment
            title="库存实验季度"
            value={q}
            onChange={setQ}
            options={row.periods.map((_, i) => [i, "Q" + (i + 1)])}
          />
          <span>
            使用 {int(selected.hours)} / {int(selected.capacity)} 小时
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>产品</th>
                <th>期初库存</th>
                <th>本季生产</th>
                <th>现款销量</th>
                <th>赊销销量</th>
                <th>期末库存</th>
              </tr>
            </thead>
            <tbody>
              {selected.items.map((item, i) => (
                <tr key={i}>
                  <td>
                    <ProductTag index={i} name={item.name} />
                  </td>
                  <td data-col="期初">{item.initial}</td>
                  <td data-col="生产" className="strong">
                    {item.make}
                  </td>
                  <td data-col="现款">{item.spot}</td>
                  <td data-col="赊销">{item.credit}</td>
                  <td data-col="期末">{item.stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="stock-bill">
          <div>
            <dt>本季利润</dt>
            <dd>{money(selected.profit)}</dd>
          </div>
          <div>
            <dt>开工费</dt>
            <dd>{money(selected.setup)}</dd>
          </div>
          <div>
            <dt>仓储费</dt>
            <dd>{money(selected.holding)}</dd>
          </div>
          <div>
            <dt>季末现金</dt>
            <dd>{money(selected.cash)}</dd>
          </div>
          <div>
            <dt>下季可收</dt>
            <dd>{money(selected.due)}</dd>
          </div>
        </dl>
      </section>
      <section className="panel research-panel stock-proof">
        <div className="panel-head">
          <h2>
            {max + 1} 个库存上限，为什么只用求解 {group.steps.length} 次？
          </h2>
        </div>
        <p className="note inset">
          上限是 {max - 1} 件时，最赚钱的方案只留了 {rows[max - 1].low} 件。把上限从 {max - 1} 逐步降到{" "}
          {rows[max - 1].low}
          ，这份方案仍然可行，限制变严也不会凭空多出更好的方案。因此这一段的最高利润完全相同，下一次直接算{" "}
          {rows[max - 1].low - 1} 件就够了。
        </p>
        <div className="panel-foot">
          <span>
            首轮不限制库存。另一套算法逐件核对了全部 {max + 1}{" "}
            个上限，最高利润一致。每个区间只展示一份最优方案。
          </span>
          <a href="#overview" className="link">
            <ArrowLeft size={15} />
            经营总览
          </a>
        </div>
      </section>
    </>
  );
}
