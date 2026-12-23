import { int, money } from "./domain";
import {
  paymentMargins,
  played,
  summary,
  turningPoint,
  type Offer,
  type SeasonBook,
} from "./seasonTree";

async function artwork(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

// Export only the built-in game and confirmed decisions. The open planning workspace is unrelated.
export async function seasonImage(
  book: SeasonBook,
  n: number,
  trail: string,
  label: (o: Offer) => string,
) {
  const g = book.games[n];
  const turn = turningPoint(g, trail);
  const rows = played(g, trail);
  const payments = paymentMargins(book.scenario, rows);
  const tight = payments.reduce((a, b) => (a.margin <= b.margin ? a : b));
  const first = payments.find((r) => r.margin < 0);
  const score = summary(g, trail);
  const best = summary(g, g.best);
  const [mark, factory] = await Promise.all([
    artwork("./mark.svg"),
    artwork("./factory.webp"),
    document.fonts.ready,
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("image");
  const dark = "#0c342f",
    ink = "#142d36",
    muted = "#576d77",
    green = "#00755e",
    rust = "#b13d28",
    light = "#e0ebe8";
  const text = (
    s: string,
    x: number,
    y: number,
    size: number,
    weight: number,
    color: string,
    right = false,
    max = 950,
  ) => {
    ctx.font =
      weight +
      " " +
      size +
      'px "Inter Variable", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = right ? "right" : "left";
    ctx.fillStyle = color;
    ctx.fillText(s, x, y, max);
  };
  const rect = (x: number, y: number, width: number, height: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  rect(0, 0, 1080, 1350, "#fff");
  rect(0, 0, 1080, 414, dark);
  ctx.drawImage(mark, 59, 52, 57, 57);
  text("QuarterPlan", 130, 95, 43, 720, "#fff");
  text("四季经营   /   第 " + (n + 1) + " 组", 1014, 92, 32, 550, "#b6e4d5", true);
  rect(66, 143, 948, 2, "#326157");
  text(first ? "最大资金缺口" : "四季累计利润", 66, 214, 34, 520, "#bcdfd4");
  text(money(score.gap || score.profit), 60, 319, 96, 730, first ? "#ffcc88" : "#fff", false, 610);
  text(
    first
      ? "首次缺款在 Q" + first.q + " · 利润仅供测算"
      : "四季资金达标" + (turn.q ? "" : " · 本组最高可行利润"),
    66,
    376,
    32,
    500,
    "#d0e9e0",
    false,
    600,
  );
  const imgWidth = 343;
  const imgHeight = (imgWidth * factory.naturalHeight) / factory.naturalWidth;
  ctx.drawImage(factory, 685, 284 - imgHeight / 2, imgWidth, imgHeight);

  text("我的四次决定", 66, 499, 43, 700, ink);
  text("单位：元", 1014, 495, 28, 500, muted, true);
  const cols = [66, 168, 555, 790, 1014];
  ["季度", "排产方法", "本季利润", "季末现金", "最低余量"].forEach((s, i) =>
    text(s, cols[i], 571, 29, 500, muted, i > 1),
  );
  rect(66, 596, 948, 2, light);
  rows.forEach((o, i) => {
    const y = 657 + 88 * i;
    const m = payments[i];
    if (m === tight) {
      rect(44, y - 59, 992, 85, first ? "#fff2e9" : "#e8f7f0");
      rect(44, y - 59, 6, 85, first ? rust : green);
    }
    text("Q" + (i + 1), 66, y, 35, 650, ink);
    text(label(o), cols[1], y, 33, 550, ink, false, 201);
    [o.actual.profit, o.actual.cash, m.margin].forEach((v, j) => {
      const value = (j === 2 && v > 0 ? "+" : "") + int(v);
      text(value, cols[j + 2], y, 36, 610, v < 0 ? rust : j === 2 ? green : ink, true, 173);
    });
    rect(66, y + 27, 948, 2, light);
  });
  text("最低余量：每季各次付款中最少能多留的钱。负数为资金缺口。", 66, 1007, 27, 500, muted);
  const moment = "Q" + tight.q + " " + tight.stage;
  const difference =
    tight.margin < 0
      ? "还差 " + money(-tight.margin)
      : tight.margin
        ? "多出 " + money(tight.margin)
        : "刚好达标";
  text(moment + "，" + difference, 66, 1093, 44, 720, ink);
  text(
    "当时余额 " + money(tight.balance) + "，最低要求 " + money(tight.floor) + "。",
    66,
    1152,
    32,
    500,
    ink,
  );
  const insight = first
    ? "要让四季都达标，最迟要从 Q" + turn.q + " 开始调整。"
    : turn.q
      ? "Q" + turn.q + " 的决定影响最大，最高可得利润少了 " + money(turn.lost!) + "。"
      : "本组 " + g.count + " 条走法中，有 " + g.feasible + " 条从头到尾都能按时付款。";
  text(insight, 66, 1200, 32, 500, ink);
  rect(66, 1250, 948, 2, light);
  text(g.id + "   /   旺季备货", 66, 1307, 27, 580, muted);
  text("本组最高可行利润  " + money(best.profit), 1014, 1307, 28, 650, green, true);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error("image"))), "image/png"),
  );
}
