import './cycling-core.js';
import './cycling-ui.js';
import * as store from './store.js';
import { demoData, demoActivities } from './demo.js';
import * as today from './view-today.js';
import * as recovery from './view-recovery.js';
import * as load from './view-load.js';
import * as strength from './view-strength.js';
import * as settings from './view-settings.js';
import { analyse } from './analysis.js';
import { combine, emptyGarmin } from './garmin-files.js';
import * as coros from './coros-sync.js';
import { h, longDate } from './dom.js';
import { route } from './routes.js';
import * as arrange from './arrange.js';

const SUB = {
  ride: [['overview', 'Übersicht'], ['performance', 'Leistung'], ['training', 'Touren'], ['recovery', 'Form'], ['analytics', 'Analyse']],
};
const TITLE = { recovery: 'Erholung', load: 'Belastung', strength: 'Kraft', ride: 'Rad', more: 'Mehr' };
const $ = (id) => document.getElementById(id);
const stage = $('stage'), root = $('view'), problem = $('problem'), sub = $('sub');
const demo = new URLSearchParams(location.search).has('demo');
const now = () => route(location.hash);
let cycling = null;

const ride = { render: (el) => { el.innerHTML = cycling.slots(now().view); } };
const VIEWS = { today, recovery, load, strength, ride, more: settings };

let known = null, joined = null;
const ctx = {
  demo, layout: {}, data: null, activities: null, garmin: emptyGarmin(), ftp: null,
  // Coros und Garmin zusammen. Alle Ansichten rechnen damit, gespeichert bleibt beides getrennt.
  joined() {
    const own = [ctx.data, ctx.activities, ctx.garmin];
    if (!joined || !known || own.some((x, i) => x !== joined.own[i])) joined = { own, ...combine({ data: ctx.data, activities: ctx.activities, garmin: ctx.garmin }) };
    return joined;
  },
  // Alle Berechnungen für jetzt. Gilt bis zur nächsten Änderung oder höchstens fünf Minuten.
  analysis() {
    if (!known || Date.now() - known.now > 300000) {
      const { data, activities } = ctx.joined();
      known = analyse({ data, activities, tours: activities.tours, ftp: ctx.ftp, lastSync: demo ? Date.now() : coros.lastSync() ?? ctx.garmin.readAt }, Date.now());
    }
    return known;
  },
  saveLayout(area, value) { const { [area]: old, ...rest } = ctx.layout; ctx.layout = value ? { ...rest, [area]: value } : rest; if (!demo) store.saveLayout(ctx.layout).catch(() => {}); },
  wide: () => document.documentElement.clientWidth >= 900,
  render(enter = false) {
    const { area, view } = now(), small = !ctx.wide();
    if (enter) arrange.stop();
    document.body.className = `${small ? 'mobile' : 'wide'} area-${area}`;
    scale(); header(area);
    root.className = `view ${view} ${enter && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'enter' : ''}`;
    // Scrollstände der Karten überstehen das Neuzeichnen derselben Ansicht.
    const kept = enter ? [] : scrollers().map((el) => el.scrollTop);
    VIEWS[area].render(root, ctx);
    cycling.fill(enter);
    scrollers().forEach((el, i) => { if (kept[i]) el.scrollTop = kept[i]; });
    document.querySelectorAll('nav a').forEach((a) => {
      if (a.dataset.area === area) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    sub.hidden = !SUB[area];
    sub.replaceChildren(...(SUB[area] ?? []).map(([id, name]) => h('a', { href: `#${area}/${id}`, 'aria-current': id === view && 'page' }, name)));
  },
  // Speichert sofort; redraw nur, wenn sich mehr als das berührte Feld ändert.
  commit(redraw = false) {
    known = null;
    if (redraw) ctx.render();
    if (demo) return;
    store.save(ctx.data).then(() => { problem.hidden = true; }, () => {
      problem.textContent = 'Speichern fehlgeschlagen. Lass die App offen und sichere deine Daten unter „Mehr“.';
      problem.hidden = false;
    });
  },
  // Neu zeichnen, ohne eine laufende Eingabe zu stören.
  async refresh() {
    known = null;
    await cycling.reload();
    if (now().area === 'ride' || busy()) return;
    const y = scrollY; ctx.render(); scrollTo(0, y);
  },
  reloadRides: () => cycling.reload(),
  rides: () => cycling.tours(),
  records: () => cycling.records(),
  go(view) { if (location.hash === `#${view}`) { ctx.render(true); scrollTo(0, 0); } else location.hash = view; },
};
const busy = () => arrange.dragging() || document.querySelector('dialog') || document.activeElement?.matches('input:not([type="range"])');
const scrollers = () => [...root.querySelectorAll('.own > .body, .column')];

function scale() {
  const { clientWidth: w, clientHeight: hpx } = document.documentElement;
  stage.style.transform = ctx.wide() ? `scale(${Math.min(w / 1440, hpx / 1080)}) translate(-50%, -50%)` : '';
}

function header(area) {
  const t = Date.now(), hour = new Date(t).getHours(), rider = cycling.profile(), name = rider.name || 'Fahrer';
  const hello = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend';
  const signet = h('div', { class: 'signet' });
  signet.innerHTML = '<svg viewBox="0 0 24 24" fill="#1c0d03" aria-hidden="true"><rect x="2" y="6.200" width="20" height="3.600" rx=".8"/><rect x="3.200" y="2.800" width="3.500" height="10.400" rx="1.200"/><rect x="17.300" y="2.800" width="3.500" height="10.400" rx="1.200"/><rect x="9.900" y="7" width="4.200" height="15" rx="1.300"/></svg>';
  $('top').replaceChildren(h('div', { class: 'brand' }, signet, h('div', {}, h('b', {}, 'Torq'), h('small', {}, 'STRENGTH & RECOVERY'))),
    h('div', { class: 'greet' }, h('p', { class: 'hello' }, `${hello}${rider.name ? `, ${rider.name}` : ''}`), h('p', {}, longDate(t)), demo && h('span', { class: 'demo-flag' }, 'BEISPIELDATEN')),
    h('a', { class: 'rider', href: '#more', 'aria-label': 'Mehr: Coros, Profil und Einstellungen' }, h('i', {}, name[0].toUpperCase()), h('span', {}, h('b', {}, name), h('small', {}, 'Coros und Einstellungen'))),
    TITLE[area] ? h('h1', { class: 'title' }, TITLE[area]) : '');
  $('top').querySelectorAll('.title').forEach((el) => el.classList.toggle('with-sub', Boolean(SUB[area])));
}

addEventListener('hashchange', () => { if (!ctx.data) return; ctx.render(true); scrollTo(0, 0); });
// Das Fahrerprofil wurde gespeichert oder neu geladen.
addEventListener('rider', async () => {
  header(now().area);
  const ftp = demo ? null : await store.loadFtp();
  if (ftp === ctx.ftp) return;
  ctx.ftp = ftp; known = null;
  if (now().area === 'today' && !busy()) ctx.render();
});
let shape = '';
addEventListener('resize', () => {
  if (!ctx.data) return;
  scale();
  const next = ctx.wide() ? 'wide' : `${document.documentElement.clientWidth}`;
  if (next === shape || document.querySelector('dialog')) return;
  shape = next; ctx.render();
});
// Nach längerer Pause sind Prozentwerte und Datum veraltet. Offene Eingaben bleiben unberührt.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !ctx.data) return;
  if (now().area !== 'ride' && !busy()) ctx.render();
});

