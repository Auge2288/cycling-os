// Beispieldaten für die Vorschau (?demo). Sie werden nie gespeichert.
import { emptyData } from './store.js';
import { dayKey } from './model.js';

const at = (now, days, hour) => { const d = new Date(now); d.setDate(d.getDate() - days); d.setHours(hour, 0, 0, 0); return d.getTime(); };

export function demoData(now) {
  const data = emptyData();
  for (let i = 60; i >= 0; i--) data.days.push({ day: dayKey(at(now, i, 7)), hrv: Math.round(62 + 5 * Math.sin(i * 1.7) + 2 * Math.cos(i)), rhr: Math.round(48 + 2 * Math.cos(i * 1.3)),
    sleep: i === 0 ? 6.9 : Math.round((7.5 + 0.5 * Math.sin(i * 2.1)) * 10) / 10, score: Math.round(80 + 8 * Math.sin(i * 1.1)), stress: Math.round(27 + 4 * Math.cos(i * 0.9)) });
  data.weights = [[60, 78.6], [38, 77.9], [12, 78.2]].map(([days, kg]) => ({ day: dayKey(at(now, days, 7)), kg }));
  return data;
}

// Zwölf Wochen mit zwei bis drei Krafttrainings, zwei Fahrten und einem Spaziergang.
export function demoActivities(now) {
  const list = [], sets = (name, n, kg, reps) => Array.from({ length: n }, () => ({ name, reps, ...(kg ? { kg } : {}), secs: 42, rest: 90 }));
  const add = (days, hour, minutes, type, more) => { const start = at(now, days, hour); if (start + minutes * 60000 < now) list.push({ id: `demo-${list.length}`, at: start, end: start + minutes * 60000, type, minutes, ...more }); };
  for (let week = 12; week >= 0; week--) {
    const plus = (12 - week) * 1.25;
    add(week * 7 + 6, 18, 58, 402, { hr: 112, load: 24, sets: [...sets('Legs/Hips', 8, 40, 10), ...sets('Seated Cable Row', 4, 45 + plus, 10), ...sets('Bench Press', 4, 50 + plus, 8)] });
    add(week * 7 + 2, 18, 52, 402, { hr: 108, load: 21, sets: [...sets('Romanian Deadlift', 4, 70 + plus, 8), ...sets('Legs/Hips', 4, 30, 12), ...sets('Pull-ups', 3, 0, 7), ...sets('Chest', 4, 20, 10), ...sets('Core', 3, 0, 12)] });
    if (week % 3 !== 1) add(week * 7 + 4, 18, 35, 402, { hr: 104, load: 14, sets: [...sets('Shoulders', 4, 12, 12), ...sets('Back', 4, 40, 10), ...sets('Leg Extensions', 3, 45, 12)] });
    add(week * 7 + 5, 9, 70, 200, { km: 28, hr: 136, load: 70 }); add(week * 7 + 1, 17, 35, 200, { km: 13, hr: 128, load: 30 }); add(week * 7 + 3, 12, 40, 900, { km: 3.4, hr: 98, load: 14 });
  }
  return { list: list.sort((a, b) => a.at - b.at), done: {}, complete: true };
}
