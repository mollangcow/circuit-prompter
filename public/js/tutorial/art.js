// Pictures for the three tutorials: flat colours, one object per page, centred on
// a 280×200 canvas with at least 24 px around it, no words inside the picture
// except the row numbers the assembly diagram shows.
import {encodeQr} from '../domain/qr.mjs';

// ---- Tool-flow pictures: flat colours, one object per page, laid out on a grid.
// Canvas 280×200; every composition is centred, with at least 24 px around it.
let gid = 0;
const BL = '#3B76EF', BL2 = '#D6E4FD', RD = '#F0524C', YL = '#FFC21A', GN = '#22A06B', G1 = '#EEF1F5', G2 = '#C9D0DB', INK = '#1C2433';
const ill = (bg, inner) => {
  const id = 'g' + (++gid);
  return `<div class="cp22-bi-one cp-tut-art"><figure><svg viewBox="0 0 280 200" aria-hidden="true"><defs>` +
    `<filter id="${id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="${INK}" flood-opacity=".08"/></filter>` +
    `</defs><rect width="280" height="200" rx="16" fill="${bg}"/>${inner(`url(#${id})`)}</svg></figure></div>`;
};
const tactInline = (cx, cy, sz = 20) => `<rect x="${cx - sz / 2}" y="${cy - sz / 2}" width="${sz}" height="${sz}" rx="${sz * .22}" fill="#3A4456"/><circle cx="${cx}" cy="${cy}" r="${sz * .26}" fill="${INK}"/>`;
const check = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/><path d="M${cx - r * .42} ${cy}l${r * .3} ${r * .3} ${r * .55}-${r * .58}" fill="none" stroke="#fff" stroke-width="${r * .28}" stroke-linecap="round" stroke-linejoin="round"/>`;

// ---- Shared pieces for the assembly-basics and diagnosis pictures.
const strips = (x0, y, h, n, step, on = []) => [...Array(n)].map((_, i) => `<rect x="${x0 + i * step - 7}" y="${y}" width="14" height="${h}" rx="7" fill="${on.includes(i) ? BL2 : G1}"/>`).join('');
const board = (sh, x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#fff" filter="${sh}"/>`;
const led = (cx, top, color, legs = [-12, 12], legLen = 20) => `<path d="M${cx + legs[0]} ${top + 42}v${legLen}M${cx + legs[1]} ${top + 42}v${legLen}" stroke="#9AA3B2" stroke-width="4" stroke-linecap="round"/>` +
  `<path d="M${cx - 18} ${top + 40}V${top + 18}a18 18 0 0 1 36 0V${top + 40}z" fill="${color}"/><rect x="${cx - 22}" y="${top + 36}" width="44" height="8" rx="4" fill="${color}"/>`;
const tact = (cx, cy, s = 30) => `<rect x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" rx="${s * .22}" fill="#3A4456"/><circle cx="${cx}" cy="${cy}" r="${s * .26}" fill="${INK}"/>`;
const xBadge = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="9" fill="${RD}"/><path d="M${cx - 3.5} ${cy - 3.5}l7 7M${cx + 3.5} ${cy - 3.5}l-7 7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`;
// A phone in the middle of the canvas; `screen(x, y, w, h)` draws inside its screen.
const phone = (sh, screen) => {
  // Held sideways: the camera sees the breadboard the long way.
  const sx = 62, sy = 54, sw = 156, sh2 = 92;
  return `<rect x="50" y="44" width="180" height="112" rx="20" fill="#fff" filter="${sh}"/><rect x="${sx}" y="${sy}" width="${sw}" height="${sh2}" rx="12" fill="${G1}"/>` +
    `<path d="M${sx + 10} ${sy + 18}v-8h8M${sx + sw - 10} ${sy + 18}v-8h-8M${sx + 10} ${sy + sh2 - 18}v8h8M${sx + sw - 10} ${sy + sh2 - 18}v8h-8" fill="none" stroke="${BL}" stroke-width="2.6" stroke-linecap="round"/>` +
    screen(sx, sy, sw, sh2);
};


// 1 회로 계획: the request bubble over an answer card, both on the same right edge.
const planArt = ill('#EEF3FE', sh => {
  const L = 60, R = 220, rows = [0, 1, 2];
  return `<rect x="${R - 112}" y="26" width="112" height="26" rx="13" fill="${BL}" filter="${sh}"/>` +
    `<rect x="${R - 96}" y="36" width="64" height="6" rx="3" fill="#fff"/>` +
    `<rect x="${L}" y="64" width="${R - L}" height="110" rx="16" fill="#fff" filter="${sh}"/>` +
    rows.map(i => {
      const y = 80 + i * 28, on = i === 1;
      return `<rect x="${L + 14}" y="${y}" width="${R - L - 28}" height="22" rx="11" fill="${on ? BL2 : G1}"/>` +
        (on ? check(L + 27, y + 11, 6.5, BL) : `<circle cx="${L + 27}" cy="${y + 11}" r="6" fill="#fff" stroke="${G2}" stroke-width="1.6"/>`) +
        `<rect x="${L + 42}" y="${y + 8}" width="${[60, 80, 48][i]}" height="6" rx="3" fill="${on ? BL : G2}"/>`;
    }).join('');
});

// 2 조립: an LED centred over the two strips the step outlines.
const buildArt = ill('#EAF5EE', sh => {
  const xs = [80, 104, 128, 152, 176, 200];
  return `<rect x="60" y="106" width="160" height="70" rx="16" fill="#fff" filter="${sh}"/>` +
    xs.map((x, i) => `<rect x="${x - 7}" y="118" width="14" height="46" rx="7" fill="${i === 2 || i === 3 ? BL2 : G1}"/>`).join('') +
    `<rect x="114" y="112" width="52" height="58" rx="12" fill="none" stroke="${BL}" stroke-width="2" stroke-dasharray="4 4"/>` +
    `<path d="M128 98V78M152 98V78" stroke="#9AA3B2" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M118 78h44V58a22 22 0 0 0-44 0z" fill="${RD}"/><rect x="114" y="74" width="52" height="8" rx="4" fill="#D9413B"/>`;
});

// 3 동작 진단: the phone held sideways; two devices on one line, one passed, one being checked.
const diagArt = ill('#FFF4DE', sh => phone(sh, () => {
  const cy = 100;
  return `<rect x="100" y="${cy - 18}" width="36" height="36" rx="10" fill="none" stroke="${GN}" stroke-width="2.6"/><circle cx="118" cy="${cy}" r="10" fill="${RD}"/>` + check(136, cy - 18, 7, GN) +
    `<rect x="144" y="${cy - 18}" width="36" height="36" rx="10" fill="none" stroke="${YL}" stroke-width="2.6"/>` + tactInline(162, cy);
}));
// 4 동작 코드 실행: the run button, and the circuit's LEDs lit by the uploaded code.
const runInner = sh => {
  const xs = [98, 140, 182], cols = [RD, YL, GN];
  return `<rect x="64" y="34" width="152" height="84" rx="16" fill="#fff" filter="${sh}"/>` +
    xs.map((x, i) => `<circle cx="${x}" cy="74" r="19" fill="${cols[i]}" opacity=".16"/><path d="M${x - 12} 88V74a12 12 0 0 1 24 0v14z" fill="${cols[i]}"/><rect x="${x - 15}" y="86" width="30" height="6" rx="3" fill="${cols[i]}"/>`).join('') +
    `<rect x="98" y="136" width="84" height="32" rx="16" fill="${BL}" filter="${sh}"/><path d="M134 144v16l13-8z" fill="#fff"/>`;
};
const runArt = ill('#F1EDFE', runInner);
export const FLOW_ART = [planArt, buildArt, diagArt, runArt];

// ---- 조립 기초, four pages.
export const ASSEMBLY_PAGES = [
  {title: '점퍼선 꽂기', text: '회로도의 파란 점선 안에서는 어느 구멍에 꽂아도 됩니다.', art: ill('#EAF5EE', sh => {
    const xs = [92, 116, 140, 164, 188], holes = [70, 92, 114, 136, 158];
    return board(sh, 68, 52, 144, 128) + strips(92, 62, 108, 5, 24, [2]) +
      `<rect x="127" y="56" width="26" height="120" rx="13" fill="none" stroke="${BL}" stroke-width="2" stroke-dasharray="4 4"/>` +
      holes.map((y, i) => i === 1 ? '' : `<circle cx="140" cy="${y}" r="3.5" fill="${BL}" opacity=".35"/>`).join('') +
      `<path d="M140 92L196 36" stroke="${BL}" stroke-width="6" stroke-linecap="round"/><circle cx="140" cy="92" r="7" fill="${BL}" stroke="#fff" stroke-width="2.4"/>`;
  })},
  {title: '줄 번호 보기', text: '회로도의 부품이나 점퍼선에 마우스를 올리면 꽂을 줄 번호가 나타납니다.', art: ill('#EAF5EE', sh =>
    board(sh, 68, 52, 144, 128) + strips(104, 86, 84, 4, 24, [1, 2]) +
    [[128, 14], [152, 15]].map(([x, n]) => `<rect x="${x - 10}" y="62" width="20" height="16" rx="8" fill="${BL}"/><text x="${x}" y="74" font-family="Pretendard" font-size="10" font-weight="600" fill="#fff" text-anchor="middle">${n}</text>`).join('') +
    led(140, 86, RD) +
    `<path d="M156 128l15 8.3-6.4 1.7 3.8 6.8-3 1.6-3.8-6.8-5.4 4.4z" fill="${INK}" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>`)},
  {title: 'LED 방향 맞추기', text: 'LED의 긴 다리는 빨간 점, 짧은 다리는 검은 점이 표시된 줄에 꽂습니다.', art: ill('#EAF5EE', sh =>
    board(sh, 68, 52, 144, 128) + strips(104, 62, 108, 4, 24, [1, 2]) +
    `<path d="M128 94v58M152 94v44" stroke="#9AA3B2" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M122 92V70a18 18 0 0 1 36 0v22z" fill="${RD}"/><rect x="118" y="88" width="44" height="8" rx="4" fill="${RD}"/>` +
    `<circle cx="128" cy="152" r="7" fill="${RD}" stroke="#fff" stroke-width="2.4"/><circle cx="152" cy="138" r="7" fill="${INK}" stroke="#fff" stroke-width="2.4"/>`)},
  {title: '부품 가리지 않기', text: '점퍼선은 부품 옆으로 돌려 꽂아 주세요. 카메라가 부품을 봐야 진단할 수 있습니다.', art: ill('#EAF5EE', sh => {
    const pane = (x, ok) => board(sh, x, 50, 104, 100) + tact(x + 52, 108) +
      (ok ? `<path d="M${x + 14} 108h16q6 0 6-6V82q0-6 6-6h20q6 0 6 6v20q0 6 6 6h16" fill="none" stroke="${BL}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`
          : `<path d="M${x + 14} 108h76" stroke="${BL}" stroke-width="5" stroke-linecap="round"/>`) +
      `<circle cx="${x + 14}" cy="108" r="5" fill="${BL}" stroke="#fff" stroke-width="2"/><circle cx="${x + 90}" cy="108" r="5" fill="${BL}" stroke="#fff" stroke-width="2"/>` +
      (ok ? check(x + 92, 62, 9, GN) : xBadge(x + 92, 62));
    return pane(30, false) + pane(146, true);
  })},
];

// ---- 동작 진단, five pages.
// A real QR code (the app's own encoder), drawn in a size × size square with its quiet zone.
const qr = (cx, cy, size) => {
  const m = encodeQr('https://192.168.0.10:9085/phone?t=example'), n = m.length, c = size / (n + 4), x0 = cx - size / 2 + 2 * c, y0 = cy - size / 2 + 2 * c;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${(x0 + x * c).toFixed(2)} ${(y0 + y * c).toFixed(2)}h${c.toFixed(2)}v${c.toFixed(2)}h-${c.toFixed(2)}z`;
  return `<rect x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" rx="4" fill="#fff"/><path d="${d}" fill="${INK}" shape-rendering="crispEdges"/>`;
};
export const DIAGNOSIS_ART = [
  ill('#FFF4DE', sh => phone(sh, (x, y, w, h) => qr(140, 100, 64))),
  ill('#FFF4DE', sh => phone(sh, (x, y, w, h) => {
    const cy = y + h / 2;
    return `<circle cx="120" cy="${cy}" r="9" fill="${RD}"/>` + tact(160, cy, 18) +
      `<rect x="104" y="${cy - 16}" width="32" height="32" rx="9" fill="none" stroke="${YL}" stroke-width="2.6"/><rect x="144" y="${cy - 16}" width="32" height="32" rx="9" fill="none" stroke="${YL}" stroke-width="2.6"/>`;
  })),
  ill('#FFF4DE', sh => phone(sh, (x, y, w, h) => {
    const cy = y + h / 2;
    return `<circle cx="140" cy="${cy}" r="20" fill="${RD}" opacity=".18"/><circle cx="140" cy="${cy}" r="11" fill="${RD}"/>` +
      `<rect x="120" y="${cy - 20}" width="40" height="40" rx="10" fill="none" stroke="${GN}" stroke-width="2.6"/>` + check(160, cy - 20, 8, GN);
  })),
  ill('#FFF4DE', sh => phone(sh, (x, y, w, h) => {
    const cy = y + h / 2 + 8;
    return tact(140, cy, 24) + `<rect x="120" y="${cy - 20}" width="40" height="40" rx="10" fill="none" stroke="${YL}" stroke-width="2.6"/>` +
      `<path d="M140 ${cy - 52}v18M133 ${cy - 41}l7 7 7-7" fill="none" stroke="${BL}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  })),
  ill('#FFF4DE', runInner),
  ill('#FFF4DE', sh => {
    const L = 52, R = 228, T = 44;
    return `<rect x="${L}" y="${T}" width="${R - L}" height="112" rx="16" fill="#fff" filter="${sh}"/>` +
      `<rect x="${L + 16}" y="${T + 16}" width="56" height="6" rx="3" fill="${G2}"/>` +
      `<rect x="${L + 16}" y="${T + 42}" width="${R - L - 44}" height="36" fill="${BL2}" opacity=".6"/>` +
      `<path d="M${L + 16} ${T + 42}h${R - L - 44}M${L + 16} ${T + 78}h${R - L - 44}" stroke="${BL}" stroke-width="2" stroke-dasharray="4 4"/>` +
      `<path d="M${L + 18} ${T + 90}C${L + 40} ${T + 86} ${L + 46} ${T + 52} ${L + 70} ${T + 54}S${L + 100} ${T + 86} ${L + 118} ${T + 74} ${R - 50} ${T + 38} ${R - 30} ${T + 42}" fill="none" stroke="${BL}" stroke-width="3.5" stroke-linecap="round"/>` +
      `<circle cx="${R - 28}" cy="${T + 42}" r="7" fill="#fff" stroke="${BL}" stroke-width="2.6"/><circle cx="${R - 28}" cy="${T + 78}" r="7" fill="#fff" stroke="${BL}" stroke-width="2.6"/>` +
      `<path d="M${R - 28} ${T + 22}v-8M${R - 32} ${T + 18}l4-4 4 4M${R - 28} ${T + 98}v8M${R - 32} ${T + 102}l4 4 4-4" fill="none" stroke="${BL}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  }),
];

