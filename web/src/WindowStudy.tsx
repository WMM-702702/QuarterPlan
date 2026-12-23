import { useState, type ReactNode } from "react";
import { ArrowLeftRight, ChevronRight, Play } from "lucide-react";
import { money, rate } from "./domain";
import { Segment, Tip, useRoute } from "./ui";
import type { PairStats, ResearchProps } from "./Research";
import "./windows.css";

type Totals = { profit: number; gap: number };
type Contrast = {
  paired: PairStats;
  common: PairStats;
  only: number;
  other: number;
  neither: number;
  example: null | { id: string; spot: number[]; credit: number[]; selected: Totals; reference: Totals };
};
export type WindowGroup = {
  case: "factory" | "peak";
  regime: "regular" | "slump";
  count: number;
  common: number;
  points: { horizon: number; gaps: number; unproven: number; vs: Record<number, Contrast> }[];
};
type View = { group: WindowGroup; selected: number; ref: number; scope: "common" | "paired" };
type Props = ResearchProps & {
  groups: WindowGroup[];
  download: ReactNode;
  baseDownload: ReactNode;
  formatDelta: (n: number | null) => string;
};
const pathOf = (v: View) => [v.group.case, v.group.regime, v.selected, v.ref, v.scope].join("/");

function normalize({ group, selected, ref, scope }: View): View {
  const limit = group.points.length;
  if (!Number.isInteger(ref) || ref < 1 || ref > limit) ref = 1;
  if (!Number.isInteger(selected) || selected < 1 || selected > limit) selected = 3;
  if (selected === ref) selected = ref === 3 ? 1 : 3;
  return { group, selected, ref, scope };
}

