import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// ── small maths ─────────────────────────────────────────────────────
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const f = (n) => +n.toFixed(1);
const dir = (a) => [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)]; // 0 down, 90 right, 180 up
const go = ([x, y], a, l) => [x + dir(a)[0] * l, y + dir(a)[1] * l];
const BALL = ['', '#f2c230', '#2f63c4', '#d23a2c', '#7a45ad', '#ec7a22', '#2c9a5a', '#8e2a38', '#151515'];

/** Smooth curve through points, sampled. */
function curve(p, n = 14) {
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], d = p[i + 2] ?? c;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
/** A stroke whose width changes along the way: w is widths at even steps. rough gives it a dry brush edge. */
function stroke(points, w, { rough = 0, n = 14, straight } = {}) {
  const c = straight ? points : curve(points, n);
  const L = [], R = [];
  c.forEach(([x, y], i) => {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const t = (i / (c.length - 1)) * (w.length - 1);
    const j = Math.min(w.length - 2, Math.floor(t));
    const r = (w[j] + (w[j + 1] - w[j]) * (t - j)) / 2;
    const e = () => r + (rnd() - 0.5) * rough;
    const [p, q] = [e(), e()];
    L.push(`${f(x + nx * p)} ${f(y + ny * p)}`);
    R.unshift(`${f(x - nx * q)} ${f(y - ny * q)}`);
  });
  return `M${L.join('L')}L${R.join('L')}Z`;
}
const path = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
const line = (d, c, w = 3, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const g = (t, s) => `<g transform="${t}">${s}</g>`;
const rays = (x, y, n, c, o, r = 420) => {
  const at = (a) => `${f(x + Math.cos(a) * r)} ${f(y + Math.sin(a) * r)}`, st = (Math.PI * 2) / n;
  return path(Array.from({ length: n }, (_, i) => `M${x} ${y}L${at(i * st)}L${at((i + 0.5) * st)}Z`).join(''), c, `opacity="${o}"`);
};
function ball(x, y, r, n, { k = '#10102a', w = '#fff3da', tilt = 0 } = {}) {
  if (n === 0) return `<g transform="translate(${f(x)} ${f(y)})"><circle r="${r}" fill="${w}" stroke="${k}" stroke-width="${f(Math.max(1.2, r * 0.1))}"/><circle cx="${f(r * 0.3)}" cy="${f(r * 0.22)}" r="${f(r * 0.16)}" fill="#d8321f"/></g>`;
  const c = BALL[n > 8 ? n - 8 : n], s = n > 8;
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${tilt})"><circle r="${r}" fill="${s ? w : c}" stroke="${k}" stroke-width="${f(Math.max(1.2, r * 0.13))}"/>${s ? path(`M${f(-r * 0.87)} ${f(-r * 0.5)}A${r} ${r} 0 0 0 ${f(-r * 0.87)} ${f(r * 0.5)}H${f(r * 0.87)}A${r} ${r} 0 0 0 ${f(r * 0.87)} ${f(-r * 0.5)}Z`, c) : ''}<circle r="${f(r * 0.46)}" fill="${w}"/>${r > 7 ? `<text y="${f(r * 0.27)}" text-anchor="middle" font-size="${f(r * 0.78)}" fill="${k}" font-family="Bebas">${n}</text>` : ''}</g>`;
}
/** Gold trail behind a flying ball. */
const trail = (pts, w, c) => path(stroke(pts, [0.5, w]), c, 'opacity="0.95"');

// ── the master ──────────────────────────────────────────────────────
const D = { torso: 56, ua: 31, fa: 29, th: 43, sh: 42 };
/** pose: angles in degrees. torso; head tilt; al/ar/ll/lr = [upper, lower, end]. */
function master(p, ink, { flat } = {}) {
  const { k, w, a, b } = ink;
  const hip = [0, 0];
  const neck = go(hip, p.torso, D.torso);
  const across = p.torso - 90;
  const sl = go(go(hip, p.torso, D.torso - 6), across + 180, -13), sr = go(go(hip, p.torso, D.torso - 6), across, -13);
  const S = { l: sl[0] < sr[0] ? sl : sr, r: sl[0] < sr[0] ? sr : sl };
  const arm = (s, [u, l]) => { const e = go(S[s], u, D.ua); return [S[s], e, go(e, l, D.fa)]; };
  const leg = (s, [u, l]) => { const h = [s === 'l' ? -7 : 7, 0], kn = go(h, u, D.th); return [h, kn, go(kn, l, D.sh)]; };
  const parts = [];
  const add = (d, c) => parts.push(flat ? path(d, flat, `stroke="${flat}" stroke-width="3"`) : path(d, c, `stroke="${k}" stroke-width="3.4" stroke-linejoin="round" paint-order="stroke"`));
  const drawLeg = (s, q) => {
    const [h, kn, an] = leg(s, q);
    const toe = go(an, q[2] ?? (s === 'l' ? -80 : 80), 17);
    add(stroke([an, go(an, (q[2] ?? 80), 8), toe], [11, 11, 5]), k);
    add(stroke([h, kn, an], [22, 19, 17, 11]), k); // trousers
    if (!flat) parts.push(line(`M${f(an[0] + (kn[0] - an[0]) * 0.32)} ${f(an[1] + (kn[1] - an[1]) * 0.32)}L${f(an[0] + (kn[0] - an[0]) * 0.1)} ${f(an[1] + (kn[1] - an[1]) * 0.1)}`, w, 9)); // white leggings
  };
  const drawArm = (s, q) => {
    const [h, e, m] = arm(s, q);
    const hand = go(m, q[2] ?? q[1], 9);
    add(stroke([go(m, q[1], -4), hand], [9, 7]), w);
    if (!flat && q[3] !== 'fist') for (const o of [-22, 0, 22]) parts.push(line(`M${f(hand[0])} ${f(hand[1])}L${go(hand, (q[2] ?? q[1]) + o, 7).map(f).join(' ')}`, k, 5.4), line(`M${f(hand[0])} ${f(hand[1])}L${go(hand, (q[2] ?? q[1]) + o, 6.5).map(f).join(' ')}`, w, 3));
    // sleeve hangs open at the wrist
    const drop = go(m, 0, 15);
    add(`${stroke([h, e, m], [19, 17, 15, 20])}`, a);
    add(`M${f(m[0] - 7)} ${f(m[1] - 5)}Q${f(m[0] + 8)} ${f(m[1] + 4)} ${f(drop[0] + 5)} ${f(drop[1])}Q${f(drop[0] - 12)} ${f(drop[1] - 2)} ${f((e[0] + m[0]) / 2)} ${f((e[1] + m[1]) / 2 + 6)}Z`, a);
  };
  const order = p.order ?? ['al', 'll', 'lr', 'body', 'ar'];
  const body = () => {
    // coat tails follow the thighs, blown to one side
    const bl = p.blow ?? 12;
    for (const s of ['l', 'r']) {
      const [h, kn] = leg(s, p['l' + s]);
      const end = go(kn, 0, 14);
      add(stroke([h, [(h[0] + kn[0]) / 2 + bl * 0.3, (h[1] + kn[1]) / 2 + 5], [end[0] + bl, end[1]]], [23, 27, 31]), a);
    }
    add(stroke([go(hip, p.torso, -7), go(hip, p.torso, 26), neck], [31, 33, 37, 21]), a);
    if (!flat) {
      const m = go(hip, p.torso, 14), n1 = go(neck, across, 9), n2 = go(neck, across, -9);
      parts.push(path(`M${n1.map(f)}L${m.map(f)}L${n2.map(f)}Z`, w, `stroke="${k}" stroke-width="2.6" stroke-linejoin="round"`));
    }
    // sash
    const s1 = go(go(hip, p.torso, 5), across, 17), s2 = go(go(hip, p.torso, 5), across, -17);
    const tl = p.sash ?? [[30, 12], [58, 2]];
    add(stroke([hip, ...tl], [9, 8, 12]), b);
    add(stroke([hip, ...tl.map(([x, y]) => [x * 0.8, y + 14])], [8, 7, 10]), b);
    add(stroke([s1, s2], [11, 11], { straight: true }), b);
    head();
  };
  const head = () => {
    const c = go(neck, p.torso + (p.head ?? 0) * 0.4, 20);
    const t = 180 - p.torso + (p.tilt ?? 0);
    if (flat) return parts.push(`<circle cx="${f(c[0])}" cy="${f(c[1])}" r="18" fill="${flat}"/>`);
    const hair = p.hair ?? [[20, -6], [38, 6], [52, -4]];
    parts.push(
      g(`translate(${f(c[0])} ${f(c[1])}) rotate(${f(t)})`,
        path(stroke([[0, -17], ...hair.map(([x, y]) => [x, y - 14])], [9, 10, 8, 1]), k) +
          path('M-14 -6C-15 -18 -7 -22 0 -22S15 -18 14 -6L12 9Q8 19 0 20Q-8 19 -12 9Z', w, `stroke="${k}" stroke-width="3.2"`) +
          path('M-16 0C-18 -19 -8 -25 0 -25S18 -19 16 0L12 -8Q0 -15 -12 -8Z', k) +
          `<ellipse cx="0" cy="-29" rx="8" ry="7.5" fill="${k}"/>` + path('M-8 -25h16v4h-16z', b) +
          // a face that finds none of this funny
          line('M-10 -4L-3 -2.500M10 -4L3 -2.500', k, 2.6) + `<ellipse cx="-6" cy="2" rx="1.900" ry="1.700" fill="${k}"/><ellipse cx="6" cy="2" rx="1.900" ry="1.700" fill="${k}"/>` +
          line('M-1 9Q-9 9 -11 17M1 9Q9 9 11 17', k, 1.9) + line('M-3 12.500H3', k, 1.6) + path('M-2.500 17Q0 30 1.500 33Q3 24 2.500 17Z', k)),
    );
  };
  for (const o of order) o === 'body' ? body() : o[0] === 'a' ? drawArm(o[1], p[o]) : drawLeg(o[1], p[o]);
  return parts.join('');
}

