const test = require("node:test");
const assert = require("node:assert");
global.window = {};
require("../static/plan-template.js");
require("../static/insights.js");
const I = window.Insights;
const days = window.DEFAULT_PLAN.days;
const set = (w, r, done = true) => ({ w: String(w), r: String(r), done });

test("plates: exact, bar only, under bar, rounding down", () => {
  assert.deepEqual(I.platesPerSide(135, 45).plates, [45]);
  assert.deepEqual(I.platesPerSide(70, 45).plates, [10, 2.5]);
  assert.deepEqual(I.platesPerSide(45, 45), { underBar: false, plates: [], loaded: 45, exact: true });
  assert.equal(I.platesPerSide(40, 45).underBar, true);
  const r = I.platesPerSide(137, 45);
  assert.equal(r.loaded, 135); assert.equal(r.exact, false);
  assert.equal(I.platesPerSide(NaN, 45), null);
});
test("plates: finds loads a greedy pick would miss, and copes with none", () => {
  assert.deepEqual(I.platesPerSide(145, 45, [45, 25]).plates, [25, 25]);
  assert.equal(I.platesPerSide(145, 45, []).loaded, 45);
});
test("bar type for every plan exercise", () => {
  const bars = {};
  I.strengthItems(days).forEach((x) => { const b = I.barTypeFor(x.item); if (b) bars[x.label] = b; });
  assert.deepEqual(bars, {
    "Incline Barbell Bench Press": "barbell", "Barbell Back Squat": "barbell", "Romanian Deadlift": "barbell",
    "Trap-Bar Deadlift": "trap", "Barbell or Machine Hip Thrust": "barbell",
    "Standing Barbell Overhead Press": "barbell", "EZ-Bar Curl": "ez",
  });
  assert.equal(I.barTypeFor({ label: "Barbell Row", bar: "none" }), null);
});
test("every plan exercise maps to a muscle", () => {
  assert.deepEqual(I.setsPerMuscle(I.plannedRows(days), {}, 0.5).unmapped, []);
  const p = (l) => I.musclesFor(l).primary;
  assert.deepEqual(p("4. Seated Leg Curl"), ["hamstrings"]);
  assert.deepEqual(p("3. Leg Press"), ["quads"]);
  assert.deepEqual(p("2. Seated DB Shoulder Press"), ["frontDelts"]);
  assert.deepEqual(p("6. Hammer Curl → Rope Pushdown (superset)"), ["biceps", "forearms", "triceps"]);
  assert.deepEqual(p("Zercher Thing"), []);
  assert.deepEqual(I.musclesFor("Zercher Thing", { primary: ["quads"] }).primary, ["quads"]);
});
test("history: stamped name beats position, undone sets ignored", () => {
  const h = I.buildHistory({
    "2026-12-07": { "mon-STRE-0": { n: "Old Lift", sets: [set(50, 8)] } },
    "2026-12-14": { "mon-STRE-0": { sets: [set(60, 8), set(65, 8, false)] }, "gone-0": { sets: [set(1, 1)] } },
  }, days);
  assert.deepEqual(h.map((x) => [x.label, x.sets.length]), [["Old Lift", 1], ["Incline Barbell Bench Press", 1]]);
});
test("week insights: split, volume, PRs need a baseline", () => {
  const log = {
    "2026-12-21": { "mon-STRE-0": { sets: [set(60, 8)] } },
    "2026-12-28": { "mon-STRE-0": { sets: [set(65, 6), set(60, 10), { w: "", r: "", done: true }] },
                    "mon-STRE-1": { sets: [set(80, 8)] } },
  };
  const w = I.weekInsights(I.buildHistory(log, days), "2026-12-28", {}, 0.5);
  assert.equal(w.sets, 4); assert.equal(w.volume, 65 * 6 + 600 + 640);
  assert.deepEqual([w.strength, w.hypertrophy, w.noReps], [1, 2, 1]);
  assert.deepEqual(w.prs, [{ label: "Incline Barbell Bench Press", metric: "weight", now: 65, prev: 60 }]);
  assert.equal(w.byMuscle.chest.sets, 3); assert.equal(w.byMuscle.triceps.sets, 1.5);
  assert.deepEqual(w.types, { Push: 3, Pull: 1, Legs: 0, Core: 0 });
});
test("dates, streak, averages", () => {
  assert.equal(I.weekStart("2027-01-03"), "2026-12-28");
  assert.equal(I.weekStart("2026-12-28"), "2026-12-28");
  const h = ["2026-12-01", "2026-12-15", "2026-12-22"].map((date) => ({ date, key: "x", label: "x", sets: [] }));
  assert.equal(I.weekStreak(h, "2026-12-28"), 2);
  assert.deepEqual(I.movingAverage([{ date: "2026-12-01", v: 80 }, { date: "2026-12-02", v: 82 }, { date: "2026-12-20", v: 70 }], 7).map((p) => p.v), [80, 81, 70]);
});
test("best set: weight, then reps, weighted beats bodyweight", () => {
  assert.deepEqual(I.bestSetOf([set(60, 8), set(60, 10), set("", 20), set(99, 5, false)]), { w: 60, r: 10 });
  assert.equal(I.bestSetOf([{ w: "50", r: "", done: true }]), null);
  assert.equal(I.isBetterSet(null, null), false);
  assert.equal(I.isBetterSet({ w: 60, r: 10 }, { w: 60, r: 10 }), false);
});
