// Rechenteil: liest Dateien ein und rechnet. Keine Darstellung, kein Speicher, kein Netz.
window.CyclingOS = (() => {
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const sum = (list) => list.reduce((a, b) => a + b, 0), mean = (list) => sum(list) / list.length;
  const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
  const shift = (t, days) => { const d = new Date(t); d.setDate(d.getDate() + days); return d.getTime(); };
  const clean = (t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v !== null && v !== undefined && !Number.isNaN(v)));

  // ---- Einzelne Werte lesen
  function toNumber(value, decimal = '.') {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    let text = String(value ?? '').trim().replace(/[\s\u00a0'’]/g, '').replace(/[a-z%°/²]+$/i, '');
    text = decimal === ',' ? text.replaceAll('.', '').replace(',', '.') : text.replaceAll(',', '');
    return /^-?\d*\.?\d+$/.test(text) ? Number(text) : null;
  }
  // Je Spalte entscheiden: Strava mischt Punkt und Komma in einer Datei.
  function decimalOf(values, fallback) {
    let guess = null;
    for (const v of values) {
      const text = String(v ?? '').trim(), dot = text.lastIndexOf('.'), comma = text.lastIndexOf(',');
      if (dot >= 0 && comma >= 0) return dot > comma ? '.' : ',';
      const at = Math.max(dot, comma);
      if (at >= 0 && !/^\D?\d{3}\D*$/.test(text.slice(at))) guess = text[at];
    }
    return guess ?? fallback;
  }
  // Sekunden, Millisekunden, Minuten, hh:mm:ss, ISO-Dauer oder "1h 2m". Ohne Einheit entscheidet das Tempo.
  function toSeconds(value, km = null, header = '', decimal = '.') {
    const text = String(value ?? '').trim();
    if (!text) return null;
    const words = text.match(/^P?T?(?:(\d+)\s*h(?:rs?|ours?|\b)?)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:([\d.]+)\s*s(?:ec)?)?$/i);
    if (words && (words[1] || words[2] || words[3])) return Number(words[1] ?? 0) * 3600 + Number(words[2] ?? 0) * 60 + Number(words[3] ?? 0);
    const speed = (s) => (km && s ? km / (s / 3600) : null);
    if (/^\d+(:\d+){1,2}([.,]\d+)?$/.test(text)) {
      const parts = text.replace(',', '.').split(':').map(Number);
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      const short = parts[0] * 60 + parts[1];
      return speed(short) > 90 ? short * 60 : short;
    }
    const n = toNumber(text, decimal);
    if (n === null || n < 0) return null;
    if (/\b(ms|milli\w*)\b/.test(header)) return n / 1000;
    if (/\bmin(uten|utes|s)?\b/.test(header)) return n * 60;
    if (n > 2 * 86400 || (speed(n) !== null && speed(n) < 1 && speed(n / 1000) < 90)) return n / 1000;
    return n;
  }
  const MONTHS = ['jan', 'feb', 'mär|mar|mrz', 'apr', 'mai|may', 'jun', 'jul', 'aug', 'sep', 'okt|oct', 'nov', 'dez|dec'].map((m) => new RegExp(`^(${m})`));
  function toDate(value, utc = false) {
    const text = String(value ?? '').trim();
    if (/^\d{12,13}$/.test(text)) return Number(text);
    if (/^\d{9,10}$/.test(text)) return Number(text) * 1000;
    const clock = text.match(/(\d{1,2}):(\d\d)(?::(\d\d))?(?:\.\d+)?\s*([ap]\.?m)?/i);
    const zone = /\dT?.*(Z|[+-]\d\d:?\d\d)$/.test(text) && clock ? text.match(/(Z|[+-]\d\d:?\d\d)$/)[1] : null;
    let y, m, d, part;
    if ((part = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)) || (part = text.match(/^(\d{4})(\d\d)(\d\d)(?!\d)/))) [, y, m, d] = part;
    else if ((part = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/))) [, d, m, y] = part;
    else if ((part = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/))) [, m, d, y] = Number(part[1]) > 12 ? [0, part[2], part[1], part[3]] : part;
    else {
      const words = text.toLowerCase().match(/[a-zä]+|\d+/g) ?? [], name = words.find((w) => MONTHS.some((r) => r.test(w)));
      if (!name) return null;
      m = MONTHS.findIndex((r) => r.test(name)) + 1; y = words.find((w) => /^\d{4}$/.test(w)); d = words.find((w) => /^\d{1,2}$/.test(w));
    }
    y = Number(y); if (y < 100) y += 2000;
    let hour = Number(clock?.[1] ?? 12);
    if (clock?.[4]) hour = (hour % 12) + (/p/i.test(clock[4]) ? 12 : 0);
    const parts = [y, m - 1, Number(d), hour, Number(clock?.[2] ?? 0), Number(clock?.[3] ?? 0)];
    let at = utc || zone ? Date.UTC(...parts) : new Date(...parts).getTime();
    if (zone && zone !== 'Z') { const [, sign, zh, zm] = zone.match(/([+-])(\d\d):?(\d\d)/); at -= (sign === '-' ? -1 : 1) * (Number(zh) * HOUR + Number(zm) * MIN); }
    return Number.isFinite(at) && Number(m) >= 1 && Number(m) <= 12 && d >= 1 && d <= 31 ? at : null;
  }

  // true: Rad, false: anderer Sport, null: keine Angabe
  function isRide(type) {
    const text = String(type ?? '').trim().toLowerCase().replaceAll('_', ' ');
    if (!text) return null;
    if (/^\d+$/.test(text)) return ['200', '201', '203', '204', '299'].includes(text);
    if (/run|lauf|walk|gehen|wander|hik|swim|schwimm|strength|kraft|motor|e[- ]?bik|e[- ]?mtb|e[- ]?mountain|e[- ]?rad|elektro|pedelec|skat|kayak|kanu|ski|row|ruder/.test(text)) return false;
    return /ride|cycl|bik|rad|velo|vélo|gravel|mountain|mtb|zwift|rennrad/.test(text);
  }

  // ---- Tabellen: Spalten am Namen erkennen, Einheit an Name und Plausibilität
  const words = (name) => String(name).replace(/([a-zäöü])([A-ZÄÖÜ])/g, '$1 $2').replace(/[_./]+/g, (m) => (m === '/' ? '/' : ' ')).toLowerCase().replace(/\s+/g, ' ').trim();
  const AVG = /avg|average|durchschn|schnitt|ø|mittel|mittlere|mean/, MAX = /max|beste|best\b|höchst|peak/;
  function columnKind(name) {
    const h = words(name), avg = AVG.test(h), max = MAX.test(h), min = /\bmin\b(?!ut)|minimal/.test(h) && !/\(min\)/.test(h);
    if (/^(activity |sport )?(type|sport)\b|aktivitätst|aktivitätsa|^typ\b|sportart|^sport|type key/.test(h)) return 'type';
    if (/normali[sz]ed|normalisiert|norm power|weighted|gewichtet|\bnp\b/.test(h)) return 'np';
    if (/power|watt|leistung/.test(h)) return avg && max ? null : max ? 'maxWatts' : min || /weight|gewicht|kg|zone|balance|ftp/.test(h) ? null : 'watts';
    if (/heart ?rate|\bhr\b|herz|puls\b|\bhf\b|\bbpm\b/.test(h)) return max ? 'maxHr' : min || /zone|rest|ruhe/.test(h) ? null : 'hr';
    if (/cadence|trittfr|kadenz|\bcad\b/.test(h)) return /run|lauf/.test(h) ? null : max ? 'maxCadence' : min ? null : 'cadence';
    if (/speed|geschwind|tempo\b/.test(h) && !/elevation|höhe|grade|vertical/.test(h)) return max || /beste/.test(h) ? 'maxKmh' : min ? null : 'kmh';
    if (/calorie|kalorie|kcal|energy|energie/.test(h)) return 'kcal';
    if (/temp/.test(h)) return max || min ? null : 'temp';
    if (/elevation gain|ascent|anstieg|aufstieg|höhenmeter|höhenzunahme|höhengewinn|climb|total elevation/.test(h) && !max && !min && !/loss|verlust|abstieg|descent/.test(h)) return 'climb';
    if (/^(total |gesamt)?(dist|strecke|entfernung)/.test(h) && !/grade|adjusted/.test(h)) return 'km';
    if (/moving|bewegung|workout time|trainingszeit|timer/.test(h)) return 'moving';
    if (/elapsed|verstrichen|gesamtzeit|total time/.test(h)) return 'total';
    if (/^(dauer|duration|zeit|time)\b/.test(h) && !/zone/.test(h)) return 'duration';
    if (/date|datum|start|beginn|timestamp|zeitpunkt/.test(h) && !/lat|lon|lng|temp|upload|end/.test(h)) return /time|zeit|uhr/.test(h) && !/date|local|stamp|punkt/.test(h) ? 'clock' : 'date';
    return null;
  }
  const RATES = [1, 3.6, 1.609344];

  function fromTable(headers, rows, source, fallback = '.') {
    const names = headers.map(words), kinds = headers.map(columnKind);
    if (!kinds.includes('date') && !kinds.includes('clock')) throw new Error('Keine Spalte mit Datum gefunden.');
    if (!['km', 'moving', 'total', 'duration'].some((k) => kinds.includes(k))) throw new Error('Keine Spalte mit Distanz oder Dauer gefunden.');
    const strava = names.some((n) => /^(activity id|aktivitäts-id)/.test(n)) && source !== 'JSON';
    const decimals = headers.map((_, i) => decimalOf(rows.map((r) => r[i]), fallback));
    const columns = (kind) => kinds.flatMap((k, i) => (k === kind ? [i] : []));
    const skipped = { type: 0, date: 0 }, tours = [];
    let assumed = 0;
    rows.forEach((row, line) => {
      const read = (kind) => { for (const i of columns(kind)) { const n = toNumber(row[i], decimals[i]); if (n !== null) return n; } return null; };
      const type = columns('type').map((i) => row[i]).find((v) => String(v ?? '').trim()) ?? '', ride = isRide(type);
      if (ride === false) { skipped.type++; return; }
      const [day] = columns('date').map((i) => row[i]).filter(Boolean), [clock] = columns('clock').map((i) => row[i]).filter(Boolean);
      const at = toDate(day === undefined ? clock : clock && !/\d:\d\d|\d{9}/.test(day) ? `${day} ${clock}` : day, strava);
      if (at === null) { skipped.date++; return; }
      const seconds = (kind, km) => { for (const i of columns(kind)) { const s = toSeconds(row[i], km, names[i], decimals[i]); if (s) return s; } return null; };
      const rough = seconds('moving') ?? seconds('duration') ?? seconds('total');
      // Kandidaten für die Distanz: Einheit aus dem Namen, sonst die, die zum Tempo passt.
      const options = columns('km').flatMap((i) => {
        const n = toNumber(row[i], decimals[i]), h = names[i], own = String(row[i] ?? '').match(/[\d\s](km|mi|m)$/i)?.[1].toLowerCase();
        if (!n) return [];
        if (own === 'km' || /\bkm\b|kilomet/.test(h)) return [n];
        if (own === 'mi' || /\bmi\b|mile|meile/.test(h)) return [n * 1.609344];
        if (own === 'm' || /\(m\)|\bm\b|meter/.test(h)) return [n / 1000];
        return n > 1000 ? [n / 1000] : [n, n / 1000];
      });
      const fits = (km) => { const v = rough ? km / (rough / 3600) : 20; return v >= 2 && v <= 90; };
      const km = options.find(fits) ?? options[0] ?? null;
      const duration = seconds('duration', km), total = seconds('total', km) ?? duration, moving = seconds('moving', km) ?? duration ?? total;
      const real = km && moving ? km / (moving / 3600) : null;
      const speed = (kind) => {
        for (const i of columns(kind)) {
          const n = toNumber(row[i], decimals[i]), h = names[i];
          if (n === null) continue;
          if (/km\/h|kph|kmh/.test(h)) return n;
          if (/m\/s|mps/.test(h) || (strava && n)) return n * 3.6;
          if (/mph|mi\/h/.test(h)) return n * 1.609344;
          if (!real) return n;
          if (kind === 'kmh') return n * RATES.reduce((a, b) => (Math.abs(n * b - real) < Math.abs(n * a - real) ? b : a));
          const average = columns('kmh').map((j) => toNumber(row[j], decimals[j])).find(Boolean);
          const rate = average ? RATES.reduce((a, b) => (Math.abs(average * b - real) < Math.abs(average * a - real) ? b : a)) : n < real ? 3.6 : 1;
          return n * rate;
        }
        return null;
      };
      const kmh = real ?? speed('kmh');
      if (ride === null) { if (!(kmh >= 12)) { skipped.type++; return; } assumed++; }
      tours.push(clean({ id: `${source}-${at}-${line}`, at, type: String(type) || 'ohne Typ', source, km, moving, total, kmh, maxKmh: speed('maxKmh'), hr: read('hr') || null, maxHr: read('maxHr') || null,
        watts: read('watts') || null, maxWatts: read('maxWatts') || null, np: read('np') || null, climb: read('climb'), cadence: read('cadence') || null, maxCadence: read('maxCadence') || null, kcal: read('kcal') || null, temp: read('temp') }));
    });
    return { tours, skipped, assumed };
  }

  function parseCsv(text, source = 'CSV') {
    text = text.replace(/^\ufeff/, '');
    const first = text.split(/\r?\n/, 1)[0], count = (c) => first.split(c).length;
    const split = [';', '\t', ','].reduce((a, b) => (count(b) > count(a) ? b : a));
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === split) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    // Polar setzt eine Zusammenfassung vor die Messreihe; Kopfzeile ist die erste mit Datum.
    const head = rows.slice(0, 5).findIndex((r) => r.some((c) => ['date', 'clock'].includes(columnKind(c))));
    if (head < 0) throw new Error('Keine Spalte mit Datum gefunden.');
    return fromTable(rows[head], rows.slice(head + 1).filter((r) => r.some((c) => c.trim())), source, split === ';' ? ',' : '.');
  }

  function parseJson(text, source = 'JSON') {
    let raw;
    try { raw = JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
    const flat = (o, path = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? (Array.isArray(v) ? [] : flat(v, `${path}${k} `)) : [[path + k, v]]));
    const isTour = (o) => { const kinds = flat(o).map(([k]) => columnKind(k)); return ['date', 'clock'].some((k) => kinds.includes(k)) && ['km', 'moving', 'total', 'duration'].some((k) => kinds.includes(k)); };
    const found = [];
    (function visit(node, depth) {
      if (!node || typeof node !== 'object' || depth > 6) return;
      if (!Array.isArray(node) && isTour(node)) { found.push(Object.fromEntries(flat(node))); return; }
      Object.values(node).forEach((v) => visit(v, depth + 1));
    })(raw, 0);
    if (!found.length) throw new Error('Keine Aktivitäten im JSON gefunden.');
    const headers = [...new Set(found.flatMap(Object.keys))];
    return fromTable(headers, found.map((o) => headers.map((k) => o[k] ?? '')), source);
  }

  // ---- Messreihen (GPX, FIT): Punkte { t, km, hr, watts, cadence, alt, temp }
  function fromSeries(points) {
    const out = {}, watts = {}, second = []; let moving = 0, climb = 0, low = null, maxKmh = 0;
    const totals = { hr: [0, 0], watts: [0, 0], cadence: [0, 0], temp: [0, 0] };
    for (let i = 0; i < points.length; i++) {
      const p = points[i], next = points[i + 1];
      if (p.alt != null) { if (low === null || p.alt < low) low = p.alt; else if (p.alt > low + 2) { climb += p.alt - low; low = p.alt; } }
      for (const [key, max] of [['hr', 'maxHr'], ['watts', 'maxWatts'], ['cadence', 'maxCadence']]) if (p[key] != null) out[max] = Math.max(out[max] ?? 0, p[key]);
      if (!next) break;
      const dt = (next.t - p.t) / 1000, dk = p.km != null && next.km != null ? next.km - p.km : null;
      if (!(dt > 0) || dt > 60) continue; // Pause oder Lücke
      if (dk === null || dk / (dt / 3600) > 1.5) moving += dt;
      for (const [key, total] of Object.entries(totals)) if (p[key] != null && !(key === 'cadence' && !p[key])) { total[0] += p[key] * dt; total[1] += dt; }
      if (p.watts != null) { watts[p.watts] = (watts[p.watts] ?? 0) + dt; for (let s = 0; s < Math.round(dt); s++) second.push(p.watts); }
    }
    for (let i = 0, j = 0; i < points.length; i++) { // Tempo über mindestens 5 s, sonst zählen GPS-Sprünge
      while (points[i].t - points[j].t > 5000 && points[i].t - points[j + 1].t >= 5000) j++;
      const dt = (points[i].t - points[j].t) / 3600000; if (dt >= 5 / 3600 && points[i].km != null && points[j].km != null) maxKmh = Math.max(maxKmh, (points[i].km - points[j].km) / dt);
    }
    for (const [key, [total, time]] of Object.entries(totals)) if (time) out[key] = Math.round(total / time);
    if (second.length >= 60) {
      let window = 0, power = 0, best = 0, run = 0;
      second.forEach((w, i) => { window += w - (second[i - 30] ?? 0); power += (window / Math.min(i + 1, 30)) ** 4; run += w - (second[i - 1200] ?? 0); if (i >= 1199) best = Math.max(best, run / 1200); });
      out.np = Math.round((power / second.length) ** 0.25); out.wattSecs = watts; if (best) out.best20 = Math.round(best);
    }
    const withKm = points.filter((p) => p.km != null);
    return clean({ at: points[0].t, km: withKm.length > 1 ? withKm.at(-1).km - withKm[0].km : null, moving: Math.round(moving), total: Math.round((points.at(-1).t - points[0].t) / 1000), climb: low === null ? null : Math.round(climb), maxKmh: maxKmh || null, ...out });
  }
  const finish = (t) => clean({ ...t, kmh: t.km && t.moving ? t.km / (t.moving / 3600) : t.kmh });

  function parseGpx(text, source = 'GPX') {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Die GPX-Datei ist beschädigt.');
    const all = (node, name) => [...node.getElementsByTagNameNS('*', name)], one = (node, name) => { const v = all(node, name)[0]?.textContent.trim(); return v ? Number(v) : null; };
    const skipped = { type: 0, date: 0 }, tours = []; let assumed = 0;
    for (const track of all(doc, 'trk')) {
      let km = 0, last = null;
      const points = all(track, 'trkpt').flatMap((p) => {
        const t = Date.parse(all(p, 'time')[0]?.textContent), lat = Number(p.getAttribute('lat')) * Math.PI / 180, lon = Number(p.getAttribute('lon')) * Math.PI / 180;
        if (!Number.isFinite(t)) return [];
        if (last) km += 12742 * Math.asin(Math.min(1, Math.sqrt(Math.sin((lat - last[0]) / 2) ** 2 + Math.cos(lat) * Math.cos(last[0]) * Math.sin((lon - last[1]) / 2) ** 2)));
        last = [lat, lon];
        return [{ t, km, alt: one(p, 'ele'), hr: one(p, 'hr'), cadence: one(p, 'cad'), watts: one(p, 'power') ?? one(p, 'PowerInWatts'), temp: one(p, 'atemp') }];
      });
      if (points.length < 2) { skipped.date++; continue; }
      const type = [...track.children].find((c) => c.localName === 'type')?.textContent ?? '', ride = isRide(type), t = finish(fromSeries(points));
      if (ride === false || (ride === null && !(t.kmh >= 12))) { skipped.type++; continue; }
      if (ride === null) assumed++;
      tours.push({ id: `${source}-${t.at}`, type: type || 'ohne Typ', source, ...t });
    }
    if (!tours.length && !skipped.type) throw new Error('Die GPX-Datei enthält keine Aufzeichnung mit Zeitstempeln.');
    return { tours, skipped, assumed };
  }

  const FIT_EPOCH = 631065600000;
  // Liest die gewünschten Nachrichten. stop(Nummer, Nachricht) beendet das Lesen vorzeitig.
  function fitMessages(buffer, wanted, stop = () => false) {
    const view = new DataView(buffer), broken = () => new Error('Die FIT-Datei ist beschädigt oder unvollständig.');
    if (buffer.byteLength < 14 || view.getUint32(8) !== 0x2e464954) throw new Error('Das ist keine FIT-Datei.');
    const end = view.getUint8(0) + view.getUint32(4, true);
    if (end > buffer.byteLength) throw broken();
    // Grundtyp: [Bytes, Leser, ungültiger Wert]
    const TYPES = { 0: [1, 'getUint8', 255], 1: [1, 'getInt8', 127], 2: [1, 'getUint8', 255], 3: [2, 'getInt16', 32767], 4: [2, 'getUint16', 65535], 5: [4, 'getInt32', 2147483647], 6: [4, 'getUint32', 4294967295], 10: [1, 'getUint8', 0], 11: [2, 'getUint16', 0], 12: [4, 'getUint32', 0], 13: [1, 'getUint8', 255] };
    const definitions = {}, found = []; let at = view.getUint8(0), clock = 0;
    try {
      while (at < end) {
        const head = view.getUint8(at++);
        if (!(head & 0x80) && head & 0x40) {
          const little = view.getUint8(at + 1) === 0, global = view.getUint16(at + 2, little), n = view.getUint8(at + 4); at += 5;
          const fields = (count) => Array.from({ length: count }, () => { const f = [view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2)]; at += 3; return f; });
          const own = fields(n), extra = head & 0x20 ? fields(view.getUint8(at++)) : [];
          definitions[head & 15] = { little, global, own, skip: sum(extra.map((f) => f[1])) };
          continue;
        }
        const def = definitions[head & 0x80 ? (head >> 5) & 3 : head & 15], message = {};
        if (!def) throw broken();
        for (const [id, size, base] of def.own) {
          const type = TYPES[base & 31];
          if (type && size && size % type[0] === 0) { const v = view[type[1]](at, def.little); if (v !== type[2]) message[id] = v; } // von Listen zählt der erste Wert
          at += size;
        }
        at += def.skip;
        if (at > end) throw broken();
        if (head & 0x80) { const offset = head & 31; clock += (offset - (clock & 31) + 32) & 31; message[253] = clock; } else if (message[253]) clock = message[253];
        if (!wanted.includes(def.global)) continue;
        message.global = def.global; found.push(message);
        if (stop(def.global, message)) break;
      }
    } catch { throw broken(); }
    return found;
  }
  function parseFit(buffer, source = 'FIT') {
    const all = fitMessages(buffer, [18, 20]), sessions = all.filter((m) => m.global === 18), records = all.filter((m) => m.global === 20 && m[253]);
    const time = (v) => v * 1000 + FIT_EPOCH, scale = (v, by) => (v === undefined ? null : v / by);
    if (!sessions.length && records.length) sessions.push({ 2: records[0][253], 253: records.at(-1)[253] });
    if (!sessions.length) throw new Error('Die FIT-Datei enthält keine Aktivität.');
    const skipped = { type: 0, date: 0 }, tours = []; let assumed = 0;
    for (const s of sessions) {
      const from = s[2] ?? 0, to = Math.max(s[253] ?? 0, from + (s[7] ?? 0) / 1000);
      const points = records.filter((r) => r[253] >= from && r[253] <= to).map((r) => ({ t: time(r[253]), km: scale(r[5], 100000), hr: r[3], watts: r[7], cadence: r[4], temp: r[13], alt: r[78] !== undefined ? r[78] / 5 - 500 : r[2] !== undefined ? r[2] / 5 - 500 : null }));
      const series = points.length > 1 ? fromSeries(points) : {};
      const ride = s[5] === undefined || s[5] === 0 ? null : s[5] === 2 && ![28, 47].includes(s[6]);
      if (ride === false) { skipped.type++; continue; }
      const t = finish({ ...series, ...clean({ at: s[2] ? time(s[2]) : null, km: scale(s[9], 100000), moving: scale(s[59] ?? s[8], 1000), total: scale(s[7], 1000), kmh: scale(s[124] ?? s[14], 1000 / 3.6), maxKmh: scale(s[125] ?? s[15], 1000 / 3.6),
        hr: s[16], maxHr: s[17], cadence: s[18], maxCadence: s[19], watts: s[20], maxWatts: s[21], np: s[34], climb: s[22], kcal: s[11], temp: s[57] }) });
      if (ride === null) { if (!(t.kmh >= 12)) { skipped.type++; continue; } assumed++; }
      if (!t.at) { skipped.date++; continue; }
      tours.push({ id: `${source}-${t.at}`, type: { 6: 'Indoor', 8: 'Mountainbike', 46: 'Gravel', 7: 'Rennrad' }[s[6]] ?? (ride ? 'Radfahren' : 'ohne Typ'), source, ...t });
    }
    return { tours, skipped, assumed };
  }

  // ---- Datenqualität
  const filled = (t) => Object.keys(t).length;
  function same(a, b) {
    const close = (x, y, part, least) => x == null || y == null || Math.abs(x - y) <= Math.max(least, part * Math.max(x, y));
    const gap = Math.abs(a.at - b.at), ta = a.moving ?? a.total, tb = b.moving ?? b.total;
    if (gap < 5 * MIN) return close(ta, tb, 0.1, 90) && close(a.km, b.km, 0.05, 0.3);
    // Andere Quelle, andere Zeitzone: nur bei fast identischer Dauer und Distanz.
    return a.source !== b.source && gap <= 14 * HOUR && Math.abs(gap - Math.round(gap / HOUR) * HOUR) < 2 * MIN && a.km != null && b.km != null && ta && tb && close(ta, tb, 0.01, 5) && close(a.km, b.km, 0.01, 0.05);
  }
  function dedupe(list) {
    const tours = []; let removed = 0;
    for (const t of [...list].sort((a, b) => a.at - b.at)) {
      let twin = -1;
      for (let i = tours.length - 1; i >= 0 && t.at - tours[i].at <= 14 * HOUR; i--) if (same(tours[i], t)) { twin = i; break; }
      if (twin < 0) { tours.push(t); continue; }
      const [rich, poor] = filled(t) > filled(tours[twin]) ? [t, tours[twin]] : [tours[twin], t];
      tours[twin] = { ...poor, ...rich }; removed++;
    }
    return { tours, removed };
  }
  const LIMITS = { watts: [1, 600], np: [1, 700], maxWatts: [1, 2500], hr: [40, 230], maxHr: [40, 240], cadence: [1, 180], maxCadence: [1, 250], climb: [0, 10000], maxKmh: [1, 130], kcal: [1, 20000], temp: [-40, 60] };
  const LABELS = { watts: 'Leistung', np: 'Normalized Power', maxWatts: 'Maximalleistung', hr: 'Durchschnittspuls', maxHr: 'Maximalpuls', cadence: 'Trittfrequenz', maxCadence: 'Maximale Trittfrequenz', climb: 'Höhenmeter', maxKmh: 'Höchstgeschwindigkeit', kcal: 'Kalorien', temp: 'Temperatur' };
  function check(list, now) {
    const issues = {}, note = (label) => { issues[label] = (issues[label] ?? 0) + 1; };
    const tours = list.flatMap((raw) => {
      const t = { ...raw }, time = t.moving ?? t.total;
      if (!(t.at > Date.UTC(2000, 0) && t.at <= now + HOUR)) { note('Datum unmöglich, Tour ausgelassen'); return []; }
      if (!(time >= 60 && time <= 2 * 86400)) { note('Dauer fehlt oder unmöglich, Tour ausgelassen'); return []; }
      if (t.kmh != null && !(t.kmh >= 2 && t.kmh <= 80)) { note('Tempo unmöglich, Tour ausgelassen'); return []; }
      for (const [key, [min, max]] of Object.entries(LIMITS)) if (t[key] != null && !(t[key] >= min && t[key] <= max)) { delete t[key]; note(`${LABELS[key]} unplausibel, Wert ausgelassen`); }
      for (const [avg, max] of [['hr', 'maxHr'], ['watts', 'maxWatts'], ['cadence', 'maxCadence'], ['kmh', 'maxKmh']]) if (t[avg] > t[max] * 1.02) { delete t[max]; note(`${LABELS[max]} unter dem Schnitt, Wert ausgelassen`); }
      if (t.np < t.watts * 0.9) { delete t.np; note('Normalized Power unter dem Schnitt, Wert ausgelassen'); }
      return [t];
    });
    return { tours, issues };
  }

  // ---- Auswertungen
  const seconds = (t) => t.moving ?? t.total;
  function load(t, { ftp }) {
    const hours = seconds(t) / 3600;
    if (t.np) return { value: hours * (t.np / ftp) ** 2 * 100, kind: 'np' };
    if (t.watts) return { value: hours * (t.watts / ftp) ** 2 * 100, kind: 'watts' };
    if (t.hr) return { value: hours * 60 * t.hr / 150, kind: 'hr' };
    return { value: hours * 60, kind: 'time' };
  }
  // Locker und intensiv nur nach Leistung (Anteil der FTP) oder Puls (Anteil des Maximalpulses).
  function effort(t, { ftp, maxHr }) {
    const watts = t.np ?? t.watts;
    if (watts) return watts <= ftp * 0.75 ? 'easy' : watts > ftp * 0.9 ? 'hard' : 'normal';
    if (t.hr) return t.hr <= maxHr * 0.75 ? 'easy' : t.hr > maxHr * 0.85 ? 'hard' : 'normal';
    return null;
  }
  const KEEP = { fitness: 1 - Math.exp(-1 / 42), fatigue: 1 - Math.exp(-1 / 7) };
  function course(tours, profile, now) {
    if (!tours.length) return [];
    const loads = {}; for (const t of tours) { const day = midnight(t.at); loads[day] = (loads[day] ?? 0) + load(t, profile).value; }
    const list = []; let fitness = 0, fatigue = 0;
    for (let day = midnight(Math.min(...tours.map((t) => t.at))); day <= now; day = midnight(shift(day, 1))) {
      const value = loads[day] ?? 0;
      fitness += (value - fitness) * KEEP.fitness; fatigue += (value - fatigue) * KEEP.fatigue;
      list.push({ day, load: value, fitness, fatigue, form: fitness - fatigue });
    }
    return list;
  }
  const formScore = (form) => Math.max(0, Math.min(100, (form + 30) / 40 * 100));

  // Puls in Abhängigkeit von der Leistung; auffällig ist mehr als eine Standardabweichung über der Linie.
  function pulse(tours, now) {
    const pairs = tours.filter((t) => t.hr && t.watts);
    if (pairs.length < 10) return null;
    const mx = mean(pairs.map((t) => t.watts)), my = mean(pairs.map((t) => t.hr)), sxx = sum(pairs.map((t) => (t.watts - mx) ** 2));
    if (!sxx) return null;
    const slope = sum(pairs.map((t) => (t.watts - mx) * (t.hr - my))) / sxx, base = my - slope * mx;
    const rest = new Map(pairs.map((t) => [t.id, t.hr - (base + slope * t.watts)])), sd = Math.sqrt(mean([...rest.values()].map((r) => r * r)));
    const high = new Set(pairs.filter((t) => rest.get(t.id) > sd && sd > 0.01).map((t) => t.id));
    const top = pairs.filter((t) => high.has(t.id) && t.at > now - 30 * DAY).sort((a, b) => rest.get(b.id) - rest.get(a.id))[0] ?? null;
    return { slope, base, sd, high, top, rest, count: pairs.length };
  }
  const riegel = (time, km, target = 20) => time * (target / km) ** 1.06;
  function ghost(tours, now) {
    const year = (t) => { const d = new Date(t); d.setFullYear(d.getFullYear() - 1); return d.getTime(); };
    const back = new Date(now); back.setMonth(back.getMonth() - 13);
    if (!tours.length || Math.min(...tours.map((t) => t.at)) > back) return { reason: 'Dafür müssen deine Daten mindestens 13 Monate zurückreichen.' };
    const best = (to) => tours.filter((t) => t.at > shift(to, -56) && t.at <= to && t.km >= 15 && t.kmh && t.moving).sort((a, b) => b.kmh - a.kmh).slice(0, 3);
    const current = best(now), former = best(year(now));
    if (current.length < 3 || former.length < 3) return { reason: `Dafür braucht es je Zeitraum drei Touren ab 15 km. Letzte 8 Wochen: ${current.length}, vor einem Jahr: ${former.length}.` };
    const estimate = (list) => mean(list.map((t) => riegel(t.moving, t.km)));
    const a = estimate(current), b = estimate(former);
    return { now: a, before: b, diff: a - b, percent: (b - a) / b * 100 };
  }
  const ZONES = [['Regeneration', 55], ['Grundlagenausdauer', 75], ['Tempo', 90], ['Schwelle', 105], ['VO2max', 120], ['Anaerob', 150], ['Neuromuskulär', Infinity]];
  function zones(tours, { ftp }) {
    const usable = tours.filter((t) => t.wattSecs), list = ZONES.map(() => 0);
    for (const t of usable) for (const [watts, time] of Object.entries(t.wattSecs)) list[ZONES.findIndex(([, limit]) => watts / ftp * 100 <= limit)] += time;
    const total = sum(list);
    if (total < 3600) return { reason: tours.some((t) => t.watts) ? 'Für Zeit in Zonen braucht es Watt im Sekundentakt. Deine Daten enthalten nur Durchschnittswerte.' : 'Deine Touren enthalten keine Leistungswerte. Dafür brauchst du einen Leistungsmesser.' };
    return { seconds: list, total, count: usable.length };
  }
  // ---- Leistungswerte und Bestwerte. ftp ist null, solange keine eingetragen ist.
  const LONG = 20 * 60; // kürzere Touren ergeben keine vergleichbare Durchschnittsleistung
  const powerOf = (t, ftp) => ({ intensity: ftp && t.np ? t.np / ftp : null, even: t.np && t.watts ? t.np / t.watts : null, kj: t.watts ? t.watts * seconds(t) / 1000 : null, beat: t.hr && t.watts ? (t.np ?? t.watts) / t.hr : null });
  // Mittel nach Fahrzeit gewichtet; Touren ohne den Wert zählen nicht mit.
  function weighted(list, get) { const own = list.filter((t) => get(t) != null); return own.length ? sum(own.map((t) => get(t) * seconds(t))) / sum(own.map(seconds)) : null; }
  function power(tours, ftp, now) {
    const all = tours.filter((t) => t.watts);
    if (!all.length) return null;
    const of = (list) => ({ count: list.length, watts: weighted(list, (t) => t.watts), np: weighted(list, (t) => t.np), intensity: weighted(list, (t) => powerOf(t, ftp).intensity), even: weighted(list, (t) => powerOf(t, ftp).even),
      beat: weighted(list, (t) => powerOf(t, ftp).beat), kj: list.length ? sum(list.map((t) => powerOf(t, ftp).kj)) : null });
    const between = (from, to) => all.filter((t) => t.at > shift(now, -from) && t.at <= shift(now, -to)), recent = of(between(90, 0)), before = of(between(180, 90));
    const enough = recent.count >= 3 && before.count >= 3;
    const change = Object.fromEntries(['watts', 'np', 'intensity', 'even', 'beat', 'kj'].map((k) => [k, enough && recent[k] !== null && before[k] ? 100 * (recent[k] / before[k] - 1) : null]));
    const months = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now), from = new Date(d.getFullYear(), d.getMonth() - i, 1).getTime(), to = new Date(d.getFullYear(), d.getMonth() - i + 1, 1).getTime(), own = all.filter((t) => t.at >= from && t.at < to && t.hr);
      months.push({ at: from, value: weighted(own, (t) => powerOf(t, ftp).beat), count: own.length });
    }
    return { now: recent, before, change, months, list: [...all].sort((a, b) => b.at - a.at) };
  }
  // Bestleistungen über feste Zeiten. Coros nennt sie; aus Dateien kennt die App nur die besten 20 Minuten.
  function curve(tours, records) {
    const points = [...(records?.power ?? [])], file = tours.reduce((top, t) => (t.best20 > (top?.best20 ?? 0) ? t : top), null), known = points.findIndex((p) => p.secs === 1200);
    if (file && !(known >= 0 && points[known].watts >= file.best20)) { if (known >= 0) points.splice(known, 1); points.push({ secs: 1200, watts: Math.round(file.best20), at: file.at }); }
    points.sort((a, b) => a.secs - b.secs);
    const twenty = points.find((p) => p.secs === 1200);
    return { points, ftp: twenty ? { watts: Math.round(twenty.watts * 0.95), at: twenty.at } : null };
  }
  // Watt pro Kilo mit dem Gewicht vom Tag. Vor dem ersten Eintrag gilt der älteste bekannte Wert, dann ist es nur ungefähr.
  function perKilo(watts, at, weights) {
    if (!weights?.length) return null;
    const known = weights.filter((w) => new Date(`${w.day}T00:00`).getTime() <= at).at(-1), { kg } = known ?? weights[0];
    return { value: watts / kg, kg, approx: !known };
  }
  function bests(tours, ftp, records, now) {
    const list = [], top = (id, own, get) => { const best = own.reduce((a, t) => (get(t) > (a ? get(a) : 0) ? t : a), null); if (best) list.push({ id, value: get(best), at: best.at, tour: best }); };
    const watts = tours.filter((t) => t.watts), long = watts.filter((t) => seconds(t) >= LONG);
    top('watts', long, (t) => t.watts); top('np', long, (t) => t.np ?? 0); top('kj', watts, (t) => powerOf(t, ftp).kj); if (ftp) top('load', watts, (t) => load(t, { ftp }).value);
    for (const x of records?.fast ?? []) list.push({ id: `fast${x.km}`, value: x.secs, at: x.at });
    for (const [id, get] of [['long', (t) => t.km ?? 0], ['climb', (t) => t.climb ?? 0]]) {
      top(id, tours, get);
      const own = list.find((x) => x.id === id), known = records?.[id];
      if (known && known.value > (own?.value ?? 0) + 0.05) { if (own) list.splice(list.indexOf(own), 1); list.push({ id, ...known }); }
    }
    const weeks = new Map(); for (const t of tours) if (t.km) { const d = new Date(midnight(t.at)); d.setDate(d.getDate() - (d.getDay() + 6) % 7); weeks.set(d.getTime(), (weeks.get(d.getTime()) ?? 0) + t.km); }
    const week = [...weeks].reduce((a, b) => (b[1] > (a?.[1] ?? 0) ? b : a), null); if (week) list.push({ id: 'week', value: week[1], at: week[0] });
    return list.map((x) => ({ ...x, fresh: x.at > shift(now, -30) }));
  }

  // Höhere Werte aus Touren werden nur vorgeschlagen, nie übernommen.
  function suggest(tours, profile, now) {
    const recent = tours.filter((t) => t.at > now - 90 * DAY), best = Math.max(0, ...recent.map((t) => t.best20 ?? 0)), ftp = Math.round(best * 0.95);
    const beat = Math.max(0, ...tours.filter((t) => t.at > now - 365 * DAY).map((t) => t.maxHr ?? 0));
    return { ftp: ftp > profile.ftp ? ftp : null, maxHr: beat > profile.maxHr ? beat : null };
  }

  // ---- Beispieldaten mit festem Startwert
  function demoTours(now) {
    let seed = 20260117;
    const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const wide = () => (random() + random() + random() - 1.5) / 1.5, tours = [];
    let fresh = false; // eine auffällige Tour in den letzten Wochen, damit der Hinweis sichtbar ist
    for (let day = 425; day >= 0; day--) {
      const date = new Date(shift(midnight(now), -day)), week = date.getDay(), season = 0.88 + 0.12 * Math.sin((date.getMonth() - 2) / 12 * 2 * Math.PI);
      const chance = { 0: 0.92, 2: 0.85, 4: 0.8, 5: 0.2, 6: 0.7 }[week] ?? 0.15;
      const rest = Math.floor(day / 7) % 4 === 3, draw = random(), pick = random(), a = wide(), b = wide(), c = wide(), d = wide(), odd = random();
      if (draw > chance * season * (rest ? 0.6 : 1)) continue;
      const kind = week === 0 ? 'long' : pick < 0.3 ? 'hard' : pick < 0.65 ? 'easy' : 'tempo', progress = 1 - day / 425;
      const hot = odd < 0.11 || (!fresh && day <= 16); if (day <= 16) fresh = true;
      const km = Math.round(({ long: 68, hard: 32, easy: 26, tempo: 38 }[kind] + a * 14) * 10) / 10;
      const watts = Math.round({ long: 168, hard: 212, easy: 138, tempo: 188 }[kind] + b * 16 + progress * 16), np = Math.round(watts * (1.06 + 0.05 * Math.abs(c)));
      const kmh = 27.5 + (watts - 170) * 0.055 + c * 2.2 + progress * 1.4, moving = Math.round(km / kmh * 3600);
      const hr = Math.round(74 + watts * 0.4 + d * 5 - progress * 5 + (hot ? 14 : 0)), wattSecs = {};
      for (let i = 0; i < 24; i++) { const w = Math.max(0, Math.round(watts + (i - 11.5) * (kind === 'hard' ? 17 : 10))), share = Math.exp(-(((i - 11.5) / 5.5) ** 2)); wattSecs[w] = Math.round((wattSecs[w] ?? 0) + share * moving / 9.72); }
      date.setHours(week === 0 || week === 6 ? 9 + Math.floor(random() * 5) : [7, 12, 18, 18][Math.floor(random() * 4)], Math.floor(random() * 60));
      if (date.getTime() > now) continue;
      tours.push({ id: `demo-${day}`, at: date.getTime(), type: 'Rennrad', source: 'Beispiel', km, moving, total: Math.round(moving * 1.08), kmh, maxKmh: kmh * 1.75, hr, maxHr: Math.min(183, hr + 24), watts, maxWatts: Math.round(watts * 3.1), np, climb: Math.round(km * (7 + a * 4)), cadence: Math.round(85 + b * 5), maxCadence: 112, kcal: Math.round(watts * moving / 1000), wattSecs });
    }
    return tours;
  }
  const demoRecords = (now) => ({ power: [[60, 520, 40], [300, 335, 75], [600, 300, 20], [1200, 270, 51], [1800, 256, 51], [3600, 238, 96]].map(([secs, watts, days]) => ({ secs, watts, at: shift(now, -days) })), fast: [{ km: 20, secs: 2050, at: shift(now, -12) }, { km: 50, secs: 5700, at: shift(now, -82) }] });

  return { powerOf, power, curve, perKilo, bests, demoRecords, DAY, HOUR, sum, mean, midnight, shift, toNumber, toSeconds, toDate, isRide, parseCsv, parseJson, parseGpx, fitMessages, parseFit, dedupe, check, seconds, load, effort, course, formScore, pulse, riegel, ghost, ZONES, zones, suggest, demoTours };
})();
