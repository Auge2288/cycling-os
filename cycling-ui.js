// Darstellung der Radtouren. Eigenständig (cycling.html) zeichnet sie die ganze Seite.
// In der App (embedded) füllt sie nur Platzhalter: <div data-rad="Karte" data-at="x,y,b,h">, dazu "hero" und "pills".
window.CyclingOS.mount = async ({ embedded = false, weights = () => [] } = {}) => {
  const os = window.CyclingOS, { DAY, sum, mean } = os, $ = (s, root = document) => root.querySelector(s);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const C = { easy: '#9fb3c8', normal: '#fff1dc', hard: '#f5b93a', high: '#ff7a36' }, AMBER = '#f5b93a', ORANGE = '#f26a2e';
  const KIND = { easy: 'locker', normal: 'mittel', hard: 'intensiv' };
  const ZONE_COLORS = ['#8fa3b8', '#c9d3d6', '#ffe3a8', '#f5b93a', '#f58f34', '#f26a2e', '#d63c1c'];
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const f = (v, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const signed = (v, d = 0) => { const r = Number(v.toFixed(d)); return (r > 0 ? '+' : r < 0 ? '−' : '') + f(Math.abs(r), d); };
  const hm = (s) => `${Math.floor(Math.round(s / 60) / 60)}:${String(Math.round(s / 60) % 60).padStart(2, '0')}`;
  const ms = (s) => `${Math.floor(Math.round(Math.abs(s)) / 60)}:${String(Math.round(Math.abs(s)) % 60).padStart(2, '0')}`;
  const date = (options) => { const d = new Intl.DateTimeFormat('de-DE', options); return (t) => d.format(t); };
  const day = date({ day: 'numeric', month: 'short' }), full = date({ day: 'numeric', month: 'short', year: 'numeric' }), weekday = date({ weekday: 'long' }), month = date({ month: 'short' }), clock = date({ hour: '2-digit', minute: '2-digit' });
  // Zahl, die beim Öffnen hochzählt. Der Endwert steht immer schon im Text.
  const n = (v, d = 0, cls = '') => `<b class="n ${cls}" data-n="${v}" data-d="${d}">${f(v, d)}</b>`;
  const plural = (v, one, many) => `${f(v)} ${v === 1 ? one : many}`;

  // ---- Lokaler Speicher: dieselbe Datenbank wie die Kraft-App
  const idb = (mode, run) => new Promise((resolve, reject) => {
    const open = indexedDB.open('kraft-app', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('app');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('app', mode), request = run(tx.objectStore('app'));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
  const read = (key) => idb('readonly', (s) => s.get(key)).catch(() => undefined);
  const write = (key, value) => idb('readwrite', (s) => (value === undefined ? s.delete(key) : s.put(value, key))).catch(() => say('Speichern hat nicht geklappt. Bis zum Schließen bleibt alles sichtbar.', true));

  const DEFAULTS = { name: '', ftp: 250, maxHr: 183 };
  // ftp: nur ein wirklich eingetragener Wert, sonst null. profile.ftp enthält dann die Vorbelegung.
  const state = { view: 'overview', now: Date.now(), profile: DEFAULTS, ftp: null, records: null, files: [], archive: null, garmin: null, photo: null, week: null, picked: null, last: null,
    loads: new Map(), hrSet: false, range: 84, unit: 'week', metric: 'km', bar: null, month: 0, layout: {}, arrange: false, details: {}, zoneRange: 90, powerRange: 365 };
  const forceDemo = new URLSearchParams(location.search).has('demo');
  let D = null; // alles Berechnete

  function compute() {
    const now = state.now = Date.now(), profile = state.profile;
    let raw = [...os.enrich(state.archive?.tours ?? [], state.details), ...(state.garmin?.tours ?? []), ...state.files.flatMap((x) => x.tours)].filter((t) => os.isRide(t.type) !== false).map((t) => (state.loads.has(t.id) ? { ...t, load: state.loads.get(t.id) } : t));
    const demo = forceDemo || (!raw.length && !embedded);
    if (demo) raw = os.demoTours(now);
    const checked = os.check(raw, now), { tours, removed } = os.dedupe(checked.tours);
    const year = tours.filter((t) => t.at > os.shift(now, -365)), valueOf = os.loader(tours, profile), course = os.course(tours, profile, now, valueOf), loads = new Map(tours.map((t) => [t.id, valueOf(t)])), coros = tours.some((t) => loads.get(t.id).kind === 'coros');
    const ftp = demo ? profile.ftp : state.ftp, records = demo ? os.demoRecords(now) : state.records;
    const pulse = os.pulse(year, now), mix = os.sum(year.map((t) => (['np', 'watts'].includes(loads.get(t.id).kind) ? 1 : 0)));
    const guesses = coros ? tours.filter((t) => loads.get(t.id).kind !== 'coros').length : 0;
    const basis = !year.length ? '' : coros ? `Trainingsbelastung von Coros${guesses ? `, bei ${plural(guesses, 'Tour', 'Touren')} aus dem Puls geschätzt` : ''}` : mix === year.length ? 'TSS aus Leistung' : mix ? 'Gemischt aus Watt und Puls, nur grob vergleichbar' : year.some((t) => t.hr) ? 'Vereinfachte Belastung aus Puls' : 'Vereinfachte Belastung aus Fahrzeit';
    const guessed = year.some((t) => loads.get(t.id).kind === 'watts');
    D = { valueOf, coros, ftp, power: os.power(tours, ftp, now), curve: os.curve(tours, records, now), bests: os.bests(tours, ftp, records, now, coros ? valueOf : null), demo, tours, year, removed, issues: checked.issues, course, loads, pulse, mixed: mix > 0 && mix < year.length, basis: basis + (guessed && mix ? ', teils aus Durchschnittsleistung geschätzt' : ''), ghost: os.ghost(tours, now), zones: os.zones(year, { ftp }), byPower: year.filter((t) => t.watts).length >= Math.max(3, year.length * 0.3), tip: os.suggest(tours, profile, now) };
    if (!tours.some((t) => t.id === state.picked)) state.picked = mobile() ? null : pulse?.top?.id ?? null; // am Handy würde der Hinweis die Sterne verdecken
    if (state.week === null) state.week = 0;
    const start = weekStart(0), latest = tours.at(-1);
    // Noch keine Tour in dieser Woche: die letzte Woche mit Touren zeigen.
    if (state.week === 0 && latest && latest.at < start) state.week = -Math.round((start - weekStart(0, latest.at)) / (7 * DAY));
  }
  function weekStart(offset, from = state.now) { const d = new Date(os.midnight(from)); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + offset * 7); return d.getTime(); }
  const inWeek = (offset) => D.tours.filter((t) => t.at >= weekStart(offset) && t.at < weekStart(offset + 1));
  const duration = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}` : ms(s));
  const BEST = { watts: ['Höchste Ø Leistung', (v) => `${f(v)} W`], np: ['Höchste Normalized Power', (v) => `${f(v)} W`], kj: ['Meiste Arbeit', (v) => `${f(v)} kJ`], load: ['Höchste Belastung', (v) => f(v)], fast20: ['Schnellste 20\u00a0km', (v) => duration(v)], fast50: ['Schnellste 50\u00a0km', (v) => duration(v)], long: ['Längste Tour', (v) => `${f(v, 1)} km`], climb: ['Meiste Höhenmeter', (v) => `${f(v)} m`], week: ['Stärkste Woche', (v) => `${f(v)} km`] };
  const color = (t) => (D.pulse?.high.has(t.id) ? C.high : C[os.effort(t, state.profile) ?? 'normal']);
  const facts = (t, extra = []) => [['Distanz', t.km && `${f(t.km, 1)} km`], ['Dauer', `${hm(os.seconds(t))} h`], ['Ø Tempo', t.kmh && `${f(t.kmh, 1)} km/h`], ['Ø Leistung', t.watts && `${f(t.watts)} W`], ['Ø Puls', t.hr && `${f(t.hr)} bpm`], ['Höhenmeter', t.climb != null && `${f(t.climb)} m`], ...extra].filter(([, v]) => v);
  const factList = (list) => `<dl>${list.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  // Fehlt der Sekundenverlauf, liegt es am Abruf oder an der Ausrüstung.
  const waiting = (what, need = '') => `${embedded ? `${what} im Sekundentakt kommt nach und nach von Coros, höchstens 50 Touren am Tag.` : `Dafür braucht es FIT-Dateien mit ${what}.`} ${need}`;
  const PULSE_COLORS = ['#8fb9c9', '#5fd0b8', '#f5d04a', '#f58a3a', '#f0503c'];
  const RANGES = [[28, '4 Wo.'], [90, '90 Tage'], [365, '1 Jahr']];
  const secName = (s) => (s < 60 ? `${s} s` : `${f(s / 60)} min`), secTick = (s) => (s < 60 ? `${s}s` : `${f(s / 60)}′`);
  const wattSpan = ({ from, to }) => (to === null ? `ab ${f(from)} W` : `${f(from)} bis ${f(to)} W`);
  // Balken je Zone: names liefert zu jeder Zone [Name, Bereich]
  const zoneBars = (seconds, total, names, colors) => { const top = Math.max(1, ...seconds); return `<ul class="bars zones5">${seconds.map((s, i) => `<li><b>${names[i][0]} <span class="u">${names[i][1]}</span></b><span>${hm(s)} h <b>${f(s / total * 100)} %</b></span><u style="--w:${(s / top * 100).toFixed(1)}%;--c:${colors[i]}"></u></li>`).join('')}</ul>`; };
  const pulseNames = () => { const edge = (i) => Math.ceil(state.profile.maxHr * os.PULSE_ZONES[i][1] / 100); return os.PULSE_ZONES.map(([name], i) => [name, i === 0 ? `unter ${edge(0)}` : i === 4 ? `ab ${edge(3)}` : `${edge(i - 1)} bis ${edge(i) - 1}`]); };
  const empty = (text) => `<p class="why">${text}</p>`;

  const opener = (t, text) => `<button class="open" data-open="${esc(t.id)}" aria-label="Tour vom ${full(t.at)} öffnen">${text}</button>`;
  function zoneStrip(t) {
    const z = os.zoneSplit(t, D.ftp); if (!z?.total) return '–';
    const parts = z.seconds.map((s, i) => [i, s / z.total * 100]).filter(([, share]) => share >= 0.5);
    return `<span class="strip" role="img" aria-label="${parts.map(([i, share]) => `Zone ${i + 1}: ${f(share)} Prozent`).join(', ')}">${parts.map(([i, share]) => `<i style="flex:${share.toFixed(1)};background:${ZONE_COLORS[i]}"></i>`).join('')}</span>`;
  }

  // ---- Karten. Jede bekommt ihre Innenmaße und liefert HTML.
  const ICON = {
    bike: '<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16l4-8h6l3 8M9.5 8l4 8H5.5M13.5 16l2-8M8 8h3M15.500 8l-.7-2.500H17"/>', helix: '<path d="M4 6c5 0 11 12 16 12M4 18C9 18 15 6 20 6M7 8v8M17 8v8M12 11v2"/>', heart: '<path d="M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0112 6a4.500 4.500 0 019 2.500c0 3.500-2 6.500-9 11.500zM6 11h3l1.500-3 2.500 6 1.500-3H18"/>',
    ghost: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', wave: '<path d="M3 12v0M6 9v6M9 5v14M12 8v8M15 3v18M18 8v8M21 11v2"/>', form: '<path d="M3 9c3-5 6-5 9 0s6 5 9 0M3 16c3-4 6-4 9 0s6 4 9 0"/>', zone: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>', list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', dots: '<path d="M4 4v16h16M8 15h.01M11 12h.01M14 13h.01M16 8h.01M19 6h.01"/>', shield: '<path d="M12 3l8 3v6c0 5-3.500 7.500-8 9-4.500-1.500-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>', sum: '<path d="M18 5H6l6 7-6 7h12"/>', home: '<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
  };
  const weekLabel = () => (state.week === 0 ? 'Diese Woche' : state.week === -1 ? 'Letzte Woche' : `${day(weekStart(state.week))} bis ${day(weekStart(state.week + 1) - DAY)}`);
  const weekNav = () => `<div class="week-nav"><button data-week="-1" aria-label="Vorherige Woche">‹</button><span>${weekLabel()}</span><button data-week="1" aria-label="Nächste Woche" ${state.week >= 0 ? 'disabled' : ''}>›</button></div>`;
  const smooth = (points) => points.map(([x, y], i) => { if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const [px, py] = points[i - 1], mid = (px + x) / 2; return `C${mid.toFixed(1)} ${py.toFixed(1)} ${mid.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join('');
  const months12 = () => `${full(os.shift(state.now, -365))} bis heute`;

  const FORM_COLORS = ['#8fa3b8', '#9fc0de', '#cdbfa9', '#35d9cf', '#ff5a3c'], HARD = { easy: '#9fb3c8', normal: '#f5b93a', hard: '#f2542e' }, CURVES = ['#f5b93a', '#fff1dc', '#9fb3c8', '#7d8794'];
  const METRIC = { km: ['Strecke', 'km', (v) => f(v)], secs: ['Fahrzeit', 'h', hm], climb: ['Höhe', 'm', (v) => f(v)], load: ['Belastung', '', (v) => f(v)] };
  const monthYear = date({ month: 'long', year: 'numeric' });
  const segs = (key, options, value) => `<div class="segs" role="group">${options.map(([v, name]) => `<button data-set="${key}" data-value="${v}" aria-pressed="${v === value}">${name}</button>`).join('')}</div>`;
  // Fünf Tage gleichmäßig verteilt, am Handy vier
  const dayTicks = (list, w) => { const n = w > 420 ? 4 : 3; return Array.from({ length: Math.min(n + 1, list.length) }, (_, k) => { const i = Math.round(k / n * (list.length - 1)); return [list[i].day, i, k === 0 ? 'start' : k === n ? 'end' : 'middle']; }); };

  const CARDS = {
    activity: { title: 'Aktivität', icon: 'bike', head: weekNav, body() {
      const list = inWeek(state.week), top = Math.max(20, ...list.map((t) => t.km ?? 0)), today = (new Date(state.now).getDay() + 6) % 7;
      const slot = (t) => { const h = new Date(t.at).getHours(); return h < 11 ? 0 : h < 16 ? 1 : 2; };
      const cell = (d, s) => { const own = list.filter((t) => (new Date(t.at).getDay() + 6) % 7 === d && slot(t) === s); return `<div class="cell">${own.slice(0, 3).map((t) => `<button class="bead" data-tour="${esc(t.id)}" aria-label="${esc(`${weekday(t.at)}: ${facts(t).map((x) => x.join(' ')).join(', ')}`)}" style="--c:${color(t)};width:${Math.round(9 + (t.km ?? 0) / top * 26)}px"></button>`).join('')}${own.length > 3 ? `<span>+${own.length - 3}</span>` : ''}</div>`; };
      return `<div class="slots"><span></span>${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x, i) => `<span class="day ${state.week === 0 && i === today ? 'now' : ''}">${x}</span>`).join('')}${['Morgens', 'Mittags', 'Abends'].map((x, s) => `<span style="align-self:stretch;display:flex;align-items:center">${x}</span>${[0, 1, 2, 3, 4, 5, 6].map((d) => cell(d, s)).join('')}`).join('')}</div>
        <div class="row foot"><span>${n(sum(list.map((t) => t.km ?? 0)), 0, 'm')} <span class="u">km</span></span><span>${`<b class="n m">${hm(sum(list.map(os.seconds)))}</b>`} <span class="u">h</span></span><span>${n(list.length, 0, 'm')} <span class="u">${list.length === 1 ? 'Tour' : 'Touren'}</span></span></div>`;
    } },
    helix: { title: 'Performance DNA', icon: 'helix', head: () => 'Letzte 12 Wochen', body(w, h) {
      const s = D.course.at(-1), before = D.course.at(-29), wide = w > 700, box = h - (wide ? 122 : 62);
      return `${wide ? `<p class="why" style="max-width:none;margin-bottom:6px">${D.basis}. Abstand der Stränge: Unterschied zwischen Fitness und Ermüdung, über 7 Tage geglättet.</p>` : ''}<canvas id="helix" data-w="${w}" data-h="${box}" style="width:100%;height:${box}px" role="img" aria-label="Fitness ${f(s.fitness)}, Ermüdung ${f(s.fatigue)}, Form ${signed(s.form)}"></canvas>
        <div class="row foot"><span class="stat"><b class="n ${wide ? 'xl' : 'm'}">${signed(s.form)}</b><span class="u">Form</span></span>
        <span class="stat">${n(s.fitness, 0, wide ? '' : 'm')} <span class="u" style="color:${AMBER}">Fitness</span></span><span class="stat">${n(s.fatigue, 0, wide ? '' : 'm')} <span class="u" style="color:#ff8d57">Ermüdung</span></span>
        <span class="stat"><b class="n ${wide ? '' : 'm'}">${before ? signed(s.fitness - before.fitness, 1) : '–'}</b><span class="u">Fitness, 4 Wochen</span></span></div>`;
    } },
    heart: { title: 'Herzfrequenz', icon: 'heart', head: weekNav, body(w, h) {
      if (!D.year.some((t) => t.hr)) return empty('Deine Touren enthalten keine Pulswerte. Dafür brauchst du einen Pulssensor oder die Messung am Handgelenk.');
      const list = inWeek(state.week).filter((t) => t.hr), easy = (o) => inWeek(o).filter((t) => t.hr && os.effort(t, state.profile) === 'easy'), avg = (l) => sum(l.map((t) => t.hr * os.seconds(t))) / sum(l.map(os.seconds));
      const now = easy(state.week), prev = easy(state.week - 1), low = 80, x = (v) => 24 + Math.max(0, Math.min(1, (v - low) / (state.profile.maxHr - low))) * (w - 58), step = (h - 76) / 7;
      const rows = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((name, d) => {
        const own = list.filter((t) => (new Date(t.at).getDay() + 6) % 7 === d), y = d * step + step / 2;
        let bar = '';
        if (own.length) { const a = Math.min(...own.map((t) => t.hr)), b = Math.max(...own.map((t) => t.maxHr ?? t.hr)); bar = `<rect x="${x(a)}" y="${y - 4}" width="${Math.max(8, x(b) - x(a))}" height="8" rx="4" fill="url(#hr)"/><text class="tick" x="${w}" y="${y + 4}" text-anchor="end">${b > a ? `${a}–${b}` : a}</text>`; }
        return `<text class="tick" y="${y + 4}">${name}</text><path d="M24 ${y}H${w - 34}" stroke="rgba(255,240,215,.09)"/>${bar}`;
      }).join('');
      return `<svg width="${w}" height="${h - 74}" role="img" aria-label="Pulsbereich je Tag"><defs><linearGradient id="hr"><stop stop-color="${AMBER}"/><stop offset="1" stop-color="${ORANGE}"/></linearGradient></defs>${rows}</svg>
        <div class="row foot"><span class="stat">${now.length ? n(avg(now), 0) : '<b class="n">–</b>'} <span class="u">bpm locker</span></span><span class="u" style="text-align:right">${now.length ? prev.length ? `${signed(avg(now) - avg(prev))} bpm zur Vorwoche` : 'Vorwoche ohne lockere Tour' : 'Keine lockere Tour in dieser Woche'}<br>${list.some((t) => t.maxHr) ? 'Balken: Ø bis Höchstpuls' : 'Balken: Ø-Puls der Touren'}</span></div>`;
    } },
    ghost: { title: 'Ghost Mode', icon: 'ghost', head: () => '20 km, heute und vor 1 Jahr', body(w, h) {
      const g = D.ghost; if (g.reason) return empty(g.reason);
      const ahead = g.diff <= 0, slow = Math.max(g.now, g.before), wide = w > 420, size = Math.min(wide ? h : w, h - (wide ? 0 : 190)), c = size / 2;
      const ring = (r, share, stroke, more = '') => { const a = share * 2 * Math.PI * 0.999, ex = c + r * Math.sin(a), ey = c - r * Math.cos(a); return `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="rgba(255,240,215,.1)" stroke-width="2"/><path d="M${c} ${c - r}A${r} ${r} 0 ${share > 0.5 ? 1 : 0} 1 ${ex} ${ey}" fill="none" stroke="${stroke}" stroke-width="7" stroke-linecap="round" ${more}/><circle cx="${ex}" cy="${ey}" r="6" fill="#fff" ${more}/>`; };
      // Beide starten gleichzeitig: gezeigt ist, wie weit jeder ist, wenn der Schnellere im Ziel ankommt.
      const fast = Math.min(g.now, g.before);
      return `<div class="split ${wide ? '' : 'tall'}"><svg width="${size}" height="${size}" style="flex:none" role="img" aria-label="Du ${ahead ? 'liegst vor' : 'liegst hinter'} deinem Ich von vor zwölf Monaten"><defs><filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
        ${ring(c - 14, fast / g.now, ORANGE, 'filter="url(#glow)"')}${ring(c - 34, fast / g.before, C.easy, 'opacity=".75"')}
        <text x="${c}" y="${c - 6}" text-anchor="middle" fill="#fff1dc" font-size="${wide ? 46 : 42}" font-weight="300" letter-spacing="-1.500">${ahead ? '−' : '+'}${ms(g.diff)}</text><text x="${c}" y="${c + 18}" text-anchor="middle" class="tick" font-size="13">min auf 20 km</text><text x="${c}" y="${c + 38}" text-anchor="middle" fill="${ahead ? AMBER : C.easy}" font-size="14" font-weight="600">${f(Math.abs(g.percent), 1)} % ${ahead ? 'schneller' : 'langsamer'}</text></svg>
        <div class="stack" style="width:100%"><div class="row"><span class="stat"><b class="n">${ms(g.now)}</b><span class="u" style="color:#ff9b68">Heute</span></span><span class="stat" style="text-align:right"><b class="n">${ms(g.before)}</b><span class="u" style="color:${C.easy}">Vor 12 Monaten</span></span></div>
        <p style="font-weight:600">${ahead ? 'Fortschritt' : 'Rückgang'} gegenüber dem Vorjahr</p><p class="why">Grobe Schätzung aus je drei schnellen Touren in 8 Wochen, umgerechnet nach Riegel. Strecke, Wind und Höhenprofil verändern das Ergebnis.</p></div></div>`;
    } },
    curve: { title: 'Leistungskurve', icon: 'form', head: () => 'Bestwerte', body(w, h) {
      const { points, ftp } = D.curve, name = (s) => (s < 60 ? `${s} s` : `${f(s / 60)} min`), scale = weights(), kilo = (watts, at) => { const k = os.perKilo(watts, at, scale); return k ? `${k.approx ? '<span class="u">ca.</span> ' : ''}${f(k.value, 2)}` : ''; };
      if (!points.length) return empty(embedded ? 'Noch keine Bestwerte. Sie kommen mit dem nächsten Abruf, wenn du mit Leistungsmesser gefahren bist.' : 'Dafür braucht es Dateien mit Watt im Sekundentakt oder den Abruf von Coros in der App.');
      const late = points.filter((p) => p.recent), missing = D.tours.filter((t) => t.watts && !t.best).length, W = w - 10, H = mobile() ? 210 : 190, all = [...points.map((p) => p.watts), ...late.map((p) => p.recent.watts)], low = Math.min(...all, D.ftp ?? Infinity) * 0.85, high = Math.max(...all, D.ftp ?? 0) * 1.06, a = Math.log(points[0].secs), b = Math.log(points.at(-1).secs);
      const x = (s) => (b > a ? 16 + (Math.log(s) - a) / (b - a) * (W - 34) : W / 2), y = (v) => H - 20 - (v - low) / (high - low) * (H - 34), path = (list, get) => list.map((p, i) => `${i ? 'L' : 'M'}${x(p.secs).toFixed(1)} ${y(get(p)).toFixed(1)}`).join(''), line = path(points, (p) => p.watts);
      const ticks = points.filter((p) => points.length < 7 || [5, 30, 60, 300, 1200, 3600].includes(p.secs));
      return `<div class="scroll" tabindex="0"><svg width="${W}" height="${H}" role="img" aria-label="Beste Leistung über ${points.map((p) => `${name(p.secs)}: ${f(p.watts)} Watt`).join(', ')}"><defs><linearGradient id="fall" x2="0" y2="1"><stop stop-color="${ORANGE}" stop-opacity=".34"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/></linearGradient></defs>
        ${points.length > 1 ? `<path d="${line}L${x(points.at(-1).secs)} ${H - 18}L${x(points[0].secs)} ${H - 18}Z" fill="url(#fall)"/><path d="${line}" fill="none" stroke="${AMBER}" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
        ${late.length > 1 ? `<path d="${path(late, (p) => p.recent.watts)}" fill="none" stroke="${C.easy}" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round"/>` : ''}
        ${D.ftp ? `<path d="M0 ${y(D.ftp)}H${W}" stroke="#fff1dc" stroke-dasharray="3 5" opacity=".6"/><text class="tick" x="0" y="${y(D.ftp) - 5}">FTP</text>` : ''}
        ${points.map((p) => `<circle cx="${x(p.secs)}" cy="${y(p.watts)}" r="3.500" fill="#fff1dc"/>`).join('')}${ticks.map((p) => `<text class="tick" x="${x(p.secs)}" y="${H - 3}" text-anchor="middle">${p.secs < 60 ? `${p.secs}s` : `${f(p.secs / 60)}′`}</text>`).join('')}</svg>
        ${late.length ? `<p class="keys"><span style="--c:${AMBER}">Bestwert</span><span style="--c:${C.easy}">letzte 90 Tage</span></p>` : ''}
        <table class="tight"><thead><tr><th>Dauer</th><th>Watt</th>${scale.length ? '<th>W/kg</th>' : ''}${late.length ? '<th>90 Tage</th>' : ''}<th>Datum</th></tr></thead><tbody>${points.map((p) => `<tr><td>${name(p.secs)}</td><td><b>${f(p.watts)}</b></td>${scale.length ? `<td>${kilo(p.watts, p.at)}</td>` : ''}${late.length ? `<td>${p.recent ? f(p.recent.watts) : '–'}</td>` : ''}<td>${full(p.at)}</td></tr>`).join('')}</tbody></table>
        <p class="why" style="margin-top:8px">${ftp ? `FTP aus 20 Minuten: ${f(ftp.watts)} W, vom ${full(ftp.at)}. Eine Faustregel, die App übernimmt sie nicht.` : ''}${D.ftp ? '' : ' Deine FTP trägst du im Fahrerprofil ein.'}${missing ? ` ${plural(missing, 'Tour', 'Touren')} mit Leistungsmesser noch ohne Sekundendaten, kurze Bestwerte können noch steigen.` : ''}</p>${scale.length && (D.ftp || ftp) ? `<p class="why" style="margin-top:4px"><b>${D.ftp ? 'Deine FTP pro Kilo' : 'Geschätzt aus der Faustregel'}: ${f((D.ftp ?? ftp.watts) / scale.at(-1).kg, 2)} W/kg</b> bei ${f(scale.at(-1).kg, 1)} kg</p>` : ''}</div>`;
    } },
    pulsezones: { title: 'Pulszonen', icon: 'heart', head: () => segs('zoneRange', RANGES, state.zoneRange), body() {
      const z = os.pulseZones(D.tours, state.profile.maxHr, os.shift(state.now, -state.zoneRange)), hr = state.profile.maxHr;
      if (!z.total) return empty(waiting('Pulsverlauf'));
      return `${zoneBars(z.seconds, z.total, pulseNames(), PULSE_COLORS)}
        <p class="why foot">Echte Fahrzeit je Pulsbereich aus ${plural(z.count, 'Tour', 'Touren')}. Maximalpuls ${f(hr)}${state.hrSet ? '' : ', eine Vorgabe: Trag deinen im Fahrerprofil ein'}.${z.without ? ` ${plural(z.without, 'Tour', 'Touren')} noch ohne Verlauf.` : ''}</p>`;
    } },
    pulsecurve: { title: 'Pulskurve', icon: 'heart', head: () => 'Höchster Ø Puls je Dauer', body(w, h) {
      const points = os.pulses(D.tours, state.now); if (!points.length) return empty(waiting('Pulsverlauf'));
      const late = points.filter((p) => p.recent), H = Math.max(110, h - 266), all = [...points.map((p) => p.value), ...late.map((p) => p.recent.value)], lo = Math.min(...all) - 6, hi = Math.max(...all) + 6, a = Math.log(points[0].secs), b = Math.log(points.at(-1).secs);
      const x = (secs) => 30 + (b > a ? (Math.log(secs) - a) / (b - a) : 0.5) * (w - 44), y = (v) => H - 20 - (v - lo) / (hi - lo) * (H - 28), path = (list, get) => `M${list.map((p) => `${x(p.secs).toFixed(1)} ${y(get(p)).toFixed(1)}`).join('L')}`, marks = [5, 30, 60, 300, 1200, 3600], steps = [lo + 6, hi - 6].map(Math.round);
      return `<svg width="${w}" height="${H}" role="img" aria-label="Höchster Durchschnittspuls: ${points.map((p) => `${secName(p.secs)} ${p.value}`).join(', ')}">${steps.map((v) => `<path d="M30 ${y(v).toFixed(1)}H${w}" stroke="rgba(255,240,215,.1)"/><text class="tick" y="${(y(v) + 4).toFixed(1)}">${v}</text>`).join('')}<path d="${path(points, (p) => p.value)}" fill="none" stroke="#f0705c" stroke-width="2.5" stroke-linejoin="round"/>${late.length > 1 ? `<path d="${path(late, (p) => p.recent.value)}" fill="none" stroke="${C.easy}" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round"/>` : ''}${points.filter((p) => marks.includes(p.secs)).map((p) => `<text class="tick" x="${x(p.secs).toFixed(1)}" y="${H - 3}" text-anchor="middle">${secTick(p.secs)}</text>`).join('')}</svg>
        <p class="keys"><span style="--c:#f0705c">Insgesamt</span><span style="--c:${C.easy}">letzte 90 Tage</span></p>
        <table class="tight"><thead><tr><th>Dauer</th><th>bpm</th><th>90 Tage</th><th>Datum</th></tr></thead><tbody>${points.filter((p) => marks.includes(p.secs)).map((p) => `<tr><td>${secName(p.secs)}</td><td><b>${p.value}</b></td><td>${p.recent?.value ?? '–'}</td><td>${full(p.at)}</td></tr>`).join('')}</tbody></table>
        <p class="why foot">Am Handgelenk können Messfehler kurze Spitzen erzeugen.</p>`;
    } },
    strength: { title: 'Stärkenprofil', icon: 'zone', head: () => 'Bestwert und 90 Tage', body() {
      const kinds = [[5, 'Sprint'], [60, 'Kurz und hart'], [300, 'Mittlere Dauer'], [1200, 'Lange Dauer']], scale = weights(), list = kinds.map(([secs, name]) => ({ name, secs, p: D.curve.points.find((p) => p.secs === secs) })), cp = os.critical(D.curve.points);
      if (!list.some((x) => x.p)) return empty(waiting('Leistung', 'Dafür brauchst du einen Leistungsmesser.'));
      const kilo = (watts, at) => { const k = os.perKilo(watts, at, scale); return k ? `, ${k.approx ? 'ca. ' : ''}${f(k.value, 2)} W/kg` : ''; };
      return `<ul class="bars power4">${list.map(({ name, secs, p }) => `<li><b>${name} <span class="u">${secName(secs)}</span></b><span>${p ? `<b>${f(p.watts)} W</b>${kilo(p.watts, p.at)}` : 'noch kein Wert'}</span><u style="--w:${p?.recent ? (p.recent.watts / p.watts * 100).toFixed(1) : 0}%"></u><span class="u">${p ? full(p.at) : ''}</span><span class="u">${p?.recent ? `90 Tage: ${f(p.recent.watts)} W, ${f(p.recent.watts / p.watts * 100)} %` : p ? 'in 90 Tagen kein Wert' : ''}</span></li>`).join('')}</ul>
        <p class="why foot">${cp ? `<b>Critical Power etwa ${f(cp.watts)} W</b>, dazu ein Vorrat von ${f(cp.kj, 1)} kJ für alles darüber. Schätzung aus ${cp.count} Bestwerten zwischen 2 und 20 Minuten, sie ersetzt deine FTP nicht.` : 'Critical Power braucht drei passende Bestwerte zwischen 2 und 20 Minuten.'} Der Balken zeigt die letzten 90 Tage im Verhältnis zu deinem Bestwert.</p>`;
    } },
    forecast: { title: 'Formvorschau', icon: 'form', head: () => 'Nächste 14 Tage', body(w, h) {
      const p = os.forecast(D.course); if (!p) return empty('Die Vorschau braucht mindestens 28 Tage Verlauf.');
      const wide = w > 700, W = wide ? Math.round(w * 0.6) : w, H = wide ? h - 26 : 190, past = D.course.slice(-15), all = [...past, ...p.rest, ...p.train].map((d) => d.form), lo = Math.min(0, ...all) - 3, hi = Math.max(0, ...all) + 3, x = (i) => 28 + i / 28 * (W - 40), y = (v) => H - 20 - (v - lo) / (hi - lo) * (H - 28), now = past.length - 1, today = D.course.at(-1);
      const path = (list, from) => `M${list.map((d, i) => `${x(from + i).toFixed(1)} ${y(d.form).toFixed(1)}`).join('L')}`, zone = (d) => os.formZone(d.form, d.fitness)?.name ?? '';
      const row = (name, d) => `<tr><td>${name}</td><td><b>${signed(d.form)}</b></td><td>${f(d.fitness)}</td><td>${zone(d)}</td></tr>`;
      return `<div class="${wide ? 'split' : ''}"><div style="flex:none;width:${W}px"><svg width="${W}" height="${H}" role="img" aria-label="Form heute ${signed(today.form)}, in 14 Tagen mit Pause ${signed(p.rest.at(-1).form)}, mit üblichem Training ${signed(p.train.at(-1).form)}"><rect x="${x(now).toFixed(1)}" width="${(W - x(now)).toFixed(1)}" height="${H - 18}" fill="rgba(255,240,215,.05)"/><path d="M28 ${y(0).toFixed(1)}H${W}" stroke="rgba(255,240,215,.2)"/><text class="tick" y="${(y(0) + 4).toFixed(1)}">0</text><path d="${path(past, 0)}" fill="none" stroke="#fff1dc" stroke-width="2.5" stroke-linejoin="round"/><path d="${path([today, ...p.rest], now)}" fill="none" stroke="${C.easy}" stroke-width="2.5" stroke-dasharray="4 5"/><path d="${path([today, ...p.train], now)}" fill="none" stroke="${AMBER}" stroke-width="2.5" stroke-dasharray="4 5"/><text class="tick" x="28" y="${H - 3}">${day(past[0].day)}</text><text class="tick" x="${x(now).toFixed(1)}" y="${H - 3}" text-anchor="middle">heute</text><text class="tick" x="${W}" y="${H - 3}" text-anchor="end">${day(p.rest.at(-1).day)}</text></svg>
        <p class="keys" style="margin:6px 0"><span style="--c:#fff1dc">bisher</span><span style="--c:${C.easy}">mit Pause</span><span style="--c:${AMBER}">wie üblich</span></p></div>
        <div style="flex:1"><table class="tight"><thead><tr><th></th><th>Form</th><th>Fitness</th><th>Bereich</th></tr></thead><tbody>${row('Heute', today)}${row('Pause, 7 Tage', p.rest[6])}${row('Pause, 14 Tage', p.rest[13])}${row('Üblich, 7 Tage', p.train[6])}${row('Üblich, 14 Tage', p.train[13])}</tbody></table>
        <p class="why" style="margin-top:8px">Eine Vorschau, keine Vorhersage. „Wie üblich“ heißt: jeden Tag ${f(p.usual)} Belastung, dein Tagesschnitt der letzten 28 Tage.${embedded ? ' Krafttraining zählt hier nicht mit.' : ''}</p></div></div>`;
    } },
    cadence: { title: 'Trittfrequenz', icon: 'wave', head: () => '12 Monate', body(w, h) {
      const c = os.cadences(D.tours, os.shift(state.now, -365)); if (!c.total) return empty(waiting('Trittfrequenz', 'Dafür brauchst du einen Leistungsmesser oder Trittfrequenzsensor.'));
      const H = h - 118, high = Math.max(...c.steps.map((s) => s.secs)), step = w / c.steps.length;
      return `<p><b class="n">${f(c.average)}</b> <span class="u">U/min im Schnitt beim Treten</span></p><svg width="${w}" height="${H}" style="margin-top:8px" role="img" aria-label="${c.steps.map((s) => `${s.from}: ${f(s.secs / c.total * 100)} Prozent`).join(', ')}"><path d="M0 ${H - 17}H${w}" stroke="rgba(255,240,215,.16)"/>${c.steps.map((s, i) => { const b = s.secs / high * (H - 40), mid = i * step + step / 2; return `<rect x="${(i * step + step * 0.14).toFixed(1)}" y="${(H - 18 - b).toFixed(1)}" width="${(step * 0.72).toFixed(1)}" height="${b.toFixed(1)}" rx="4" fill="${s.secs === high ? AMBER : '#cdbfa9'}" opacity="${s.secs === high ? 1 : 0.45}"/>${s.secs / c.total >= 0.01 ? `<text class="tick" x="${mid.toFixed(1)}" y="${(H - 23 - b).toFixed(1)}" text-anchor="middle">${f(s.secs / c.total * 100)}%</text>` : ''}<text class="tick" x="${mid.toFixed(1)}" y="${H - 3}" text-anchor="middle">${i === 0 ? '<50' : i === 8 ? '120+' : s.from}</text>`; }).join('')}</svg>
        <p class="why foot">Aus ${plural(c.count, 'Tour', 'Touren')} mit Trittfrequenz. ${f(c.coast * 100)} % der Fahrzeit hast du gerollt.</p>`;
    } },
    drift: { title: 'Ausdauer', icon: 'heart', head: () => 'Entkopplung, 12 Monate', body(w, h) {
      const list = os.drifts(D.tours, os.shift(state.now, -365)); if (!list.length) return empty(waiting('Leistungs- und Pulsverlauf', 'Dafür braucht es Touren ab 45 Minuten mit Leistungsmesser und Puls.'));
      const H = h - 122, last = list.at(-1), lo = Math.min(0, ...list.map((x) => x.value)) - 1, hi = Math.max(8, ...list.map((x) => x.value)) + 1, y = (v) => H - 18 - (v - lo) / (hi - lo) * (H - 28), from = list[0].at, x = (t) => 34 + (last.at > from ? (t - from) / (last.at - from) : 0.5) * (w - 46);
      return `<p><b class="n">${signed(os.middle(list.map((p) => p.value)), 1)} %</b> <span class="u">mittlerer Wert aus ${plural(list.length, 'Tour', 'Touren')}, zuletzt ${signed(last.value, 1)} %</span></p><svg width="${w}" height="${H}" style="margin-top:8px" role="img" aria-label="Entkopplung je Tour: ${list.map((p) => `${day(p.at)} ${f(p.value, 1)} Prozent`).join(', ')}"><rect x="30" y="${y(5).toFixed(1)}" width="${w - 30}" height="${(y(lo) - y(5)).toFixed(1)}" fill="${C.easy}" opacity=".12"/><path d="M30 ${y(5).toFixed(1)}H${w}" stroke="${C.easy}" stroke-dasharray="3 4" opacity=".8"/><text class="tick" y="${(y(5) + 4).toFixed(1)}">5 %</text><text class="tick" y="${(y(0) + 4).toFixed(1)}">0 %</text><path d="M30 ${y(0).toFixed(1)}H${w}" stroke="rgba(255,240,215,.16)"/>${list.map((p) => `<circle cx="${x(p.at).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4.500" fill="${p.value <= 5 ? C.easy : AMBER}"/>`).join('')}<text class="tick" x="34" y="${H - 3}">${day(from)}</text>${list.length > 1 ? `<text class="tick" x="${w}" y="${H - 3}" text-anchor="end">${day(last.at)}</text>` : ''}</svg>
        <p class="why foot">So viel mehr Puls brauchst du in der zweiten Hälfte für dieselbe Leistung. Bis 5 % gilt als gute Grundlage. Aussagekräftig nur bei gleichmäßigen Touren: War die erste Hälfte härter, wird der Wert negativ.</p>`;
    } },
    rise: { title: 'Klettern', icon: 'form', head: () => 'Höhenmeter je Stunde', body() {
      const list = os.climbs(D.tours, state.now); if (!list.length) return empty(waiting('Höhenverlauf'));
      return `<table class="tight"><thead><tr><th>Dauer</th><th>Bestwert</th><th>Datum</th><th>90 Tage</th></tr></thead><tbody>${list.map((x) => `<tr><td>${f(x.secs / 60)} min</td><td><b>${f(x.value)}</b></td><td>${full(x.at)}</td><td>${x.recent ? f(x.recent.value) : '–'}</td></tr>`).join('')}</tbody></table>
        <p class="why" style="margin-top:12px">Dein schnellster Höhengewinn über diese Zeit, hochgerechnet auf eine Stunde. Aus ${f(D.tours.filter((t) => t.rise).length)} von ${plural(D.tours.length, 'Tour', 'Touren')}. Funktioniert auch ohne Leistungsmesser. Kurze Hügel und der Höhenmesser der Uhr machen die Werte ungenau.</p>`;
    } },
    watts: { title: 'Leistungswerte', icon: 'zone', head: () => '90 Tage, davor 90', body(w, h) {
      const p = D.power; if (!p) return empty('Deine Touren enthalten keine Leistungswerte. Dafür brauchst du einen Leistungsmesser.');
      const rows = [['Ø Leistung, W', 'watts', 0], ['Normalized Power, W', 'np', 0], ['Intensität, NP / FTP', 'intensity', 2], ['Gleichmäßigkeit, NP\u00a0/\u00a0Ø', 'even', 2], ['Watt je Herzschlag', 'beat', 2], ['Arbeit gesamt, kJ', 'kj', 0]], show = (v, d) => (v === null ? '–' : f(v, d));
      const known = p.months.map((m, i) => ({ ...m, i })).filter((m) => m.value !== null), H = Math.max(90, h - 32 - rows.length * 31 - 58), lo = Math.min(...known.map((m) => m.value)), hi = Math.max(...known.map((m) => m.value)), x = (i) => 12 + i / 11 * (w - 24), y = (v) => (hi > lo ? H - 24 - (v - lo) / (hi - lo) * (H - 46) : H / 2);
      const chart = known.length > 1 ? `<p class="u" style="margin-top:8px">Watt je Herzschlag nach Monaten</p><svg width="${w}" height="${H}" role="img" aria-label="Watt je Herzschlag: ${known.map((m) => `${month(m.at)} ${f(m.value, 2)}`).join(', ')}"><path d="${smooth(known.map((m) => [x(m.i), y(m.value)]))}" fill="none" stroke="${AMBER}" stroke-width="2.500" stroke-linecap="round"/>${known.map((m) => `<circle cx="${x(m.i)}" cy="${y(m.value)}" r="3.500" fill="#fff1dc"/><text class="tick" x="${x(m.i)}" y="${y(m.value) - 9}" text-anchor="middle">${f(m.value, 2)}</text>`).join('')}${known.map((m) => `<text class="tick" x="${x(m.i)}" y="${H - 3}" text-anchor="middle">${month(m.at)}</text>`).join('')}</svg>` : '';
      return `<table class="tight"><thead><tr><th>${plural(p.now.count, 'Tour', 'Touren')}, davor ${f(p.before.count)}</th><th>Jetzt</th><th>Davor</th><th>+/−</th></tr></thead><tbody>${rows.map(([label, key, d]) => `<tr><td>${label}</td><td><b>${show(p.now[key], d)}</b></td><td>${show(p.before[key], d)}</td><td>${p.change[key] === null ? '–' : `${signed(p.change[key])} %`}</td></tr>`).join('')}</tbody></table>${chart}
        ${D.ftp ? '' : '<p class="why" style="margin-top:6px">Für die Intensität fehlt deine FTP im Fahrerprofil.</p>'}`;
    } },
    bests: { title: 'Bestwerte', icon: 'shield', head: () => (D.tours.length ? `seit ${full(D.tours[0].at)}` : ''), body() {
      const part = (title, ids) => { const own = ids.map((id) => D.bests.find((x) => x.id === id)).filter(Boolean); return own.length ? `<tr><th colspan="3" scope="colgroup">${title}</th></tr>${own.map((x) => `<tr><td>${BEST[x.id][0]}${x.id === 'np' ? ` <span class="u">bei Ø\u00a0${f(x.tour.watts)}\u00a0W</span>` : ''}${x.fresh ? ' <span class="new">neu</span>' : ''}</td><td><b>${BEST[x.id][1](x.value)}</b></td><td>${x.id === 'week' ? 'ab ' : ''}${full(x.at)}</td></tr>`).join('')}` : ''; };
      if (!D.bests.length) return empty('Noch keine Touren mit Distanz oder Leistung.');
      return `<div class="scroll" tabindex="0"><table class="tight">${part('Leistung, Touren ab 20 Minuten', ['watts', 'np'])}${part('Arbeit und Belastung', ['kj', 'load'])}${part('Strecke', ['fast20', 'fast50', 'long', 'climb', 'week'])}</table></div>`;
    } },
    rides: { title: 'Touren mit Leistung', icon: 'list', head: () => plural(D.power?.list.length ?? 0, 'Tour', 'Touren'), body() {
      if (!D.power) return empty('Deine Touren enthalten keine Leistungswerte. Dafür brauchst du einen Leistungsmesser.');
      const show = (v, d = 0) => (v == null ? '–' : f(v, d)), cols = [['Datum', (t) => opener(t, day(t.at))], ['km', (t) => show(t.km, 1)], ['Ø W', (t) => f(t.watts)], ['NP', (t) => show(t.np)], ['Zonen', zoneStrip], ['Intensität', (t, p) => show(p.intensity, 2)], ['NP / Ø', (t, p) => show(p.even, 2)], ['kJ', (t, p) => f(p.kj)], ['Belastung', (t) => (D.ftp ? f(D.loads.get(t.id).value) : '–')]];
      return `<div class="scroll" tabindex="0"><table class="many"><thead><tr>${cols.map(([name]) => `<th>${name}</th>`).join('')}</tr></thead><tbody>${D.power.list.map((t) => { const p = os.powerOf(t, D.ftp); return `<tr data-ride="${esc(t.id)}">${cols.map(([, get]) => `<td>${get(t, p)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
    } },
    zones: { title: 'Leistungszonen', icon: 'zone', head: () => (!D.ftp ? '' : state.view === 'overview' ? '12 Monate' : segs('powerRange', RANGES, state.powerRange)), body(w, h) {
      if (!D.ftp) return `<p>Für die Zonen fehlt deine FTP: die Leistung, die du etwa eine Stunde halten kannst.</p><form class="ftp" novalidate><label>FTP in Watt<input name="ftp" inputmode="numeric" autocomplete="off"></label><button class="pill main">Speichern</button></form>${D.curve.ftp ? `<p class="why" style="margin-top:14px">Zum Vergleich: Die Faustregel aus deinen besten 20 Minuten ergibt ${f(D.curve.ftp.watts)} W. Die App übernimmt sie nicht.</p>` : ''}<p class="why" style="margin-top:8px">Du kannst den Wert jederzeit im Fahrerprofil ändern.</p>`;
      const z = state.view === 'overview' ? D.zones : os.zones(D.tours, { ftp: D.ftp }, os.shift(state.now, -state.powerRange)), bounds = os.zoneBounds(D.ftp), open = z.without ? ` ${plural(z.without, 'Tour', 'Touren')} mit Leistungsmesser noch ohne Sekundendaten${embedded ? ', sie kommen nach und nach, höchstens 50 am Tag' : ''}.` : '';
      if (z.reason) return empty(`${z.reason}${open}`);
      const size = Math.min(w, h - 326), c = size / 2, r = c - 13, best = z.seconds.indexOf(Math.max(...z.seconds)); let from = 0;
      const arcs = z.seconds.map((s, i) => { const share = s / z.total, a = from * 2 * Math.PI, b = (from + share) * 2 * Math.PI - 0.035; from += share; if (b <= a) return ''; const p = (q) => `${(c + r * Math.sin(q)).toFixed(1)} ${(c - r * Math.cos(q)).toFixed(1)}`; return `<path d="M${p(a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}" fill="none" stroke="${ZONE_COLORS[i]}" stroke-width="15"/>`; }).join('');
      return `${size >= 120 ? `<svg width="${size}" height="${size}" style="margin:0 auto 8px" aria-hidden="true">${arcs}<text x="${c}" y="${c + 5}" text-anchor="middle" fill="#fff1dc" font-size="32" font-weight="300">Z${best + 1}</text><text x="${c}" y="${c + 23}" text-anchor="middle" class="tick">${hm(z.total)} h</text></svg>` : `<span class="strip big" aria-hidden="true">${z.seconds.map((s, i) => (s / z.total >= 0.005 ? `<i style="flex:${(s / z.total * 100).toFixed(1)};background:${ZONE_COLORS[i]}"></i>` : '')).join('')}</span>`}
        <div class="zone-list seven">${z.seconds.map((s, i) => `<div><s style="--c:${ZONE_COLORS[i]}"></s><span>Z${i + 1}</span><span>${bounds[i].name}<br><span class="u">${wattSpan(bounds[i])}</span></span><span class="u">${hm(s)} h</span><b>${f(s / z.total * 100)} %</b></div>`).join('')}</div>
        <p class="why foot">FTP ${f(D.ftp)} W, aus ${plural(z.count, 'Tour', 'Touren')}.${open}</p>`;
    } },
    top: { title: 'Stärkste Touren', icon: 'zone', head: () => 'nach Belastung', body(w, h) {
      const list = [...D.year].sort((a, b) => D.loads.get(b.id).value - D.loads.get(a.id).value).slice(0, Math.max(3, Math.floor((h - (state.view === 'overview' ? 120 : 0)) / 52))), max = D.loads.get(list[0]?.id)?.value ?? 1;
      const why = state.view === 'overview' ? `<p class="why foot">${[D.ghost.reason && `Ghost Mode: ${D.ghost.reason}`, D.zones.reason && `Leistungszonen: ${D.zones.reason}`].filter(Boolean).join('<br>')}</p>` : '';
      return `<ul class="bars" style="margin:4px 0 0">${list.map((t) => { const v = D.loads.get(t.id).value; return `<li><b>${full(t.at)}</b><b>${f(v)}</b><span>${[t.km && `${f(t.km, 1)} km`, `${hm(os.seconds(t))} h`].filter(Boolean).join(', ')}</span><span>Belastung</span><u style="--w:${(v / max * 100).toFixed(1)}%"></u></li>`; }).join('')}</ul>${why}`;
    } },
    pulse: { title: 'Puls zu Leistung', icon: 'dots', head: () => '12 Monate', body(w, h) {
      const p = D.pulse; if (!p) return empty(`Dafür braucht es mindestens 10 Touren mit Leistung und Puls. Bisher sind es ${D.year.filter((t) => t.watts && t.hr).length}.`);
      const list = D.year.filter((t) => t.watts && t.hr), H = h - 58, xs = list.map((t) => t.watts), ys = list.map((t) => t.hr), x0 = Math.min(...xs) - 8, x1 = Math.max(...xs) + 8, y0 = Math.min(...ys) - 6, y1 = Math.max(...ys) + 6;
      const x = (v) => 34 + (v - x0) / (x1 - x0) * (w - 40), y = (v) => H - 20 - (v - y0) / (y1 - y0) * (H - 26), line = (o) => [x0, x1].map((v) => `${x(v)} ${y(p.base + p.slope * v + o)}`).join('L');
      return `<svg width="${w}" height="${H}" role="img" aria-label="Durchschnittspuls gegen Durchschnittsleistung mit Ausgleichsgerade"><clipPath id="area"><rect x="34" width="${w - 34}" height="${H - 18}"/></clipPath><g clip-path="url(#area)"><path d="M${line(p.sd)}" stroke="${C.high}" stroke-dasharray="3 5" opacity=".7"/><path d="M${line(0)}" stroke="#fff1dc" stroke-width="1.500"/></g>
        ${list.map((t) => `<circle cx="${x(t.watts).toFixed(1)}" cy="${y(t.hr).toFixed(1)}" r="${p.high.has(t.id) ? 4.5 : 3}" fill="${p.high.has(t.id) ? C.high : '#fff1dc'}" opacity="${p.high.has(t.id) ? 1 : 0.5}"/>`).join('')}
        <text class="tick" y="12">bpm</text><text class="tick" y="${y(Math.ceil(y0 / 10) * 10) + 4}">${Math.ceil(y0 / 10) * 10}</text><text class="tick" y="${y(Math.floor(y1 / 10) * 10) + 4}">${y(Math.floor(y1 / 10) * 10) > 24 ? Math.floor(y1 / 10) * 10 : ''}</text><text class="tick" x="34" y="${H - 3}">${f(x0)} W</text><text class="tick" x="${w}" y="${H - 3}" text-anchor="end">${f(x1)} W</text></svg>
        <div class="row foot"><span>${n(p.high.size, 0, 'm')} <span class="u">von ${f(p.count)} Touren mit hohem Puls für die Leistung</span></span><span class="u" style="text-align:right">Auffälligkeit, keine Diagnose</span></div>`;
    } },
    wave: { title: 'Cycling Soundwave', icon: 'wave', head: months12, body(w, h) {
      const list = D.year, loads = list.map((t) => D.loads.get(t.id).value), top = Math.max(1, ...loads), limit = [...loads].sort((a, b) => b - a)[Math.max(0, Math.ceil(loads.length * 0.07) - 1)] ?? Infinity;
      const H = h - 104, from = os.shift(state.now, -365), x = (t) => 2 + (t - from) / (state.now - from) * (w - 4), km = sum(list.map((t) => t.km ?? 0)), withKm = list.filter((t) => t.km && t.moving), climbs = list.filter((t) => t.climb != null);
      const bar = (strong) => list.map((t, i) => { if ((loads[i] >= limit) !== strong) return ''; const half = Math.max(1.5, loads[i] / top * H / 2); return `M${x(t.at).toFixed(1)} ${(H / 2 - half).toFixed(1)}v${(half * 2).toFixed(1)}`; }).join('');
      const marks = []; for (const d = new Date(from); d.getTime() < state.now; ) { d.setMonth(d.getMonth() + 1, 1); if (d.getTime() < state.now - 14 * DAY) marks.push(d.getTime()); }
      return `<div class="row"><span>${n(km, 0, '')} <span class="u">km</span></span><span>${n(sum(list.map(os.seconds)) / 3600, 0, 'm')} <span class="u">h Fahrzeit</span></span><span>${withKm.length ? n(sum(withKm.map((t) => t.km)) / (sum(withKm.map((t) => t.moving)) / 3600), 1, 'm') : '–'} <span class="u">km/h</span></span><span>${n(list.length, 0, 'm')} <span class="u">Touren</span></span></div>
        <svg width="${w}" height="${H + 16}" style="margin-top:4px" role="img" aria-label="Belastung jeder Tour der letzten zwölf Monate"><path d="${bar(false)}" stroke="#cdbfa9" stroke-width="${list.length > 250 ? 1.4 : 2}" stroke-linecap="round" opacity=".62"/><path d="${bar(true)}" stroke="${ORANGE}" stroke-width="3" stroke-linecap="round" style="filter:drop-shadow(0 0 6px ${ORANGE})"/>${marks.filter((_, i) => w > 420 || i % 2).map((t) => `<text class="tick" x="${x(t)}" y="${H + 13}">${month(t).replace('.', '')}</text>`).join('')}</svg>
        <div class="row foot"><span><b>${f(Math.max(0, ...list.map((t) => t.km ?? 0)), 1)}</b> <span class="u">km längste Tour</span></span>${climbs.length ? `<span><b>${f(sum(climbs.map((t) => t.climb)))}</b> <span class="u">Höhenmeter</span></span>` : ''}<span><b>${f(list.length ? km / Math.max(1, list.filter((t) => t.km).length) : 0, 1)}</b> <span class="u">km pro Tour</span></span></div>`;
    } },
    form: { title: 'Form-Welle', icon: 'form', head: () => 'Letzte 12 Wochen', body(w, h) {
      const list = D.course.slice(-84), s = list.at(-1), H = h - 50, weeks = D.tours.filter((t) => t.at > state.now - 84 * DAY), score = Math.round(os.formScore(s.form));
      // Die Tagesbelastung ist über 7 Tage geglättet, sonst wäre sie eine Zickzacklinie.
      const daily = list.map((_, i) => mean(D.course.slice(Math.max(0, D.course.length - list.length + i - 6), D.course.length - list.length + i + 1).map((d) => d.load)));
      const all = [...list.flatMap((d) => [d.fitness, d.fatigue, d.form]), ...daily], lo = Math.min(...all), hi = Math.max(...all), x = (i) => i / Math.max(1, list.length - 1) * w, y = (v) => H - 6 - (v - lo) / (hi - lo || 1) * (H - 14);
      const path = (values, stroke, width, more = '') => `<path d="${smooth(values.map((v, i) => [x(i), y(v)]).filter((_, i) => i % 3 === (list.length - 1) % 3))}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" ${more}/>`;
      const label = os.formZone(s.form, s.fitness)?.name ?? 'Noch zu wenig Daten';
      const per = (key) => { const own = weeks.filter((t) => key(t) != null); return own.length ? sum(own.map(key)) / 12 : null; }, km = per((t) => t.km), hours = per(os.seconds), climb = per((t) => t.climb);
      return `<svg width="${w}" height="${H}" role="img" aria-label="Verlauf von Fitness, Ermüdung, Form und Belastung">${path(daily, '#8d8475', 1.5, 'opacity=".8"')}${path(list.map((d) => d.fatigue), ORANGE, 2)}${path(list.map((d) => d.form), C.easy, 2)}${path(list.map((d) => d.fitness), AMBER, 2.5, `style="filter:drop-shadow(0 0 6px ${AMBER})"`)}</svg>
        <div style="position:absolute;left:50%;top:${H / 2}px;transform:translate(-50%,-50%);text-align:center;padding:10px 26px;background:radial-gradient(closest-side,rgba(38,35,26,.94),rgba(38,35,26,.8) 62%,transparent)"><b class="n xl">${signed(s.form)}</b><div style="font-weight:600">${label}</div><div class="u">${score} von 100</div></div>
        <div class="foot"><ul class="legend" style="margin:0 0 5px"><li style="--c:${AMBER}">Fitness</li><li style="--c:${ORANGE}">Ermüdung</li><li style="--c:${C.easy}">Form</li><li style="--c:#8d8475">Belastung${D.mixed ? ', aus Watt und Puls gemischt' : ''}</li></ul><div class="row"><span><b>${km === null ? '–' : f(km)}</b> <span class="u">km pro Woche</span></span><span><b>${f(hours / 3600, 1)}</b> <span class="u">h pro Woche</span></span>${climb === null ? '' : `<span><b>${f(climb)}</b> <span class="u">Höhenmeter pro Woche</span></span>`}</div></div>`;
    } },
    fitness: { title: 'Fitness', icon: 'form', head: () => segs('range', [[42, '6 Wo.'], [84, '3 Mon.'], [0, 'Alles']], state.range), body(w, h) {
      const all = D.course, from = state.range ? Math.max(0, all.length - state.range) : 0, list = all.slice(from), s = all.at(-1), zone = os.formZone(s.form, s.fitness), gain = os.ramp(all), WARM = 42;
      const text = 66, axis = 18, foot = 62, gap = 12, room = h - text - axis - foot - gap, A = Math.round(room * 0.56), B = room - A, top = Math.max(1, ...list.flatMap((d) => [d.fitness, d.fatigue])) * 1.06;
      const x = (i) => i / Math.max(1, list.length - 1) * w, y = (v) => A - v / top * (A - 6), step = Math.max(1, Math.round(list.length / 60));
      const line = (get) => { const pts = list.map((d, i) => [x(i), get(d)]).filter((_, i) => i % step === (list.length - 1) % step); return smooth(pts); };
      // Die Form in Prozent ist in den ersten sechs Wochen nicht aussagekräftig, weil die Fitness bei 0 beginnt.
      const forms = list.map((d, i) => ({ i, v: from + i >= WARM ? os.formZone(d.form, d.fitness)?.percent ?? null : null })).filter((p) => p.v !== null), hi = Math.max(30, ...forms.map((p) => p.v)) + 3, lo = Math.min(-36, ...forms.map((p) => p.v)) - 3, z = (v) => A + gap + (hi - v) / (hi - lo) * B;
      const edges = [hi, 25, 5, -10, -30, lo], bands = os.FORM_ZONES.map(([, name], i) => { const a = z(edges[i]), b = z(edges[i + 1]); return `<rect y="${a.toFixed(1)}" width="${w}" height="${(b - a).toFixed(1)}" fill="${FORM_COLORS[i]}" opacity="${zone?.index === i ? 0.3 : 0.13}"/>`; }).join('');
      const names = os.FORM_ZONES.map(([, name], i) => { const a = z(edges[i]), b = z(edges[i + 1]); return b - a > 12 ? `<text class="tick over" x="5" y="${((a + b) / 2 + 4).toFixed(1)}">${name}</text>` : ''; }).join('');
      const young = Math.max(0, Math.min(list.length - 1, WARM - from)), fit = line((d) => y(d.fitness));
      const stat = (label, value, c, more = '') => `<span class="stat"><b class="n m" style="color:${c}">${value}</b><span class="u">${label}${more}</span></span>`;
      return `<div class="row" style="height:${text - 12}px;margin-bottom:12px;align-items:flex-start">${stat('Fitness', f(s.fitness), AMBER)}${stat('Ermüdung', f(s.fatigue), '#ff8d57')}${stat('Form', signed(s.form), '#fff1dc', zone ? `, ${signed(zone.percent)} %` : '')}${stat('Fitness pro Woche', gain === null ? '–' : signed(gain, 1), '#fff1dc')}</div>
        <svg width="${w}" height="${A + gap + B + axis}" data-chart="fitness" data-from="${from}" role="img" aria-label="Verlauf von Fitness, Ermüdung und Form. Heute Fitness ${f(s.fitness)}, Ermüdung ${f(s.fatigue)}, Form ${signed(s.form)}${zone ? `, ${zone.name}` : ''}"><defs><linearGradient id="fit" x2="0" y2="1"><stop stop-color="${AMBER}" stop-opacity=".3"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></linearGradient><clipPath id="round"><rect y="${A + gap}" width="${w}" height="${B}" rx="10"/></clipPath></defs>
        ${young > 0 ? `<rect width="${x(young).toFixed(1)}" height="${A}" fill="rgba(255,240,215,.05)"/>` : ''}<path d="${fit}L${w} ${A}L0 ${A}Z" fill="url(#fit)"/><path d="${line((d) => y(d.fatigue))}" fill="none" stroke="${ORANGE}" stroke-width="1.6" opacity=".85"/><path d="${fit}" fill="none" stroke="${AMBER}" stroke-width="2.5" stroke-linecap="round"/>
        <g clip-path="url(#round)">${bands}</g>${forms.length > 1 ? `<path d="M${forms.map((p) => `${x(p.i).toFixed(1)} ${z(p.v).toFixed(1)}`).join('L')}" fill="none" stroke="#fff1dc" stroke-width="1.8" stroke-linejoin="round"/>` : ''}${names}
        ${dayTicks(list, w).map(([t, i, anchor]) => `<text class="tick" x="${x(i).toFixed(1)}" y="${A + gap + B + 14}" text-anchor="${anchor}">${day(t)}</text>`).join('')}<line class="cursor" y2="${A + gap + B}" stroke="#fff1dc" stroke-dasharray="2 3" visibility="hidden"/></svg>
        <div class="foot"><p style="font-weight:600">${zone ? `Form heute: ${zone.name}` : 'Für die Form gibt es noch zu wenig Daten.'}</p><p class="why" style="max-width:none">${D.basis}.${embedded ? ' Krafttraining zählt hier nicht mit.' : ''}${young > 0 ? ' Der helle Bereich am Anfang ist zu niedrig, die Fitness baut sich dort erst auf.' : ''}</p></div>`;
    } },
    intensity: { title: 'Intensität', icon: 'zone', head: () => 'Letzte 12 Wochen', body(w, h) {
      const s = os.intensity(D.tours, state.profile.maxHr, state.now), hr = state.profile.maxHr;
      if (!s.count) return empty('In den letzten 12 Wochen gibt es keine Tour mit Puls.');
      const kinds = [['easy', 'Locker', `bis ${f(Math.floor(hr * 0.75))} bpm`], ['normal', 'Mittel', `bis ${f(Math.floor(hr * 0.85))} bpm`], ['hard', 'Hart', 'darüber']], H = h - 172, high = Math.max(3600, ...s.weeks.map((k) => k.easy + k.normal + k.hard)), step = w / 12, share = (k) => sum(s.weeks.map((x) => x[k])) / s.total * 100;
      const bars = s.weeks.map((k, i) => { let y = H - 18; return kinds.map(([id]) => { const b = k[id] / high * (H - 34); y -= b; return b ? `<rect x="${(i * step + step * 0.18).toFixed(1)}" y="${y.toFixed(1)}" width="${(step * 0.64).toFixed(1)}" height="${Math.max(1, b - 1.5).toFixed(1)}" rx="2.5" fill="${HARD[id]}"/>` : ''; }).join(''); }).join('');
      return `<svg width="${w}" height="${H}" role="img" aria-label="Fahrzeit je Woche, ${kinds.map(([id, name]) => `${name} ${f(share(id))} Prozent`).join(', ')}"><path d="M0 ${H - 17}H${w}" stroke="rgba(255,240,215,.16)"/><text class="tick" y="10">max. ${f(high / 3600, 1)} h</text>${bars}<text class="tick" y="${H - 3}">${day(s.weeks[0].at)}</text><text class="tick" x="${w}" y="${H - 3}" text-anchor="end">diese Woche</text></svg>
        <div class="zone-list trio" style="margin-top:8px">${kinds.map(([id, name, limit]) => `<div><s style="--c:${HARD[id]}"></s><span>${name} <span class="u">${limit}</span></span><span class="u">${hm(sum(s.weeks.map((x) => x[id])))} h</span><b>${f(share(id))} %</b></div>`).join('')}</div>
        <p class="why foot">${s.real === s.count ? 'Jede Sekunde nach ihrem Puls.' : s.real ? `Jede Sekunde nach ihrem Puls, ${plural(s.count - s.real, 'Tour', 'Touren')} nur nach dem Ø Puls.` : 'Nach Ø Puls der ganzen Tour, nicht Zeit in Pulszonen.'} Maximalpuls ${f(hr)}${state.hrSet ? '' : ', eine Vorgabe: Trag deinen im Fahrerprofil ein'}.${s.without ? ` ${plural(s.without, 'Tour', 'Touren')} ohne Puls.` : ''}</p>`;
    } },
    sums: { title: 'Summen', icon: 'sum', head: () => segs('unit', [['week', 'Wochen'], ['month', 'Monate']], state.unit), body(w, h) {
      const list = os.periods(D.tours, state.unit, state.now, 12, D.valueOf), at = state.bar ?? 11, p = list[at], [, , show] = METRIC[state.metric], get = (x) => x[state.metric], H = h - 104, high = Math.max(1, ...list.map(get)), step = w / 12, week = state.unit === 'week';
      const name = (x, i) => (week ? (i === 11 ? 'Diese Woche' : `${day(x.from)} bis ${day(x.to - os.HOUR * 3)}`) : monthYear(x.from));
      return `<div class="row" style="height:24px"><b>${name(p, at)}</b><span class="u">${plural(p.count, 'Tour', 'Touren')}</span></div><div class="chart" style="height:${H}px">
        <svg width="${w}" height="${H}" aria-hidden="true"><path d="M0 ${H - 17}H${w}" stroke="rgba(255,240,215,.16)"/>${list.map((x, i) => { const b = get(x) / high * (H - 40), on = i === at, mid = i * step + step / 2; return `<rect x="${(i * step + step * 0.16).toFixed(1)}" y="${(H - 18 - b).toFixed(1)}" width="${(step * 0.68).toFixed(1)}" height="${b.toFixed(1)}" rx="4" fill="${on ? AMBER : '#cdbfa9'}" opacity="${on ? 1 : 0.42}"/>${on || (w > 600 && get(x)) ? `<text class="tick" x="${Math.max(22, Math.min(w - 22, mid)).toFixed(1)}" y="${(H - 24 - b).toFixed(1)}" text-anchor="middle" ${on ? 'style="fill:#fff1dc;font-weight:600"' : ''}>${show(get(x))}</text>` : ''}${week ? (w > 600 || i % 3 === 2) && `<text class="tick" x="${i === 11 && w <= 600 ? w : mid.toFixed(1)}" y="${H - 3}" text-anchor="${i === 11 && w <= 600 ? 'end' : 'middle'}">${day(x.from)}</text>` || '' : `<text class="tick" x="${mid.toFixed(1)}" y="${H - 3}" text-anchor="middle">${month(x.from).replace('.', '').slice(0, 3)}</text>`}`; }).join('')}</svg>
        ${list.map((x, i) => `<button data-bar="${i}" style="left:${(i * step).toFixed(1)}px;width:${step.toFixed(1)}px" aria-pressed="${i === at}" aria-label="${name(x, i)}: ${show(get(x))} ${METRIC[state.metric][1]}"></button>`).join('')}</div>
        <div class="tiles foot" role="group" aria-label="Messwert">${Object.entries(METRIC).map(([id, [label, unit, format]]) => `<button data-metric="${id}" aria-pressed="${id === state.metric}"><b>${format(p[id])}</b><span class="u">${label}${unit ? `, ${unit}` : ''}</span></button>`).join('')}</div>`;
    } },
    calendar: { title: 'Kalender', icon: 'list', head: () => `<div class="week-nav"><button data-month="-1" aria-label="Vorheriger Monat">‹</button><span>${monthYear(os.firstOf(state.now, state.month))}</span><button data-month="1" aria-label="Nächster Monat" ${state.month >= 0 ? 'disabled' : ''}>›</button></div>`, body() {
      const c = os.calendar(D.tours, state.month, state.now), high = Math.max(20, ...c.weeks.flatMap((k) => k.days.map((d) => sum(d.tours.map((t) => t.km ?? 0))))), today = os.midnight(state.now);
      const cell = (d) => { const km = sum(d.tours.map((t) => t.km ?? 0)), number = new Date(d.at).getDate(), cls = `date${d.inside ? '' : ' out'}${d.at === today ? ' now' : ''}`; return d.tours.length ? `<button class="${cls} on" data-day="${d.at}" style="--s:${(0.25 + 0.75 * Math.sqrt(km / high)).toFixed(2)}" aria-label="${weekday(d.at)}, ${day(d.at)}: ${plural(d.tours.length, 'Tour', 'Touren')}, ${f(km)} Kilometer"><i>${number}</i><span>${f(km)}</span></button>` : `<div class="${cls}"><i>${number}</i></div>`; };
      return `<div class="calendar" style="--rows:${c.weeks.length}">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So', 'Woche'].map((x) => `<span class="day">${x}</span>`).join('')}${c.weeks.map((k) => `${k.days.map(cell).join('')}<div class="total">${k.count ? `<b>${f(k.km)}</b><span class="u">${hm(k.secs)} h</span>` : '<span class="u">–</span>'}</div>`).join('')}</div>
        <div class="row foot"><span><b>${f(c.km)}</b> <span class="u">km im Monat</span></span><span><b>${hm(c.secs)}</b> <span class="u">h</span></span><span><b>${f(c.count)}</b> <span class="u">${c.count === 1 ? 'Tour' : 'Touren'}</span></span></div>`;
    } },
    months: { title: 'Monate im Vergleich', icon: 'wave', head: () => 'Kilometer', body(w, h) {
      const list = os.monthCurves(D.tours, state.now), [now, last] = list, H = h - 40 - list.length * 27, high = Math.max(10, ...list.map((m) => m.total)) * 1.05, x = (d) => 2 + (d - 1) / 30 * (w - 8), y = (v) => H - 20 - v / high * (H - 30);
      const same = last && last.km[Math.min(last.km.length, now.km.length) - 1], diff = last ? now.total - same : 0;
      return `<svg width="${w}" height="${H}" role="img" aria-label="Aufsteigende Kilometer je Monat"><path d="M0 ${H - 19}H${w}" stroke="rgba(255,240,215,.16)"/>${[1, 10, 20, 30].map((d) => `<text class="tick" x="${x(d).toFixed(1)}" y="${H - 4}" text-anchor="${d === 1 ? 'start' : d === 30 ? 'end' : 'middle'}">${d}.</text>`).join('')}
        ${[...list].reverse().map((m, i) => { const k = list.length - 1 - i; return `<path d="M${m.km.map((v, d) => `${x(d + 1).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}" fill="none" stroke="${CURVES[k]}" stroke-width="${k ? 1.8 : 3}" stroke-linejoin="round" stroke-linecap="round"/>${k ? '' : `<circle cx="${x(m.km.length).toFixed(1)}" cy="${y(m.total).toFixed(1)}" r="4.5" fill="${CURVES[0]}"/>`}`; }).join('')}</svg>
        <div class="zone-list trio">${list.map((m, k) => `<div><s style="--c:${CURVES[k]}"></s><span>${monthYear(m.at)}</span><span class="u">${k ? '' : 'bis heute'}</span><b>${f(m.total)} km</b></div>`).join('')}</div>
        <p class="why foot">${last ? `${Math.abs(diff) < 0.5 ? 'Gleich viel wie' : `${f(Math.abs(diff))} km ${diff > 0 ? 'mehr' : 'weniger'} als`} im Vormonat bis zum ${Math.min(last.km.length, now.km.length)}.` : 'Der Vergleich beginnt mit dem nächsten Monat.'}</p>`;
    } },
    beat: { title: 'Effizienz', icon: 'heart', head: () => 'Tempo je Herzschlag', body(w, h) {
      const e = os.heartbeat(D.tours, state.now); if (!e) return empty('Dafür braucht es Touren ab 8 Minuten mit Tempo und Puls.');
      const H = h - 150, sorted = e.points.map((p) => p.value).sort((a, b) => a - b), cut = (q) => sorted[Math.round(q * (sorted.length - 1))], lo = cut(0.02) * 0.96, hi = cut(0.98) * 1.04, start = Math.max(os.firstOf(Math.min(...e.points.map((p) => p.at))), os.shift(state.now, -365));
      const x = (t) => 32 + (t - start) / Math.max(DAY, state.now - start) * (w - 40), y = (v) => H - 20 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1) * (H - 30), known = e.months.filter((m) => m.value !== null), mid = (m) => Math.max(start, Math.min(state.now, (m.at + Math.min(m.to, state.now)) / 2));
      return `<div class="row" style="height:46px;margin-bottom:8px"><span class="stat"><b class="n">${e.now === null ? '–' : f(e.now, 2)}</b><span class="u">Meter je Herzschlag, 6 Wochen</span></span><span class="stat" style="text-align:right"><b class="n m">${e.change === null ? '–' : `${signed(e.change, 1)} %`}</b><span class="u">zu den 6 Wochen davor</span></span></div>
        <svg width="${w}" height="${H}" role="img" aria-label="Meter je Herzschlag nach Monaten: ${known.map((m) => `${month(m.at)} ${f(m.value, 2)}`).join(', ')}">${[lo, (lo + hi) / 2, hi].map((v) => `<path d="M32 ${y(v).toFixed(1)}H${w}" stroke="rgba(255,240,215,.1)"/><text class="tick" y="${(y(v) + 4).toFixed(1)}">${f(v, 1)}</text>`).join('')}
        ${e.points.map((p) => `<circle cx="${x(p.at).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="2.4" fill="#fff1dc" opacity=".34"/>`).join('')}<path d="M${known.map((m) => `${x(mid(m)).toFixed(1)} ${y(m.value).toFixed(1)}`).join('L')}" fill="none" stroke="${AMBER}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${known.map((m) => `<circle cx="${x(mid(m)).toFixed(1)}" cy="${y(m.value).toFixed(1)}" r="4" fill="${AMBER}"/>${known.length < 8 || known.indexOf(m) % 2 ? `<text class="tick" x="${x(mid(m)).toFixed(1)}" y="${H - 3}" text-anchor="middle">${month(m.at).replace('.', '').slice(0, 3)}</text>` : ''}`).join('')}</svg>
        <p class="why foot">Punkte sind Touren ab 8 Minuten, die Linie ist der mittlere Wert je Monat. Mehr Meter heißt: gleicher Puls, mehr Tempo. Wind, Strecke und Hitze verändern den Wert.</p>`;
    } },
    tours: { title: 'Alle Touren', icon: 'list', head: () => `${plural(D.year.length, 'Tour', 'Touren')} in 12 Monaten`, body(w) {
      const small = w < 600, cols = [['Datum', (t) => opener(t, full(t.at))], ['km', (t) => t.km && f(t.km, 1)], ['Dauer', (t) => hm(os.seconds(t))], ['km/h', (t) => t.kmh && f(t.kmh, 1)], ...(small ? [] : [['Watt', (t) => t.watts && f(t.watts)], ['NP', (t) => t.np && f(t.np)], ['Puls', (t) => t.hr && f(t.hr)], ['Höhenmeter', (t) => t.climb != null && f(t.climb)], ['Trittfrequenz', (t) => t.cadence && f(t.cadence)]]), ['Belastung', (t) => f(D.loads.get(t.id).value)], ...(small ? [] : [['Härte', (t) => KIND[os.effort(t, state.profile)]], ['Quelle', (t) => esc(t.source)]])].filter(([name, get]) => name === 'Datum' || D.year.some((t) => get(t)));
      return `<div class="scroll" tabindex="0"><table><thead><tr>${cols.map(([name]) => `<th>${name}</th>`).join('')}</tr></thead><tbody>${[...D.year].reverse().map((t) => `<tr data-ride="${esc(t.id)}">${cols.map(([, get]) => `<td>${get(t) || '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    } },
    imported: { title: 'Eingelesene Daten', icon: 'list', head: () => (D.demo ? 'Beispieldaten' : 'Alle Quellen zusammen'), body() {
      const l = D.tours, has = (key) => f(l.filter((t) => t[key] != null).length);
      return `<table><tbody>${[['Erkannte Radaktivitäten', f(l.length)], ['Zeitraum', l.length ? `${full(l[0].at)} – ${full(l.at(-1).at)}` : '–'], ['Gesamtkilometer', `${f(sum(l.map((t) => t.km ?? 0)))} km`], ['Gesamtfahrzeit', `${f(sum(l.map(os.seconds)) / 3600)} Stunden`], ['Aktivitäten mit Leistung', has('watts')], ['Aktivitäten mit Herzfrequenz', has('hr')], ['Aktivitäten mit Höhenmetern', has('climb')], ['Aktivitäten mit Trittfrequenz', has('cadence')]].map(([k, v]) => `<tr><td>${k}</td><td><b>${v}</b></td></tr>`).join('')}</tbody></table>
        ${D.demo ? '<p class="why" style="margin-top:12px">Lies eigene Dateien ein oder verbinde Coros in der App unter „Mehr“. Dann verschwinden die Beispieldaten.</p>' : ''}`;
    } },
    quality: { title: 'Datenprüfung', icon: 'shield', head: () => 'Alle Touren', body() {
      const skip = state.files.reduce((a, x) => ({ type: a.type + (x.skipped?.type ?? 0), date: a.date + (x.skipped?.date ?? 0), assumed: a.assumed + (x.assumed ?? 0) }), { type: 0, date: 0, assumed: 0 });
      const gaps = []; for (let i = 1; i < D.tours.length; i++) if (D.tours[i].at - D.tours[i - 1].at > 28 * DAY) gaps.push(`${day(D.tours[i - 1].at)} bis ${full(D.tours[i].at)}`);
      const open = state.archive && !state.archive.complete;
      const without = (key) => D.tours.filter((t) => t[key] == null).length;
      const rows = [['Doppelte Touren zusammengeführt', D.removed], ...(Object.keys(D.issues).length ? Object.entries(D.issues) : [['Unplausible Werte', 0]]), ['Touren ohne Leistung', without('watts')], ['Touren ohne Puls', without('hr')], ['Touren ohne Distanz', without('km')], ['Touren ohne Höhenmeter', without('climb')], ...(skip.type ? [['Andere Sportarten ausgelassen', skip.type]] : []), ...(skip.date ? [['Zeilen ohne lesbares Datum', skip.date]] : []), ...(skip.assumed ? [['Ohne Sportart, nach Tempo als Rad gewertet', skip.assumed]] : [])];
      return `<div class="scroll"><table><tbody>${rows.map(([k, v]) => `<tr><td style="white-space:normal">${k}</td><td><b>${f(v)}</b></td></tr>`).join('')}</tbody></table>
        <p class="why" style="margin-top:12px">${gaps.length ? `Mehr als 4 Wochen ohne Tour: ${gaps.slice(-4).join('; ')}.` : 'Keine Lücke über 4 Wochen.'}</p>${open ? '<p class="why" style="margin-top:8px">Coros ist noch nicht vollständig geladen. Den Rest holt die App beim nächsten Öffnen.</p>' : ''}
        ${state.files.length ? `<p class="why" style="margin-top:8px">Dateien: ${state.files.map((x) => esc(x.name)).join(', ')}</p><button class="pill" data-act="forget" style="margin-top:10px">Eingelesene Dateien entfernen</button>` : ''}</div>`;
    } },
    profile: { title: 'Fahrerprofil', icon: 'user', head: () => 'Nur auf diesem Gerät', body() {
      const p = state.profile, tip = [['ftp', D.tip.ftp, 'W', 'FTP', 'geschätzt aus 95 % deiner besten 20 Minuten der letzten 90 Tage'], ['maxHr', D.tip.maxHr, 'bpm', 'Maximalpuls', 'in einer Tour der letzten 12 Monate gemessen, kann auch ein Messfehler sein']].filter(([, v]) => v && !D.demo);
      return `<form class="profile"><label>Name<input name="name" maxlength="30" autocomplete="off" value="${esc(p.name)}"></label><label>FTP in Watt<input name="ftp" inputmode="numeric" value="${p.ftp}"></label><label>Maximalpuls in bpm<input name="maxHr" inputmode="numeric" value="${p.maxHr}"></label><button class="pill main" style="grid-column:1;justify-content:center;min-height:42px">Speichern</button></form>
        ${tip.map(([key, v, unit, name, why]) => `<div class="note"><span><b>Vorschlag: ${name} ${v} ${unit}</b><br><span class="u">${why}</span></span><button class="pill" data-tip="${key}">Übernehmen</button></div>`).join('')}<p class="why" style="margin-top:14px">FTP und Maximalpuls bestimmen Zonen, Belastung und die Einteilung in lockere und intensive Touren. Sie ändern sich nur, wenn du es sagst.</p>`;
    } },
    method: { title: 'So wird gerechnet', icon: 'sum', head: () => '', body() {
      return `<div class="scroll stack why" style="max-width:none"><p><b>Leistungswerte:</b> Intensität ist NP / FTP. Gleichmäßigkeit ist NP / Ø Leistung, nahe 1 heißt gleichmäßig gefahren. Arbeit in kJ ist Ø Watt × Sekunden / 1000. Mittelwerte sind nach Fahrzeit gewichtet. Ein Vergleich braucht je Zeitraum drei Touren.</p><p><b>Leistungskurve:</b> beste Leistung über feste Zeiten, aus den Rekorden von Coros und den Sekundendaten deiner Touren. Es gilt der höhere Wert. Pausen zählen in den Sekundendaten als 0 W. Die FTP daraus ist 95 % der besten 20 Minuten.</p><p><b>Sekundendaten:</b> Die App holt je Radtour einmal die Aufzeichnung von Coros, höchstens 50 am Tag und Touren mit Leistungsmesser zuerst. Sie behält die Auswertung und einen Verlauf in 10-Sekunden-Schritten, keine Standorte. Watt gibt es nur für Touren mit Leistungsmesser.</p><p><b>Leistungszonen:</b> jede Sekunde nach ihrem Anteil an deiner FTP, mit Grenzen bei 55, 75, 90, 105, 120 und 150 %. Es gilt immer deine eingetragene FTP, auch für ältere Touren.</p><p><b>Intervalle:</b> Abschnitte ab 1 Minute mit mindestens 90 % deiner FTP, gerechnet in 10-Sekunden-Schritten. Lücken bis 10 Sekunden zählen mit. Das ist eine eigene Festlegung.</p><p><b>Critical Power:</b> Gerade durch Arbeit und Zeit deiner Bestwerte von 2 bis 20 Minuten. Die Steigung ist die Critical Power, der Rest der Vorrat darüber. Stammen die Bestwerte aus verschiedenen Monaten, ist die Schätzung ungenau.</p><p><b>Pulskurve:</b> höchster Ø Puls über feste Zeiten. Dein Maximalpuls ändert sich dadurch nicht.</p><p><b>Pulszonen:</b> Fahrzeit unter 60, 70, 80, 90 und ab 90 % deines Maximalpulses.</p><p><b>Entkopplung:</b> Normalized Power je Herzschlag, zweite Hälfte der Tour gegen die erste, ab 45 Minuten. 5 % ist ein verbreiteter Richtwert. Hitze, Trinken und Höhenprofil wirken mit.</p><p><b>Klettern:</b> größter Höhengewinn über 5, 10 und 20 Minuten, hochgerechnet auf eine Stunde.</p><p><b>Belastung:</b> Kommt sie bei mindestens 9 von 10 Touren von Coros, gilt für alle dieser Wert. Fehlt er bei einer Tour, zählt Minuten × (Ø Puls / 140)². Sonst rechnet die App selbst:</p><p><b>Belastung mit Watt:</b> Stunden × (NP / FTP)² × 100. Ohne NP zählt die Durchschnittsleistung, das ist eine Schätzung.</p><p><b>Belastung ohne Watt:</b> Minuten × Durchschnittspuls / 150, ohne Puls nur die Minuten. Beides ist vereinfacht.</p><p><b>Fitness und Ermüdung:</b> geglättete Tagesbelastung mit Zeitkonstanten von 42 und 7 Tagen. Faktor je Tag: 1 − e^(−1/42) und 1 − e^(−1/7). Start bei 0 mit deiner ersten Tour, deshalb sind die ersten Wochen zu niedrig.</p><p><b>Formvorschau:</b> dieselbe Rechnung für die nächsten 14 Tage, einmal ohne Belastung und einmal mit dem Tagesschnitt der letzten 28 Tage.</p><p><b>Form:</b> Fitness minus Ermüdung. Skala: −30 oder weniger ist 0, +10 oder mehr ist 100. Die Bereiche gelten für die Form in Prozent der Fitness: über 25 % zu wenig Reiz, über 5 % frisch, bis −10 % neutral, bis −30 % optimal für Aufbau, darunter sehr hohe Ermüdung. Das sind Richtwerte, keine Messung.</p><p><b>Effizienz:</b> Tempo in Metern je Minute geteilt durch den Ø Puls, mittlerer Wert aller Touren ab 8 Minuten. Der Vergleich braucht je sechs Wochen sechs Touren.</p><p><b>Intensität:</b> Fahrzeit nach Puls, mit Sekundendaten jede Sekunde für sich. Ohne sie zählt die ganze Tour nach ihrem Ø Puls, harte Abschnitte sind dann nicht zu sehen.</p><p><b>Locker:</b> bis 75 % der FTP, ohne Watt bis 75 % des Maximalpulses. <b>Intensiv:</b> über 90 % der FTP oder über 85 % des Maximalpulses.</p><p><b>Hoher Puls für die Leistung:</b> mehr als eine Standardabweichung über der Ausgleichsgeraden. Hitze, Strecke und Tagesform spielen mit.</p><p>Alle Angaben sind Schätzungen und kein medizinischer Rat.</p></div>`;
    } },
  };

  // Welche Karten eine Ansicht hat. Leistungszonen und Ghost Mode in der Übersicht nur, wenn die Daten dafür reichen.
  const zoned = () => (D.zones.reason ? [] : ['zones']), ghosted = () => (D.ghost.reason ? [] : ['ghost']);
  const LAYOUT = {
    overview: () => ['activity', 'helix', 'heart', ghosted()[0] ?? zoned()[0] ?? 'top', 'wave', 'form'],
    performance: () => ['curve', 'strength', 'watts', ...(D.tours.some((t) => t.watts || t.wattSecs) ? ['zones'] : []), 'pulsezones', 'pulsecurve', 'drift', 'cadence', 'rise', 'beat', 'bests', 'rides', 'pulse', 'top', ...ghosted()],
    training: () => ['sums', 'months', 'calendar', 'activity', 'tours', 'wave'],
    recovery: () => ['fitness', 'intensity', 'forecast', 'helix', 'heart'],
    analytics: () => ['imported', 'quality', ...(embedded ? [] : ['profile']), 'method'], // in der App liegt das Fahrerprofil unter „Mehr“
  };
  // Breite am Computer in Sechsteln. Ohne Angabe ein Drittel.
  const SPAN = { sums: 4, calendar: 4, tours: 4, fitness: 4, rides: 4, forecast: 6, helix: 4, imported: 3, quality: 3, profile: 3, method: embedded ? 6 : 3 }, ROW = 450;
  const TALL = ['ghost', 'zones', 'top'];
  // Übersicht am Computer: links bis zu drei Karten oben, der Rest darunter, rechts eine hohe Karte.
  function free(ids) {
    const high = ids.find((id) => TALL.includes(id)), rest = ids.filter((id) => id !== high), area = high ? 1041 : 1390, places = new Map();
    const row = (own, y, h) => { const w = Math.floor((area - 9 * (own.length - 1)) / own.length); own.forEach((id, i) => places.set(id, [25 + i * (w + 9), y, w, h])); };
    if (rest.length > 3) { row(rest.slice(0, 3), 525, 243); row(rest.slice(3), 777, 278); } else row(rest, 525, 530);
    if (high) places.set(high, rest.length ? [1075, 525, 340, 530] : [25, 525, 1390, 530]);
    return places;
  }
  const cardsOf = () => os.arrange(LAYOUT[state.view](), state.layout[state.view]);
  const floating = () => state.view === 'overview' && !mobile();
  function placed(ids) {
    if (floating()) { const at = free(ids); return ids.map((id) => [id, ...at.get(id)]); }
    return ids.map((id) => { const span = SPAN[id] ?? 2; return [id, -1, span, Math.floor((1315 - 75) / 6 * span + (span - 1) * 15), ROW]; });
  }
  const pinned = (ids) => (floating() ? ids.find((id) => TALL.includes(id)) : undefined);
  const movable = () => { const { shown } = cardsOf(), fixed = pinned(shown); return shown.filter((id) => id !== fixed); };
  const board = (inner) => `<div class="board${floating() ? ' free' : ''}${state.arrange ? ' arranging' : ''}">${inner}</div>`;
  const shelf = () => {
    if (!state.arrange) return '';
    const { hidden } = cardsOf();
    return `<div class="shelf glass"><p>${mobile() ? 'Zieh die Karten am Griff oder nutze die Pfeile.' : 'Zieh die Karten mit der Maus oder nutze die Pfeile.'} Mit × blendest du eine Karte aus.</p>${hidden.length ? `<b>Ausgeblendet, zum Zurückholen antippen:</b><div class="chips">${hidden.map((id) => `<button class="pill" data-show="${id}">${CARDS[id].title}</button>`).join('')}</div>` : ''}</div>`;
  };
  const PHONE = { pulsezones: 350, pulsecurve: 480, strength: 440, forecast: 560, cadence: 320, drift: 390, watts: 500, activity: 262, helix: 270, heart: 270, ghost: 540, zones: 600, top: 520, wave: 326, form: 350, pulse: 340, fitness: 560, intensity: 470, sums: 400, calendar: 470, months: 440, beat: 440 };
  const NAV = [['overview', 'Overview', '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"/>'], ['performance', 'Performance', ICON.zone], ['training', 'Training', ICON.bike], ['recovery', 'Recovery', '<path d="M20 14A8.500 8.500 0 1110 4a7 7 0 0010 10z"/>'], ['analytics', 'Analytics', '<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>']];
  const wide = () => document.documentElement.clientWidth, tall = () => document.documentElement.clientHeight, mobile = () => wide() < 900;

  function header() {
    const s = D.course.at(-1), last = D.tours.at(-1), week = D.tours.filter((t) => t.at > state.now - 7 * DAY), h = new Date(state.now).getHours(), name = state.profile.name || 'Fahrer';
    const ago = last ? Math.round((os.midnight(state.now) - os.midnight(last.at)) / DAY) : null;
    const line = [`${f(sum(week.map((t) => t.km ?? 0)))} km in 7 Tagen`, s && `Form ${signed(s.form)}`, last && `letzte Tour ${ago === 0 ? 'heute' : ago === 1 ? 'gestern' : `vor ${ago} Tagen`}`].filter(Boolean).join(', ');
    return `<div class="top"><div class="brand"><div class="signet"><svg viewBox="0 0 24 24" fill="none" stroke="#1c0d03" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON.bike}</svg></div><div><b>Cycling OS</b><small>PERFORMANCE DASHBOARD</small></div></div>
      ${location.protocol.startsWith('http') ? '<a class="home" href="index.html">Zur App</a>' : ''}
      <div class="greet"><h1>${h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend'}, ${esc(name)}</h1><p>${line}</p>${D.demo ? '<span class="demo-flag">BEISPIELDATEN</span>' : ''}</div>
      <button class="rider" data-view="analytics" aria-label="Fahrerprofil ändern"><i>${esc(name[0].toUpperCase())}</i><span><b>${esc(name)}</b><small>FTP ${f(state.profile.ftp)} W<br>Max. ${f(state.profile.maxHr)} bpm</small></span></button></div>`;
  }
  function heroInfo() {
    const auto = D.pulse, kinds = new Set(D.year.map((t) => os.effort(t, state.profile)));
    const items = [auto && [C.high, 'Hoher Puls für die Leistung'], kinds.has('hard') && [C.hard, 'Intensiv'], [C.normal, 'Normal'], kinds.has('easy') && [C.easy, 'Locker']].filter(Boolean);
    return `<div class="hero-info"><h2>Cycling Galaxy</h2><p class="big"><b>${f(D.year.length)}</b> Radaktivitäten${auto ? `, <b style="color:#ff9b68">${f(auto.high.size)}</b> auffällig` : ''}</p><p style="font-size:12px">${auto ? 'Auffälligkeit, keine Diagnose. ' : 'Auffälligkeiten brauchen Watt und Puls. '}${mobile() ? 'Tippe' : 'Klicke'} einen Stern an.${!D.byPower && D.year.some((t) => t.watts) ? ` Nur ${f(D.year.filter((t) => t.watts).length)} Touren haben Watt, die Höhe zeigt deshalb den Puls.` : ''}</p><ul class="legend">${items.map(([c, t]) => `<li style="--c:${c}">${t}</li>`).join('')}</ul></div>`;
  }

  const stage = $('#stage');
  // Beim Anordnen steht von jeder Karte nur der Kopf da, damit alle auf den Bildschirm passen.
  function handle(id, i, spot) {
    const { shown } = cardsOf(), row = movable(), at = row.indexOf(id), fixed = at < 0, { title, icon } = CARDS[id], where = fixed ? 'fester Platz rechts' : `Platz ${at + 1} von ${row.length}`;
    const arrow = (by, d, name) => `<button data-move="${by}" aria-label="${title} ${name}, jetzt ${where}" ${!fixed && row[at + by] ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
    return `<section class="card glass" data-card="${id}" style="order:${i};${spot}"><header><span class="grip" ${fixed ? 'style="visibility:hidden"' : 'data-grip'} aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 6v.01M8 12v.01M8 18v.01M16 6v.01M16 12v.01M16 18v.01"/></svg></span><i><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg></i><h2>${title}</h2><div class="tools">${arrow(-1, 'M6 15l6-6 6 6', 'nach vorn')}${arrow(1, 'M6 9l6 6 6-6', 'nach hinten')}<button data-hide aria-label="${title} ausblenden" ${shown.length > 1 ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button></div></header></section>`;
  }
  function section([id, x, y, w, h], i) {
    const small = mobile();
    const flow = !small && x < 0, spot = small ? '' : flow ? `grid-column:span ${y};height:${h}px;` : `left:${x}px;top:${y}px;width:${w}px;height:${h}px;`;
    if (state.arrange) return handle(id, i, flow ? `grid-column:span ${y};` : spot);
    const card = CARDS[id], phone = id === 'zones' && !D.ftp ? 300 : PHONE[id], W = (small ? Math.min(wide(), 600) - 28 - 32 : w - 40), H = (small ? phone ?? 300 : h) - 72, fixed = !small || phone, head = card.head();
    return `<section class="card glass" data-card="${id}" style="${small ? (fixed ? `${id === 'activity' ? 'height' : 'min-height'}:${phone}px` : '') : spot};--d:${(0.08 * i).toFixed(2)}s"><header><i><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[card.icon]}</svg></i><h2>${card.title}</h2>${head.startsWith('<') ? head : `<span>${head}</span>`}</header><div class="body">${D.tours.length || id === 'profile' || id === 'method' ? card.body(W, H) : empty(embedded ? 'Noch keine Radtouren. Verbinde Coros unter „Mehr“ oder lies dort Dateien ein.' : 'Noch keine Radtouren vorhanden.')}</div></section>`;
  }
  const heroHtml = () => `<div class="hero"><canvas id="galaxy" tabindex="0" role="img" aria-label="Sternenfeld aller Radaktivitäten. Mit den Pfeiltasten von Tour zu Tour wechseln."></canvas>${heroInfo()}<div class="star-tip glass" hidden></div></div>`;
  // Füllt alle Platzhalter der App, ohne den Rest der Seite anzufassen.
  function fill(enter = false) {
    if (drag) return; // wird nach dem Loslassen nachgeholt
    if (embedded && !$('.board')) state.arrange = false;
    if (embedded && !enter) $('#view')?.classList.remove('enter'); // sonst blenden bei jedem Tippen alle Karten neu ein
    let i = 0;
    for (const slot of document.querySelectorAll('[data-rad]')) {
      const { rad, at } = slot.dataset;
      slot.innerHTML = rad === 'hero' ? heroHtml() : rad === 'pills' ? pills(Boolean(slot.closest('.card'))) : rad === 'shelf' ? shelf() : section([rad, ...at.split(',').map(Number)], i++);
    }
    galaxy.reset(enter); helix.reset();
    if (enter && !calm.matches) countUp();
  }
  // Baut die Rad-Ansicht mit neuer Anordnung auf, ohne den Rest der App anzufassen.
  function rebuild(focus) {
    const y = $('.board')?.scrollTop ?? 0;
    if (embedded) $('.board').parentElement.innerHTML = slots(state.view);
    draw(); const el = $('.board'); if (el) el.scrollTop = y;
    for (const wanted of [focus].flat()) { const found = wanted && $(wanted); if (found && !found.disabled) { found.focus({ preventScroll: true }); break; } }
  }
  const slots = (view) => { if (state.view !== view) state.arrange = false; state.view = view; return `${view === 'overview' ? '<div data-rad="hero"></div>' : ''}<div data-rad="pills"></div>${board(placed(cardsOf().shown).map(([id, ...at]) => `<div data-rad="${id}" data-at="${at}"></div>`).join(''))}<div data-rad="shelf"></div>`; };
  function setLayout(next, focus) { state.layout = { ...state.layout, [state.view]: next }; if (!next) delete state.layout[state.view]; if (!forceDemo) write('cycling-layout', state.layout); rebuild(focus); }

  // ---- Karten ziehen. Die Reihenfolge ändert sich über CSS order, die gezogene Karte bleibt dabei im Dokument an ihrem Platz.
  let drag = null;
  function startDrag(card, e) {
    const el = card.closest('.board'), order = cardsOf().shown, all = new Map(order.map((id) => [id, $(`.board [data-card="${id}"]`)]));
    drag = { card, el, order, all, id: card.dataset.card, x: e.clientX, y: e.clientY, over: null, pointer: e.pointerId, fixed: pinned(order) };
    const p = inBoard(); drag.dx = p.x - card.offsetLeft; drag.dy = p.y - card.offsetTop;
    card.classList.add('lifted'); requestAnimationFrame(follow);
  }
  const inBoard = () => { const box = drag.el.getBoundingClientRect(), k = box.width / drag.el.offsetWidth || 1; return { x: (drag.x - box.left) / k + drag.el.scrollLeft, y: (drag.y - box.top) / k + drag.el.scrollTop }; };
  function hover() {
    const p = inBoard(), hit = drag.order.find((id) => { const c = drag.all.get(id); return id !== drag.id && id !== drag.fixed && p.x >= c.offsetLeft && p.x <= c.offsetLeft + c.offsetWidth && p.y >= c.offsetTop && p.y <= c.offsetTop + c.offsetHeight; }) ?? null;
    if (hit === drag.over) return; // nach einem Tausch erst wieder, wenn der Finger diese Karte verlassen hat
    drag.over = hit; if (!hit) return;
    const to = drag.order.indexOf(hit), before = new Map([...drag.all].map(([id, c]) => [id, [c.offsetLeft, c.offsetTop]]));
    drag.order = drag.order.filter((id) => id !== drag.id); drag.order.splice(to, 0, drag.id);
    drag.order.forEach((id, i) => { drag.all.get(id).style.order = i; });
    if (floating()) for (const [id, x, y, w, h] of placed(drag.order)) Object.assign(drag.all.get(id).style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    if (!calm.matches) for (const [id, c] of drag.all) { const [x, y] = before.get(id), a = x - c.offsetLeft, b = y - c.offsetTop; if (id !== drag.id && (a || b)) c.animate([{ transform: `translate(${a}px, ${b}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' }); }
  }
  function follow() {
    if (!drag) return;
    const edge = 90, y = drag.y, by = y < edge ? -9 : y > tall() - (mobile() ? edge + 60 : edge) ? 9 : 0;
    if (by) { if (mobile()) scrollBy(0, by); else drag.el.scrollTop += by; }
    hover(); const p = inBoard();
    drag.card.style.transform = `translate(${(p.x - drag.dx - drag.card.offsetLeft).toFixed(1)}px, ${(p.y - drag.dy - drag.card.offsetTop).toFixed(1)}px)`;
    requestAnimationFrame(follow);
  }
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { id, order } = drag, defaults = LAYOUT[state.view](), old = cardsOf().shown.join(); drag = null;
    if (e.type === 'pointerup' && order.join() !== old) setLayout(os.moveCard(defaults, state.layout[state.view], id, order.indexOf(id))); else rebuild();
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!state.arrange || drag || e.button) return;
    const card = e.target.closest('.board [data-card]'), grip = e.target.closest('[data-grip]');
    if (!card || card.dataset.card === pinned(cardsOf().shown) || (!grip && (e.pointerType !== 'mouse' || e.target.closest('button')))) return; // mit dem Finger nur am Griff, sonst ließe sich nicht scrollen
    e.preventDefault(); startDrag(card, e);
  });
  addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.pointer) { drag.x = e.clientX; drag.y = e.clientY; } });
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, endDrag);

  function draw(enter = false) {
    if (embedded) { fill(enter); return; }
    const small = mobile(), width = small ? wide() : 1440, hero = state.view === 'overview';
    document.body.className = small ? 'mobile' : 'wide';
    stage.style.transform = small ? '' : `scale(${Math.min(wide() / 1440, tall() / 1080)}) translate(-50%, -50%)`;
    const cards = board(placed(cardsOf().shown).map(section).join('')) + shelf();
    stage.innerHTML = `${header()}<nav aria-label="Ansichten">${NAV.map(([id, name, icon]) => `<button data-view="${id}" ${state.view === id ? 'aria-current="page"' : ''} aria-label="${name}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${name}</span></button>`).join('')}</nav>
      <main class="view ${state.view} ${enter && !calm.matches ? 'enter' : ''}">${hero ? heroHtml() : ''}${small && hero ? pills() : ''}${cards}</main>${small && hero ? '' : pills()}`;
    galaxy.reset(enter); helix.reset();
    if (enter && !calm.matches) countUp();
  }
  const pills = (inCard = false) => (state.arrange ? '<div class="pills"><button class="pill main" data-act="arranged">Fertig</button><button class="pill" data-act="standard">Standard</button></div>' : `<div class="pills"><button class="pill main" data-act="import">Daten einlesen</button><button class="pill" data-act="photo">Foto wählen</button>${state.photo ? '<button class="pill" data-act="nophoto">Foto entfernen</button>' : ''}${inCard ? '' : '<button class="pill" data-act="arrange">Anordnen</button>'}</div>`);
  function countUp() {
    const items = [...document.querySelectorAll('[data-n]')].map((el) => [el, Number(el.dataset.n), Number(el.dataset.d)]), start = performance.now();
    requestAnimationFrame(function step(t) { const p = Math.min(1, Math.max(0, t - start) / 1100), e = 1 - (1 - p) ** 3; for (const [el, v, d] of items) el.textContent = f(v * e, d); if (p < 1) requestAnimationFrame(step); });
  }

  // ---- Canvas
  function fit(canvas, w, h) { const ratio = Math.min(2, devicePixelRatio * (mobile() ? 1 : Math.max(1, stage.getBoundingClientRect().width / 1440))); canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); const g = canvas.getContext('2d'); g.setTransform(ratio, 0, 0, ratio, 0, 0); return g; }
  const sprites = {};
  function sprite(c) {
    if (sprites[c]) return sprites[c];
    const s = document.createElement('canvas'); s.width = s.height = 64; const g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff'); r.addColorStop(0.12, c); r.addColorStop(0.3, `${c}66`); r.addColorStop(1, `${c}00`); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return (sprites[c] = s);
  }
  const visible = (el) => { const b = el.getBoundingClientRect(); return b.bottom > 0 && b.top < tall(); };

  const galaxy = (() => {
    let canvas, g, W, H, stars = [], dust = [], born = 0, range;
    const random = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })(), bell = () => (random() + random() + random() + random() - 2) / 2;
    function reset(enter) {
      canvas = $('#galaxy'); if (!canvas) return;
      W = mobile() ? Math.min(wide(), 600) : 1336; H = mobile() ? 330 : 400; g = fit(canvas, W, H);
      born = enter && !calm.matches ? performance.now() : -1e9;
      const watts = D.byPower, up = (t) => (watts ? t.watts : t.hr), list = D.year.filter((t) => t.kmh && up(t)), span = (v) => { const a = Math.min(...v), b = Math.max(...v); return b > a ? [a, b] : [a - 1, b + 1]; };
      range = list.length ? { x: span(list.map((t) => t.kmh)), y: span(list.map(up)), label: watts ? 'Leistung' : 'Herzfrequenz', unit: watts ? 'W' : 'bpm' } : null;
      const ex = mobile() ? 1.05 : 2.75, from = os.shift(state.now, -365), top = Math.max(1, ...list.map((t) => t.km ?? 0));
      stars = list.map((t, i) => ({ t, c: color(t), r: 5 + 13 * Math.sqrt((t.km ?? 1) / top), p: [((t.kmh - range.x[0]) / (range.x[1] - range.x[0]) * 2 - 1) * ex, ((up(t) - range.y[0]) / (range.y[1] - range.y[0]) * 2 - 1) * 0.78, ((t.at - from) / (state.now - from) * 2 - 1) * 1.7], s: [bell() * 9, bell() * 5, bell() * 7], phase: i * 1.7 }));
      if (!dust.length) dust = Array.from({ length: 2000 }, (_, i) => ({ p: i % 3 ? [bell() * 5.4, bell() * 1.1, bell() * 3.4] : [bell() * 9, bell() * 3.2, bell() * 5], a: 0.12 + random() * 0.5, c: random() < 0.3 ? '#f5a25a' : random() < 0.2 ? '#9fb3c8' : '#ffe6c4', s: random() < 0.08 ? 1.8 : 1 }));
      range && (range.ex = ex); range && (range.from = from);
      frame(performance.now());
    }
    let project;
    function frame(now) {
      if (!canvas?.isConnected) return;
      const time = calm.matches ? 0 : now / 1000, angle = 0.30 + 0.34 * Math.sin(2 * Math.PI * time / 24), ca = Math.cos(angle), sa = Math.sin(angle), cp = Math.cos(0.2), sp = Math.sin(0.2);
      const F = mobile() ? 760 : 1010, cx = W * (mobile() ? 0.5 : 0.56), cy = H * 0.5, joined = Math.min(1, (now - born) / 2000), fly = 1 - (1 - joined) ** 3;
      project = ([x, y, z]) => { const xr = x * ca + z * sa, zr = -x * sa + z * ca, yr = y * cp - zr * sp, depth = 6.4 + y * sp + zr * cp, k = F / depth; return [cx + xr * k, cy - yr * k, k / (F / 6.4)]; };
      g.clearRect(0, 0, W, H);
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, W * 0.42); glow.addColorStop(0, 'rgba(255,176,96,.42)'); glow.addColorStop(0.1, 'rgba(242,106,46,.22)'); glow.addColorStop(0.45, 'rgba(150,64,22,.10)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(0, cy); g.scale(1, 0.62); g.translate(0, -cy); g.fillStyle = glow; g.fillRect(0, -H, W, H * 3); g.restore();
      for (const d of dust) { const [x, y, k] = project(d.p); if (x < 0 || x > W || y < 0 || y > H) continue; g.globalAlpha = Math.min(1, d.a * k * fly); g.fillStyle = d.c; g.fillRect(x, y, d.s * k, d.s * k); }
      g.globalAlpha = 1;
      if (range) axes();
      const placed = stars.map((s) => { const p = s.p.map((v, i) => s.s[i] + (v - s.s[i]) * fly), [x, y, k] = project(p); s.x = x; s.y = y; s.k = k; return s; });
      g.lineWidth = 0.7; g.strokeStyle = 'rgba(255,214,160,.17)'; g.beginPath(); placed.forEach((s, i) => (i ? g.lineTo(s.x, s.y) : g.moveTo(s.x, s.y))); g.stroke();
      g.globalCompositeOperation = 'lighter';
      for (const s of [...placed].sort((a, b) => a.k - b.k)) { const r = s.r * s.k * (calm.matches ? 1 : 1 + 0.09 * Math.sin(time * 1.3 + s.phase)); g.globalAlpha = Math.max(0.35, Math.min(1, s.k * 0.9)); g.drawImage(sprite(s.c), s.x - r, s.y - r, r * 2, r * 2); }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      const picked = placed.find((s) => s.t.id === state.picked), top = D.pulse?.top && placed.find((s) => s.t.id === D.pulse.top.id);
      for (const s of new Set([top, picked])) if (s) { g.strokeStyle = s === top ? C.high : '#fff1dc'; g.lineWidth = 1.4; g.beginPath(); g.arc(s.x, s.y, s.r * s.k + 5, 0, 7); g.stroke(); if (s === top) { g.globalAlpha = 0.45; g.beginPath(); g.arc(s.x, s.y, s.r * s.k + 10, 0, 7); g.stroke(); g.globalAlpha = 1; } }
      tip(picked, joined > 0.95);
    }
    function axes() {
      const { ex, x, y, from } = range, o = [-ex, -0.92, -1.8], line = (a, b) => { const p = project(a), q = project(b); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }, text = (at, s, dx = 0, dy = 0, align = 'center', strong) => { const p = project(at), half = g.measureText(s).width; g.fillStyle = strong ? '#fff1dc' : 'rgba(222,208,184,.86)'; g.textAlign = align; g.fillText(s, Math.max(4 + (align === 'center' ? half / 2 : 0), Math.min(W - 4 - (align === 'left' ? half : align === 'center' ? half / 2 : 0), p[0] + dx)), Math.max(12, Math.min(H - 4, p[1] + dy))); };
      g.font = '500 11px "Avenir Next", system-ui, sans-serif'; g.lineWidth = 1; g.strokeStyle = 'rgba(255,230,190,.34)';
      line(o, [ex, o[1], o[2]]); line([ex, o[1], o[2]], [ex, o[1], 1.8]); line([ex, o[1], o[2]], [ex, 0.92, o[2]]);
      const speed = [0.3, 0.5, 0.8].map((q) => [((q * 2) - 1) * ex, x[0] + q * (x[1] - x[0])]);
      if (!mobile()) speed.forEach(([p, v]) => text([p, o[1], o[2]], f(v), 0, 15));
      text([mobile() ? 0 : ex * 0.3, o[1], o[2]], 'Geschwindigkeit, km/h', 0, mobile() ? 16 : 15, 'center', true);
      [0, 1].forEach((q) => text([ex, (q * 2 - 1) * 0.78, o[2]], f(y[0] + q * (y[1] - y[0])), 8, 4, 'left'));
      text([ex, 0.92, o[2]], `${range.label}, ${range.unit}`, -10 - Math.max(0, project([ex, 0.92, o[2]])[0] + 40 - W), 2, 'right', true);
      const d = new Date(from); for (let i = 0; i < 12; i++) { d.setMonth(d.getMonth() + 1, 1); if (i % (mobile() ? 4 : 3)) continue; const z = ((d.getTime() - from) / (state.now - from) * 2 - 1) * 1.7; text([ex, o[1], z], month(d.getTime()).replace('.', ''), 0, 15); }
      text([ex, o[1], 1.8], 'Zeit', 0, 30, 'center', true);
    }
    function tip(star, ready) {
      const el = $('.star-tip'); if (!el) return;
      el.hidden = !star || !ready; if (el.hidden) return;
      if (el.dataset.id !== star.t.id) { el.dataset.id = star.t.id; const t = star.t; el.innerHTML = `<b>${weekday(t.at)}, ${full(t.at)}</b>${factList(facts(t))}${D.pulse?.high.has(t.id) ? '<p class="flag">Hoher Puls für die Leistung</p>' : ''}`; }
      const w = 212, h = el.offsetHeight, right = star.x + 24 + w < W - 6, x = Math.max(6, right ? star.x + 24 : star.x - 24 - w), y = Math.max(4, Math.min(H - h - 4, star.y - h / 2));
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    function pick(e) {
      const b = canvas.getBoundingClientRect(), k = b.width / W, x = (e.clientX - b.left) / k, y = (e.clientY - b.top) / k;
      const near = stars.map((s) => [Math.hypot(s.x - x, s.y - y) - s.r * s.k / 2, s]).sort((a, c) => a[0] - c[0])[0];
      state.picked = near && near[0] < 24 ? near[1].t.id : null;
    }
    function step(by) { if (!stars.length) return; const i = stars.findIndex((s) => s.t.id === state.picked); state.picked = stars[i < 0 ? stars.length - 1 : Math.max(0, Math.min(stars.length - 1, i + by))].t.id; }
    return { reset, frame, pick, step, get stars() { return stars; }, live: () => canvas?.isConnected && visible(canvas) };
  })();

  const helix = (() => {
    let canvas, g, W, H, list = [];
    function reset() { canvas = $('#helix'); if (!canvas) return; W = Number(canvas.dataset.w); H = Number(canvas.dataset.h); g = fit(canvas, W, H); const all = D.course; list = all.slice(-84).map((d, i, own) => { const at = all.length - own.length + i, near = all.slice(Math.max(0, at - 3), at + 4); return { day: d.day, form: mean(near.map((x) => x.form)) }; }); frame(performance.now()); }
    function frame(now) {
      if (!canvas?.isConnected || list.length < 2) return;
      g.clearRect(0, 0, W, H);
      const turn = (calm.matches ? 1 : now / 1000) * 0.32, waves = W > 700 ? 3.2 : 1.7, top = Math.max(8, ...list.map((d) => Math.abs(d.form))), room = H / 2 - 18, parts = 168;
      const at = (i, phase) => { const q = i / parts * (list.length - 1), a = list[Math.floor(q)], b = list[Math.min(list.length - 1, Math.floor(q) + 1)], form = a.form + (b.form - a.form) * (1 - Math.cos((q % 1) * Math.PI)) / 2, r = room * (0.34 + 0.66 * Math.abs(form) / top), w = i / parts * waves * 2 * Math.PI + turn + phase; return [10 + i / parts * (W - 20), (H - 14) / 2 + r * Math.cos(w), Math.sin(w)]; };
      const shapes = [];
      for (let i = 0; i < parts; i++) for (const [phase, c] of [[0, AMBER], [Math.PI, ORANGE]]) { const p = at(i, phase), q = at(i + 1, phase); shapes.push({ z: p[2], run() { const front = (p[2] + 1) / 2; g.globalAlpha = 0.2 + 0.8 * front; g.strokeStyle = c; g.lineWidth = 1.6 + 3.6 * front; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); if (front > 0.55) { g.globalAlpha = (front - 0.55) * 0.42; g.lineWidth = 13; g.stroke(); } } }); }
      for (let i = 3; i < parts; i += 6) { const p = at(i, 0), q = at(i, Math.PI); shapes.push({ z: -0.02, run() { const l = g.createLinearGradient(0, p[1], 0, q[1]); l.addColorStop(0, AMBER); l.addColorStop(1, ORANGE); g.globalAlpha = 0.34; g.strokeStyle = l; g.lineWidth = 1.3; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); g.globalAlpha = 0.9; for (const [e, c] of [[p, AMBER], [q, ORANGE]]) { g.fillStyle = c; g.globalAlpha = 0.3 + 0.35 * (e[2] + 1); g.beginPath(); g.arc(e[0], e[1], 1.6 + 1.1 * (e[2] + 1), 0, 7); g.fill(); } } }); }
      g.lineCap = 'round'; shapes.sort((a, b) => a.z - b.z).forEach((s) => s.run());
      g.globalAlpha = 1; g.fillStyle = '#a89d8c'; g.font = '11px "Avenir Next", system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(day(list[0].day), 0, H - 1); g.textAlign = 'right'; g.fillText('heute', W, H - 1);
    }
    return { reset, frame, live: () => canvas?.isConnected && visible(canvas) };
  })();
  function loop(t) { if (!calm.matches) { if (galaxy.live()) galaxy.frame(t); if (helix.live()) helix.frame(t); } requestAnimationFrame(loop); }

  // ---- Hinweise, Datei- und Fotoauswahl
  let hush; const status = $('#status');
  function say(text, bad = false) { status.textContent = text; status.classList.toggle('bad', bad); status.hidden = false; clearTimeout(hush); hush = setTimeout(() => { status.hidden = true; }, 9000); }
  async function importFiles(files) {
    const added = [], failed = []; let count = 0;
    say('Dateien werden gelesen …');
    for (const file of files) {
      try {
        let blob = file, name = file.name;
        if (/\.gz$/i.test(name)) { blob = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob(); name = name.slice(0, -3); }
        const kind = name.split('.').pop().toLowerCase(), parse = { csv: async () => os.parseCsv(await blob.text()), gpx: async () => os.parseGpx(await blob.text()), json: async () => os.parseJson(await blob.text()), fit: async () => os.parseFit(await blob.arrayBuffer()) }[kind];
        if (!parse) throw new Error('Format nicht unterstützt. Möglich sind CSV, GPX, FIT und JSON.');
        const result = await parse(); count += result.tours.length;
        added.push({ name: file.name, ...result, tours: result.tours.map((t) => ({ ...t, id: `${file.name}-${t.id}` })) });
      } catch (e) { failed.push(`${file.name}: ${e.message}`); }
    }
    if (added.length) { state.files = [...state.files.filter((x) => !added.some((a) => a.name === x.name)), ...added]; await write('cycling-files', state.files); state.week = 0; compute(); state.view = 'analytics'; if (embedded && location.hash !== '#ride/analytics') location.hash = 'ride/analytics'; else draw(true); }
    say([added.length && `${plural(count, 'Radtour', 'Radtouren')} eingelesen.`, added.length && !count && 'Die Dateien enthielten nur andere Sportarten oder keine lesbaren Touren.', ...failed].filter(Boolean).join(' '), failed.length > 0);
  }
  function showPhoto() { const el = $('.photo'); el.hidden = !state.photo; el.style.backgroundImage = state.photo ? `url("${state.photo}")` : ''; }
  function loadPhoto(file) {
    const reader = new FileReader(), image = new Image(), fail = () => say('Dieses Bild lässt sich nicht öffnen. Nimm ein JPG oder PNG.', true);
    reader.onerror = image.onerror = fail; reader.onload = () => { image.src = reader.result; };
    image.onload = async () => { const k = Math.min(1, 2000 / Math.max(image.width, image.height)), c = document.createElement('canvas'); c.width = Math.round(image.width * k); c.height = Math.round(image.height * k); c.getContext('2d').drawImage(image, 0, 0, c.width, c.height); state.photo = c.toDataURL('image/jpeg', 0.86); showPhoto(); draw(); await write('cycling-photo', state.photo); };
    reader.readAsDataURL(file);
  }
  const files = $('#files'), photo = $('#photo');
  files.onchange = () => { const list = [...files.files]; files.value = ''; if (list.length) importFiles(list); };
  photo.onchange = () => { const [file] = photo.files; photo.value = ''; if (file) loadPhoto(file); };
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); if (e.dataTransfer.files.length) importFiles([...e.dataTransfer.files]); });

  const pop = $('.pop');
  function popAt(el, html) { pop.innerHTML = html; pop.hidden = false; const b = el.getBoundingClientRect(); pop.style.left = `${Math.max(8, Math.min(wide() - pop.offsetWidth - 8, b.left + b.width / 2 - pop.offsetWidth / 2))}px`; pop.style.top = `${b.top - pop.offsetHeight - 10 < 6 ? b.bottom + 10 : b.top - pop.offsetHeight - 10}px`; }
  function showPop(el) {
    if (el.dataset.day) {
      const from = Number(el.dataset.day), to = os.shift(from, 1), own = D.tours.filter((t) => t.at >= from && t.at < to);
      popAt(el, `<b>${weekday(from)}, ${day(from)}</b>${own.map((t) => (own.length > 1 ? `<p style="margin-top:5px">${clock(t.at)} Uhr: ${[t.km && `${f(t.km, 1)} km`, `${hm(os.seconds(t))} h`, t.hr && `${f(t.hr)} bpm`].filter(Boolean).join(', ')}</p>` : factList(facts(t)))).join('')}`); return;
    }
    const t = D.tours.find((x) => x.id === el.dataset.tour); if (t) popAt(el, `<b>${weekday(t.at)}, ${clock(t.at)} Uhr</b>${factList(facts(t, [['Art', KIND[os.effort(t, state.profile)]]]))}`);
  }
  // Werte eines Tages im Fitness-Verlauf, mit Maus oder Finger
  function readChart(e) {
    const svg = e.target.closest('[data-chart]'); if (!svg) return;
    const list = D.course.slice(Number(svg.dataset.from)), box = svg.getBoundingClientRect(), q = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)), i = Math.round(q * (list.length - 1)), d = list[i], line = $('.cursor', svg), x = i / Math.max(1, list.length - 1), at = box.left + x * box.width;
    for (const k of ['x1', 'x2']) line.setAttribute(k, x * svg.width.baseVal.value); line.setAttribute('visibility', 'visible');
    popAt({ getBoundingClientRect: () => ({ left: at, width: 0, top: box.top + 10, bottom: box.top + 10 }) }, `<b>${full(d.day)}</b>${factList([['Fitness', f(d.fitness)], ['Ermüdung', f(d.fatigue)], ['Form', signed(d.form)], ['Belastung', f(d.load)]])}`);
  }
  const hideChart = () => { pop.hidden = true; $('.cursor')?.setAttribute('visibility', 'hidden'); };
  for (const type of ['pointerdown', 'pointermove']) stage.addEventListener(type, readChart);
  stage.addEventListener('pointerout', (e) => { if (e.pointerType !== 'touch' && e.target.closest('[data-chart]') && !e.relatedTarget?.closest?.('[data-chart]')) hideChart(); });
  for (const type of ['pointerover', 'focusin']) stage.addEventListener(type, (e) => { const el = e.target.closest('[data-tour], [data-day]'); if (el) showPop(el); });
  for (const type of ['pointerout', 'focusout']) stage.addEventListener(type, (e) => { if (e.target.closest('[data-tour], [data-day]') && e.pointerType !== 'touch') pop.hidden = true; });
  addEventListener('scroll', () => { pop.hidden = true; }, true);

  // ---- Einzelne Tour. Der Verlauf wird erst hier gelesen.
  const TRACKS = [['hr', 'Puls', 'bpm', '#f0705c'], ['watts', 'Leistung', 'W', AMBER], ['alt', 'Höhe', 'm', '#9fb3c8'], ['kmh', 'Tempo', 'km/h', '#fff1dc']];
  function chartOf(trace, parts, W) {
    const tracks = TRACKS.filter(([key]) => trace[key]?.some((v) => v !== null)), count = trace[tracks[0]?.[0]]?.length ?? 0, ROOM = 78, H = tracks.length * ROOM + 18, group = Math.max(1, Math.ceil(count / (W / 2))), x = (i) => i / Math.max(1, count - 1) * W, total = count * trace.step;
    const rows = tracks.map(([key, name, unit, c], k) => {
      const list = trace[key], known = list.filter((v) => v !== null), lo = ['watts', 'kmh'].includes(key) ? 0 : Math.min(...known), hi = Math.max(lo + 1, ...known), top = k * ROOM + 18, base = (k + 1) * ROOM - 6, y = (v) => base - (v - lo) / (hi - lo) * (base - top); let path = '', on = false;
      for (let i = 0; i < count; i += group) { const own = list.slice(i, i + group).filter((v) => v !== null); if (!own.length) { on = false; continue; } path += `${on ? 'L' : 'M'}${x(Math.min(count - 1, i + (group - 1) / 2)).toFixed(1)} ${y(mean(own)).toFixed(1)}`; on = true; }
      const bands = key === 'watts' ? parts.map((p) => `<rect x="${x(p.from / trace.step).toFixed(1)}" y="${top}" width="${Math.max(2, p.secs / trace.step / Math.max(1, count - 1) * W).toFixed(1)}" height="${base - top}" fill="${ORANGE}" opacity=".22"/>`).join('') : '', line = key === 'watts' && D.ftp && D.ftp < hi ? `<path d="M0 ${y(D.ftp).toFixed(1)}H${W}" stroke="#fff1dc" stroke-dasharray="3 5" opacity=".5"/>` : '';
      return `<path d="M0 ${base}H${W}" stroke="rgba(255,240,215,.13)"/>${bands}${line}<path d="${path}" fill="none" stroke="${c}" stroke-width="1.7" stroke-linejoin="round"/><text class="tick" y="${top - 5}" style="fill:${c}">${name}</text><text class="tick" x="${W}" y="${top - 5}" text-anchor="end">${f(Math.min(...known))} bis ${f(Math.max(...known))} ${unit}</text>`;
    }).join('');
    return { tracks, count, total, html: `<p class="reading" aria-hidden="true"></p><div class="trace"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${rows}${[0, 0.5, 1].map((q) => `<text class="tick" x="${q * W}" y="${H - 2}" text-anchor="${q === 0 ? 'start' : q === 1 ? 'end' : 'middle'}">${duration(q * total)}</text>`).join('')}<line class="cursor" y2="${H - 16}" stroke="#fff1dc" stroke-dasharray="2 3" visibility="hidden"/></svg><input type="range" min="0" max="${Math.max(0, count - 1)}" value="0" aria-label="Zeitpunkt der Tour"></div>` };
  }
  async function openRide(id) {
    const t = D.tours.find((x) => x.id === id); if (!t || $('dialog.tour-view')) return;
    pop.hidden = true;
    const p = os.powerOf(t, D.ftp), box = document.createElement('dialog'), W = Math.min(wide(), mobile() ? 640 : 980) - (mobile() ? 36 : 64), part = (title, inner, cls = '') => `<section class="${cls}"><h3>${title}</h3>${inner}</section>`;
    box.className = 'tour-view'; box.setAttribute('aria-label', `Tour vom ${full(t.at)}`);
    const tiles = [...facts(t), ['Normalized Power', t.np && `${f(t.np)} W`], ['Intensität', p.intensity && f(p.intensity, 2)], ['Arbeit', p.kj && `${f(p.kj)} kJ`], ['Höchster Puls', t.maxHr && `${f(t.maxHr)} bpm`], ['Höchste Leistung', t.maxWatts && `${f(t.maxWatts)} W`], ['Höchstes Tempo', t.maxKmh && `${f(t.maxKmh, 1)} km/h`], ['Trittfrequenz', t.cadence && `${f(t.cadence)} U/min`], ['Entkopplung', t.drift != null && `${signed(t.drift, 1)} %`], ['Belastung', D.loads.get(t.id) && f(D.loads.get(t.id).value)]].filter(([, v]) => v);
    const power = os.zoneSplit(t, D.ftp), bounds = D.ftp ? os.zoneBounds(D.ftp) : [], times = [5, 60, 300, 1200, 3600].filter((s) => t.best?.[s] || t.pulse?.[s]), beats = t.hrSecs && os.pulseZones([t], state.profile.maxHr, 0);
    const zones = `${beats?.total ? part('Zeit in Pulszonen', zoneBars(beats.seconds, beats.total, pulseNames(), PULSE_COLORS)) : ''}${power?.total ? part('Zeit in Leistungszonen', zoneBars(power.seconds, power.total, bounds.map((z, i) => [`Z${i + 1} ${z.name}`, wattSpan(z)]), ZONE_COLORS)) : t.watts && !D.ftp ? part('Zeit in Leistungszonen', empty('Dafür fehlt deine FTP. Du trägst sie unter Rad, Leistung in der Karte „Leistungszonen“ ein.')) : ''}`;
    const bests = times.length ? part('Bestwerte dieser Tour', `<table class="tight"><thead><tr><th>Dauer</th>${t.best ? '<th>Watt</th>' : ''}${t.pulse ? '<th>Puls</th>' : ''}</tr></thead><tbody>${times.map((s) => `<tr><td>${secName(s)}</td>${t.best ? `<td><b>${t.best[s] ? f(t.best[s]) : '–'}</b></td>` : ''}${t.pulse ? `<td>${t.pulse[s] ?? '–'}</td>` : ''}</tr>`).join('')}</tbody></table>`) : '';
    box.innerHTML = `<div class="tour-head"><button class="pill" data-close><span aria-hidden="true">‹</span>&nbsp;Zurück</button><div><h2>${weekday(t.at)}, ${full(t.at)}</h2><p class="u">${clock(t.at)} Uhr${D.demo ? ', Beispieldaten' : ''}</p></div></div><dl class="tour-facts">${tiles.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><div class="course"></div><div class="tour-parts">${zones}<div class="efforts"></div>${bests}</div>`;
    const close = () => box.close();
    box.addEventListener('close', () => { box.remove(); const own = document.querySelector(`[data-open="${CSS.escape(id)}"]`); own?.focus({ preventScroll: true }); });
    box.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(); });
    document.body.append(box); box.showModal(); box.scrollTop = 0;
    let trace = D.demo ? os.demoTrace(t) : null; for (const own of D.demo ? [] : t.twins ?? [id]) trace ??= await read(`cycling-trace:${own}`); if (!box.isConnected) return;
    const parts = os.intervals(trace, D.ftp), chart = trace && chartOf(trace, parts, W);
    if (!chart?.count) { $('.course', box).innerHTML = part('Verlauf', empty(embedded && (t.twins ?? [id]).some((own) => own.startsWith('coros-')) ? 'Der Verlauf ist noch nicht geladen. Er kommt nach und nach von Coros, höchstens 50 Touren am Tag.' : 'Zu eingelesenen Dateien speichert die App keinen Verlauf.')); return; }
    $('.course', box).innerHTML = part('Verlauf', chart.html);
    if (trace.watts && D.ftp) $('.efforts', box).innerHTML = part('Intervalle', `${parts.length ? `<table class="tight"><thead><tr><th>Ab</th><th>Dauer</th><th>Ø Watt</th><th>% FTP</th><th>Puls</th></tr></thead><tbody>${parts.map((x) => `<tr><td>${duration(x.from)}</td><td>${duration(x.secs)}</td><td><b>${f(x.watts)}</b></td><td>${f(x.watts / D.ftp * 100)}</td><td>${x.hr ?? '–'}</td></tr>`).join('')}</tbody></table>` : empty('Keine in dieser Tour.')}<p class="why" style="margin-top:8px">Eigene Festlegung der App: mindestens eine Minute mit 90 % deiner FTP. Lücken bis 10 Sekunden zählen mit.</p>`);
    const input = $('.trace input', box), line = $('.trace .cursor', box), reading = $('.reading', box); let held = false;
    reading.textContent = mobile() ? 'Fahr mit dem Finger über den Verlauf.' : 'Fahr mit der Maus über den Verlauf.';
    const show = (i) => {
      const x = i / Math.max(1, chart.count - 1) * W; for (const k of ['x1', 'x2']) line.setAttribute(k, x); line.setAttribute('visibility', 'visible'); input.value = i;
      const values = chart.tracks.map(([key, name, unit, c]) => [name, trace[key][i] === null ? '–' : `${f(trace[key][i], key === 'kmh' ? 1 : 0)} ${unit}`, c]);
      reading.innerHTML = `<b>${duration(i * trace.step)}</b>${values.map(([, v, c]) => `<span style="color:${c}">${v}</span>`).join('')}`;
      input.setAttribute('aria-valuetext', `${duration(i * trace.step)}: ${values.map(([name, v]) => `${name} ${v}`).join(', ')}`);
    };
    const at = (e) => { const r = input.getBoundingClientRect(); show(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (chart.count - 1))); };
    input.addEventListener('pointerdown', (e) => { held = true; at(e); }); input.addEventListener('pointermove', at);
    for (const type of ['pointerup', 'pointercancel']) input.addEventListener(type, (e) => { held = false; if (type === 'pointerup') at(e); });
    input.addEventListener('input', () => { if (!held) show(Number(input.value)); });
  }

  async function saveProfile(next) { state.ftp = next.ftp ?? null; state.hrSet = Boolean(next.maxHr); state.profile = { ...DEFAULTS, ...next }; await write('cycling-profile', next); compute(); draw(); dispatchEvent(new Event('rider')); }
  stage.addEventListener('click', async (e) => {
    const el = e.target.closest('button, canvas'); if (!el?.dataset.tour && !el?.dataset.day && !e.target.closest('[data-chart]')) hideChart();
    const row = !state.arrange && e.target.closest('[data-ride]'); if (row) return openRide(row.dataset.ride);
    if (!el) return;
    const { dataset: d } = el, cardId = el.closest('[data-card]')?.dataset.card, again = (more) => { draw(); $(`[data-card="${cardId}"] ${more}`)?.focus({ preventScroll: true }); };
    if (d.tour || d.day) showPop(el);
    else if (d.set) { state[d.set] = ['range', 'zoneRange', 'powerRange'].includes(d.set) ? Number(d.value) : d.value; if (d.set === 'unit') state.bar = null; again(`[data-value="${d.value}"]`); }
    else if (d.metric) { state.metric = d.metric; again(`[data-metric="${d.metric}"]`); }
    else if (d.bar) { state.bar = Number(d.bar); again(`[data-bar="${d.bar}"]`); }
    else if (d.month) { state.month = Math.min(0, state.month + Number(d.month)); again(`[data-month="${d.month}"]`); }
    else if (d.act === 'arrange') { state.arrange = true; rebuild('[data-act="arranged"]'); }
    else if (d.act === 'arranged') { state.arrange = false; rebuild('[data-act="arrange"]'); }
    else if (d.act === 'standard') setLayout(undefined, '[data-act="standard"]');
    else if (d.move) { const own = LAYOUT[state.view](), saved = state.layout[state.view], card = `.board [data-card="${cardId}"]`; setLayout(os.moveCard(own, saved, cardId, os.arrange(own, saved).shown.indexOf(movable()[movable().indexOf(cardId) + Number(d.move)])), [`${card} [data-move="${d.move}"]`, `${card} [data-move="${-d.move}"]`]); }
    else if ('hide' in d) setLayout(os.toggleCard(LAYOUT[state.view](), state.layout[state.view], cardId), `[data-show="${cardId}"]`);
    else if (d.show) setLayout(os.toggleCard(LAYOUT[state.view](), state.layout[state.view], d.show), `.board [data-card="${d.show}"] [data-move]:not(:disabled)`);
    else if (el.id === 'galaxy') { galaxy.pick(e); if (calm.matches) galaxy.frame(performance.now()); }
    else if (el.dataset.view && !embedded) { if (state.view !== el.dataset.view) { state.arrange = false; state.view = el.dataset.view; draw(true); scrollTo(0, 0); $(`nav [data-view="${state.view}"]`).focus({ preventScroll: true }); } }
    else if (el.dataset.week) { state.week = Math.min(0, state.week + Number(el.dataset.week)); const card = el.closest('[data-card]').dataset.card, by = el.dataset.week; draw(); $(`[data-card="${card}"] [data-week="${by}"]`)?.focus({ preventScroll: true }); }
    else if (el.dataset.act === 'import') files.click();
    else if (el.dataset.act === 'photo') photo.click();
    else if (el.dataset.act === 'nophoto') { state.photo = null; showPhoto(); draw(); write('cycling-photo', undefined); }
    else if (el.dataset.act === 'forget') { state.files = []; await write('cycling-files', undefined); state.week = 0; compute(); draw(); say('Eingelesene Dateien entfernt.'); }
    else if (el.dataset.tip) saveProfile(os.patchProfile(state.profile, state, { [el.dataset.tip]: D.tip[el.dataset.tip] })); // die Vorbelegung wird so nicht zur eingetragenen FTP
  });
  stage.addEventListener('keydown', (e) => { if (e.target.id !== 'galaxy' || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); galaxy.step(e.key === 'ArrowLeft' ? -1 : 1); if (calm.matches) galaxy.frame(performance.now()); });
  stage.addEventListener('submit', async (e) => {
    if (!e.target.matches('form.profile, form.ftp')) return;
    e.preventDefault(); const form = new FormData(e.target), ftp = Number(form.get('ftp')), maxHr = Number(form.get('maxHr'));
    if (!(Number.isInteger(ftp) && ftp >= 50 && ftp <= 600)) return say('FTP: bitte eine ganze Zahl von 50 bis 600 eingeben.', true);
    if (e.target.matches('.ftp')) { document.activeElement?.blur(); await saveProfile(os.patchProfile(state.profile, state, { ftp })); return say(`FTP ${f(ftp)} W gespeichert.`); }
    if (!(Number.isInteger(maxHr) && maxHr >= 100 && maxHr <= 230)) return say('Maximalpuls: bitte eine ganze Zahl von 100 bis 230 eingeben.', true);
    await saveProfile({ name: String(form.get('name')).trim(), ftp, maxHr }); say('Fahrerprofil gespeichert.');
  });
  let size = ''; if (!embedded) addEventListener('resize', () => { const next = mobile() ? wide() : `${wide()}x${tall()}`; if (next !== size) { size = next; draw(); } });
  calm.addEventListener('change', () => draw());

  async function loadAll() { const [archive, list, profile, picture, records, garmin, activities, layout, details] = await Promise.all(['tours', 'cycling-files', 'cycling-profile', 'cycling-photo', 'cycling-records', 'garmin', 'activities', 'cycling-layout', 'cycling-details'].map(read)); state.details = details ?? {}; state.records = records ?? null; state.layout = layout ?? {}; state.loads = new Map((activities?.list ?? []).filter((x) => Number.isFinite(x.load)).map((x) => [x.id, x.load])); state.hrSet = Boolean(profile?.maxHr); state.ftp = profile?.ftp ?? null; state.archive = archive ?? null; state.garmin = garmin ?? null; state.files = list ?? []; state.profile = { ...DEFAULTS, ...profile }; state.photo = picture ?? null; }
  document.addEventListener('visibilitychange', async () => { if (document.hidden || document.activeElement?.tagName === 'INPUT') return; const before = JSON.stringify([state.archive?.tours.length, new Date(state.now).getDate()]); await loadAll(); if (JSON.stringify([state.archive?.tours.length, new Date().getDate()]) !== before) { compute(); draw(); } });
  await loadAll(); compute(); showPhoto(); if (!embedded) draw(true); requestAnimationFrame(loop);
  return {
    fill, say,
    // Platzhalter für eine der fünf Rad-Ansichten
slots,
    async reload() { await loadAll(); compute(); showPhoto(); fill(); dispatchEvent(new Event('rider')); },
    profile: () => state.profile,
    tours: () => D.tours,
    // Bestwerte, die heute gelten, mit Namen und Datum
    records: () => [...D.curve.points.map((p) => ({ name: `Beste ${f(p.secs / 60)} min`, text: `${f(p.watts)} W`, at: p.at })), ...D.bests.filter((x) => x.id !== 'week').map((x) => ({ name: BEST[x.id][0], text: BEST[x.id][1](x.value), at: x.at }))],
  };
};
