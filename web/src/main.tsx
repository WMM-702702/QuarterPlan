import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { currentProgress, inBrowser, loadingEngine, subscribeLoad, type Origin } from "./transport";
import { version } from "../package.json";
import { createRoot } from "react-dom/client";
import {
  ArrowLeftRight,
  ArrowUpDown,
  BookOpenText,
  ChartNoAxesCombined,
  ChevronRight,
  CircleHelp,
  History,
  Download,
  Factory,
  FileJson,
  FileSpreadsheet,
  FlaskConical,
  Gauge,
  GraduationCap,
  Landmark,
  LayoutDashboard,
  LoaderCircle,
  Megaphone,
  Menu,
  PanelLeft,
  Play,
  Presentation,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  TriangleAlert,
  Upload,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  exportCSV,
  gapText,
  money,
  plans,
  policies,
  replayUrl,
  request,
  saveFile,
  type Page,
  type Panel,
  type Plan,
  type Policy,
  type ReplayRecord,
  type Results,
  type Scenario,
  type Workspace,
} from "./domain";
import { Dashboard } from "./Dashboard";
import { Practice } from "./Practice";
import { Funding } from "./Funding";
import { Protection } from "./Protection";
import { Review } from "./Review";
import { Repair } from "./Decision";
import { Production, Cash, Comparison, Stress, ReplayCheck } from "./Analysis";
import { About, Experiment, Model } from "./Evidence";
import { Parameters, Detail, Manual } from "./Editors";
import { Market } from "./MarketDesk";
import { Pick, Popover } from "./ui";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import "./layout.css";
import "./decision.css";
import "./market.css";

const sections: [string, [Page, string, LucideIcon][]][] = [
  [
    "经营工作台",
    [
      ["overview", "经营总览", LayoutDashboard],
      ["market", "广告与排产", Megaphone],
      ["production", "生产计划", Factory],
      ["cash", "资金流水", Wallet],
      ["compare", "方案对比", ArrowLeftRight],
      ["practice", "决策练习", GraduationCap],
      ["funding", "资金周转", Landmark],
    ],
  ],
  [
    "算法实验室",
    [
      ["stress", "压力测试", Gauge],
      ["protect", "现金保护", ShieldCheck],
      ["experiment", "实验记录", FlaskConical],
      ["review", "逐季复盘", History],
      ["model", "模型说明", BookOpenText],
    ],
  ],
];
const items = sections.flatMap((a) => a[1]);
const currentPage = (): Page =>
  items.find(([p]) => p === location.hash.slice(1).split("/")[0])?.[0] ?? "overview";
const storage = "quarterplan.plan.v1";
const newPlan = (s: Scenario): Plan => ({ scenario: s, horizon: 3, guard: 80 });
const msg = (e: unknown) => (e instanceof Error ? e.message : "无法处理本次请求");
const shortName = (s: Scenario) => s.name + " · " + s.periods.length + " 季度";

