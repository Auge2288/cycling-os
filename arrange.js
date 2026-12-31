// Karten eines Bereichs verschieben und ausblenden. Der Reiter Rad hat dafür eigene Karten in cycling-ui.js.
import { h, place } from './dom.js';

const GAP = 15;
// ---- Rechnen. home: Karte → [x, y, Breite, Höhe] im Ausgangszustand. by: Karten stehen in Spalten oder in Zeilen.
// Eine Karte übernimmt den Platz, an dem sie steht. Fehlt eine, teilen sich die anderen ihre Spalte.
const groupsOf = (home, by) => {
  const across = by === 'columns' ? 0 : 1, along = 1 - across, groups = new Map();
  Object.values(home).forEach((rect, i) => groups.set(rect[across], [...(groups.get(rect[across]) ?? []), { rect, i }]));
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, slots]) => slots.sort((a, b) => a.rect[along] - b.rect[along]));
};
export function layout(home, order, shown, by) {
  const across = by === 'columns' ? 0 : 1, along = 1 - across, ids = Object.keys(home), result = new Map();
  const groups = groupsOf(home, by).map((slots) => ({ slots, own: slots.map((s) => order[s.i]).filter((id) => shown.includes(id)), at: slots[0].rect[across], size: slots[0].rect[across + 2] }));
  const used = groups.filter((g) => g.own.length), start = groups[0].at, end = groups.at(-1).at + groups.at(-1).size, total = used.reduce((s, g) => s + g.size, 0);
  let at = start;
  for (const g of used) {
    const full = used.length === groups.length, size = full ? g.size : g === used.at(-1) ? end - at : Math.floor((end - start - GAP * (used.length - 1)) * g.size / total), from = full ? g.at : at;
    at += size + GAP;
    if (g.own.length === g.slots.length && g.slots.every((s) => order[s.i] === ids[s.i])) { for (const s of g.slots) { const rect = [...s.rect]; rect[across] = from; rect[across + 2] = size; result.set(ids[s.i], rect); } continue; }
    const first = g.slots[0].rect[along], last = g.slots.at(-1).rect, room = last[along] + last[along + 2] - first - GAP * (g.own.length - 1), limit = 1.5 * room / g.own.length;
    const weights = g.own.map((id) => Math.min(home[id][along + 2], limit)), sum = weights.reduce((a, b) => a + b, 0);
    let next = first;
    g.own.forEach((id, i) => { const length = i === g.own.length - 1 ? first + room + GAP * i - next : Math.floor(room * weights[i] / sum), rect = []; rect[across] = from; rect[across + 2] = size; rect[along] = next; rect[along + 2] = length; next += length + GAP; result.set(id, rect); });
  }
  return new Map(ids.filter((id) => result.has(id)).map((id) => [id, result.get(id)]));
}
export const swap = (list, a, b) => list.map((id) => (id === a ? b : id === b ? a : id));
// Neue Reihenfolge der sichtbaren Karten, ausgeblendete behalten ihre Stelle.
export const refill = (order, hidden, shown) => { const next = [...shown]; return order.map((id) => (hidden.includes(id) ? id : next.shift())); };

