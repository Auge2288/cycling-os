// Übersetzt die Textantworten von Coros in eigene Werte. Reine Funktionen ohne Netzzugriff.
// Orte und Strecken stehen in den Antworten, werden hier aber nie übernommen.
export const RANGE = { hrv: [1, 400], rhr: [20, 200], sleep: [0.1, 24], score: [1, 100], deep: [0, 100], rem: [0, 100], awake: [0, 720], stress: [1, 100] };

// Coros verpackt den Text zusätzlich als JSON-Zeichenkette.
export function unwrap(result) {
  const text = (result.content ?? []).map((c) => c.text ?? '').join('\n');
  if (result.isError) throw new Error('Coros hat die Abfrage abgelehnt.');
  try { const inner = JSON.parse(text); return typeof inner === 'string' ? inner : text; } catch { return text; }
}

// Dateiinhalt aus einer Antwort. Er bleibt im Speicher, die App legt keine Datei ab.
export function readFile(result) {
  const blob = !result?.isError && (result?.content ?? []).find((c) => c.resource?.blob)?.resource.blob;
  if (!blob) {
    const limit = /daily limit/i.test((result?.content ?? []).map((c) => c.text ?? '').join(' '));
    throw Object.assign(new Error('Coros hat keine Datei geliefert.'), limit ? { code: 'limit' } : {});
  }
  return Uint8Array.from(atob(blob), (c) => c.charCodeAt(0)).buffer;
}

const byDay = (pairs) => Object.fromEntries(pairs.filter(([, value]) => value !== null));

export const readHeart = (text) => byDay([...text.matchAll(/^--- (\d{4})(\d\d)(\d\d) ---$([\s\S]*?)(?=^--- |(?![\s\S]))/gm)]
  .map(([, y, m, d, block]) => { const rhr = block.match(/Test RHR: (\d+)/); return [`${y}-${m}-${d}`, rhr ? Number(rhr[1]) : null]; }));

// Schlafdauer ohne Wachzeit, Nickerchen zählen mit.
export const readSleep = (text) => byDay([...text.matchAll(/^(\d{4}-\d\d-\d\d)$([\s\S]*?)(?=^\d{4}-\d\d-\d\d$|(?![\s\S]))/gm)].map(([, day, block]) => {
  const time = block.match(/Daily Sleep: (?:(\d+)h)? ?(?:(\d+)min)?/);
  return [day, time && (time[1] || time[2]) ? Math.round((Number(time[1] ?? 0) + Number(time[2] ?? 0) / 60) * 10) / 10 : null];
}));

export const readHrv = (text) => byDay([...text.matchAll(/^(\d{4}-\d\d-\d\d):\s*\n\s*HRV Avg: (\d+)/gm)].map(([, day, hrv]) => [day, Number(hrv)]));

const nights = (text) => [...text.matchAll(/^(\d{4}-\d\d-\d\d)$([\s\S]*?)(?=^\d{4}-\d\d-\d\d$|(?![\s\S]))/gm)];
// Schlafwert von Coros, Anteil Tief- und REM-Schlaf in Prozent, Wachzeit in Minuten.
export function readNights(text) {
  const pick = (pattern) => byDay(nights(text).map(([, day, block]) => { const m = block.match(pattern); return [day, m ? Number(m[1]) : null]; }));
  const awake = byDay(nights(text).map(([, day, block]) => { const m = block.match(/^Awake Time: (?:(\d+)h ?)?(?:(\d+) ?min)?/m); return [day, m && (m[1] || m[2]) ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : null]; }));
  return { score: pick(/^Sleep Score: (\d+)/m), deep: pick(/^Deep Sleep Ratio: (\d+)%/m), rem: pick(/^REM Ratio: (\d+)%/m), awake };
}
export const readStress = (text) => byDay([...text.matchAll(/^--- (\d{4})(\d\d)(\d\d) ---$([\s\S]*?)(?=^--- |(?![\s\S]))/gm)]
  .map(([, y, m, d, block]) => { const x = block.match(/^Average Stress: (\d+)/m); return [`${y}-${m}-${d}`, x ? Number(x[1]) : null]; }));

// values: { hrv: { Tag: Wert }, rhr, sleep, … }. "auto" merkt sich, was von Coros stammt; von Hand Eingetragenes bleibt.
export function mergeDays(data, values) {
  for (const [key, days] of Object.entries(values)) {
    for (const [day, value] of Object.entries(days)) {
      if (!(value >= RANGE[key][0] && value <= RANGE[key][1])) continue;
      let entry = data.days.find((d) => d.day === day);
      if (entry && entry[key] !== undefined && !entry.auto?.includes(key)) continue;
      if (!entry) data.days.push(entry = { day });
      entry[key] = value;
      if (!entry.auto?.includes(key)) entry.auto = [...(entry.auto ?? []), key];
    }
  }
}

// ---- Touren für Cycling OS
const value = (text, pattern) => { const m = text.match(pattern); return m ? Number(m[1].replaceAll(',', '')) : undefined; };
const clock = (text) => text?.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
const known = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !Number.isNaN(v)));
const N = '([\\d,]+(?:\\.\\d+)?)';

export const readTours = (text) => text.split(/\n(?=\d+\. )/).slice(1).flatMap((block) => {
  const start = value(block, /startTimestamp=(\d+)/), end = value(block, /endTimestamp=(\d+)/), id = block.match(/LabelId: (\d+)/), type = block.match(/SportType: (\d+)/);
  const moving = clock(block.match(/Duration: ([\d:]+)/)?.[1]);
  if (!start || !end || !id || !type || !moving) return [];
  return [known({ id: `coros-${id[1]}`, at: start * 1000, type: type[1], source: 'Coros', km: value(block, new RegExp(`Distance: ${N} km`)), moving, total: end - start,
    kmh: value(block, new RegExp(`Average Speed: ${N} km/h`)), hr: value(block, /Avg HR: (\d+)/), kcal: value(block, new RegExp(`Calories: ${N}`)) })];
});

