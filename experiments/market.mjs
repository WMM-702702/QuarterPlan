// Run from the project root with Node 24. CSV output is stable; timings are opt-in.
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { cpus } from "node:os";
import { writeFileSync } from "node:fs";
import * as m from "../web/src/market.ts";

function trial(quarter, budget, capacity) {
  const book = m.orderBook({ ...m.fresh(quarter), budget, capacity });
  const g = m.contest(book),
    spent = m.sum(g.safe.ads);
  const equalSpend = m.bestReply(
    book,
    m.equalWeights,
    m.splitLots(spent, [1, 1, 1, 1]),
  ).plan;
  const free = m.bestReply(book, m.equalWeights, [0, 0, 0, 0]).plan;
  const loss = (p) => m.worst(p, g.ideal);
  const mean = (p) => m.sum(p.profit) / 3;
  const fast = m.bestReply(book, m.equalWeights),
    slow = m.bestReply(book, m.equalWeights, undefined, true);
  equal(mean(fast.plan), mean(slow.plan));
  ok(g.pure.certified);
  ok(
    loss(g.safe) <=
      Math.min(loss(g.baseline), loss(g.typical), loss(equalSpend), loss(free)),
  );
  const encode = (a) => a.join("/");
  return {
    quarter,
    budget,
    capacity,
    ads: encode(g.safe.ads),
    make: encode(g.safe.make),
    ideal: encode(g.ideal),
    profit: encode(g.safe.profit),
    safe: loss(g.safe),
    average_case: loss(g.typical),
    same_spend: loss(equalSpend),
    uniform: loss(g.baseline),
    zero: loss(free),
    mean_safe: mean(g.safe).toFixed(2),
    mean_average_case: mean(g.typical).toFixed(2),
    mixed_lower: g.lower,
    mixed_upper: g.upper,
    rounds: g.path.length,
    branches: g.pure.examined,
    pruned: g.pure.cut,
    fast_checks: fast.effort.transitions,
    slow_checks: slow.effort.transitions,
  };
}
function timing() {
  console.log(process.version, process.platform, cpus()[0].model);
  const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  for (const capacity of [60, 120, 170, 240, 360]) {
    const b = m.orderBook({ ...m.fresh(), capacity }),
      times = [[], []],
      checks = [];
    for (let r = -5; r < 15; r++) {
      const values = [];
      for (const i of r % 2 ? [0, 1] : [1, 0]) {
        const start = performance.now();
        const v = m.bestReply(b, m.equalWeights, undefined, Boolean(i));
        const ms = performance.now() - start;
        if (r >= 0) times[i].push(ms);
        values.push(m.sum(v.plan.profit));
        checks[i] = v.effort.transitions;
      }
      equal(values[0], values[1]);
    }
    console.log(capacity, ...checks, ...times.map((a) => median(a).toFixed(3)));
  }
}
if (process.argv.includes("--time")) timing();
else {
  const records = [];
  for (const quarter of [1, 2, 3, 4, 5, 6])
    for (const budget of [0, 6, 12, 18])
      for (const capacity of [90, 130, 170])
        records.push(trial(quarter, budget, capacity));
  const cols = Object.keys(records[0]);
  const csv =
    [cols.join(","), ...records.map((x) => Object.values(x).join(","))].join(
      "\n",
    ) + "\n";
  const target = new URL("market.csv", import.meta.url);
  if (process.argv.includes("--write")) writeFileSync(target, csv);
  else {
    const { readFileSync } = await import("node:fs");
    deepStrictEqual(csv, readFileSync(target, "utf8").replaceAll("\r", ""));
  }
  console.log(
    "Verified",
    records.length,
    "cases;",
    Math.max(...records.map((r) => r.branches)),
    "max branches",
  );
}