const POSE = {
  flash: { torso: 203, tilt: 12, ll: [-68, 2, -85], lr: [52, 58, 70], al: [-38, -120, -120], ar: [82, 118, 105], blow: 22, sash: [[34, -2], [70, -16]], hair: [[20, -4], [44, -8], [66, 4]] },
  kick: { torso: 196, tilt: 6, ll: [-14, 14, -75], lr: [104, 72, 128], al: [-112, -78, -70], ar: [112, 150, 160], blow: 14, sash: [[-26, 14], [-52, 34]], hair: [[-18, -2], [-36, 6], [-54, -4]], order: ['ar', 'll', 'body', 'lr', 'al'] },
  bear: { torso: 182, tilt: -4, ll: [-46, 22, -60], lr: [40, -24, 55], al: [-128, 192, 200], ar: [128, 168, 160], blow: 0, sash: [[30, -14], [56, -34]], hair: [[20, -10], [36, -26], [54, -30]] },
  sway: { torso: 180, tilt: 20, ll: [-74, 3, -85], lr: [74, -3, 85], al: [-88, -92, -92], ar: [38, -88, -92], blow: 0, sash: [[-22, 24], [-34, 52]], hair: [[24, 2], [48, -14], [70, 0]] },
  sting: { torso: 190, tilt: 0, ll: [-62, 14, -80], lr: [38, 62, 85], al: [-62, -128, -150], ar: [146, 214, 262], blow: 16, sash: [[34, 10], [66, 0]], hair: [[22, 0], [44, 8], [60, -2]] },
  weave: { torso: 176, tilt: -8, ll: [22, -20, -60], lr: [58, -34, 40], al: [-52, 118, 118], ar: [118, 232, 232], blow: 6, sash: [[-30, 8], [-60, 22]], hair: [[-20, -4], [-42, 4], [-60, -8]] },
  palm: { torso: 168, tilt: 8, ll: [-50, -62, -70], lr: [66, 2, 85], al: [-40, 70, 80, 'fist'], ar: [88, 92, 150], blow: -16, sash: [[-34, 2], [-68, -12]], hair: [[-20, -4], [-44, -8], [-66, 4]] },
  leap: { torso: 208, tilt: 14, ll: [-82, -8, -40], lr: [48, 78, 96], al: [-100, -96, -96, 'fist'], ar: [70, 96, 96, 'fist'], blow: 20, sash: [[40, -8], [84, -26]], hair: [[22, -6], [50, -14], [76, 0]] },
};

