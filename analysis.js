// Führt alle Rechenmodelle zusammen. Kennt weder Speicher noch Oberfläche.
import { mergeSources } from './activities.js';
import { evaluate, muscularScore, recentDays, dayKey } from './model.js';
import { readiness, levelOf } from './readiness.js';
import { entries, loadState, weeks, trend } from './load.js';
import { strengthStatus, enduranceStatus, overallStatus } from './status.js';
import { coach, noAdvice } from './coach.js';

const MUSCULAR = 0.6; // Kraft hat Vorrang, deshalb zählen die Muskeln mehr als die allgemeine Erholung

export function analyse({ data, activities, tours, ftp = null, lastSync = null }, now) {
  const source = mergeSources(data, activities.list), list = entries(source), past = list.filter((e) => e.at <= now), trained = past.length > 0 || data.soreness.length > 0;
  const state = evaluate(source, now), muscular = muscularScore(state.muscles);
  const general = readiness(data.days, now, loadState(list, now).total.index), load = loadState(list, now, general.score);
  const known = [trained && [muscular.percent, MUSCULAR], general.score !== null && [general.score, 1 - MUSCULAR]].filter(Boolean), weight = known.reduce((n, [, w]) => n + w, 0);
  const score = trained ? known.reduce((n, [v, w]) => n + v * w, 0) / weight : null;
  const strength = strengthStatus(source, load, state.muscles, now), endurance = enduranceStatus(source.activities, tours, now, ftp);
  const trainedToday = past.some((e) => e.kind === 'strength' && dayKey(e.at) === dayKey(now));
  return {
    now, source, list, ...state, muscular, trained, general, load, strength, endurance, overall: overallStatus(strength, endurance, load),
    ready: { score, level: levelOf(score), partial: trained && general.score === null },
    coach: trained ? coach({ muscles: state.muscles, general, load, now, trainedToday, lastSync }) : noAdvice,
    weeks: (count) => weeks(list, now, count), trend: (days) => trend(list, now, days),
    generalTrend: (count = 28) => recentDays(data.days, now).slice(-count).map((d) => { const t = new Date(`${d.day}T12:00`).getTime(); return { at: t, value: readiness(data.days, t).score }; }),
  };
}
