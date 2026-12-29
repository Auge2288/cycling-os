import * as model from './model.js';
import { renderStage, statusView } from './stage.js';
import { renderBody } from './body.js';
import * as coros from './coros-sync.js';
import { recoveryChart, rangeBar } from './charts.js';
import { card, place, rad, h, number, longDate, dayName, STATUS, openDialog, field, segmented, parseNumber } from './dom.js';

const FEEL = { bad: 'schlecht', ok: 'mittel', good: 'gut' };
const FORM = { normal: 'Normal', reduced: 'Reduziert', unknown: 'Noch zu wenig Daten' };
export const SORENESS = ['keiner', 'leicht', 'spürbar', 'stark'];

let chosen = null; // Auswahl bleibt beim Neuzeichnen erhalten

export function render(root, ctx) {
  const now = Date.now();
  const { data } = ctx;
  const state = model.evaluate(data, now);
  const { recovery, muscles } = state;
  const isNew = data.workouts.length + data.rides.length === 0 && !state.check;

  chosen = Object.hasOwn(muscles, chosen) ? chosen : model.weakestMuscle(muscles);
  const body = h('div', { id: 'body', class: 'stage' });
  const detail = card({ title: '', icon: 'body', at: [1000, 84, 415, 690], 'aria-live': 'polite', 'data-id': 'detail' });
  const check = card({ title: 'Muskelkater heute?', icon: 'heart', at: [100, 789, 430, 266] });
  const showDetail = (id) => {
    chosen = id;
    const { status, soreness } = muscles[id];
    const cause = recovery.causeAt(id, now);
    const green = recovery.greenAt(id, now);
    const parts = [cause ? cause.source === 'check' ? 'Muskelkater ohne passendes Training.' : `Vor allem durch ${cause.label}, ${dayName(cause.at, now)}.` : 'Noch keine Belastung erfasst.'];
    if (green > now) parts.push(`Erholt ${dayName(green, now)} gegen ${new Date(green).getHours()} Uhr.`);
    if (soreness >= 2) parts.push(`Muskelkater heute: ${SORENESS[soreness]}.`);
    const chart = h('div');
    detail.querySelector('h2').textContent = model.MUSCLES[id].name;
    detail.querySelector('header > .strong')?.remove();
    detail.querySelector('header').append(h('span', { class: `strong ${status}` }, STATUS[status]));
    detail.lastChild.replaceChildren(h('p', { class: 'muted cause' }, parts.join(' ')), chart, ...reasons(state, id, now));
    recoveryChart(chart, (t) => recovery.percentAt(id, t), now);
    check.lastChild.replaceChildren(...sorenessAsk(ctx, state.check, id, now));
  };
  showDetail(chosen);

  const start = h('button', { class: 'primary wide cta', type: 'button', onclick: () => ctx.go('strength/training') }, data.active ? 'Training fortsetzen' : 'Training starten');
  root.replaceChildren(
    place(h('div', { class: 'intro kraft' }, h('h1', {}, isNew ? 'Bereit für dein erstes Training' : state.advice.headline),
      h('p', { class: 'lead' }, isNew ? 'Trag deine Sätze ein, dann zeigt die Figur, was erholt ist.' : state.advice.detail)), [100, 96, 330, 180]),
    place(h('div', { class: 'figure kraft' }, body, h('p', { class: 'hint' }, 'Zum Drehen wischen, Muskel antippen')), [440, 78, 550, 700]),
    place(h('div', { class: 'kraft start' }, start), [100, 280, 330, 52]),
    detail, check, vitals(ctx, state, now),
    card({ title: 'Radfahren', icon: 'bike', at: [545, 789, 425, 266], head: h('button', { type: 'button', class: 'pill', onclick: () => rideDialog(ctx) }, 'Fahrt eintragen') }, rides(ctx, now)),
    rad('form', [985, 789, 430, 266]));
  renderStage(body, { view: statusView(muscles), selected: chosen, onSelect: showDetail, flat: (el, id) => renderBody(el, muscles, id, showDetail) });
}

