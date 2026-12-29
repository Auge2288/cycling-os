const ex = (id, name, primary, secondary = []) => ({ id, name, primary, secondary });
// standard: gehört zu deinen Übungen und steht oben. perSide: ein Satz meint links und rechts zusammen.
const own = (...args) => ({ ...ex(...args), standard: true });
const ownPerSide = (...args) => ({ ...own(...args), perSide: true });

export const STARTER_EXERCISES = [
  own('romanian-deadlift', 'Rumänisches Kreuzheben, zweibeinig', ['hamstrings', 'glutes'], ['lowerBack']),
  ownPerSide('single-leg-rdl', 'Rumänisches Kreuzheben, einbeinig', ['hamstrings', 'glutes'], ['lowerBack']),
  ownPerSide('split-squat', 'Bulgarian Split Squat', ['quads', 'glutes'], ['hamstrings']),
  own('zercher-squat', 'Zercher Squat', ['quads', 'glutes'], ['lowerBack', 'upperBack']),
  own('standing-leg-curl', 'Beinbeuger stehend', ['hamstrings']),
  own('seated-leg-curl', 'Beinbeuger sitzend', ['hamstrings']),
  own('cable-knee-raise', 'Knieheben am Seilzug', ['core']),
  own('pull-up', 'Klimmzug', ['upperBack']),
  own('cable-row', 'Rudern am Kabelzug', ['upperBack']),
  own('chest-press', 'Brustpresse', ['chest']),
  ownPerSide('cable-abduction', 'Abduktion am Kabelzug', ['glutes']),
  ex('squat', 'Kniebeuge', ['quads', 'glutes'], ['hamstrings', 'lowerBack']),
  ex('front-squat', 'Frontkniebeuge', ['quads'], ['glutes', 'lowerBack']),
  ex('lunge', 'Ausfallschritte', ['quads', 'glutes'], ['hamstrings']),
  ex('leg-press', 'Beinpresse', ['quads'], ['glutes']),
  ex('leg-extension', 'Beinstrecker', ['quads']),
  ex('leg-curl', 'Beinbeuger-Maschine', ['hamstrings']),
  ex('hip-thrust', 'Hip Thrust', ['glutes'], ['hamstrings']),
  ex('hip-abduction', 'Hüftabduktion', ['glutes']),
  ex('deadlift', 'Kreuzheben', ['lowerBack', 'glutes', 'hamstrings'], ['quads', 'upperBack']),
  ex('back-extension', 'Rückenstrecker', ['lowerBack'], ['glutes', 'hamstrings']),
  ex('lat-pulldown', 'Latzug', ['upperBack']),
  ex('barbell-row', 'Langhantelrudern', ['upperBack'], ['lowerBack']),
  ex('bench-press', 'Bankdrücken', ['chest']),
  ex('incline-press', 'Schrägbankdrücken', ['chest']),
  ex('fly', 'Fliegende', ['chest']),
  ex('push-up', 'Liegestütze', ['chest']),
];

// Namen in Datenversion 1. Nur wer den Namen nicht selbst geändert hat, bekommt den neuen.
export const OLD_NAMES = { 'romanian-deadlift': 'Rumänisches Kreuzheben', 'pull-up': 'Klimmzüge', 'cable-row': 'Rudern am Kabel' };

export function splitExercises(exercises) {
  const visible = exercises.filter((e) => !e.archived);
  return { mine: visible.filter((e) => e.standard), others: visible.filter((e) => !e.standard) };
}
