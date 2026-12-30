// Liest Dateien, die der Nutzer selbst bei Garmin heruntergeladen hat, und führt sie mit Coros zusammen.
// Alles bleibt auf dem Gerät, es gibt keine Netzaufrufe. Orte, Strecken und Profildaten werden nie übernommen.
import { RANGE } from './coros-data.js';
import { kindOf } from './activities.js';
import { dayKey } from './model.js';

const MONTHS = 14; // wie der Verlauf von Coros
const KEYS = Object.keys(RANGE);
export const emptyGarmin = () => ({ list: [], tours: [], days: {}, main: null, readAt: null });

// ---- ZIP. Liest nur das Verzeichnis und die gebrauchten Einträge, damit auch große Exporte auf dem iPhone gehen.
const view = async (blob, from, to) => new DataView(await blob.slice(from, to).arrayBuffer());
async function entries(blob) {
  const from = Math.max(0, blob.size - 65557), tail = await view(blob, from, blob.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--;
  if (at < 0) throw new Error('Die ZIP-Datei ist beschädigt oder unvollständig.');
  const count = tail.getUint16(at + 10, true), size = tail.getUint32(at + 12, true), start = tail.getUint32(at + 16, true);
  if (count === 65535 || start === 4294967295) throw new Error('Diese ZIP-Datei ist zu groß. Entpacke sie und lies die Teile einzeln ein.');
  const dir = await view(blob, start, start + size), found = [];
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > dir.byteLength || dir.getUint32(p, true) !== 0x02014b50) throw new Error('Die ZIP-Datei ist beschädigt oder unvollständig.');
    const n = dir.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, n));
    found.push({ name, method: dir.getUint16(p + 10, true), packed: dir.getUint32(p + 20, true), at: dir.getUint32(p + 42, true) });
    p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return found;
}
async function unpack(blob, { method, packed, at }) {
  const head = await view(blob, at, at + 30), from = at + 30 + head.getUint16(26, true) + head.getUint16(28, true), data = blob.slice(from, from + packed);
  if (method === 0) return data;
  if (method !== 8) throw new Error('Die ZIP-Datei ist verschlüsselt oder ungewöhnlich gepackt.');
  return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
}

// ---- Gesamtexport (JSON). Garmin beschreibt das Format nicht, die Namen stammen aus echten Exporten anderer Nutzer.
const DAILY = /(sleepData|healthStatusData|UDSFile).*\.json$/i;
const share = (part, total) => Math.round((part / total) * 100);
function readJson(text, put) {
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) return;
  const longest = {};
  for (const r of rows) {
    const day = typeof r?.calendarDate === 'string' ? r.calendarDate.slice(0, 10) : '';
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) continue;
    const deep = r.deepSleepSeconds ?? 0, rem = r.remSleepSeconds ?? 0, asleep = deep + rem + (r.lightSleepSeconds ?? 0);
    if (asleep > (longest[day] ?? 0)) {
      longest[day] = asleep;
      put('sleep', day, Math.round(asleep / 360) / 10); put('deep', day, share(deep, asleep)); put('rem', day, share(rem, asleep));
      put('awake', day, r.awakeSleepSeconds === undefined ? undefined : Math.round(r.awakeSleepSeconds / 60)); put('score', day, r.sleepScores?.overallScore);
    }
    put('hrv', day, Array.isArray(r.metrics) ? r.metrics.find((m) => m?.type === 'HRV')?.value : undefined);
    put('rhr', day, r.restingHeartRate);
    put('stress', day, r.allDayStress?.aggregatorList?.find((x) => x?.type === 'TOTAL')?.averageStressLevel);
  }
}

