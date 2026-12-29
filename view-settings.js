import * as model from './model.js';
import { emptyData, parseBackup, toBackup, clearCycling } from './store.js';
import { card, rad, h, number, confirmDialog } from './dom.js';
import * as coros from './coros-sync.js';
import { thumb } from './stage.js';

async function share(data) {
  const name = `kraft-sicherung-${model.dayKey(Date.now())}.json`;
  const file = new File([toBackup(data)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] }) && navigator.maxTouchPoints > 0) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function corosSection(ctx) {
  const section = (...parts) => card({ title: 'Coros', icon: 'watch', at: [100, 84, 430, 360] }, ...parts, h('p', { class: 'muted', id: 'coros-note', role: 'status' }));
  if (ctx.demo) return section(h('p', { class: 'muted' }, 'In den Beispieldaten nicht verfügbar.'));
  const error = h('p', { class: 'error', role: 'alert' }, coros.loginError());
  if (!coros.connected()) {
    const button = h('button', { type: 'button', class: 'primary wide', onclick: async () => {
      button.disabled = true; error.textContent = '';
      try { await coros.login(); } catch { error.textContent = 'Coros ist gerade nicht erreichbar. Versuch es später noch einmal.'; button.disabled = false; }
    } }, 'Mit Coros verbinden');
    return section(h('p', { class: 'muted' }, 'Holt HRV, Ruhepuls, Schlaf und Radfahrten der letzten 4 Wochen, für den Bereich Rad auch deine Touren aus 14 Monaten. Du meldest dich auf der Seite von Coros an, dein Passwort sieht die App nicht. Orte und Strecken speichert sie nicht.'), button, error);
  }
  const cut = async () => {
    const revoked = await coros.disconnect(); ctx.render();
    if (!revoked) document.getElementById('coros-note').textContent = 'Der Zugang ist hier gelöscht. Coros hat den Widerruf aber nicht bestätigt.';
  };
  return section(h('p', { class: `muted ${coros.hasError() ? 'error' : ''}`, 'data-coros': true, role: 'status' }, coros.statusText()),
    h('p', { class: 'muted' }, 'Beim Öffnen holt die App neue Werte. Der erste Abruf kann einige Minuten dauern, lass die App dabei offen. Was du selbst einträgst, wird nicht überschrieben.'),
    h('button', { type: 'button', class: 'primary wide', onclick: () => coros.sync(ctx, true) }, 'Jetzt abrufen'),
    h('button', { type: 'button', class: 'wide', onclick: () => confirmDialog('Verbindung trennen?', 'Die App holt dann nichts mehr von Coros. Bereits geholte Werte und Fahrten bleiben erhalten.', 'Trennen', cut) }, 'Verbindung trennen'));
}

export function render(root, ctx) {
  const { factors } = model.buildRecovery(ctx.data);
  const message = h('p', { class: 'error', role: 'alert' });
  const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const [file] = input.files; input.value = '';
    if (!file) return;
    message.textContent = '';
    try {
      const data = parseBackup(await file.text());
      confirmDialog('Sicherung einlesen?', `Gespeicherte Trainings: ${data.workouts.length}, Fahrten: ${data.rides.length}. Deine jetzigen Daten werden ersetzt.`, 'Daten ersetzen', () => { ctx.data = data; ctx.commit(true); });
    } catch (e) { message.textContent = e.message; }
  } });
  root.replaceChildren(corosSection(ctx),
    card({ title: 'Sicherung', icon: 'save', at: [100, 459, 430, 290] }, h('p', { class: 'muted' }, 'Deine Daten liegen nur auf diesem Gerät. Sichere sie regelmäßig, zum Beispiel in iCloud Drive. Radtouren, Fahrerprofil und Foto sind nicht enthalten, Touren holst du neu von Coros oder aus deinen Dateien.'),
      h('button', { type: 'button', class: 'primary wide', onclick: () => share(ctx.data) }, 'Sicherung speichern'),
      h('button', { type: 'button', class: 'wide', onclick: () => input.click() }, 'Sicherung einlesen'), input, message),
    rad('profile', [545, 84, 428, 360]),
    card({ title: 'Radtouren und Foto', icon: 'bike', at: [545, 459, 428, 290] }, h('p', { class: 'muted' }, 'Lies Touren aus Strava, Garmin und anderen Apps ein: CSV, GPX, FIT oder JSON. Das Foto liegt als Hintergrund hinter der App und bleibt auf diesem Gerät.'), rad('pills')),
    card({ title: 'Erholungszeiten', icon: 'clock', at: [988, 84, 427, 971] }, h('p', { class: 'muted' }, 'So lange dauert es nach einem normalen Training, bis die Hälfte der Müdigkeit abgebaut ist. Dein Muskelkater-Check passt diese Schätzung an. Volumen, Intensität, RIR, Häufigkeit und Schlaf verändern sie für jedes Training; das siehst du unter „Heute“ beim jeweiligen Muskel.'),
      h('ul', { class: 'list' }, Object.entries(model.MUSCLES).map(([id, m]) => h('li', { class: 'pictured' }, thumb([id]), h('span', {}, m.name),
        h('span', { class: 'strong' }, `${number(m.halfLife * factors[id])} h`, factors[id] !== 1 && h('span', { class: 'muted' }, ` (Start ${m.halfLife} h)`))))),
      h('button', { type: 'button', class: 'wide', onclick: () => confirmDialog('Gelerntes zurücksetzen?', 'Alle Erholungszeiten beginnen wieder beim Startwert. Trainings bleiben erhalten.', 'Zurücksetzen', () => { ctx.data.learningSince = Date.now(); ctx.commit(true); }) }, 'Gelerntes zurücksetzen')),
    card({ title: 'Alle Daten löschen', icon: 'bin', at: [100, 764, 430, 291] }, h('p', { class: 'muted' }, 'Speichere vorher eine Sicherung, wenn du die Daten noch brauchst.'),
      h('button', { type: 'button', class: 'danger wide', onclick: () => confirmDialog('Alle Daten löschen?', 'Trainings, Fahrten, Werte, eigene Übungen, Radtouren, Fahrerprofil und Foto werden endgültig gelöscht. Eine Verbindung zu Coros wird getrennt.', 'Endgültig löschen', () => { coros.disconnect(); ctx.data = emptyData(); ctx.commit(true); clearCycling().then(ctx.reloadRides); }) }, 'Alles löschen')),
    card({ title: 'Hinweise', icon: 'info', at: [545, 764, 428, 291] }, h('p', { class: 'muted' }, 'Die Empfehlungen sind Schätzungen und kein medizinischer Rat.'),
      h('p', { class: 'muted note' }, 'Anatomie-Modell: BodyParts3D, © The Database Center for Life Science, Lizenz CC BY-SA 2.1 JP. Vereinfacht, teilweise ausgeblendet und neu eingefärbt.')));
}
