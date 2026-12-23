import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  ClipboardPaste,
  Copy,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { manualConflict, parsePlanTable, tableText } from "./planTable";
import { WorkbookImport } from "./WorkbookImport";
import type { Action } from "./domain";
import {
  int,
  money,
  policies,
  rate,
  toManual,
  type Product,
  type Scenario,
  type Workspace,
} from "./domain";
import { Mark, Numeric, ProductTag, Segment, Sheet, Tip } from "./ui";

type Props = { w: Workspace; close: () => void; error: string };
type Kind = "funds" | "products" | "demand";
const fields: [Exclude<keyof Product, "name">, string, number, number][] = [
  ["cost", "单位成本", 1, 100000],
  ["hours", "单位工时", 1, 1000],
  ["stock", "期初库存", 0, 100000],
  ["setup", "开工费", 0, 100000000],
  ["holding", "单位仓储费", 0, 100000000],
  ["spot_price", "现款价", 1, 1000000],
  ["credit_price", "赊销价", 1, 1000000],
];
const capital: ["cash" | "receivable" | "reserve" | "production_floor", string][] = [
  ["cash", "期初现金"],
  ["receivable", "首季待收货款"],
  ["reserve", "每季末最低余额"],
  ["production_floor", "生产后最低余额"],
];
export function Parameters({ w, close, error }: Props) {
  const [draft, setDraft] = useState(() => structuredClone(w.plan.scenario));
  const [h, setH] = useState(w.plan.horizon);
  const [guard, setGuard] = useState(w.plan.guard);
  const [keep, setKeep] = useState(!!w.plan.manual);
  const [tab, setTab] = useState<Kind>("funds");
  const edit = (f: (copy: Scenario) => void) =>
    setDraft((prev) => {
      const copy = structuredClone(prev);
      f(copy);
      return copy;
    });
  const resize = (n: number) =>
    edit((s) => {
      while (s.periods.length < n) s.periods.push(structuredClone(s.periods.at(-1)!));
      s.periods.length = n;
    });
  const remove = (i: number) =>
    edit((s) => {
      s.products.splice(i, 1);
      s.periods.forEach((t) => t.demands.splice(i, 1));
    });
  const add = () =>
    edit((s) => {
      let n = s.products.length + 1;
      while (s.products.some((p) => p.name === "新产品 " + n)) n++;
      s.products.push({
        name: "新产品 " + n,
        cost: 100,
        hours: 1,
        holding: 2,
        setup: 0,
        stock: 0,
        spot_price: 150,
        credit_price: 180,
      });
      s.periods.forEach((t) => t.demands.push({ spot: 0, credit: 0 }));
    });
  const reset = () => {
    setDraft(structuredClone(w.plan.scenario));
    setH(w.plan.horizon);
    setGuard(w.plan.guard);
    setKeep(!!w.plan.manual);
    setInvalid("");
  };
  const shocks = w.plan.shocks?.length === draft.periods.length ? w.plan.shocks : null;
  const next = {
    scenario: draft,
    horizon: h,
    guard,
    shocks,
    include_protected: w.plan.include_protected,
    manual: keep ? w.plan.manual : null,
  };
  const conflict = keep ? manualConflict(w.plan, next) : "";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!conflict) void w.solve(next, "rolling");
  };
  const [invalid, setInvalid] = useState("");
  return (
    <Sheet
      title="调整经营参数"
      onClose={close}
      wide
      footer={
        <>
          <button className="link" onClick={reset}>
            <RotateCcw size={15} />
            还原
          </button>
          <span className="spacer" />
          <button className="btn" onClick={close}>
            取消
          </button>
          <button type="submit" form="params" className="btn primary" disabled={w.busy || !!conflict}>
            <Check size={17} />
            {w.busy ? "正在求解" : "应用并优化"}
          </button>
        </>
      }
    >
      <Segment<Kind>
        title="参数类型"
        options={[
          ["funds", "资金与产能"],
          ["products", "产品与成本"],
          ["demand", "订单预测"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {w.plan.manual && (
        <div className="keep-plan">
          <label className="checkbox">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            保留我的方案，按新参数重新核算
          </label>
          {conflict ? (
            <p role="alert" className="negative">
              {conflict} 请调整参数，或取消勾选后移除原方案。
            </p>
          ) : !keep ? (
            <p role="status">应用后将从当前工作区移除手填方案。</p>
          ) : null}
        </div>
      )}
      <form
        id="params"
        noValidate
        onSubmit={(e) => {
          const bad = e.currentTarget.querySelector<HTMLInputElement>("input:invalid");
          if (bad) {
            e.preventDefault();
            setTab(bad.closest("fieldset")!.id as Kind);
            setInvalid((bad.getAttribute("aria-label") || "参数") + "：请填写允许范围内的整数或名称");
            return;
          }
          setInvalid("");
          submit(e);
        }}
      >
        <fieldset id="funds" hidden={tab !== "funds"}>
          <div className="field-grid">
            <label>
              场景名称
              <input
                aria-label="场景名称"
                value={draft.name}
                maxLength={32}
                required
                onChange={(e) =>
                  edit((s) => {
                    s.name = e.target.value;
                  })
                }
              />
            </label>
            <label>
              经营季度数
              <select value={draft.periods.length} onChange={(e) => resize(+e.target.value)}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <option value={i} key={i}>
                    {i} 季度
                  </option>
                ))}
              </select>
            </label>
            {capital.map(([k, label]) => (
              <label key={k}>
                {label}（元）
                <Numeric
                  value={draft[k]}
                  label={label}
                  set={(v) =>
                    edit((s) => {
                      s[k] = v;
                    })
                  }
                />
              </label>
            ))}
            <label>
              滚动优化前瞻期{" "}
              <Tip text="每次提前考虑的季度数，包含当前季度。剩余季度不足时只算到最后一季。" />
              <select value={h} onChange={(e) => setH(+e.target.value)}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <option key={i} value={i}>
                    {i} 季度
                  </option>
                ))}
              </select>
            </label>
            <label>
              保守滚动订单比例 (%)
              <Numeric label="保守滚动订单比例" value={guard} min={10} max={100} set={setGuard} />
            </label>
          </div>
          <h3>季度可用工时与支出</h3>
          <div className="table-wrap">
            <table className="inputs">
              <thead>
                <tr>
                  <th>季度</th>
                  <th>可用工时</th>
                  <th>固定费用 (元)</th>
                  <th>到期还本 (元)</th>
                </tr>
              </thead>
              <tbody>
                {draft.periods.map((t, i) => (
                  <tr key={i}>
                    <td>Q{i + 1}</td>
                    {(["capacity", "overhead", "debt"] as const).map((k, j) => (
                      <td key={k}>
                        <Numeric
                          label={"Q" + (i + 1) + ["可用工时", "固定费用", "到期还本"][j]}
                          max={j === 0 ? 1000000 : 100000000}
                          value={t[k]}
                          set={(v) =>
                            edit((s) => {
                              s.periods[i][k] = v;
                            })
                          }
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </fieldset>
        <fieldset id="products" hidden={tab !== "products"}>
          <div className="note">
            金额单位为元，库存单位为件。开工费按单款产品每个生产季度收取一次；仓储费按季末剩余件数计收。
          </div>
          {draft.products.map((p, i) => (
            <div className="group" key={i}>
              <div className="group-head">
                <h3>产品 {i + 1}</h3>
                <button
                  type="button"
                  className="icon"
                  title="移除产品"
                  disabled={draft.products.length === 1}
                  onClick={() => remove(i)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <div className="field-grid product-grid">
                <label>
                  产品名称
                  <input
                    required
                    aria-label={"产品 " + (i + 1) + " 名称"}
                    maxLength={32}
                    value={p.name}
                    onChange={(e) =>
                      edit((s) => {
                        s.products[i].name = e.target.value;
                      })
                    }
                  />
                </label>
                {fields.map(([k, label, min, max]) => (
                  <label key={k}>
                    {label}
                    <Numeric
                      label={"产品 " + (i + 1) + label}
                      value={p[k]}
                      min={min}
                      max={max}
                      set={(v) =>
                        edit((s) => {
                          s.products[i][k] = v;
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
          {draft.products.length < 4 && (
            <button type="button" className="btn" onClick={add}>
              <Plus size={16} />
              新增产品
            </button>
          )}
        </fieldset>
        <fieldset id="demand" hidden={tab !== "demand"}>
          <div className="note">
            预计分到本队的订单量，单位为件。现款当季到账，赊销下一季初到账。市场总需求不等于本队获单量。
          </div>
          {draft.products.map((p, i) => (
            <div className="group" key={i}>
              <h3>{p.name}</h3>
              <div className="table-wrap">
                <table className="inputs">
                  <thead>
                    <tr>
                      <th>市场</th>
                      {draft.periods.map((_, t) => (
                        <th key={t}>Q{t + 1}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(["spot", "credit"] as const).map((k, j) => (
                      <tr key={k}>
                        <td>{j ? "赊销" : "现款"}</td>
                        {draft.periods.map((q, t) => (
                          <td key={t}>
                            <Numeric
                              label={p.name + " Q" + (t + 1) + (j ? " 赊销订单" : " 现款订单")}
                              value={q.demands[i][k]}
                              max={100000}
                              set={(v) =>
                                edit((s) => {
                                  s.periods[t].demands[i][k] = v;
                                })
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </fieldset>
      </form>
      {w.plan.shocks && (
        <div className="note">
          {shocks ? "本次保留已设置的订单情景。" : "季度数已改变，应用后将清除原订单情景。"}
        </div>
      )}
      {(error || invalid) && (
        <p className="error" role="alert">
          {invalid || error}
        </p>
      )}
    </Sheet>
  );
}

export function Manual({ w, close, error, workbook }: Props & { workbook?: File }) {
  const [rows, set] = useState(() => toManual(w.results.manual ?? w.results.greedy));
  const fileInput = useRef<HTMLInputElement>(null);
  const [book, setBook] = useState(workbook);
  const [fromToolbar, setFromToolbar] = useState(!!workbook);
  const [source, setSource] = useState<string>((w.results.manual ?? w.results.greedy).policy);
  const [paste, setPaste] = useState<string>();
  const [copied, mark] = useState(false);
  const copy = async () => {
    const text = tableText(w.plan.scenario, rows);
    try {
      await navigator.clipboard.writeText(text);
      mark(true);
      setTimeout(() => mark(false), 1800);
    } catch {
      setPaste(text);
    }
  };
  if (book)
    return (
      <WorkbookImport
        file={book}
        w={w}
        error={error}
        draft={rows}
        source={source === "draft" ? "当前草稿" : policies[source as keyof typeof policies]}
        close={() => {
          if (!w.busy) {
            if (fromToolbar) close();
            else setBook(undefined);
          }
        }}
        fill={(next) => {
          set(next);
          setSource("draft");
          setBook(undefined);
          setFromToolbar(false);
        }}
      />
    );
  if (paste !== undefined) {
    let candidate: Action[][] | undefined,
      warning = "";
    if (paste.trim())
      try {
        candidate = parsePlanTable(paste, w.plan);
      } catch (e) {
        warning = e instanceof Error ? e.message : "表格格式有误";
      }
    return (
      <Sheet
        key="paste"
        title="从 Excel 粘贴方案"
        wide
        onClose={() => setPaste(undefined)}
        footer={
          <>
            <button className="btn" onClick={() => setPaste(undefined)}>
              返回
            </button>
            <button
              className="btn primary"
              disabled={!candidate}
              onClick={() => {
                if (candidate) {
                  set(candidate);
                  setSource("draft");
                  setPaste(undefined);
                }
              }}
            >
              <Check size={16} />
              填入草稿
            </button>
          </>
        }
      >
        <div className="paste-info">
          <span>
            {w.plan.scenario.name} · {w.plan.scenario.periods.length} 季 ·{" "}
            {w.plan.scenario.products.length} 种产品
          </span>
          <button className="link" onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? "已复制" : "复制当前表格"}
          </button>
        </div>
        <label className="paste-area">
          季度、产品、生产量、现款上限、赊销上限
          <textarea
            autoFocus
            spellCheck={false}
            aria-label="Excel 方案数据"
            placeholder="粘贴表格数据，可包含表头"
            maxLength={65537}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
          />
        </label>
        {warning && (
          <div role="alert" className="notice alert">
            <CircleAlert size={17} />
            {warning}
          </div>
        )}
        {candidate && (
          <>
            <div className="notice" role="status">
              <Check size={17} />
              已匹配 {candidate.flat().length} 行。工时和库存足够，资金将在核算时检查。
            </div>
            <div className="table-wrap preview-import">
              <table>
                <thead>
                  <tr>
                    <th>季度</th>
                    <th>生产量</th>
                    <th>现款上限</th>
                    <th>赊销上限</th>
                    <th>占用工时</th>
                  </tr>
                </thead>
                <tbody>
                  {candidate.map((row, i) => (
                    <tr key={i}>
                      <td>Q{i + 1}</td>
                      {(["make", "spot", "credit"] as const).map((k) => (
                        <td key={k}>{int(row.reduce((v, a) => v + a[k], 0))}</td>
                      ))}
                      <td>
                        {int(row.reduce((v, a, j) => v + a.make * w.plan.scenario.products[j].hours, 0))}{" "}
                        / {int(w.plan.scenario.periods[i].capacity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Sheet>
    );
  }
  return (
    <Sheet
      title="我的生产与接单方案"
      wide
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" type="submit" form="manual" disabled={w.busy}>
            核算并对比
            <ArrowRight size={16} />
          </button>
        </>
      }
    >
      <div className="field-grid">
        <label>
          用已有方案填充
          <select
            value={source}
            onChange={(e) => {
              const r = w.results[e.target.value as keyof typeof w.results]!;
              set(toManual(r));
              setSource(r.policy);
            }}
          >
            {source === "draft" && (
              <option value="draft" disabled>
                已编辑的草稿
              </option>
            )}
            {Object.values(w.results).map((r) => (
              <option key={r.policy} value={r.policy}>
                {policies[r.policy]}
              </option>
            ))}
          </select>
        </label>
        <div className="paste-controls">
          <input
            type="file"
            hidden
            ref={fileInput}
            accept=".xlsx"
            aria-label="选择 Excel 练习表"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) setBook(f);
              e.currentTarget.value = "";
            }}
          />
          <button className="btn" onClick={() => fileInput.current?.click()}>
            <FileSpreadsheet size={15} />
            打开 Excel
          </button>
          <button className="btn" onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? "已复制" : "复制到 Excel"}
          </button>
          <button className="btn" onClick={() => setPaste("")}>
            <ClipboardPaste size={15} />
            粘贴表格
          </button>
        </div>
      </div>
      <div className="note">
        手动计划锁定全部季度。承诺的接单总量不能超过期初库存加本季产量。资金不足时仍会保留原决定，并显示缺口。
      </div>
      <form
        id="manual"
        onSubmit={async (e) => {
          e.preventDefault();
          const success = await w.solve({ ...w.plan, manual: rows }, "manual");
          if (success) w.navigate("compare");
        }}
      >
        {rows.map((row, t) => (
          <div key={t} className="group">
            <h3>
              Q{t + 1} <small> 可用 {int(w.plan.scenario.periods[t].capacity)} 小时</small>
            </h3>
            <div className="table-wrap">
              <table className="inputs">
                <thead>
                  <tr>
                    <th>产品</th>
                    <th>生产量</th>
                    <th>现款上限</th>
                    <th>赊销上限</th>
                  </tr>
                </thead>
                <tbody>
                  {row.map((item, i) => (
                    <tr key={i}>
                      <td>{w.plan.scenario.products[i].name}</td>
                      {(["make", "spot", "credit"] as const).map((k, j) => (
                        <td key={k}>
                          <Numeric
                            label={
                              "Q" +
                              (t + 1) +
                              w.plan.scenario.products[i].name +
                              ["生产量", "现款上限", "赊销上限"][j]
                            }
                            value={item[k]}
                            max={j === 0 ? 1000000 : 100000}
                            set={(v) => {
                              setSource("draft");
                              set((prev) => {
                                const next = structuredClone(prev);
                                next[t][i][k] = v;
                                return next;
                              });
                            }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Sheet>
  );
}

export function Detail({ w, close, index }: Props & { index: number }) {
  const r = w.run.periods[w.q],
    item = r.items[index],
    p = w.plan.scenario.products[index];
  const d = w.plan.scenario.periods[w.q].demands[index];
  return (
    <Sheet
      title={"Q" + r.q + " · 产销明细"}
      onClose={close}
      footer={
        <button className="btn primary" onClick={() => w.open("parameters")}>
          调整经营参数
          <ArrowRight size={16} />
        </button>
      }
    >
      <div className="group-head">
        <ProductTag name={p.name} index={index} />
        <Mark>{policies[w.active]}</Mark>
      </div>
      <h3>订单与实际交付</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>市场</th>
              <th>预计获单</th>
              <th>接单上限</th>
              <th>可获订单</th>
              <th>交付</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>现款</td>
              <td>{d.spot}</td>
              <td>{item.spot_cap}</td>
              <td>{item.available_spot}</td>
              <td>{item.spot}</td>
            </tr>
            <tr>
              <td>赊销</td>
              <td>{d.credit}</td>
              <td>{item.credit_cap}</td>
              <td>{item.available_credit}</td>
              <td>{item.credit}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h3>库存核对</h3>
      <div className="formula">
        期初 {item.initial} + 生产 {item.make} − 交付 {item.spot + item.credit} = 期末 {item.stock} 件
      </div>
      <dl className="lines">
        {[
          ["生产工时", int(item.hours) + " 小时"],
          ["占用全季产能", r.capacity ? rate(item.hours / r.capacity) : "暂无"],
          ["本季开工与生产", money(item.make * p.cost + (item.make ? p.setup : 0))],
          ["本季仓储费", money(item.stock * p.holding)],
          ["现款到账", money(item.spot * p.spot_price)],
          ["下季回款", money(item.credit * p.credit_price)],
          ["本季销售收入", money(item.revenue)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {item.stock > 0 && (
        <div className="notice">
          <CircleAlert size={17} />
          <span>
            期末剩余 {item.stock} 件，
            {r.q === w.run.periods.length ? "按零残值计入损失。" : "转入下一季可用库存。"}
          </span>
        </div>
      )}
    </Sheet>
  );
}
