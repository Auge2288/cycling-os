import * as model from './model.js';
import { card, place, h, number, shortDate, STATUS, segmented, stepper, openDialog, confirmDialog, dayName, groupBy } from './dom.js';
import { SORENESS } from './view-today.js';
import { splitExercises } from './exercises.js';
import { renderStage, thumb } from './stage.js';

const setText = (s) => (s.weight ? `${number(s.weight, 2)} kg × ${number(s.reps)}` : `${number(s.reps)} Wdh.`);
function entryText(entry) {
  const same = entry.sets.every((s) => s.weight === entry.sets[0].weight && s.reps === entry.sets[0].reps);
  const sets = same ? `${entry.sets.length} × ${setText(entry.sets[0])}` : entry.sets.map(setText).join(', ');
  return entry.rir === null ? sets : `${sets}, RIR ${entry.rir === 5 ? '5+' : entry.rir}`;
}
// Alle Muskeln eines Trainings; wer irgendwo Hauptmuskel war, zählt als Hauptmuskel.
function worked(data, entries) {
  const used = entries.map((e) => data.exercises.find((x) => x.id === e.exerciseId)).filter(Boolean);
  const primary = [...new Set(used.flatMap((e) => e.primary))];
  return [primary, [...new Set(used.flatMap((e) => e.secondary))].filter((id) => !primary.includes(id))];
}
const picture = (data, entries) => { const [primary, secondary] = worked(data, entries); return primary.length > 0 && thumb(primary, secondary); };
const exerciseName = (data, id) => data.exercises.find((e) => e.id === id)?.name ?? 'Gelöschte Übung';

export function render(root, ctx) {
  root.replaceChildren(...(ctx.data.active ? activeView(ctx) : startView(ctx)));
}

function startView(ctx) {
  const now = Date.now();
  const { check, muscles } = model.evaluate(ctx.data, now);
  const start = () => { ctx.data.active = { id: crypto.randomUUID(), at: Date.now(), entries: [] }; ctx.commit(true); };
  const past = [...ctx.data.workouts].sort((a, b) => b.at - a.at).slice(0, 20);
  return [
    sorenessPanel(ctx, check, now, muscles),
    card({ title: 'Training', icon: 'lift', at: [765, 120, 650, 935] }, h('button', { type: 'button', class: 'primary wide first', onclick: start }, 'Training starten'),
      h('h3', { class: 'spaced' }, 'Letzte Trainings'),
      past.length ? h('ul', { class: 'list' }, past.map((w) => h('li', {}, h('button', { type: 'button', class: 'item pictured', onclick: () => pastDialog(ctx, w) }, picture(ctx.data, w.entries),
        h('span', {}, h('span', { class: 'strong' }, shortDate(w.at)), h('span', { class: 'muted' }, w.entries.map((e) => exerciseName(ctx.data, e.exerciseId)).join(', ')))))))
        : h('p', { class: 'muted' }, 'Hier erscheinen deine gespeicherten Trainings.')),
  ];
}

const SORE_COLOR = ['#12c7c0', '#ffeaa0', '#ffb52e', '#f2463f'], SORE_TONE = ['green', 'light', 'yellow', 'red'];
let soreMuscle = null; // Auswahl bleibt beim Wechsel der Ansicht erhalten

