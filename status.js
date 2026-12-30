// Trainingsstatus: Kraft und Ausdauer getrennt, dazu ein gemeinsames Urteil. Kraft wiegt stärker.
import { countSets, kindOf, loadOf } from './activities.js';
import { sharesOf, setName } from './muscle-map.js';
import { oneRepMax, RESERVE } from './model.js';
import { entries, sumBetween } from './load.js';

const DAY = 86400000;
const percent = (now, before) => (before > 0 ? 100 * (now / before - 1) : null);
export const LEVELS = { building: 'Im Aufbau', stable: 'Stabil', fading: 'Nachlassend', little: 'Zu wenig', much: 'Zu viel', none: 'Keine Daten' };

// Kraftwerte: bester Satz je Einheit, nur bei erkannter Übung mit Gewicht.
export function lifts(activities) {
  const found = new Map();
  for (const { sets, end } of activities) for (const row of countSets(sets)) {
    if (!row.kg || !row.reps || row.reps > 15 || row.guessed || sharesOf(row.name).kind !== 'exercise') continue;
    const value = oneRepMax({ weight: row.kg, reps: row.reps + RESERVE }), points = found.get(row.name) ?? found.set(row.name, []).get(row.name), last = points.at(-1);
    if (last?.at !== end) points.push({ at: end, value, weight: row.kg, reps: row.reps }); else if (value > last.value) Object.assign(last, { value, weight: row.kg, reps: row.reps });
  }
  return [...found].map(([id, points]) => ({ id, name: setName(id), points: points.sort((a, b) => a.at - b.at) })).filter((x) => x.points.length).sort((a, b) => b.points.length - a.points.length);
}

export function strengthStatus(source, load, muscles, now) {
  const list = entries(source).filter((e) => e.kind === 'strength' && e.at <= now);
  if (!list.length) return { level: 'none', facts: [], hint: 'Sobald Krafttraining von Coros da ist, entsteht hier dein Status.', lifts: [] };
  const last = list.at(-1).at, idle = (now - last) / DAY, sum = (from, to) => sumBetween(list, now - from * DAY, now - to * DAY);
  const recent = sum(28, 0), before = sum(56, 28), perWeek = recent.sessions / 4, change = list[0].at < now - 49 * DAY ? percent(recent.muscular, before.muscular) : null;
  const active = Array.from({ length: 8 }, (_, i) => sum((i + 1) * 7, i * 7).sessions > 0).filter(Boolean).length;
  const index = load.muscular.index;
  const level = index !== null && index >= 150 ? 'much' : idle > 10 || perWeek < 1 ? 'little' : change !== null && change >= 10 ? 'building' : change !== null && change <= -20 ? 'fading' : 'stable';
  const hint = {
    much: 'Deutlich mehr Sätze als üblich. Plane jetzt leichtere Tage ein.', little: idle > 10 ? `Letztes Krafttraining vor ${Math.floor(idle)} Tagen. Steig mit weniger Sätzen wieder ein.` : 'Weniger als ein Krafttraining pro Woche reicht kaum, um Kraft aufzubauen.',
    building: 'Du steigerst deinen Umfang. Achte darauf, dass die Erholung mithält.', fading: 'Dein Umfang geht zurück. Für mehr Kraft braucht es wieder mehr Sätze.', stable: 'Dein Umfang ist gleichmäßig.',
  }[level];
  const all = lifts(source.activities ?? []), tested = all.filter((x) => x.points.length >= 4 && x.points.at(-1).at > now - 56 * DAY).map((x) => {
    const half = Math.floor(x.points.length / 2), best = (p) => Math.max(...p.map((q) => q.value)); return percent(best(x.points.slice(half)), best(x.points.slice(0, half)));
  });
  const named = source.activities?.filter((x) => x.end > now - 56 * DAY).flatMap((x) => countSets(x.sets)) ?? [];
  return {
    level, hint, perWeek, change, active, idle, recovered: Object.values(muscles).filter((x) => x.status === 'green').length, lifts: all,
    intensity: tested.length ? tested.reduce((a, b) => a + b, 0) / tested.length : null,
    known: named.length ? named.filter((r) => sharesOf(r.name).kind === 'exercise').length / named.length : null,
  };
}

// Leistung je Herzschlag, sonst Tempo je Herzschlag: letzte 6 Wochen gegen die 6 davor.
export function efficiency(tours, now) {
  const middle = (v) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  for (const [kind, value, need] of [['power', (t) => (t.np ?? t.watts) / t.hr, 4], ['speed', (t) => t.kmh / t.hr, 6]]) {
    const at = (from, to) => tours.filter((t) => t.at > now - from * DAY && t.at <= now - to * DAY && t.hr > 0 && t.moving >= 480).map(value).filter(Number.isFinite);
    const recent = at(42, 0), before = at(84, 42);
    if (recent.length >= need && before.length >= need) return { kind, change: percent(middle(recent), middle(before)), count: recent.length + before.length };
  }
  return null;
}

// ftp: im Fahrerprofil eingetragen, null ohne Eintrag. Coros liefert sie nicht.
export function enduranceStatus(activities, tours, now, ftp = null) {
  const list = activities.filter((x) => kindOf(x.type) !== 'strength' && x.end <= now), base = { threshold: ftp, efficiency: efficiency(tours, now) };
  if (!list.length) return { ...base, level: 'none', hint: 'Sobald Ausdauereinheiten von Coros da sind, entsteht hier dein Status.' };
  const loads = {}, key = (t) => new Date(t).setHours(12, 0, 0, 0);
  for (const x of list) loads[key(x.end)] = (loads[key(x.end)] ?? 0) + (loadOf(x).value ?? 0);
  let fitness = 0, fatigue = 0; const course = [];
  for (const d = new Date(key(Math.min(...list.map((x) => x.end)))); d.getTime() <= key(now); d.setDate(d.getDate() + 1)) {
    const v = loads[d.getTime()] ?? 0; fitness += (v - fitness) * (1 - Math.exp(-1 / 42)); fatigue += (v - fatigue) * (1 - Math.exp(-1 / 7)); course.push({ at: d.getTime(), fitness, fatigue });
  }
  const before = course.at(-29), change = course.length >= 56 ? percent(fitness, before.fitness) : null, week = sumBetween(entries({ activities: list, workouts: [], rides: [] }), now - 7 * DAY, now + 1).endurance;
  const level = change === null ? 'stable' : change >= 10 ? 'building' : change <= -15 ? 'fading' : 'stable';
  const hint = change === null ? 'Für einen Trend braucht die App acht Wochen Verlauf.' : { building: 'Deine Ausdauerbasis wächst.', fading: 'Deine Ausdauerbasis geht zurück. Das ist in Ordnung, wenn Kraft Vorrang hat.', stable: 'Deine Ausdauerbasis ist gleichmäßig.' }[level];
  return { ...base, level, hint, fitness, fatigue, change, week, course: course.slice(-84) };
}

export function overallStatus(strength, endurance, load) {
  if (strength.level === 'none' && endurance.level === 'none') return { level: 'none', text: 'Noch keine Trainingsdaten' };
  const level = load.level === 'warn' ? 'much' : strength.level !== 'none' ? strength.level : endurance.level;
  const word = (s) => LEVELS[s.level].replace(/^./, (c) => c.toLowerCase());
  return { level, text: load.level === 'warn' ? 'Gesamtbelastung deutlich über deinem üblichen Maß' : `Kraft ${word(strength)}, Ausdauer ${word(endurance)}` };
}