function SolveProgress({ cancel }: { cancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useSyncExternalStore(subscribeLoad, currentProgress);
  useEffect(() => {
    const el = dialog.current!;
    const timer = window.setTimeout(() => {
      if (el.isConnected && !el.open) el.showModal();
    }, 650);
    return () => {
      window.clearTimeout(timer);
      el.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="solve-progress"
      aria-label="求解进度"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <div className="progress-title">
        <LoaderCircle size={19} className="spin" />
        <h2>
          {stage?.policy
            ? "正在计算" + policies[stage.policy as Policy]
            : (stage?.stage ?? "正在求解经营方案")}
        </h2>
      </div>
      {stage?.total ? (
        <>
          <progress aria-label="已完成的策略" value={stage.done} max={stage.total} />
          <p>
            已完成 {stage.done} / {stage.total} 种方案
          </p>
        </>
      ) : (
        <p>{stage ? "首次下载约 19 MB，网速较慢时可能需要几分钟。" : "正在本机核算各方案的收支。"}</p>
      )}
      <button type="button" className="btn compact" onClick={cancel}>
        <X size={15} />
        {inBrowser ? "取消求解" : "停止等待"}
      </button>
    </dialog>
  );
}

function App() {
  const waiting = useSyncExternalStore(subscribeLoad, loadingEngine);
  const [origin, setOrigin] = useState<Origin>(inBrowser ? "example" : "native");
  const [scenarios, setScenarios] = useState<Record<string, Scenario>>({});
  const [plan, setPlan] = useState<Plan>();
  const [results, setResults] = useState<Results>();
  const [record, setRecord] = useState<ReplayRecord>();
  const [page, setPage] = useState<Page>(currentPage);
  const [active, setActive] = useState<Policy>("rolling");
  const [q, setQ] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  const [sku, setSku] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [recovery, preserve] = useState<string | null>(null);
  const [toast, notify] = useState("");
  const [collapse, setCollapse] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [revision, bump] = useState(0);
  const importFile = useRef<HTMLInputElement>(null);
  const [workbook, setWorkbook] = useState<File>();
  const controller = useRef<AbortController | null>(null);
  const cancelSolve = () => {
    controller.current?.abort();
    setBusy(false);
    notify("已取消，保留原方案");
  };
  const pageName = items.find((row) => row[0] === page)![1];
  const open = (p: Panel) => {
    setError("");
    setWorkbook(undefined);
    setPanel(p);
    setMobile(false);
  };
  const go = (p: Page) => {
    setPage(p);
    setMobile(false);
    setPanel(null);
    window.scrollTo(0, 0);
  };
  const navigate = (p: Page) => {
    if (location.hash !== "#" + p) history.pushState(null, "", "#" + p);
    go(p);
  };
  const solve = async (next: Plan, policy: Policy = "rolling", quiet = false, sample?: string) => {
    controller.current?.abort();
    const ctl = new AbortController();
    controller.current = ctl;
    setError("");
    setBusy(true);
    try {
      const snapshot = inBrowser && !!sample;
      const value = snapshot
        ? await request<Results>("example-" + sample, undefined, ctl.signal)
        : await request<Results>(sample === "" ? "refresh" : "solve", next, ctl.signal);
      if (ctl.signal.aborted) return false;
      setOrigin(snapshot ? "example" : inBrowser ? "browser" : "native");
      setPlan(next);
      setResults(value);
      setRecord(undefined);
      setActive(value[policy] ? policy : "rolling");
      setQ((prev) => Math.min(prev, next.scenario.periods.length - 1));
      setPanel(null);
      bump((x) => x + 1);
      if (!quiet) {
        try {
          localStorage.setItem(storage, JSON.stringify(next));
          preserve(null);
          notify("已更新 " + plans(value).length + " 种方案");
        } catch {
          notify("本次结果仅保留在当前页面");
        }
      }
      return true;
    } catch (e) {
      if (!ctl.signal.aborted) setError(msg(e));
      return false;
    } finally {
      if (!ctl.signal.aborted) setBusy(false);
    }
  };
  const init = async (reset = false) => {
    setBusy(true);
    setError("");
    let prev: string | null = null;
    try {
      prev = localStorage.getItem(storage);
    } catch {
      notify("此浏览器无法保存方案，请及时导出");
    }
    preserve(prev);
    try {
      const all = await request<Record<string, Scenario>>("examples");
      setScenarios(all);
      let initial = newPlan(all.factory);
      let preset: string | undefined = "factory";
      if (prev && !reset) {
        const found = Object.keys(all).find((key) => prev === JSON.stringify(newPlan(all[key])));
        initial = found ? newPlan(all[found]) : await request<Plan>("validate", JSON.parse(prev));
        preset = found;
      }
      if ((await solve(initial, "rolling", true, preset)) && !reset) preserve(null);
    } catch (e) {
      setError(e instanceof SyntaxError ? "上次保存的方案格式不完整。" : msg(e));
      setBusy(false);
    }
  };
  useEffect(() => {
    void init();
    const pop = () => go(currentPage());
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobile(false);
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("popstate", pop);
      window.removeEventListener("keydown", esc);
      controller.current?.abort();
    };
  }, []);
  useEffect(() => {
    document.title = pageName + " · QuarterPlan";
  }, [pageName]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 2400);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const change = async (next: Plan, dest: Page, preset?: string) => {
    if (await solve(next, "rolling", false, preset)) {
      setQ(0);
      navigate(dest);
    }
  };
  const load = async (file?: File) => {
    if (!file) return;
    if (file.name.toLowerCase().endsWith(".xlsx")) {
      open("manual");
      setWorkbook(file);
      return;
    }
    try {
      if (!file.name.toLowerCase().endsWith(".json") && file.type !== "application/json")
        throw Error("请选择 .json 方案文件或 .xlsx 六季工厂练习表。其他表格可在录入方案时粘贴。");
      if (file.size > 65536) throw Error("方案文件不能超过 64 KB");
      const parsed = JSON.parse(await file.text());
      const next = await request<Plan>("validate", parsed);
      await change(next, "overview");
    } catch (e) {
      setError(e instanceof SyntaxError ? "请选择有效的 JSON 方案文件" : msg(e));
    }
  };
  if (!plan || !results)
    return (
      <main className="splash">
        <div className="brand">
          <img src="./mark.svg" alt="" />
          QuarterPlan
        </div>
        {error ? (
          <>
            <p className="error" role="alert">
              {error}
            </p>
            {recovery && <p>上次方案仍保存在此浏览器中。</p>}
            <div className="restore-actions">
              <button className="btn primary" onClick={() => void init()}>
                重新载入
              </button>
              {recovery && (
                <>
                  <button
                    className="btn"
                    onClick={() => saveFile("QuarterPlan-备份.json", recovery, "application/json")}
                  >
                    <Download size={16} />
                    导出上次方案
                  </button>
                  <button className="link" onClick={() => void init(true)}>
                    暂时打开示例
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <div role="status">
            <LoaderCircle size={19} className="spin" />
            {waiting ? "首次加载浏览器计算组件，约 19 MB…" : "正在载入经营方案…"}
          </div>
        )}
      </main>
    );
  const run = results[active] ?? results.rolling;
  const baseline =
    plan.scenario.periods.length === 1 && active !== "greedy"
      ? results.greedy
      : active === "single" || active === "guarded" || active === "protected"
        ? results.rolling
        : results.single;
  const w: Workspace = {
    origin,
    plan,
    results,
    active,
    run,
    baseline,
    q,
    setQ,
    setActive,
    navigate,
    open,
    inspect: (p) => {
      setSku(p);
      open("detail");
    },
    solve,
    busy,
  };
  const editProps = {
    w,
    close: () => {
      if (!busy) open(null);
    },
    error,
  };
  const s = plan.scenario;
  const risk = run.periods.find((r) => r.gap > 0);
  const practice = page === "practice" || page === "funding" || page === "market";
  const pages: Record<Page, React.ReactNode> = {
    market: <Market />,
    funding: <Funding progress={(cancel) => <SolveProgress cancel={cancel} />} />,
    practice: (
      <Practice
        busy={busy}
        notify={notify}
        review={async (next) => {
          if (await solve(next, "manual")) {
            setQ(0);
            navigate("compare");
          }
        }}
      />
    ),
    protect: <Protection key={revision + active} w={w} />,
    review: <Review key={revision + active} w={w} />,
    overview: (
      <Dashboard w={w} factory={JSON.stringify(plan.scenario) === JSON.stringify(scenarios.factory)} />
    ),
    production: <Production w={w} />,
    cash: <Cash w={w} />,
    compare: <Comparison key={revision} w={w} />,
    stress: <Stress key={revision} w={w} />,
    model: <Model key={revision} w={w} />,
    experiment: (
      <Experiment
        busy={busy}
        scenarios={scenarios}
        replay={async (p, sample) => {
          const selected =
            sample.study === "floors" ? (p.include_protected ? "protected" : "guarded") : "rolling";
          if (await solve(p, selected)) {
            setRecord(sample);
            setQ(0);
            history.replaceState(null, "", replayUrl(sample));
            navigate("stress");
          }
        }}
      />
    ),
  };
  return (
    <div className={"app" + (collapse ? " collapsed" : "") + (mobile ? " show-nav" : "")}>
      {mobile && <div className="scrim" onClick={() => setMobile(false)} />}
      <aside className="sidebar">
        <button className="brand" aria-label="QuarterPlan 经营总览" onClick={() => navigate("overview")}>
          <img src="./mark.svg" alt="" />
          <span>QuarterPlan</span>
        </button>
        <nav aria-label="工作台">
          {sections.map(([name, links]) => (
            <div className="nav-group" key={name}>
              <h4>{name}</h4>
              {links.map(([p, title, Icon]) => (
                <button
                  key={p}
                  title={title}
                  aria-label={title}
                  aria-current={page === p ? "page" : undefined}
                  onClick={() => navigate(p)}
                >
                  <Icon size={18} strokeWidth={page === p ? 2.2 : 1.85} />
                  <span>{title}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="aside-bottom">
          <img className="factory" src="./factory.webp" alt="" />
          <div className="engine">
            <i className={busy ? "working" : ""} />
            <span>
              {page === "market"
                ? "本地计算"
                : waiting
                  ? "加载计算组件"
                  : busy
                    ? "正在求解"
                    : origin === "example"
                      ? "案例预览"
                      : origin === "browser"
                        ? "本机已求解"
                        : "HiGHS 就绪"}
            </span>
            <em title={"QuarterPlan v" + version}>v{version.replace("-rc.", " RC")}</em>
          </div>
        </div>
      </aside>
      <div className="body">
        <header className="topbar">
          <button
            className="icon desktop-only"
            aria-label="折叠导航"
            title="折叠导航"
            onClick={() => setCollapse(!collapse)}
          >
            <PanelLeft size={18} />
          </button>
          <button className="icon mobile-only" aria-label="打开导航" onClick={() => setMobile(true)}>
            <Menu size={20} />
          </button>
          <span className="divider" />
          {practice ? (
            <button className="link back-home" onClick={() => navigate("overview")}>
              <LayoutDashboard size={16} />
              返回经营总览
            </button>
          ) : (
            <>
              <Popover
                title="切换训练场景"
                className="scene"
                label={
                  <>
                    <Factory size={17} />
                    <strong>{s.name}</strong>
                  </>
                }
              >
                <div className="menu-label">载入训练案例</div>
                {Object.entries(scenarios).map(([key, value]) => (
                  <button key={key} onClick={() => void change(newPlan(value), "overview", key)}>
                    <Presentation size={16} />
                    {shortName(value)}
                    <Pick yes={JSON.stringify(s) === JSON.stringify(value)} />
                  </button>
                ))}
                <hr />
                <button onClick={() => importFile.current?.click()}>
                  <Upload size={16} />
                  导入方案文件
                </button>
              </Popover>
              <input
                type="file"
                accept=".json,application/json,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                hidden
                ref={importFile}
                onChange={(e) => {
                  void load(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <span className="top-tag">{s.periods.length} 季度</span>
            </>
          )}
          <span className="spacer" />
          {page === "overview" && (
            <button className="practice-entry market-entry" onClick={() => navigate("market")}>
              <Megaphone size={17} />
              广告与排产
            </button>
          )}
          {page === "overview" && (
            <button className="practice-entry" onClick={() => navigate("practice")}>
              <GraduationCap size={17} />
              做一道题
            </button>
          )}
          {inBrowser && page !== "market" && (
            <span className="origin-status" role="status">
              {waiting
                ? "首次加载 · 19 MB"
                : busy
                  ? "计算中"
                  : origin === "example"
                    ? "预计算案例"
                    : "浏览器求解"}
            </span>
          )}
          <button
            className="icon"
            aria-label="关于项目"
            title="关于项目与数据"
            onClick={() => open("about")}
          >
            <CircleHelp size={19} />
          </button>
          {!practice && (
            <>
              <span className="divider" />
              <Popover
                title="导入或导出方案"
                className="exports"
                label={
                  <>
                    <ArrowUpDown size={16} />
                    <span>导入导出</span>
                  </>
                }
              >
                <button onClick={() => exportCSV(run)}>
                  <FileSpreadsheet size={16} />
                  导出明细表 (.csv)
                </button>
                <button
                  onClick={() =>
                    saveFile("QuarterPlan.json", JSON.stringify(plan, null, 2), "application/json")
                  }
                >
                  <FileJson size={16} />
                  导出方案 (.json)
                </button>
                <hr />
                <button onClick={() => importFile.current?.click()}>
                  <Upload size={16} />
                  导入方案或练习表
                </button>
                <hr />
                <a href="./QuarterPlan-factory.xlsx" download title="内置智能手环工厂的 Excel 练习表">
                  <FileSpreadsheet size={16} />
                  六季工厂练习表 (.xlsx)
                </a>
              </Popover>
            </>
          )}
        </header>
        <main>
          {recovery && (
            <div className="notice recovery">
              <FileJson size={17} />
              <span>正在查看示例。下次成功计算新方案时会替换上次保存的输入。</span>
              <button
                className="link"
                onClick={() => saveFile("QuarterPlan-备份.json", recovery, "application/json")}
              >
                导出上次方案
              </button>
            </div>
          )}
          {!practice && (
            <div className="page-header">
              <div className="heading">
                <h1>{pageName}</h1>
                {page !== "experiment" && page !== "model" && (
                  <Popover
                    title="切换决策策略"
                    className="policy"
                    label={
                      <>
                        <ChartNoAxesCombined size={15} />
                        {policies[active]}
                      </>
                    }
                  >
                    {plans(results).map((r) => (
                      <button key={r.policy} onClick={() => setActive(r.policy)}>
                        {policies[r.policy]}
                        <Pick yes={r.policy === active} />
                      </button>
                    ))}
                  </Popover>
                )}
              </div>
              <div className="actions">
                {page === "protect" || page === "review" ? (
                  <button className="btn" aria-label="调整参数" onClick={() => open("parameters")}>
                    <Settings2 size={17} />
                    调整参数
                  </button>
                ) : page === "experiment" ? (
                  <button className="btn" onClick={() => navigate("stress")}>
                    <SlidersHorizontal size={16} />
                    自定压力测试
                  </button>
                ) : (
                  <>
                    <button
                      className="btn"
                      title="调整参数"
                      aria-label="调整参数"
                      disabled={busy}
                      onClick={() => open("parameters")}
                    >
                      <Settings2 size={17} />
                      调整参数
                    </button>
                    <button
                      className="btn primary"
                      disabled={busy}
                      type={page === "stress" ? "submit" : "button"}
                      form={page === "stress" ? "run-stress" : undefined}
                      onClick={page === "stress" ? undefined : () => void solve(plan, active, false, "")}
                    >
                      {busy ? (
                        <LoaderCircle className="spin" size={16} />
                      ) : (
                        <Play size={15} fill="currentColor" />
                      )}
                      {busy ? "正在求解" : "运行优化"}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
          {page === "stress" && record ? (
            <ReplayCheck w={w} record={record} />
          ) : (
            !practice &&
            page !== "experiment" &&
            plan.shocks?.some((a) => a.spot !== 100 || a.credit !== 100) && (
              <div className="notice">
                <Gauge size={17} />
                <span>当前结果包含订单波动。</span>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => void solve({ ...plan, shocks: null }, active)}
                >
                  清除压力情景
                </button>
              </div>
            )
          )}
          {risk && !practice && page !== "experiment" && page !== "model" && (
            <div className="notice alert">
              <TriangleAlert size={18} />
              <span>
                {gapText(risk, s)}。全程至少还需 {money(run.summary.gap)}，当前结果仅供诊断。
              </span>
              <button
                className="link"
                onClick={() => {
                  setQ(risk.q - 1);
                  navigate("cash");
                }}
              >
                查看流水
                <ChevronRight size={14} />
              </button>
            </div>
          )}
          {error && !panel && (
            <div role="alert" className="notice alert">
              <TriangleAlert size={17} />
              <span>{error}</span>
              <button className="icon" aria-label="关闭提示" onClick={() => setError("")}>
                <X size={17} />
              </button>
            </div>
          )}
          {pages[page]}
          <footer>
            QuarterPlan <span>·</span> 独立训练与复盘项目 <span>·</span> 非官方数据
          </footer>
        </main>
      </div>
      {panel === "parameters" && <Parameters {...editProps} />}
      {panel === "manual" && <Manual {...editProps} workbook={workbook} />}
      {panel === "detail" && <Detail {...editProps} index={sku} />}
      {panel === "about" && <About close={() => open(null)} />}
      {panel === "repair" && <Repair w={w} close={() => open(null)} />}
      {busy && <SolveProgress cancel={cancelSolve} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
