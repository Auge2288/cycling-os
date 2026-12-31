// Belastung: heute, Woche, zwölf Wochen, Verhältnis zur Erholung und Rahmen für die kommende Woche.
import { KINDS } from './load.js';
import { weekStart } from './model.js';
import { lineChart, targetBar, weekColumns } from './charts.js';
import { KIND_NAME } from './activities.js';
import { card, h, number, shortDate, segmented, dayName } from './dom.js';
import { monthReview, monthCount } from './month.js';
import { board } from './arrange.js';
import { facts } from './view-parts.js';

let kind = 'total', span = 12, back = 0;
const UNIT = { total: ' % deiner üblichen Woche', muscular: ' Sätze', physio: ' Trainingsbelastung', endurance: ' Trainingsbelastung' };
const EXPLAIN = {
  total: 'Verbindet Kraft (60 %) und Ausdauer (40 %). 100 ist deine übliche Woche.', muscular: 'Zählende Sätze aus dem Krafttraining. Sagt am meisten über Muskelaufbau und Ermüdung.',
  physio: 'Trainingsbelastung von Coros für alle Einheiten. Beruht vor allem auf dem Puls und unterschätzt Krafttraining.', endurance: 'Trainingsbelastung von Coros für Rad, Gehen und andere Ausdauer.',
};

export function render(root, ctx) {
  const a = ctx.analysis();
  board(root, ctx, 'load', 'rows', [['week', week(a)], ['columns', columns(a, ctx)], ['next', next(a)], ['balance', balance(a)], ['sessions', sessions(a)], ['month', month(a, ctx)]]);
}

const minus = (v, digits = 0) => { const n = Number(v.toFixed(digits)); return n === 0 ? '±0' : `${n > 0 ? '+' : '−'}${number(Math.abs(n), digits)}`; };
const hours = (secs) => { const m = Math.round(secs / 60); return `${number(Math.floor(m / 60))}:${String(m % 60).padStart(2, '0')}`; };
const whole = (unit = '') => [(v) => `${number(v, 0)}${unit}`, (v) => minus(v)], tenth = (unit) => [(v) => `${number(v, 1)}${unit}`, (v) => minus(v, 1)];
const REVIEW = [
  ['Kraft', [['Einheiten', 'strength', ...whole()], ['Zählende Sätze', 'sets', ...whole()]]],
  ['Rad', [['Touren', 'rides', ...whole()], ['Strecke', 'km', ...whole(' km')], ['Fahrzeit', 'moving', (v) => `${hours(v)} h`, (v) => (Math.abs(v) < 30 ? '±0' : `${v > 0 ? '+' : '−'}${hours(Math.abs(v))}`)], ['Höhenmeter', 'climb', ...whole(' m')]]],
  ['Gesamt', [['Trainingsbelastung', 'load', ...whole()]]],
  ['Erholung im Schnitt', [['Schlaf', 'sleep', ...tenth(' h')], ['HRV', 'hrv', ...whole(' ms')], ['Ruhepuls', 'rhr', ...whole(' bpm')]]],
  ['Körper', [['Gewicht', 'kg', ...tenth(' kg')]]],
];
function month(a, ctx) {
  const tours = ctx.rides(), data = { list: a.list.filter((e) => e.at <= a.now), tours, days: ctx.joined().data.days, weights: ctx.data.weights ?? [] }, count = monthCount(data.list, tours, a.now);
  const box = card({ title: 'Monatsrückblick', icon: 'calendar', at: [1030, 549, 385, 506] }), body = box.lastChild;
  const draw = () => {
    back = Math.min(back, count - 1);
    const r = monthReview(data, a.now, back), name = (t, long) => new Date(t).toLocaleDateString('de-DE', { month: 'long', ...(long && { year: 'numeric' }) });
    const step = (move, text, sign) => h('button', { type: 'button', 'aria-label': text, disabled: back + move < 0 || back + move >= count, onclick: () => { back += move; draw(); (body.querySelector(`[aria-label="${text}"]:not(:disabled)`) ?? body.querySelector('.flip button:not(:disabled)'))?.focus({ preventScroll: true }); } }, sign);
    const records = ctx.records().filter((x) => x.at >= r.from && x.at < r.to);
    body.replaceChildren(h('div', { class: 'flip' }, step(1, 'Voriger Monat', '‹'), h('p', { class: 'strong', role: 'status' }, name(r.from, true)), step(-1, 'Nächster Monat', '›')),
      h('p', { class: 'muted small' }, r.current ? `1. bis ${r.lastDay}. ${name(r.from)} gegen 1. bis ${r.beforeLastDay}. ${name(r.prior)}` : `Ganzer Monat gegen ${name(r.prior, true)}`),
      h('table', { class: 'review' }, REVIEW.map(([title, rows]) => h('tbody', {}, h('tr', {}, h('th', { colspan: 3, scope: 'colgroup' }, title)), rows.map(([label, key, show, diff]) => {
        const v = r.now[key], old = r.before[key];
        return h('tr', {}, h('td', {}, label), h('td', { class: 'strong' }, v === null ? '–' : show(v)), h('td', { class: 'muted' }, v === null || old === null ? '–' : diff(v - old)));
      })))),
      h('p', { class: 'label strong' }, 'Rekorde aus diesem Monat'), records.length ? facts(records.map((x) => [x.name, x.text])) : h('p', { class: 'muted small' }, 'Keine, die heute noch gelten.'),
      h('p', { class: 'muted small' }, 'Ein Strich heißt: zu wenig Daten für diesen Zeitraum.'));
  };
  draw();
  return box;
}