// Schnellabfrage für den gewählten Muskel. Dieselben Einträge wie unter Kraft, Training.
function sorenessAsk(ctx, check, id, now) {
  const ids = Object.keys(model.MUSCLES), values = check?.values ?? {}, open = ids.filter((m) => values[m] == null);
  const save = (more) => {
    ctx.data.soreness = [...ctx.data.soreness.filter((c) => c !== check), { at: check?.at ?? now, values: { ...values, ...more } }];
    ctx.commit(true);
  };
  return [h('p', { class: 'strong' }, model.MUSCLES[id].name), h('div', { class: 'ask' }, segmented(`Muskelkater ${model.MUSCLES[id].name}`, SORENESS.map((text, v) => [v, text]), values[id], (v) => save({ [id]: v }))),
    open.length ? h('button', { type: 'button', class: 'wide', onclick: () => save(Object.fromEntries(open.map((m) => [m, 0]))) }, open.length === ids.length ? 'Nirgends Muskelkater' : 'Sonst kein Muskelkater')
      : h('p', { class: 'muted done', role: 'status' }, 'Für heute eingetragen'),
    h('p', { class: 'hint' }, 'Anderen Muskel an der Figur antippen')];
}

// Die sechs Faktoren der Einheit, die diesen Muskel gerade am meisten ermüdet.
function reasons({ recovery, pace, check }, id, now) {
  const found = recovery.reasons(id, now);
  if (!found) return [];
  const { cause, base, hours, capped, factors, measures: m } = found;
  const effect = (factor, more = 'länger', less = 'kürzer') => { const p = Math.round((factor - 1) * 100); return p === 0 ? 'normal' : `${Math.abs(p)} % ${p > 0 ? more : less}`; };
  const none = cause.source === 'ride' ? 'steckt in Dauer und Härte der Fahrt' : 'kein Training erfasst';
  const count = (n, single, many) => `${number(n)} ${n === 1 ? single : many}`;
  const habit = [cause.source === 'strength' && (m.perWeek === null ? 'noch keine 4 Wochen Daten' : `${number(m.perWeek)}-mal pro Woche`), m.before !== null && `davor zu ${Math.round(m.before)} % erholt`].filter(Boolean);
  const night = [pace.sleep !== null && `${number(pace.sleep)} h${pace.normal === null ? '' : `, sonst ${number(pace.normal)} h`}`, pace.feel && `Schlaf ${FEEL[pace.feel]}`, pace.form !== 'unknown' && `Tagesform ${FORM[pace.form].toLowerCase()}`].filter(Boolean);
  const sore = check?.values[id], learned = effect(factors.learned);
  // Was der heutige Check am Wert geändert hat, geht vor dem Gelernten.
  const [was, is] = sore == null ? [0, 0] : [recovery.percentAt(id, check.at - 1), recovery.percentAt(id, check.at)].map(model.roundPercent);
  const jump = Math.abs(is - was) > 1 && check.at !== cause.at;
  const rows = [
    ['Volumen', m.sets === null ? none : count(m.sets, 'Satz', 'Sätze'), effect(factors.volume)],
    ['Intensität', m.intensity === null ? none : `${Math.round(m.intensity * 100)} % vom Maximum`, effect(factors.intensity)],
    ['RIR', m.rir === null ? none : m.rir === 5 ? '5 oder mehr in Reserve' : count(m.rir, 'Wiederholung in Reserve', 'Wiederholungen in Reserve'), effect(factors.rir)],
    ['Häufigkeit', habit.join(', ') || none, effect(factors.habit * factors.overlap)],
    ['Muskelkater', `${sore == null ? 'heute nicht eingetragen' : `heute ${SORENESS[sore]}`}${learned === 'normal' ? '' : `, gelernt: ${learned}`}`, jump ? `auf ${is} % ${is < was ? 'gesenkt' : 'erhöht'}` : learned],
    ['Schlaf und Tagesform', night.length ? `heute ${night.join(', ')}` : 'heute nicht eingetragen', effect(pace.factor, 'schneller', 'langsamer')],
  ];
  const time = Math.round(hours) === base ? `Die Hälfte der Müdigkeit ist nach ${base} Stunden abgebaut, wie bei einem normalen Training.` : `Die Hälfte der Müdigkeit ist nach ${Math.round(hours)} statt ${base} Stunden abgebaut.`;
  return [h('h3', { class: 'factors-head' }, 'Erholungszeit'), h('p', {}, time, capped && ' Mehr rechnet die App nicht an.'),
    h('ul', { class: 'factors' }, rows.map(([name, value, result]) => h('li', {}, h('span', {}, h('span', { class: 'strong' }, name), h('span', { class: 'muted' }, value)),
      h('span', { class: /länger|langsamer|gesenkt/.test(result) ? 'slower' : /kürzer|schneller|erhöht/.test(result) ? 'faster' : 'muted' }, result))))];
}

