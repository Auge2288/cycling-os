// Bestwerte je Übung und ein Vorschlag fürs nächste Mal. Nur Übungen mit Namen und Gewicht, Regeln in docs/modell.md.
import { countSets, kindOf } from './activities.js';
import { sharesOf, setName } from './muscle-map.js';
import { oneRepMax, RESERVE } from './model.js';

const DAY = 86400000;
const TOP = 12, LOW = 6; // Wiederholungen: ab TOP steigt das Gewicht, darunter soll das neue mindestens LOW erlauben
const PAUSE = 21, GONE = 56; // Tage ohne diese Übung: leichter einsteigen, danach kein Vorschlag mehr
const MAIN = 0.5; // ab dieser Beteiligung muss ein Muskel erholt sein
const stepOf = (kg) => (kg < 10 ? 1 : 2.5);
const maxOf = (r) => oneRepMax({ weight: r.kg, reps: r.reps + RESERVE });

function nextTime({ rows, at }, now) {
  const kg = Math.max(...rows.map((r) => r.kg)), work = rows.filter((r) => r.kg === kg), reps = Math.min(...work.map((r) => r.reps)), sets = work.length, step = stepOf(kg), days = (now - at) / DAY;
  if (days > GONE) return null;
  if (days > PAUSE) return { kind: 'return', sets, reps: Math.min(reps, TOP), kg: Math.max(Math.min(kg, step), Math.floor((kg * 0.9) / step) * step) };
  // Wie viele Wiederholungen das nächste Gewicht bei gleicher Reserve erlaubt.
  const heavier = kg + step, possible = Math.floor(30 * (maxOf({ kg, reps }) / heavier - 1) - RESERVE);
  return reps >= TOP && possible >= LOW ? { kind: 'weight', sets, reps: Math.min(possible, TOP), kg: heavier } : { kind: 'reps', sets, reps: reps + 1, kg };
}

export function progress(activities, muscles, now) {
  const found = new Map();
  for (const x of activities.filter((a) => kindOf(a.type) === 'strength' && a.end <= now).sort((a, b) => a.end - b.end)) for (const row of countSets(x.sets)) {
    if (!row.kg || !row.reps || row.guessed || sharesOf(row.name).kind !== 'exercise') continue;
    const days = found.get(row.name) ?? found.set(row.name, []).get(row.name);
    if (days.at(-1)?.at !== x.end) days.push({ at: x.end, rows: [] });
    days.at(-1).rows.push(row);
  }
  return [...found].map(([id, days]) => {
    let heaviest = null, best = null;
    for (const { at, rows } of days) for (const { kg, reps } of rows) {
      if (!heaviest || kg > heaviest.kg || (kg === heaviest.kg && reps > heaviest.reps)) heaviest = { kg, reps, at };
      const value = maxOf({ kg, reps });
      if (reps <= 15 && (!best || value > best.value)) best = { value, weight: kg, reps, at };
    }
    const last = days.at(-1), main = Object.entries(sharesOf(id).shares).filter(([, v]) => v[1] >= MAIN).map(([m]) => m);
    return { id, name: setName(id), last, heaviest, best, main, record: days.length > 1 && [heaviest, best].some((b) => b?.at === last.at), readyAt: Math.max(...main.map((m) => muscles[m].greenAt)), next: nextTime(last, now) };
  }).sort((a, b) => b.last.at - a.last.at);
}
// Letztes Krafttraining, in dem überhaupt eine Übung mit Namen stand.
export const lastNamed = (activities, now) => activities.filter((x) => kindOf(x.type) === 'strength' && x.end <= now && countSets(x.sets).some((r) => sharesOf(r.name).kind === 'exercise')).reduce((t, x) => Math.max(t, x.end), 0) || null;
