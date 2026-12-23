import { useId, useState } from "react";
import {
  ArrowRight,
  BadgeDollarSign,
  Boxes,
  ChartNoAxesCombined,
  ChevronRight,
  Gauge,
  ReceiptText,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { axis, int, money, palette, plans, policies, rate, type Workspace } from "./domain";
import { Change, ProductTag, Quarters, Segment, Tip } from "./ui";

function Mini({ points, color }: { points: number[]; color: string }) {
  const id = useId();
  return (
    <div className="mini" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={points.map((value) => ({ value }))}
          margin={{ top: 3, left: 1, right: 1, bottom: 0 }}
        >
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.23" />
              <stop offset="100%" stopColor={color} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <YAxis domain={["dataMin - 1", "dataMax + 1"]} hide />
          <Area
            isAnimationActive={false}
            dataKey="value"
            stroke={color}
            strokeWidth={1.8}
            type="monotone"
            dot={false}
            fill={"url(#" + id + ")"}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function Metrics({ w }: { w: Workspace }) {
  const { run, baseline } = w;
  const data: {
    key: "profit" | "revenue" | "cash" | "utilization";
    name: string;
    icon: LucideIcon;
    color: string;
    note: string;
  }[] = [
    {
      key: "profit",
      name: "累计经营利润",
      icon: ChartNoAxesCombined,
      color: "#069C78",
      note: "销售收入减已销成本、开工费、持有费、固定费用和末季存货损失。",
    },
    {
      key: "revenue",
      name: "累计销售收入",
      icon: BadgeDollarSign,
      color: "#507CEE",
      note: "按实际交付确认收入，包含尚未到账的赊销货款。",
    },
    {
      key: "cash",
      name: "期末现金余额",
      icon: Wallet,
      color: "#9770E5",
      note: "最后一季结算后的现金，不含下一季才收回的货款。",
    },
    {
      key: "utilization",
      name: "产能利用率",
      icon: Gauge,
      color: "#E69B27",
      note: "计划期内生产实际占用工时占全部可用工时的比例。",
    },
  ];
  return (
    <div className="kpis">
      {data.map(({ key, name, icon: Icon, color, note }) => {
        const val = run.summary[key];
        const points = run.periods.map((r) =>
          key === "utilization" ? (r.capacity ? (100 * r.hours) / r.capacity : 0) : r[key],
        );
        return (
          <article className="kpi panel" key={key}>
            <div className="label">
              <span className="metric-icon" style={{ color, backgroundColor: color + "15" }}>
                <Icon size={17} strokeWidth={2} />
              </span>
              {name}
              <Tip text={note} />
            </div>
            <div className={"value" + ((val ?? 0) < 0 ? " negative" : "")}>
              {key === "utilization" ? rate(val) : money(val ?? 0)}
            </div>
            <div className="compare">
              <Change value={val} base={baseline.summary[key]} isRate={key === "utilization"} />
              <span>较{policies[baseline.policy]}</span>
            </div>
            {points.length > 1 && <Mini color={color} points={points} />}
          </article>
        );
      })}
    </div>
  );
}

type TrendKey = "performance" | "cash" | "quantity";
const configs = {
  performance: [
    ["revenue", "销售收入"],
    ["profit", "经营利润"],
  ],
  cash: [
    ["cash", "期末现金"],
    ["due", "下季回款"],
  ],
  quantity: [
    ["made", "生产量"],
    ["sold", "销售量"],
  ],
};
export function Trend({ w }: { w: Workspace }) {
  const [mode, setMode] = useState<TrendKey>("performance");
  const id = useId();
  const rows = w.run.periods.map((r) => ({
    ...r,
    name: "Q" + r.q,
    made: r.items.reduce((a, i) => a + i.make, 0),
    sold: r.items.reduce((a, i) => a + i.spot + i.credit, 0),
  }));
  const config = configs[mode];
  const s = w.plan.scenario;
  const tight = rows
    .flatMap((r) =>
      [2, 5].map((i) => {
        const cash = r.events[i].balance;
        const floor = i === 2 ? s.production_floor : s.reserve;
        return { q: r.q, label: i === 2 ? "生产付款后" : "季末", cash, margin: cash - floor };
      }),
    )
    .reduce((a, b) => (b.margin < a.margin ? b : a));
  if (rows.length === 1) {
    return (
      <section className="panel chart-panel single-chart">
        <div className="panel-head">
          <h2>订单分配与还款</h2>
          <button className="link" onClick={() => w.open("repair")}>
            最少改动测算
            <ArrowRight size={15} />
          </button>
        </div>
        <div className="legend">
          <span>
            <i style={{ background: palette[0] }} />
            现款交付
          </span>
          <span>
            <i style={{ background: palette[1] }} />
            赊销交付
          </span>
          <small>单位：件</small>
        </div>
        <div className="orders">
          {plans(w.results).map((r) => {
            const items = r.periods[0].items;
            const spot = items.reduce((sum, i) => sum + i.spot, 0),
              credit = r.summary.sold - spot;
            return (
              <button
                className="order"
                key={r.policy}
                onClick={() => w.setActive(r.policy)}
                aria-pressed={r.policy === w.active}
              >
                <b>{policies[r.policy]}</b>
                <span className="split-bar">
                  {[spot, credit].map((n, i) =>
                    n > 0 ? <span key={i} style={{ background: palette[i], flex: n }} /> : null,
                  )}
                </span>
                <span className="split-count">
                  {spot} / {credit}
                </span>
                <span className={r.summary.gap ? "negative" : "positive"}>
                  {r.summary.gap ? "缺 " + money(r.summary.gap) : "余 " + money(r.summary.cash)}
                </span>
              </button>
            );
          })}
        </div>
        <div className="panel-foot">
          <span>
            收款 {money(w.run.periods[0].events[3].amount)} · 到期还本{" "}
            {money(w.plan.scenario.periods[0].debt)} · 季末余额 {money(w.run.summary.cash)}
          </span>
        </div>
      </section>
    );
  }
  return (
    <section className="panel trend chart-panel">
      <div className="panel-head">
        <h2>经营趋势</h2>
        <Segment<TrendKey>
          value={mode}
          onChange={setMode}
          title="经营趋势维度"
          options={[
            ["performance", "收入与利润"],
            ["cash", "现金流"],
            ["quantity", "产销量"],
          ]}
        />
      </div>
      <div className="legend">
        {config.map(([key, label], i) => (
          <span key={key}>
            <i style={{ backgroundColor: palette[i] }} />
            {label}
          </span>
        ))}
        <small>单位：{mode === "quantity" ? "件" : "元"}</small>
      </div>
      <div className="plot" role="img" aria-label={config.map((v) => v[1]).join("与") + "季度趋势"}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={rows}
            margin={{ top: 10, right: 14, left: -4, bottom: 0 }}
            onClick={(state) => {
              const i = Number(state.activeTooltipIndex);
              if (state.activeTooltipIndex != null && Number.isInteger(i)) w.setQ(i);
            }}
          >
            <defs>
              {config.map(([key], i) => (
                <linearGradient key={key} id={id + key} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={palette[i]} stopOpacity={i === 0 ? 0.18 : 0.1} />
                  <stop offset="100%" stopColor={palette[i]} stopOpacity={0.008} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="#DFE6EB" strokeDasharray="4 4" />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              interval={0}
              tickMargin={10}
              tick={{ fontSize: 12, fill: "#728094" }}
            />
            <YAxis
              tickFormatter={axis}
              tickCount={5}
              axisLine={false}
              tickLine={false}
              width={55}
              tickMargin={9}
              tick={{ fontSize: 12, fill: "#728094" }}
            />
            <Tooltip
              cursor={{ stroke: "#94A5AF", strokeDasharray: "3 4" }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="chart-tooltip">
                    <b>{payload[0].payload.name}</b>
                    {payload.map((p) => (
                      <div key={p.dataKey?.toString()}>
                        <i style={{ background: p.color }} />
                        {p.name}
                        <strong>
                          {mode === "quantity" ? int(Number(p.value)) + " 件" : money(Number(p.value))}
                        </strong>
                      </div>
                    ))}
                  </div>
                ) : null
              }
            />
            {config.map(([key, label], i) => (
              <Area
                key={key}
                dataKey={key}
                type="monotone"
                name={label}
                fill={"url(#" + id + key + ")"}
                stroke={palette[i]}
                strokeWidth={2.6}
                isAnimationActive={false}
                dot={{ r: 3.6, fill: "white", stroke: palette[i], strokeWidth: 2 }}
                activeDot={{ r: 5, stroke: "white", strokeWidth: 2 }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <button
        className="bottleneck"
        onClick={() => {
          w.setQ(tight.q - 1);
          w.navigate("cash");
        }}
      >
        <ReceiptText size={16} />
        <span>
          现金最紧时 · Q{tight.q} {tight.label}余额{" "}
          <b className={tight.margin < 0 ? "negative" : ""}>{money(tight.cash)}</b>
          {tight.cash !== tight.margin && (
            <small>
              ，{tight.margin < 0 ? "低于要求 " : "超过底线 "}
              {money(Math.abs(tight.margin))}
            </small>
          )}
        </span>
        <strong>
          查看流水
          <ArrowRight size={14} />
        </strong>
      </button>
    </section>
  );
}
export function Mix({ w }: { w: Workspace }) {
  const [mode, setMode] = useState<"units" | "sales">("units");
  const [hover, setHover] = useState<number | null>(null);
  const data = w.plan.scenario.products.map((p, i) => ({
    name: p.name,
    value: w.run.periods.reduce(
      (n, q) => n + (mode === "units" ? q.items[i].spot + q.items[i].credit : q.items[i].revenue),
      0,
    ),
  }));
  const total = data.reduce((n, p) => n + p.value, 0);
  const selected = hover != null ? data[hover] : null;
  return (
    <section className="panel chart-panel mix">
      <div className="panel-head">
        <h2>产品构成</h2>
        <Segment<"units" | "sales">
          value={mode}
          onChange={setMode}
          title="产品构成维度"
          options={[
            ["units", "销量"],
            ["sales", "收入"],
          ]}
        />
      </div>
      <div className="mix-body">
        <div className="ring">
          <PieChart width={170} height={170}>
            <Pie
              data={total ? data : [{ name: "暂无", value: 1 }]}
              dataKey="value"
              innerRadius={59}
              outerRadius={77}
              paddingAngle={total && data.length > 1 ? 2 : 0}
              stroke="none"
              startAngle={90}
              endAngle={-270}
              cornerRadius={3}
              isAnimationActive={false}
              onMouseEnter={(_, i) => total && setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              {(total ? data : [{ name: "暂无" }]).map((p, i) => (
                <Cell
                  key={p.name}
                  fill={total ? palette[i] : "#e8edee"}
                  opacity={selected && hover !== i ? 0.48 : 1}
                />
              ))}
            </Pie>
          </PieChart>
          <div className="ring-label">
            <b>{mode === "units" ? int(selected?.value ?? total) : axis(selected?.value ?? total)}</b>
            <span>{selected ? selected.name : mode === "units" ? "总销量 (件)" : "总收入 (元)"}</span>
          </div>
        </div>
        <div className="mix-list">
          {data.map((p, i) => (
            <button
              key={p.name}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onClick={() => w.inspect(i)}
              title={"查看 " + p.name + " 本季明细"}
            >
              <i style={{ background: palette[i] }} />
              <span>{p.name}</span>
              <b>{mode === "units" ? int(p.value) : money(p.value)}</b>
              <em>{total ? rate(p.value / total) : "暂无"}</em>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
export function ProductionTable({ w, overview = false }: { w: Workspace; overview?: boolean }) {
  const row = w.run.periods[w.q];
  return (
    <section className="panel production">
      <div className="panel-head">
        <h2>生产与接单计划</h2>
        <Quarters w={w} />
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>产品名称</th>
              <th>期初库存</th>
              <th>计划生产</th>
              <th>现款上限</th>
              <th>赊销上限</th>
              <th>期末库存</th>
              <th className="left">工时占用</th>
              <th aria-label="查看明细" />
            </tr>
          </thead>
          <tbody>
            {row.items.map((item, i) => (
              <tr key={i} className="clickable" onClick={() => w.inspect(i)}>
                <td>
                  <ProductTag name={item.name} index={i} />
                </td>
                <td>{int(item.initial)}</td>
                <td className="strong">{int(item.make)}</td>
                <td>{int(item.spot_cap)}</td>
                <td>{int(item.credit_cap)}</td>
                <td>{int(item.stock)}</td>
                <td>
                  <div className="barcell">
                    <div className="usage">
                      <div
                        style={{
                          width: rate(item.hours / (row.capacity || 1)),
                          backgroundColor: palette[i],
                        }}
                      />
                    </div>
                    {row.capacity ? rate(item.hours / row.capacity) : "暂无"}
                  </div>
                </td>
                <td>
                  <button
                    className="icon tiny"
                    title="查看产销明细"
                    aria-label={"查看" + item.name + "明细"}
                  >
                    <ChevronRight size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel-foot">
        <span>
          <Boxes size={15} />
          总产量 {int(row.items.reduce((v, x) => v + x.make, 0))} 件 <span className="dot-div">·</span>{" "}
          已用 {int(row.hours)} / {int(row.capacity)} 小时
        </span>
        <button
          className="link"
          onClick={() => (overview ? w.navigate("production") : w.open("manual"))}
        >
          {overview ? "完整生产计划" : "编辑我的方案"}
          <ArrowRight size={15} />
        </button>
      </div>
    </section>
  );
}
export function Dashboard({ w, factory }: { w: Workspace; factory: boolean }) {
  const stockExample =
    factory &&
    w.active === "rolling" &&
    w.plan.horizon === 3 &&
    !w.plan.shocks?.some((x) => x.spot !== 100 || x.credit !== 100) &&
    w.run.periods[0].items[1]?.stock === 137;
  return (
    <>
      <Metrics w={w} />
      <div className="charts">
        <Trend w={w} />
        <Mix w={w} />
      </div>
      {stockExample && (
        <a className="stock-entry" href="#experiment/stock/3/136">
          <Boxes size={17} />
          <strong>为什么第一季要备货 137 件 Air？</strong>
          <span>仓位少一件，看看工厂怎么改排产</span>
          <ArrowRight size={16} />
        </a>
      )}
      <ProductionTable w={w} overview />
    </>
  );
}