function vitals(ctx, { days, form }, now) {
  const today = days.at(-1);
  const item = (key, title, unit, spread, digits = 0, needed = 14) => {
    const values = days.slice(0, -1).map((d) => d[key]).filter(Number.isFinite);
    const bar = h('div');
    let range = `Normalbereich ab ${needed} Tagen, bisher ${values.length}`;
    if (values.length >= needed) {
      const base = model.baseline(values, spread);
      range = `Normal ${number(base.mean - base.sd, digits)} bis ${number(base.mean + base.sd, digits)}`;
      if (Number.isFinite(today[key])) rangeBar(bar, today[key], base);
    }
    return h('div', {}, h('h3', {}, title), h('p', { class: 'value' }, h('span', {}, Number.isFinite(today[key]) ? number(today[key]) : '–'), ` ${unit}`), bar, h('p', { class: 'range' }, range));
  };
  const missing = !Number.isFinite(today.hrv) && !Number.isFinite(today.rhr);
  return card({ title: 'Tagesform', icon: 'heart', at: [100, 344, 330, 430], head: h('span', { class: 'strong' }, missing ? 'Heute kein Wert' : FORM[form.state]) },
    h('div', { class: 'vitals' }, item('hrv', 'HRV', 'ms', 2), item('rhr', 'Ruhepuls', 'bpm', 1), item('sleep', 'Schlaf', today.feel ? `h, ${FEEL[today.feel]}` : 'h', 0.25, 1, 7)),
    ...(!ctx.demo && (coros.connected() || coros.hasError()) ? [h('p', { class: `muted coros ${coros.hasError() ? 'error' : ''}`, 'data-coros': true, role: 'status' }, coros.statusText()),
      ...(missing && !coros.hasError() ? [h('p', { class: 'muted' }, 'Für heute hat Coros noch keine Werte. Synchronisiere zuerst deine Uhr mit der Coros-App.')] : [])] : []),
    h('button', { type: 'button', class: 'wide', onclick: () => vitalsDialog(ctx, today, now) }, missing && today.sleep == null && !today.feel ? 'Werte eintragen' : 'Werte ändern'));
}

