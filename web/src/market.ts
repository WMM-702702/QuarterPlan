import { solve, type Constraint } from "yalps";
import config from "../data/market.json" with { type: "json" };
import defenses from "../data/defense.json" with { type: "json" };

export const market = config;
export const profiles = config.profiles;
export const sum = (v: number[]) => v.reduce((x, y) => x + y, 0);
export const dot = (v: number[], w: number[]) => sum(v.map((x, i) => x * w[i]));
export type Action = { ads: number[]; make: number[] };
export type Position = {
  quarter: number;
  budget: number;
  capacity: number;
  rivalBudget: number;
  stock: number[];
  unmet: number[];
  history: number[][][];
  caps: number[][];
  lift: number;
};
export type Offer = { ad: number; orders: number[] };
export type Book = { pos: Position; offers: Offer[][]; rivals: number[][]; demand: number[] };
export type Quote = Action & { profit: number[] };
export const fresh = (quarter = 2): Position => ({
  quarter,
  budget: config.budget,
  capacity: config.capacity,
  rivalBudget: config.rivalBudget,
  stock: config.products.map(() => 0),
  unmet: config.products.map(() => 0),
  history: [],
  caps: config.products.map((p) => p.limits.slice()),
  lift: 100,
});

// Whole 1,000-yuan lots. Resolve equal remainders by product index.
export function splitLots(total: number, shares: number[]) {
  const base = sum(shares);
  const out = shares.map((v) => Math.floor((total * v) / base));
  const rank = shares
    .map((v, i) => ({ i, rem: (total * v) % base }))
    .sort((x, y) => y.rem - x.rem || x.i - y.i);
  for (let k = 0, extra = total - sum(out); k < extra; k++) out[rank[k].i]++;
  return out;
}

export function score(pos: Position, i: number, team: number, ad: number) {
  const p = config.products[i];
  const e = ad * 10 + sum(config.legacy.map((rate, t) => rate * (pos.history[t]?.[team][i] ?? 0)));
  return p.base[team] + Math.floor((pos.lift * p.brand * e) / (100 * (config.half + e)));
}

// Each firm bids score/1, score/2, ... up to its cap. Lower indices win ties.
// Count how many rival bids precede our kth unit, without distributing every order.
export function award(total: number, scores: number[], limits: number[], team: number) {
  let lo = 0,
    hi = Math.min(total, limits[team]);
  while (lo < hi) {
    const k = Math.ceil((lo + hi) / 2);
    let rank = k;
    for (let j = 0; j < scores.length; j++)
      if (j !== team) {
        rank += Math.min(limits[j], Math.floor((k * scores[j] - (j > team ? 1 : 0)) / scores[team]));
      }
    if (rank <= total) lo = k;
    else hi = k - 1;
  }
  return lo;
}
export function distribute(total: number, scores: number[], limits: number[]) {
  return scores.map((_, j) => award(total, scores, limits, j));
}
export function ratings(pos: Position, i: number, ad: number, other: number) {
  return [score(pos, i, 0, ad), score(pos, i, 1, other), score(pos, i, 2, other)];
}
export function orderBook(pos: Position): Book {
  const rivals = config.split.map((v) => splitLots(pos.rivalBudget, v));
  const demand = config.products.map((p, i) => 3 * p.trend[pos.quarter - 1] + pos.unmet[i]);
  const offers = config.products.map((_, i) =>
    Array.from({ length: pos.budget + 1 }, (_, ad) => ({
      ad,
      orders: rivals.map((v) =>
        award(demand[i], ratings(pos, i, ad, v[i]), [demand[i], ...pos.caps[i]], 0),
      ),
    })),
  );
  return { pos, rivals, demand, offers };
}
export function earnings(i: number, units: number, orders: number, ad: number) {
  const p = config.products[i];
  const sold = Math.min(units, orders);
  return (p.price - p.cost) * sold - p.hold * (units - sold) - 1000 * ad;
}
export function evaluate(book: Book, x: Action): Quote {
  const { pos, offers } = book;
  if (
    [x.ads, x.make].some(
      (a) => a.length !== offers.length || a.some((v) => !Number.isSafeInteger(v) || v < 0),
    ) ||
    sum(x.ads) > pos.budget ||
    sum(x.make) > pos.capacity
  )
    throw Error("请检查广告预算和可用产量");
  const profit = offers[0][0].orders.map((_, s) =>
    sum(
      offers.map((opts, i) => earnings(i, pos.stock[i] + x.make[i], opts[x.ads[i]].orders[s], x.ads[i])),
    ),
  );
  return { ads: x.ads.slice(), make: x.make.slice(), profit };
}
export function settle(book: Book, x: Action, s: number) {
  const { pos, demand, rivals } = book;
  const plan = evaluate(book, x);
  const rows = market.products.map((_, i) => {
    const units = pos.stock[i] + x.make[i],
      total = demand[i];
    const scores = ratings(pos, i, x.ads[i], rivals[s][i]);
    const caps = [units, ...pos.caps[i]];
    const first = distribute(total, scores, [total, total, total]);
    const final = distribute(total, scores, caps);
    const stock = units - final[0],
      unmet = total - sum(final);
    return {
      total,
      scores,
      caps,
      first,
      final,
      unmet,
      stock,
      units,
      profit: earnings(i, units, final[0], x.ads[i]),
    };
  });
  const next: Position = {
    ...pos,
    quarter: pos.quarter + 1,
    stock: rows.map((r) => r.stock),
    unmet: rows.map((r) => r.unmet),
    history: [[plan.ads, rivals[s], rivals[s]], ...pos.history.slice(0, 1)],
  };
  return { plan, scenario: s, rows, next, profit: plan.profit[s] };
}

