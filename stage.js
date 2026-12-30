// Startseite: drehbare 3D-Figur mit einem Wert je Muskelgruppe. Ohne WebGL übernimmt die flache Figur aus body.js.
import { MUSCLES } from './model.js';
import { span } from './coach.js';
import { loadModel, createBody } from './body3d.js';
import { h } from './dom.js';

// Variante „Schatten“: Der Körper bleibt dunkel, nur müde Muskeln leuchten.
export const STATUS_COLOR = { green: '#6d5a48', yellow: '#ffb938', red: '#ff4f2e' };
export const ROLE_COLOR = { primary: '#ff7a36', secondary: '#e9c48a', none: '#33271f' };
const STATUS_TEXT = { green: 'erholt', yellow: 'schonen', red: 'auslassen' };
const BONE = '#8f7a62', REST = '#33271f';
// Ankerpunkt in mm (rechte Körperseite), Blickrichtung und Platz der Beschriftung (Spalte, Höhe in Prozent). Links vorn, rechts hinten.
const SPOTS = {
  shoulders: { at: [-190, 470, 45], yaw: 0.4, side: 'left', top: 5 },
  chest: { at: [-85, 405, 100], yaw: 0.4, side: 'left', top: 20 },
  biceps: { at: [-215, 300, 40], yaw: 0.4, side: 'left', top: 35 },
  core: { at: [-32, 215, 105], yaw: 0.4, side: 'left', top: 50 },
  quads: { at: [-118, -170, 70], yaw: 0.4, side: 'left', top: 68 },
  upperBack: { at: [-85, 420, -110], yaw: 2.7, side: 'right', top: 5 },
  triceps: { at: [-215, 300, -60], yaw: 2.7, side: 'right', top: 20 },
  lowerBack: { at: [-38, 215, -90], yaw: 2.7, side: 'right', top: 35 },
  glutes: { at: [-95, -30, -120], yaw: 2.7, side: 'right', top: 50 },
  hamstrings: { at: [-95, -260, -75], yaw: 2.7, side: 'right', top: 66 },
  calves: { at: [-95, -500, -85], yaw: 2.7, side: 'right', top: 82 },
};
const VIEW = { center: 95, height: 1450, dist: 4200 };

let model, engine, canvas, yaw = 0.4; // bleiben über das Neuzeichnen der Ansicht erhalten

function setup() {
  model ??= loadModel().catch((e) => { model = null; throw e; });
  return model.then((m) => {
    if (engine) return engine;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    engine = createBody(canvas, m);
    if (!engine) throw Error('Kein WebGL');
    canvas.addEventListener('webglcontextlost', () => { engine = null; }, { once: true });
    return engine;
  });
}