// ---- FIT. Nummern aus dem offiziellen FIT-Profil von Garmin.
const FIT_EPOCH = 631065600000, FILE = 0, SESSION = 18, REST_PULSE = 211, SET = 225, SLEEP = 346, HRV = 370;
const time = (v) => v * 1000 + FIT_EPOCH;
// Art der Aktivität in den Nummern von Coros, damit alle Rechnungen gleich bleiben.
function typeOf(sport, sub) {
  if (sub === 20) return 402;
  if (sport === 21 || (sport === 2 && [28, 47].includes(sub))) return 202;
  if (sport === 2) return sub === 6 ? 201 : 200;
  if (sport === 4 && sub === 14) return 701;
  return { 1: 100, 5: 300, 11: 900, 15: 700, 17: 104 }[sport] ?? 9999;
}
// Übungsgruppen von Garmin mit den Namen, die auch Coros verwendet. Was fehlt, zählt ohne Angabe.
const EXERCISE = { 0: 'bench press', 1: 'calf raise', 5: 'core', 6: 'crunch', 7: 'biceps curl', 8: 'deadlift', 9: 'chest fly', 10: 'hip thrust', 11: 'abduction', 12: 'kettlebell swing', 13: 'hyperextension', 14: 'lateral raise', 15: 'leg curl', 16: 'leg raise', 17: 'lunge', 19: 'plank', 21: 'pull-up', 22: 'push-up', 23: 'row', 24: 'shoulder press', 25: 'shoulders', 27: 'sit-up', 28: 'squat', 30: 'triceps extension' };
const ROMANIAN = [1, 4, 8, 11, 13, 14, 23, 24, 25, 32]; // gestreckte Beine oder rumänisch
const nameOf = (group, kind) => (group === 8 && ROMANIAN.includes(kind) ? 'romanian deadlift' : group === 15 && [2, 3, 4, 7, 9, 11, 12, 13].includes(kind) ? 'good morning' : group === 28 && kind === 0 ? 'leg press' : EXERCISE[group] ?? null);
function setsOf(messages) {
  const sets = []; let rest = 0;
  for (const m of messages) {
    if (m[5] === 0) { rest += (m[0] ?? 0) / 1000; continue; }
    if (m[5] !== 1 || m[7] === 31) continue; // 31: Aufwärmen
    const set = { name: nameOf(m[7], m[8]), reps: m[3], kg: m[4] === undefined ? undefined : Math.round((m[4] / 16) * 10) / 10, secs: Math.round((m[0] ?? 0) / 1000), rest: sets.length ? Math.round(rest) : null };
    sets.push(Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined))); rest = 0;
  }
  return sets;
}
function readFit(buffer, since, os, put, found) {
  const old = (m) => m[4] !== undefined && time(m[4]) < since;
  const all = os.fitMessages(buffer, [FILE, SESSION, REST_PULSE, SET, SLEEP, HRV], (global, m) => global === FILE && old(m)), of = (n) => all.filter((m) => m.global === n);
  if (of(FILE).some(old)) return;
  // Die Uhr legt die Nachtdatei nach dem Aufwachen an. Dieser Tag gilt.
  const made = of(FILE).find((m) => m[4])?.[4], dayOf = (m) => (m[253] ?? made ? dayKey(time(m[253] ?? made)) : '');
  for (const m of of(HRV)) put('hrv', dayOf(m), m[1] === undefined ? undefined : Math.round(m[1] / 128));
  for (const m of of(SLEEP)) put('score', dayOf(m), m[6]);
  for (const m of of(REST_PULSE)) put('rhr', dayOf(m), m[1] ?? m[0]);
  const sessions = of(SESSION).filter((s) => s[2] !== undefined);
  let ride = false;
  for (const s of sessions) {
    const at = time(s[2]), total = (s[7] ?? s[8] ?? 0) / 1000, type = typeOf(s[5], s[6]);
    if (!total || at < since) continue;
    const own = of(SET).filter((m) => m[254] === undefined || (time(m[254]) >= at && time(m[254]) <= at + total * 1000 + 60000)); // nur Sätze dieser Einheit
    found.list.push(Object.fromEntries(Object.entries({ id: `garmin-${at}`, at, end: at + total * 1000, type, minutes: Math.max(1, Math.round((s[8] ?? s[7]) / 60000)), km: s[9] ? s[9] / 100000 : undefined, hr: s[16], maxHr: s[17], kcal: s[11], sets: kindOf(type) === 'strength' ? setsOf(own) : undefined }).filter(([, v]) => v !== undefined)));
    if (kindOf(type) === 'ride' && type !== 202) ride = true;
  }
  if (ride) for (const t of os.parseFit(buffer, 'Garmin').tours) found.tours.push({ ...t, id: `garmin-${t.at}` });
}