function sorenessPanel(ctx, check, now, muscles) {
  const values = { ...check?.values }, ids = Object.keys(model.MUSCLES);
  soreMuscle ??= model.weakestMuscle(muscles);
  const save = () => {
    ctx.data.soreness = ctx.data.soreness.filter((c) => c !== check);
    check = { at: check?.at ?? now, values: { ...values } };
    ctx.data.soreness.push(check);
    ctx.commit();
  };
  const stage = h('div', { class: 'stage low tall' }), ask = h('div', { class: 'ask' }), rest = h('div');
  const view = () => Object.fromEntries(ids.map((id) => { const v = values[id];
    return [id, { color: SORE_COLOR[v] ?? '#8a7f6e', text: SORENESS[v] ?? 'offen', tone: SORE_TONE[v] ?? 'open', say: v == null ? 'noch offen' : `Muskelkater ${SORENESS[v]}` }]; }));
  const draw = () => {
    ask.replaceChildren(h('p', { class: 'strong' }, model.MUSCLES[soreMuscle].name),
      segmented(`Muskelkater ${model.MUSCLES[soreMuscle].name}`, SORENESS.map((text, v) => [v, text]), values[soreMuscle], (v) => { values[soreMuscle] = v; save(); figure.update(); fill(); }));
  };
  const fill = () => {
    const open = ids.filter((id) => values[id] == null);
    rest.replaceChildren(open.length ? h('button', { type: 'button', class: 'wide', onclick: () => { open.forEach((id) => { values[id] = 0; }); save(); figure.update(); draw(); fill(); } },
      open.length === ids.length ? 'Nirgends Muskelkater' : 'Sonst kein Muskelkater') : h('p', { class: 'muted done', role: 'status' }, 'Für heute eingetragen'));
  };
  const figure = renderStage(stage, { view, selected: soreMuscle, onSelect: (id) => { soreMuscle = id; draw(); } });
  draw(); fill();
  return card({ title: 'Hast du heute Muskelkater?', icon: 'body', at: [100, 120, 650, 935] }, h('p', { class: 'muted' }, 'Tippe an, wo es zieht.'), stage, ask, rest);
}

function pastDialog(ctx, workout) {
  const remove = () => { ctx.data.workouts = ctx.data.workouts.filter((w) => w !== workout); };
  openDialog(shortDate(workout.at), (close) => [
    h('ul', { class: 'list' }, workout.entries.map((e) => h('li', { class: 'pictured' }, picture(ctx.data, [e]), h('span', {}, h('span', { class: 'strong' }, exerciseName(ctx.data, e.exerciseId)), h('span', { class: 'muted' }, entryText(e)))))),
    h('button', { type: 'button', class: 'wide', onclick: () => { remove(); ctx.data.active = workout; close(); ctx.commit(true); } }, 'Bearbeiten'),
    h('button', { type: 'button', class: 'danger wide', onclick: () => { close(); confirmDialog('Training löschen?', 'Das lässt sich nicht rückgängig machen.', 'Endgültig löschen', () => { remove(); ctx.commit(true); }); } }, 'Löschen'),
  ]);
}

function activeView(ctx) {
  const { active, workouts } = ctx.data;
  const error = h('p', { class: 'error', role: 'alert' });
  const finish = () => {
    const entries = active.entries.filter((e) => e.sets.length);
    if (!entries.length) { error.textContent = 'Trag mindestens einen Satz ein.'; return; }
    const open = entries.find((e) => e.rir === null);
    if (open) {
      error.textContent = `Bei ${exerciseName(ctx.data, open.exerciseId)} fehlt noch die Angabe, wie viele Wiederholungen möglich gewesen wären.`;
      return;
    }
    ctx.data.workouts.push({ ...active, entries });
    ctx.data.active = null;
    ctx.commit(); ctx.go('today');
  };
  return [
    active.entries.length > 0 && place(h('div', { class: 'column' }, active.entries.map((entry) => entryPanel(ctx, entry, model.lastEntry(workouts, entry.exerciseId)))), [100, 120, 650, 935]),
    card({ title: 'Training läuft', icon: 'lift', at: active.entries.length ? [765, 120, 650, 330] : [100, 120, 650, 330] },
    h('p', { class: 'muted' }, `Begonnen ${dayName(active.at, Date.now())} um ${new Date(active.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`),
    h('button', { type: 'button', class: `wide ${active.entries.length ? '' : 'primary'}`, onclick: () => pickExercise(ctx) }, 'Übung hinzufügen'),
    active.entries.length > 0 && h('button', { type: 'button', class: 'primary wide', onclick: finish }, 'Training speichern'), error,
    h('button', { type: 'button', class: 'danger wide', onclick: () => confirmDialog('Training verwerfen?', 'Alle Sätze dieses Trainings gehen verloren.', 'Verwerfen', () => { ctx.data.active = null; ctx.commit(true); }) }, 'Verwerfen')),
  ].filter(Boolean);
}