try {
  // Rückkehr von der Coros-Anmeldung: Code sofort einlösen und aus der Adresse entfernen.
  const search = new URLSearchParams(location.search), back = !demo && (search.has('code') || search.has('error'));
  if (back) { window.history.replaceState(null, '', `${location.pathname}#more`); await coros.finish(`?${search}`); }
  const [data, saved, archive, ftp, garmin, layout, mounted] = await Promise.all([demo ? demoData(Date.now()) : store.load(), demo ? demoActivities(Date.now()) : store.loadActivities(), demo ? null : store.loadTours(), demo ? null : store.loadFtp(), demo ? null : store.loadGarmin(), demo ? {} : store.loadLayout(), window.CyclingOS.mount({ embedded: true, weights: () => ctx.data?.weights ?? [] })]);
  ctx.layout = layout; ctx.data = data; ctx.ftp = ftp; ctx.garmin = garmin ?? emptyGarmin(); cycling = mounted; ctx.activities = { ...saved, tours: archive?.tours ?? [] };
  shape = ctx.wide() ? 'wide' : `${document.documentElement.clientWidth}`;
  ctx.render(true);
  if (!demo) navigator.storage?.persist?.().catch(() => {});
  coros.sync(ctx, back); coros.schedule(ctx);
} catch {
  problem.textContent = 'Deine Daten konnten nicht geladen werden. Schließe die App und öffne sie erneut.';
  problem.hidden = false;
}

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && (!local || new URLSearchParams(location.search).has('sw'))) {
  const worker = navigator.serviceWorker, had = Boolean(worker.controller);
  let fresh = false;
  worker.register('sw.js').then((registration) => {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) registration.waiting?.postMessage('update');
      else if (fresh && !busy()) location.reload();
    });
  }).catch(() => {});
  worker.addEventListener('controllerchange', () => { fresh = had; });
}
