// Hält die App mit Coros aktuell: Gesundheitswerte und alle Aktivitäten. Jeder Teil wird einzeln geholt und sofort gespeichert.
import * as coros from './coros.js';
import * as read from './coros-data.js';
import { collect, fetchDetails, fetchRecords, fetchWeight } from './coros-import.js';
import { dayKey } from './model.js';
import { dayName } from './dom.js';
import { dropTraces, loadDetails, saveActivities, saveDetails, saveRecords, saveTours, saveTrace } from './store.js';

const LAST = 'coros-last'; // letzter vollständiger Abruf; gehört zur Verbindung dieses Geräts, nicht in die Sicherung
const PAUSE = 2 * 60000; // beim Öffnen und Zurückkehren
const EVERY = 30 * 60000; // solange die App offen ist
const MONTHS = 14, HEALTH_DAYS = 90, HEALTH_UPDATE = 14, BLOCK_DAYS = 30;
const state = { busy: false, progress: '', error: '', note: '', cut: false, tried: 0 };

export const lastSync = () => Number(localStorage.getItem(LAST)) || null;
const clock = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
export const connected = coros.isConnected;
export const busy = () => state.busy;
export const statusText = () => (state.busy ? state.progress : state.error
  || (lastSync() ? `Zuletzt vollständig abgerufen: ${dayName(lastSync(), Date.now())}, ${clock(lastSync())} Uhr${state.note}` : connected() ? 'Mit Coros verbunden, noch nichts vollständig abgerufen' : 'Nicht mit Coros verbunden'));
export const hasError = () => !state.busy && Boolean(state.error);
const paint = () => document.querySelectorAll('[data-coros]').forEach((el) => { el.textContent = statusText(); el.classList.toggle('error', hasError()); });
const show = (text) => { state.progress = text; paint(); };

function explain(e) {
  if (e.code === 'login') return 'Die Coros-Anmeldung ist abgelaufen. Verbinde die App in den Einstellungen neu.';
  if (e instanceof TypeError || e.name === 'TimeoutError') return 'Coros ist gerade nicht erreichbar. Was schon da ist, bleibt erhalten.';
  return `Der Abruf von Coros hat nicht geklappt (${e.message}). Was schon da ist, bleibt erhalten.`;
}

// Fällt ein Teil aus, laufen die anderen weiter. Liefert die Namen der ausgefallenen Teile.
async function health(ctx, ask, span) {
  const failed = new Set();
  const sources = [
    ['Ruhepuls und Stress', 'queryDailyHealthData', (t) => ({ rhr: read.readHeart(t), stress: read.readStress(t) })],
    ['Schlaf', 'querySleepOverview', (t) => ({ sleep: read.readSleep(t), ...read.readNights(t) })],
    ['HRV', 'querySleepHrv', (t) => ({ hrv: read.readHrv(t) })],
  ];
  for (let from = 0; from < span; from += BLOCK_DAYS) {
    const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return dayKey(d).replaceAll('-', ''); };
    const range = { startDate: day(Math.min(span, from + BLOCK_DAYS - 1)), endDate: day(from) };
    for (const [name, tool, parse] of sources) {
      show(`${name} wird geholt …`);
      try { const values = parse(await ask(tool, range)); if (state.cut) return failed; read.mergeDays(ctx.data, values); } catch (e) {
        if (e.code === 'login' || e instanceof TypeError || e.name === 'TimeoutError') throw e;
        failed.add(name);
      }
    }
    ctx.commit();
  }
  return failed;
}

// Sekundendaten der Radtouren. Jede Tour wird nur einmal geholt, gespeichert werden Auswertung und Verlauf, keine Orte.
async function details(activities, stopped, ctx) {
  const tours = new Map(activities.tours.map((t) => [t.id, t])), rides = activities.list.filter((x) => tours.has(x.id)).map((x) => ({ id: x.id, at: x.at, type: x.type, power: Boolean(tours.get(x.id).watts) })), known = await loadDetails();
  return fetchDetails({ rides, details: known, show, stopped, evaluate: window.CyclingOS.detail, keep: saveTrace, drop: dropTraces, save: async () => { await saveDetails(known); await ctx.reloadRides(); },
    download: async (labelId, sportType) => read.readFile(await coros.callTool('downloadActivityFitFiles', { labelId, sportType })) });
}

export async function sync(ctx, force = false) {
  if (ctx.demo || state.busy || !connected() || (!force && Date.now() - state.tried < PAUSE)) return;
  state.busy = true; state.cut = false; state.error = ''; state.note = ''; state.tried = Date.now(); show('Werte werden von Coros geholt …');
  const { data, activities } = ctx, stopped = () => state.cut || ctx.data !== data, started = Date.now();
  try {
    const ask = async (name, args) => read.unwrap(await coros.callTool(name, args));
    await coros.connect();
    const failed = await health(ctx, ask, activities.health ? HEALTH_UPDATE : HEALTH_DAYS);
    if (stopped()) return;
    if (!failed.size) activities.health = true;
    await fetchWeight(ask, async (kg) => { if (!stopped() && read.noteWeight(data, kg, dayKey(Date.now()))) ctx.commit(); });
    if (stopped()) return;
    await fetchRecords(ask, async (records) => { if (!stopped()) await saveRecords(records); });
    if (stopped()) return;
    ctx.refresh();
    await collect({ store: activities, ask, now: started, months: MONTHS, show, stopped, onMonth: () => ctx.refresh(),
      save: async () => { const { tours, ...rest } = activities; await saveActivities(rest); await saveTours({ tours, done: {}, complete: activities.complete }); } });
    if (stopped()) return;
    const rest = await details(activities, stopped, ctx), rides = `${rest.open} ${rest.open === 1 ? 'Radtour' : 'Radtouren'}`;
    if (rest.limit) state.note = `. Neue Sekundendaten fehlen noch zu ${rides}: Coros gibt höchstens 50 am Tag frei, Torq holt sie nach und nach.`;
    else if (rest.open) failed.add(`Leistungsdaten zu ${rides}`);
    if (stopped()) return;
    const open = activities.list.filter((x) => x.open).length;
    if (failed.size || open) state.error = `Teilweise abgerufen. Es fehlen: ${[...failed, ...(open ? [`Details zu ${open} ${open === 1 ? 'Einheit' : 'Einheiten'}`] : [])].join(', ')}. Der nächste Abruf versucht es erneut.`;
    else localStorage.setItem(LAST, String(started));
  } catch (e) { if (!state.cut) state.error = explain(e); } finally {
    state.busy = false; show(''); ctx.refresh();
  }
}

// Eine Web-App darf im Hintergrund nichts abrufen. Deshalb: beim Öffnen, beim Zurückkehren und regelmäßig, solange sie offen ist.
export function schedule(ctx) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(ctx); });
  addEventListener('online', () => sync(ctx));
  setInterval(() => { if (!document.hidden && Date.now() - state.tried >= EVERY) sync(ctx); }, 60000);
}

export const login = async () => { location.href = await coros.startLogin(location.origin + location.pathname); };

// Nach der Rückkehr von Coros. Liefert true, wenn die Adresse dazugehörte.
export async function finish(search) {
  try { return await coros.finishLogin(search); } catch (e) { state.error = `Die Anmeldung bei Coros hat nicht geklappt (${e.message}).`; return true; }
}

export async function disconnect() {
  localStorage.removeItem(LAST); state.error = ''; state.cut = true; state.tried = 0;
  return coros.disconnect();
}
export const loginError = () => (connected() ? '' : state.error);
