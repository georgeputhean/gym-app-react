// Sync maths, no UI and no Firebase, so it can be tested in Node (tests/sync.test.js).
//
// The app keeps four big objects: log, daily, sections, exMode. The cloud keeps one small
// document per training day, plus one called "prefs". Every document is a map of groups:
//   "2026-01-31": { log: {exId: …}, daily: {field: …}, checks: {name: bool}, sections: {key: bool} }
//   "prefs":      { exMode: {exId: "check"} }
//
// Each device remembers the last cloud copy it saw (the "base"). What the user changed is the
// difference between base and device, so a new or stale device never uploads its gaps.
(function () {
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  // Only ticks are ever removed on purpose ("reset day"). Anything else that goes missing
  // on a device is treated as lost, not deleted, and comes back from the cloud.
  const DELETABLE = { sections: true };

  const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const clean = (v) => JSON.parse(JSON.stringify(v));
  // Firestore doesn't keep key order, so compare with sorted keys.
  function stable(v) {
    if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
    if (isMap(v)) return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
    return v === undefined ? "null" : JSON.stringify(v);
  }
  function put(docs, id, group, key, value) {
    if (value === undefined || value === null || key === "") return;
    const d = docs[id] || (docs[id] = {});
    (d[group] || (d[group] = {}))[key] = value;
  }

  function toDocs(state) {
    const s = clean(state || {}), docs = {};
    Object.keys(s.log || {}).filter((d) => DATE.test(d)).forEach((d) =>
      Object.keys(s.log[d] || {}).forEach((k) => put(docs, d, "log", k, s.log[d][k])));
    Object.keys(s.daily || {}).filter((d) => DATE.test(d)).forEach((d) =>
      Object.keys(s.daily[d] || {}).forEach((k) => {
        if (k !== "checks") put(docs, d, "daily", k, s.daily[d][k]);
        else Object.keys(s.daily[d].checks || {}).forEach((c) => put(docs, d, "checks", c, s.daily[d].checks[c]));
      }));
    Object.keys(s.sections || {}).filter((k) => DATE.test(k.slice(0, 10))).forEach((k) =>
      put(docs, k.slice(0, 10), "sections", k, s.sections[k]));
    Object.keys(s.exMode || {}).forEach((k) => put(docs, "prefs", "exMode", k, s.exMode[k]));
    return docs;
  }

  function fromDocs(docs) {
    const out = { log: {}, daily: {}, sections: {}, exMode: {} };
    Object.keys(docs).forEach((id) => {
      const d = docs[id];
      if (id === "prefs") { out.exMode = Object.assign({}, d.exMode); return; }
      if (d.log) out.log[id] = Object.assign({}, d.log);
      if (d.daily || d.checks) out.daily[id] = Object.assign({}, d.daily, { checks: Object.assign({}, d.checks) });
      Object.assign(out.sections, d.sections);
    });
    return out;
  }

  // What to change in `from` to get `to`. A null value means "remove this key".
  function diff(from, to) {
    const patch = {};
    const set = (id, g, k, v) => { const d = patch[id] || (patch[id] = {}); (d[g] || (d[g] = {}))[k] = v; };
    Object.keys(to).forEach((id) => Object.keys(to[id]).forEach((g) => Object.keys(to[id][g]).forEach((k) => {
      const old = from[id] && from[id][g] ? from[id][g][k] : undefined;
      if (old === undefined || stable(old) !== stable(to[id][g][k])) set(id, g, k, to[id][g][k]);
    })));
    Object.keys(from).forEach((id) => Object.keys(from[id]).filter((g) => DELETABLE[g]).forEach((g) =>
      Object.keys(from[id][g]).forEach((k) => {
        if (!(to[id] && to[id][g] && to[id][g][k] !== undefined)) set(id, g, k, null);
      })));
    return patch;
  }

  function apply(docs, patch) {
    const out = clean(docs);
    Object.keys(patch).forEach((id) => Object.keys(patch[id]).forEach((g) => Object.keys(patch[id][g]).forEach((k) => {
      const v = patch[id][g][k];
      if (v !== null) put(out, id, g, k, clean(v));
      else if (out[id] && out[id][g]) delete out[id][g][k];
    })));
    return out;
  }

  // Everything from both; `winner` decides where they disagree.
  const union = (loser, winner) => apply(loser, winner);
  const isEmpty = (patch) => Object.keys(patch).length === 0;

  // New cloud documents arrived: keep them, then put this device's unsaved changes on top.
  function rebase(base, local, incoming) {
    const nextBase = Object.assign({}, base, incoming);
    return { base: nextBase, local: apply(nextBase, diff(base, local)) };
  }

  // The first version of the app saved a full copy of the history once a day, and a new phone
  // could save an empty one. Combining every copy, oldest first, brings back what later copies lost.
  function combineSnapshots(snapshots) {
    return snapshots.reduce((acc, s) => union(acc, toDocs({
      log: s.cz_log, daily: s.cz_daily, sections: s.cz_sections, exMode: s.cz_exmode,
    })), {});
  }

  window.Sync = { toDocs, fromDocs, diff, apply, union, isEmpty, rebase, combineSnapshots, stable };
})();
