import { MUSCLES } from './model.js';
import { card, h, openDialog, field, segmented, groupBy } from './dom.js';
import { splitExercises } from './exercises.js';
import { renderStage, thumb, ROLE_COLOR } from './stage.js';

const AREAS = ['Beine/Hüfte', 'Rücken', 'Brust', 'Bauch'];
let shown = 'Alle';

const names = (ids) => ids.map((id) => MUSCLES[id].name).join(', ');

export function render(root, ctx) {
  const { mine, others } = splitExercises(ctx.data.exercises);
  const list = h('div', { class: 'groups' });
  const sections = (exercises, heading) => {
    const groups = groupBy([...exercises].sort((a, b) => a.name.localeCompare(b.name, 'de')), (e) => MUSCLES[e.primary[0]].area);
    return AREAS.filter((a) => groups[a] && (shown === 'Alle' || shown === a)).map((area) => h('section', {}, h('h3', { class: heading }, area),
      h('ul', { class: 'list' }, groups[area].map((e) => h('li', {}, h('button', { type: 'button', class: 'item pictured', onclick: () => edit(ctx, e) },
      thumb(e.primary, e.secondary), h('span', {}, h('span', { class: 'strong' }, e.name), h('span', { class: 'muted' }, names(e.primary)),
        e.secondary.length > 0 && h('span', { class: 'muted' }, `hilft: ${names(e.secondary)}`))))))));
  };
  let more = null;
  const draw = () => {
    const rest = sections(others, 'h3'), open = more?.open ?? false;
    more = rest.length > 0 ? h('details', { class: 'more', open }, h('summary', {}, 'Weitere'), ...rest) : null;
    list.replaceChildren(...sections(mine, 'h2'), ...(more ? [more] : []));
  };
  draw();
  root.replaceChildren(card({ title: 'Übungen', icon: 'list', at: [100, 120, 1315, 935] },
    h('div', { class: 'tools' }, h('div', { class: 'areas' }, segmented('Bereich', ['Alle', ...AREAS].map((a) => [a, a]), shown, (a) => { shown = a; draw(); })),
      h('p', { class: 'legend' }, h('span', { class: 'key-primary' }, 'Hauptmuskel'), h('span', { class: 'key-secondary' }, 'Hilfsmuskel')),
    h('button', { type: 'button', class: 'primary wide spaced', onclick: () => edit(ctx) }, 'Eigene Übung anlegen')), list));
}

function edit(ctx, exercise) {
  const role = Object.fromEntries(Object.keys(MUSCLES).map((id) => [id, exercise?.primary.includes(id) ? 2 : exercise?.secondary.includes(id) ? 1 : 0]));
  const ROLES = [['Nein', 'none', 'nicht beteiligt'], ['Hilft', 'secondary', 'Hilfsmuskel'], ['Haupt', 'primary', 'Hauptmuskel']];
  openDialog(exercise ? 'Übung ändern' : 'Eigene Übung', (close) => {
    const name = h('input', { type: 'text', maxlength: 60, value: exercise?.name ?? '', autocomplete: 'off' });
    const error = h('p', { class: 'error', role: 'alert' });
    const having = (r) => Object.keys(role).filter((id) => role[id] === r);
    const save = () => {
      const title = name.value.trim();
      if (!title) { error.textContent = 'Gib der Übung einen Namen.'; name.focus(); return; }
      if (ctx.data.exercises.some((e) => e !== exercise && !e.archived && e.name.toLowerCase() === title.toLowerCase())) { error.textContent = 'Eine Übung mit diesem Namen gibt es schon.'; return; }
      if (!having(2).length) { error.textContent = 'Wähle mindestens einen Hauptmuskel.'; return; }
      const values = { name: title, primary: having(2), secondary: having(1) };
      if (exercise) Object.assign(exercise, values);
      else ctx.data.exercises.push({ id: crypto.randomUUID(), ...values, standard: true });
      close(); ctx.commit(true);
    };
    const remove = () => {
      const used = [...ctx.data.workouts, ctx.data.active].some((w) => w?.entries.some((e) => e.exerciseId === exercise.id));
      if (used) exercise.archived = true; // alte Trainings brauchen die Muskelzuordnung
      else ctx.data.exercises = ctx.data.exercises.filter((e) => e !== exercise);
      close(); ctx.commit(true);
    };
    const stage = h('div', { class: 'stage low' });
    const view = () => Object.fromEntries(Object.entries(role).map(([id, r]) => { const [text, kind, say] = ROLES[r]; return [id, { color: ROLE_COLOR[kind], text, tone: kind, say }]; }));
    // Tippen schaltet weiter: Haupt, Hilft, nicht beteiligt
    renderStage(stage, { view, selected: null, start: having(2)[0], muted: true, onSelect: (id) => { role[id] = { 0: 2, 2: 1, 1: 0 }[role[id]]; } });
    return [field('Name', name), h('p', { class: 'label' }, 'Welche Muskeln arbeiten?'),
      h('p', { class: 'muted' }, 'Einmal tippen: Hauptmuskel, zählt voll. Zweimal: Hilfsmuskel, zählt halb.'), stage, error,
      h('button', { type: 'button', class: 'primary wide', onclick: save }, 'Speichern'),
      ...(exercise ? [h('button', { type: 'button', class: 'danger wide', onclick: remove }, 'Übung löschen'), h('p', { class: 'muted' }, 'Gespeicherte Trainings bleiben erhalten.')] : [])];
  });
}