// Only the order thresholds matter. Inside a segment, making one more piece has a constant value.
type Piece = { first: number; last: number; slope: number; intercept: number };
function pieces(book: Book, i: number, choice: Offer, weights: number[]) {
  const { stock, capacity } = book.pos;
  const p = config.products[i],
    initial = stock[i];
  const cuts = [...new Set(choice.orders.map((n) => Math.min(capacity, Math.max(0, n - initial))))].sort(
    (a, b) => a - b,
  );
  const value = dot(
    choice.orders.map((n) => earnings(i, initial, n, choice.ad)),
    weights,
  );
  let last = 0,
    start = value;
  const parts: Piece[] = [];
  for (const end of cuts) {
    if (end <= last) continue;
    const slope = dot(
      choice.orders.map((n) => (n > initial + last ? p.price - p.cost : -p.hold)),
      weights,
    );
    if (slope <= 0) break;
    parts.push({ first: last + 1, last: end, slope, intercept: start - slope * last });
    start += (end - last) * slope;
    last = end;
  }
  return { value, parts };
}
export type Effort = { states: number; transitions: number; skipped: number };
export function bestReply(
  book: Book,
  weights: number[],
  fixed?: number[],
  slow = false,
  suffix?: Float64Array[],
) {
  const { budget: B, capacity: C } = book.pos,
    width = C + 1,
    length = (B + 1) * width;
  const effort: Effort = { states: length * book.offers.length, transitions: 0, skipped: 0 };
  const queue = new Int32Array(width);
  const trace: Int32Array[] = [];
  let prev = new Float64Array(length);
  if (suffix) suffix[book.offers.length] = prev;
  for (let stage = 0; stage < book.offers.length; stage++) {
    const i = suffix ? book.offers.length - 1 - stage : stage;
    const next = new Float64Array(length).fill(-Infinity);
    const choice = new Int32Array(length);
    trace[i] = choice;
    let previous: Offer | undefined;
    for (const offer of book.offers[i]) {
      const a = offer.ad;
      if (fixed && fixed[i] !== a) continue;
      if (!slow && previous && offer.orders.every((n, s) => n === previous!.orders[s])) {
        effort.skipped++;
        continue;
      }
      previous = offer;
      const { value, parts } = pieces(book, i, offer, weights);
      const raw = slow
        ? Array.from({ length: width }, (_, q) =>
            dot(
              offer.orders.map((n) => earnings(i, book.pos.stock[i] + q, n, a)),
              weights,
            ),
          )
        : [];
      for (let b = a; b <= B; b++) {
        const dest = b * width,
          src = (b - a) * width;
        if (slow) {
          for (let c = 0; c <= C; c++)
            for (let q = 0; q <= c; q++) {
              const v = prev[src + c - q] + raw[q];
              effort.transitions++;
              if (v > next[dest + c]) {
                next[dest + c] = v;
                choice[dest + c] = a * width + q;
              }
            }
          continue;
        }
        for (let c = 0; c <= C; c++) {
          const v = prev[src + c] + value;
          effort.transitions++;
          if (v > next[dest + c]) {
            next[dest + c] = v;
            choice[dest + c] = a * width;
          }
        }
        for (const { first, last, slope, intercept } of parts) {
          let head = 0,
            tail = 0;
          // Previous capacity t is in [c-last,c-first]. Retain the newest maximizer on ties.
          for (let c = first; c <= C; c++) {
            const t = c - first,
              entry = prev[src + t] - slope * t;
            while (head < tail && queue[head] < c - last) head++;
            while (head < tail && prev[src + queue[tail - 1]] - slope * queue[tail - 1] <= entry) tail--;
            queue[tail++] = t;
            const best = queue[head],
              q = c - best;
            const v = prev[src + best] + intercept + slope * q;
            effort.transitions++;
            if (v > next[dest + c]) {
              next[dest + c] = v;
              choice[dest + c] = a * width + q;
            }
          }
        }
      }
    }
    prev = next;
    if (suffix) suffix[i] = next;
  }
  const ads: number[] = [],
    make: number[] = [];
  let cursor = length - 1;
  for (let stage = 0; stage < trace.length; stage++) {
    const i = suffix ? stage : trace.length - 1 - stage;
    const code = trace[i][cursor];
    ads[i] = Math.floor(code / width);
    make[i] = code % width;
    cursor -= code;
  }
  const plan = evaluate(book, { ads, make });
  if (dot(plan.profit, weights) !== prev[length - 1]) throw Error("排产记录与目标值不符");
  return { plan, effort };
}

