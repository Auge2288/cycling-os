export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (value !== false && value != null) el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

const DAY = 86400000;
const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
const format = (options) => { const f = new Intl.DateTimeFormat('de-DE', options); return (t) => f.format(t); };
export const longDate = format({ weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = format({ weekday: 'short', day: 'numeric', month: 'short' });
const weekday = format({ weekday: 'long' });
export const number = (v, digits = 1) => v.toLocaleString('de-DE', { maximumFractionDigits: digits });
export const STATUS = { green: 'Erholt', yellow: 'Schonen', red: 'Auslassen' };

export function dayName(t, now) {
  const diff = Math.round((midnight(t) - midnight(now)) / DAY);
  const close = { '-2': 'vorgestern', '-1': 'gestern', 0: 'heute', 1: 'morgen', 2: 'übermorgen' }[diff];
  return close ?? (Math.abs(diff) < 7 ? weekday(t) : shortDate(t));
}

export function segmented(label, options, value, onChange) {
  const buttons = options.map(([v, text, aria]) => h('button', {
    type: 'button', 'aria-pressed': String(v === value), 'aria-label': aria,
    onclick: (e) => {
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      onChange(v);
    },
  }, text));
  return h('div', { class: 'segmented', role: 'group', 'aria-label': label }, buttons);
}

// Auswahl im Look der App statt des Systemmenüs. options: [Wert, Text, Zusatz]
export function picker(label, options, value, onChange) {
  const text = h('span'), button = h('button', { type: 'button', class: 'picker', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' }, text);
  const show = () => { const name = options.find(([v]) => v === value)?.[1] ?? ''; text.textContent = name; button.setAttribute('aria-label', `${label}: ${name}`); };
  const open = () => {
    const items = options.map(([v, name, extra]) => h('button', { type: 'button', role: 'option', 'data-value': v, 'aria-selected': String(v === value), onclick: () => { close(); if (v !== value) { value = v; show(); onChange(v); } } }, h('span', {}, name), extra && h('small', {}, extra)));
    const menu = h('dialog', { class: 'menu', 'aria-label': label }, h('div', { role: 'listbox', 'aria-label': label }, items));
    const close = () => { removeEventListener('resize', close); menu.close(); menu.remove(); button.setAttribute('aria-expanded', 'false'); };
    menu.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    menu.addEventListener('click', (e) => { if (e.target === menu) close(); });
    menu.addEventListener('keydown', (e) => {
      const i = items.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); items[Math.max(0, Math.min(items.length - 1, to))].focus(); }
    });
    // Am Knopf ausrichten: darunter, bei zu wenig Platz darüber. Die Bühne am Computer ist verkleinert, deshalb echte Maße.
    const box = button.getBoundingClientRect(), gap = 6, edge = 12, below = innerHeight - box.bottom - gap - edge, above = box.top - gap - edge;
    menu.style.cssText = `left:${box.left}px;width:${box.width}px`;
    document.body.append(menu); menu.showModal(); button.setAttribute('aria-expanded', 'true');
    const up = menu.scrollHeight > below && above > below;
    menu.style.maxHeight = `${Math.max(120, up ? above : below)}px`; menu.style[up ? 'bottom' : 'top'] = `${up ? innerHeight - box.top + gap : box.bottom + gap}px`; menu.classList.toggle('up', up);
    (items.find((x) => x.dataset.value === String(value)) ?? items[0])?.focus();
    addEventListener('resize', close);
  };
  button.addEventListener('click', open);
  button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
  show();
  return button;
}

export function openDialog(title, build) {
  const dialog = h('dialog', { 'aria-label': title });
  const close = () => { dialog.close(); dialog.remove(); }; // sofort weg, sonst hält refresh() ihn noch für offen
  dialog.append(h('div', { class: 'dialog-head' }, h('h2', {}, title),
    h('button', { type: 'button', class: 'quiet', onclick: close }, 'Abbrechen')), ...[build(close)].flat());
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export function confirmDialog(title, message, action, run) {
  openDialog(title, (close) => [h('p', { class: 'muted' }, message),
    h('button', { type: 'button', class: 'danger wide', onclick: () => { close(); run(); } }, action)]);
}

const ICONS = {
  calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/>',
  body: '<circle cx="12" cy="5" r="2.5"/><path d="M6 11c2-2 10-2 12 0M9 10.5V21M15 10.5V21M9 15h6"/>', lift: '<path d="M8 12h8M6 6v12M18 6v12M3 9v6M21 9v6"/>',
  heart: '<path d="M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0112 6a4.500 4.500 0 019 2.500c0 3.500-2 6.500-9 11.500z"/>', chart: '<path d="M4 4v16h16M8 15l4-5 3 3 5-7"/>', bars: '<path d="M4 6h14M4 12h9M4 18h16"/>',
  bike: '<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16l4-8h6l3 8M9.500 8l4 8H5.500M13.500 16l2-8M8 8h3"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', watch: '<circle cx="12" cy="12" r="5.500"/><path d="M9 7l.7-4h4.600L15 7M9 17l.7 4h4.600l.7-4M12 10v2l1.500 1"/>', save: '<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M4 19h16"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8h.01"/>',
};

// Glaskarte. at: Platz auf der Bühne am Computer [x, y, Breite, Höhe]; am Handy stehen die Karten untereinander.
export function card({ title, icon, at, head, ...props }, ...children) {
  const mark = h('i', { 'aria-hidden': 'true' });
  mark.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[icon]}</svg>`;
  const el = h('section', { class: 'card glass own', ...props }, h('header', {}, mark, h('h2', {}, title), head ?? ''), h('div', { class: 'body kraft' }, ...children));
  return at ? place(el, at) : el;
}
export function place(el, at) { el.at = at; if (el.dataset.rad) { el.dataset.at = at.join(); return el; } ['--x', '--y', '--w', '--h'].forEach((name, i) => el.style.setProperty(name, `${at[i]}px`)); el.classList.add('placed'); return el; }
// Platzhalter für eine Karte aus cycling-ui.js
export const rad = (id, at = []) => place(h('div', { 'data-rad': id }), at);

// „in 14 h“, „in 2 Tagen“ bis zu einem Zeitpunkt.
export function until(t, now) {
  const hours = (t - now) / 3600000;
  return hours < 1 ? 'jetzt' : hours < 36 ? `in ${Math.round(hours)} h` : `in ${Math.round(hours / 24)} Tagen`;
}
export const tag = (kind) => h('span', { class: `tag ${kind}` }, { measured: 'gemessen', estimated: 'geschätzt' }[kind]);
