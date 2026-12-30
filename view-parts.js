// Bausteine, die mehrere Ansichten teilen.
import { MUSCLES } from './model.js';
import { span } from './coach.js';
import { h, number, dayName, segmented, until, STATUS } from './dom.js';
import { rangeBar } from './charts.js';

export const SORENESS = ['keiner', 'leicht', 'spürbar', 'stark'];
const hour = (t, now) => `${dayName(t, now)} gegen ${new Date(t).getHours()} Uhr`;

// Wann ein Muskel wieder bereit ist: wahrscheinlicher und vorsichtiger Zeitpunkt.
export function readyText({ greenAt, safeAt, soreness }, now) {
  const sore = soreness >= 2 ? `Muskelkater heute: ${SORENESS[soreness]}. ` : '';
  if (safeAt <= now) return `${sore}Bereit für das nächste Training.`;
  if (greenAt <= now) return `${sore}Wahrscheinlich bereit, sicher ab ${hour(safeAt, now)}.`;
  return `${sore}Wahrscheinlich bereit ${hour(greenAt, now)}, sicher ab ${hour(safeAt, now)}.`;
}
export const causeText = (a, id) => {
  const cause = a.recovery.causeAt(id, a.now);
  return !cause ? 'Keine Belastung in den letzten Wochen.' : cause.source === 'check' ? 'Vor allem durch gemeldeten Muskelkater.' : `Vor allem durch ${cause.label}, ${dayName(cause.at, a.now)}.`;
};

export function sorenessAsk(ctx, a, id) {
  const ids = Object.keys(MUSCLES), { check } = a, values = check?.values ?? {}, open = ids.filter((m) => values[m] == null);
  const save = (more) => { ctx.data.soreness = [...ctx.data.soreness.filter((c) => c !== check), { at: check?.at ?? Date.now(), values: { ...values, ...more } }]; ctx.commit(true); };
  return [h('p', { class: 'muted' }, `Freiwillig. Coros kennt deinen Muskelkater nicht, mit einem Tipp prüft die App ihre Schätzung.`), h('p', { class: 'label strong' }, MUSCLES[id].name),
    segmented(`Muskelkater ${MUSCLES[id].name}`, SORENESS.map((text, v) => [v, text]), values[id], (v) => save({ [id]: v })),
    open.length ? h('button', { type: 'button', class: 'wide', onclick: () => save(Object.fromEntries(open.map((m) => [m, 0]))) }, open.length === ids.length ? 'Nirgends Muskelkater' : 'Sonst kein Muskelkater')
      : h('p', { class: 'muted done', role: 'status' }, 'Für heute eingetragen')];
}

// Alle elf Muskeln mit Spanne. Die Fläche reicht von der vorsichtigen bis zur günstigen Schätzung.
export function muscleList(a, selected, onSelect) {
  return h('ul', { class: 'muscles' }, Object.keys(MUSCLES).map((id) => {
    const m = a.muscles[id], bar = h('span', { class: `span ${m.status}`, 'aria-hidden': 'true' }, h('i'), h('b'));
    bar.style.setProperty('--low', `${m.low}%`); bar.style.setProperty('--high', `${m.high}%`); bar.style.setProperty('--at', `${m.percent}%`);
    return h('li', {}, h('button', { type: 'button', class: 'muscle-row', 'data-id': id, 'aria-pressed': String(id === selected), onclick: () => onSelect(id) },
      h('span', { class: 'strong' }, MUSCLES[id].name), h('span', { class: `state ${m.status}` }, STATUS[m.status]), bar,
      h('span', { class: 'muted' }, `${span(m)} %`), h('span', { class: 'muted right' }, m.greenAt <= a.now ? 'bereit' : until(m.greenAt, a.now))));
  }));
}

const DIGITS = { sleep: 1 };
export function vitals(a, keys = ['hrv', 'rhr', 'sleep']) {
  const days = a.days.slice(0, -1), today = a.days.at(-1), names = { hrv: ['HRV', 'ms', 2], rhr: ['Ruhepuls', 'bpm', 1], sleep: ['Schlaf', 'h', 0.25] };
  return h('div', { class: 'vital-rows' }, keys.map((key) => {
    const [name, unit, spread] = names[key], past = days.map((d) => d[key]).filter(Number.isFinite), value = today[key], known = Number.isFinite(value), bar = h('div');
    const mean = past.reduce((s, v) => s + v, 0) / past.length, sd = Math.max(spread, Math.sqrt(past.reduce((s, v) => s + (v - mean) ** 2, 0) / past.length));
    if (known && past.length >= 14) rangeBar(bar, value, { mean, sd });
    const digits = DIGITS[key] ?? 0, extra = key === 'sleep' && Number.isFinite(today.score) ? `, Schlafwert ${today.score}` : '';
    return h('div', { class: 'vital' }, h('p', { class: 'row' }, h('span', {}, name), h('span', { class: 'value' }, h('span', {}, known ? number(value, digits) : '–'), ` ${unit}`)), bar,
      h('p', { class: 'range' }, !known ? 'Für heute noch kein Wert von Coros' : past.length < 14 ? `Dein Normalbereich ab 14 Tagen, bisher ${past.length}` : `Üblich ${number(mean - sd, digits)} bis ${number(mean + sd, digits)}${extra}`));
  }));
}

export const change = (v) => (v === null ? 'noch offen' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${number(Math.abs(v), 0)} %`);
export const facts = (rows) => h('dl', { class: 'facts' }, rows.filter(Boolean).flatMap(([name, value]) => [h('dt', {}, name), h('dd', {}, value)]));
export const TONE = { building: 'green', stable: 'green', fading: 'yellow', little: 'yellow', much: 'red', none: '' };
