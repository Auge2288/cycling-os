// Karte „Garmin“ unter Mehr: liest Dateien ein, die der Nutzer selbst heruntergeladen hat. Keine Verbindung, kein Netz.
import { card, h, confirmDialog, dayName } from './dom.js';
import { saveGarmin } from './store.js';
import { emptyGarmin, mergeGarmin, readGarmin } from './garmin-files.js';

const NAME = { hrv: 'HRV', rhr: 'Ruhepuls', sleep: 'Schlaf', score: 'Schlafwert', stress: 'Stress' };
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const contents = ({ list, days }) => [list.length && count(list.length, 'Einheit', 'Einheiten'), ...Object.entries(NAME).map(([key, name]) => days[key] && `${name} an ${count(Object.keys(days[key]).length, 'Tag', 'Tagen')}`)].filter(Boolean).join(', ');
let result = null, busy = false; // übersteht das Neuzeichnen der Ansicht

export function garminSection(ctx) {
  const section = (...parts) => card({ title: 'Garmin', icon: 'watch', at: [100, 549, 430, 321] }, ...parts);
  if (ctx.demo) return section(h('p', { class: 'muted' }, 'In den Beispieldaten nicht verfügbar.'));
  const { garmin } = ctx, any = garmin.readAt !== null, note = h('p', { class: `muted ${result?.bad ? 'error' : ''}`, id: 'garmin-note', role: 'status' }, result?.text ?? '');
  const show = (text) => { const el = document.getElementById('garmin-note'); if (el) { el.className = 'muted'; el.textContent = text; } };
  const keep = async (value) => { await saveGarmin(value); ctx.garmin = value ?? emptyGarmin(); await ctx.refresh(); };

  const read = async (files) => {
    busy = true; button.disabled = true;
    try {
      const found = await readGarmin(files, { now: Date.now(), os: window.CyclingOS, show }), text = contents(found), { problems } = found;
      const trouble = problems.length ? `Nicht gelesen: ${problems.slice(0, 3).join(' ')}${problems.length > 3 ? ` Dazu ${problems.length - 3} weitere.` : ''}` : '';
      result = { bad: !text, text: [text ? `Eingelesen: ${text}.` : !trouble && 'Nichts aus den letzten 14 Monaten gefunden.', trouble].filter(Boolean).join(' ') };
      busy = false;
      if (text) await keep(mergeGarmin(ctx.garmin, found, Date.now())); else await ctx.refresh();
    } catch { busy = false; result = { bad: true, text: 'Die Daten konnten nicht gespeichert werden. Vielleicht ist der Speicher voll.' }; await ctx.refresh(); }
  };
  // Ohne accept: iOS kennt die Endung .fit nicht und würde solche Dateien ausgrauen.
  const input = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { const files = [...input.files]; input.value = ''; if (files.length) read(files); } });
  const button = h('button', { type: 'button', class: 'primary wide', disabled: busy, onclick: () => input.click() }, 'Garmin-Dateien einlesen');

  // Nur wenn beide Uhren Tageswerte haben, gibt es etwas zu wählen.
  const both = Object.keys(garmin.days).length > 0 && ctx.data.days.some((d) => d.auto?.length), { source } = ctx.joined();
  const pick = (id, name) => h('button', { type: 'button', 'aria-pressed': `${source === id}`, onclick: () => keep({ ...garmin, main: id }).catch(() => { result = { bad: true, text: 'Die Auswahl konnte nicht gespeichert werden.' }; ctx.render(); }) }, name);
  return section(h('p', { class: 'muted' }, 'Zusätzlich zu Coros. Du lädst Dateien bei Garmin herunter, Torq liest sie auf diesem Gerät. Es gibt keine Verbindung zu Garmin.'),
    h('p', {}, button), input, note,
    any && !result && h('p', { class: 'muted' }, `Gespeichert: ${contents(garmin) || 'nichts'}. Zuletzt eingelesen: ${dayName(garmin.readAt, Date.now())}.`),
    both && h('h3', { class: 'label' }, 'HRV, Ruhepuls, Schlaf und Stress von'), both && h('div', { class: 'segmented', role: 'group', 'aria-label': 'Quelle der Tageswerte' }, pick('coros', 'Coros'), pick('garmin', 'Garmin')),
    h('h3', { class: 'label' }, 'So bekommst du die Dateien'),
    h('p', { class: 'muted' }, 'Alles auf einmal: Im Garmin-Konto unter „Daten verwalten“ den Export anfordern. Garmin schickt dir einen Link per E-Mail, das kann einige Tage dauern. Die ZIP-Datei hier auswählen, nicht entpacken.'),
    h('p', { class: 'muted' }, 'Einzelnes Training: In Garmin Connect im Browser die Aktivität öffnen und über das Zahnrad die Originaldatei exportieren.'),
    any && h('button', { type: 'button', class: 'wide', onclick: () => confirmDialog('Garmin-Daten entfernen?', 'Alles aus Garmin-Dateien wird auf diesem Gerät gelöscht. Coros bleibt unverändert, und die Dateien kannst du neu einlesen.', 'Entfernen', () => { result = null; keep(null).catch(() => { result = { bad: true, text: 'Das Entfernen ist fehlgeschlagen.' }; ctx.render(); }); }) }, 'Garmin-Daten entfernen'));
}
