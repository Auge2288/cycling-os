// Aktivitäten von Coros: Art, Belastung, zählende Sätze und das Zusammenführen mit früheren Handeinträgen.
const HOUR = 3600000;
const SWITCH = 15; // Pause in Sekunden, unter der es nur ein Seitenwechsel war
const BLOCK = 180; // länger dauert kein einzelner Satz
export const SECONDS_PER_SET = 150; // Satz mit Pause, für Blöcke ohne einzelne Sätze

export function kindOf(type) {
  if (type === 402) return 'strength';
  if (type >= 200 && type < 300) return 'ride';
  if ([104, 105, 900].includes(type)) return 'walk';
  if (type >= 100 && type < 104) return 'run';
  if (type === 300 || type === 301) return 'swim';
  if (type === 700 || type === 701) return 'row';
  return 'other';
}
export const KIND_NAME = { strength: 'Krafttraining', ride: 'Radfahren', walk: 'Gehen', run: 'Laufen', swim: 'Schwimmen', row: 'Rudern', other: 'Andere Aktivität' };

// Trainingsbelastung von Coros. Fehlt sie, schätzt der Puls: eine Stunde bei 140 Schlägen entspricht 60.
export function loadOf({ load, minutes, hr }) {
  if (Number.isFinite(load)) return { value: load, measured: true };
  return { value: Number.isFinite(hr) ? minutes * (hr / 140) ** 2 : null, measured: false };
}

// Zählende Sätze: Seitenwechsel zusammengefasst, Fehlaufnahmen ausgelassen, lange Blöcke nach Dauer umgerechnet.
export function countSets(sets) {
  const rows = []; let pair = null;
  for (const set of sets ?? []) {
    if (set.reps === undefined && set.secs < SWITCH) continue;
    if (pair && set.rest !== null && set.rest < SWITCH && set.name === pair.name && set.kg === pair.kg) { pair.sides = 2; pair = null; continue; }
    const long = set.secs > BLOCK, row = { ...set, count: long ? Math.max(1, Math.round(set.secs / SECONDS_PER_SET)) : 1, guessed: long, sides: 1 };
    rows.push(row); pair = long ? null : row;
  }
  return rows;
}
// Eine Einheit ganz ohne Satzliste: nur die Dauer ist bekannt.
export const rowsOf = ({ sets, minutes }) => {
  const rows = countSets(sets);
  return rows.length || sets?.length ? rows : [{ name: null, count: Math.max(1, Math.round((minutes * 60) / SECONDS_PER_SET)), guessed: true, sides: 1 }];
};

// Frühere Handeinträge zählen nur, wenn Coros zur selben Zeit nichts aufgezeichnet hat. Gelöschte Fahrten bleiben gelöscht.
export function mergeSources(data, list) {
  const activities = list.filter((x) => !data.ignoredRides?.includes(x.id)), ids = new Set(activities.map((x) => x.id));
  const covered = (at, kind, slack) => activities.some((x) => kindOf(x.type) === kind && at >= x.at - slack && at <= x.end + slack);
  return { ...data, activities, workouts: data.workouts.filter((w) => !covered(w.at, 'strength', 2 * HOUR)), rides: data.rides.filter((r) => !ids.has(r.id) && !covered(r.at, 'ride', HOUR / 2)) };
}