function week({ load: l }) {
  const rows = Object.entries(KINDS).map(([k, name]) => {
    const p = l[k], box = h('div'), value = k === 'total' ? p.index : p.week;
    if (p.range && value !== null) targetBar(box, Math.round(value), p.range, { label: `${name}: ${Math.round(value)}, empfohlen ${p.range.join(' bis ')}` });
    return h('div', { class: 'kind' }, h('p', { class: 'row' }, h('span', { class: 'strong' }, name), h('span', {}, value === null ? 'noch kein Vergleich' : `${number(value, 0)}${k === 'total' ? ' %' : k === 'muscular' ? ' Sätze' : ''}`)), box);
  });
  const t = l.today;
  return card({ title: 'Letzte 7 Tage', icon: 'bars', at: [100, 84, 430, 450] }, h('p', { class: 'muted small' }, `Heute: ${number(t.muscular, 0)} Sätze, Trainingsbelastung ${number(t.physio, 0)}. Heller Rahmen: empfohlener Bereich.`), ...rows,
    (l.missing > 0 || l.estimated > 0) && h('p', { class: 'notice' }, [l.missing > 0 && `${l.missing} ${l.missing === 1 ? 'Einheit' : 'Einheiten'} ohne Belastungswert`, l.estimated > 0 && `${l.estimated} aus dem Puls geschätzt`].filter(Boolean).join(', ') + '.'));
}

function columns(a, ctx) {
  const chart = h('div'), value = h('p', { class: 'value' }), info = h('p', { class: 'muted small' });
  const draw = () => {
    const all = a.weeks(span), key = kind, range = key === 'total' ? a.load.total.range : a.load[key].range;
    weekColumns(chart, all.map((w) => ({ start: w.start, current: w.current, value: w[key], sessions: w.sessions })), { label: `${KINDS[key]} je Woche`, band: a.load.total.index === null ? null : range, wide: ctx.wide(),
      onSelect: (w) => { value.replaceChildren(h('span', {}, w.value === null ? '–' : number(w.value, 0)), w.value === null ? ' noch kein Vergleich möglich' : UNIT[key]); info.textContent = `${w.current ? 'Laufende Woche' : `Woche ab ${shortDate(w.start)}`}, ${w.sessions} ${w.sessions === 1 ? 'Krafttraining' : 'Krafttrainings'}. ${EXPLAIN[key]}`; } });
  };
  draw();
  return card({ title: 'Verlauf nach Wochen', icon: 'chart', at: [545, 84, 870, 450] }, h('div', { class: 'choices' }, segmented('Belastungsart', Object.entries(KINDS), kind, (k) => { kind = k; draw(); }), segmented('Zeitraum', [[4, '4 Wochen'], [8, '8'], [12, '12']], span, (n) => { span = n; draw(); })), value, chart, info);
}