function vitalsDialog(ctx, today, now) {
  openDialog('Werte von heute', (close) => {
    const input = (key, mode = 'numeric') => h('input', { type: 'text', inputmode: mode, value: Number.isFinite(today[key]) ? number(today[key], 2) : '', autocomplete: 'off' });
    const hrv = input('hrv'), rhr = input('rhr'), sleep = input('sleep', 'decimal');
    let { feel } = today;
    const error = h('p', { class: 'error', role: 'alert' });
    const save = () => {
      const entry = { day: model.dayKey(now) }, live = ctx.data.days.find((d) => d.day === entry.day);
      for (const [key, el, min, max, name] of [['hrv', hrv, 1, 400, 'HRV'], ['rhr', rhr, 20, 200, 'Ruhepuls'], ['sleep', sleep, 0, 24, 'Schlaf']]) {
        if (!el.value.trim()) {
          // Von Coros eingetroffen, während der Dialog offen war.
          if (today[key] === undefined && live?.auto?.includes(key)) { entry[key] = live[key]; entry.auto = [...(entry.auto ?? []), key]; }
          continue;
        }
        const value = parseNumber(el.value);
        if (!(value >= min && value <= max)) { error.textContent = `${name}: bitte eine Zahl von ${min} bis ${max} eingeben.`; el.focus(); return; }
        entry[key] = value;
        if (value === today[key] && today.auto?.includes(key)) entry.auto = [...(entry.auto ?? []), key]; // unverändert, Coros darf ihn weiter aktualisieren
      }
      if (feel) entry.feel = feel;
      ctx.data.days = ctx.data.days.filter((d) => d.day !== entry.day);
      if (Object.keys(entry).length > 1) ctx.data.days.push(entry);
      close(); ctx.commit(true);
    };
    return [h('p', { class: 'muted' }, `${coros.connected() && !ctx.demo ? 'HRV, Ruhepuls und Schlafdauer holt die App von Coros. Was du hier änderst, hat Vorrang.' : 'HRV, Ruhepuls und Schlafdauer findest du in der Coros-App.'} Felder dürfen leer bleiben.`),
      field('HRV in ms', hrv), field('Ruhepuls in bpm', rhr), field('Schlaf in Stunden, zum Beispiel 7,5', sleep),
      h('p', { class: 'label' }, 'Wie hast du geschlafen?'), segmented('Schlafgefühl', Object.entries(FEEL), feel, (v) => { feel = v; }), error,
      h('button', { type: 'button', class: 'primary wide', onclick: save }, 'Speichern')];
  });
}

const INTENSITY = { easy: 'Locker', medium: 'Mittel', hard: 'Hart' };

function rides(ctx, now) {
  const recent = [...ctx.data.rides].sort((a, b) => b.at - a.at).slice(0, 3);
  if (!recent.length) return h('p', { class: 'muted' }, 'Fahrten belasten vor allem Quadrizeps und Gesäß und fließen in die Erholung ein.');
  return h('ul', { class: 'list' }, recent.map((r) => h('li', {}, h('button', { type: 'button', class: 'item', onclick: () => rideDialog(ctx, r) },
    h('span', { class: 'capital' }, dayName(r.at, now)), h('span', { class: 'muted' }, `${r.minutes} min, ${INTENSITY[r.intensity].toLowerCase()}`)))));
}

function rideDialog(ctx, ride) {
  openDialog(ride ? 'Fahrt ändern' : 'Fahrt eintragen', (close) => {
    const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    let intensity = ride?.intensity ?? 'medium';
    const at = h('input', { type: 'datetime-local', value: local(ride?.at ?? Date.now()) });
    const minutes = h('input', { type: 'text', inputmode: 'numeric', value: ride?.minutes ?? '60', autocomplete: 'off' });
    const error = h('p', { class: 'error', role: 'alert' });
    const others = () => ctx.data.rides.filter((r) => r !== ride);
    const save = () => {
      const time = new Date(at.value).getTime(), length = parseNumber(minutes.value);
      if (!Number.isFinite(time)) { error.textContent = 'Bitte Datum und Uhrzeit angeben.'; return; }
      if (time > Date.now() + 60000) { error.textContent = 'Der Zeitpunkt liegt in der Zukunft.'; return; }
      if (!(length >= 1 && length <= 1440)) { error.textContent = 'Bitte die Dauer in Minuten angeben, höchstens 1440.'; return; }
      ctx.data.rides = [...others(), { ...ride, id: ride?.id ?? crypto.randomUUID(), at: time, minutes: length, intensity }];
      close(); ctx.commit(true);
    };
    return [field('Ende der Fahrt', at), field('Dauer in Minuten', minutes),
      h('p', { class: 'label' }, 'Intensität'), segmented('Intensität', Object.entries(INTENSITY), intensity, (v) => { intensity = v; }), error,
      h('button', { type: 'button', class: 'primary wide', onclick: save }, 'Speichern'),
      ride && h('button', { type: 'button', class: 'danger wide', onclick: () => { ctx.data.rides = others(); if (ride.id.startsWith('coros-')) ctx.data.ignoredRides = [...(ctx.data.ignoredRides ?? []), ride.id]; close(); ctx.commit(true); } }, 'Fahrt löschen')].filter(Boolean);
  });
}
