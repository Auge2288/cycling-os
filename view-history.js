import * as model from './model.js';
import { recoveryChart, lineChart, weekBars } from './charts.js';
import { card, rad, h, number, shortDate, dayName, STATUS, groupBy } from './dom.js';
import { renderStage, statusView, thumb } from './stage.js';

// Auswahl bleibt beim Wechsel der Ansicht erhalten.
const KRAFT = [545, 84, 428, 367];
const chosen = { muscle: null, exercise: null, week: 0 };

export function render(root, ctx) {
  root.replaceChildren(recovery(ctx), strength(ctx), weekly(ctx), vital(ctx, 'hrv', 'HRV', 'ms', 2, [545, 465, 428, 288]), vital(ctx, 'rhr', 'Ruhepuls', 'bpm', 1, [545, 767, 428, 288]),
    rad('wave', [988, 624, 427, 431]));
}

const picker = (label, options, value, onChange) => h('select', { 'aria-label': label, onchange: (e) => onChange(e.target.value) },
  options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));

// Figur und Kurve zeigen denselben Zeitpunkt; der Regler führt durch 7 Tage Rückblick und 3 Tage Prognose.
function recovery({ data }) {
  const now = Date.now(), { recovery: course, muscles } = model.evaluate(data, now), ids = Object.keys(model.MUSCLES);
  chosen.muscle ??= model.weakestMuscle(muscles);
  let hours = 0, show;
  const at = () => now + hours * 3600000;
  const state = (id) => { if (!hours) return muscles[id]; const percent = course.percentAt(id, at()); return { percent, status: model.status(percent), soreness: 0 }; };
  const stage = h('div', { class: 'stage low' }), chart = h('div'), info = h('p', { class: 'muted' }), when = h('span', { class: 'strong when' });
  const title = h('p', { class: 'row' });
  const text = () => {
    const { percent, status, soreness } = state(chosen.muscle), t = at();
    when.textContent = hours === 0 ? 'Jetzt' : `${dayName(t, now)}, ${new Date(t).getHours()} Uhr${hours > 0 ? ', Prognose' : ''}`;
    title.replaceChildren(h('span', { class: 'strong' }, model.MUSCLES[chosen.muscle].name), h('span', { class: `strong ${status}` }, `${model.roundPercent(percent)} %, ${STATUS[status].toLowerCase()}`));
    info.textContent = !hours && soreness >= 2 ? 'Heute zählt auch dein Muskelkater.' : 'Gestrichelt: Prognose ohne weiteres Training.';
    slider.setAttribute('aria-valuetext', when.textContent);
  };
  const draw = () => { show = recoveryChart(chart, (t) => course.percentAt(chosen.muscle, t), now); show(at()); text(); };
  const slider = h('input', { type: 'range', min: -168, max: 72, step: 1, value: 0, 'aria-label': 'Zeitpunkt', oninput: () => {
    hours = Number(slider.value); if (Math.abs(hours) < 3) hours = 0;
    figure.update(); show(at()); text();
  } });
  const figure = renderStage(stage, { view: () => statusView(Object.fromEntries(ids.map((id) => [id, state(id)])))(), selected: chosen.muscle, onSelect: (id) => { chosen.muscle = id; draw(); } });
  draw();
  return card({ title: 'Erholung', icon: 'body', at: [100, 84, 430, 971], head: when }, stage, h('div', { class: 'curve' }, title, chart, slider, info));
}

