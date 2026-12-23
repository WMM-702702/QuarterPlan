import type { Action, Demand, Plan, Scenario } from "./domain";

export const methods = ["single", "rolling", "guarded", "protected"] as const;
export type Method = (typeof methods)[number];
export type Estimate = { profit: number; cash: number; gap: number; due: number; stock: number[] };
export type Offer = {
  methods: Method[];
  actions: Action[];
  hours: number;
  payment: number;
  normal: Estimate;
  stress: Estimate;
  actual: Estimate & { spot: number[]; credit: number[] };
};
export type Game = {
  id: string;
  nodes: Record<string, Offer[]>;
  shocks: Demand[];
  count: number;
  feasible: number;
  best: string;
};
export type SeasonBook = { scenario: Scenario; horizon: number; guard: number; games: Game[] };
export type Course = { trail: string; reveal: boolean };

// One digit per confirmed quarter. Never read a settlement for an unconfirmed offer.
export function played(g: Game, trail: string) {
  return [...trail].map((digit, t) => g.nodes[trail.slice(0, t)][+digit]);
}
export function restore(g: Game, saved: string | null): Course {
  const empty = { trail: "", reveal: false };
  if (!saved) return empty;
  const reveal = saved.endsWith("!");
  const trail = reveal ? saved.slice(0, -1) : saved;
  if (!/^[0-3]{1,4}$/.test(trail) || trail.length > g.shocks.length) return empty;
  for (let t = 0; t < trail.length; t++) {
    if (!g.nodes[trail.slice(0, t)]?.[+trail[t]]) return empty;
  }
  return { trail, reveal };
}
export function summary(g: Game, trail: string) {
  const rows = played(g, trail);
  return {
    profit: rows.reduce((total, o) => total + o.actual.profit, 0),
    gap: Math.max(0, ...rows.map((o) => o.actual.gap)),
  };
}
// The tightest payment can precede sales. A positive closing balance alone is not sufficient.
export function paymentMargins(s: Scenario, offers: Offer[]) {
  return offers.map(({ actual, payment }, t) => {
    const previous = offers[t - 1]?.actual;
    const cash = previous?.cash ?? s.cash;
    const due = previous?.due ?? s.receivable;
    const events = [
      { stage: "期初", balance: cash, floor: 0 },
      { stage: "生产付款后", balance: cash + due - payment, floor: s.production_floor },
      { stage: "季末", balance: actual.cash, floor: s.reserve },
    ];
    const critical = events.reduce((a, b) => (a.balance - a.floor <= b.balance - b.floor ? a : b));
    return { ...critical, q: t + 1, margin: critical.balance - critical.floor };
  });
}

export function fixed(g: Game, method: Method) {
  let trail = "";
  for (let t = 0; t < g.shocks.length; t++) {
    const i = g.nodes[trail].findIndex((o) => o.methods.includes(method));
    if (i < 0) throw new Error("本组备选方案不完整");
    trail += i;
  }
  return summary(g, trail);
}
export function manualPlan(book: SeasonBook, g: Game, trail: string): Plan {
  if (trail.length !== g.shocks.length) throw new Error("请先完成全部季度");
  return {
    scenario: book.scenario,
    horizon: book.horizon,
    guard: book.guard,
    manual: played(g, trail).map((o) => o.actions),
    shocks: g.shocks,
    include_protected: true,
  };
}

// Only for the final review: search the small menu, not all possible integer plans.
export function turningPoint(g: Game, trail: string) {
  if (trail.length !== g.shocks.length) throw new Error("结算前不能复盘");
  const best = (prefix: string): { trail: string; profit: number } | null => {
    if (prefix.length === g.shocks.length) {
      const result = summary(g, prefix);
      return result.gap ? null : { trail: prefix, profit: result.profit };
    }
    let top: ReturnType<typeof best> = null;
    for (const n of g.nodes[prefix].keys()) {
      const end = best(prefix + n);
      if (end && (!top || end.profit > top.profit)) top = end;
    }
    return top;
  };
  let previous = best("");
  if (!previous) throw new Error("本组没有资金达标的方案");
  let lost = 0,
    q = 0,
    alternative = previous.trail;
  for (let i = 1; i <= trail.length; i++) {
    const current = best(trail.slice(0, i));
    if (!current) return { q: i, alternative: previous.trail, lost: null };
    const drop = previous.profit - current.profit;
    if (drop > lost) {
      q = i;
      lost = drop;
      alternative = previous.trail;
    }
    previous = current;
  }
  return { q, alternative, lost };
}
