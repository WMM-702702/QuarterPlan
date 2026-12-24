import assert from "node:assert/strict";
import test from "node:test";
import * as m from "../src/market.ts";

function random(seed) {
  return (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
}
function sequential(total, scores, caps) {
  const sold = scores.map(() => 0);
  for (let k = 0; k < total; k++) {
    let j = -1;
    for (let i = 0; i < scores.length; i++)
      if (sold[i] < caps[i] && (j < 0 || scores[i] * (1 + sold[j]) > scores[j] * (1 + sold[i]))) j = i;
    if (j < 0) break;
    sold[j]++;
  }
  return sold;
}
function* allocations(left, n = 4) {
  if (!n) {
    yield [];
    return;
  }
  for (let q = 0; q <= left; q++) for (const tail of allocations(left - q, n - 1)) yield [q, ...tail];
}

test("训练模板的二次分配例子；含平分、零上限和供不应求的逐单对照", () => {
  assert.deepEqual(m.distribute(1000, [150, 450, 400], [1000, 1000, 1000]), [150, 450, 400]);
  assert.deepEqual(m.distribute(1000, [150, 450, 400], [100, 300, 1000]), [100, 300, 600]);
  const rand = random(234);
  for (let k = 0; k < 1500; k++) {
    const d = rand(120),
      scores = Array.from({ length: 2 + rand(5) }, () => 1 + rand(12)),
      caps = scores.map(() => rand(60));
    const expected = sequential(d, scores, caps);
    assert.deepEqual(m.distribute(d, scores, caps), expected);
    for (let i = 0; i < caps.length; i++)
      assert.equal(
        Math.min(
          caps[i],
          m.award(
            d,
            scores,
            caps.map((v, j) => (i === j ? d : v)),
            i,
          ),
        ),
        expected[i],
      );
  }
});

test("浏览器独立重算六个季度的最优保底，必须与 Python 整数规划一致", () => {
  for (let i = 1; i <= 6; i++) {
    const pos = m.fresh(i),
      ref = m.analyze(pos).defense.rounds.at(-1).upper;
    const live = m.defend(pos);
    assert.ok(live.certified);
    assert.equal(live.record.rounds.at(-1).lower, ref);
    assert.equal(m.stressRivals(m.orderBook(pos), live.plan).min, ref);
  }
  const stop = m.defend(m.fresh(), undefined, 1);
  assert.equal(stop.certified, false);
  const r = stop.record.rounds.at(-1);
  assert.ok(r.lower <= 46338 && r.upper >= 46338);
});
test("非标准局：前期广告、库存与未满足需求下的保底值等于小规模全枚举", () => {
  const rand = random(4412);
  for (let k = 0; k < 12; k++) {
    const pos = {
      ...m.fresh(3),
      capacity: rand(5),
      budget: rand(3),
      rivalBudget: rand(4),
      stock: [34, 30, 24, 27],
      unmet: [1, 3, 4, 0],
      history: [
        [
          [1, 1, 2, 0],
          [2, 0, 0, 1],
          [0, 1, 2, 0],
        ],
      ],
      lift: rand(201),
    };
    const book = m.orderBook(pos),
      result = m.defend(pos);
    let best = -Infinity;
    for (const ads of allocations(pos.budget))
      for (const make of allocations(pos.capacity))
        best = Math.max(best, m.stressRivals(book, { ads, make }).min);
    assert.equal(result.certified, true);
    assert.equal(result.record.rounds.at(-1).upper, best);
    assert.equal(m.stressRivals(book, result.plan).min, best);
  }
});

test("六个独立季度：逐轮检查 207,025 对投法，核对最坏见证和收益上下界", () => {
  for (let t = 1; t <= 6; t++) {
    const { book, defense, plans } = m.analyze(m.fresh(t));
    let lower = -Infinity,
      upper = Infinity;
    assert.equal(defense.quarter, t);
    const prior = book.rivals.map((r) => [r, r]);
    function against(x, [a, b]) {
      return m.sum(
        book.demand.map((total, i) => {
          const scores = [
            m.score(book.pos, i, 0, x.ads[i]),
            m.score(book.pos, i, 1, a[i]),
            m.score(book.pos, i, 2, b[i]),
          ];
          const sold = sequential(total, scores, [x.make[i], ...book.pos.caps[i]])[0];
          return m.earnings(i, x.make[i], sold, x.ads[i]);
        }),
      );
    }
    for (const r of defense.rounds) {
      const result = m.stressRivals(book, r);
      assert.equal(r.size, prior.length);
      assert.equal(result.count, 207025);
      assert.equal(m.sum(result.grid.flat().map((c) => c.count)), result.count);
      assert.equal(result.min, r.floor);
      for (const a of r.pair) assert.equal(m.sum(a), book.pos.rivalBudget);
      assert.equal(against(r, r.pair), r.floor);
      assert.equal(Math.min(...prior.map((pair) => against(r, pair))), r.upper);
      assert.equal(r.lower, Math.max(lower, r.floor));
      assert.ok(r.upper <= upper && r.lower <= r.upper);
      upper = r.upper;
      lower = r.lower;
      prior.push(r.pair);
    }
    assert.equal(lower, upper);
    assert.equal(m.stressRivals(book, plans[0].plan).min, lower);
  }
});
test("第二季：交叉投放的反例、剩余产能价值及广告回本的整数门槛", () => {
  const { book, game, plans } = m.analyze(m.fresh());
  assert.deepEqual(
    plans.map((p) => m.stressRivals(book, p.plan).min),
    [46338, 44483, 44730, 41787, 41215],
  );
  assert.deepEqual(m.marginalFloor(book, plans[0].plan), [-47, -62, -90, -70]);
  const x = m.reference(book, plans[0].plan, 2, 1);
  assert.deepEqual([x.next, x.delta, x.value, x.required], [3, 1, -465, 2]);
  assert.equal(m.reference(book, game.baseline, 2, 1).value, null);
  assert.equal(m.analyze({ ...m.fresh(), capacity: 160 }).defense, undefined);
  assert.equal(m.analyze({ ...m.fresh(), lift: 0 }).defense, undefined);
  assert.equal(m.analyze(m.settle(book, plans[0].plan, 1).next).defense, undefined);
});
test("正向、反向分段排产的加权收益都与逐件枚举相同", () => {
  const rand = random(9824);
  for (let k = 0; k < 100; k++) {
    const pos = {
      ...m.fresh(1 + rand(6)),
      budget: rand(7),
      capacity: rand(76),
      stock: [rand(80), 0, rand(53), rand(64)],
      rivalBudget: rand(15),
      lift: rand(200),
    };
    const book = m.orderBook(pos),
      w = [1 + rand(30), rand(10), rand(15)];
    const fixed = k % 3 ? undefined : m.splitLots(pos.budget, [1, 1, 1, 1]);
    const value = (r) => m.dot(r.plan.profit, w);
    const slow = value(m.bestReply(book, w, fixed, true));
    assert.equal(value(m.bestReply(book, w, fixed)), slow);
    const tables = [];
    assert.equal(value(m.bestReply(book, w, fixed, false, tables)), slow);
    assert.equal(tables[0].at(-1), slow);
  }
});
test("穷举微型市场全部可行填表方案，核对确定方案最优值和混合策略的两侧界限", () => {
  const rand = random(612);
  for (let k = 0; k < 40; k++) {
    const book = m.orderBook({
      ...m.fresh(),
      budget: rand(4),
      capacity: rand(6),
      stock: [rand(4), 0, rand(4), 0],
    });
    // Tiny synthetic monotone tables make the exhaustive check independent of the score formula.
    for (const options of book.offers) {
      const d = [rand(5), rand(6), rand(5)];
      for (const option of options)
        option.orders = d.map((v, s) => (d[s] = v + (option.ad ? rand(5) : 0)));
    }
    const plans = [];
    for (const ads of allocations(book.pos.budget))
      for (const make of allocations(book.pos.capacity)) plans.push(m.evaluate(book, { ads, make }));
    const game = m.contest(book),
      ideal = m.profiles.map((_, s) => Math.max(...plans.map((p) => p.profit[s])));
    assert.deepEqual(game.ideal, ideal);
    const exact = Math.min(...plans.map((p) => m.worst(p, ideal)));
    assert.equal(m.worst(game.safe, ideal), exact);
    assert.equal(game.pure.certified, true);
    assert.equal(game.pure.lower, exact);
    assert.equal(m.sum(game.choices.map((e) => e.weight)), m.SCALE);
    assert.equal(m.sum(game.opponent), m.SCALE);
    assert.equal(
      game.lower,
      Math.min(...plans.map((p) => m.dot(m.regrets(p, ideal), game.opponent))) / m.SCALE,
    );
    assert.equal(
      game.upper,
      Math.max(
        ...ideal.map((v, s) =>
          m.sum(game.choices.map(({ plan, weight }) => (v - plan.profit[s]) * weight)),
        ),
      ) / m.SCALE,
    );
    assert.ok(game.lower <= game.upper && game.lower <= exact);
  }
});
test("第二季：供货封顶使康护款的广告失效；截停不谎报最优", () => {
  const b = m.orderBook(m.fresh()),
    game = m.contest(b);
  assert.ok(b.offers[0].every((o) => o.orders.every((d) => d === 62)));
  assert.deepEqual(game.safe.ads, [0, 0, 3, 1]);
  assert.deepEqual(game.safe.make, [62, 36, 38, 34]);
  assert.equal(game.pure.upper, 2434);
  assert.ok(game.upper - game.lower < 0.01);
  const stopped = m.onePlan(b, game.ideal, game.opponent, game.baseline, 2);
  assert.equal(stopped.certified, false);
  assert.ok(stopped.lower <= game.pure.upper && stopped.upper >= game.pure.upper);
  assert.throws(() => m.evaluate(b, { ads: [1, -1, 0, 0], make: [1, 2, 3, 4] }));
  assert.throws(() => m.evaluate(b, { ads: [0, 0, 1, 0], make: [1, 2, 3, 170] }));
});
test("跨季结转库存、未满足需求和最近两期广告；第一季到第六季分单与贡献逐项一致", () => {
  let pos = m.fresh(1);
  for (let t = 1; t <= 6; t++) {
    const before = structuredClone(pos),
      b = m.orderBook(pos),
      s = t % 3;
    const plan = { ads: [2, 1, 4, 3], make: [70, 0, 50, 3] };
    const result = m.settle(b, plan, s);
    assert.deepEqual(before, pos);
    assert.equal(m.sum(result.rows.map((r) => r.profit)), result.profit);
    result.rows.forEach((r, i) => {
      assert.deepEqual(r.final, sequential(r.total, r.scores, r.caps));
      assert.equal(r.total, m.sum(r.final) + result.next.unmet[i]);
      assert.equal(pos.stock[i] + plan.make[i], r.final[0] + result.next.stock[i]);
    });
    assert.equal(result.next.history.length, Math.min(t, 2));
    assert.deepEqual(result.next.history[0], [plan.ads, b.rivals[s], b.rivals[s]]);
    assert.deepEqual(result.next.history[1], pos.history[0]);
    pos = result.next;
  }
});
