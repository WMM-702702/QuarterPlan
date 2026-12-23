import { useEffect, useState } from "react";
import { inBrowser } from "./transport";
import { Offline } from "./Offline";
import { WindowInspector } from "./WindowInspector";
import { SplitLink, TieStudy } from "./TieStudy";
import { version } from "../package.json";
import { AlertTriangle, ArrowUpRight, Download, Play } from "lucide-react";
import { money, policies, request, saveFile, type Policy, type Workspace } from "./domain";
import { Mark, Sheet, useRoute } from "./ui";
import { StudyTabs, type ResearchProps } from "./Research";

type Trial = {
  seed: string;
  case: string;
  policy: Policy;
  profit: string;
  gap: string;
  spot_pct: string;
  credit_pct: string;
};
export function Experiment(props: ResearchProps) {
  const [, , detail, caseId] = useRoute();
  return (
    <StudyTabs {...props}>
      {detail === "ties" ? (
        <TieStudy scenarios={props.scenarios} id={caseId} />
      ) : (
        <Tutorial {...props} />
      )}
    </StudyTabs>
  );
}

function Tutorial({ scenarios, replay, busy }: ResearchProps) {
  const [, , source] = useRoute();
  const [rows, setRows] = useState<Trial[]>([]);
  useEffect(() => {
    if (source && rows.length) {
      document.getElementById("lesson-" + source)?.scrollIntoView({ block: "center" });
    }
  }, [source, rows]);
  const [err, setErr] = useState(false);
  useEffect(() => {
    request<Trial[]>("experiment")
      .then(setRows)
      .catch(() => setErr(true));
  }, []);
  if (err) return <div className="error">未能读取实验数据。</div>;
  if (!rows.length) return <div className="notice">正在读取实验结果…</div>;
  const keys = [...new Set(rows.map((r) => r.seed))];
  const groups = Object.keys(policies)
    .filter((k) => k !== "manual" && k !== "protected")
    .map((k) => rows.filter((r) => r.policy === k));
  const download = () =>
    saveFile(
      "quarterplan-paired.csv",
      [Object.keys(rows[0]).join(","), ...rows.map((r) => Object.values(r).join(","))].join("\n"),
      "text/csv",
    );
  const open = (row: Trial) => {
    const spot = row.spot_pct.split("|");
    const credit = row.credit_pct.split("|");
    replay(
      {
        scenario: scenarios[row.case],
        horizon: 3,
        guard: 80,
        shocks: spot.map((v, i) => ({ spot: +v, credit: +credit[i] })),
      },
      {
        study: "tutorial",
        id: row.seed,
        results: Object.fromEntries(
          rows
            .filter((r) => r.seed === row.seed)
            .map((r) => [r.policy, { profit: +r.profit, gap: +r.gap }]),
        ),
      },
    );
  };
  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <h2>订单波动下的资金风险</h2>
          <button className="btn compact" onClick={download}>
            <Download size={15} />
            原始数据
          </button>
        </div>
        <div className="note inset">
          在两种工厂场景中交替生成 {keys.length} 组模拟订单。每季两个市场分别从预测的 60% 到 120%
          之间等概率抽取整数比例，四种方法使用相同订单。下面是至少一次触碰资金限制的情景数，越少越好。
        </div>
        <div className="profitbars">
          {groups.map((g) => {
            const n = g.filter((r) => +r.gap > 0).length;
            return (
              <div key={g[0].policy}>
                <span>{policies[g[0].policy]}</span>
                <div className="usage">
                  <div
                    style={{
                      width: (100 * n) / g.length + "%",
                      background: g[0].policy === "guarded" ? "#0aa47f" : "#7f9ce5",
                    }}
                  />
                </div>
                <strong>
                  {n} / {g.length} 组
                </strong>
              </div>
            );
          })}
        </div>
        <div className="panel-foot">
          <span>
            固定前瞻 3 季度，保守滚动采用 80% 订单。统计来自随项目发布的实验数据，与上方工作区独立。
          </span>
        </div>
      </section>
      <SplitLink />
      <section className="panel">
        <div className="panel-head">
          <h2>逐组复算</h2>
          <span className="muted">{keys.length} 组模拟</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>随机种子</th>
                <th>场景</th>
                <th>滚动缺口</th>
                <th>保守缺口</th>
                <th>保守利润差</th>
                <th>载入工作区</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const r = rows.find((x) => x.seed === key && x.policy === "rolling")!;
                const g = rows.find((x) => x.seed === key && x.policy === "guarded")!;
                return (
                  <tr
                    key={key}
                    id={"lesson-" + key}
                    className={source === key ? "selected-lesson" : undefined}
                  >
                    <td>{key}</td>
                    <td>{scenarios[r.case].name}</td>
                    <td className={+r.gap ? "negative" : "positive"}>{money(+r.gap)}</td>
                    <td className={+g.gap ? "negative" : "positive"}>{money(+g.gap)}</td>
                    <td>{+r.gap || +g.gap ? "资金不足" : money(+g.profit - Number(r.profit))}</td>
                    <td>
                      <button className="link" disabled={busy} onClick={() => open(r)}>
                        <Play size={14} />
                        复算 {key}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

export function Model({ w }: { w: Workspace }) {
  return (
    <>
      <WindowInspector w={w} />
      <section className="panel writing">
        <div className="sectionline">
          <h2>从预测到交付</h2>
          <Mark>HiGHS · 混合整数规划</Mark>
        </div>
        <p>
          用整件数量决定生产和两类市场的接单上限，用 0 或 1
          表示某种产品本季是否开工。每个季度同时考虑现金、工时和库存，选择预计经营利润最高的方案。
        </p>
        <div className="formula">
          期末库存 = 期初库存 + 生产量 − 现款交付 − 赊销交付
          <br />
          生产后现金 = 期初现金 + 上季回款 − 生产支出 − 开工费
          <br />
          期末现金 = 生产后现金 + 现款销售 − 仓储费 − 固定费用 − 到期本金
        </div>
        <h3>收入、现金与限制</h3>
        <p>
          赊销在出货时确认收入，下一季初才收钱。每季为每件库存支付仓储费；最后一季剩余库存按零残值处理。还本不计入费用。经营利润不等于官方比赛得分。
        </p>
        <p>
          先要求生产后与季末余额满足各自下限。若不可行，求出至少要补充多少初始资金，再在这个缺口下求最高收益。账本保留真实缺口，不自动入账、不计虚构贷款。
        </p>
        <h3>计划时知道什么</h3>
        <p>
          预计获单量是可能分给本队的订单，不是整个市场总量。模拟实际获单取承诺上限和可获订单两者的较小值，最多交付已有成品。本工具不重建官方分单、税务和评分系统。训练数据为原创简化示例。
        </p>
      </section>
      <section className="panel writing">
        <h2>五种决策方法</h2>
        <dl className="lines explain">
          <div>
            <dt>收益优先</dt>
            <dd>按每工时的单位销售差额从高到低接单，考虑生产支付能力，不为未来还款留钱。</dd>
          </div>
          <div>
            <dt>单季优化</dt>
            <dd>纳入两条最低余额限制，每次只规划眼前一个季度。</dd>
          </div>
          <div>
            <dt>滚动优化</dt>
            <dd>
              每次规划未来 {w.plan.horizon}{" "}
              个季度（含本季），只执行当前季度，见到真实销量后再算。每次追求这几季的最高预计利润，全程结果还受后来订单和重新排产影响。
            </dd>
          </div>
          <div>
            <dt>保守滚动</dt>
            <dd>
              先将两个市场的预计订单乘以 {w.plan.guard}
              %，向下取整后再做滚动优化。可能少赚，也可能减少积压。
            </dd>
          </div>
          <div>
            <dt>现金保护</dt>
            <dd>
              按原预测争取利润，同时要求订单只有预测的 {w.plan.guard}%
              时也能支付每笔费用。实际订单低于这个比例，或下季重算时出现新的付款要求，仍可能缺钱。
            </dd>
          </div>
        </dl>
      </section>
      <section className="panel writing">
        <h2>怎么核对利润？</h2>
        <p>
          每次运行都会核对：期末现金 + 未收款 − 期初现金 − 初始应收 − 初始库存成本 + 累计归还本金 =
          累计经营利润。
        </p>
        <div className="formula mono">
          python -m quarterplan --example factory --horizon 3<br />
          python -m experiments.benchmark --runs 24 --seed 2026
        </div>
        <a
          href="http://www.xcbds.com/cyds/article/detail_view?id=586"
          target="_blank"
          rel="noreferrer"
          className="link"
        >
          赛项公开操作手册与数据规则
          <ArrowUpRight size={15} />
        </a>
      </section>
    </>
  );
}
export function About({ close }: { close: () => void }) {
  return (
    <Sheet title="关于 QuarterPlan" onClose={close}>
      <div className="brand about">
        <img src="./mark.svg" width="36" alt="" />
        QuarterPlan <small>v{version}</small>
      </div>
      <p>围绕现金、产能和两类回款市场的独立训练项目。默认数据为自拟案例，未使用任何参赛队的真实记录。</p>
      {inBrowser && <Offline />}
      <h3>数据与隐私</h3>
      <p>
        {inBrowser
          ? "当前为浏览器版。内置案例首次打开显示预计算结果；主动优化与参数改动在本机计算，不上传方案。"
          : "计算时方案会发送给当前网站的 Python 服务，服务不把自定义方案保存到数据库。"}
        本浏览器保留最近一次计算成功的输入，另按组记录四季经营的选择。导出方案后可以换设备复算。
      </p>
      <div className="notice">
        <AlertTriangle size={18} />
        <span>
          仅用于获准的赛前训练和赛后复盘。正式比赛遵守当届规定，不上传账号、选手身份或未获准使用的数据。
        </span>
      </div>
    </Sheet>
  );
}
