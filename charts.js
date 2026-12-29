const HOUR = 3600000, DAY = 24 * HOUR;
const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

// recoveryAt(t) liefert Prozent; gezeigt werden 7 Tage zurück und 3 Tage Prognose.
export function recoveryChart(container, recoveryAt, now) {
  const W = 326, H = 132, left = 26, bottom = 112, top = 8;
  const start = now - 7 * DAY, end = now + 3 * DAY;
  const x = (t) => left + ((t - start) / (end - start)) * (W - left);
  const y = (p) => bottom - (p / 100) * (bottom - top);
  const line = (from, to) => {
    const points = [];
    for (let t = from; t < to; t += HOUR) points.push(t);
    points.push(to);
    return 'M' + points.map((t) => `${x(t).toFixed(1)} ${y(recoveryAt(t)).toFixed(1)}`).join('L');
  };
  const zone = (cls, from, to) => `<rect class="zone ${cls}" x="${left}" y="${y(to)}" width="${W - left}" height="${y(from) - y(to)}"/>`;
  const noon = new Date(start); noon.setHours(12, 0, 0, 0);
  const days = [];
  for (const d = new Date(noon); d <= end; d.setDate(d.getDate() + 1)) {
    if (x(d) < left + 8 || x(d) > W - 8) continue;
    days.push(`<text class="tick" x="${x(d)}" y="128" text-anchor="middle">${weekday.format(d).replace('.', '')}</text>`);
  }
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Erholung der letzten 7 Tage und Prognose für 3 Tage">
    ${zone('green', 75, 100)}${zone('yellow', 50, 75)}${zone('red', 0, 50)}
    ${[100, 75, 50, 0].map((p) => `<text class="tick" x="${left - 5}" y="${y(p) + 4}" text-anchor="end">${p}</text>`).join('')}
    <path class="line" d="${line(start, now)}"/><path class="line forecast" d="${line(now, end)}"/>
    <path class="now" d="M${x(now)} ${top}V${bottom}"/><path class="mark"/><circle class="dot" r="5"/>
    ${days.join('')}</svg>`;
  const dot = container.querySelector('.dot'), mark = container.querySelector('.mark');
  const show = (t) => { dot.setAttribute('cx', x(t)); dot.setAttribute('cy', y(recoveryAt(t))); mark.setAttribute('d', `M${x(t)} ${top}V${bottom}`); };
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
export function lineChart(container, points, { label, band, onSelect }) {
  const W = 326, H = 150, left = 32, right = W - 8, top = 12, bottom = 126;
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
    ${ticks.map((v) => `<path class="grid" d="M${left} ${y(v)}H${W}"/><text class="tick" x="${left - 5}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`).join('')}
    <path class="line" d="M${points.map((p) => `${x(p.at).toFixed(1)} ${y(p.value).toFixed(1)}`).join('L')}"/>
    ${points.map((p) => `<circle class="point" cx="${x(p.at)}" cy="${y(p.value)}" r="2.5"/>`).join('')}
    <circle class="dot" r="5"/>
    ${dates.map((p, i) => `<text class="tick" x="${dates.length === 1 ? x(p.at) : i ? W : left}" y="145" text-anchor="${dates.length === 1 ? 'middle' : i ? 'end' : 'start'}">${shortDay.format(p.at)}</text>`).join('')}</svg>`;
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

// rows: [{ name, strength, ride, average }]
export function weekBars(container, rows) {
  const W = 326, step = 40, max = Math.max(4, ...rows.map((r) => Math.max(r.strength + r.ride, r.average)));
  const scale = (v) => (v / max) * (W - 44);
  const one = (v) => v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  container.innerHTML = `<svg viewBox="0 0 ${W} ${rows.length * step}" role="img" aria-label="Sätze je Muskel: ${rows.map((r) => `${r.name} ${one(r.strength + r.ride)}`).join(', ')}">
    ${rows.map((r, i) => { const y = i * step; return `<text class="bar-name" y="${y + 13}">${r.name}</text>
      <rect class="bar-back" y="${y + 19}" width="${W - 44}" height="11"/><rect class="bar-strength" y="${y + 19}" width="${scale(r.strength)}" height="11"/>
      <rect class="bar-ride" x="${scale(r.strength)}" y="${y + 19}" width="${scale(r.ride)}" height="11"/>
      ${r.average ? `<path class="average" d="M${scale(r.average)} ${y + 16}v17"/>` : ''}
      <text class="bar-value" x="${W}" y="${y + 30}" text-anchor="end">${one(r.strength + r.ride)}</text>`; }).join('')}</svg>`;
}
