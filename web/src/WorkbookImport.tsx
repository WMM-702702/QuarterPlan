import { useEffect, useState } from "react";
import { ArrowRight, Check, CircleAlert, FileSpreadsheet } from "lucide-react";
import { int, money, type Action, type Plan, type Workspace } from "./domain";
import { ProductTag, Segment, Sheet } from "./ui";
import { sameConditions } from "./workbook";
import "./workbook.css";

type Props = {
  file: File;
  w: Workspace;
  draft: Action[][];
  source: string;
  close: () => void;
  fill: (rows: Action[][]) => void;
  error: string;
};
const columns = ["make", "spot", "credit"] as const;

export function WorkbookImport({ file, w, draft, source, close, fill, error }: Props) {
  const [result, set] = useState<{ plan?: Plan; error?: string }>({});
  const [selected, select] = useState<number>();
  useEffect(() => {
    if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 1_048_576) {
      set({ error: "请选择 1 MB 以内的 .xlsx 练习表。" });
      return;
    }
    const worker = new Worker(new URL("./workbook.worker.ts", import.meta.url), { type: "module" });
    const timer = window.setTimeout(() => {
      worker.terminate();
      set({ error: "读取超时，请确认文件为六季工厂练习表。" });
    }, 15000);
    worker.onmessage = (e) => {
      clearTimeout(timer);
      set(e.data);
      worker.terminate();
    };
    worker.onerror = () => {
      clearTimeout(timer);
      set({ error: "未能读取练习表，请重新打开文件。" });
      worker.terminate();
    };
    worker.postMessage(file);
    return () => {
      clearTimeout(timer);
      worker.terminate();
    };
  }, [file]);
  const { plan } = result,
    rows = plan?.manual,
    factory = plan?.scenario;
  const same = factory && sameConditions(w.plan.scenario, factory);
  const compare = same && !w.plan.shocks?.some((q) => q.spot !== 100 || q.credit !== 100);
  const changes =
    rows?.map((r, t) =>
      !compare ? 0 : r.reduce((n, a, i) => n + columns.filter((c) => a[c] !== draft[t][i][c]).length, 0),
    ) ?? [];
  const q =
    selected ??
    Math.max(
      0,
      changes.findIndex((n) => n > 0),
    );
  const count = changes.reduce((sum, x) => sum + x, 0);
  const apply = async () => {
    if (plan && (await w.solve(plan, "manual"))) {
      w.setQ(q);
      w.navigate("compare");
    }
  };
  return (
    <Sheet
      title="核对 Excel 练习表"
      onClose={close}
      wide
      footer={
        <>
          <button className="btn" onClick={close} disabled={w.busy}>
            取消
          </button>
          {compare && rows && (
            <button className="btn" onClick={() => fill(rows)} disabled={w.busy}>
              填入草稿
            </button>
          )}
          {rows && (
            <button className="btn primary" onClick={apply} disabled={w.busy}>
              {compare ? "核算并对比" : "按表中条件核算"}
              <ArrowRight size={15} />
            </button>
          )}
        </>
      }
    >
      <div className="book-file">
        <FileSpreadsheet size={19} />
        <span>{file.name}</span>
      </div>
      {!plan && !result.error && (
        <div role="status" className="notice">
          正在本机读取练习表…
        </div>
      )}
      {result.error && (
        <div className="notice alert" role="alert">
          <CircleAlert size={17} />
          {result.error}
        </div>
      )}
      {factory && rows && (
        <>
          <div className={"notice book-note" + (compare ? "" : " warn")} role="status">
            {compare ? <Check size={17} /> : <CircleAlert size={17} />}
            <span>
              {compare
                ? "18 行已匹配。与「" +
                  source +
                  "」相比，" +
                  (count ? count + " 个数字有改动。" : "没有改动。")
                : "当前场景或订单与练习表不同。确认后将切换到表中工厂，按表中预测成交并替换当前方案。"}
            </span>
          </div>
          <dl className="book-summary">
            <div>
              <dt>期初现金</dt>
              <dd>{money(factory.cash)}</dd>
            </div>
            <div>
              <dt>上季待收</dt>
              <dd>{money(factory.receivable)}</dd>
            </div>
            <div>
              <dt>生产后至少留</dt>
              <dd>{money(factory.production_floor)}</dd>
            </div>
            <div>
              <dt>季末至少留</dt>
              <dd>{money(factory.reserve)}</dd>
            </div>
          </dl>
          <div className="book-quarters">
            <Segment
              title="练习表季度"
              value={q}
              options={rows.map((_, i) => [i, "Q" + (i + 1)])}
              onChange={select}
            />
            <span>
              Q{q + 1} · 占用{" "}
              {int(rows[q].reduce((v, a, i) => v + a.make * factory.products[i].hours, 0))} /{" "}
              {int(factory.periods[q].capacity)} 小时
            </span>
          </div>
          <div className="book-rows table-wrap">
            <table>
              <thead>
                <tr>
                  <th>产品</th>
                  <th>生产量</th>
                  <th>现款上限</th>
                  <th>赊销上限</th>
                </tr>
              </thead>
              <tbody>
                {rows[q].map((r, i) => (
                  <tr key={i}>
                    <td>
                      <ProductTag name={factory.products[i].name} index={i} />
                    </td>
                    {columns.map((key) => {
                      const old = compare ? draft[q][i][key] : r[key];
                      return (
                        <td key={key}>
                          {r[key] !== old ? (
                            <span className="book-change">
                              <del>{int(old)}</del>
                              <ArrowRight size={13} aria-hidden />
                              <strong>{int(r[key])}</strong>
                            </span>
                          ) : (
                            int(r[key])
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="book-terms">
            本季固定支出 {money(factory.periods[q].overhead)} · 还本 {money(factory.periods[q].debt)}
            。从文件核算时，滚动方案看三季，保守方案按八成订单计算。
          </div>
          {error && (
            <div className="notice alert" role="alert">
              {error}
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}
