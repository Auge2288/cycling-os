// Kraft: Status, alle Einheiten mit ihren Sätzen, Häufigkeit und Kraftwerte erkannter Übungen.
import { kindOf, rowsOf, loadOf } from './activities.js';
import { sharesOf, setName } from './muscle-map.js';
import { LEVELS } from './status.js';
import { lineChart, weekColumns } from './charts.js';
import { card, h, number, shortDate, dayName } from './dom.js';
import { facts, change, TONE } from './view-parts.js';

let lift = null;

export function render(root, ctx) { const a = ctx.analysis(); root.replaceChildren(overview(a), log(a), values(a), frequency(a), areas(a)); }

function overview(a) {
  const { strength: s, overall } = a;
  return card({ title: 'Kraftstatus', icon: 'lift', at: [100, 84, 430, 480], head: h('span', { class: `strong ${TONE[s.level]}` }, LEVELS[s.level]) }, h('p', { class: 'big' }, s.hint),
    s.level !== 'none' && facts([['Trainings pro Woche', number(s.perWeek)], ['Sätze gegenüber den 4 Wochen davor', change(s.change)], ['Wochen mit Training', `${s.active} von 8`], ['Letztes Krafttraining', dayName(a.now - s.idle * 86400000, a.now)],
      ['Erholte Muskelgruppen', `${s.recovered} von 11`], ['Kraftentwicklung', s.intensity === null ? 'nicht beurteilbar' : change(s.intensity)], ['Gesamtstatus', overall.text]]),
    s.known != null && h('p', { class: 'muted small' }, `${Math.round(s.known * 100)} % deiner Sätze der letzten 8 Wochen tragen in Coros einen Übungsnamen. Nur für sie lässt sich die Kraftentwicklung berechnen.`));
}

function log(a) {
  const list = a.source.activities.filter((x) => kindOf(x.type) === 'strength' && x.end <= a.now).reverse();
  const item = (x) => {
    const rows = rowsOf(x), groups = new Map(), load = loadOf(x);
    for (const r of rows) (groups.get(r.name) ?? groups.set(r.name, []).get(r.name)).push(r);
    const count = rows.reduce((n, r) => n + r.count, 0), guessed = rows.some((r) => r.guessed);
    return h('li', {}, h('details', {}, h('summary', {}, h('span', {}, h('span', { class: 'strong capital' }, dayName(x.end, a.now)), h('span', { class: 'muted' }, `${x.minutes} min${x.hr ? `, Puls ${x.hr}` : ''}${load.measured ? `, Belastung ${load.value}` : ''}`)), h('span', { class: 'right strong' }, `${count} Sätze`, guessed && h('span', { class: 'muted' }, 'teils geschätzt'))),
      ...[...groups].map(([name, sets]) => h('div', { class: 'sets' }, h('p', {}, h('span', { class: 'strong' }, setName(name)), sharesOf(name).kind !== 'exercise' && h('span', { class: 'muted small' }, name ? ' nur Bereich bekannt' : ' Muskeln unbekannt')),
        h('p', { class: 'muted' }, sets.map((s) => (s.guessed ? `etwa ${s.count} Sätze nach Dauer` : `${s.reps ?? '?'}${s.kg ? ` × ${number(s.kg)} kg` : ' Wdh.'}${s.sides === 2 ? ' je Seite' : ''}`)).join(' · ')))), x.open && h('p', { class: 'notice' }, 'Die Satzliste fehlt noch, der nächste Abruf versucht es erneut.')));
  };
  return card({ title: 'Einheiten von Coros', icon: 'watch', at: [545, 84, 428, 971], head: list.length ? `${list.length}` && h('span', {}, `${list.length} insgesamt`) : null }, list.length ? h('ul', { class: 'list log' }, list.slice(0, 60).map(item)) : h('p', { class: 'muted' }, 'Noch kein Krafttraining von Coros geladen.'),
    list.length > 0 && h('p', { class: 'muted small' }, 'Zwei gleiche Sätze mit weniger als 15 Sekunden Pause zählen als eine Runde je Seite.'));
}

function values({ strength: s }) {
  const list = s.lifts.filter((x) => x.points.length >= 2), box = card({ title: 'Kraftwerte', icon: 'chart', at: [988, 84, 427, 480] }), body = box.lastChild;
  if (!list.length) { body.append(h('p', { class: 'muted' }, 'Kraftwerte entstehen, wenn Sätze in Coros einen Übungsnamen und ein Gewicht tragen.')); return box; }
  if (!list.some((x) => x.id === lift)) lift = list[0].id;
  const chart = h('div'), value = h('p', { class: 'value' }), info = h('p', { class: 'muted' });
  const draw = () => { const x = list.find((l) => l.id === lift); lineChart(chart, x.points, { label: `Geschätztes Maximum ${x.name}`, onSelect: (p) => { value.replaceChildren(h('span', {}, number(p.value, 0)), ' kg geschätztes Maximum'); info.textContent = `${shortDate(p.at)}: bester Satz ${number(p.weight, 2)} kg × ${p.reps}`; } }); };
  body.append(h('select', { 'aria-label': 'Übung', onchange: (e) => { lift = e.target.value; draw(); } }, list.map((x) => h('option', { value: x.id, selected: x.id === lift }, x.name))), value, chart, info); draw();
  return box;
}

function frequency(a) {
  const chart = h('div'), text = h('p', { class: 'muted' });
  weekColumns(chart, a.weeks(12).map((w) => ({ start: w.start, current: w.current, value: w.muscular, sessions: w.sessions })), { label: 'Sätze je Woche', band: a.load.muscular.range, onSelect: (w) => { text.textContent = `${w.current ? 'Laufende Woche' : `Woche ab ${shortDate(w.start)}`}: ${number(w.value, 0)} Sätze in ${w.sessions} ${w.sessions === 1 ? 'Training' : 'Trainings'}`; } });
  return card({ title: 'Sätze und Häufigkeit', icon: 'bars', at: [100, 579, 430, 476] }, chart, text, h('p', { class: 'muted small' }, 'Fläche: empfohlener Bereich für die nächsten 7 Tage.'));
}

// Was die Uhr aufgezeichnet hat, ohne Umrechnung auf Muskeln.
function areas(a) {
  const totals = new Map(), from = a.now - 28 * 86400000;
  for (const x of a.source.activities) if (kindOf(x.type) === 'strength' && x.end > from && x.end <= a.now) for (const r of rowsOf(x)) totals.set(setName(r.name), (totals.get(setName(r.name)) ?? 0) + r.count);
  const rows = [...totals].sort((x, y) => y[1] - x[1]).slice(0, 8), max = rows[0]?.[1] ?? 1;
  return card({ title: 'Sätze der letzten 4 Wochen', icon: 'list', at: [988, 579, 427, 476] }, rows.length ? h('ul', { class: 'parts' }, rows.map(([name, n]) => { const bar = h('i', { 'aria-hidden': 'true' }); bar.style.setProperty('--w', `${(n / max) * 100}%`); return h('li', {}, h('span', { class: 'row' }, h('span', {}, name), h('span', { class: 'strong' }, n)), bar); })) : h('p', { class: 'muted' }, 'Keine Sätze in den letzten 4 Wochen.'));
}
