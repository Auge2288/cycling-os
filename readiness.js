// Allgemeine Erholung von 0 bis 100: heutige Werte gegen deine letzten 28 Tage. 80 heißt „wie üblich“.
// Fehlende Werte werden genannt und nicht ersetzt.
import { baseline, recentDays } from './model.js';

const MIN_DAYS = 14;
const between = (points, x) => {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) { const [x0, y0] = points[i - 1], [x1, y1] = points[i]; if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0); }
  return points.at(-1)[1];
};
// Abweichung in Standardabweichungen, positiv ist günstig.
const fromSpread = (z) => between([[-3, 0], [-2, 25], [-1, 55], [0, 80], [1, 100]], z);
const fromHours = (diff) => between([[-4, 0], [-2, 35], [-1, 60], [0, 80], [1, 100]], diff);
const fromRatio = (index) => between([[60, 100], [100, 80], [130, 60], [160, 35], [200, 10]], index);

const PARTS = [
  { key: 'hrv', name: 'HRV', unit: 'ms', weight: 0.35, spread: 2, good: 1 },
  { key: 'rhr', name: 'Ruhepuls', unit: 'bpm', weight: 0.2, spread: 1, good: -1 },
  { key: 'sleep', name: 'Schlafdauer', unit: 'h', weight: 0.2 },
  { key: 'score', name: 'Schlafwert', unit: 'von 100', weight: 0.1, absolute: true },
  { key: 'stress', name: 'Stress', unit: '', weight: 0.05, spread: 3, good: -1 },
];
export const LEVEL = { good: 'Gut erholt', middle: 'Teilweise erholt', low: 'Wenig erholt', unknown: 'Nicht beurteilbar' };
export const levelOf = (score) => (score === null ? 'unknown' : score >= 70 ? 'good' : score >= 45 ? 'middle' : 'low');

// loadIndex: Gesamtbelastung der letzten 7 Tage, 100 ist deine übliche Woche.
export function readiness(allDays, now, loadIndex = null) {
  const days = recentDays(allDays, now), today = days.at(-1), history = days.slice(0, -1), parts = [], missing = [];
  let known = 0;
  for (const { key, name, unit, weight, spread, good, absolute } of PARTS) {
    const past = history.map((d) => d[key]).filter(Number.isFinite), value = today[key];
    if (key === 'hrv' || key === 'rhr') known = Math.max(known, past.length);
    if (!Number.isFinite(value) || (!absolute && past.length < MIN_DAYS)) { missing.push(name); continue; }
    const base = past.length ? baseline(past, spread ?? 0.5) : null;
    const points = absolute ? value : key === 'sleep' ? fromHours(value - base.mean) : fromSpread((good * (value - base.mean)) / base.sd);
    parts.push({ key, name, unit, value, base: base && base.mean, points, weight });
  }
  const failed = (reason) => ({ score: null, level: 'unknown', parts, missing, reason });
  if (known < MIN_DAYS) return failed(`Für dein persönliches Normal braucht die App 14 Tage mit HRV oder Ruhepuls, bisher sind es ${known}.`);
  if (!parts.some((p) => p.key === 'hrv' || p.key === 'rhr')) return failed('Für heute fehlen HRV und Ruhepuls. Synchronisiere deine Uhr mit der Coros-App.');
  if (loadIndex !== null) parts.push({ key: 'load', name: 'Belastung, letzte 7 Tage', unit: '%', value: Math.round(loadIndex), base: 100, points: fromRatio(loadIndex), weight: 0.1 });
  const total = parts.reduce((n, p) => n + p.weight, 0), score = parts.reduce((n, p) => n + p.points * p.weight, 0) / total;
  return { score, level: levelOf(score), parts, missing, reason: '' };
}
