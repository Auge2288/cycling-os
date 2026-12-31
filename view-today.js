// Startseite: zuerst die Empfehlung, dann Figur, Belastung, Tageswerte und die beiden Trainingsstatus.
import { MUSCLES, weakestMuscle } from './model.js';
import { renderStage, statusView } from './stage.js';
import { renderBody } from './body.js';
import { gauge, targetBar } from './charts.js';
import { span } from './coach.js';
import { LEVEL } from './readiness.js';
import { LEVELS } from './status.js';
import * as coros from './coros-sync.js';
import { card, place, h, number, openDialog, until, tag, STATUS } from './dom.js';
import { board } from './arrange.js';
import { vitals, facts, change, readyText, causeText, sorenessAsk, TONE } from './view-parts.js';

let chosen = null; // Auswahl bleibt beim Neuzeichnen erhalten
const RING = { good: 'green', middle: 'yellow', low: 'red', unknown: '' };
const LOAD = { low: 'Unter dem Bereich', in: 'Im Bereich', high: 'Über dem Bereich', warn: 'Zu schneller Anstieg', unknown: 'Noch kein Vergleich' };
const LOAD_TONE = { low: '', in: 'green', high: 'yellow', warn: 'red', unknown: '' };
const OPTION = { good: 'sinnvoll', light: 'nur leicht', no: 'noch nicht' };

export function render(root, ctx) {
  const a = ctx.analysis(), { now, muscles } = a;
  chosen = Object.hasOwn(muscles, chosen) ? chosen : weakestMuscle(muscles);
  const stage = h('div', { id: 'body', class: 'stage' }), strip = card({ title: '', icon: 'body', at: [450, 834, 540, 221], 'aria-live': 'polite' });
  const show = (id) => {
    chosen = id; const m = muscles[id];
    if (!a.trained) { strip.querySelector('h2').textContent = MUSCLES[id].name; strip.lastChild.replaceChildren(h('p', { class: 'muted' }, 'Noch keine Daten. Die Schätzung beginnt mit dem ersten Training von Coros.')); return; }
    strip.querySelector('h2').textContent = MUSCLES[id].name; strip.querySelector('header > .strong')?.remove();
    strip.querySelector('header').append(h('span', { class: `strong ${m.status}` }, STATUS[m.status]));
    strip.lastChild.replaceChildren(h('p', {}, h('span', { class: 'strong' }, `${span(m)} % `), tag('estimated')), h('p', { class: 'muted' }, `${causeText(a, id)} ${readyText(m, now)}`),
      h('div', { class: 'links' }, h('button', { type: 'button', class: 'pill', onclick: () => openDialog('Muskelkater heute?', () => sorenessAsk(ctx, a, chosen)) }, 'Muskelkater melden'), h('a', { class: 'pill', href: '#recovery' }, 'Alle Muskeln')));
  };
  show(chosen);
  if (board(root, ctx, 'today', 'columns', [['advice', advice(ctx, a)],
    ['figure', place(h('div', { class: 'figure kraft' }, stage, h('p', { class: 'hint' }, `${a.trained ? `Muskeln gesamt ${span(a.muscular)} %, geschätzt. ` : ''}Wischen dreht, Tippen wählt.`)), [450, 78, 540, 745]), 'Körperfigur'],
    ['muscle', strip, 'Gewählter Muskel'], ['load', load(a)], ['vitals', card({ title: 'Tageswerte', icon: 'heart', at: [100, 699, 335, 356], head: tag('measured') }, vitals(a))], ['strength', strength(a)], ['endurance', endurance(a)]])) return;
  renderStage(stage, { view: statusView(muscles, a.trained), selected: chosen, onSelect: show, flat: a.trained && ((el, id) => renderBody(el, muscles, id, show)) });
}