function entryPanel(ctx, entry, last) {
  const name = exerciseName(ctx.data, entry.exerciseId);
  const perSide = ctx.data.exercises.find((e) => e.id === entry.exerciseId)?.perSide;
  const addSet = () => {
    const index = entry.sets.length;
    entry.sets.push({ ...(entry.sets.at(-1) ?? last?.sets[index] ?? { weight: 20, reps: 8 }) });
    ctx.commit(true);
  };
  return h('section', { class: 'card glass own kraft' },
    h('div', { class: 'entry-head' }, picture(ctx.data, [entry]), h('div', {}, h('h2', {}, name), h('p', { class: 'muted' }, last ? `Letztes Mal: ${entryText(last)}` : 'Noch keine früheren Werte')), h('button', { type: 'button', class: 'quiet', 'aria-label': `${name} entfernen`,
      onclick: () => confirmDialog('Übung entfernen?', `${name} und ihre Sätze werden aus diesem Training entfernt.`, 'Entfernen', () => { ctx.data.active.entries = ctx.data.active.entries.filter((e) => e !== entry); ctx.commit(true); }) }, 'Entfernen')),
    perSide && h('p', { class: 'muted per-side' }, 'Ein Satz ist links und rechts zusammen. Trag das Gewicht pro Seite ein.'),
    entry.sets.length > 0 && h('div', { class: 'set-head' }, h('span', {}, 'Satz'), h('span', {}, 'Gewicht in kg'), h('span', {}, 'Wiederholungen')),
    entry.sets.map((set, i) => h('div', { class: 'set' }, h('span', { class: 'strong' }, String(i + 1)),
      stepper(`Satz ${i + 1} Gewicht`, set.weight, 2.5, 2000, (v) => { set.weight = v; ctx.commit(); }),
      stepper(`Satz ${i + 1} Wiederholungen`, set.reps, 1, 1000, (v) => { set.reps = v; ctx.commit(); }))),
    h('div', { class: 'pair' }, h('button', { type: 'button', onclick: addSet }, 'Satz hinzufügen'),
      h('button', { type: 'button', disabled: !entry.sets.length, onclick: () => { entry.sets.pop(); ctx.commit(true); } }, 'Letzten entfernen')),
    h('p', { class: 'label' }, 'Wie viele Wiederholungen wären noch gegangen?'),
    segmented(`RIR ${name}`, [0, 1, 2, 3, 4, 5].map((v) => [v, v === 5 ? '5+' : String(v)]), entry.rir, (v) => { entry.rir = v; ctx.commit(); }));
}

function pickExercise(ctx) {
  const { muscles } = model.evaluate(ctx.data, Date.now());
  const rank = { green: 0, yellow: 1, red: 2 };
  // Eine Übung ist so weit erholt wie ihr müdester Hauptmuskel.
  const statusOf = (e) => e.primary.map((id) => muscles[id].status).reduce((a, b) => (rank[b] > rank[a] ? b : a));
  const used = new Set(ctx.data.active.entries.map((e) => e.exerciseId));
  const { mine, others } = splitExercises(ctx.data.exercises.filter((e) => !used.has(e.id)));
  const lists = (choices, close) => Object.values(groupBy(choices, (e) => model.MUSCLES[e.primary[0]].area)).flatMap((group) => [
    h('h3', {}, model.MUSCLES[group[0].primary[0]].area),
    h('ul', { class: 'list' }, group.sort((a, b) => rank[statusOf(a)] - rank[statusOf(b)]).map((e) => h('li', {}, h('button', {
      type: 'button', class: 'item pictured', onclick: () => {
        const last = model.lastEntry(ctx.data.workouts, e.id);
        ctx.data.active.entries.push({ exerciseId: e.id, rir: null, sets: [{ ...(last?.sets[0] ?? { weight: 20, reps: 8 }) }] });
        close(); ctx.commit(true);
      },
    }, thumb(e.primary, e.secondary), h('span', { class: 'strong' }, e.name), h('span', { class: `state ${statusOf(e)}` }, STATUS[statusOf(e)]))))),
  ]);
  openDialog('Übung wählen', (close) => [...lists(mine, close),
    ...(others.length ? [h('details', { class: 'more' }, h('summary', {}, 'Weitere'), ...lists(others, close))] : [])]);
}
