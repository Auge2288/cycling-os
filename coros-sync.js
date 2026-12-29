// Holt HRV, Ruhepuls, Schlaf und Radfahrten der letzten 4 Wochen und trägt sie in die App-Daten ein.
import * as coros from './coros.js';
import * as read from './coros-data.js';
import { dayKey } from './model.js';
import { dayName } from './dom.js';
import { loadTours, saveTours } from './store.js';

const LAST = 'coros-last'; // gehört zur Verbindung dieses Geräts, nicht in die Sicherung
const BIKE = [200, 201, 202, 203, 204, 205, 299];
const PAUSE = 15 * 60000;
const state = { busy: false, progress: '', error: '', cut: false };

const last = () => Number(localStorage.getItem(LAST)) || 0;
const clock = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
export const connected = coros.isConnected;
export const statusText = () => (state.busy ? state.progress : state.error
  || (last() ? `Zuletzt von Coros abgerufen: ${dayName(last(), Date.now())}, ${clock(last())} Uhr` : 'Mit Coros verbunden, noch nichts abgerufen'));
export const hasError = () => !state.busy && Boolean(state.error);

const show = (text) => { state.progress = text; document.querySelectorAll('[data-coros]').forEach((el) => { el.textContent = statusText(); el.classList.toggle('error', hasError()); }); };

function explain(e) {
  if (e.code === 'login') return 'Die Coros-Anmeldung ist abgelaufen. Verbinde die App unter „Mehr“ neu.';
  if (e instanceof TypeError || e.name === 'TimeoutError') return 'Coros ist gerade nicht erreichbar. Was schon da ist, bleibt erhalten.';
  return `Der Abruf von Coros hat nicht geklappt (${e.message}). Du kannst Werte weiter von Hand eintragen.`;
}

// Touren aus 14 Monaten für den Bereich Rad. Jeder fertige Monat wird sofort gespeichert, ein Abbruch kostet also wenig.
const MONTHS = 14, NO_EBIKE = [200, 201, 203, 204, 299];
async function archive(ask, stopped) {
  const store = (await loadTours()) ?? { tours: [], done: {}, complete: false };
  const compact = (d) => dayKey(d).replaceAll('-', '');
  // Mehr als 100 Treffer liefert eine Abfrage nicht zuverlässig, deshalb den Zeitraum halbieren.
  const between = async (from, to) => {
    const list = read.readTours(await ask('querySportRecords', { startDate: compact(from), endDate: compact(to), sportTypeCodes: NO_EBIKE, limit: 100 }));
    if (list.length < 100 || compact(from) === compact(to)) return list;
    const middle = new Date((from.getTime() + to.getTime()) / 2), next = new Date(middle); next.setDate(next.getDate() + 1);
    return [...await between(from, middle), ...await between(next, to)];
  };
  for (let i = 0; i < MONTHS; i++) {
    const today = new Date(), first = new Date(today.getFullYear(), today.getMonth() - i, 1, 12), end = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12), key = dayKey(first).slice(0, 7);
    if (store.done[key]) continue;
    show(`Radarchiv: Monat ${i + 1} von ${MONTHS} wird geholt …`);
    const list = await between(first, end > today ? today : end), have = new Map(store.tours.map((t) => [t.id, t])), month = [];
    for (const [k, tour] of list.entries()) {
      if (stopped()) return;
      if (have.has(tour.id)) { month.push(have.get(tour.id)); continue; }
      show(`Radarchiv: Monat ${i + 1} von ${MONTHS}, Tour ${k + 1} von ${list.length}`);
      month.push({ ...tour, ...read.readDetails(await ask('queryActivitySummary', { labelId: tour.id.slice(6), sportType: Number(tour.type) })) });
    }
    if (stopped()) return;
    const from = first.setHours(0, 0, 0, 0), to = new Date(first.getFullYear(), first.getMonth() + 1, 1).getTime();
    store.tours = [...store.tours.filter((t) => t.at < from || t.at >= to), ...new Map(month.map((t) => [t.id, t])).values()].sort((a, b) => a.at - b.at);
    if (i > 1) store.done[key] = true; // die letzten zwei Monate immer neu prüfen, Uhren synchronisieren manchmal spät
    store.complete ||= i === MONTHS - 1;
    await saveTours(store);
  }
  if (!store.complete) { store.complete = true; await saveTours(store); }
}

export async function sync(ctx, force = false) {
  if (ctx.demo || state.busy || !connected() || (!force && Date.now() - last() < PAUSE)) return;
  state.busy = true; state.cut = false; state.error = ''; show('Werte werden von Coros geholt …');
  try {
    const { data } = ctx, now = Date.now(), from = new Date(now); from.setDate(from.getDate() - 28);
    const range = { startDate: dayKey(from).replaceAll('-', ''), endDate: dayKey(now).replaceAll('-', '') };
    const ask = async (name, args) => read.unwrap(await coros.callTool(name, args));
    await coros.connect();
    // Nacheinander, damit sich der Zugangsschlüssel nicht zweimal gleichzeitig erneuert.
    const rhr = read.readHeart(await ask('queryDailyHealthData', { ...range, metrics: 'heartRate' }));
    const sleep = read.readSleep(await ask('querySleepOverview', range));
    const hrv = read.readHrv(await ask('querySleepHrv', range));
    const found = read.readRides(await ask('querySportRecords', { ...range, sportTypeCodes: BIKE, limit: 100 }));
    const rides = read.newRides(ctx.data, found);
    for (const [i, ride] of rides.entries()) {
      show(`Fahrt ${i + 1} von ${rides.length} wird geholt …`);
      const load = read.readLoad(await ask('queryActivitySummary', { labelId: ride.id.slice(6), sportType: ride.sportType }));
      ride.intensity = read.rideIntensity(load, ride.minutes);
    }
    if (state.cut || ctx.data !== data) return; // inzwischen getrennt oder Daten ersetzt
    // Erst jetzt eintragen: Bricht der Abruf ab, bleibt alles, wie es war.
    read.mergeDays(ctx.data, { rhr, sleep, hrv });
    ctx.data.rides.push(...read.newRides(ctx.data, rides).map(({ id, at, minutes, intensity }) => ({ id, at, minutes, intensity })));
    if (![rhr, sleep, hrv].some((values) => Object.keys(values).length) && !found.length) throw new Error('keine lesbaren Werte');
    ctx.commit();
    await archive(ask, () => state.cut || ctx.data !== data);
    if (state.cut || ctx.data !== data) return;
    localStorage.setItem(LAST, String(now));
  } catch (e) { if (!state.cut) state.error = explain(e); } finally {
    state.busy = false; show(''); ctx.refresh();
  }
}

export const login = async () => { location.href = await coros.startLogin(location.origin + location.pathname); };

// Nach der Rückkehr von Coros. Liefert true, wenn die Adresse dazugehörte.
export async function finish(search) {
  try { return await coros.finishLogin(search); } catch (e) { state.error = `Die Anmeldung bei Coros hat nicht geklappt (${e.message}).`; return true; }
}

export async function disconnect() {
  localStorage.removeItem(LAST); state.error = ''; state.cut = true;
  return coros.disconnect();
}
export const loginError = () => (connected() ? '' : state.error);