function advice(ctx, a) {
  const { coach, ready, general, muscular } = a, ring = h('div', { class: 'ring' });
  gauge(ring, ready.score, { tone: RING[ready.level], label: ready.score === null ? 'Trainingsbereitschaft unbekannt' : `Trainingsbereitschaft ${Math.round(ready.score)} von 100` });
  const status = !ctx.demo && h('p', { class: `muted small ${coros.hasError() ? 'error' : ''}`, 'data-coros': true, role: 'status' }, coros.statusText());
  return card({ title: 'Trainingsbereitschaft', icon: 'body', at: [100, 84, 335, 600], class: 'card glass own advice' },
    h('div', { class: 'ready' }, ring, h('div', {}, h('p', { class: `strong ${RING[ready.level]}` }, LEVEL[ready.level]), h('p', { class: 'muted small' }, a.trained ? `Muskeln ${span(muscular)} %, geschätzt` : 'Muskeln: noch keine Trainings'), h('p', { class: 'muted small' }, general.score === null ? 'Allgemein: nicht beurteilbar' : `Allgemein ${Math.round(general.score)} von 100`))),
    h('h1', {}, coach.headline), h('ul', { class: 'why-list' }, coach.reasons.map((r) => h('li', {}, r))), ...coach.notes.map((n) => h('p', { class: 'notice' }, n)),
    coach.options.length > 0 && h('dl', { class: 'facts options' }, coach.options.flatMap((o) => [h('dt', {}, o.name), h('dd', { class: { good: 'green', light: 'yellow', no: 'red' }[o.state] }, o.id === 'ride' && o.state === 'light' ? 'sehr locker' : OPTION[o.state], o.next > a.now && h('small', {}, `, bereit ${until(o.next, a.now)}`))])),
    !coros.connected() && !ctx.demo && h('a', { class: 'pill main', href: '#more' }, 'Mit Coros verbinden'), status);
}

function load({ load: l }) {
  const { muscular: m, endurance: e, total } = l, box = h('div'), rows = [];
  if (total.index !== null) targetBar(box, Math.round(total.index), total.range, { label: `Gesamtbelastung ${Math.round(total.index)} Prozent deiner üblichen Woche, empfohlen ${total.range.join(' bis ')} Prozent` });
  const line = (name, part, unit) => [name, `${number(part.week, 0)}${unit}${part.range ? `, Ziel ${part.range.join(' bis ')}` : ''}`];
  rows.push(line('Kraft', m, ' Sätze'), line('Ausdauer', e, ''));
  return card({ title: 'Belastung, letzte 7 Tage', icon: 'chart', at: [1000, 84, 415, 330], head: h('span', { class: `strong ${LOAD_TONE[l.level]}` }, LOAD[l.level]) },
    h('p', { class: 'value' }, h('span', {}, total.index === null ? '–' : number(total.index, 0)), ' % deiner üblichen Woche'), box, total.index !== null && h('p', { class: 'muted small' }, 'Heller Rahmen: empfohlener Bereich'),
    facts(rows), total.index === null && h('p', { class: 'muted' }, `Der Vergleich braucht drei volle Wochen Verlauf, bisher ${l.weeksKnown}.`), h('a', { class: 'more-link', href: '#load' }, 'Verlauf ansehen'));
}

function strength({ strength: s }) {
  return card({ title: 'Kraftstatus', icon: 'lift', at: [1000, 429, 415, 306], head: h('span', { class: `strong ${TONE[s.level]}` }, LEVELS[s.level]) }, h('p', {}, s.hint),
    s.level !== 'none' && facts([['Trainings pro Woche', number(s.perWeek)], ['Sätze gegenüber den 4 Wochen davor', change(s.change)], ['Wochen mit Training', `${s.active} von 8`], ['Erholte Muskelgruppen', `${s.recovered} von 11`]]), h('a', { class: 'more-link', href: '#strength' }, 'Krafttraining ansehen'));
}

export const ftpText = (ftp) => (ftp === null ? 'noch nicht eingetragen' : `${ftp} W, von dir eingetragen`);

function endurance({ endurance: e, overall }) {
  return card({ title: 'Ausdauerstatus', icon: 'bike', at: [1000, 750, 415, 305], head: h('span', { class: `strong ${TONE[e.level]}` }, LEVELS[e.level]) }, h('p', {}, e.hint),
    e.level !== 'none' && facts([['Ausdauerbasis', e.change === null ? change(null) : `${change(e.change)} in 4 Wochen`], e.efficiency && [e.efficiency.kind === 'power' ? 'Leistung je Herzschlag' : 'Tempo je Herzschlag', change(e.efficiency.change)], ['FTP', ftpText(e.threshold)], ['Gesamtstatus', overall.text]]), h('a', { class: 'more-link', href: '#ride' }, 'Radfahren ansehen'));
}
