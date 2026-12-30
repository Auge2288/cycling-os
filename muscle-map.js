// Welche Muskeln ein Satz belastet. Drei Werte je Muskel: niedrige, wahrscheinliche und hohe Beteiligung (1 = voll).
// Erkannte Übungen sind gut eingegrenzt. Nennt die Uhr nur einen Bereich, bleibt die Spanne weit. Begründung in docs/modell.md.
import { countSets, kindOf } from './activities.js';

const exact = (shares) => Object.fromEntries(Object.entries(shares).map(([id, v]) => [id, [v * 0.85, v, Math.min(1, v * 1.15)]]));

// Reihenfolge zählt: Das erste passende Muster gewinnt.
const EXERCISES = [
  [/reverse fl|face pull|rear delt/, { shoulders: 0.8, upperBack: 0.7 }],
  [/leg curl|hamstring curl|nordic/, { hamstrings: 1, calves: 0.2 }],
  [/calf|calves/, { calves: 1 }],
  [/leg extension/, { quads: 1 }],
  [/leg raise|knee raise|plank|crunch|sit-?up|windshield|russian twist|ab wheel|hollow|dead bug|mountain climber/, { core: 1 }, /side leg raise/],
  [/side leg raise|abduct|lateral band|hip circle|clam|donkey kick|fire hydrant/, { glutes: 0.9 }],
  [/hip thrust|glute bridge|bridge/, { glutes: 1, hamstrings: 0.5 }],
  [/romanian|stiff.?leg|good morning|single.?leg deadlift/, { hamstrings: 1, glutes: 0.9, lowerBack: 0.5 }],
  [/deadlift|kettlebell swing/, { lowerBack: 1, glutes: 0.95, hamstrings: 0.9, quads: 0.5, upperBack: 0.4 }],
  [/back extension|hyperextension|superman/, { lowerBack: 1, glutes: 0.5, hamstrings: 0.4 }],
  [/squat|leg press/, { quads: 1, glutes: 0.9, hamstrings: 0.3, lowerBack: 0.35 }],
  [/lunge|step.?up/, { quads: 1, glutes: 0.9, hamstrings: 0.4, calves: 0.2 }],
  [/pull.?up|chin.?up|pull.?down/, { upperBack: 1, biceps: 0.6 }],
  [/\brow\b|rows\b|rowing machine row/, { upperBack: 1, biceps: 0.5, lowerBack: 0.2 }],
  [/shoulder press|overhead press|military|arnold/, { shoulders: 1, triceps: 0.6 }],
  [/lateral raise|front raise|upright/, { shoulders: 1 }],
  [/bench press|chest press|push.?up|incline press|\bdips?\b/, { chest: 1, triceps: 0.5, shoulders: 0.5 }],
  [/chest fl|pec|cable cross|\bfly\b|flyes/, { chest: 1, shoulders: 0.3 }],
  [/tricep|skull|push.?down/, { triceps: 1 }],
  [/curl/, { biceps: 1 }],
];
// „Beine/Hüfte“ ist die Mischung aus den Standardübungen und den Beinübungen, die in Coros einen Namen tragen.
const REGIONS = {
  'legs/hips': { quads: [0.1, 0.3, 0.6], hamstrings: [0.3, 0.55, 0.8], glutes: [0.35, 0.6, 0.85], calves: [0, 0.1, 0.25], lowerBack: [0.05, 0.2, 0.4] },
  back: { upperBack: [0.8, 1, 1], biceps: [0.3, 0.5, 0.7], shoulders: [0, 0.15, 0.3], lowerBack: [0, 0.1, 0.3] },
  chest: { chest: [0.85, 1, 1], triceps: [0.2, 0.45, 0.6], shoulders: [0.2, 0.4, 0.6] },
  shoulders: { shoulders: [0.85, 1, 1], triceps: [0.1, 0.35, 0.6], upperBack: [0, 0.2, 0.5] },
  arms: { biceps: [0.1, 0.5, 1], triceps: [0.1, 0.5, 1] },
  core: { core: [0.8, 1, 1] },
};
const NAMES = {
  'legs/hips': 'Beine/Hüfte', back: 'Rücken', chest: 'Brust', shoulders: 'Schultern', arms: 'Arme', core: 'Rumpf',
  // Übungsgruppen aus Garmin-Dateien
  squat: 'Kniebeuge', deadlift: 'Kreuzheben', row: 'Rudern', 'leg raise': 'Beinheben', 'calf raise': 'Wadenheben', 'leg press': 'Beinpresse', 'leg curl': 'Beinbeuger', 'lunge': 'Ausfallschritt', 'pull-up': 'Klimmzug', 'push-up': 'Liegestütz', 'hip thrust': 'Hip Thrust', 'abduction': 'Abduktion', 'hyperextension': 'Rückenstrecker', 'good morning': 'Good Morning', 'chest fly': 'Butterfly', 'biceps curl': 'Bizepscurl', 'triceps extension': 'Trizepsstrecken', 'shoulder press': 'Schulterdrücken', 'lateral raise': 'Seitheben', 'crunch': 'Crunch', 'sit-up': 'Sit-up', 'plank': 'Plank', 'kettlebell swing': 'Kettlebell Swing',
  'bench press': 'Bankdrücken', 'box squat': 'Box Squat',
  'dumbbell romanian deadlift': 'Rumänisches Kreuzheben mit Kurzhanteln', 'romanian deadlift': 'Rumänisches Kreuzheben', 'seated cable row': 'Rudern am Kabelzug', 'hanging leg raise': 'Beinheben im Hang',
  'lying leg curls': 'Beinbeuger liegend', 'leg extensions': 'Beinstrecker', 'machine reverse fly': 'Reverse Fly', 'shoulder press-machine': 'Schulterpresse', 'seated calf raise': 'Wadenheben sitzend',
  'standing calf raises': 'Wadenheben stehend', 'single-leg calf raise': 'Wadenheben einbeinig', 'pull-ups': 'Klimmzug', 'dumbbell lunges': 'Ausfallschritte', 'step-ups': 'Step-ups', planks: 'Planks', 'standing side leg raises': 'Abduktion stehend',
};
export const setName = (name) => (name ? NAMES[name.toLowerCase()] ?? name : 'Ohne Angabe');