// view() liefert je Muskel { color, text, unit, tone, note, say }: Farbe der Figur, großer Wert, Einheit, Farbklasse, Zusatz, Vorlesetext.
// flat ersetzt die Figur, wenn das Gerät kein WebGL kann. Ohne flat bleiben die Werte als Tasten im Raster.
export function renderStage(container, { view, selected, start = selected, onSelect, flat }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lines.setAttribute('aria-hidden', 'true');
  let items = view();
  const labels = Object.fromEntries(Object.entries(SPOTS).map(([id, spot]) => {
    const button = h('button', { type: 'button', 'data-id': id, onclick: () => choose(id) });
    button.style.top = `${spot.top}%`;
    return [id, button];
  }));
  const write = () => Object.entries(labels).forEach(([id, el]) => {
    const { text, unit, tone, note, say } = items[id];
    el.className = `spot ${SPOTS[id].side} ${tone ?? ''} ${unit ? '' : 'word'}`;
    el.setAttribute('aria-pressed', String(id === selected));
    el.setAttribute('aria-label', `${MUSCLES[id].name}: ${say}`);
    el.replaceChildren(h('b', {}, text, unit && h('small', {}, unit)), h('span', {}, MUSCLES[id].name.replace('/', '/\u200b')), note ? h('em', {}, note) : '');
  });
  write();
  const slot = h('div', { class: 'model' });
  container.replaceChildren(slot, lines, ...Object.values(labels));

  let frame = 0, body;
  const paint = () => body.paint((p) => {
    if (p.group === 'bone') return [BONE, 'bone'];
    if (p.group === 'muscle') return [REST, 'muscle'];
    return [items[p.group].color, p.group === selected ? 'glow' : 'muscle'];
  });
  const update = () => { items = view(); write(); if (body) { paint(); draw(); } };
  const project = ([x, y, z], w, hpx) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), depth = VIEW.dist - (-s * x + c * z), k = (VIEW.dist / depth) * (hpx / VIEW.height);
    return { x: w / 2 + (c * x + s * z) * k, y: hpx / 2 - (y - VIEW.center) * k };
  };
  const facing = (id) => { const [, , z] = SPOTS[id].at; return Math.cos(yaw) * Math.sign(z) > 0.25; };
  const spotOnScreen = (id, w, hpx) => {
    const [x, y, z] = SPOTS[id].at, both = [project([x, y, z], w, hpx), project([-x, y, z], w, hpx)].sort((a, b) => a.x - b.x);
    return SPOTS[id].side === 'left' ? both[0] : both[1];
  };
  const draw = () => {
    if (!body || !container.isConnected) return;
    const w = container.clientWidth, hpx = container.clientHeight;
    VIEW.height = Math.max(1450, (hpx / w) * 1080); // auf schmalen Geräten kleiner, damit die Hände die Werte nicht berühren
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hpx * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hpx * dpr); }
    body.draw({ yaw, center: VIEW.center, height: VIEW.height });
    lines.setAttribute('viewBox', `0 0 ${w} ${hpx}`);
    lines.innerHTML = Object.entries(labels).map(([id, el]) => {
      const on = facing(id); el.classList.toggle('away', !on);
      if (!on) return '';
      const p = spotOnScreen(id, w, hpx), left = SPOTS[id].side === 'left', y = el.offsetTop + 18;
      const x = left ? el.offsetLeft + el.firstChild.offsetWidth + 6 : el.offsetLeft + el.offsetWidth - el.firstChild.offsetWidth - 6;
      return `<g class="${id === selected ? 'on' : ''}"><path d="M${x} ${y}L${p.x.toFixed(1)} ${p.y.toFixed(1)}"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4"/></g>`;
    }).join('');
  };
  const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
  const turnTo = (goal) => {
    cancelAnimationFrame(frame);
    const from = yaw, delta = Math.atan2(Math.sin(goal - from), Math.cos(goal - from)), start = performance.now(), time = 750;
    if (still || Math.abs(delta) < 0.01) { yaw = goal; draw(); return; }
    const step = (now) => {
      const t = Math.min(Math.max((now - start) / time, 0), 1); yaw = from + delta * (1 - (1 - t) ** 4); draw();
      if (t < 1 && container.isConnected) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  function choose(id) {
    selected = id;
    onSelect(id);
    update();
    if (body && !facing(id)) turnTo(SPOTS[id].yaw);
  }

  let drag = null;
  slot.addEventListener('pointerdown', (e) => { cancelAnimationFrame(frame); drag = { x: e.clientX, yaw, moved: false }; slot.setPointerCapture(e.pointerId); });
  slot.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x; if (Math.abs(dx) > 5) drag.moved = true;
    if (drag.moved) { yaw = drag.yaw + dx * 0.011; later(); }
  });
  slot.addEventListener('pointercancel', () => { drag = null; });
  slot.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const tap = !drag.moved; drag = null;
    if (!tap || !body) return;
    const box = slot.getBoundingClientRect(), px = e.clientX - box.left, py = e.clientY - box.top;
    const near = Object.keys(SPOTS).filter(facing).flatMap((id) => { const [x, y, z] = SPOTS[id].at;
      return [x, -x].map((sx) => { const p = project([sx, y, z], box.width, box.height); return [Math.hypot(p.x - px, p.y - py), id]; }); }).sort((a, b) => a[0] - b[0])[0];
    if (near && near[0] < 60) choose(near[1]);
  });
  new ResizeObserver(draw).observe(container);

  // Die Ansicht wird oft erst nach diesem Aufruf eingehängt, deshalb einen Schritt warten.
  setup().then((ready) => new Promise((go) => { setTimeout(go, 0, ready); })).then((ready) => {
    if (!container.isConnected) return;
    body = ready; slot.replaceChildren(canvas); paint();
    if (!start || facing(start)) draw(); else turnTo(SPOTS[start].yaw);
  }, () => {
    if (flat) { container.className = 'flat'; flat(container, selected); } else { container.classList.add('plain-grid'); slot.remove(); lines.remove(); }
  });
  return { update, select(id) { selected = id; update(); if (body && !facing(id)) turnTo(SPOTS[id].yaw); } };
}

