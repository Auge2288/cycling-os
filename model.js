// Ermüdungsmodell. Alle Zahlen sind Startwerte, keine Messungen.
// Last sagt, wie müde ein Muskel wird. Die Halbwertszeit sagt, wie schnell er sich erholt; jede Einheit hat ihre eigene.
const HOUR = 3600000;
const DAY = 24 * HOUR;
const CAPACITY = 8; // Satz-Äquivalente, die einen Muskel auf 0 % bringen
const GREEN = 75;
const YELLOW = 50;
const LEARN_STEP = 0.05;
const FACTOR_MIN = 0.6;
const FACTOR_MAX = 1.6;
const RIR_LOAD = [1.3, 1.15, 1, 0.85, 0.7, 0.5];
const RIR_TIME = [1.2, 1.1, 1, 0.93, 0.87, 0.8];
const SESSION_RANGE = [0.7, 1.5]; // alle Trainingsfaktoren zusammen
const TOTAL_RANGE = [0.5, 2]; // mit Gelerntem
const MAX_WINDOW = 56 * DAY; // so lange gilt ein bester Satz als aktuelles Maximum
const HABIT_WINDOW = 28 * DAY;
const SORE_WINDOW = 5 * DAY; // so lange kann Muskelkater von einer Einheit kommen
const SORE_LIMIT = { 2: 65, 3: 40 }; // höchster Erholungswert bei spürbarem und starkem Muskelkater
const BODYWEIGHT = ['pull-up', 'push-up'];
const RIDE_PER_HOUR = { easy: 1, medium: 2, hard: 3.5 };
const RIDE_SHARE = { quads: 1, glutes: 0.6, hamstrings: 0.3 };

// "accusative" steht im Rat: "Heute trainieren, unteren Rücken schonen".
export const MUSCLES = {
  quads: { name: 'Quadrizeps', accusative: 'Quadrizeps', area: 'Beine/Hüfte', halfLife: 24 },
  hamstrings: { name: 'Beinbeuger', accusative: 'Beinbeuger', area: 'Beine/Hüfte', halfLife: 24 },
  glutes: { name: 'Gesäß/Hüfte', accusative: 'Gesäß/Hüfte', area: 'Beine/Hüfte', halfLife: 24 },
  upperBack: { name: 'Oberer Rücken', accusative: 'oberen Rücken', area: 'Rücken', halfLife: 24 },
  lowerBack: { name: 'Unterer Rücken', accusative: 'unteren Rücken', area: 'Rücken', halfLife: 30 },
  chest: { name: 'Brust', accusative: 'Brust', area: 'Brust', halfLife: 24 },
  core: { name: 'Bauch/Hüftbeuger', accusative: 'Bauch', area: 'Bauch', halfLife: 24 },
};

const clamp = (v, [min, max]) => Math.min(max, Math.max(min, v));
const rirIndex = (rir) => clamp(Math.round(rir), [0, 5]);
export const setLoad = (rir) => RIR_LOAD[rirIndex(rir)];

// Faktoren auf die Halbwertszeit; 1 ist ein normales Training. null heißt unbekannt und zählt als normal.
export const volumeFactor = (sets) => clamp(1 + 0.04 * (sets - 4), [0.88, 1.2]);
export const intensityFactor = (share) => (share === null ? 1 : clamp(1 + share - 0.75, [0.9, 1.15]));
export const rirFactor = (rir) => RIR_TIME[rirIndex(rir)];
export const habitFactor = (perWeek) => (perWeek === null ? 1 : perWeek < 2 ? 1.2 - 0.1 * perWeek : clamp(1 - 0.1 * (perWeek - 3), [0.9, 1]));
export const overlapFactor = (percent) => 1 + 0.2 * clamp((GREEN - percent) / GREEN, [0, 1]);