export function WindowStudy({
  groups,
  download,
  baseDownload,
  formatDelta,
  scenarios,
  busy,
  replay,
}: Props) {
  const [, , plant, market, h, base, scopeKey] = useRoute();
  const [view, set] = useState<View>(() =>
    normalize({
      group:
        groups.find((g) => g.case === plant && g.regime === market) ??
        groups.find((g) => g.case === "factory" && g.regime === "regular") ??
        groups[0],
      selected: Number(h),
      ref: Number(base),
      scope: scopeKey === "paired" ? "paired" : "common",
    }),
  );
  const { group: g, selected, ref, scope } = view;
  const change = (fields: Partial<View>) => {
    const next = normalize({ ...view, ...fields });
    history.replaceState(null, "", "#experiment/windows/" + pathOf(next));
    set(next);
  };
  const pick = (plant: string, market: string) => {
    const group = groups.find((g) => g.case === plant && g.regime === market);
    if (group) change({ group });
  };
  const current = g.points.find((p) => p.horizon === selected)!;
  const info = current.vs[ref];
  const stats = info[scope];
  const ex = info.example;
  const parts: [string, number, string][] = [
    ["两种都够", info.paired.count, "#10876e"],
    ["仅 " + selected + " 季够", info.only, "#4175c9"],
    ["仅 " + ref + " 季够", info.other, "#ce7426"],
    ["两种都缺", info.neither, "#697886"],
  ];
  const unknown = g.count - parts.reduce((sum, p) => sum + p[1], 0);
  const compare = (length: number, expected: Totals) => {
    if (!ex) return;
    replay(
      {
        scenario: scenarios[g.case],
        horizon: length,
        guard: 80,
        shocks: ex.spot.map((spot, i) => ({ spot, credit: ex.credit[i] })),
      },
      { study: "windows", id: ex.id, context: pathOf(view), results: { rolling: expected } },
    );
  };
  return (
    <>
      <section className="panel research-panel windows-panel">
        <div className="panel-head">
          <h2>多看几季，利润和现金怎么变？</h2>
          {download}
        </div>
        <div className="study-settings">
          <Segment
            title="工厂案例"
            options={[
              ["factory", "六季度工厂"],
              ["peak", "四季度工厂"],
            ]}
            value={g.case}
            onChange={(p) => pick(p, g.regime)}
          />
          <Segment
            title="需求变化"
            options={[
              ["regular", "日常波动"],
              ["slump", "连续两季下滑"],
            ]}
            value={g.regime}
            onChange={(v) => pick(g.case, v)}
          />
          <label>
            对照方案
            <select
              value={ref}
              aria-label="对照方案的规划长度"
              onChange={(e) =>
                change({ ref: +e.target.value, selected: +e.target.value === selected ? ref : selected })
              }
            >
              {g.points.map((p) => (
                <option key={p.horizon} value={p.horizon}>
                  {p.horizon === 1 ? "只算当季" : "规划 " + p.horizon + " 季"}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="note inset">
          同一批 {g.count}{" "}
          组订单。每次规划都包含当季，只执行第一季，结算后重算。即使规划到最后一季，决策时也只知道预测。
        </p>
        <div className="window-basis">
          <span>
            利润比较{" "}
            <Tip text="先对同一组订单计算利润差，再取中位数。只比较所有长度都可付款的订单时，每行的样本完全相同。" />
          </span>
          <Segment
            title="规划长度的可比订单"
            options={[
              ["common", "所有长度都可行"],
              ["paired", "仅比较双方可行"],
            ]}
            value={scope}
            onChange={(scope) => change({ scope })}
          />
        </div>
        <div className="table-wrap">
          <table className="window-table">
            <thead>
              <tr>
                <th>规划长度</th>
                <th>出现缺口的次数</th>
                <th>相对 {ref} 季的利润差</th>
                <th>可比订单</th>
                <th>利润更高</th>
              </tr>
            </thead>
            <tbody>
              {g.points.map((p) => {
                const value = p.vs[ref][scope];
                const active = p.horizon === selected;
                const reference = p.horizon === ref;
                return (
                  <tr key={p.horizon} className={active ? "chosen" : undefined}>
                    <td>
                      {reference ? (
                        <span className="muted">{p.horizon} 季 · 对照</span>
                      ) : (
                        <button
                          className="link"
                          aria-pressed={active}
                          aria-label={"比较规划 " + p.horizon + " 季"}
                          onClick={() => change({ selected: p.horizon })}
                        >
                          {p.horizon} 季<ChevronRight size={14} />
                        </button>
                      )}
                    </td>
                    <td>
                      <div className="window-interval">
                        <span>
                          <i style={{ width: rate(p.gaps / g.count) }} />
                        </span>
                        <b>{p.gaps}</b>
                        <small>/ {g.count}</small>
                      </div>
                      {p.unproven > 0 && <small>另有 {p.unproven} 组未完成</small>}
                    </td>
                    <td
                      className={
                        value.median == null || !value.median
                          ? ""
                          : value.median > 0
                            ? "positive"
                            : "negative"
                      }
                    >
                      {reference ? "参照" : formatDelta(value.median)}
                      <span className="window-condensed">{value.count} 组可比</span>
                    </td>
                    <td>{value.count}</td>
                    <td>{reference ? "参照" : value.wins + " 组"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="panel-foot">
          <span>
            1 季与 3 季的结果来自订单波动实验。其余长度使用相同订单重新求解。{g.common}{" "}
            组在所有规划长度下都能付清。
          </span>
          {baseDownload}
        </div>
      </section>
      <section className="panel research-panel window-pair">
        <div className="panel-head">
          <h2>
            规划 {selected} 季与 {ref} 季，谁能按时付款？
          </h2>
          <button className="link" onClick={() => change({ ref: selected, selected: ref })}>
            <ArrowLeftRight size={15} />
            交换对照
          </button>
        </div>
        <div className="window-split">
          <div className="fund-strip" aria-hidden="true">
            {parts.map(([label, count, color]) => (
              <span key={label} style={{ background: color, width: (100 * count) / g.count + "%" }} />
            ))}
          </div>
          <dl>
            {parts.map(([label, count, color]) => (
              <div key={label}>
                <dt>
                  <i style={{ background: color }} />
                  {label}
                </dt>
                <dd>{count} 组</dd>
              </div>
            ))}
          </dl>
          {unknown > 0 && <p>另有 {unknown} 组未完成，未参与比较。</p>}
          <p className="window-finding">
            {scope === "common" ? "所有长度均可付款的" : "这两种长度均可付款的"} {stats.count} 组中，
            {selected} 季方案
            {stats.count ? (
              <>
                利润更高 {stats.wins} 组，持平 {stats.ties} 组，利润差中位数为{" "}
                <b>{formatDelta(stats.median)}</b>。
              </>
            ) : (
              "没有可比较的利润记录。"
            )}
          </p>
        </div>
        {ex && (
          <div className="window-example">
            <div>
              <strong>{ex.id}</strong>
              <span>首组付款结果不同的订单</span>
            </div>
            {(
              [
                [selected, ex.selected],
                [ref, ex.reference],
              ] as const
            ).map(([length, r]) => (
              <div key={length}>
                <span>规划 {length} 季</span>
                <strong className={r.gap ? "negative" : "positive"}>
                  {r.gap ? "缺 " + money(r.gap) : "可付清"}
                </strong>
                <button className="link" disabled={busy} onClick={() => compare(length, r)}>
                  <Play size={13} />
                  复算 {length} 季
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