function next({ load: l, general, strength }) {
  const parts = [], range = l.muscular.range;
  if (l.level === 'unknown') parts.push(h('p', {}, `Ein Rahmen braucht drei volle Wochen Verlauf, bisher sind es ${l.weeksKnown}.`));
  else {
    const text = { warn: 'Die Belastung ist sprunghaft gestiegen. Plane eine leichtere Woche nahe der unteren Grenze.', high: 'Du liegst über deinem üblichen Maß. Bleib nächste Woche in der unteren Hälfte des Rahmens.', in: 'Du liegst im empfohlenen Bereich. Eine kleine Steigerung ist möglich, wenn die Erholung gut bleibt.', low: 'Du liegst unter deinem üblichen Maß. Steigere schrittweise zurück in den Rahmen.' }[l.level];
    parts.push(h('p', {}, text), facts([range && ['Krafttraining', `${range.join(' bis ')} Sätze`], l.endurance.range && ['Ausdauer', `Belastung ${l.endurance.range.join(' bis ')}`], strength.perWeek && ['Übliche Krafttrainings', `${number(strength.perWeek)} pro Woche`]]));
    if (general.score !== null && general.score < 60) parts.push(h('p', { class: 'notice' }, 'Der Rahmen ist gesenkt, weil deine allgemeine Erholung heute niedrig ist.'));
  }
  return card({ title: 'Kommende Woche', icon: 'clock', at: [100, 549, 295, 506] }, ...parts, h('p', { class: 'muted small' }, 'Der Bereich von 80 bis 130 % und die Warnung ab 150 % sind verbreitete Richtwerte. Wie gut sie vor Überlastung schützen, ist wissenschaftlich umstritten.'));
}

function balance(a) {
  const points = a.trend(56).filter((p) => p.value !== null).map((p) => ({ at: p.day, value: p.value })), box = card({ title: 'Belastung und Erholung', icon: 'heart', at: [410, 549, 295, 506] }), body = box.lastChild;
  const { index } = a.load.total, { score } = a.ready;
  if (index !== null && score !== null) {
    const text = index > 120 && score < 60 ? ['Belastung überwiegt', 'red'] : index < 80 && score >= 70 ? ['Reserve vorhanden', 'green'] : score < 45 ? ['Erholung zuerst', 'yellow'] : ['Im Gleichgewicht', 'green'];
    body.append(h('p', { class: `strong big ${text[1]}` }, text[0]), h('p', { class: 'muted' }, `Belastung ${Math.round(index)} % deiner üblichen Woche bei ${Math.round(score)} von 100 Trainingsbereitschaft.`));
  }
  if (points.length < 2) { body.append(h('p', { class: 'muted' }, 'Der Verlauf entsteht nach drei vollen Wochen.')); return box; }
  const chart = h('div'), value = h('p', { class: 'muted' });
  lineChart(chart, points, { label: 'Gesamtbelastung der letzten 8 Wochen', band: { mean: 105, sd: 25 }, onSelect: (p) => { value.textContent = `${shortDate(p.at)}: ${Math.round(p.value)} %. Fläche: 80 bis 130 %.`; } });
  body.append(chart, value);
  return box;
}

function sessions(a) {
  const list = a.list.filter((e) => e.at <= a.now && e.at >= weekStart(a.now, -1)).reverse().slice(0, 20);
  return card({ title: 'Letzte Einheiten', icon: 'list', at: [720, 549, 295, 506] }, !list.length && h('p', { class: 'muted' }, 'Keine Einheit in den letzten zwei Wochen.'),
    h('ul', { class: 'list' }, list.map((e) => h('li', { class: 'session' }, h('span', {}, h('span', { class: 'strong' }, KIND_NAME[e.kind]), h('span', { class: 'muted capital' }, dayName(e.at, a.now))),
      h('span', { class: 'right' }, e.kind === 'strength' ? `${number(e.muscular, 0)} Sätze` : '', h('span', { class: 'muted' }, e.state === 'missing' ? 'ohne Belastungswert' : `Belastung ${number(e.physio, 0)}${e.state === 'estimated' ? ', geschätzt' : ''}`))))));
}