// ── beasts ──────────────────────────────────────────────────────────
function lion(ink, face = 1) {
  const { k, w, a, b } = ink;
  const fluff = (x, y, r, n, c) => path(Array.from({ length: n * 2 }, (_, i) => { const t = (i / (n * 2)) * 6.283, q = i % 2 ? r * 0.82 : r; return `${i ? 'L' : 'M'}${f(x + Math.cos(t) * q)} ${f(y + Math.sin(t) * q * 0.9)}`; }).join('') + 'Z', c, `stroke="${k}" stroke-width="3" stroke-linejoin="round"`);
  return `<g transform="scale(${face} 1)">` +
    fluff(0, 0, 58, 16, w) + fluff(0, 2, 50, 14, a) +
    path('M-40 -22Q-52 -46 -34 -52Q-24 -44 -22 -30ZM40 -22Q52 -46 34 -52Q24 -44 22 -30Z', b, `stroke="${k}" stroke-width="3"`) +
    path('M-36 -4Q-38 -38 0 -40Q38 -38 36 -4L32 10H-32Z', b, `stroke="${k}" stroke-width="3"`) +
    `<circle cy="-46" r="9" fill="${a}" stroke="${k}" stroke-width="3"/><circle cy="-46" r="3" fill="${w}"/>` +
    path('M-34 -18Q-20 -34 -6 -20L-8 -14Q-20 -24 -32 -12ZM34 -18Q20 -34 6 -20L8 -14Q20 -24 32 -12Z', w, `stroke="${k}" stroke-width="2"`) +
    [-18, 18].map((x) => `<circle cx="${x}" cy="-7" r="11" fill="${w}" stroke="${k}" stroke-width="3"/><circle cx="${x + 2}" cy="-5" r="5" fill="${k}"/><circle cx="${x + 4}" cy="-7" r="1.600" fill="${w}"/>`).join('') +
    path('M-9 4Q0 -4 9 4Q12 12 0 12Q-12 12 -9 4Z', a, `stroke="${k}" stroke-width="2.600"`) +
    path('M-36 12Q0 22 36 12Q38 42 0 46Q-38 42 -36 12Z', k) + path('M-31 18Q0 27 31 18L30 25Q0 33 -30 25Z', w) + path('M-20 38Q0 30 20 38Q12 45 0 45Q-12 45 -20 38Z', '#d8321f') +
    path('M-24 45Q-18 72 -28 78M-8 48Q-4 78 -10 84M8 48Q10 78 4 86M24 45Q24 70 18 78', 'none', `stroke="${k}" stroke-width="9" stroke-linecap="round"`) + path('M-24 45Q-18 72 -28 78M-8 48Q-4 78 -10 84M8 48Q10 78 4 86M24 45Q24 70 18 78', 'none', `stroke="${w}" stroke-width="5" stroke-linecap="round"`) + '</g>';
}
function bear(ink) {
  const { k, w, b } = ink;
  const pts = [];
  const n = 54;
  for (let i = 0; i <= n; i++) { // shaggy outline: shoulders up over the head
    const t = Math.PI + (i / n) * Math.PI;
    const r = i % 2 ? 1 : 1.1 + rnd() * 0.07;
    pts.push(`${f(Math.cos(t) * 128 * r)} ${f(96 + Math.sin(t) * 150 * r)}`);
  }
  const ear = (x) => `<circle cx="${x}" cy="-44" r="23" fill="${k}"/><circle cx="${x}" cy="-42" r="11" fill="${b}"/>`;
  return ear(-56) + ear(56) + path(`M${pts.join('L')}L150 200H-150Z`, k) +
    path('M-46 -2L-14 12Q-22 24 -36 19Q-46 13 -46 -2ZM46 -2L14 12Q22 24 36 19Q46 13 46 -2Z', w) + '<circle cx="-27" cy="13" r="4.500" fill="#d8321f"/><circle cx="27" cy="13" r="4.500" fill="#d8321f"/>' +
    path('M-44 44Q-40 20 0 18Q40 20 44 44Q48 96 0 102Q-48 96 -44 44Z', b) + path('M-15 28Q0 20 15 28Q14 42 0 44Q-14 42 -15 28Z', k) +
    path('M-32 52Q0 44 32 52Q36 92 0 95Q-36 92 -32 52Z', '#a3211c', `stroke="${k}" stroke-width="3"`) + path('M-28 53L-22 70L-15 51ZM28 53L22 70L15 51ZM-22 90L-17 76L-10 93ZM22 90L17 76L10 93Z', w) + path('M-14 88Q0 72 14 88Q8 94 0 94Q-8 94 -14 88Z', '#e8674f');
}
function scorpion(ink) {
  const { k, w, a } = ink;
  const seg = (x, y, r) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${a}" stroke="${k}" stroke-width="4"/>`;
  const tail = curve([[0, 20], [52, 6], [74, -46], [44, -96], [-10, -100]], 3);
  const claw = (s) => `<g transform="scale(${s} 1)">` + path(stroke([[22, 40], [62, 58], [70, 88]], [14, 13, 12]), a, `stroke="${k}" stroke-width="4"`) + path('M58 84Q40 116 60 142Q62 120 72 112Q78 124 74 146Q104 124 92 96Q84 78 58 84Z', a, `stroke="${k}" stroke-width="4" stroke-linejoin="round"`) + line('M68 96Q66 102 68 108', w, 3) + '</g>';
  const legs = [-1, 1].map((s) => [[26, -4], [34, 10], [34, 26]].map(([x, y], i) => line(`M${s * 18} ${20 + i * 11}L${s * (44 + i * 4)} ${y + 8}L${s * (60 + i * 5)} ${y + 34}`, k, 7)).join('')).join('');
  return legs + tail.map(([x, y], i) => seg(x, y, 17 - i * 0.75)).join('') +
    path('M-10 -112Q-36 -118 -52 -84Q-34 -92 -22 -88Q-6 -88 -10 -112Z', a, `stroke="${k}" stroke-width="4" stroke-linejoin="round"`) + claw(-1) + claw(1) +
    `<ellipse cx="0" cy="34" rx="31" ry="36" fill="${a}" stroke="${k}" stroke-width="4"/>` + line('M-26 20Q0 30 26 20M-29 34Q0 44 29 34M-26 48Q0 58 26 48', k, 3) +
    `<circle cx="-10" cy="62" r="5" fill="${w}" stroke="${k}" stroke-width="2.600"/><circle cx="10" cy="62" r="5" fill="${w}" stroke="${k}" stroke-width="2.600"/><circle cx="-10" cy="63" r="2" fill="${k}"/><circle cx="10" cy="63" r="2" fill="${k}"/>`;
}
function monkey(ink) {
  const { k, w, a, b } = ink;
  const o = `stroke="${k}" stroke-width="3.600" stroke-linejoin="round"`;
  return `<circle cx="-48" cy="4" r="17" fill="${b}" ${o}/><circle cx="48" cy="4" r="17" fill="${b}" ${o}/><circle cx="-48" cy="4" r="8" fill="${w}"/><circle cx="48" cy="4" r="8" fill="${w}"/>` +
    path('M-46 6Q-50 -44 -14 -50L-6 -62L0 -52L10 -64L14 -49Q50 -44 46 6Q44 50 0 52Q-44 50 -46 6Z', b, o) +
    path('M0 -18Q-14 -36 -30 -22Q-40 -6 -28 12Q-36 40 0 44Q36 40 28 12Q40 -6 30 -22Q14 -36 0 -18Z', w, o) +
    path('M-44 -20Q0 -40 44 -20L43 -30Q0 -51 -43 -30Z', a, o) + `<circle cy="-38" r="6" fill="#d8321f" stroke="${k}" stroke-width="2.600"/>` +
    line('M-26 -12L-10 -7M26 -12L10 -7', k, 4) + `<circle cx="-15" cy="1" r="4.200" fill="${k}"/><circle cx="15" cy="1" r="4.200" fill="${k}"/><circle cx="-13.500" cy="-0.500" r="1.300" fill="${w}"/><circle cx="16.500" cy="-0.500" r="1.300" fill="${w}"/>` +
    line('M-3 13L-5 16M3 13L5 16', k, 3) + path('M-19 24Q0 32 19 22Q12 38 0 38Q-13 38 -19 24Z', k) + path('M-14 26.500Q0 32 14 26L12 30Q0 35 -11 31Z', w);
}
function cow(ink) { // on its way out, and not surprised
  const { k, w, a, b } = ink;
  const o = `stroke="${k}" stroke-width="4" stroke-linejoin="round"`;
  const leg = (p) => path(stroke(p, [17, 14, 12]), w, o) + path(stroke([p[2], [p[2][0] + (p[2][0] - p[1][0]) * 0.42, p[2][1] + (p[2][1] - p[1][1]) * 0.42]], [15, 17], { straight: true }), k, o);
  return line('M-66 -14Q-96 -30 -88 -56Q-84 -68 -98 -74', k, 7) + path('M-98 -74Q-116 -84 -108 -62Q-100 -58 -92 -68Z', k) +
    leg([[-44, 22], [-66, 44], [-84, 40]]) + leg([[38, 24], [58, 48], [80, 48]]) +
    path('M-72 -18Q-66 -44 -30 -42L34 -44Q66 -42 66 -8Q64 34 26 38L-34 38Q-76 34 -72 -18Z', w, o) +
    path('M-50 -41Q-28 -46 -14 -42Q-8 -22 -26 -14Q-50 -12 -54 -30ZM4 38Q-2 16 16 12Q38 14 34 37ZM22 -43Q24 -28 38 -26Q56 -26 58 -33Q48 -44 34 -44Z', k) +
    path('M-28 36Q-26 54 -14 52Q-4 54 -2 38Z', b, o) + leg([[-26, 28], [-36, 56], [-54, 66]]) + leg([[22, 30], [30, 58], [50, 72]]) +
    path('M44 -56Q22 -66 20 -48Q30 -36 48 -42ZM106 -56Q128 -66 130 -48Q120 -36 102 -42Z', k, o) + path('M54 -64Q42 -76 48 -90Q56 -76 66 -72ZM96 -64Q108 -76 102 -90Q94 -76 84 -72Z', '#f0dcae', o) +
    path('M46 -56Q50 -74 75 -74Q100 -74 104 -56L100 -20H50Z', w, o) + path('M46 -56Q50 -74 68 -74Q70 -52 58 -40L49 -30Z', k) +
    `<ellipse cx="75" cy="-14" rx="31" ry="19" fill="${b}" ${o}/><ellipse cx="64" cy="-15" rx="4" ry="5" fill="${k}"/><ellipse cx="86" cy="-15" rx="4" ry="5" fill="${k}"/>` + line('M66 -3Q75 0 84 -3', k, 2.6) +
    [61, 90].map((x) => `<circle cx="${x}" cy="-46" r="7.500" fill="${w}" stroke="${k}" stroke-width="2.600"/><circle cx="${x + 1}" cy="-44" r="3" fill="${k}"/><path d="M${x - 8} -47a8 8 0 0 1 16 0z" fill="${x < 70 ? k : w}" stroke="${k}" stroke-width="2.600"/>`).join('') +
    path('M52 6Q74 18 98 4L96 12Q74 26 54 14Z', a, o) + path('M66 16h18l5 18h-28z', '#f2c230', o) + `<circle cx="75" cy="36" r="4" fill="${k}"/>`;
}
function dragon(ink, body, width) {
  const { k, w, a, b } = ink;
  const c = curve(body, 22);
  const n = c.length;
  const wd = (i) => width * Math.min(1, 0.12 + (i / n) * 2.4) * (i > n * 0.86 ? 0.92 : 1);
  const nrm = (i) => { const p = c[Math.max(0, i - 1)], q = c[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l, (q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  let s = '';
  for (let i = 6; i < n - 4; i += 5) { // mane of flames down the back
    const [nx, ny, tx, ty] = nrm(i), r = wd(i) / 2, [x, y] = c[i];
    s += path(`M${f(x + nx * r * 0.7 + tx * 8)} ${f(y + ny * r * 0.7 + ty * 8)}L${f(x + nx * r * 1.75 - tx * 7)} ${f(y + ny * r * 1.75 - ty * 7)}L${f(x + nx * r * 0.7 - tx * 6)} ${f(y + ny * r * 0.7 - ty * 6)}Z`, b, `stroke="${k}" stroke-width="2.600" stroke-linejoin="round"`);
  }
  const ws = c.map((_, i) => wd(i));
  s += path(stroke(c, ws, { straight: true }), a, `stroke="${k}" stroke-width="4" stroke-linejoin="round"`);
  const belly = c.map(([x, y], i) => { const [nx, ny] = nrm(i); return [x - nx * wd(i) * 0.3, y - ny * wd(i) * 0.3]; });
  s += path(stroke(belly, ws.map((v) => v * 0.34), { straight: true }), w);
  for (let i = 4; i < n - 2; i += 3) {
    const [nx, ny, tx, ty] = nrm(i), r = wd(i) / 2, [x, y] = c[i];
    s += line(`M${f(x - nx * r * 0.96)} ${f(y - ny * r * 0.96)}L${f(x - nx * r * 0.3)} ${f(y - ny * r * 0.3)}`, k, 1.8);
    for (const o of [0.05, 0.45]) s += line(`M${f(x + nx * r * (o - 0.16) - tx * 2)} ${f(y + ny * r * (o - 0.16) - ty * 2)}Q${f(x + nx * r * o + tx * 5)} ${f(y + ny * r * o + ty * 5)} ${f(x + nx * r * (o + 0.2) - tx * 2)} ${f(y + ny * r * (o + 0.2) - ty * 2)}`, k, 1.8, 'opacity="0.75"');
  }
  return s;
}
/** The jaw is a picture of its own, so the dragon in the game can snap. */
function dragonJaw(ink) {
  const { k, w, a, b } = ink;
  const o = `stroke="${k}" stroke-width="3.600" stroke-linejoin="round"`;
  return path('M-66 34Q-40 28 -14 26L10 32Q2 50 -24 52Q-52 52 -66 34Z', a, o) + path('M-62 20L10 16L8 32Q-30 26 -60 34Z', '#a3211c') + path('M-52 32Q-34 24 -20 34Q-44 40 -70 52Q-62 40 -52 32Z', '#e8674f', `stroke="${k}" stroke-width="2.400"`) +
    path('M-54 36L-49 24L-44 34Z', w, `stroke="${k}" stroke-width="1.800"`) + path('M-10 50L-18 78L-2 60L4 84L12 56L28 72L24 42Z', b, o);
}
function dragonTop(ink) { // looks left
  const { k, w, a, b } = ink;
  const o = `stroke="${k}" stroke-width="3.600" stroke-linejoin="round"`;
  return path('M20 -30L58 -58L44 -28L82 -34L56 -8L88 4L54 14L78 36L40 30L44 54L14 34Z', b, o) +
    path(stroke([[14, -26], [34, -52], [66, -62], [84, -84]], [11, 9, 7, 2]), w, o) + path(stroke([[0, -28], [12, -58], [40, -78], [48, -100]], [11, 9, 7, 2]), w, o) +
    path('M-78 6Q-84 -10 -66 -12Q-44 -12 -34 -20Q-20 -38 8 -36Q40 -30 40 0Q38 28 10 24Q-20 14 -44 20L-72 20Q-80 14 -78 6Z', a, o) +
    path('M-68 19L-63 32L-56 19ZM-46 19L-42 28L-37 17ZM-24 16L-20 25L-14 15Z', w, `stroke="${k}" stroke-width="1.800"`) +
    `<circle cx="-68" cy="-2" r="3.600" fill="${k}"/>` + path('M-28 -14Q-10 -26 8 -14Q-6 -2 -22 -4Z', w, `stroke="${k}" stroke-width="2.600"`) + `<circle cx="-9" cy="-11" r="4.600" fill="${k}"/>` + path('M-34 -20Q-10 -40 14 -20Q-8 -28 -30 -14Z', b, `stroke="${k}" stroke-width="2.200"`) +
    line('M-74 -4Q-104 -30 -92 -56Q-86 -68 -100 -80', k, 5.5) + line('M-74 -4Q-104 -30 -92 -56Q-86 -68 -100 -80', b, 2.6) + line('M-70 10Q-110 18 -112 50Q-112 66 -126 72', k, 5.5) + line('M-70 10Q-110 18 -112 50Q-112 66 -126 72', b, 2.6);
}
const dragonHead = (ink) => dragonJaw(ink) + dragonTop(ink);

// ── lettering ───────────────────────────────────────────────────────
/** Name brushed down the side, on a slash of ink. */
const name = (t, x, y, size, ink, { step = 0.98, turn = 0, fill, edge } = {}) => g(`translate(${x} ${y}) rotate(${turn})`, [...t].map((c, i) => `<text y="${f(i * size * step)}" text-anchor="middle" font-family="Brush" font-size="${size}" fill="${edge ?? ink.k}" stroke="${edge ?? ink.k}" stroke-width="${f(size * 0.16)}" stroke-linejoin="round">${c}</text>`).join('') + [...t].map((c, i) => `<text y="${f(i * size * step)}" text-anchor="middle" font-family="Brush" font-size="${size}" fill="${fill ?? ink.w}">${c}</text>`).join(''));
const swash = (pts, w, c, o = 1) => path(stroke(pts, w, { rough: 7, n: 26 }), c, `opacity="${o}"`);

const ink = (gr, k, w, a, b) => ({ g: gr, k, w, a, b });
const frame = (i, s, extra = '') => `<svg viewBox="0 0 480 300" role="img" ${extra}><rect width="480" height="300" fill="${i.g}"/>${s}</svg>`;

// ── the six ─────────────────────────────────────────────────────────
const hole = (x, y, r, i, tilt = 0) => g(`translate(${x} ${y}) rotate(${tilt})`, [1, 0.8, 0.6].map((q, n) => `<ellipse rx="${f(r * q * 1.25)}" ry="${f(r * q * 0.62)}" fill="${[i.a, i.b, i.k][n]}" ${n ? '' : `stroke="${i.k}" stroke-width="3"`}/>`).join('') + [0, 1, 2, 3].map((n) => line(`M${f(Math.cos(n * 1.57) * r * 1.2)} ${f(Math.sin(n * 1.57) * r * 0.6)}Q${f(Math.cos(n * 1.57 + 0.9) * r)} ${f(Math.sin(n * 1.57 + 0.9) * r * 0.5)} ${f(Math.cos(n * 1.57 + 1.7) * r * 0.62)} ${f(Math.sin(n * 1.57 + 1.7) * r * 0.31)}`, i.w, 2.4)).join(''));

const ART = [];
{
  const i = ink('#2b2f77', '#0f1033', '#fdeed0', '#58b7c9', '#f0b63a');
  ART.push(['闪身步', 'Flash Step', 'The cue ball drops through one hole and comes out of another.', frame(i,
    swash([[-20, 250], [160, 216], [330, 226], [500, 176]], [20, 74, 58, 8], i.k, 0.55) + swash([[-20, 96], [180, 74], [360, 92], [500, 60]], [4, 26, 34, 4], i.a, 0.35) +
    g('translate(318 178) scale(1.18)', master(POSE.flash, i, { flat: '#3c449a' })) + g('translate(262 178) scale(1.18)', master(POSE.flash, i, { flat: '#4a62ae' })) +
    g('translate(202 178) scale(1.18)', master(POSE.flash, i)) +
    hole(62, 254, 40, i) + hole(398, 78, 40, i, -8) + trail([[398, 78], [420, 52], [440, 22]], 14, i.b) + ball(438, 30, 17, 0, i) + name('闪身步', 54, 70, 66, i, { fill: i.w }))]);
}
{
  const i = ink('#2f8a63', '#0c2a20', '#fff3da', '#d8321f', '#f2c230');
  const burst = [[330, 40, 3], [372, 26, 9], [446, 52, 5], [462, 130, 12], [456, 214, 2], [418, 268, 7], [344, 276, 14], [292, 232, 1]];
  ART.push(['浪子踢球', 'Prodigal Kick', 'One boot and the cue ball grows huge, then rolls over the rack.', frame(i,
    rays(362, 152, 22, i.k, 0.22) + burst.map(([x, y]) => trail([[362 + (x - 362) * 0.5, 152 + (y - 152) * 0.5], [x, y]], 16, i.b)).join('') +
    swash([[120, 290], [230, 256], [292, 200], [308, 170]], [2, 26, 34, 10], i.w, 0.85) +
    `<circle cx="362" cy="152" r="83" fill="${i.w}" stroke="${i.k}" stroke-width="6"/>` + path('M362 69A83 83 0 0 1 384 232A98 98 0 0 0 362 69Z', i.k, 'opacity="0.16"') + `<circle cx="384" cy="136" r="13" fill="#d8321f"/><circle cx="330" cy="196" r="9" fill="#d8321f"/>` + line('M300 128Q308 98 336 88', '#ffffff', 9) +
    burst.map(([x, y, n], j) => ball(x, y, 15, n, { ...i, tilt: j * 31 - 60 })).join('') + g('translate(188 180) scale(1.12)', master(POSE.kick, i)) + name('浪子踢球', 42, 60, 60, i, { fill: i.b }))]);
}
{
  const i = ink('#c8452b', '#2a0d08', '#ffeccb', '#f0b63a', '#8a4326');
  ART.push(['狗熊哆嗦毛', 'Bear Shakes its Fur', 'The table shakes, cracks in half, and every ball goes somewhere.', frame(i,
    rays(300, 150, 26, i.a, 0.55) + g('translate(300 128) scale(1.12)', bear(i)) +
    path('M100 300L118 262L150 272L176 240L212 258L240 236L282 262L318 238L352 262L392 244L424 270L462 250L480 262V300Z', i.w, `stroke="${i.k}" stroke-width="4" stroke-linejoin="round"`) + path('M150 300L176 262L212 280L240 258L282 284L318 262L352 284L392 266L424 292L440 300Z', i.k) +
    line('M196 40Q184 52 190 66M176 60Q166 72 172 84M412 40Q424 52 418 66M434 60Q444 72 438 84', i.w, 5) +
    g('translate(178 160) scale(1.1)', master(POSE.bear, { ...i, a: '#3a7f86', b: '#f0b63a' })) + [[120, 232, 6], [392, 214, 11], [444, 172, 4], [262, 246, 9], [340, 30, 1]].map(([x, y, n], j) => ball(x, y, 14, n, { ...i, tilt: j * 44 })).join('') + name('狗熊哆嗦毛', 48, 56, 54, i, { fill: i.a }))]);
}
{
  const i = ink('#e9b44a', '#2a1608', '#fff3da', '#d8321f', '#2f9a6a');
  ART.push(['摇头晃脑', 'Shake the Head', 'Lion heads sway on the rails and the table tilts the way you push it.', frame(i,
    rays(270, 170, 24, i.w, 0.45) + g('rotate(-7 270 250)', path('M110 246H470L500 300H76Z', '#23755a', `stroke="${i.k}" stroke-width="5"`) + path('M104 236H474V252H104Z', '#5a3420', `stroke="${i.k}" stroke-width="4"`) + [[178, 272, 3], [240, 284, 10], [330, 270, 5], [404, 282, 15]].map(([x, y, n]) => trail([[x + 44, y - 2], [x, y]], 13, i.w) + ball(x, y, 12, n, i)).join('')) +
    g('translate(140 104) rotate(-16) scale(0.86)', lion(i)) + g('translate(412 88) rotate(13) scale(0.86)', lion(i, -1)) +
    g('translate(278 168) scale(1.08)', master(POSE.sway, { ...i, a: '#2f63a8', b: '#d8321f' })) + line('M252 52Q276 34 304 46M246 40Q276 16 314 34', i.k, 4) + name('摇头晃脑', 44, 62, 60, i, { fill: i.w, edge: '#8c1518' }))]);
}
{
  const i = ink('#5a2a6b', '#1f0b29', '#fbe9d0', '#e8762a', '#7fd0c0');
  ART.push(['跟蝎子招手', 'Wave to the Scorpion', 'It waves back. Balls near its pocket roll in.', frame(i,
    swash([[90, 40], [250, 20], [420, 60], [500, 130]], [6, 60, 70, 20], i.k, 0.45) + path('M300 300Q306 214 390 210Q474 214 480 300Z', '#3d2414', `stroke="${i.k}" stroke-width="4"`) + `<ellipse cx="390" cy="272" rx="66" ry="34" fill="${i.k}"/>` + line('M330 262A66 34 0 0 1 450 262', '#c9a45c', 5) +
    g('translate(390 122) scale(0.98)', scorpion(i)) + [[250, 262, 6, 300, 210], [300, 288, 13, 262, 306], [470, 230, 1, 486, 180]].map(([x, y, n, px, py]) => trail([[px, py], [(x + px) / 2 + 6, (y + py) / 2], [x, y]], 13, i.b) + ball(x, y, 14, n, i)).join('') +
    g('translate(196 176) scale(1.15)', master(POSE.sting, { ...i, a: '#2f8a86', b: '#e8762a' })) + line('M186 34Q174 26 164 32M182 20Q166 10 152 18', i.w, 4) + name('跟蝎子招手', 46, 56, 54, i, { fill: i.a }))]);
}
{
  const i = ink('#16746f', '#062a2b', '#fff3da', '#d8321f', '#f0a02c');
  const th = [[498, 262], [420, 286], [352, 238], [402, 176], [462, 206], [430, 268], [330, 282], [250, 262], [190, 284], [132, 262], [146, 214], [214, 176], [246, 120]];
  ART.push(['猴子绕花线', 'Monkey Weaves the Thread', 'Draw a line and the cue ball follows it.', frame(i,
    rays(374, 92, 20, i.k, 0.25) + g('translate(382 92) scale(1.16)', monkey(i)) + path(stroke(curve(th, 14), [7, 9, 8, 9, 7], { straight: true }), i.k) + g('translate(214 176) scale(1.15)', master(POSE.weave, { ...i, a: '#e5e0c4', b: '#d8321f' })) +
    line('M' + curve(th.slice(0, 10), 14).map((p) => p.map(f).join(' ')).join('L'), '#ffd34d', 5) + [[352, 238, 4], [462, 206, 9], [330, 282, 7], [190, 284, 11]].map(([x, y, n]) => ball(x, y, 15, n, i)).join('') + ball(462, 274, 15, 0, i) + name('猴子绕花线', 46, 56, 54, i, { fill: '#ffd34d' }))]);
}

{
  const i = ink('#7fb7c4', '#132830', '#fff6e2', '#d8321f', '#f3a9a0');
  const m = '#3f7480';
  ART.push(['隔山打牛', 'Hit the Cow Across the Mountain', 'The ball you hit stays put. The one behind it takes the whole blow.', frame(i,
    rays(258, 176, 22, i.w, 0.32) + path('M190 300L262 96L286 128L300 112L372 300Z', m, `stroke="${i.k}" stroke-width="5" stroke-linejoin="round"`) + path('M262 96L286 128L300 112L318 160L300 148L286 170L268 146L248 162L240 158Z', i.w, `stroke="${i.k}" stroke-width="4" stroke-linejoin="round"`) +
    [0, 1, 2].map((n) => line(`M${222 + n * 13} ${168 - n * 4}Q${236 + n * 14} 190 ${222 + n * 13} ${212 + n * 4}`, i.w, 5 - n)).join('') + trail([[322, 188], [352, 158], [386, 122]], 54, '#f2c230') + line('M330 214L362 190M312 160L340 128', i.w, 5) +
    path('M0 300V280Q120 266 210 286L480 280V300Z', i.k) + ball(208, 274, 14, 8, i) + trail([[330, 272], [386, 262], [444, 244]], 16, i.w) + ball(446, 243, 15, 3, { ...i, tilt: 24 }) +
    g('translate(392 110) rotate(-20) scale(0.74)', cow(i)) + g('translate(138 182) scale(1.1)', master(POSE.palm, { ...i, a: '#8a2f5c', b: '#f2c230' })) + name('隔山打牛', 42, 60, 58, i, { fill: i.w, edge: '#8a2f5c' }))]);
}

{
  const i = ink('#3a2466', '#0b0716', '#ffeccb', '#d8321f', '#f0b63a');
  const body = [[-30, 250], [40, 292], [128, 250], [150, 170], [214, 128], [286, 168], [280, 244], [344, 276], [420, 226], [404, 150], [356, 104]];
  ART.push(['北方盘龙', 'Coiling Dragon of the North', 'It chases the pearl you hold and eats every ball on the way.', frame(i,
    `<circle cx="300" cy="140" r="128" fill="#53379a"/><circle cx="300" cy="140" r="98" fill="#6a49b8"/>` + rays(300, 140, 26, i.b, 0.16) + dragon(i, body, 54) + g('translate(338 84) scale(1.06)', dragonHead(i)) +
    [[216, 40, 3], [176, 84, 9], [262, 28, 5], [196, 128, 12]].map(([x, y, n], j) => ball(x, y, 15, n, { ...i, tilt: j * 40 - 50 })).join('') +
    path('M226 104Q214 82 228 68Q228 80 238 76Q236 60 250 52Q250 70 262 78Q272 92 262 106Z', i.b, `stroke="${i.k}" stroke-width="3.600"`) + `<circle cx="244" cy="102" r="17" fill="#fff" stroke="${i.k}" stroke-width="4"/>` + line('M236 98Q238 92 245 91', '#9fd8e8', 4) +
    name('北方盘龙', 48, 62, 60, i, { fill: i.b }))]);
}

// ── the poster ──────────────────────────────────────────────────────
const P = ink('#27306b', '#10102a', '#ffeed2', '#e0402a', '#f3c64a');
const poster = `<svg viewBox="0 0 250 262" role="img" aria-label="Wuxia poster"><rect width="250" height="262" fill="${P.g}"/>` + rays(125, 108, 26, P.k, 0.35, 300) +
  `<circle cx="125" cy="104" r="86" fill="${P.b}" stroke="${P.k}" stroke-width="3"/>` + path('M-10 262V214L30 178L58 204L92 168L126 208L164 172L196 206L228 180L262 214V262Z', '#46509a') + path('M-10 270V236L40 212L84 238L130 214L176 240L222 216L262 238V270Z', P.k) +
  line('M14 206L236 40', P.k, 11) + line('M14 206L236 40', '#c98d4a', 6) + line('M202 65.500L236 40', P.w, 6) + line('M232 43L237 39.200', '#4b8ec2', 7) +
  g('translate(126 128) scale(0.98)', master(POSE.leap, { ...P, a: P.w, b: P.a, w: '#ffdcb0' })) +
  [[32, 60, 3], [214, 128, 9], [54, 232, 5], [196, 226, 14]].map(([x, y, n], j) => ball(x, y, 13, n, { ...P, tilt: j * 40 - 40 })).join('') + name('武侠', 222, 176, 0.1, P) + '</svg>';

// ── the finish ──────────────────────────────────────────────────────
const F = ink('#1b1330', '#0b0716', '#ffeccb', '#d8321f', '#f0b63a');
const cloud = (x, y, s, c) => g(`translate(${x} ${y}) scale(${s})`, path('M-60 20Q-78 18 -76 2Q-72 -14 -54 -12Q-50 -34 -26 -32Q-8 -46 12 -32Q34 -40 42 -18Q66 -20 68 2Q68 20 50 20Z', c, `stroke="${F.k}" stroke-width="4"`) + line('M-40 6Q-34 -10 -20 -4Q-12 4 -22 8M10 4Q18 -14 34 -6Q42 4 30 8', F.k, 3));
const finish = `<svg viewBox="0 0 720 360" role="img" aria-label="Dragon finish over the table"><rect width="720" height="360" fill="${F.g}"/>` + table(150, 84, 1.66, []) + rays(360, 180, 30, F.b, 0.12, 560) +
  dragon(F, [[30, 340], [110, 236], [60, 130], [170, 60], [300, 130], [360, 236], [500, 270], [600, 190], [560, 96]], 66) + g('translate(540 88) scale(1.24)', dragonHead(F)) +
  [[250, 220, 12, 214, 262], [300, 270, 3, 270, 316], [420, 160, 6, 380, 180], [448, 210, 9, 414, 240], [396, 112, 1, 352, 118]].map(([x, y, n, px, py]) => trail([[px, py], [x, y]], 15, F.b) + ball(x, y, 14, n, F)).join('') +
  cloud(90, 330, 1.15, F.w) + cloud(650, 326, 1.3, F.w) + cloud(330, 346, 0.9, F.w) + cloud(660, 40, 0.7, F.w) + '</svg>';

// ── the table, from above ───────────────────────────────────────────
function table(x, y, s, inner) {
  const W = 254, H = 127;
  const pk = [[0, 0], [127, -3], [254, 0], [0, 127], [127, 130], [254, 127]];
  return g(`translate(${x} ${y}) scale(${s})`, `<rect x="-15" y="-15" width="${W + 30}" height="${H + 30}" rx="6" fill="#3d2414" stroke="#0b0716" stroke-width="2"/><rect x="-5" y="-5" width="${W + 10}" height="${H + 10}" rx="2" fill="#175840"/><rect width="${W}" height="${H}" fill="#23755a"/>` + pk.map(([a, b]) => `<circle cx="${a}" cy="${b}" r="7.600" fill="#0a0807" stroke="#c9a45c" stroke-width="1.600"/>`).join('') + inner.join(''));
}
const flyers = (list, r = 3.8) => list.map(([x, y, n, px, py]) => trail([[px, py], [(x + px) / 2 + 2, (y + py) / 2 - 2], [x, y]], 4, '#ffd98a') + ball(x, y, r, n, { k: '#10102a', w: '#fff3da' })).join('');
const pocketRing = (x, y) => [14, 10].map((r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#ffd34d" stroke-width="1.400"/>`).join('') + Array.from({ length: 7 }, (_, i) => { const [a, b] = go([x, y], i * 51, 18), [c, d] = go([x, y], i * 51, 23); return line(`M${f(a)} ${f(b)}L${f(c)} ${f(d)}`, '#ffd34d', 1.2); }).join('');
const crackL = [[-16, 60], [20, 70], [38, 56], [70, 72], [92, 58], [120, 74], [148, 56], [176, 72], [206, 58], [232, 72], [270, 60]];
const half = (up) => { const e = crackL.map((p) => p.join(' ')).join('L'); return up ? `M-20 -20H274V60L${[...crackL].reverse().map((p) => p.join(' ')).join('L')}Z` : `M${e}L274 150H-20Z`; };
const T1 = `<svg viewBox="0 0 330 205" role="img" aria-label="Bear Shakes its Fur on the table"><defs><clipPath id="up"><path d="${half(true)}"/></clipPath><clipPath id="dn"><path d="${half(false)}"/></clipPath></defs><rect width="330" height="205" fill="#0b0907"/>` +
  g('translate(38 28) rotate(-3 127 60)', `<g clip-path="url(#up)">${table(0, 0, 1, [])}</g>`) + g('translate(38 46) rotate(3 127 60)', `<g clip-path="url(#dn)">${table(0, 0, 1, [])}</g>`) +
  g('translate(38 37)', line('M' + crackL.map((p) => p.join(' ')).join('L'), '#ff8a4a', 2.4, 'opacity="0.9"') + flyers([[40, 22, 3, 90, 50], [86, 12, 11, 104, 48], [150, 20, 5, 130, 52], [206, 30, 9, 160, 52], [58, 104, 2, 100, 74], [122, 112, 14, 122, 80], [178, 100, 7, 146, 76], [226, 110, 1, 176, 82], [120, 34, 8, 120, 58]]) + ball(98, 90, 3.8, 0) + pocketRing(0, -10) + pocketRing(254, 138)) + '</svg>';
const T2 = `<svg viewBox="0 0 330 205" role="img" aria-label="Prodigal Kick on the table"><rect width="330" height="205" fill="#0b0907"/>` +
  g('translate(38 39)', table(0, 0, 1, []) + path(stroke([[10, 66], [60, 64], [112, 63]], [10, 56, 78]), '#fff3da', 'opacity="0.22"') + flyers([[212, 14, 3, 172, 44], [236, 40, 9, 186, 56], [240, 84, 5, 186, 72], [208, 112, 12, 172, 84], [178, 8, 1, 158, 30], [174, 118, 7, 156, 98], [220, 62, 8, 186, 64]]) + `<circle cx="130" cy="63" r="42" fill="#fff3da" stroke="#10102a" stroke-width="2.600"/>` + path('M130 21A42 42 0 0 1 141 104A50 50 0 0 0 130 21Z', '#10102a', 'opacity="0.16"') + '<circle cx="142" cy="55" r="6.500" fill="#d8321f"/><circle cx="114" cy="86" r="4.500" fill="#d8321f"/>' + line('M99 50Q103 36 118 31', '#ffffff', 4.5) + pocketRing(254, 0) + pocketRing(254, 127)) + '</svg>';

// ── page ────────────────────────────────────────────────────────────
const b64 = (p) => readFileSync(new URL(p, import.meta.url)).toString('base64');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Wuxia art, first pass</title><style>
@font-face{font-family:Brush;src:url(data:font/woff2;base64,${b64('./MaShanZheng.woff2')})}
@font-face{font-family:Bebas;src:url(data:font/woff2;base64,${b64('./Bebas.woff2')})}
*{box-sizing:border-box}svg{display:block;width:100%}figure{margin:0}
.w{display:grid;gap:28px}
.top{display:grid;grid-template-columns:230px 1fr;gap:20px;align-items:start}
.bill{position:relative;color:${P.w};text-align:center;rotate:-1.4deg;overflow:hidden;background:${P.g};box-shadow:inset 0 0 0 5px ${P.g},inset 0 0 0 7px ${P.w};clip-path:polygon(0 .6%,12% 0,31% .7%,55% 0,78% .6%,100% 0,99.3% 22%,100% 41%,99.2% 66%,100% 99.4%,83% 100%,61% 99.3%,38% 100%,17% 99.4%,0 100%,.7% 74%,0 52%,.8% 27%)}
.bill div{background:${P.k};margin:0 7px 7px;padding:12px 14px 14px}.bill b{display:block;font:400 74px/.84 Bebas;text-shadow:3px 3px 0 ${P.a}}.bill span{display:block;margin-top:8px;font-size:13px;line-height:17px}
.moves{display:grid;grid-template-columns:1fr 1fr;gap:22px 16px}
.side{display:grid;gap:14px}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
figcaption{margin-top:7px;font-size:13px;line-height:18px;color:var(--muted-foreground,#888)}figcaption b{color:var(--foreground,#eee);font-weight:600}
@media(max-width:560px){.top,.moves,.two{grid-template-columns:1fr}.bill{width:230px;margin:auto}}
</style></head><body><div class="w">
<div class="top"><div class="bill">${poster}<div><b>Wuxia</b><span>One table, a few shots, and six moves nobody should know.</span></div></div>
<div class="side"><figure>${finish}<figcaption><b>The finish.</b> The dragon takes whatever is left when you win.</figcaption></figure>
<div class="two"><figure>${T1}<figcaption><b>On the table:</b> Bear Shakes its Fur</figcaption></figure><figure>${T2}<figcaption><b>On the table:</b> Prodigal Kick</figcaption></figure></div></div></div>
<div class="moves">${ART.map(([, n, t, s]) => `<figure>${s}<figcaption><b>${n}.</b> ${t}</figcaption></figure>`).join('')}</div>
</div></body></html>`;
writeFileSync(new URL('./wuxia-art.html', import.meta.url), html);
console.log(html.length);

// ── files for the game: public/wuxia ────────────────────────────────
const out = new URL('../../../../public/wuxia/', import.meta.url);
mkdirSync(out, { recursive: true });
/** The name is set by the page, over the picture: an svg in an <img> cannot use the page's fonts. */
const save = (file, svg) => writeFileSync(new URL(`${file}.svg`, out), svg.replace(/<text[^>]*font-family="Brush"[^>]*>.<\/text>/g, '').replaceAll('font-family="Bebas"', 'font-family="Impact,Arial Narrow,sans-serif"').replace(/<svg viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="$1 $2 $3 $4" width="$3" height="$4"'));
['flash', 'kick', 'bear', 'sway', 'scorpion', 'monkey', 'cow', 'dragon'].forEach((id, n) => save(id, ART[n][3]));
save('poster', poster);
// what stands on the table while a move plays
const sprite = (file, box, s) => save(`on-${file}`, `<svg viewBox="${box}">${s}</svg>`);
sprite('lion', '-66 -66 132 156', lion(ink('', '#2a1608', '#fff3da', '#d8321f', '#2f9a6a')));
sprite('bear', '-156 -86 312 290', bear(ink('', '#2a0d08', '#ffeccb', '#f0b63a', '#8a4326')));
sprite('scorpion', '-110 -126 220 276', scorpion(ink('', '#1f0b29', '#fbe9d0', '#e8762a', '#7fd0c0')));
sprite('monkey', '-70 -72 140 130', monkey(ink('', '#062a2b', '#fff3da', '#d8321f', '#f0a02c')));
{
  // Flash Step: the dodging monk, and what is left of him where he just was
  const i = ink('', '#0f1033', '#fdeed0', '#58b7c9', '#f0b63a');
  sprite('monk', '-100 -125 200 225', master(POSE.flash, i));
  sprite('monk-a', '-100 -125 200 225', master(POSE.flash, i, { flat: '#58d3ea' }));
  sprite('monk-b', '-100 -125 200 225', master(POSE.flash, i, { flat: '#f0506e' }));
}
{
  // Shake the Head: the monk who rides the cue ball, and the two others you see of him
  const i = ink('', '#0f1033', '#fdeed0', '#2f63a8', '#d8321f');
  sprite('drunk', '-110 -125 220 235', master(POSE.sway, i));
  sprite('drunk-a', '-110 -125 220 235', master(POSE.sway, i, { flat: '#58d3ea' }));
  sprite('drunk-b', '-110 -125 220 235', master(POSE.sway, i, { flat: '#f0506e' }));
}
sprite('cow', '-122 -98 258 178', cow(ink('', '#132830', '#fff6e2', '#d8321f', '#f3a9a0')));
// a leg from the left, its toe at 0 0
sprite('foot', '-250 -70 256 110', (() => {
  const k = '#0c2a20', o = `stroke="${k}" stroke-width="5" stroke-linejoin="round"`;
  return path('M-250 -52L-140 -40L-128 12L-250 34Z', '#d8321f', o) + path('M-150 -40L-74 -30L-66 14L-142 18Z', '#fff3da', o) + line('M-126 -36L-134 16M-104 -33L-108 16', k, 3) +
    path('M-84 -34Q-60 -34 -50 -20Q-22 -14 -4 -4Q4 4 0 14L-96 22Q-104 -10 -84 -34Z', k, o) + path('M-98 18L0 10Q4 20 -4 26L-92 32Q-102 28 -98 18Z', '#fff3da', o);
})());
for (const [file, s] of [['jaw', dragonJaw(F)], ['head', dragonTop(F)]]) sprite(`dragon-${file}`, '-130 -106 226 196', s);
