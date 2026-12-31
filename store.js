import { MUSCLES } from './model.js';
import { STARTER_EXERCISES, OLD_NAMES } from './exercises.js';

export const VERSION = 2;
export const emptyData = () => ({
  version: VERSION, exercises: structuredClone(STARTER_EXERCISES),
  workouts: [], rides: [], days: [], soreness: [], learningSince: 0, active: null,
  ignoredRides: [], // gelöschte Coros-Fahrten, die nicht wiederkommen sollen
  weights: [], // { day, kg }, nur bei Änderungen. Coros kennt keinen Verlauf, deshalb gehört er in die Sicherung.
});

// Hebt Daten der Version 1 an: ergänzt die Standardübungen, ohne eigene Namen, Muskeln oder Trainings zu ändern.
export function migrate(data) {
  if (data.version !== 1) return data;
  const starterIds = new Set(STARTER_EXERCISES.map((e) => e.id));
  // Selbst angelegte Übungen gehören zu deinen.
  const exercises = data.exercises.map((e) => (starterIds.has(e.id) ? { ...e } : { ...e, standard: true }));
  for (const wanted of STARTER_EXERCISES.filter((e) => e.standard)) {
    const sameName = exercises.find((e) => !e.archived && e.name.toLowerCase() === wanted.name.toLowerCase());
    const found = sameName ?? exercises.find((e) => e.id === wanted.id);
    if (!found) { exercises.push(structuredClone(wanted)); continue; }
    if (found.name === OLD_NAMES[found.id]) found.name = wanted.name;
    found.standard = true;
    if (wanted.perSide) found.perSide = true;
    delete found.archived;
  }
  return { ...data, version: VERSION, exercises };
}

let opening = null;
const open = () => (opening ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('kraft-app', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('app');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { opening = null; reject(request.error); };
}));

