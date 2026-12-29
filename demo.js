// Beispieldaten für die Vorschau (?demo). Sie werden nie gespeichert.
import { emptyData } from './store.js';
import { dayKey } from './model.js';

export function demoData(now) {
  const at = (days, hour) => { const d = new Date(now); d.setDate(d.getDate() - days); d.setHours(hour, 0, 0, 0); return d.getTime(); };
  const data = emptyData();
  const entry = (exerciseId, sets, weight, reps, rir) =>
    ({ exerciseId, rir, sets: Array.from({ length: sets }, () => ({ weight, reps })) });
  for (let week = 7; week >= 0; week--) {
    const plus = (7 - week) * 2.5, wave = week % 3 === 1 ? -2.5 : 0;
    for (const day of [6, 3, 1]) {
      const entries = day === 1
        ? [entry('romanian-deadlift', 4, 72.5 + plus + wave, 8, 1), entry('chest-press', 2, 50 + plus, 8, 2), entry('cable-knee-raise', 2, 15, 12, 2)]
        : [entry('zercher-squat', 4, 52.5 + plus + wave, 6, 2), entry('cable-row', 4, 47.5 + plus, 8, 2), entry('chest-press', 4, 47.5 + plus + wave, 8, 2), entry('pull-up', 3, 0, 6 + Math.floor((7 - week) / 3), 1), entry('cable-knee-raise', 3, 15, 12, 2)];
      data.workouts.push({ id: `w${week}-${day}`, at: at(week * 7 + day, 18), entries });
    }
    data.rides.push({ id: `r${week}`, at: at(week * 7 + 4, 10), minutes: 60 + (week % 3) * 30, intensity: 'medium' });
  }
  for (let i = 28; i >= 0; i--) {
    data.days.push({ day: dayKey(at(i, 7)), hrv: Math.round(62 + 5 * Math.sin(i * 1.7) + 2 * Math.cos(i)), rhr: Math.round(48 + 2 * Math.cos(i * 1.3)),
      sleep: i === 0 ? 6.5 : Math.round((7.5 + 0.5 * Math.sin(i * 2.1)) * 10) / 10, feel: i === 0 ? 'bad' : i % 4 === 0 ? 'good' : 'ok' });
  }
  return data;
}