// Was nur die Zusammenfassung einer Tour enthält.
export const readDetails = (text) => known({
  total: clock(text.match(/^Total Time: ([\d:]+)/m)?.[1]), maxKmh: value(text, new RegExp(`^Max(?:imum)? Speed: ${N} km/h`, 'm')), maxHr: value(text, /^Max(?:imum)? Heart Rate: (\d+)/m),
  watts: value(text, new RegExp(`^(?:Average|Avg) Power: ${N}`, 'm')), np: value(text, new RegExp(`^(?:Normalized Power|NP)[^:\\n]*: ${N}`, 'm')), maxWatts: value(text, new RegExp(`^Max(?:imum)? Power: ${N}`, 'm')),
  cadence: value(text, new RegExp(`^(?:Average|Avg) Cadence: ${N}`, 'm')), maxCadence: value(text, new RegExp(`^Max(?:imum)? Cadence: ${N}`, 'm')), climb: value(text, new RegExp(`^Elevation Gain[^:\\n]*: ${N}`, 'm')),
});

// Persönliche Rekorde beim Radfahren. Aktivitätsnummern werden nicht übernommen. null heißt: nichts Lesbares.
// Aus dem Profil nur das Gewicht. Alles andere darin braucht die App nicht und behält sie nicht.
export function readWeight(text) {
  const kg = Math.round(Number(text.match(/^Weight: ([\d.]+) ?kg\s*$/m)?.[1]) * 10) / 10;
  return kg >= 30 && kg <= 250 ? kg : null;
}
// Coros nennt nur den heutigen Stand. Ein Eintrag entsteht deshalb nur, wenn er sich ändert. Liefert true bei einer Änderung.
export function noteWeight(data, kg, day) {
  if (data.weights?.at(-1)?.kg === kg) return false;
  const past = (data.weights ?? []).filter((w) => w.day !== day);
  data.weights = past.at(-1)?.kg === kg ? past : [...past, { day, kg }];
  return true;
}

export function readRecords(text) {
  const dated = (pattern, make) => [...text.matchAll(pattern)].map((m) => ({ ...make(m), at: new Date(`${m.at(-1)}T12:00`).getTime() }));
  const num = (v) => Number(v.replaceAll(',', '')), D = '[^\\n(]*\\((\\d{4}-\\d\\d-\\d\\d)', line = (body) => new RegExp(`^${body}${D}`, 'gm');
  const power = dated(line('(\\d+) s power: (\\d+) W'), (m) => ({ secs: Number(m[1]), watts: Number(m[2]) })).filter((x) => x.watts >= 1 && x.watts <= 2500).sort((a, b) => a.secs - b.secs);
  const fast = dated(line('Fastest (\\d+) km: ([\\d:]+)'), (m) => ({ km: Number(m[1]), secs: clock(m[2]) })).filter((x) => x.secs > 0).sort((a, b) => a.km - b.km);
  const [long] = dated(line(`Longest ride: ${N} km`), (m) => ({ value: num(m[1]) })), [climb] = dated(line(`Biggest climb: ${N} m`), (m) => ({ value: num(m[1]) }));
  return power.length || fast.length || long || climb ? known({ power, fast, long, climb }) : null;
}

// ---- Aktivitäten für Belastung und Muskeln
export const readActivities = (text) => text.split(/\n(?=\d+\. )/).slice(1).flatMap((block) => {
  const start = value(block, /startTimestamp=(\d+)/), end = value(block, /endTimestamp=(\d+)/), id = block.match(/LabelId: (\d+)/), type = value(block, /SportType: (\d+)/);
  const moving = clock(block.match(/Duration: ([\d:]+)/)?.[1]);
  if (!start || !end || end < start || !id || !type || !moving) return [];
  return [known({ id: `coros-${id[1]}`, at: start * 1000, end: end * 1000, type, minutes: Math.max(1, Math.round(moving / 60)), km: value(block, new RegExp(`Distance: ${N} km`)),
    hr: value(block, /Avg HR: (\d+)/), kcal: value(block, new RegExp(`Calories: ${N}`)) })];
});
export const readEffort = (text) => known({ load: value(text, /^Training Load: (\d+)/m), aerobic: value(text, /^Aerobic TE: ([\d.]+)/m), anaerobic: value(text, /^Anaerobic TE: ([\d.]+)/m), maxHr: value(text, /^Max(?:imum)? Heart Rate: (\d+)/m) });

// Zeilenarten der Satzliste: 14 Satz, 15 Pause, 16 Summe einer Übung, 17 Pause vor der nächsten Übung.
export function readSets(text) {
  let laps;
  try { laps = JSON.parse(text).lapGroups.flatMap((g) => g.laps); } catch { return null; }
  const sets = []; let rest = 0;
  for (const lap of laps) {
    if (lap.mode === 15 || lap.mode === 17) { rest += lap.time ?? 0; continue; }
    if (lap.mode !== 14 || lap.exerciseNameKey === 'Rest') continue;
    sets.push(known({ name: lap.exerciseNameKey ?? null, reps: lap.reps ?? undefined, kg: lap.weight ?? undefined, secs: Math.round(lap.time ?? 0), hr: lap.avgHr ?? undefined, rest: sets.length ? Math.round(rest) : null }));
    rest = 0;
  }
  return sets;
}
