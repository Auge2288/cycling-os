// Körperfigur: jede Form ist eine Körperhälfte und wird gespiegelt.
import { MUSCLES } from './model.js';
import { span } from './coach.js';

const TORSO = 'M0 44H11C11 60 14 66 26 70C40 73 49 78 51 90C50 100 44 112 42 124C40 140 32 152 30 166C30 178 36 188 39 206L0 214Z';
const LEG = 'M1 200L38 196C43 222 41 250 35 276C33 288 35 296 37 310C38 328 31 350 27 372L28 385C34 390 37 396 32 398H14C12 392 14 382 14 372C12 350 9 330 11 310C12 296 11 286 9 274C4 250 1 226 1 210Z';
const ARM = 'M36 72C52 73 60 84 60 100C61 116 64 128 66 142C70 160 73 178 74 194C78 202 78 214 73 220C68 222 65 214 66 204C65 196 62 186 58 172C53 158 51 148 50 138C48 124 45 114 42 100Z';
const DELTOID = 'M43 77C53 78 58 86 58 99C58 107 55 111 52 114C48 108 47 98 46 90Z';
const UPPER_ARM = 'M52 118C58 112 61 116 62 126C64 136 64 142 62 146C57 146 54 138 53 130Z';
const FOREARM = 'M56 150C62 148 66 150 68 162C71 176 71 184 70 192H66C62 178 57 166 56 150Z';

const FIGURES = {
  front: {
    x: 112, label: 'Vorne',
    plain: [FOREARM,
      'M18 121C26 119 34 116 39 114C38 130 29 145 27 162C27 172 29 178 31 186L18 172Z',
      'M14 306C20 300 30 300 33 310C34 328 29 346 25 364H17C15 346 13 326 14 306Z'],
    muscles: {
      shoulders: [DELTOID], biceps: [UPPER_ARM],
      core: ['M2 121H14V135H2ZM2 138H14V152H2ZM2 155H14V169H2ZM2 172H14C13 186 8 196 2 202Z'],
      chest: ['M2 82C12 76 28 76 40 82C45 90 44 102 38 109C28 117 12 117 2 110Z'],
      quads: ['M20 208C30 204 36 204 38 212C41 232 38 254 33 274C29 280 25 278 23 270C19 250 17 228 20 208Z',
        'M4 216C10 212 15 210 17 214C16 234 18 254 21 272C18 280 13 278 11 270C6 250 4 234 4 216Z'],
    },
  },
  back: {
    x: 243, label: 'Hinten',
    plain: [DELTOID, FOREARM],
    muscles: {
      triceps: [UPPER_ARM],
      calves: ['M12 298C17 293 21 295 22 302C22 318 22 330 20 342C15 336 11 318 12 298ZM25 300C30 293 35 300 36 312C36 326 31 338 26 344C24 330 24 314 25 300Z'],
      upperBack: ['M1 58L9 60C12 68 22 74 34 77C24 86 13 96 10 114L1 122Z',
        'M13 114C17 98 28 88 40 84C45 92 44 104 41 116C38 132 30 142 24 150C18 142 14 130 13 114Z'],
      lowerBack: ['M1 126L10 118C12 132 17 145 23 154C25 160 25 166 26 170C18 172 8 176 1 184Z'],
      glutes: ['M2 188C10 178 24 173 32 178C38 188 40 200 37 212C28 220 12 220 2 214Z'],
      hamstrings: ['M21 224C28 223 35 220 38 218C40 236 37 256 33 274C29 280 25 276 23 266C20 252 20 238 21 224Z',
        'M4 222C9 224 14 225 18 225C17 242 18 256 20 268C18 278 13 278 11 270C7 254 5 240 4 222Z'],
    },
  },
};