// Ohne ein einziges Training ist nichts bekannt: dann ein Strich statt einer Zahl.
export const statusView = (muscles, trained = true) => () => Object.fromEntries(Object.entries(muscles).map(([id, m]) => {
  if (!trained) return [id, { color: STATUS_COLOR.green, text: '–', unit: '', tone: 'none', note: '', say: 'noch keine Daten' }];
  const sore = m.soreness >= 2 ? 'Muskelkater' : '', range = span(m).replace(' bis ', '–');
  return [id, { color: STATUS_COLOR[m.status], text: range, unit: ' %', tone: m.status, note: sore,
    say: `geschätzt ${span(m)} Prozent, ${STATUS_TEXT[m.status]}${sore && ', Muskelkater'}` }];
}));

// Kleine Standbilder: zeigen, welche Muskeln eine Übung trainiert. Eigene kleine Zeichenfläche, damit die große Figur ungestört bleibt.
const cache = new Map();
let small;
const smallEngine = () => (small ??= setup().then(() => model).then((m) => {
  const surface = document.createElement('canvas'); surface.width = surface.height = 192;
  const body = createBody(surface, m);
  if (!body) throw Error('Kein WebGL');
  surface.addEventListener('webglcontextlost', () => { small = null; }, { once: true });
  return { body, surface };
}).catch((e) => { small = null; throw e; }));

export function thumb(primary, secondary = []) {
  const box = h('canvas', { class: 'thumb', width: 192, height: 192, 'aria-hidden': 'true' });
  const key = `${[...primary].sort()}|${[...secondary].sort()}`;
  const show = (image) => box.getContext('2d').drawImage(image, 0, 0);
  if (cache.has(key)) { show(cache.get(key)); return box; }
  smallEngine().then(({ body, surface }) => {
    if (!cache.has(key)) {
      const spots = primary.map((id) => SPOTS[id]), heights = spots.map((s) => s.at[1]), low = Math.min(...heights), high = Math.max(...heights);
      const back = spots.filter((s) => s.at[2] < 0).length * 2 >= spots.length;
      body.paint((p) => {
        if (primary.includes(p.group)) return [ROLE_COLOR.primary, 'glow'];
        if (secondary.includes(p.group)) return [ROLE_COLOR.secondary, 'muscle'];
        return p.group === 'bone' ? [BONE, 'bone'] : ['#4a3b2f', 'muscle'];
      });
      body.draw({ yaw: back ? 2.79 : 0.35, center: (low + high) / 2, height: Math.max(640, high - low + 560) });
      const copy = document.createElement('canvas'); copy.width = copy.height = 192;
      copy.getContext('2d').drawImage(surface, 0, 0); cache.set(key, copy);
    }
    show(cache.get(key));
  }).catch(() => box.remove());
  return box;
}

