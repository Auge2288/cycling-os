const HOUR = 3600000, DAY = 24 * HOUR;
const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

// rangeAt(t) liefert { percent, low, high }; gezeigt werden 7 Tage zurück und 3 Tage Prognose. Die Fläche ist die Spanne der Schätzung.
export function recoveryChart(container, rangeAt, now) {
  const W = 326, H = 132, left = 26, bottom = 112, top = 8;
  const start = now - 7 * DAY, end = now + 3 * DAY;
  const x = (t) => left + ((t - start) / (end - start)) * (W - left);
  const y = (p) => bottom - (p / 100) * (bottom - top);
  const times = (from, to) => { const list = []; for (let t = from; t < to; t += 2 * HOUR) list.push(t); return [...list, to]; };
  const path = (list, key) => list.map((t) => `${x(t).toFixed(1)} ${y(rangeAt(t)[key]).toFixed(1)}`).join('L');
  const line = (from, to) => `M${path(times(from, to), 'percent')}`, all = times(start, end);
  const zone = (cls, from, to) => `<rect class="zone ${cls}" x="${left}" y="${y(to)}" width="${W - left}" height="${y(from) - y(to)}"/>`;
  const noon = new Date(start); noon.setHours(12, 0, 0, 0);
  const days = [];
  for (const d = new Date(noon); d <= end; d.setDate(d.getDate() + 1)) {
    if (x(d) < left + 8 || x(d) > W - 8) continue;
    days.push(`<text class="tick" x="${x(d)}" y="128" text-anchor="middle">${weekday.format(d).replace('.', '')}</text>`);
  }
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Geschätzte Erholung der letzten 7 Tage und Prognose für 3 Tage">
    ${zone('green', 75, 100)}${zone('yellow', 50, 75)}${zone('red', 0, 50)}
    ${[100, 75, 50, 0].map((p) => `<text class="tick" x="${left - 5}" y="${y(p) + 4}" text-anchor="end">${p}</text>`).join('')}
    <path class="spread" d="M${path(all, 'high')}L${path([...all].reverse(), 'low')}Z"/>
    <path class="line" d="${line(start, now)}"/><path class="line forecast" d="${line(now, end)}"/>
    <path class="now" d="M${x(now)} ${top}V${bottom}"/><path class="mark"/><circle class="dot" r="5"/>
    ${days.join('')}</svg>`;
  const dot = container.querySelector('.dot'), mark = container.querySelector('.mark');
  const show = (t) => { dot.setAttribute('cx', x(t)); dot.setAttribute('cy', y(rangeAt(t).percent)); mark.setAttribute('d', `M${x(t)} ${top}V${bottom}`); };
  show(now);
  return show;
}

// Wert auf einer Skala mit persönlichem Normalbereich (Mittel ± 1 Standardabweichung).
export function rangeBar(container, value, { mean, sd }) {
  const W = 150, x = (v) => W / 2 + Math.max(-3, Math.min(3, (v - mean) / sd)) * (W / 2 - 6) / 3;
  container.innerHTML = `<svg viewBox="0 0 ${W} 14" aria-hidden="true"><rect class="track" y="4" width="${W}" height="6" rx="3"/>
    <rect class="band" x="${x(mean - sd)}" y="4" width="${x(mean + sd) - x(mean - sd)}" height="6" rx="3"/><circle class="dot" cx="${x(value)}" cy="7" r="5"/></svg>`;
}

const shortDay = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric' });

// Zeitverlauf mit antippbaren Punkten. band: { mean, sd } für den Normalbereich.
// steps: Zwischen zwei Punkten gilt der alte Wert weiter, deshalb Stufen statt einer schrägen Linie.
export function lineChart(container, points, { label, band, steps = false, height = 150, digits = 0, onSelect }) {
  const W = 326, H = height, left = 32, right = W - 8, top = 12, bottom = H - 24;
  const values = points.map((p) => p.value);
  if (band) values.push(band.mean - band.sd, band.mean + band.sd);
  let min = Math.min(...values), max = Math.max(...values);
  const margin = Math.max((max - min) * 0.15, 1);
  min = Math.max(0, min - margin); max += margin;
  const first = points[0].at, last = points.at(-1).at;
  const x = (t) => (last === first ? (left + right) / 2 : left + 6 + ((t - first) / (last - first)) * (right - left - 6));
  const y = (v) => bottom - ((v - min) / (max - min)) * (bottom - top);
  const ticks = [0, 1, 2].map((i) => min + ((max - min) * i) / 2);
  const dates = last === first ? [points[0]] : [points[0], points.at(-1)];
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
    ${band ? `<rect class="normal" x="${left}" y="${y(band.mean + band.sd)}" width="${W - left}" height="${y(band.mean - band.sd) - y(band.mean + band.sd)}"/>` : ''}
    ${ticks.map((v) => `<path class="grid" d="M${left} ${y(v)}H${W}"/><text class="tick" x="${left - 5}" y="${y(v) + 4}" text-anchor="end">${v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })}</text>`).join('')}
    <path class="line" d="M${points.map((p, i) => `${steps && i ? `${x(p.at).toFixed(1)} ${y(points[i - 1].value).toFixed(1)}L` : ''}${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)}`).join('L')}"/>
    ${points.map((p) => `<circle class="point" cx="${x(p.at)}" cy="${y(p.value)}" r="2.5"/>`).join('')}
    <circle class="dot" r="5"/>
    ${dates.map((p, i) => `<text class="tick" x="${dates.length === 1 ? x(p.at) : i ? W : left}" y="${H - 5}" text-anchor="${dates.length === 1 ? 'middle' : i ? 'end' : 'start'}">${shortDay.format(p.at)}</text>`).join('')}</svg>`;
  const svg = container.firstChild, dot = svg.querySelector('.dot');
  const select = (point) => { dot.setAttribute('cx', x(point.at)); dot.setAttribute('cy', y(point.value)); onSelect(point); };
  const pick = (e) => {
    const box = svg.getBoundingClientRect(), px = ((e.clientX - box.left) / box.width) * W;
    select(points.reduce((a, b) => (Math.abs(x(b.at) - px) < Math.abs(x(a.at) - px) ? b : a)));
  };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', (e) => { if (e.buttons) pick(e); });
  select(points.at(-1));
}