// x/y: Beschriftung, to: Ende der Hinweislinie auf dem Muskel.
const LABELS = {
  shoulders: { x: 0, y: 30, anchor: 'start', to: [72, 82], lines: ['Schultern'] },
  chest: { x: 0, y: 88, anchor: 'start', to: [90, 86], lines: ['Brust'] },
  biceps: { x: 0, y: 146, anchor: 'start', to: [66, 116], lines: ['Bizeps'] },
  core: { x: 0, y: 204, anchor: 'start', to: [106, 136], lines: ['Bauch'] },
  quads: { x: 0, y: 262, anchor: 'start', to: [90, 206], lines: ['Quadrizeps'] },
  upperBack: { x: 358, y: 30, anchor: 'end', to: [267, 84], lines: ['Oberer', 'Rücken'] },
  triceps: { x: 358, y: 88, anchor: 'end', to: [290, 116], lines: ['Trizeps'] },
  lowerBack: { x: 358, y: 140, anchor: 'end', to: [253, 125], lines: ['Unterer', 'Rücken'] },
  glutes: { x: 358, y: 200, anchor: 'end', to: [263, 170], lines: ['Gesäß'] },
  hamstrings: { x: 358, y: 252, anchor: 'end', to: [265, 208], lines: ['Beinbeuger'] },
  calves: { x: 358, y: 304, anchor: 'end', to: [262, 262], lines: ['Waden'] },
};
const STATUS_TEXT = { green: 'erholt', yellow: 'schonen', red: 'auslassen' };
const SCALE = 0.8;

const mirrored = (paths) => {
  const half = paths.map((d) => `<path d="${d}"/>`).join('');
  return `<g>${half}</g><g transform="scale(-1 1)">${half}</g>`;
};

function label(id, percent, sore) {
  const { x, y, anchor, to } = LABELS[id];
  const lines = sore ? [...LABELS[id].lines, 'Muskelkater'] : LABELS[id].lines;
  const start = anchor === 'start' ? x + 46 : x - 46;
  const names = lines.map((text, i) => `<text class="name" x="${x}" y="${y + 15 + i * 13}" text-anchor="${anchor}">${text}</text>`).join('');
  const hitX = anchor === 'start' ? x : x - 60;
  return `<path class="leader" d="M${start} ${y - 7}L${to[0]} ${to[1]}"/><circle class="pin" cx="${to[0]}" cy="${to[1]}" r="2.5"/>
    <rect class="hit" x="${hitX}" y="${y - 24}" width="60" height="58"/>
    <text class="percent" x="${x}" y="${y}" text-anchor="${anchor}">${percent}<tspan class="unit" dx="1">%</tspan></text>${names}`;
}

export function renderBody(container, muscles, selected, onSelect) {
  const figure = ({ x, label: title, plain }) => `<g transform="translate(${x} 8) scale(${SCALE})">
    <g class="skin"><ellipse cx="0" cy="25" rx="17" ry="23"/>${mirrored([TORSO, LEG, ARM])}</g>
    <g class="plain">${mirrored(plain)}</g></g><text class="side" x="${x}" y="345" text-anchor="middle">${title}</text>`;
  const buttons = Object.entries(FIGURES).flatMap(([, f]) => Object.entries(f.muscles).map(([id, paths]) => {
    const { status, soreness } = muscles[id], range = span(muscles[id]);
    const sore = soreness >= 2;
    return `<g class="muscle ${status}" data-id="${id}" role="button" tabindex="0" aria-pressed="${id === selected}"
      aria-label="${MUSCLES[id].name}: geschätzt ${range} Prozent, ${STATUS_TEXT[status]}${sore ? ', Muskelkater' : ''}">
      <g class="shape" transform="translate(${f.x} 8) scale(${SCALE})">${mirrored(paths)}</g>${label(id, range.replace(' bis ', '–'), sore)}</g>`;
  })).join('');
  container.innerHTML = `<svg viewBox="0 0 358 350" role="group" aria-label="Erholung je Muskelgruppe">
    ${Object.values(FIGURES).map(figure).join('')}${buttons}</svg>`;

  const select = (group) => {
    container.querySelectorAll('.muscle').forEach((g) => g.setAttribute('aria-pressed', String(g === group)));
    onSelect(group.dataset.id);
  };
  container.querySelectorAll('.muscle').forEach((group) => {
    group.addEventListener('click', () => select(group));
    group.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); select(group);
    });
  });
}