export const SCALE = 1_000_000;
// Quantize before pricing: neither an LP tolerance nor a rounded display value is a proof.
export function normalize(nums: number[]) {
  const clean = nums.map((x) => Math.max(0, x));
  const mass = sum(clean);
  if (!Number.isFinite(mass) || !mass) throw Error("概率分配无效");
  const ints = clean.map((p) => Math.round((p * SCALE) / mass));
  ints[clean.indexOf(Math.max(...clean))] += SCALE - sum(ints);
  return ints;
}
function probabilities(loss: number[][], opponent: boolean) {
  const n = loss.length,
    m = loss[0].length;
  const constraints: Record<string, Constraint> = { total: { equal: 1 } };
  const variables: Record<string, Record<string, number>> = { bound: { v: 1 } };
  for (let j = 0; j < (opponent ? n : m); j++) {
    const r = "r" + j;
    constraints[r] = opponent ? { min: 0 } : { max: 0 };
    variables.bound[r] = -1;
  }
  const len = opponent ? m : n;
  for (let i = 0; i < len; i++) {
    const coeff: Record<string, number> = { total: 1 };
    for (let j = 0; j < (opponent ? n : m); j++)
      coeff["r" + j] = (opponent ? loss[j][i] : loss[i][j]) / 1000;
    variables["p" + i] = coeff;
  }
  const sol = solve(
    { direction: opponent ? "maximize" : "minimize", objective: "v", constraints, variables },
    { precision: 1e-10 },
  );
  if (sol.status !== "optimal") throw Error("未能求出对手组合");
  const found = new Map(sol.variables);
  return normalize(Array.from({ length: len }, (_, i) => found.get("p" + i) ?? 0));
}
export const regrets = (p: Quote, ideal: number[]) => ideal.map((v, s) => v - p.profit[s]);
export const worst = (p: Quote, ideal: number[]) => Math.max(...regrets(p, ideal));
export const equalWeights = profiles.map(() => 1);
export function contest(book: Book) {
  const basis = profiles.map(
    (_, s) =>
      bestReply(
        book,
        profiles.map((_, j) => Number(j === s)),
      ).plan,
  );
  const ideal = basis.map((p, s) => p.profit[s]);
  const typical = bestReply(book, equalWeights).plan;
  const baseline = bestReply(
    book,
    equalWeights,
    splitLots(
      book.pos.budget,
      market.products.map(() => 1),
    ),
  ).plan;
  return {
    basis,
    ideal,
    typical,
    baseline,
    ...refine(book, ideal, [typical, ...basis, baseline]).result,
  };
}

