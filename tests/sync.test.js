const test = require("node:test");
const assert = require("node:assert");
global.window = global.window || {};
require("../static/sync.js");
const S = window.Sync;
const ex = (w) => ({ n: "Bench", sets: [{ w: String(w), r: "5", done: true }] });
const D1 = "2026-01-01", D2 = "2026-01-02";
const state = {
  log: { [D1]: { "mon-PUSH-0": ex(100) }, [D2]: { "tue-PULL-0": ex(80) } },
  daily: { [D1]: { bw: "80", checks: { "3L water": true } } },
  sections: { [D1 + "-mon-sec-0"]: true },
  exMode: { "mon-PUSH-0": "check" },
};

test("sync: state survives the trip to documents and back", () => {
  assert.deepEqual(S.fromDocs(S.toDocs(state)), state);
});
test("sync: only the change is sent, whatever the key order", () => {
  const base = S.toDocs(state);
  base[D1].log["mon-PUSH-0"] = { sets: [{ done: true, r: "5", w: "100" }], n: "Bench" };
  assert.ok(S.isEmpty(S.diff(base, S.toDocs(state))));
  const next = JSON.parse(JSON.stringify(state));
  next.log[D2]["tue-PULL-0"] = ex(85);
  assert.deepEqual(S.diff(base, S.toDocs(next)), { [D2]: { log: { "tue-PULL-0": ex(85) } } });
});
test("sync: an empty new phone receives history and uploads nothing", () => {
  const cloud = S.toDocs(state);
  const r = S.rebase({}, {}, cloud);
  assert.deepEqual(S.fromDocs(r.local), state);
  assert.ok(S.isEmpty(S.diff(r.base, r.local)));
});
test("sync: history lost on a device is not deleted from the cloud", () => {
  assert.equal(S.diff(S.toDocs(state), {})[D1].log, undefined);
  assert.equal(S.diff(S.toDocs(state), {})[D2], undefined);
});
test("sync: unticking a section does reach other devices", () => {
  const base = S.toDocs(state);
  const patch = S.diff(base, S.toDocs(Object.assign({}, state, { sections: {} })));
  assert.deepEqual(patch, { [D1]: { sections: { [D1 + "-mon-sec-0"]: null } } });
  const cloud = S.apply(base, patch);
  assert.deepEqual(S.fromDocs(S.rebase(base, base, cloud).local).sections, {});
});
test("sync: two devices editing the same day keep both exercises", () => {
  const base = S.toDocs(state);
  const local = S.apply(base, { [D1]: { log: { "mon-PUSH-1": ex(50) } } });
  const cloud = S.apply(base, { [D1]: { log: { "mon-PUSH-2": ex(60) } } });
  const r = S.rebase(base, local, { [D1]: cloud[D1] });
  assert.deepEqual(Object.keys(r.local[D1].log).sort(), ["mon-PUSH-0", "mon-PUSH-1", "mon-PUSH-2"]);
  assert.deepEqual(S.diff(r.base, r.local), { [D1]: { log: { "mon-PUSH-1": ex(50) } } });
});
test("sync: a stale device doesn't overwrite newer cloud data", () => {
  const base = S.toDocs(state);
  const cloud = S.apply(base, { [D1]: { log: { "mon-PUSH-0": ex(110) } } });
  assert.deepEqual(S.rebase(base, base, cloud).local[D1].log["mon-PUSH-0"], ex(110));
});
test("sync: old daily copies are combined, so a wiped copy loses nothing", () => {
  const docs = S.combineSnapshots([
    { cz_log: state.log, cz_daily: state.daily },
    { cz_log: {}, cz_daily: {}, cz_sections: {} },
    { cz_log: { "2026-01-03": { a: ex(1) } } },
  ]);
  assert.deepEqual(Object.keys(docs).sort(), [D1, D2, "2026-01-03"]);
});
