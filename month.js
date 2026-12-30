// Monatsrückblick: Summen und Schnitte eines Monats gegen den davor. Kennt weder Speicher noch Oberfläche.
import { sumBetween } from './load.js';
import { dayKey } from './model.js';

const ENOUGH = 7; // so viele Tageswerte braucht ein Schnitt mindestens
const monthStart = (t, move = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth() + move, 1).getTime(); };
const lastDayBefore = (end) => { const d = new Date(end); d.setDate(d.getDate() - 1); return d.getDate(); };

// Null heißt: vor den ersten Daten dieser Art oder zu wenig Werte. Eine echte Pause ist 0.
function measure({ list, tours, days, weights }, from, to) {
  const known = (own) => own.length > 0 && Math.min(...own.map((x) => x.at)) < to, within = (x) => x.at >= from && x.at < to;
  const total = sumBetween(list, from, to), lifts = known(list.filter((e) => e.kind === 'strength')), own = tours.filter(within), rides = known(tours);
  const add = (get) => { const values = own.map(get).filter(Number.isFinite); return !rides || (own.length && !values.length) ? null : values.reduce((n, v) => n + v, 0); };
  const first = dayKey(from), end = dayKey(to), mean = (key) => { const values = days.filter((d) => d.day >= first && d.day < end).map((d) => d[key]).filter(Number.isFinite); return values.length >= ENOUGH ? values.reduce((n, v) => n + v, 0) / values.length : null; };
  return {
    strength: lifts ? total.sessions : null, sets: lifts ? total.muscular : null, load: known(list) ? total.physio : null,
    rides: rides ? own.length : null, km: add((t) => t.km), moving: add((t) => t.moving ?? t.total), climb: add((t) => t.climb),
    sleep: mean('sleep'), hrv: mean('hrv'), rhr: mean('rhr'), kg: weights.filter((w) => w.day < end).at(-1)?.kg ?? null,
  };
}

// back: 0 ist der laufende Monat. Er wird nur mit denselben Tagen des Vormonats verglichen.
export function monthReview(data, now, back = 0) {
  const from = monthStart(now, -back), prior = monthStart(now, -back - 1), current = back === 0, d = new Date(now);
  const to = current ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() : monthStart(now, 1 - back);
  const p = new Date(prior), priorTo = current ? Math.min(from, new Date(p.getFullYear(), p.getMonth(), d.getDate() + 1).getTime()) : from;
  return { from, to, prior, current, lastDay: lastDayBefore(to), beforeLastDay: lastDayBefore(priorTo), now: measure(data, from, to), before: measure(data, prior, priorTo) };
}

// So viele Monate gibt es seit den ersten Daten, den laufenden mitgezählt.
export function monthCount(list, tours, now) {
  const first = new Date(Math.min(now, ...[...list, ...tours].map((x) => x.at))), d = new Date(now);
  return (d.getFullYear() - first.getFullYear()) * 12 + d.getMonth() - first.getMonth() + 1;
}
