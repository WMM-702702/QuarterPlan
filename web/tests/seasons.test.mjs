import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  fixed,
  manualPlan,
  paymentMargins,
  methods,
  played,
  restore,
  summary,
  turningPoint,
} from "../src/seasonTree.ts";

const book = JSON.parse(readFileSync(new URL("../data/seasons.json", import.meta.url), "utf-8"));

test("restore checks the whole branch, not just the length of the saved code", () => {
  const g = book.games[0];
  const partial = g.best.slice(0, 2);
  assert.deepEqual(restore(g, partial + "!"), { trail: partial, reveal: true });
  assert.deepEqual(restore(g, g.best), { trail: g.best, reveal: false });
  for (const bad of [null, "!", "-1", "10000", "0!0", "1133", "constructor", "00x1"]) {
    assert.deepEqual(restore(g, bad), { trail: "", reveal: false });
  }
  assert.throws(() => manualPlan(book, g, partial));
  assert.throws(() => turningPoint(g, partial));
});

test("the last market can be navigated only by switching policies", () => {
  const g = book.games[3];
  for (const method of methods) assert.ok(fixed(g, method).gap > 0);
  assert.deepEqual(summary(g, g.best), { profit: 29731, gap: 0 });
  assert.deepEqual(
    played(g, g.best).map((row) => row.methods[0]),
    ["single", "rolling", "guarded", "guarded"],
  );
});

test("every offered combination has a sound result and a valid hindsight explanation", () => {
  let total = 0;
  for (const g of book.games) {
    const endings = Object.keys(g.nodes)
      .filter((k) => k.length === 3)
      .flatMap((k) => g.nodes[k].map((_, i) => k + i));
    assert.equal(endings.length, g.count);
    const feasible = endings.filter((k) => summary(g, k).gap === 0);
    assert.equal(feasible.length, g.feasible);
    for (const k of endings) {
      total++;
      const plan = manualPlan(book, g, k);
      const offers = played(g, k);
      const margins = paymentMargins(book.scenario, offers);
      assert.deepEqual(
        margins.map((r) => Math.max(0, -r.margin)),
        offers.map((o) => o.actual.gap),
      );
      assert.deepEqual(plan.shocks, g.shocks);
      assert.equal(plan.manual.length, 4);
      const point = turningPoint(g, k),
        current = summary(g, k);
      const candidates = (n) => feasible.filter((row) => row.startsWith(k.slice(0, n)));
      const upper = (n) => Math.max(...candidates(n).map((row) => summary(g, row).profit));
      if (point.q === 0) {
        assert.equal(current.profit, upper(0));
        assert.equal(current.gap, 0);
      } else {
        assert.ok(candidates(point.q - 1).includes(point.alternative));
        if (current.gap) {
          assert.equal(point.lost, null);
          assert.equal(candidates(point.q).length, 0);
        } else {
          const losses = [1, 2, 3, 4].map((i) => upper(i - 1) - upper(i));
          assert.equal(point.lost, Math.max(...losses));
          assert.equal(losses[point.q - 1], point.lost);
        }
      }
    }
  }
  assert.equal(total, 384);
});
