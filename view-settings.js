import * as model from './model.js';
import { emptyData, mergeWeights, parseBackup, toBackup, clearCycling } from './store.js';
import { kindOf } from './activities.js';
import { card, rad, h, number, confirmDialog, dayName } from './dom.js';
import * as coros from './coros-sync.js';
import { garminSection } from './view-garmin.js';
import { emptyGarmin } from './garmin-files.js';
import { board } from './arrange.js';
import { facts } from './view-parts.js';

async function share(data) {
  const name = `trainings-sicherung-${model.dayKey(Date.now())}.json`;
  const file = new File([toBackup(data)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] }) && navigator.maxTouchPoints > 0) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function corosSection(ctx) {
  const section = (...parts) => card({ title: 'Coros', icon: 'watch', at: [100, 84, 430, 450] }, ...parts, h('p', { class: 'muted', id: 'coros-note', role: 'status' }));
  if (ctx.demo) return section(h('p', { class: 'muted' }, 'In den Beispieldaten nicht verfügbar.'));
  const error = h('p', { class: 'error', role: 'alert' }, coros.loginError());
  if (!coros.connected()) {
    const button = h('button', { type: 'button', class: 'primary wide', onclick: async () => {
      button.disabled = true; error.textContent = '';
      try { await coros.login(); } catch { error.textContent = 'Coros ist gerade nicht erreichbar. Versuch es später noch einmal.'; button.disabled = false; }
    } }, 'Mit Coros verbinden');
    return section(h('p', { class: 'muted' }, 'Holt Krafttraining, Radfahrten und alle anderen Aktivitäten aus 14 Monaten, dazu HRV, Ruhepuls, Schlaf und Stress aus 90 Tagen. Du meldest dich auf der Seite von Coros an, dein Passwort sieht die App nicht. Orte und Strecken speichert sie nicht.'), button, error);
  }
  const cut = async () => {
    const revoked = await coros.disconnect(); ctx.render();
    if (!revoked) document.getElementById('coros-note').textContent = 'Der Zugang ist hier gelöscht. Coros hat den Widerruf aber nicht bestätigt.';
  };
  return section(h('p', { class: `muted ${coros.hasError() ? 'error' : ''}`, 'data-coros': true, role: 'status' }, coros.statusText()),
    h('p', { class: 'muted' }, 'Die App holt neue Daten bei jedem Öffnen und alle 30 Minuten, solange sie offen ist. Im Hintergrund darf eine Web-App auf dem iPhone nichts abrufen. Der erste Abruf dauert einige Minuten.'),
    h('button', { type: 'button', class: 'primary wide', onclick: () => coros.sync(ctx, true) }, 'Jetzt abrufen'), coverage(ctx),
    h('button', { type: 'button', class: 'wide', onclick: () => confirmDialog('Verbindung trennen?', 'Die App holt dann nichts mehr von Coros. Bereits geholte Werte und Fahrten bleiben erhalten.', 'Trennen', cut) }, 'Verbindung trennen'));
}

// Zeigt je Datenart, wie aktuell sie ist und was fehlt.
function coverage({ data, activities }) {
  const now = Date.now(), from = model.dayKey(now - 28 * 86400000), days = data.days.filter((d) => d.day >= from), list = activities.list;
  const row = (name, value, note, bad) => h('li', { class: 'session' }, h('span', { class: 'strong' }, name), h('span', { class: `right ${bad ? 'missing' : ''}` }, value, h('span', { class: 'muted' }, note)));
  const day = (key, name) => { const known = days.filter((d) => Number.isFinite(d[key])).sort((a, b) => a.day.localeCompare(b.day)), last = known.at(-1); return row(name, last ? `zuletzt ${dayName(new Date(`${last.day}T12:00`).getTime(), now)}` : 'keine Werte', `${known.length} von 29 Tagen`, !last || last.day < model.dayKey(now - 86400000)); };
  const sport = (name, own) => { const found = list.filter((x) => own(kindOf(x.type))), without = found.filter((x) => !Number.isFinite(x.load)).length; return row(name, `${found.length} Einheiten`, without ? `${without} ohne Belastungswert` : found.length ? `zuletzt ${dayName(found.at(-1).end, now)}` : '', false); };
  return h('div', {}, h('h3', { class: 'label' }, 'Was angekommen ist'), h('ul', { class: 'list' }, sport('Krafttraining', (k) => k === 'strength'), sport('Radfahren', (k) => k === 'ride'), sport('Andere Aktivitäten', (k) => !['strength', 'ride'].includes(k)),
    day('hrv', 'HRV'), day('rhr', 'Ruhepuls'), day('sleep', 'Schlaf'), day('stress', 'Stress')), !activities.complete && h('p', { class: 'notice' }, 'Der Verlauf ist noch nicht vollständig. Der nächste Abruf macht weiter.'));
}