// Liest beliebig viele Dateien. Was sich nicht lesen lässt, steht in problems und hält den Rest nicht auf.
export async function readGarmin(files, { now, os, show = () => {} }) {
  const from = new Date(now); from.setMonth(from.getMonth() - MONTHS);
  const since = from.getTime(), first = dayKey(since), days = {}, problems = [], activities = { list: [], tours: [] };
  let seen = 0;
  const put = (key, day, value) => { if (day >= first && Number.isFinite(value) && value >= RANGE[key][0] && value <= RANGE[key][1]) (days[key] ??= {})[day] = value; };
  const readOne = async (name, blob, label, depth = 0) => {
    if (/\.fit$/i.test(name)) { readFit(await blob.arrayBuffer(), since, os, put, activities); seen++; } else if (DAILY.test(name)) { readJson(await blob.text(), put); seen++; } else if (/\.zip$/i.test(name) && depth < 3) {
      const wanted = (await entries(blob)).filter((e) => !/(^|\/)(\._|__MACOSX)/.test(e.name) && (/\.(fit|zip)$/i.test(e.name) || DAILY.test(e.name)));
      for (const [i, entry] of wanted.entries()) {
        if (i % 25 === 0) { show(`${label}: ${i + 1} von ${wanted.length} …`); await new Promise((done) => setTimeout(done)); } // die Anzeige soll mitkommen
        try { await readOne(entry.name, await unpack(blob, entry), label, depth + 1); } catch { problems.push(`${entry.name.split('/').pop()}: nicht lesbar.`); }
      }
    } else throw new Error('Format nicht unterstützt. Möglich sind ZIP und FIT von Garmin.');
  };
  for (const file of files) {
    const before = seen, trouble = problems.length;
    show(`${file.name} wird gelesen …`);
    try { await readOne(file.name, file, file.name); if (seen === before && problems.length === trouble) throw new Error('Keine Garmin-Daten gefunden.'); } catch (e) { problems.push(`${file.name}: ${e instanceof SyntaxError ? 'kein gültiges JSON.' : e.message}`); }
  }
  const order = (list) => [...new Map(list.map((x) => [x.id, x])).values()].sort((a, b) => a.at - b.at);
  return { days, list: order(activities.list), tours: order(activities.tours), problems };
}

// ---- Zusammenführen
const join = (a, b) => [...new Map([...a, ...b].map((x) => [x.id, x])).values()].sort((x, y) => x.at - y.at);
export const mergeGarmin = (store, found, now) => ({ ...store, list: join(store.list, found.list), tours: join(store.tours, found.tours), readAt: now,
  days: Object.fromEntries(KEYS.filter((k) => store.days[k] || found.days[k]).map((k) => [k, { ...store.days[k], ...found.days[k] }])) });

// Dasselbe Training auf zwei Uhren: gleiche Art, und mindestens die Hälfte der kürzeren Aufnahme liegt in der anderen.
const twin = (a, b) => kindOf(a.type) === kindOf(b.type) && Math.min(a.end, b.end) - Math.max(a.at, b.at) >= Math.min(a.end - a.at, b.end - b.at) / 2;

// Liefert, womit die App rechnet. Die gespeicherten Daten bleiben unverändert.
// Tageswerte stammen immer nur aus einer Quelle: Jede Uhr misst anders, gemischt gäbe es falsche Ausschläge.
export function combine({ data, activities, garmin }) {
  const extra = garmin.list.filter((g) => !activities.list.some((c) => twin(c, g))), ids = new Set(extra.map((x) => x.id)), own = Object.keys(garmin.days).length > 0;
  const source = own && (garmin.main ?? (data.days.some((d) => d.auto?.length) ? 'coros' : 'garmin')) === 'garmin' ? 'garmin' : 'coros';
  const result = { source, data, activities: extra.length ? { ...activities, list: join(activities.list, extra), tours: join(activities.tours ?? [], garmin.tours.filter((t) => ids.has(t.id))) } : activities };
  if (source === 'coros') return result;
  const days = new Map(data.days.map((d) => { const rest = { ...d }; for (const key of d.auto ?? []) delete rest[key]; delete rest.auto; return [d.day, rest]; }));
  for (const [key, values] of Object.entries(garmin.days)) for (const [day, value] of Object.entries(values)) { const entry = days.get(day) ?? { day }; if (entry[key] === undefined) entry[key] = value; days.set(day, entry); }
  return { ...result, data: { ...data, days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)) } };
}
