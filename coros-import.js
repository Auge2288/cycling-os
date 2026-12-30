// Holt alle Aktivitäten monatsweise. Kennt weder Oberfläche noch Speicherort, deshalb mit erfundenen Antworten prüfbar.
import * as read from './coros-data.js';
import { kindOf } from './activities.js';

const E_BIKE = [202, 205];
const SAVE_EVERY = 10; // so viele neue Einheiten gehen bei einem Abbruch höchstens verloren
const pad = (n) => String(n).padStart(2, '0');
const compact = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

// Fehler, die den ganzen Abruf betreffen. Alles andere gilt nur für die eine Einheit.
const fatal = (e) => e.code === 'login' || e instanceof TypeError || e.name === 'TimeoutError';

// Rekorde sind ein Zusatz: Lehnt Coros ab oder kommt nichts Lesbares, bleiben die alten stehen.
export async function fetchRecords(ask, save) {
  let text = '';
  try { text = await ask('queryPersonalRecords', { sport: 'cycle' }); } catch (e) { if (fatal(e)) throw e; }
  const records = read.readRecords(text);
  if (records) await save(records);
}

// Das Gewicht ist ebenfalls ein Zusatz: Ohne lesbaren Wert bleibt der bisherige Verlauf.
export async function fetchWeight(ask, save) {
  let text = '';
  try { text = await ask('queryUserInfo', {}); } catch (e) { if (fatal(e)) throw e; }
  const kg = read.readWeight(text);
  if (kg !== null) await save(kg);
}

export async function collect({ store, ask, save, now, show, stopped, months, onMonth = () => {} }) {
  // Mehr als 100 Treffer liefert eine Abfrage nicht zuverlässig, deshalb den Zeitraum halbieren.
  const between = async (from, to) => {
    const text = await ask('querySportRecords', { startDate: compact(from), endDate: compact(to), limit: 100 }), list = read.readActivities(text);
    if (list.length < 100 || compact(from) === compact(to)) return { list, tours: read.readTours(text) };
    const middle = new Date((from.getTime() + to.getTime()) / 2), next = new Date(middle); next.setDate(next.getDate() + 1);
    const a = await between(from, middle), b = await between(next, to);
    return { list: [...a.list, ...b.list], tours: [...a.tours, ...b.tours] };
  };
  const put = (key, item) => { store[key] = [...store[key].filter((x) => x.id !== item.id), item].sort((a, b) => a.at - b.at); };
  const today = new Date(now);
  for (let i = 0; i < months; i++) {
    const first = new Date(today.getFullYear(), today.getMonth() - i, 1, 12), end = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12), key = `${first.getFullYear()}-${pad(first.getMonth() + 1)}`;
    if (store.done[key]) continue;
    show(`Monat ${i + 1} von ${months} wird geholt …`);
    const { list, tours } = await between(first, end > today ? today : end), have = new Map(store.list.map((x) => [x.id, x]));
    let fresh = 0, open = 0;
    for (const [k, item] of list.entries()) {
      if (stopped()) return;
      if (have.has(item.id) && !have.get(item.id).open) continue;
      show(`Monat ${i + 1} von ${months}, Einheit ${k + 1} von ${list.length}`);
      const args = { labelId: item.id.slice(6), sportType: item.type }, kind = kindOf(item.type);
      let detail = '', failed = false;
      const get = async (name) => { try { return await ask(name, args); } catch (e) { if (fatal(e)) throw e; failed = true; return ''; } };
      detail = await get('queryActivitySummary');
      const full = { ...item, ...read.readEffort(detail), ...(kind === 'strength' ? { sets: read.readSets(await get('queryActivityLapData')) } : {}) };
      if (failed) { full.open = true; open++; }
      if (stopped()) return;
      put('list', full);
      const tour = kind === 'ride' && !E_BIKE.includes(item.type) && tours.find((t) => t.id === item.id);
      if (tour) put('tours', { ...tour, ...read.readDetails(detail) });
      if (++fresh % SAVE_EVERY === 0) await save();
    }
    if (stopped()) return;
    // Was bei Coros gelöscht wurde, verschwindet auch hier. Eine leere Antwort löscht nichts.
    if (list.length) {
      const ids = new Set(list.map((x) => x.id)), from = new Date(first).setHours(0, 0, 0, 0), to = new Date(first.getFullYear(), first.getMonth() + 1, 1).getTime();
      for (const name of ['list', 'tours']) store[name] = store[name].filter((x) => x.at < from || x.at >= to || ids.has(x.id));
    }
    if (i > 1 && !open) store.done[key] = true; // die letzten zwei Monate immer neu prüfen, Uhren synchronisieren manchmal spät
    if (i === months - 1) store.complete = true;
    await save(); onMonth();
  }
  store.complete = true;
}