// Ein Ereignis ist die Last einer Übung oder Radfahrt auf einen Muskel.
export function loadEvents({ workouts, rides, exercises }) {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const events = [];
  for (const workout of workouts) {
    for (const entry of workout.entries) {
      const exercise = byId.get(entry.exerciseId);
      if (!exercise) continue;
      const load = entry.sets.length * setLoad(entry.rir);
      const add = (muscle, share) =>
        events.push({ at: workout.at, muscle, load: load * share, label: exercise.name, source: 'strength', sets: entry.sets.length * share, entry });
      exercise.primary.forEach((muscle) => add(muscle, 1));
      exercise.secondary.forEach((muscle) => add(muscle, 0.5));
    }
  }
  for (const ride of rides) {
    const load = (ride.minutes / 60) * RIDE_PER_HOUR[ride.intensity];
    for (const [muscle, share] of Object.entries(RIDE_SHARE)) {
      events.push({ at: ride.at, muscle, load: load * share, label: 'Radfahrt', source: 'ride' });
    }
  }
  return events;
}

export function status(percent, soreness = 0) {
  if (percent < YELLOW || soreness >= 3) return 'red';
  if (percent < GREEN || soreness === 2) return 'yellow';
  return 'green';
}

// Rundet so, dass die Zahl zur Farbe passt: 74,6 ist noch gelb und wird deshalb 74.
export const roundPercent = (percent) => (status(Math.round(percent)) === status(percent) ? Math.round(percent) : Math.floor(percent));

// streak: +n = n-mal in Folge müder als berechnet, -n = n-mal frischer.
export function learn(state, percent, soreness) {
  const { factor, streak } = state ?? { factor: 1, streak: 0 };
  const isGreen = percent >= GREEN;
  const direction = isGreen && soreness >= 2 ? 1 : !isGreen && soreness === 0 ? -1 : 0;
  if (direction === 0) return { factor, streak: 0 };
  const next = Math.sign(streak) === direction ? streak + direction : direction;
  if (Math.abs(next) < 2) return { factor, streak: next };
  const changed = Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, factor * (1 + direction * LEARN_STEP)));
  return { factor: changed, streak: 0 };
}

export function baseline(values, minSpread) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  return { mean, sd: Math.max(sd, minSpread) };
}

// days: aufsteigend sortiert, letzter Eintrag ist heute.
export function dayForm(days) {
  const today = days.at(-1);
  const history = days.slice(0, -1).slice(-28);
  const deviation = (key, badDirection, minSpread) => {
    const values = history.map((d) => d[key]).filter(Number.isFinite);
    if (!Number.isFinite(today?.[key]) || values.length < 14) return null;
    const { mean, sd } = baseline(values, minSpread);
    return (badDirection * (today[key] - mean)) / sd;
  };
  const known = [deviation('hrv', -1, 2), deviation('rhr', 1, 1)].filter((v) => v !== null);
  if (known.length === 0) return { state: 'unknown' };
  const reduced = known.some((v) => v > 1.5) || (known.length === 2 && known.every((v) => v > 1));
  return { state: reduced ? 'reduced' : 'normal' };
}

