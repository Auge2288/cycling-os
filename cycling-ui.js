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
  const state = { view: 'overview', now: Date.now(), profile: DEFAULTS, ftp: null, records: null, files: [], archive: null, garmin: null, photo: null, week: null, picked: null, last: null };
  const forceDemo = new URLSearchParams(location.search).has('demo');
  let D = null; // alles Berechnete

  function compute() {
    const now = state.now = Date.now(), profile = state.profile;
    let raw = [...(state.archive?.tours ?? []), ...(state.garmin?.tours ?? []), ...state.files.flatMap((x) => x.tours)].filter((t) => os.isRide(t.type) !== false);
    const demo = forceDemo || (!raw.length && !embedded);
    if (demo) raw = os.demoTours(now);
    const checked = os.check(raw, now), { tours, removed } = os.dedupe(checked.tours);
    const year = tours.filter((t) => t.at > os.shift(now, -365)), course = os.course(tours, profile, now), loads = new Map(tours.map((t) => [t.id, os.load(t, profile)]));
    const ftp = demo ? profile.ftp : state.ftp, records = demo ? os.demoRecords(now) : state.records;
    const pulse = os.pulse(year, now), mix = os.sum(year.map((t) => (['np', 'watts'].includes(loads.get(t.id).kind) ? 1 : 0)));
    const basis = !year.length ? '' : mix === year.length ? 'TSS aus Leistung' : mix ? 'Gemischt aus Watt und Puls, nur grob vergleichbar' : year.some((t) => t.hr) ? 'Vereinfachte Belastung aus Puls' : 'Vereinfachte Belastung aus Fahrzeit';
    const guessed = year.some((t) => loads.get(t.id).kind === 'watts');
    D = { ftp, power: os.power(tours, ftp, now), curve: os.curve(tours, records), bests: os.bests(tours, ftp, records, now), demo, tours, year, removed, issues: checked.issues, course, loads, pulse, mixed: mix > 0 && mix < year.length, basis: basis + (guessed && mix ? ', teils aus Durchschnittsleistung geschätzt' : ''), ghost: os.ghost(tours, now), zones: os.zones(year, profile), byPower: year.filter((t) => t.watts).length >= Math.max(3, year.length * 0.3), tip: os.suggest(tours, profile, now) };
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
  const empty = (text) => `<p class="why">${text}</p>`;

  // ---- Karten. Jede bekommt ihre Innenmaße und liefert HTML.
  const ICON = {
    bike: '<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16l4-8h6l3 8M9.5 8l4 8H5.5M13.5 16l2-8M8 8h3M15.500 8l-.7-2.500H17"/>', helix: '<path d="M4 6c5 0 11 12 16 12M4 18C9 18 15 6 20 6M7 8v8M17 8v8M12 11v2"/>', heart: '<path d="M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0112 6a4.500 4.500 0 019 2.500c0 3.500-2 6.500-9 11.500zM6 11h3l1.500-3 2.500 6 1.500-3H18"/>',
    ghost: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', wave: '<path d="M3 12v0M6 9v6M9 5v14M12 8v8M15 3v18M18 8v8M21 11v2"/>', form: '<path d="M3 9c3-5 6-5 9 0s6 5 9 0M3 16c3-4 6-4 9 0s6 4 9 0"/>', zone: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>', list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>', dots: '<path d="M4 4v16h16M8 15h.01M11 12h.01M14 13h.01M16 8h.01M19 6h.01"/>', shield: '<path d="M12 3l8 3v6c0 5-3.500 7.500-8 9-4.500-1.500-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1-4 4-6 8-6s7 2 8 6"/>', sum: '<path d="M18 5H6l6 7-6 7h12"/>', home: '<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
  };
  const weekLabel = () => (state.week === 0 ? 'Diese Woche' : state.week === -1 ? 'Letzte Woche' : `${day(weekStart(state.week))} bis ${day(weekStart(state.week + 1) - DAY)}`);
  const weekNav = () => `<div class="week-nav"><button data-week="-1" aria-label="Vorherige Woche">‹</button><span>${weekLabel()}</span><button data-week="1" aria-label="Nächste Woche" ${state.week >= 0 ? 'disabled' : ''}>›</button></div>`;
  const smooth = (points) => points.map(([x, y], i) => { if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`; const [px, py] = points[i - 1], mid = (px + x) / 2; return `C${mid.toFixed(1)} ${py.toFixed(1)} ${mid.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join('');
  const months12 = () => `${full(os.shift(state.now, -365))} bis heute`;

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
      const { points, ftp } = D.curve, name = (s) => `${f(s / 60)} min`, scale = weights(), kilo = (watts, at) => { const k = os.perKilo(watts, at, scale); return k ? `${k.approx ? '<span class="u">ca.</span> ' : ''}${f(k.value, 2)}` : ''; };
      if (!points.length) return empty(embedded ? 'Coros hat noch keine Leistungsrekorde geliefert. Sie kommen mit dem nächsten Abruf, wenn du mit Leistungsmesser gefahren bist.' : 'Dafür braucht es Dateien mit Watt im Sekundentakt oder den Abruf von Coros in der App.');
      const H = Math.max(120, h - 32 - points.length * 29 - (scale.length ? 66 : 46)), low = Math.min(...points.map((p) => p.watts), D.ftp ?? Infinity) * 0.85, high = Math.max(...points.map((p) => p.watts), D.ftp ?? 0) * 1.08, a = Math.log(points[0].secs), b = Math.log(points.at(-1).secs);
      const x = (s) => (b > a ? 20 + (Math.log(s) - a) / (b - a) * (w - 40) : w / 2), y = (v) => H - 20 - (v - low) / (high - low) * (H - 34), line = smooth(points.map((p) => [x(p.secs), y(p.watts)]));
      return `<svg width="${w}" height="${H}" role="img" aria-label="Beste Leistung über ${points.map((p) => `${name(p.secs)}: ${f(p.watts)} Watt`).join(', ')}"><defs><linearGradient id="fall" x2="0" y2="1"><stop stop-color="${ORANGE}" stop-opacity=".34"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/></linearGradient></defs>
        ${points.length > 1 ? `<path d="${line}L${x(points.at(-1).secs)} ${H - 18}L${x(points[0].secs)} ${H - 18}Z" fill="url(#fall)"/><path d="${line}" fill="none" stroke="${AMBER}" stroke-width="2.500" stroke-linecap="round" style="filter:drop-shadow(0 0 6px ${AMBER})"/>` : ''}
        ${D.ftp ? `<path d="M0 ${y(D.ftp)}H${w}" stroke="#fff1dc" stroke-dasharray="3 5" opacity=".6"/><text class="tick" x="0" y="${y(D.ftp) + 14}">FTP</text>` : ''}
        ${points.map((p) => `<circle cx="${x(p.secs)}" cy="${y(p.watts)}" r="4" fill="#fff1dc"/><text class="tick" x="${x(p.secs)}" y="${H - 3}" text-anchor="middle">${f(p.secs / 60)}</text>`).join('')}</svg>
        <table class="tight"><thead><tr><th>Dauer</th><th>Watt</th>${scale.length ? '<th>W/kg</th>' : ''}<th>% FTP</th><th>Datum</th></tr></thead><tbody>${points.map((p) => `<tr><td>${name(p.secs)}</td><td><b>${f(p.watts)}</b></td>${scale.length ? `<td>${kilo(p.watts, p.at)}</td>` : ''}<td>${D.ftp ? f(p.watts / D.ftp * 100) : '–'}</td><td>${full(p.at)}</td></tr>`).join('')}</tbody></table>
        <p class="why" style="margin-top:8px">${ftp ? `FTP aus 20 Minuten: ${f(ftp.watts)} W, vom ${full(ftp.at)}. Eine Faustregel, die App übernimmt sie nicht.` : ''}${D.ftp ? '' : ' Deine FTP trägst du im Fahrerprofil ein.'}</p>${scale.length && (D.ftp || ftp) ? `<p class="why" style="margin-top:4px"><b>${D.ftp ? 'Deine FTP pro Kilo' : 'Geschätzt aus der Faustregel'}: ${f((D.ftp ?? ftp.watts) / scale.at(-1).kg, 2)} W/kg</b> bei ${f(scale.at(-1).kg, 1)} kg</p>` : ''}`;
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
      const show = (v, d = 0) => (v == null ? '–' : f(v, d)), cols = [['Datum', (t) => day(t.at)], ['km', (t) => show(t.km, 1)], ['Ø W', (t) => f(t.watts)], ['NP', (t) => show(t.np)], ['Intensität', (t, p) => show(p.intensity, 2)], ['NP / Ø', (t, p) => show(p.even, 2)], ['kJ', (t, p) => f(p.kj)], ['Belastung', (t) => (D.ftp ? f(D.loads.get(t.id).value) : '–')]];
      return `<div class="scroll" tabindex="0"><table class="many"><thead><tr>${cols.map(([name]) => `<th>${name}</th>`).join('')}</tr></thead><tbody>${D.power.list.map((t) => { const p = os.powerOf(t, D.ftp); return `<tr>${cols.map(([, get]) => `<td>${get(t, p)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
    } },
    zones: { title: 'Power Zone', icon: 'zone', head: () => `FTP ${f(state.profile.ftp)} W, 12 Monate`, body(w, h) {
      const z = D.zones; if (z.reason) return empty(z.reason);
      const wide = w > 420, size = wide ? Math.min(h, 270) : Math.min(w, h - 236), c = size / 2, r = c - 16; let from = 0;
      const arcs = z.seconds.map((s, i) => { const share = s / z.total, a = from * 2 * Math.PI, b = (from + share) * 2 * Math.PI - 0.035; from += share; if (b <= a) return ''; const p = (q) => `${(c + r * Math.sin(q)).toFixed(1)} ${(c - r * Math.cos(q)).toFixed(1)}`; return `<path d="M${p(a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}" fill="none" stroke="${ZONE_COLORS[i]}" stroke-width="18"/>`; }).join('');
      const best = z.seconds.indexOf(Math.max(...z.seconds));
      return `<div class="split ${wide ? '' : 'tall'}"><svg width="${size}" height="${size}" style="flex:none;filter:drop-shadow(0 0 9px rgba(245,185,58,.35))" role="img" aria-label="Zeit in Leistungszonen"><circle cx="${c}" cy="${c}" r="${r - 17}" fill="none" stroke="rgba(255,240,215,.16)" stroke-dasharray="1 7"/>${arcs}<text x="${c}" y="${c + 6}" text-anchor="middle" fill="#fff1dc" font-size="40" font-weight="300">Z${best + 1}</text><text x="${c}" y="${c + 26}" text-anchor="middle" class="tick">${hm(z.total)} h gesamt</text></svg>
        <div class="zone-list">${z.seconds.map((s, i) => `<div><s style="--c:${ZONE_COLORS[i]}"></s><span>Z${i + 1}</span><span class="u">${os.ZONES[i][0]}</span><span class="u">${hm(s)} h</span><b>${f(s / z.total * 100)} %</b></div>`).join('')}</div></div>`;
    } },
    top: { title: 'Stärkste Touren', icon: 'zone', head: () => 'nach Belastung', body(w, h) {
      const list = [...D.year].sort((a, b) => D.loads.get(b.id).value - D.loads.get(a.id).value).slice(0, Math.max(3, Math.floor((h - (state.view === 'overview' ? 120 : 0)) / 52))), max = D.loads.get(list[0]?.id)?.value ?? 1;
      const why = state.view === 'overview' ? `<p class="why foot">${[D.ghost.reason && `Ghost Mode: ${D.ghost.reason}`, D.zones.reason && `Power Zone: ${D.zones.reason}`].filter(Boolean).join('<br>')}</p>` : '';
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
      const label = s.form <= -30 ? 'Stark negativ' : s.form < -10 ? 'Negativ' : s.form <= 5 ? 'Ausgeglichen' : 'Positiv';
      const per = (key) => { const own = weeks.filter((t) => key(t) != null); return own.length ? sum(own.map(key)) / 12 : null; }, km = per((t) => t.km), hours = per(os.seconds), climb = per((t) => t.climb);
      return `<svg width="${w}" height="${H}" role="img" aria-label="Verlauf von Fitness, Ermüdung, Form und Belastung">${path(daily, '#8d8475', 1.5, 'opacity=".8"')}${path(list.map((d) => d.fatigue), ORANGE, 2)}${path(list.map((d) => d.form), C.easy, 2)}${path(list.map((d) => d.fitness), AMBER, 2.5, `style="filter:drop-shadow(0 0 6px ${AMBER})"`)}</svg>
        <div style="position:absolute;left:50%;top:${H / 2}px;transform:translate(-50%,-50%);text-align:center;padding:10px 26px;background:radial-gradient(closest-side,rgba(38,35,26,.94),rgba(38,35,26,.8) 62%,transparent)"><b class="n xl">${signed(s.form)}</b><div style="font-weight:600">${label}</div><div class="u">${score} von 100</div></div>
        <div class="foot"><ul class="legend" style="margin:0 0 5px"><li style="--c:${AMBER}">Fitness</li><li style="--c:${ORANGE}">Ermüdung</li><li style="--c:${C.easy}">Form</li><li style="--c:#8d8475">Belastung${D.mixed ? ', aus Watt und Puls gemischt' : ''}</li></ul><div class="row"><span><b>${km === null ? '–' : f(km)}</b> <span class="u">km pro Woche</span></span><span><b>${f(hours / 3600, 1)}</b> <span class="u">h pro Woche</span></span>${climb === null ? '' : `<span><b>${f(climb)}</b> <span class="u">Höhenmeter pro Woche</span></span>`}</div></div>`;
    } },
    tours: { title: 'Alle Touren', icon: 'list', head: () => `${plural(D.year.length, 'Tour', 'Touren')} in 12 Monaten`, body(w) {
      const small = w < 600, cols = [['Datum', (t) => full(t.at)], ['km', (t) => t.km && f(t.km, 1)], ['Dauer', (t) => hm(os.seconds(t))], ['km/h', (t) => t.kmh && f(t.kmh, 1)], ...(small ? [] : [['Watt', (t) => t.watts && f(t.watts)], ['NP', (t) => t.np && f(t.np)], ['Puls', (t) => t.hr && f(t.hr)], ['Höhenmeter', (t) => t.climb != null && f(t.climb)], ['Trittfrequenz', (t) => t.cadence && f(t.cadence)]]), ['Belastung', (t) => f(D.loads.get(t.id).value)], ...(small ? [] : [['Härte', (t) => KIND[os.effort(t, state.profile)]], ['Quelle', (t) => esc(t.source)]])].filter(([name, get]) => name === 'Datum' || D.year.some((t) => get(t)));
      return `<div class="scroll" tabindex="0"><table><thead><tr>${cols.map(([name]) => `<th>${name}</th>`).join('')}</tr></thead><tbody>${[...D.year].reverse().map((t) => `<tr>${cols.map(([, get]) => `<td>${get(t) || '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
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
      return `<div class="scroll stack why" style="max-width:none"><p><b>Leistungswerte:</b> Intensität ist NP / FTP. Gleichmäßigkeit ist NP / Ø Leistung, nahe 1 heißt gleichmäßig gefahren. Arbeit in kJ ist Ø Watt × Sekunden / 1000. Mittelwerte sind nach Fahrzeit gewichtet. Ein Vergleich braucht je Zeitraum drei Touren.</p><p><b>Leistungskurve:</b> beste Leistung über feste Zeiten, von Coros berechnet. Die FTP daraus ist 95 % der besten 20 Minuten.</p><p><b>Belastung mit Watt:</b> Stunden × (NP / FTP)² × 100. Ohne NP zählt die Durchschnittsleistung, das ist eine Schätzung.</p><p><b>Belastung ohne Watt:</b> Minuten × Durchschnittspuls / 150, ohne Puls nur die Minuten. Beides ist vereinfacht.</p><p><b>Fitness und Ermüdung:</b> geglättete Tagesbelastung mit Zeitkonstanten von 42 und 7 Tagen. Faktor je Tag: 1 − e^(−1/42) und 1 − e^(−1/7). Start bei 0 mit deiner ersten Tour, deshalb sind die ersten Wochen zu niedrig.</p><p><b>Form:</b> Fitness minus Ermüdung. Skala: −30 oder weniger ist 0, +10 oder mehr ist 100.</p><p><b>Locker:</b> bis 75 % der FTP, ohne Watt bis 75 % des Maximalpulses. <b>Intensiv:</b> über 90 % der FTP oder über 85 % des Maximalpulses.</p><p><b>Hoher Puls für die Leistung:</b> mehr als eine Standardabweichung über der Ausgleichsgeraden. Hitze, Strecke und Tagesform spielen mit.</p><p>Alle Angaben sind Schätzungen und kein medizinischer Rat.</p></div>`;
    } },
  };

  // Power Zone und Ghost Mode stehen hier nur, wenn die Daten dafür reichen. Ghost Mode hat am Computer seinen Platz in der Übersicht.
  const third = (ids) => ids.map((id, i) => [id, 100 + 443 * (i % 3), i < 3 ? 120 : 595, 428, 460]);
  const performanceCards = () => {
    const base = ['curve', 'watts', 'bests', 'rides', 'pulse'], zones = D.zones.reason ? [] : ['zones'], ghost = D.ghost.reason ? [] : ['ghost'];
    return third(mobile() ? [...base, 'top', ...zones, ...ghost] : [...base, zones[0] ?? 'top']);
  };
  const LAYOUT = {
    overview: () => [['activity', 25, 525, 341, 243], ['helix', 375, 525, 341, 243], ['heart', 725, 525, 341, 243], [!D.ghost.reason ? 'ghost' : !D.zones.reason ? 'zones' : 'top', 1075, 525, 340, 530], ['wave', 25, 777, 516, 278], ['form', 550, 777, 516, 278]],
    performance: performanceCards,
    training: () => [['activity', 100, 120, 650, 300], ['wave', 765, 120, 650, 300], ['tours', 100, 435, 1315, 620]],
    recovery: () => [['helix', 100, 120, 1315, 460], ['form', 100, 595, 870, 460], ['heart', 985, 595, 430, 460]],
    analytics: () => [['imported', 100, 120, 650, 460], ['quality', 765, 120, 650, 460], ['profile', 100, 595, 650, 460], ['method', 765, 595, 650, 460]],
  };
  // In der App liegt das Fahrerprofil unter „Mehr“.
  if (embedded) LAYOUT.analytics = () => [['imported', 100, 120, 650, 460], ['quality', 765, 120, 650, 460], ['method', 100, 595, 1315, 460]];
  const PHONE = { curve: 520, watts: 500, activity: 262, helix: 270, heart: 270, ghost: 540, zones: 560, top: 520, wave: 326, form: 350, pulse: 340 };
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
  function section([id, x, y, w, h], i) {
    const small = mobile();
    const card = CARDS[id], W = (small ? Math.min(wide(), 600) - 28 - 32 : w - 40), H = (small ? PHONE[id] ?? 300 : h) - 72, fixed = !small || PHONE[id], head = card.head();
    return `<section class="card glass" data-card="${id}" style="${small ? (fixed ? `${id === 'activity' ? 'height' : 'min-height'}:${PHONE[id]}px` : '') : `left:${x}px;top:${y}px;width:${w}px;height:${h}px`};--d:${(0.08 * i).toFixed(2)}s"><header><i><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[card.icon]}</svg></i><h2>${card.title}</h2>${head.startsWith('<') ? head : `<span>${head}</span>`}</header><div class="body">${D.tours.length || id === 'profile' || id === 'method' ? card.body(W, H) : empty(embedded ? 'Noch keine Radtouren. Verbinde Coros unter „Mehr“ oder lies dort Dateien ein.' : 'Noch keine Radtouren vorhanden.')}</div></section>`;
  }
  const heroHtml = () => `<div class="hero"><canvas id="galaxy" tabindex="0" role="img" aria-label="Sternenfeld aller Radaktivitäten. Mit den Pfeiltasten von Tour zu Tour wechseln."></canvas>${heroInfo()}<div class="star-tip glass" hidden></div></div>`;
  // Füllt alle Platzhalter der App, ohne den Rest der Seite anzufassen.
  function fill(enter = false) {
    let i = 0;
    for (const slot of document.querySelectorAll('[data-rad]')) {
      const { rad, at } = slot.dataset;
      slot.innerHTML = rad === 'hero' ? heroHtml() : rad === 'pills' ? pills() : section([rad, ...at.split(',').map(Number)], i++);
    }
    galaxy.reset(enter); helix.reset();
    if (enter && !calm.matches) countUp();
  }
  function draw(enter = false) {
    if (embedded) { fill(enter); return; }
    const small = mobile(), width = small ? wide() : 1440, hero = state.view === 'overview';
    document.body.className = small ? 'mobile' : 'wide';
    stage.style.transform = small ? '' : `scale(${Math.min(wide() / 1440, tall() / 1080)}) translate(-50%, -50%)`;
    const cards = LAYOUT[state.view]().map(section).join('');
    stage.innerHTML = `${header()}<nav aria-label="Ansichten">${NAV.map(([id, name, icon]) => `<button data-view="${id}" ${state.view === id ? 'aria-current="page"' : ''} aria-label="${name}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${name}</span></button>`).join('')}</nav>
      <main class="view ${state.view} ${enter && !calm.matches ? 'enter' : ''}">${hero ? heroHtml() : ''}${small && hero ? pills() : ''}${cards}</main>${small && hero ? '' : pills()}`;
    galaxy.reset(enter); helix.reset();
    if (enter && !calm.matches) countUp();
  }
  const pills = () => `<div class="pills"><button class="pill main" data-act="import">Daten einlesen</button><button class="pill" data-act="photo">Foto wählen</button>${state.photo ? '<button class="pill" data-act="nophoto">Foto entfernen</button>' : ''}</div>`;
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
  function showPop(el) { const t = D.tours.find((x) => x.id === el.dataset.tour); if (!t) return; pop.innerHTML = `<b>${weekday(t.at)}, ${clock(t.at)} Uhr</b>${factList(facts(t, [['Art', KIND[os.effort(t, state.profile)]]]))}`; pop.hidden = false; const b = el.getBoundingClientRect(); pop.style.left = `${Math.max(8, Math.min(wide() - pop.offsetWidth - 8, b.left + b.width / 2 - pop.offsetWidth / 2))}px`; pop.style.top = `${b.top - pop.offsetHeight - 10 < 6 ? b.bottom + 10 : b.top - pop.offsetHeight - 10}px`; }
  for (const type of ['pointerover', 'focusin']) stage.addEventListener(type, (e) => { const el = e.target.closest('[data-tour]'); if (el) showPop(el); });
  for (const type of ['pointerout', 'focusout']) stage.addEventListener(type, (e) => { if (e.target.closest('[data-tour]') && e.pointerType !== 'touch') pop.hidden = true; });
  addEventListener('scroll', () => { pop.hidden = true; }, true);

  async function saveProfile(next) { state.ftp = next.ftp ?? null; state.profile = { ...DEFAULTS, ...next }; await write('cycling-profile', next); compute(); draw(); dispatchEvent(new Event('rider')); }
  stage.addEventListener('click', async (e) => {
    const el = e.target.closest('button, canvas'); if (!el?.dataset.tour) pop.hidden = true;
    if (!el) return;
    if (el.dataset.tour) showPop(el);
    else if (el.id === 'galaxy') { galaxy.pick(e); if (calm.matches) galaxy.frame(performance.now()); }
    else if (el.dataset.view && !embedded) { if (state.view !== el.dataset.view) { state.view = el.dataset.view; draw(true); scrollTo(0, 0); $(`nav [data-view="${state.view}"]`).focus({ preventScroll: true }); } }
    else if (el.dataset.week) { state.week = Math.min(0, state.week + Number(el.dataset.week)); const card = el.closest('[data-card]').dataset.card, by = el.dataset.week; draw(); $(`[data-card="${card}"] [data-week="${by}"]`)?.focus({ preventScroll: true }); }
    else if (el.dataset.act === 'import') files.click();
    else if (el.dataset.act === 'photo') photo.click();
    else if (el.dataset.act === 'nophoto') { state.photo = null; showPhoto(); draw(); write('cycling-photo', undefined); }
    else if (el.dataset.act === 'forget') { state.files = []; await write('cycling-files', undefined); state.week = 0; compute(); draw(); say('Eingelesene Dateien entfernt.'); }
    else if (el.dataset.tip) { const next = { ...state.profile, ftp: state.ftp, [el.dataset.tip]: D.tip[el.dataset.tip] }; if (next.ftp === null) delete next.ftp; saveProfile(next); } // die Vorbelegung wird so nicht zur eingetragenen FTP
  });
  stage.addEventListener('keydown', (e) => { if (e.target.id !== 'galaxy' || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); galaxy.step(e.key === 'ArrowLeft' ? -1 : 1); if (calm.matches) galaxy.frame(performance.now()); });
  stage.addEventListener('submit', async (e) => {
    if (!e.target.matches('form.profile')) return;
    e.preventDefault(); const form = new FormData(e.target), ftp = Number(form.get('ftp')), maxHr = Number(form.get('maxHr'));
    if (!(Number.isInteger(ftp) && ftp >= 50 && ftp <= 600)) return say('FTP: bitte eine ganze Zahl von 50 bis 600 eingeben.', true);
    if (!(Number.isInteger(maxHr) && maxHr >= 100 && maxHr <= 230)) return say('Maximalpuls: bitte eine ganze Zahl von 100 bis 230 eingeben.', true);
    await saveProfile({ name: String(form.get('name')).trim(), ftp, maxHr }); say('Fahrerprofil gespeichert.');
  });
  let size = ''; if (!embedded) addEventListener('resize', () => { const next = mobile() ? wide() : `${wide()}x${tall()}`; if (next !== size) { size = next; draw(); } });
  calm.addEventListener('change', () => draw());

  async function loadAll() { const [archive, list, profile, picture, records, garmin] = await Promise.all(['tours', 'cycling-files', 'cycling-profile', 'cycling-photo', 'cycling-records', 'garmin'].map(read)); state.records = records ?? null; state.ftp = profile?.ftp ?? null; state.archive = archive ?? null; state.garmin = garmin ?? null; state.files = list ?? []; state.profile = { ...DEFAULTS, ...profile }; state.photo = picture ?? null; }
  document.addEventListener('visibilitychange', async () => { if (document.hidden || document.activeElement?.tagName === 'INPUT') return; const before = JSON.stringify([state.archive?.tours.length, new Date(state.now).getDate()]); await loadAll(); if (JSON.stringify([state.archive?.tours.length, new Date().getDate()]) !== before) { compute(); draw(); } });
  await loadAll(); compute(); showPhoto(); if (!embedded) draw(true); requestAnimationFrame(loop);
  return {
    fill, say,
    // Platzhalter für eine der fünf Rad-Ansichten
    slots(view) { state.view = view; return `${view === 'overview' ? '<div data-rad="hero"></div>' : ''}<div data-rad="pills"></div>${LAYOUT[view]().map(([id, ...at]) => `<div data-rad="${id}" data-at="${at}"></div>`).join('')}`; },
    async reload() { await loadAll(); compute(); showPhoto(); fill(); dispatchEvent(new Event('rider')); },
    profile: () => state.profile,
    tours: () => D.tours,
    // Bestwerte, die heute gelten, mit Namen und Datum
    records: () => [...D.curve.points.map((p) => ({ name: `Beste ${f(p.secs / 60)} min`, text: `${f(p.watts)} W`, at: p.at })), ...D.bests.filter((x) => x.id !== 'week').map((x) => ({ name: BEST[x.id][0], text: BEST[x.id][1](x.value), at: x.at }))],
  };
};