function refine(book: Book, ideal: number[], seeds: Quote[], limit?: number) {
  const pool: Quote[] = [];
  function insert(p: Quote) {
    if (pool.some((k) => k.profit.every((v, s) => p.profit[s] === v))) return false;
    pool.push(p);
    return true;
  }
  seeds.forEach(insert);
  let lower = 0,
    upper = Infinity;
  const path: { lower: number; upper: number; size: number }[] = [];
  let mix: number[] = [],
    opponent: number[] = [];
  for (let step = 0; step < 32; step++) {
    const loss = pool.map((p) => regrets(p, ideal));
    const m = probabilities(loss, false),
      w = probabilities(loss, true);
    const oracle = bestReply(book, w).plan;
    const cap = Math.max(
      ...ideal.map((_, s) =>
        dot(
          m,
          loss.map((v) => v[s]),
        ),
      ),
    );
    const floor = dot(w, regrets(oracle, ideal));
    if (cap < upper) {
      upper = cap;
      mix = m;
    }
    if (floor > lower || !opponent.length) {
      lower = floor;
      opponent = w;
    }
    if (lower > upper) throw Error("上下界交叉，请检查分单数据");
    path.push({ lower: lower / SCALE, upper: upper / SCALE, size: pool.length });
    if (upper - lower <= SCALE / 10 || step === 31 || !insert(oracle)) break;
  }
  const choices = pool
    .map((plan, i) => ({ plan, weight: mix[i] ?? 0 }))
    .filter((o) => o.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  const safe = pool.reduce((a, b) => (worst(b, ideal) < worst(a, ideal) ? b : a));
  const pure = onePlan(book, ideal, opponent, safe, limit);
  return {
    pool,
    result: {
      choices,
      safe: pure.plan,
      pure,
      opponent,
      lower: lower / SCALE,
      upper: upper / SCALE,
      path,
    },
  };
}
export type Match = ReturnType<typeof contest>;

// Certify the single form a team can actually submit. All bounds are in integer yuan.
// For any completion, the worst loss is at least the loss under any fixed rival mixture.
export function onePlan(book: Book, ideal: number[], w: number[], seed: Quote, limit = 2_000_000) {
  const { capacity: C, budget: B, stock } = book.pos;
  const width = C + 1,
    n = book.offers.length;
  const weights = [w, ...ideal.map((_, j) => ideal.map((_, s) => Number(j === s)))];
  const tables = weights.map((mix) => {
    const dp: Float64Array[] = [];
    bestReply(book, mix, undefined, false, dp);
    return { dp, total: dot(ideal, mix), scale: sum(mix) };
  });
  const initial = tables[0];
  const lower = Math.max(0, Math.ceil((initial.total - initial.dp[0][B * width + C]) / initial.scale));
  let plan = seed,
    upper = worst(seed, ideal),
    examined = 0,
    cut = 0,
    stopped = false;
  const ads = seed.ads.slice(),
    make = seed.make.slice();
  function visit(i: number, b: number, c: number, profit: number[]) {
    if (stopped || upper <= lower) return;
    if (i === n) {
      const check = evaluate(book, { ads, make });
      const loss = worst(check, ideal);
      if (loss < upper) {
        plan = check;
        upper = loss;
      }
      return;
    }
    const candidates: { a: number; q: number; v: number[]; bound: number }[] = [];
    const p = market.products[i];
    for (let a = 0; a <= b; a++) {
      const orders = book.offers[i][a].orders;
      const prior = a ? book.offers[i][a - 1].orders : null;
      const end = Math.min(c, Math.max(0, Math.max(...orders) - stock[i]));
      for (let q = 0; q <= end; q++) {
        if (++examined > limit) {
          stopped = true;
          return;
        }
        const units = stock[i] + q;
        if (prior && orders.every((d, s) => Math.min(units, d) === Math.min(units, prior[s]))) {
          cut++;
          continue;
        }
        const k = (b - a) * width + c - q;
        const v = orders.map(
          (d, s) =>
            profit[s] + (p.price - p.cost + p.hold) * Math.min(units, d) - p.hold * units - 1000 * a,
        );
        let bound = Math.ceil((initial.total - dot(v, w) - initial.dp[i + 1][k]) / initial.scale);
        for (let j = 0; j < ideal.length && bound < upper; j++)
          bound = Math.max(bound, ideal[j] - v[j] - tables[j + 1].dp[i + 1][k]);
        if (bound >= upper) {
          cut++;
          continue;
        }
        candidates.push({ a, q, v, bound });
      }
    }
    candidates.sort((x, y) => x.bound - y.bound);
    for (const { a, q, v, bound } of candidates) {
      if (stopped || upper <= lower) break;
      if (bound >= upper) {
        cut++;
        continue;
      }
      ads[i] = a;
      make[i] = q;
      visit(i + 1, b - a, c - q, v);
    }
  }
  visit(
    0,
    B,
    C,
    ideal.map(() => 0),
  );
  return { plan, upper, lower: stopped ? lower : upper, examined, cut, certified: !stopped };
}

// Stress test only. Each rival spends its own budget in all possible four-way splits.
export function rivalSplits(total: number) {
  const splits: number[][] = [];
  for (let i = 0; i <= total; i++)
    for (let j = 0; j <= total - i; j++)
      for (let k = 0; k <= total - i - j; k++) splits.push([i, j, k, total - i - j - k]);
  return splits;
}
export function stressRivals(book: Book, x: Action) {
  const { pos, demand } = book;
  evaluate(book, x);
  const b = pos.rivalBudget,
    side = b + 1,
    splits = rivalSplits(b);
  // Cache every product payoff once, then evaluate a pair with four table lookups.
  const table = market.products.map((_, i) =>
    Array.from({ length: side }, (_, a) =>
      Array.from({ length: side }, (_, c) => {
        const scores = [score(pos, i, 0, x.ads[i]), score(pos, i, 1, a), score(pos, i, 2, c)];
        const d = award(demand[i], scores, [demand[i], ...pos.caps[i]], 0);
        return earnings(i, pos.stock[i] + x.make[i], d, x.ads[i]);
      }),
    ),
  );
  const grid = Array.from({ length: side }, () =>
    Array.from({ length: side }, () => ({ min: Infinity, max: -Infinity, pair: [0, 0], count: 0 })),
  );
  let min = Infinity,
    max = -Infinity,
    lo = [0, 0],
    sumPayoff = 0;
  for (let i = 0; i < splits.length; i++) {
    const a = splits[i],
      line = grid[a[2] + a[3]];
    for (let j = 0; j < splits.length; j++) {
      const c = splits[j],
        cell = line[c[2] + c[3]];
      const value =
        table[0][a[0]][c[0]] + table[1][a[1]][c[1]] + table[2][a[2]][c[2]] + table[3][a[3]][c[3]];
      if (value < cell.min) {
        cell.min = value;
        cell.pair = [i, j];
      }
      if (value > cell.max) cell.max = value;
      cell.count++;
      sumPayoff += value;
      if (value < min) {
        min = value;
        lo = [a[2] + a[3], c[2] + c[3]];
      }
      if (value > max) max = value;
    }
  }
  const count = splits.length ** 2;
  return { min, max, mean: sumPayoff / count, lo, splits, count, grid };
}

export function reference(book: Book, x: Action, i: number, s: number) {
  const p = market.products[i],
    ads = x.ads[i],
    units = book.pos.stock[i] + x.make[i];
  const options = book.offers[i],
    left = book.pos.budget - sum(x.ads);
  const orders = options[ads].orders[s],
    sold = Math.min(orders, units);
  const next = options.find((o) => o.ad > ads && o.orders[s] > orders);
  const delta = left ? Math.min(units, options[ads + 1].orders[s]) - sold : null;
  const gain = p.price - p.cost + p.hold;
  return {
    orders,
    units,
    sold,
    next: next?.ad,
    delta,
    value: delta === null ? null : delta * gain - 1000,
    required: Math.ceil(1000 / gain),
    left,
  };
}

export type Alternative = { key: string; name: string; plan: Quote };
export function analyze(pos: Position) {
  const book = orderBook(pos),
    game = contest(book);
  const original = fresh(pos.quarter);
  const sample =
    pos.budget === original.budget &&
    pos.capacity === original.capacity &&
    pos.rivalBudget === original.rivalBudget &&
    pos.lift === 100 &&
    !pos.history.length &&
    !sum(pos.unmet) &&
    !sum(pos.stock) &&
    pos.caps.every((row, i) => row.every((v, j) => v === original.caps[i][j]));
  const defense = sample ? defenses[pos.quarter - 1] : undefined;
  const plans: Alternative[] = [];
  if (defense)
    plans.push({ key: "floor", name: "全组合保底", plan: evaluate(book, defense.rounds.at(-1)!) });
  plans.push(
    { key: "safe", name: "最小后悔", plan: game.safe },
    { key: "typical", name: "三类等权", plan: game.typical },
    { key: "equal", name: "均投全部预算", plan: game.baseline },
    { key: "zero", name: "不投广告", plan: bestReply(book, equalWeights, [0, 0, 0, 0]).plan },
  );
  return { book, game, defense, plans };
}
export type Analysis = ReturnType<typeof analyze>;

export function marginalFloor(book: Book, x: Action) {
  if (sum(x.make) >= book.pos.capacity) return [];
  const floor = stressRivals(book, x).min;
  return x.make.map(
    (_, i) =>
      stressRivals(book, { ads: x.ads, make: x.make.map((q, j) => q + Number(j === i)) }).min - floor,
  );
}

export type Defense = (typeof defenses)[number];
// Add only the most damaging pair for the new integer plan. Re-price existing plans when adding a column.
export function defend(
  pos: Position,
  progress?: (record: Defense["rounds"][number]) => void,
  limit = 2_000_000,
) {
  const source = orderBook(pos);
  const book = structuredClone(source);
  const offset =
    (pos.capacity + sum(pos.stock)) * Math.max(...market.products.map((p) => p.price - p.cost));
  const rounds: Defense["rounds"] = [];
  let seeds = [bestReply(book, equalWeights).plan];
  let best = seeds[0],
    lower = -Infinity,
    upper = Infinity;
  for (let r = 0; r < 32; r++) {
    const ideal = book.offers[0][0].orders.map(() => offset);
    const { pool, result } = refine(book, ideal, seeds, limit);
    const x = result.safe;
    const probe = stressRivals(source, x);
    const pair = probe.grid[probe.lo[0]][probe.lo[1]].pair.map((i) => probe.splits[i]);
    if (probe.min > lower) {
      lower = probe.min;
      best = x;
    }
    upper = Math.min(upper, offset - result.pure.lower);
    if (lower > upper) throw Error("保底上下限交叉");
    const row = { size: ideal.length, upper, lower, floor: probe.min, ads: x.ads, make: x.make, pair };
    rounds.push(row);
    progress?.(row);
    if (lower === upper || !result.pure.certified || r === 31) {
      const { quarter, budget, capacity, rivalBudget } = pos;
      return {
        record: { quarter, budget, capacity, rivalBudget, count: probe.count, rounds },
        plan: evaluate(source, best),
        certified: lower === upper,
      };
    }
    book.offers.forEach((options, i) => {
      const d = book.demand[i];
      const rival = pair.map((split, j) => score(pos, i, j + 1, split[i]));
      for (const o of options)
        o.orders.push(award(d, [score(pos, i, 0, o.ad), ...rival], [d, ...pos.caps[i]], 0));
    });
    seeds = [x, ...pool].map((plan) => evaluate(book, plan));
  }
  throw Error("无法产生保底方案");
}