// Nennt einen Bereich als Ganzes, wenn alle seine Muskeln betroffen sind.
function listMuscles(ids) {
  const names = [];
  for (const area of new Set(ids.map((id) => MUSCLES[id].area))) {
    const all = Object.keys(MUSCLES).filter((id) => MUSCLES[id].area === area);
    const hit = all.filter((id) => ids.includes(id));
    if (hit.length === all.length) names.push(area);
    else names.push(...hit.map((id) => MUSCLES[id].accusative));
  }
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} und ${names.at(-1)}` : names[0];
}

const sentence = (text) => `${text[0].toUpperCase()}${text.slice(1)}.`;

export function advice(statuses, form) {
  const having = (wanted) => Object.keys(MUSCLES).filter((id) => statuses[id] === wanted);
  const red = having('red');
  const yellow = having('yellow');
  if (red.length >= 4) return { headline: 'Heute besser pausieren', detail: '' };

  const hints = [];
  if (red.length) hints.push(`${listMuscles(red)} auslassen`);
  let headline;
  if (having('green').length === 0) {
    headline = 'Heute nur leicht trainieren';
  } else {
    if (yellow.length) hints.push(`${listMuscles(yellow)} schonen`);
    headline = hints.length ? `Heute trainieren, ${hints.shift()}` : 'Heute alles trainieren';
  }
  const details = hints.map(sentence);
  if (form === 'reduced') details.push('Insgesamt weniger Sätze.');
  return { headline, detail: details.join(' ') };
}

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Die letzten 28 Kalendertage plus heute; heute ist immer der letzte Eintrag.
export function recentDays(days, now) {
  const today = dayKey(now);
  const from = new Date(now); from.setDate(from.getDate() - 28);
  const past = days.filter((d) => d.day >= dayKey(from) && d.day < today).sort((a, b) => a.day.localeCompare(b.day));
  return [...past, days.find((d) => d.day === today) ?? { day: today }];
}

// Tempo der Erholung an einem Tag. days wie bei dayForm: der letzte Eintrag ist der Tag selbst.
export function dayPace(days) {
  const today = days.at(-1);
  const known = days.slice(0, -1).map((d) => d.sleep).filter(Number.isFinite);
  const normal = known.length >= 7 ? baseline(known, 0).mean : null;
  const sleep = today.sleep ?? null, feel = today.feel ?? null, form = dayForm(days).state;
  const diff = sleep === null || normal === null ? 0 : sleep - normal;
  const change = (diff < 0 ? Math.max(-0.15, 0.08 * diff) : Math.min(0.05, 0.03 * diff))
    + ({ bad: -0.1, good: 0.05 }[feel] ?? 0) + (form === 'reduced' ? -0.1 : 0);
  return { factor: clamp(1 + change, [0.75, 1.1]), sleep, normal, feel, form };
}

// Uhr, die an schlechten Tagen langsamer läuft. Abstände auf ihr sind wirksame Erholungszeit.
function recoveryClock(days) {
  const parts = [...days].sort((a, b) => a.day.localeCompare(b.day)).map(({ day }) => {
    const from = new Date(`${day}T00:00`), to = new Date(from); to.setDate(to.getDate() + 1);
    return { from: from.getTime(), to: to.getTime(), extra: dayPace(recentDays(days, from.getTime())).factor - 1 };
  }).filter((p) => p.extra !== 0);
  return (t) => parts.reduce((sum, p) => sum + p.extra * Math.max(0, Math.min(t, p.to) - p.from), t);
}

// Anteil am geschätzten Maximum. Reserve-Wiederholungen zählen mit.
function intensityReader(workouts) {
  const possible = (set, rir) => 1 + (set.reps + rirIndex(rir)) / 30;
  const byExercise = new Map();
  for (const { at, entries } of workouts) for (const { exerciseId, rir, sets } of entries) {
    if (!sets.length) continue;
    if (!byExercise.has(exerciseId)) byExercise.set(exerciseId, { bodyweight: BODYWEIGHT.includes(exerciseId), tops: [] });
    const known = byExercise.get(exerciseId);
    if (sets.some((s) => s.weight === 0)) known.bodyweight = true;
    known.tops.push({ at, max: Math.max(...sets.map((s) => s.weight * possible(s, rir))) });
  }
  return ({ exerciseId, rir, sets }, at) => {
    if (!sets.length) return null;
    const { bodyweight, tops } = byExercise.get(exerciseId);
    const max = Math.max(...tops.filter((x) => x.at <= at && x.at > at - MAX_WINDOW).map((x) => x.max));
    return sets.reduce((sum, s) => sum + (bodyweight ? 1 / possible(s, rir) : s.weight / max), 0) / sets.length;
  };
}

// Geht Trainings, Fahrten und Muskelkater-Checks zeitlich durch und gibt jeder Einheit ihre eigene Halbwertszeit.
export function buildRecovery(data) {
  const events = loadEvents(data), clock = recoveryClock(data.days), intensityOf = intensityReader(data.workouts);
  const firstWorkout = Math.min(...data.workouts.map((w) => w.at));
  const tracks = Object.fromEntries(Object.keys(MUSCLES).map((id) => [id, { loads: [], fixes: [], state: undefined }]));

  const left = (load, track, t, time) => track.fixes.reduce((v, fix) => (fix.at > load.at && fix.at <= t ? v * fix.scale : v),
    load.load * 0.5 ** ((time - load.clock) / (load.hours * HOUR)));
  const fatigue = (track, t, counts = (load) => load.at <= t) => {
    const time = clock(t);
    return track.loads.reduce((sum, load) => (counts(load) ? sum + left(load, track, t, time) : sum), 0);
  };
  const percent = (value) => clamp(100 * (1 - value / CAPACITY), [0, 100]);
  const loadFor = (value) => CAPACITY * (1 - value / 100);
  const before = (track, at) => fatigue(track, at, (load) => load.at < at);

  function addCheck({ at, values }) {
    for (const [id, value] of Object.entries(values)) {
      const track = tracks[id], now = before(track, at), shown = percent(now);
      const last = Math.max(...track.loads.filter((l) => l.source !== 'check' && l.at < at).map((l) => l.at));
      // Muskelkater kommt oft verzögert: "keiner" sagt am ersten Tag noch nichts.
      if (value === 0 && at - last < DAY) continue;
      const recent = at - last < SORE_WINDOW;
      if (recent && at >= data.learningSince) track.state = learn(track.state, shown, value);
      const target = value === 0 ? (shown < GREEN ? (shown + GREEN) / 2 : shown) : Math.min(shown, SORE_LIMIT[value] ?? 100);
      if (target === shown) continue;
      if (recent || value === 0) track.fixes.push({ at, scale: loadFor(target) / now });
      else track.loads.push({ at, clock: clock(at), muscle: id, load: loadFor(target) - now, source: 'check', label: 'Muskelkater', ...timing(id, {}, {}) });
    }
  }

  function timing(id, factors, measures) {
    const all = { volume: 1, intensity: 1, rir: 1, habit: 1, overlap: 1, ...factors }, learned = tracks[id].state?.factor ?? 1;
    const product = Object.values(all).reduce((a, b) => a * b, 1), session = clamp(product, SESSION_RANGE), total = clamp(session * learned, TOTAL_RANGE);
    return { hours: MUSCLES[id].halfLife * total, capped: Math.abs(total - product * learned) > 1e-9, factors: { ...all, learned },
      measures: { sets: null, intensity: null, rir: null, perWeek: null, before: null, ...measures } };
  }

  function addEvent(event) {
    const { muscle: id, at, entry } = event, track = tracks[id];
    const rest = percent(before(track, at)), factors = { overlap: overlapFactor(rest) }, measures = { before: rest };
    if (entry) {
      measures.sets = events.filter((e) => e.source === 'strength' && e.muscle === id && e.at === at).reduce((sum, e) => sum + e.sets, 0);
      measures.intensity = intensityOf(entry, at);
      measures.rir = entry.rir;
      const past = events.filter((e) => e.source === 'strength' && e.muscle === id && e.at < at && e.at >= at - HABIT_WINDOW);
      measures.perWeek = at - firstWorkout >= HABIT_WINDOW ? new Set(past.map((e) => e.at)).size / 4 : null;
      Object.assign(factors, { volume: volumeFactor(measures.sets), intensity: intensityFactor(measures.intensity), rir: rirFactor(entry.rir), habit: habitFactor(measures.perWeek) });
    }
    track.loads.push({ ...event, clock: clock(at), ...timing(id, factors, measures) });
  }

  [...data.soreness.map((check) => ({ at: check.at, order: 0, run: () => addCheck(check) })), ...events.map((e) => ({ at: e.at, order: 1, run: () => addEvent(e) }))]
    .sort((a, b) => a.at - b.at || a.order - b.order).forEach((step) => step.run());

  const percentAt = (id, t) => percent(fatigue(tracks[id], t));
  // Die Einheit, die zum Zeitpunkt t am meisten Restermüdung verursacht.
  const causeAt = (id, t) => {
    const time = clock(t), rest = (load) => left(load, tracks[id], t, time);
    return tracks[id].loads.filter((l) => l.at <= t).reduce((top, l) => (!top || rest(l) > rest(top) ? l : top), null);
  };
  return {
    percentAt, causeAt,
    // Wann der Muskel ohne weitere Belastung wieder grün ist. Mehrere Halbwertszeiten überlagern sich, deshalb wird gesucht.
    greenAt(id, t) {
      if (percentAt(id, t) >= GREEN) return t;
      let low = t, high = t + HOUR;
      while (percentAt(id, high) < GREEN) { low = high; high += HOUR; }
      while (high - low > 1000) { const middle = (low + high) / 2; if (percentAt(id, middle) < GREEN) low = middle; else high = middle; }
      return high;
    },
    reasons(id, t) {
      const cause = causeAt(id, t);
      return cause && { cause, base: MUSCLES[id].halfLife, hours: cause.hours, capped: cause.capped, factors: cause.factors, measures: cause.measures };
    },
    factors: Object.fromEntries(Object.keys(MUSCLES).map((id) => [id, tracks[id].state?.factor ?? 1])),
  };
}

// Der Muskel, der am dringendsten Schonung braucht: erst Ampel, dann Prozent.
export function weakestMuscle(muscles) {
  const rank = { red: 0, yellow: 1, green: 2 };
  return Object.keys(muscles).reduce((a, b) =>
    (rank[muscles[b].status] - rank[muscles[a].status] || muscles[b].percent - muscles[a].percent) < 0 ? b : a);
}

// Alles, was die Oberfläche für "jetzt" braucht.
export function evaluate(data, now) {
  const recovery = buildRecovery(data);
  const check = data.soreness.find((c) => dayKey(c.at) === dayKey(now)) ?? null;
  const muscles = Object.fromEntries(Object.keys(MUSCLES).map((id) => {
    const percent = recovery.percentAt(id, now);
    const soreness = check?.values[id] ?? 0;
    return [id, { percent, soreness, status: status(percent, soreness) }];
  }));
  const days = recentDays(data.days, now);
  const form = dayForm(days);
  const statuses = Object.fromEntries(Object.entries(muscles).map(([id, m]) => [id, m.status]));
  return { recovery, pace: dayPace(days), check, muscles, days, form, advice: advice(statuses, form.state) };
}

// Epley; eine einzelne Wiederholung ist bereits das Maximum.
export const oneRepMax = ({ weight, reps }) => (reps <= 1 ? weight : weight * (1 + reps / 30));

const entriesOf = (workouts, exerciseId) => [...workouts].sort((a, b) => a.at - b.at)
  .flatMap((w) => w.entries.filter((e) => e.exerciseId === exerciseId && e.sets.length).map((e) => ({ at: w.at, ...e })));

export const lastEntry = (workouts, exerciseId) => entriesOf(workouts, exerciseId).at(-1) ?? null;

// Bester Satz je Training. Ohne Zusatzgewicht zählen die Wiederholungen.
export function strengthSeries(workouts, exerciseId) {
  const entries = entriesOf(workouts, exerciseId);
  const bodyweight = entries.some((e) => e.sets.some((s) => s.weight === 0));
  const score = bodyweight ? (s) => s.reps : oneRepMax;
  return {
    unit: bodyweight ? 'Wdh.' : 'kg',
    points: entries.map((e) => {
      const best = e.sets.reduce((a, b) => (score(b) > score(a) ? b : a));
      return { at: e.at, value: score(best), weight: best.weight, reps: best.reps };
    }),
  };
}

export function weekStart(t, offset = 0) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return d.getTime();
}

// Sätze je Muskel in einer Woche, Hilfsmuskeln halb, Radfahren als Satz-Äquivalent.
export function weeklySets(data, start) {
  const end = weekStart(start, 1);
  const inWeek = (item) => item.at >= start && item.at < end;
  // RIR 2 hat das Gewicht 1, so zählt jeder Satz gleich viel.
  const workouts = data.workouts.filter(inWeek).map((w) => ({ ...w, entries: w.entries.map((e) => ({ ...e, rir: 2 })) }));
  const totals = Object.fromEntries(Object.keys(MUSCLES).map((id) => [id, { strength: 0, ride: 0 }]));
  for (const e of loadEvents({ ...data, workouts, rides: data.rides.filter(inWeek) })) totals[e.muscle][e.source] += e.load;
  return totals;
}