export async function load() {
  const db = await open();
  const stored = await new Promise((resolve, reject) => {
    const request = db.transaction('app').objectStore('app').get('data');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return stored ? { weights: [], ...migrate(stored) } : emptyData();
}

// Radarchiv und Einstellungen von Cycling OS liegen getrennt, damit Erholung und Sicherung unverändert bleiben.
const extra = async (mode, run) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('app', mode), request = run(tx.objectStore('app'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
};
export const loadTours = () => extra('readonly', (s) => s.get('tours'));
// Vom Nutzer eingetragene FTP, sonst null. Die Vorbelegung im Formular ist kein Eintrag.
export const loadFtp = async () => (await extra('readonly', (s) => s.get('cycling-profile')))?.ftp ?? null;
export const saveTours = (archive) => extra('readwrite', (s) => s.put(archive, 'tours'));
export const saveRecords = (records) => extra('readwrite', (s) => s.put(records, 'cycling-records'));
// Alle Aktivitäten von Coros. Eigener Schlüssel, weil sie sich jederzeit neu holen lassen und nicht in die Sicherung gehören.
export const loadActivities = async () => ({ list: [], done: {}, complete: false, ...await extra('readonly', (s) => s.get('activities')) });
export const saveActivities = (value) => extra('readwrite', (s) => s.put(value, 'activities'));
// Aus Garmin-Dateien Gelesenes. Lässt sich aus den Dateien neu einlesen und gehört deshalb nicht in die Sicherung.
export const loadGarmin = () => extra('readonly', (s) => s.get('garmin'));
export const saveGarmin = (value) => extra('readwrite', (s) => (value ? s.put(value, 'garmin') : s.delete('garmin')));
// Auswertungen der Sekundendaten je Radtour, ohne Standorte. Lassen sich jederzeit neu von Coros holen.
export const loadDetails = async () => (await extra('readonly', (s) => s.get('cycling-details'))) ?? {};
export const saveDetails = (value) => extra('readwrite', (s) => s.put(value, 'cycling-details'));
// Verlauf je Tour einzeln, damit der Start schnell bleibt. Er wird erst beim Öffnen der Tour gelesen.
const TRACE = 'cycling-trace:';
export const saveTrace = (id, trace) => extra('readwrite', (s) => s.put(trace, TRACE + id));
export const loadTrace = (id) => extra('readonly', (s) => s.get(TRACE + id));
export const dropTraces = (ids) => extra('readwrite', (s) => { ids.forEach((id) => s.delete(TRACE + id)); });
// Reihenfolge der Karten je Bereich, ohne Rad
export const loadLayout = async () => (await extra('readonly', (s) => s.get('layout'))) ?? {};
export const saveLayout = (value) => extra('readwrite', (s) => s.put(value, 'layout'));
export const clearCycling = () => extra('readwrite', (s) => { ['activities', 'tours', 'cycling-files', 'cycling-profile', 'cycling-photo', 'cycling-records', 'cycling-layout', 'cycling-details', 'layout', 'garmin'].forEach((key) => s.delete(key)); s.delete(IDBKeyRange.bound(TRACE, `${TRACE}\uffff`)); });

export async function save(data) {
  const copy = structuredClone(data); // Stand zum Zeitpunkt des Aufrufs
  const db = await open();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('app', 'readwrite');
    tx.objectStore('app').put(copy, 'data');
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const toBackup = (data) => JSON.stringify({ app: 'kraft-app', ...data }, null, 1);

const num = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const text = (v) => typeof v === 'string' && v.length > 0 && v.length <= 100;
const list = (v, check) => Array.isArray(v) && v.every((x) => x && typeof x === 'object' && check(x));
const muscles = (v) => Array.isArray(v) && v.every((id) => Object.hasOwn(MUSCLES, id));
const time = (v) => num(v, 0, 8.64e15);
const isWorkout = (w) => text(w.id) && time(w.at) && list(w.entries, (e) =>
  text(e.exerciseId) && (e.rir === null || num(e.rir, 0, 5)) && list(e.sets, (s) => num(s.weight, 0, 2000) && num(s.reps, 0, 1000)));

// Prüft eine Sicherungsdatei vollständig, bevor sie vorhandene Daten ersetzt.
export function parseBackup(content) {
  let raw;
  try { raw = JSON.parse(content); } catch { throw new Error('Die Datei ist keine gültige Sicherung.'); }
  if (raw?.app !== 'kraft-app') throw new Error('Die Datei stammt nicht aus dieser App.');
  if (![1, VERSION].includes(raw.version)) throw new Error('Diese Version der Sicherung wird nicht unterstützt.');
  const optional = (v, min, max) => v === undefined || num(v, min, max);
  const flag = (v) => v === undefined || typeof v === 'boolean';
  const valid = list(raw.exercises, (e) => text(e.id) && text(e.name) && muscles(e.primary) && muscles(e.secondary) && [e.standard, e.perSide, e.archived].every(flag))
    && list(raw.workouts, (w) => isWorkout(w) && w.entries.every((e) => e.rir !== null))
    && list(raw.rides, (r) => text(r.id) && time(r.at) && num(r.minutes, 1, 1440) && ['easy', 'medium', 'hard'].includes(r.intensity))
    && list(raw.days, (d) => /^\d{4}-\d\d-\d\d$/.test(d.day) && optional(d.hrv, 1, 400) && optional(d.rhr, 20, 200) && optional(d.sleep, 0, 24) && optional(d.score, 1, 100) && optional(d.deep, 0, 100) && optional(d.rem, 0, 100) && optional(d.awake, 0, 720) && optional(d.stress, 1, 100) && [undefined, 'bad', 'ok', 'good'].includes(d.feel)
      && (d.auto === undefined || (Array.isArray(d.auto) && d.auto.every((k) => ['hrv', 'rhr', 'sleep', 'score', 'deep', 'rem', 'awake', 'stress'].includes(k)))))
    && list(raw.soreness, (s) => time(s.at) && s.values && Object.entries(s.values).every(([id, v]) => Object.hasOwn(MUSCLES, id) && [0, 1, 2, 3].includes(v)))
    && time(raw.learningSince) && (raw.active === null || isWorkout(raw.active))
    && (raw.ignoredRides === undefined || (Array.isArray(raw.ignoredRides) && raw.ignoredRides.every(text)))
    && (raw.weights === undefined || list(raw.weights, (w) => /^\d{4}-\d\d-\d\d$/.test(w.day) && num(w.kg, 30, 250)));
  if (!valid) throw new Error('Die Sicherung ist beschädigt. Deine Daten wurden nicht verändert.');
  const { version, exercises, workouts, rides, days, soreness, learningSince, active, ignoredRides = [], weights = [] } = raw;
  return migrate({ version, exercises, workouts, rides, days, soreness, learningSince, active, ignoredRides, weights: weights.map(({ day, kg }) => ({ day, kg })) });
}

// Verbindet den Gewichtsverlauf dieses Geräts mit dem einer Sicherung. Am selben Tag gilt der eigene Wert.
export function mergeWeights(own = [], other = []) {
  const days = new Map([...other, ...own].map((w) => [w.day, w]));
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).filter((w, i, all) => i === 0 || all[i - 1].kg !== w.kg);
}