// ---- Oberfläche
let active = null, drag = null;
export const dragging = () => Boolean(drag);
export const stop = () => { active = null; drag = null; };
const svg = (d) => { const el = h('span', { 'aria-hidden': 'true' }); el.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`; return el.firstChild; };

// Zeichnet einen Bereich. cards: [Kennung, Karte, Name]. Eine Karte ohne Inhalt darf null sein. Liefert true, solange angeordnet wird.
export function board(root, ctx, area, by, cards) {
  drag = null;
  const { arrange, toggleCard } = window.CyclingOS, home = Object.fromEntries(cards.map(([id, el]) => [id, el.at])), ids = Object.keys(home), names = Object.fromEntries(cards.map(([id, el, name]) => [id, name ?? el.querySelector('h2').textContent]));
  const saved = ctx.layout[area], { order, hidden, shown } = arrange(ids, saved), wide = ctx.wide();
  const again = (focus) => { ctx.render(); [focus].flat().map((x) => x && root.querySelector(x)).find((el) => el && !el.disabled)?.focus({ preventScroll: true }); };
  const set = (next, focus) => { ctx.saveLayout(area, next); again(focus); };
  const pill = (text, id, run, main) => h('button', { type: 'button', class: `pill${main ? ' main' : ''}`, 'data-pill': id, onclick: run }, text);
  if (active !== area) {
    const rects = layout(home, order, shown, by), own = new Map(cards.map(([id, el]) => [id, el]));
    for (const [id, rect] of rects) place(own.get(id), rect);
    root.replaceChildren(...shown.map((id) => own.get(id)), h('div', { class: 'pills mine' }, pill('Anordnen', 'arrange', () => { active = area; if (!wide) scrollTo(0, 0); again('[data-pill="done"]'); })));
    return false;
  }

  // Beim Anordnen steht von jeder Karte nur der Kopf da. Am Computer bleibt unten Platz für die Leiste.
  const squeeze = ([x, y, w, height]) => [x, Math.round(84 + (y - 84) * 0.84), w, Math.round(height * 0.84)], spots = (list) => layout(home, refill(order, hidden, list), list, by);
  const reading = wide ? groupsOf(home, by).flat().map((s) => order[s.i]).filter((id) => shown.includes(id)) : shown;
  const move = (id, d) => { const other = reading[reading.indexOf(id) + d], card = `[data-own="${id}"]`; set({ order: swap(order, id, other), hidden }, [`${card} [data-step="${d}"]`, `${card} [data-step="${-d}"]`]); };
  const items = new Map(shown.map((id, i) => {
    const at = reading.indexOf(id), where = `jetzt Platz ${at + 1} von ${reading.length}`;
    const step = (d, path, text) => h('button', { type: 'button', 'data-step': d, disabled: !reading[at + d], 'aria-label': `${names[id]} ${text}, ${where}`, onclick: () => move(id, d) }, svg(path));
    const el = h('section', { class: 'card glass own', 'data-own': id }, h('header', {}, h('span', { class: 'grip', 'data-grip': true, 'aria-hidden': 'true' }, svg('M8 6v.01M8 12v.01M8 18v.01M16 6v.01M16 12v.01M16 18v.01')), h('h2', {}, names[id]),
      h('div', { class: 'tools' }, step(-1, 'M6 15l6-6 6 6', 'nach vorn'), step(1, 'M6 9l6 6 6-6', 'nach hinten'), h('button', { type: 'button', disabled: shown.length < 2, 'aria-label': `${names[id]} ausblenden`, onclick: () => set(toggleCard(ids, saved, id), `[data-show-own="${id}"]`) }, svg('M7 7l10 10M17 7L7 17')))));
    el.style.order = i; return [id, el];
  }));
  const settle = (list) => { list.forEach((id, i) => { items.get(id).style.order = i; }); if (wide) for (const [id, rect] of spots(list)) place(items.get(id), squeeze(rect)); };
  settle(shown);
  const el = h('div', { class: `board own-board arranging ${wide ? 'free' : ''}` }, ...items.values());
  root.replaceChildren(h('div', { class: 'pills mine' }, pill('Fertig', 'done', () => { active = null; again('[data-pill="arrange"]'); }, true), pill('Standard', 'standard', () => set(undefined, '[data-pill="standard"]'))), el,
    h('div', { class: 'shelf glass' }, h('p', {}, `${wide ? 'Zieh eine Karte auf eine andere, dann tauschen sie den Platz. Oder nutze die Pfeile.' : 'Zieh die Karten am Griff oder nutze die Pfeile.'} Mit × blendest du eine Karte aus.`),
      hidden.length > 0 && h('b', {}, 'Ausgeblendet, zum Zurückholen antippen:'), hidden.length > 0 && h('div', { class: 'chips' }, hidden.map((id) => h('button', { type: 'button', class: 'pill', 'data-show-own': id, onclick: () => set(toggleCard(ids, saved, id), `[data-own="${id}"] [data-step]:not(:disabled)`) }, names[id])))));

  // Ziehen: am Handy rücken die anderen Karten nach, am Computer tauschen zwei Karten den Platz.
  const inside = (state) => { const box = el.getBoundingClientRect(), k = box.width / el.offsetWidth || 1; return { x: (state.x - box.left) / k, y: (state.y - box.top) / k }; };
  const follow = (state) => {
    if (drag !== state || !el.isConnected) return;
    const by = wide ? 0 : state.y < 90 ? -9 : state.y > innerHeight - 150 ? 9 : 0, p = inside(state), { card, id } = state;
    if (by) scrollBy(0, by);
    const over = shown.find((x) => { const c = items.get(x); return x !== id && p.x >= c.offsetLeft && p.x <= c.offsetLeft + c.offsetWidth && p.y >= c.offsetTop && p.y <= c.offsetTop + c.offsetHeight; }) ?? null;
    if (over !== state.over) {
      state.over = over;
      if (over) {
        const before = new Map([...items].map(([x, c]) => [x, [c.offsetLeft, c.offsetTop]])), to = state.list.indexOf(over);
        if (wide) state.list = swap(shown, id, shown[to]); else { state.list = state.list.filter((x) => x !== id); state.list.splice(to, 0, id); }
        settle(state.list);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (const [x, c] of items) { const [a, b] = before.get(x), dx = a - c.offsetLeft, dy = b - c.offsetTop; if (x !== id && (dx || dy)) c.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }); }
      }
    }
    card.style.transform = `translate(${(p.x - state.dx - card.offsetLeft).toFixed(1)}px, ${(p.y - state.dy - card.offsetTop).toFixed(1)}px)`;
    requestAnimationFrame(() => follow(state));
  };
  el.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('[data-own]');
    if (!card || drag || e.button || (!e.target.closest('[data-grip]') && (e.pointerType !== 'mouse' || e.target.closest('button')))) return; // mit dem Finger nur am Griff, sonst ließe sich nicht scrollen
    e.preventDefault();
    const state = drag = { card, id: card.dataset.own, list: shown, x: e.clientX, y: e.clientY, over: null }, p = inside(state), done = new AbortController(), { signal } = done;
    state.dx = p.x - card.offsetLeft; state.dy = p.y - card.offsetTop; card.classList.add('lifted'); requestAnimationFrame(() => follow(state));
    const end = (up) => { done.abort(); if (drag !== state) return; drag = null; if (up && state.list.join() !== shown.join()) set({ order: refill(order, hidden, state.list), hidden }); else again(); };
    addEventListener('pointermove', (m) => { if (m.pointerId === e.pointerId) { state.x = m.clientX; state.y = m.clientY; } }, { signal });
    addEventListener('pointerup', (m) => { if (m.pointerId === e.pointerId) end(true); }, { signal });
    addEventListener('pointercancel', (m) => { if (m.pointerId === e.pointerId) end(false); }, { signal });
  });
  return true;
}