const METHOD = [
  ['Muskeln', 'Jeder Satz verteilt sich auf Muskeln. Kennt die Uhr die Übung, ist die Verteilung eng. Nennt sie nur einen Bereich, rechnet die App mit niedriger, wahrscheinlicher und hoher Beteiligung und zeigt die Spanne. Acht harte Sätze bringen einen Muskel auf 0 %.'],
  ['Was Coros nicht liefert', 'Wie nah du am Muskelversagen warst, deinen Muskelkater und deine FTP. Die App rechnet jeden Satz mit 1 bis 2 sauberen Wiederholungen in Reserve. Die FTP trägst du im Fahrerprofil ein.'],
  ['Allgemeine Erholung', 'HRV 35 %, Ruhepuls 20 %, Schlafdauer 20 %, Schlafwert 10 %, Belastung 10 %, Stress 5 %, jeweils gegen deine letzten 28 Tage. Fehlende Werte zählen nicht mit.'],
  ['Belastung', 'Kraft in Sätzen, Ausdauer in Trainingsbelastung von Coros. Beide werden mit deiner üblichen Woche verglichen und dann 60 zu 40 verbunden, nie über Minuten.'],
  ['Vorschlag fürs nächste Mal', 'Es zählen die Sätze mit dem höchsten Gewicht aus dem letzten Training. Torq schlägt eine Wiederholung mehr vor. Ab 12 Wiederholungen in allen diesen Sätzen steigt das Gewicht um 2,5 kg, unter 10 kg um 1 kg. Nach mehr als 3 Wochen Pause sind es etwa 10 % weniger, nach mehr als 8 Wochen gibt es keinen Vorschlag.'],
  ['Garmin-Dateien', 'Aktivitäten ergänzen Coros. Dasselbe Training auf zwei Uhren zählt einmal, dann gilt Coros. HRV, Ruhepuls, Schlaf und Stress stammen immer nur aus einer Quelle, weil jede Uhr anders misst. Den Belastungswert von Garmin übernimmt Torq nicht, seine Skala ist eine andere. Stattdessen schätzt es die Belastung aus Puls und Dauer.'],
  ['Gewicht und Watt pro Kilo', 'Torq fragt nur dein heutiges Gewicht ab und merkt sich jede Änderung mit dem Tag, an dem sie ankommt. Watt pro Kilo nimmt das Gewicht vom Tag des Rekords, davor den ältesten bekannten Wert mit „ca.“. Auf Erholung und Empfehlung wirkt das Gewicht nicht.'],
  ['Monatsrückblick', 'Der laufende Monat wird mit denselben Tagen des Vormonats verglichen, fertige Monate ganz. Schnitte brauchen mindestens 7 Tageswerte.'],
  ['Trainingsbereitschaft', '60 % Muskeln und 40 % allgemeine Erholung, weil Krafttraining Vorrang hat.'],
];
const BASIS = [
  ['Durch Studien gestützt', 'Je näher ein Satz am Muskelversagen endet, desto länger dauert die Erholung. Zu wenig Schlaf senkt die Leistung. Training nach HRV bringt höchstens einen kleinen Vorteil. Belegt ist jeweils die Richtung, nicht die genaue Zahl in dieser App.'],
  ['Übliche Faustregel', 'Kraftmaximum aus Gewicht und Wiederholungen, Ausdauerbasis über 42 und 7 Tage, Formbereiche beim Radfahren, FTP aus 95 % der besten 20 Minuten. Der Bereich von 80 bis 130 % der üblichen Woche ist verbreitet, aber umstritten.'],
  ['Deine Angabe', '1 bis 2 Wiederholungen in Reserve und deine FTP.'],
  ['Eigene Annahme', 'Halbwertszeit von 24 Stunden, acht Sätze bis 0 %, Verteilung auf die Muskeln, Grenzen bei 50 und 75 %, alle Gewichtungen, Trainingsbereitschaft, die Empfehlung selbst und die genauen Stufen beim Gewichtsvorschlag.'],
];

