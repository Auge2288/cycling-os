// Erholung: Figur mit Zeitregler, alle Muskeln mit Spanne, allgemeine Erholung mit Begründung.
import { MUSCLES, status, weakestMuscle } from './model.js';
import { renderStage, statusView } from './stage.js';
import { renderBody } from './body.js';
import { recoveryChart, lineChart } from './charts.js';
import { LEVEL } from './readiness.js';
import { card, h, number, shortDate, dayName, STATUS, tag } from './dom.js';
import { span } from './coach.js';
import { muscleList, sorenessAsk, readyText, causeText } from './view-parts.js';

let chosen = null;

export function render(root, ctx) {
  const a = ctx.analysis(), { now, muscles } = a;
  if (!a.trained) {
    root.replaceChildren(card({ title: 'Muskelgruppen', icon: 'body', at: [100, 84, 430, 300] }, h('p', {}, 'Noch keine Daten. Die Schätzung beginnt mit dem ersten Training von Coros.'), h('a', { class: 'pill main', href: '#more' }, 'Zur Verbindung mit Coros')), general(a), development(a));
    return;
  }
  chosen = Object.hasOwn(muscles, chosen) ? chosen : weakestMuscle(muscles);
  let hours = 0, show, figure;
  const at = () => now + hours * 3600000;
  const stateAt = (id) => { if (!hours) return muscles[id]; const r = a.rangeAt(id, at()); return { ...r, status: status(r.percent), soreness: 0 }; };
  const stage = h('div', { class: 'stage low' }), when = h('span', { class: 'strong when' }), title = h('p', { class: 'row' }), chart = h('div'), text = h('p', { class: 'muted' });
  const listBox = h('div'), check = card({ title: 'Muskelkater heute?', icon: 'heart', at: [545, 760, 428, 295] });
  const label = () => {
    const m = stateAt(chosen);
    when.textContent = hours === 0 ? 'Jetzt' : `${dayName(at(), now)}, ${new Date(at()).getHours()} Uhr${hours > 0 ? ', Prognose' : ''}`;
    title.replaceChildren(h('span', { class: 'strong' }, MUSCLES[chosen].name), h('span', { class: `strong ${m.status}` }, `${span(m)} %, ${STATUS[m.status].toLowerCase()}`));
    slider.setAttribute('aria-valuetext', when.textContent);
  };
  const slider = h('input', { type: 'range', min: -168, max: 72, step: 1, value: 0, 'aria-label': 'Zeitpunkt', oninput: () => { hours = Number(slider.value); if (Math.abs(hours) < 3) hours = 0; figure.update(); show(at()); label(); } });
  const draw = () => {
    show = recoveryChart(chart, (t) => a.rangeAt(chosen, t), now); show(at()); label();
    text.textContent = `${causeText(a, chosen)} ${readyText(muscles[chosen], now)} Die Fläche zeigt die Unsicherheit, gestrichelt ist die Prognose ohne weiteres Training.`;
    listBox.replaceChildren(muscleList(a, chosen, (id) => { pick(id); listBox.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true }); }));
    check.lastChild.replaceChildren(...sorenessAsk(ctx, a, chosen));
  };
  const pick = (id) => { chosen = id; figure?.select(id); draw(); };
  figure = renderStage(stage, { view: () => statusView(Object.fromEntries(Object.keys(MUSCLES).map((id) => [id, stateAt(id)])))(), selected: chosen, onSelect: (id) => { chosen = id; draw(); }, flat: (el, id) => renderBody(el, muscles, id, (x) => { chosen = x; draw(); }) });
  draw();
  root.replaceChildren(card({ title: 'Muskeln im Zeitverlauf', icon: 'body', at: [100, 84, 430, 971], head: when }, stage, h('div', { class: 'curve' }, title, chart, slider, text)),
    card({ title: 'Muskelgruppen', icon: 'list', at: [545, 84, 428, 661], head: tag('estimated') }, listBox, h('p', { class: 'muted small' }, 'Coros nennt oft nur den Bereich, zum Beispiel „Beine/Hüfte“. Je ungenauer die Angabe, desto breiter die Spanne.')),
    check, general(a), development(a));
}

function general({ general: g }) {
  const head = h('span', { class: 'strong' }, LEVEL[g.level]);
  return card({ title: 'Allgemeine Erholung', icon: 'heart', at: [988, 84, 427, 560], head }, h('p', { class: 'value' }, h('span', {}, g.score === null ? '–' : Math.round(g.score)), ' von 100, 80 ist dein üblicher Zustand'),
    g.reason && h('p', {}, g.reason),
    h('ul', { class: 'parts' }, g.parts.map((p) => { const bar = h('i', { 'aria-hidden': 'true' }); bar.style.setProperty('--w', `${Math.max(2, p.points)}%`);
      return h('li', {}, h('span', { class: 'row' }, h('span', {}, p.name), h('span', { class: 'strong' }, `${number(p.value)} ${p.unit}`)), bar, h('span', { class: 'muted small' }, p.base === null || p.key === 'score' ? 'Wert von Coros' : p.key === 'load' ? '100 % ist deine übliche Woche' : `dein Mittel ${number(p.base)} ${p.unit}`)); })),
    g.missing.length > 0 && h('p', { class: 'notice' }, `Fehlt heute: ${g.missing.join(', ')}. Diese Werte zählen nicht mit.`));
}

function development(a) {
  const points = a.generalTrend().filter((p) => p.value !== null), box = card({ title: 'Entwicklung der Erholung', icon: 'chart', at: [988, 659, 427, 396] }), body = box.lastChild;
  if (points.length < 2) { body.append(h('p', { class: 'muted' }, 'Der Verlauf entsteht, sobald genug Tageswerte von Coros da sind.')); return box; }
  const chart = h('div'), value = h('p', { class: 'value' });
  lineChart(chart, points, { label: 'Allgemeine Erholung der letzten 28 Tage', band: null, onSelect: (p) => value.replaceChildren(h('span', {}, Math.round(p.value)), ` von 100, ${shortDate(p.at)}`) });
  body.append(value, chart, h('p', { class: 'muted small' }, 'Allgemeine Erholung je Tag, ohne die Belastung der Vortage. Tage ohne Werte fehlen in der Linie.'));
  return box;
}
