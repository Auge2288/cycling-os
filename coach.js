// Leitet aus Erholung und Belastung ab, was heute sinnvoll ist. Kraft hat Vorrang, jeder Satz nennt seinen Grund.
import { MUSCLES } from './model.js';

const READY = 75, LIGHT = 55, WIDE = 35;
const REGIONS = {
  upper: { name: 'Oberkörper', main: ['chest', 'upperBack'], minor: ['shoulders', 'biceps', 'triceps'], plural: false },
  lower: { name: 'Beine', main: ['quads', 'hamstrings', 'glutes'], minor: ['calves', 'lowerBack'], plural: true },
};
const HEAD = {
  full: 'Ganzkörpertraining heute sinnvoll', upper: 'Oberkörpertraining heute sinnvoll', lower: 'Beintraining heute sinnvoll',
  ride: 'Leichtes Radfahren ist möglich', rest: 'Heute ist ein Ruhetag sinnvoll', none: 'Noch keine Empfehlung möglich',
};
const five = (v, up) => (up ? Math.ceil(v / 5) : Math.floor(v / 5)) * 5;
// Geschätztes immer als Spanne in Fünferschritten, damit keine falsche Genauigkeit entsteht.
export const span = ({ low, high }) => { const a = five(low, false), b = five(high, true); return a === b ? `${a}` : `${a} bis ${b}`; };

// Der schwächste Hauptmuskel zählt so viel wie der Schnitt. Ist die Schätzung unsicher, rückt der Wert zur Untergrenze.
function regionState(muscles, { main }) {
  const careful = main.map((id) => { const { percent, low, high, soreness } = muscles[id], wide = high - low > WIDE; return { id, wide, value: Math.min(wide ? (percent + low) / 2 : percent, soreness >= 3 ? 40 : soreness === 2 ? 65 : 100) }; });
  const values = careful.map((x) => x.value), mean = values.reduce((a, b) => a + b, 0) / values.length;
  return { value: (Math.min(...values) + mean) / 2, weakest: careful.reduce((a, b) => (b.value < a.value ? b : a)).id, wide: careful.some((x) => x.wide), next: Math.max(...main.map((id) => muscles[id].greenAt)), safe: Math.max(...main.map((id) => muscles[id].safeAt)) };
}

export function coach({ muscles, general, load, now, trainedToday, lastSync }) {
  const upper = regionState(muscles, REGIONS.upper), lower = regionState(muscles, REGIONS.lower), { score } = general, notes = [], reasons = [];
  const low = score !== null && score < 45, veryLow = score !== null && score < 35, over = load.level === 'high' || load.level === 'warn';
  const enough = over || (load.muscular.range && load.muscular.week >= load.muscular.range[1]);
  const can = (r, limit) => r.value >= limit, legsOk = can(lower, LIGHT) && !low;

  let pick, light = false;
  if (veryLow) pick = 'rest';
  else if (trainedToday) pick = 'rest';
  else if (enough || low) pick = legsOk && load.level !== 'warn' ? 'ride' : 'rest';
  else if (can(upper, READY) && can(lower, READY)) pick = 'full';
  else if (can(upper, READY)) pick = 'upper';
  else if (can(lower, READY)) pick = 'lower';
  else if (can(upper, LIGHT) || can(lower, LIGHT)) { light = true; pick = can(upper, LIGHT) && can(lower, LIGHT) ? 'full' : upper.value >= lower.value ? 'upper' : 'lower'; }
  else pick = legsOk ? 'ride' : 'rest';
  if (['full', 'upper', 'lower'].includes(pick) && score !== null && score < 60) light = true;

  const about = (key, state) => {
    const { name, plural } = REGIONS[key], muscle = muscles[state.weakest], limit = `${MUSCLES[state.weakest].name} geschätzt ${span(muscle)} %`;
    return can(state, READY) ? `${name} ${plural ? 'sind' : 'ist'} erholt.` : `${name} ${plural ? 'benötigen' : 'benötigt'} noch Regeneration: ${limit}.`;
  };
  if (trainedToday) reasons.push('Du hast heute schon Kraft trainiert.');
  reasons.push(about('lower', lower), about('upper', upper));
  if (score !== null) reasons.push(`Allgemeine Erholung ${Math.round(score)} von 100, ${score >= 70 ? 'gut' : score >= 45 ? 'mittel' : 'niedrig'}.`);
  if (load.muscular.range) reasons.push(`Letzte 7 Tage: ${load.muscular.week} Sätze, empfohlen sind ${load.muscular.range.join(' bis ')}.`);
  else if (load.total.index !== null) reasons.push(`Letzte 7 Tage: ${Math.round(load.total.index)} % deiner üblichen Belastung.`);

  if (light) notes.push('Nimm heute weniger Sätze oder leichtere Gewichte.');
  if (low || load.level === 'warn') notes.push('Intensive Belastung sollte heute vermieden werden.');
  if (enough) notes.push('Die aktuelle Wochenbelastung ist ausreichend.');
  if (upper.wide || lower.wide) notes.push(`Die Schätzung für ${upper.wide && lower.wide ? 'Oberkörper und Beine' : upper.wide ? 'den Oberkörper' : 'die Beine'} ist unsicher, deshalb rechnet der Rat dort vorsichtig.`);
  if (score === null) notes.push('Ohne allgemeine Erholung stützt sich der Rat nur auf Muskeln und Belastung.');
  if (!lastSync) notes.push('Es wurde noch nichts vollständig abgerufen oder eingelesen.');
  else if (now - lastSync > 36 * 3600000) notes.push('Die letzten Daten sind über einen Tag alt. Neuere Trainings fehlen hier.');

  const option = (id, name, ok, soft, next) => ({ id, name, state: ok ? 'good' : soft ? 'light' : 'no', next });
  const block = veryLow || trainedToday;
  const options = [
    option('upper', 'Oberkörper', can(upper, READY) && !enough && !low && !block, can(upper, LIGHT) && !block, upper.next),
    option('lower', 'Beine', can(lower, READY) && !enough && !low && !block, can(lower, LIGHT) && !block, lower.next),
    option('ride', 'Leichtes Radfahren', legsOk && load.level !== 'warn', !veryLow && can(lower, 40), null),
  ];
  return { pick, light, headline: `${HEAD[pick]}${light ? ', aber leicht' : ''}`, reasons, notes, options, next: Math.min(upper.next, lower.next) };
}
export const noAdvice = { pick: 'none', light: false, headline: HEAD.none, reasons: ['Es fehlen noch Trainings von Coros.'], notes: [], options: [], next: null };