export function render(root, ctx) {
  const { factors } = ctx.analysis().recovery;
  const message = h('p', { class: 'error', role: 'alert' });
  const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const [file] = input.files; input.value = '';
    if (!file) return;
    message.textContent = '';
    try {
      const data = parseBackup(await file.text());
      confirmDialog('Sicherung einlesen?', `Tageswerte: ${data.days.length}, Handeinträge: ${data.workouts.length + data.rides.length}. Deine jetzigen Tageswerte und Einträge werden ersetzt, Aktivitäten von Coros bleiben.`, 'Daten ersetzen', () => { ctx.data = { ...data, weights: mergeWeights(ctx.data.weights, data.weights) }; ctx.commit(true); });
    } catch (e) { message.textContent = e.message; }
  } });
  board(root, ctx, 'more', 'columns', [['coros', corosSection(ctx)], ['garmin', garminSection(ctx)], ['profile', rad('profile', [545, 84, 428, 390]), 'Fahrerprofil'],
    ['method', card({ title: 'So wird gerechnet', icon: 'info', at: [988, 84, 427, 971] }, h('p', { class: 'muted' }, 'Die Ergebnisse sind Schätzungen, keine Messungen, und kein medizinischer Rat. Das Gesamtmodell ist nicht wissenschaftlich geprüft.'), ...[...METHOD, ...BASIS.map(([title, text]) => [`Wie gut belegt: ${title}`, text])].flatMap(([title, text]) => [h('h3', { class: 'h2 label' }, title), h('p', { class: 'muted' }, text)]),
      h('h3', { class: 'h2 label' }, 'Halbwertszeit der Ermüdung'), h('p', { class: 'muted' }, 'So lange dauert es nach einem normalen Training, bis die Hälfte abgebaut ist. Umfang, Häufigkeit, Vorermüdung und Schlaf verändern sie, dein Muskelkater-Check passt sie an.'),
      facts(Object.entries(model.MUSCLES).map(([id, m]) => [m.name, `${number(m.halfLife * factors[id])} h${factors[id] !== 1 ? ` (Start ${m.halfLife} h)` : ''}`])),
      h('button', { type: 'button', class: 'wide', onclick: () => confirmDialog('Gelerntes zurücksetzen?', 'Alle Erholungszeiten beginnen wieder beim Startwert. Trainings bleiben erhalten.', 'Zurücksetzen', () => { ctx.data.learningSince = Date.now(); ctx.commit(true); }) }, 'Gelerntes zurücksetzen'),
      h('p', { class: 'muted note' }, 'Anatomie-Modell: BodyParts3D, © The Database Center for Life Science, Lizenz CC BY-SA 2.1 JP. Vereinfacht, teilweise ausgeblendet und neu eingefärbt.'))],
    ['backup', card({ title: 'Sicherung', icon: 'save', at: [545, 489, 428, 290] }, h('p', { class: 'muted' }, 'Enthält Tageswerte, Gewicht, Muskelkater und frühere Handeinträge. Aktivitäten holst du jederzeit neu von Coros, Garmin-Daten aus deinen Dateien.'),
      h('button', { type: 'button', class: 'primary wide', onclick: () => share(ctx.data) }, 'Sicherung speichern'), h('button', { type: 'button', class: 'wide', onclick: () => input.click() }, 'Sicherung einlesen'), input, message)],
    ['photo', card({ title: 'Hintergrundfoto und Reserve-Import', icon: 'bike', at: [545, 794, 428, 261] }, h('p', { class: 'muted' }, 'Das Foto liegt hinter der App und bleibt auf diesem Gerät. Radtouren aus Dateien brauchst du nur, wenn Coros ausfällt.'), rad('pills'))],
    ['delete', card({ title: 'Alle Daten löschen', icon: 'bin', at: [100, 885, 430, 170] }, h('p', { class: 'muted' }, 'Löscht nur die Kopie auf diesem Gerät, bei Coros und Garmin bleibt alles erhalten.'),
      h('button', { type: 'button', class: 'danger wide', onclick: () => confirmDialog('Alle Daten löschen?', 'Aktivitäten, Tageswerte, Gewicht, Muskelkater, frühere Einträge, Fahrerprofil, Rekorde, Foto, Anordnung der Karten und eingelesene Garmin-Daten werden auf diesem Gerät endgültig gelöscht. Die Verbindung zu Coros wird getrennt.', 'Endgültig löschen', () => { coros.disconnect(); ctx.data = emptyData(); ctx.garmin = emptyGarmin(); ctx.layout = {}; ctx.activities = { list: [], tours: [], done: {}, complete: false }; ctx.commit(true); clearCycling().then(ctx.reloadRides); }) }, 'Alles löschen'))]]);
}