// Halbkreis von 0 bis 100. value null zeichnet nur die leere Skala.
export function gauge(container, value, { tone = '', label }) {
  const r = 78, at = (p) => { const a = Math.PI * (1 - p / 100); return `${(90 + r * Math.cos(a)).toFixed(1)} ${(90 - r * Math.sin(a)).toFixed(1)}`; };
  const arc = (p) => `M${at(0)}A${r} ${r} 0 0 1 ${at(p)}`;
  container.innerHTML = `<svg viewBox="0 0 180 96" role="img" aria-label="${label}"><path class="gauge-back" d="${arc(100)}"/>${value === null ? '' : `<path class="gauge ${tone}" d="${arc(Math.max(1, value))}"/>`}
    <text class="gauge-value" x="90" y="84" text-anchor="middle">${value === null ? '–' : Math.round(value)}</text></svg>`;
}

// Wert mit empfohlenem Bereich auf einer gemeinsamen Skala.
export function targetBar(container, value, [low, high], { label }) {
  const W = 326, max = Math.max(value, high) * 1.15 || 1, x = (v) => (v / max) * W, over = value > high;
  container.innerHTML = `<svg viewBox="0 0 ${W} 38" role="img" aria-label="${label}"><rect class="bar-back" y="6" width="${W}" height="14" rx="7"/><rect class="target" x="${x(low)}" y="2" width="${x(high) - x(low)}" height="22" rx="5"/>
    <rect class="${over ? 'bar-over' : 'bar-strength'}" y="6" width="${Math.max(6, x(value))}" height="14" rx="7"/><text class="tick" x="${x(low)}" y="37" text-anchor="middle">${low}</text><text class="tick" x="${x(high)}" y="37" text-anchor="middle">${high}</text></svg>`;
}

// Säulen je Kalenderwoche, antippbar. items: [{ start, value, current }], band: üblicher Bereich [niedrig, hoch] oder null.
export function weekColumns(container, items, { label, band, wide, onSelect }) {
  const W = wide ? 820 : 326, H = wide ? 255 : 170, left = 34, top = 10, bottom = H - 24, step = (W - left) / items.length;
  const max = Math.max(1, ...items.map((i) => i.value ?? 0), band?.[1] ?? 0) * 1.08, y = (v) => bottom - (v / max) * (bottom - top);
  const ticks = [0, max / 2, max];
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${label}">
    ${band ? `<rect class="normal" x="${left}" y="${y(band[1])}" width="${W - left}" height="${y(band[0]) - y(band[1])}"/>` : ''}
    ${ticks.map((v) => `<path class="grid" d="M${left} ${y(v)}H${W}"/><text class="tick" x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`).join('')}
    ${items.map((it, i) => { const cx = left + step * (i + 0.5), v = it.value ?? 0, w = Math.min(44, step * 0.62); return `<g class="column ${it.current ? 'current' : ''}" role="button" tabindex="0" data-i="${i}" aria-label="Woche ab ${shortDay.format(it.start)}: ${it.value === null ? 'kein Vergleich' : Math.round(v)}">
      <rect class="hit" x="${left + step * i}" y="0" width="${step}" height="${H}"/><rect class="bar" x="${cx - w / 2}" y="${y(v)}" width="${w}" height="${Math.max(0, bottom - y(v))}" rx="4"/>
      ${wide || i % 3 === (items.length - 1) % 3 ? `<text class="tick" x="${cx}" y="${H - 6}" text-anchor="middle">${shortDay.format(it.start)}</text>` : ''}</g>`; }).join('')}</svg>`;
  const groups = [...container.querySelectorAll('.column')];
  const select = (i) => { groups.forEach((g, k) => g.classList.toggle('on', k === i)); onSelect(items[i], i); };
  groups.forEach((g, i) => { g.addEventListener('click', () => select(i)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); } }); });
  select(items.length - 1);
}
