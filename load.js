// Belastung in vier Sichten. Muskulär zählt Sätze, physiologisch und Ausdauer nutzen die Trainingsbelastung von Coros.
// Verglichen wird immer mit der eigenen üblichen Woche (100). Deshalb werden Kraft und Rad nie über Minuten gleichgesetzt.
import { kindOf, loadOf, rowsOf } from './activities.js';
import { weekStart } from './model.js';

export const SHARE = { muscular: 0.6, endurance: 0.4 };
export const KINDS = { total: 'Gesamt', muscular: 'Muskulär', physio: 'Physiologisch', endurance: 'Ausdauer' };
const HIGH = 130, LOW = 80, WARN = 150;
const MIN_BASE = { muscular: 3, physio: 15, endurance: 15 }; // darunter wäre jeder Vergleich zufällig
const RIDE_LOAD = { easy: 40, medium: 65, hard: 110 }; // je Stunde, nur für frühere Handeinträge
const KEYS = ['muscular', 'physio', 'endurance'];
const shift = (t, days) => { const d = new Date(t); d.setDate(d.getDate() + days); return d.getTime(); };
const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);

export function entries({ activities, workouts, rides }) {
  return [
    ...activities.map((x) => {
      const kind = kindOf(x.type), { value, measured } = loadOf(x), strength = kind === 'strength';
      return { id: x.id, at: x.end, kind, muscular: strength ? rowsOf(x).reduce((n, r) => n + r.count, 0) : 0, physio: value ?? 0, endurance: strength ? 0 : value ?? 0, state: value === null ? 'missing' : measured ? 'measured' : 'estimated' };
    }),
    ...workouts.map((w) => ({ id: w.id, at: w.at, kind: 'strength', muscular: w.entries.reduce((n, e) => n + e.sets.length, 0), physio: 0, endurance: 0, state: 'missing' })),
    ...rides.map((r) => { const value = (r.minutes / 60) * RIDE_LOAD[r.intensity]; return { id: r.id, at: r.at, kind: 'ride', muscular: 0, physio: value, endurance: value, state: 'estimated' }; }),
  ].sort((a, b) => a.at - b.at);
}

export const sumBetween = (list, from, to) => {
  const out = { muscular: 0, physio: 0, endurance: 0, sessions: 0 };
  for (const e of list) if (e.at >= from && e.at < to) { for (const k of KEYS) out[k] += e[k]; if (e.kind === 'strength') out.sessions++; }
  return out;
};

// Übliche Woche: Mittel der vier Wochen davor. Nach einer Pause höchstens so weit gesenkt, dass 75 % des 12-Wochen-Mittels bleiben: Zurück auf ein gewohntes Niveau ist weniger riskant als ein neues.
function usual(list, end) {
  const first = list[0]?.at ?? end, known = Math.min(12, Math.floor((shift(end, -7) - first) / (7 * 86400000) + 0.2));
  if (known < 3) return { known: Math.max(0, known), base: null };
  const mean = (weeks) => { const sums = sumBetween(list, shift(end, -7 * (weeks + 1)), shift(end, -7)); return Object.fromEntries(KEYS.map((k) => [k, sums[k] / weeks])); };
  const near = mean(Math.min(4, known)), far = mean(known);
  return { known, base: Object.fromEntries(KEYS.map((k) => [k, Math.max(near[k], 0.75 * far[k])])) };
}

function compare(list, end) {
  const week = sumBetween(list, shift(end, -7), end), { known, base } = usual(list, end);
  const index = Object.fromEntries(KEYS.map((k) => [k, base && base[k] >= MIN_BASE[k] ? (100 * week[k]) / base[k] : null]));
  const used = Object.keys(SHARE).filter((k) => index[k] !== null), weight = used.reduce((n, k) => n + SHARE[k], 0);
  return { week, known, base, index: { ...index, total: used.length ? used.reduce((n, k) => n + index[k] * SHARE[k], 0) / weight : null } };
}

// score: allgemeine Erholung. Schlechte Erholung senkt den empfohlenen Bereich.
export function loadState(all, now, score = null) {
  const list = all.filter((e) => e.at <= now), end = shift(midnight(now), 1), { week, known, base, index } = compare(list, end);
  const [low, high] = score !== null && score < 45 ? [60, 100] : score !== null && score < 60 ? [75, 115] : [LOW, HIGH];
  const part = (k) => ({ week: week[k], base: base?.[k] ?? null, index: index[k], range: index[k] === null ? null : [Math.round((base[k] * low) / 100), Math.round((base[k] * high) / 100)] });
  const { total } = index;
  const level = total === null ? 'unknown' : total >= WARN ? 'warn' : total > high ? 'high' : total < low ? 'low' : 'in';
  const today = sumBetween(list, midnight(now), end);
  const recent = list.filter((e) => e.at >= shift(end, -7));
  return {
    muscular: part('muscular'), physio: part('physio'), endurance: part('endurance'), total: { index: total, range: [low, high] }, level, today, sessions: week.sessions, weeksKnown: known,
    missing: recent.filter((e) => e.state === 'missing').length, estimated: recent.filter((e) => e.state === 'estimated').length,
  };
}

// Kalenderwochen, die laufende zuletzt.
export function weeks(list, now, count = 12) {
  return Array.from({ length: count }, (_, i) => {
    const start = weekStart(now, i - count + 1), end = weekStart(now, i - count + 2), { week, index } = compare(list, end);
    return { start, current: i === count - 1, ...week, total: index.total };
  });
}

// Gesamtbelastung der jeweils letzten 7 Tage, Tag für Tag.
export function trend(list, now, days = 56) {
  const today = midnight(now);
  return Array.from({ length: days }, (_, i) => { const day = shift(today, i - days + 1), { index } = compare(list, shift(day, 1)); return { day, value: index.total }; });
}
