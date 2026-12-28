// ─────────────────────────────────────────────────────────────
// Training maths for the gym app: plates per side, estimated 1RM,
// sets per muscle, weekly insights, graph series.
// Pure functions only (no React, no DOM), exposed as window.Insights
// and unit-tested by tests/insights.test.js (npm test).
// Dates are "YYYY-MM-DD" keys, the same ones the log uses.
// ─────────────────────────────────────────────────────────────
(function () {
  // ─── Plan helpers ───
  function itemSets(item) {
    if (typeof item.sets === "number") return item.sets;
    return item.detail && item.detail.startsWith("2×") ? 2 : 3;
  }
  function isStrengthSection(sec) {
    if (typeof sec.isStrength === "boolean") return sec.isStrength;
    return sec.name.includes("STRENGTH") || sec.name.includes("CIRCUIT");
  }
  // Exercises are identified by NAME. exId is positional (day + section-prefix + index),
  // so reordering a day would otherwise re-point history at a different lift.
  function cleanLabel(label) { return String(label || "").replace(/^\s*\d+\.\s*/, "").trim(); }
  function exKeyFromLabel(label) { return cleanLabel(label).toLowerCase(); }
  function exIdOf(day, sec, idx) { return day.id + "-" + sec.name.slice(0, 4) + "-" + idx; }

  function strengthItems(days) {
    const out = [];
    (days || []).forEach((d) => (d.sections || []).forEach((sec) => {
      if (!isStrengthSection(sec)) return;
      (sec.items || []).forEach((item, i) => out.push({
        dayId: d.id, exId: exIdOf(d, sec, i), key: exKeyFromLabel(item.label),
        label: cleanLabel(item.label), item, sets: itemSets(item),
      }));
    }));
    return out;
  }

  // ─── Dates ───
  function addDays(key, n) {
    const d = new Date(key + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function dayNumber(key) { return Math.round(Date.parse(key + "T00:00:00Z") / 86400000); }
  function weekStart(key) { // Monday
    const dow = new Date(key + "T00:00:00Z").getUTCDay();
    return addDays(key, -((dow + 6) % 7));
  }

  // ─── Plates ───
  const PLATES = [45, 35, 25, 10, 5, 2.5];
  const BARS = { barbell: "Barbell", trap: "Trap bar", ez: "EZ bar" };

  // Which bar an exercise uses, or null when plates don't apply. item.bar (set in admin) wins.
  function barTypeFor(item) {
    if (item.bar) return item.bar === "none" ? null : item.bar;
    const l = exKeyFromLabel(item.label);
    if (/\b(trap|hex)[- ]?bar\b/.test(l)) return "trap";
    if (/\bez\b/.test(l)) return "ez";
    if (/\bbarbell\b/.test(l)) return "barbell";
    if (/\b(db|dumbbell|kettlebell|kb|machine|cable|smith|hack|bodyweight)\b/.test(l)) return null;
    if (/\b(deadlift|back squat|front squat|bench press|good morning)\b/.test(l)) return "barbell";
    return null;
  }

  // Fewest plates per side that reach `total`, or the closest load below it.
  function platesPerSide(total, bar, available) {
    if (!isFinite(total) || !isFinite(bar) || total <= 0 || bar < 0 || total > 2000) return null;
    if (total < bar) return { underBar: true, plates: [], loaded: bar, exact: false };
    const UNIT = 0.25;
    const target = Math.floor((total - bar) / 2 / UNIT + 1e-9);
    const sizes = (available || PLATES).map((p) => Math.round(p / UNIT)).filter((p) => p > 0).sort((a, b) => b - a);
    const count = new Array(target + 1).fill(Infinity), pick = new Array(target + 1).fill(0);
    count[0] = 0;
    for (let u = 1; u <= target; u++) {
      for (const p of sizes) if (p <= u && count[u - p] + 1 < count[u]) { count[u] = count[u - p] + 1; pick[u] = p; }
    }
    let u = target;
    while (count[u] === Infinity) u--;
    const plates = [];
    for (let left = u; left > 0; left -= pick[left]) plates.push(pick[left] * UNIT);
    plates.sort((a, b) => b - a);
    const loaded = bar + 2 * u * UNIT;
    return { underBar: false, plates, loaded, exact: Math.abs(loaded - total) < 1e-9 };
  }

  // ─── Muscles ───
  const MUSCLES = {
    chest: "Chest", lats: "Lats", upperBack: "Upper Back", frontDelts: "Front Delts", sideDelts: "Side Delts",
    rearDelts: "Rear Delts", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms", quads: "Quads",
    hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", abs: "Abs", lowerBack: "Lower Back",
  };
  const TYPE_MUSCLES = {
    Push: ["chest", "frontDelts", "sideDelts", "triceps"],
    Pull: ["lats", "upperBack", "rearDelts", "biceps", "forearms"],
    Legs: ["quads", "hamstrings", "glutes", "calves"],
    Core: ["abs", "lowerBack"],
  };
  // First match wins, so specific names sit above generic ones ("leg curl" before "curl").
  const RULES = [
    [/calf|calves/, "calves", ""],
    [/leg curl|hamstring curl|nordic/, "hamstrings", ""],
    [/leg extension/, "quads", ""],
    [/split squat|lunge|step[- ]?up/, "quads glutes", "hamstrings"],
    [/leg press|squat/, "quads", "glutes hamstrings"],
    [/romanian|\brdl\b|stiff[- ]leg|good morning/, "hamstrings glutes", "lowerBack forearms"],
    [/(trap|hex)[- ]?bar/, "quads glutes", "hamstrings lowerBack upperBack forearms"],
    [/deadlift/, "hamstrings glutes", "quads lowerBack upperBack forearms"],
    [/hip thrust|glute bridge|kickback.*glute|glute kickback/, "glutes", "hamstrings"],
    [/back extension|hyperextension/, "lowerBack", "glutes hamstrings"],
    [/crunch|knee raise|leg raise|sit[- ]?up|plank|ab wheel/, "abs", ""],
    [/face pull|rear delt|reverse fly|reverse pec/, "rearDelts", "upperBack"],
    [/upright row/, "sideDelts", "upperBack biceps"],
    [/lateral|y-raise|side raise/, "sideDelts", ""],
    [/front raise/, "frontDelts", ""],
    [/straight-arm|pullover/, "lats", ""],
    [/pull[- ]?up|chin[- ]?up|pull[- ]?down/, "lats", "biceps upperBack"],
    [/shrug/, "upperBack", "forearms"],
    [/\brows?\b/, "upperBack lats", "biceps rearDelts"],
    [/hammer curl|reverse curl/, "biceps forearms", ""],
    [/wrist curl/, "forearms", ""],
    [/curl/, "biceps", "forearms"],
    [/push[- ]?down|tricep|skull/, "triceps", ""],
    [/close[- ]grip bench/, "triceps", "chest frontDelts"],
    [/overhead press|shoulder press|military|arnold/, "frontDelts", "sideDelts triceps"],
    [/incline.*(press|bench)/, "chest", "frontDelts triceps"],
    [/bench|chest press|db press|dumbbell press|push[- ]?up|\bdips?\b/, "chest", "triceps frontDelts"],
    [/\bfly|flye|pec deck|crossover/, "chest", ""],
  ];
  const words = (s) => (s ? s.split(" ") : []);

  // → { primary: [...], secondary: [...] }. An override set in admin wins; supersets
  // written "A → B" combine both halves. Empty arrays mean "not recognised".
  function musclesFor(label, override) {
    if (override && ((override.primary || []).length || (override.secondary || []).length)) {
      return { primary: override.primary || [], secondary: override.secondary || [] };
    }
    const primary = new Set(), secondary = new Set();
    exKeyFromLabel(label).split(/→|->|\+/).forEach((part) => {
      const rule = RULES.find((r) => r[0].test(part));
      if (!rule) return;
      words(rule[1]).forEach((m) => primary.add(m));
      words(rule[2]).forEach((m) => secondary.add(m));
    });
    primary.forEach((m) => secondary.delete(m));
    return { primary: Array.from(primary), secondary: Array.from(secondary) };
  }
  function overridesFrom(days) {
    const out = {};
    strengthItems(days).forEach((x) => { if (x.item.muscles) out[x.key] = x.item.muscles; });
    return out;
  }

  // rows: [{ label, key, sets }] → { byMuscle: { chest: { sets, from: [{label, sets, helper}] } }, unmapped: [label] }
  function setsPerMuscle(rows, overrides, synergist) {
    const byMuscle = {}, unmapped = new Set();
    rows.forEach((r) => {
      if (!r.sets) return;
      const m = musclesFor(r.label, overrides[r.key]);
      if (!m.primary.length && !m.secondary.length) { unmapped.add(r.label); return; }
      const add = (name, mult, helper) => {
        const amount = r.sets * mult;
        if (!amount) return;
        const e = byMuscle[name] || (byMuscle[name] = { sets: 0, from: [] });
        e.sets += amount;
        const prev = e.from.find((f) => f.label === r.label);
        if (prev) prev.sets += amount; else e.from.push({ label: r.label, sets: amount, helper });
      };
      m.primary.forEach((n) => add(n, 1, false));
      m.secondary.forEach((n) => add(n, synergist, true));
    });
    return { byMuscle, unmapped: Array.from(unmapped) };
  }
  function plannedRows(days) { return strengthItems(days).map((x) => ({ label: x.label, key: x.key, sets: x.sets })); }

  // ─── History ───
  function parseSet(s) {
    const w = parseFloat(s.w), r = parseInt(s.r, 10);
    return { w: isFinite(w) && w > 0 ? w : null, r: isFinite(r) && r > 0 ? r : null };
  }
  // Flattens the log into completed sets, oldest first. Entries saved since names were
  // stamped carry `n`; older ones can only be resolved through the current plan layout.
  function buildHistory(log, days) {
    const byId = {};
    strengthItems(days).forEach((x) => { byId[x.exId] = x.label; });
    const out = [];
    Object.keys(log || {}).sort().forEach((date) => {
      const entries = log[date] || {};
      Object.keys(entries).forEach((exId) => {
        const label = (entries[exId] && entries[exId].n) || byId[exId];
        if (!label) return; // logged under a plan layout that no longer exists
        const sets = (entries[exId].sets || []).filter((s) => s && s.done).map(parseSet);
        if (sets.length) out.push({ date, key: exKeyFromLabel(label), label: cleanLabel(label), sets });
      });
    });
    return out;
  }

  function e1rm(w, r) { return !w || !r ? null : r === 1 ? w : w * (1 + r / 30); } // Epley

  // Heaviest weight wins, ties broken by reps. Weightless sets rank below any weighted set.
  // Used for the PB badge and the PB fireworks, so the two always agree.
  function isBetterSet(a, b) {
    if (!a) return false;
    if (!b) return true;
    if ((a.w === null) !== (b.w === null)) return a.w !== null;
    if (a.w !== b.w) return a.w > b.w;
    return a.r > b.r;
  }
  function bestSetOf(sets) { // best completed set in raw log form
    return (sets || []).filter((s) => s && s.done).map(parseSet).filter((s) => s.r !== null)
      .reduce((best, s) => (isBetterSet(s, best) ? s : best), null);
  }
  function bestSets(history) {
    const out = {};
    history.forEach((h) => h.sets.forEach((s) => {
      if (s.r === null) return;
      if (isBetterSet(s, out[h.key])) out[h.key] = { w: s.w, r: s.r, date: h.date };
    }));
    return out;
  }

  const METRICS = {
    e1rm: { label: "Est. 1RM", unit: "lbs" }, weight: { label: "Max weight", unit: "lbs" },
    volume: { label: "Volume", unit: "lbs" }, reps: { label: "Max reps", unit: "reps" },
  };
  // One point per training day: [{ date, v }]
  function exerciseSeries(history, key, metric) {
    const byDate = {};
    history.forEach((h) => {
      if (h.key !== key) return;
      h.sets.forEach((s) => {
        const v = metric === "e1rm" ? e1rm(s.w, s.r) : metric === "weight" ? s.w
          : metric === "reps" ? s.r : (s.w && s.r ? s.w * s.r : null);
        if (v === null) return;
        const cur = byDate[h.date];
        byDate[h.date] = cur === undefined ? v : metric === "volume" ? cur + v : Math.max(cur, v);
      });
    });
    return Object.keys(byDate).sort().map((date) => ({ date, v: Math.round(byDate[date] * 10) / 10 }));
  }
  function bodySeries(daily, field) {
    return Object.keys(daily || {}).sort()
      .map((date) => ({ date, v: parseFloat(daily[date] && daily[date][field]) }))
      .filter((p) => isFinite(p.v));
  }
  // Trailing average over calendar days, so gaps in logging don't stretch the window.
  function movingAverage(points, windowDays) {
    return points.map((p, i) => {
      const from = dayNumber(p.date) - windowDays;
      let sum = 0, n = 0;
      for (let j = i; j >= 0 && dayNumber(points[j].date) > from; j--) { sum += points[j].v; n++; }
      return { date: p.date, v: Math.round((sum / n) * 100) / 100 };
    });
  }

  // ─── Week insights ───
  function weekInsights(history, start, overrides, synergist) {
    const end = addDays(start, 7);
    const week = history.filter((h) => h.date >= start && h.date < end);
    const before = history.filter((h) => h.date < start);
    const res = {
      sets: 0, volume: 0, workouts: new Set(week.map((h) => h.date)).size,
      strength: 0, hypertrophy: 0, noReps: 0, types: { Push: 0, Pull: 0, Legs: 0, Core: 0 }, prs: [],
    };
    week.forEach((h) => {
      res.sets += h.sets.length;
      h.sets.forEach((s) => {
        if (s.w && s.r) res.volume += s.w * s.r;
        if (s.r === null) res.noReps++; else if (s.r < 8) res.strength++; else res.hypertrophy++;
      });
      const m = musclesFor(h.label, overrides[h.key]);
      Object.keys(TYPE_MUSCLES).forEach((t) => {
        if (m.primary.some((x) => TYPE_MUSCLES[t].includes(x))) res.types[t] += h.sets.length;
      });
    });
    // A record needs something to beat, so the first week of a lift is a baseline, not a PR.
    const labels = {};
    week.forEach((h) => { labels[h.key] = h.label; });
    const max = (pts) => (pts.length ? Math.max.apply(null, pts.map((p) => p.v)) : null);
    Object.keys(labels).forEach((key) => {
      for (const metric of ["weight", "e1rm", "reps"]) {
        const now = max(exerciseSeries(week, key, metric)), prev = max(exerciseSeries(before, key, metric));
        // Reps only count as a record for lifts never logged with weight.
        if (metric === "reps" && max(exerciseSeries(history, key, "weight")) !== null) continue;
        if (now !== null && prev !== null && now > prev) { res.prs.push({ label: labels[key], metric, now, prev }); break; }
      }
    });
    Object.assign(res, setsPerMuscle(week.map((h) => ({ label: h.label, key: h.key, sets: h.sets.length })), overrides, synergist));
    return res;
  }

  // Weeks in a row with a workout. A current week with none yet doesn't break the streak.
  function weekStreak(history, today) {
    const weeks = new Set(history.map((h) => weekStart(h.date)));
    let w = weekStart(today), n = 0;
    if (!weeks.has(w)) w = addDays(w, -7);
    while (weeks.has(w)) { n++; w = addDays(w, -7); }
    return n;
  }

  // ─── Settings ───
  const MUSCLE_KEYS = Object.keys(MUSCLES);
  const DEFAULT_SETTINGS = {
    plates: PLATES.slice(), bars: { barbell: 45, trap: 60, ez: 25 },
    targets: {}, targetDefault: [6, 16], synergist: 0.5, strengthPct: 30, avgWindow: 7, notify: false,
  };
  function withDefaults(s) {
    const x = Object.assign({}, DEFAULT_SETTINGS, s || {});
    x.bars = Object.assign({}, DEFAULT_SETTINGS.bars, x.bars);
    return x;
  }
  function targetFor(settings, muscle) { return settings.targets[muscle] || settings.targetDefault; }

  window.Insights = {
    itemSets, isStrengthSection, exKeyFromLabel, cleanLabel, exIdOf, strengthItems, addDays, dayNumber, weekStart,
    PLATES, BARS, barTypeFor, platesPerSide, MUSCLES, MUSCLE_KEYS, musclesFor, overridesFrom, setsPerMuscle, plannedRows,
    buildHistory, e1rm, isBetterSet, bestSetOf, bestSets, METRICS, exerciseSeries, bodySeries, movingAverage, weekInsights, weekStreak,
    withDefaults, targetFor,
  };
})();