function strength({ data }) {
  const counts = groupBy(data.workouts.flatMap((w) => w.entries), (e) => e.exerciseId);
  const used = data.exercises.filter((e) => counts[e.id]).sort((a, b) => counts[b.id].length - counts[a.id].length);
  if (!used.length) return card({ title: 'Kraft', icon: 'lift', at: KRAFT }, h('p', { class: 'muted' }, 'Nach deinem ersten Training siehst du hier, wie sich jede Übung entwickelt.'));
  if (!used.some((e) => e.id === chosen.exercise)) chosen.exercise = used[0].id;
  const chart = h('div'), value = h('p', { class: 'value' }), info = h('p', { class: 'muted' }), picture = h('div');
  const draw = () => {
    const exercise = used.find((e) => e.id === chosen.exercise);
    picture.replaceChildren(thumb(exercise.primary, exercise.secondary));
    const { unit, points } = model.strengthSeries(data.workouts, chosen.exercise);
    lineChart(chart, points, { label: `Kraftverlauf über ${points.length} Trainings`, onSelect: (p) => {
      value.replaceChildren(h('span', {}, number(p.value, unit === 'kg' ? 0 : 1)), unit === 'kg' ? ' kg geschätztes Maximum' : ' Wiederholungen');
      info.textContent = `${shortDate(p.at)}: bester Satz ${p.weight ? `${number(p.weight, 2)} kg × ` : ''}${number(p.reps)}${p.weight ? '' : ' Wdh.'}`;
    } });
  };
  draw();
  return card({ title: 'Kraft', icon: 'lift', at: KRAFT },
    picker('Übung', used.map((e) => [e.id, e.name]), chosen.exercise, (v) => { chosen.exercise = v; draw(); }), h('div', { class: 'row' }, value, picture), chart, info);
}

function weekly({ data }) {
  const chart = h('div'), title = h('p', { class: 'strong', 'aria-live': 'polite' });
  const move = (by) => { chosen.week = Math.min(0, chosen.week + by); draw(); };
  const next = h('button', { type: 'button', 'aria-label': 'Nächste Woche', onclick: () => move(1) }, 'Vor');
  const draw = () => {
    const now = Date.now(), start = model.weekStart(now, chosen.week), totals = model.weeklySets(data, start);
    const before = [1, 2, 3, 4].map((n) => model.weeklySets(data, model.weekStart(start, -n)));
    title.textContent = chosen.week === 0 ? 'Diese Woche' : chosen.week === -1 ? 'Letzte Woche' : `Ab ${shortDate(start)}`;
    next.disabled = chosen.week === 0;
    weekBars(chart, Object.entries(model.MUSCLES).map(([id, m]) => ({ name: m.name, ...totals[id], average: before.reduce((sum, w) => sum + w[id].strength + w[id].ride, 0) / 4 })));
  };
  draw();
  return card({ title: 'Sätze pro Woche', icon: 'bars', at: [988, 84, 427, 526] },
    h('div', { class: 'row week' }, h('button', { type: 'button', 'aria-label': 'Vorherige Woche', onclick: () => move(-1) }, 'Zurück'), title, next), chart,
    h('p', { class: 'legend' }, h('span', { class: 'key-strength' }, 'Kraft'), h('span', { class: 'key-ride' }, 'Radfahren, umgerechnet'), h('span', { class: 'key-average' }, 'Schnitt der 4 Wochen davor')));
}

function vital({ data }, key, title, unit, spread, at) {
  const known = model.recentDays(data.days, Date.now()).filter((d) => Number.isFinite(d[key]));
  const section = card({ title, icon: 'heart', at }), body = section.lastChild;
  if (!known.length) { body.append(h('p', { class: 'muted' }, `Trag deinen Wert unter „Heute“ ein, dann entsteht hier der Verlauf.`)); return section; }
  const band = known.length >= 14 ? model.baseline(known.map((d) => d[key]), spread) : null;
  const chart = h('div'), value = h('p', { class: 'value' });
  lineChart(chart, known.map((d) => ({ at: new Date(`${d.day}T12:00`).getTime(), value: d[key] })), { label: `${title} der letzten 28 Tage`, band,
    onSelect: (p) => value.replaceChildren(h('span', {}, number(p.value)), ` ${unit}, ${shortDate(p.at)}`) });
  body.append(value, chart, h('p', { class: 'muted' }, band ? `Fläche: dein Normalbereich, ${Math.round(band.mean - band.sd)} bis ${Math.round(band.mean + band.sd)} ${unit}` : `Normalbereich ab 14 Tagen, bisher ${known.length}`));
  return section;
}
