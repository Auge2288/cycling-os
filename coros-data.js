// Übersetzt die Textantworten von Coros in eigene Werte. Reine Funktionen ohne Netzzugriff.
// Orte und Strecken stehen in den Antworten, werden hier aber nie übernommen.
const HOUR = 3600000;
const RANGE = { hrv: [1, 400], rhr: [20, 200], sleep: [0.1, 24] };

// Coros verpackt den Text zusätzlich als JSON-Zeichenkette.
export function unwrap(result) {
  const text = (result.content ?? []).map((c) => c.text ?? '').join('\n');
  if (result.isError) throw new Error('Coros hat die Abfrage abgelehnt.');
  try { const inner = JSON.parse(text); return typeof inner === 'string' ? inner : text; } catch { return text; }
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

export const readRides = (text) => text.split(/\n(?=\d+\. )/).slice(1).flatMap((block) => {
  const end = block.match(/endTimestamp=(\d+)/), time = block.match(/Duration: ([\d:]+)/), id = block.match(/LabelId: (\d+)/), type = block.match(/SportType: (\d+)/);
  if (!end || !time || !id || !type) return [];
  const minutes = Math.round(time[1].split(':').reduce((sum, part) => sum * 60 + Number(part), 0) / 60);
  return minutes >= 1 && minutes <= 1440 ? [{ id: `coros-${id[1]}`, at: Number(end[1]) * 1000, minutes, sportType: Number(type[1]) }] : [];
});

export const readLoad = (text) => { const load = text.match(/Training Load: (\d+)/); return load ? Number(load[1]) : null; };

// Coros' Trainingsbelastung ist persönlich; 100 je Stunde liegt etwa an der Schwelle. Ohne Wert gilt mittel.
export function rideIntensity(load, minutes) {
  if (load === null) return 'medium';
  const perHour = load / (minutes / 60);
  return perHour < 55 ? 'easy' : perHour < 100 ? 'medium' : 'hard';
}

// values: { hrv: { Tag: Wert }, rhr, sleep }. "auto" merkt sich, was von Coros stammt; von Hand Eingetragenes bleibt.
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

// Fahrten, die noch fehlen. Eine von Hand eingetragene Fahrt mit fast gleichem Ende ist dieselbe.
export function newRides({ rides, ignoredRides = [] }, found) {
  return found.filter((ride) => !ignoredRides.includes(ride.id) && !rides.some((r) => r.id === ride.id || (!r.id.startsWith('coros-') && Math.abs(r.at - ride.at) <= HOUR / 2)));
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
