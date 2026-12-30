// Adressen der App: #bereich oder #bereich/ansicht. Alte Adressen bleiben gültig.
export const VIEWS = { today: [''], recovery: [''], load: [''], strength: [''], ride: ['overview', 'performance', 'training', 'recovery', 'analytics'], more: [''] };
const OLD = { training: 'strength', exercises: 'strength', history: 'load', settings: 'more' };

export function route(hash) {
  const wanted = hash.replace(/^#/, ''), [area, view = ''] = (Object.hasOwn(OLD, wanted) ? OLD[wanted] : wanted).split('/');
  if (!Object.hasOwn(VIEWS, area)) return { area: 'today', view: '' };
  return { area, view: VIEWS[area].includes(view) ? view : VIEWS[area][0] };
}