export function sharesOf(name) {
  const text = name?.toLowerCase().trim();
  if (!text) return { kind: 'unknown', shares: null };
  if (Object.hasOwn(REGIONS, text)) return { kind: 'region', shares: REGIONS[text] };
  const found = EXERCISES.find(([re, , not]) => re.test(text) && !not?.test(text));
  return found ? { kind: 'exercise', shares: exact(found[1]) } : { kind: 'unknown', shares: null };
}

// Sätze ohne Angabe verteilen sich wie deine übrigen. Untergrenze 0, weil jeder Muskel auch unbeteiligt gewesen sein kann.
const FALLBACK = { quads: 0.2, hamstrings: 0.25, glutes: 0.3, upperBack: 0.25, chest: 0.2, shoulders: 0.2, biceps: 0.12, triceps: 0.12, lowerBack: 0.1, calves: 0.05, core: 0.1 };
export function typicalMix(activities) {
  const sums = {}; let count = 0;
  for (const { type, sets } of activities) {
    if (kindOf(type) !== 'strength' || !sets) continue;
    for (const row of countSets(sets)) {
      const { shares } = sharesOf(row.name);
      if (!shares) continue;
      count += row.count;
      for (const [id, v] of Object.entries(shares)) sums[id] = (sums[id] ?? 0) + v[1] * row.count;
    }
  }
  const mean = count ? Object.fromEntries(Object.entries(sums).map(([id, v]) => [id, v / count])) : FALLBACK;
  return Object.fromEntries(Object.entries(mean).map(([id, v]) => [id, [0, v, Math.min(1, v * 2)]]));
}
