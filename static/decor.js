// ───────── Décor de l'accueil : une nuit au bord du lac du temple ─────────
// Hanoï la nuit : les pitons calcaires dans la brume, la lune et sa traînée sur le lac,
// la pagode sur son îlot, le pont rouge, le saule pleureur, les lotus, les lanternes.
//
// Tout est PEINT par ce fichier dans des <canvas>, un par plan de profondeur (pour la
// parallaxe de spectacle.js). On peint une fois au chargement, puis seulement si la
// largeur change. Seuls bougent ensuite : les reflets du lac (une image sur deux),
// et quelques éléments en CSS (nuages, brume, lanternes, lucioles, saule).
// Moins d'animations demandées → le décor est peint, mais rien ne bouge.
//
// Repère de dessin : la scène fait 520 unités de haut ; u = position horizontale par
// rapport au CENTRE de l'écran, v = hauteur depuis le haut. Une unité = H / 520 pixels.

(function () {
'use strict';

// Repères de la scène en cours (chaque scène a les siens : voir « Les scènes », en bas)
let SCENE_H = 520;            // hauteur de la scène, en unités
let HORIZON = 372;            // rive lointaine : le lac commence ici
let WATER_ISLE = 404;         // ligne d'eau de l'îlot et du pont
let TEMPLE_U = 430;           // centre du monument principal
let TEMPLE_K = 1;             // son échelle (plus petite sur un écran étroit, voir layoutTemple)
const LANTERN_K = 1.22;       // taille des lanternes de pierre

// ═════════ Hasard reproductible, bruit, couleurs ═════════
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function noise1(seed) {
  const r = rng(seed), T = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) T[i] = r();
  return x => {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    const a = T[i & 1023], b = T[(i + 1) & 1023];
    return a + (b - a) * u;
  };
}
function fbm1(n, x, oct = 4) {
  let s = 0, a = .5, f = 1, t = 0;
  for (let o = 0; o < oct; o++) { s += a * n(x * f); t += a; a *= .5; f *= 2.07; }
  return s / t;
}
function noise2(seed) {
  const r = rng(seed), N = 256, T = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) T[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) * N, y1 = ((yi + 1) & 255) * N;
    const a = T[y0 + x0], b = T[y0 + x1], c = T[y1 + x0], d = T[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function fbm2(n, x, y, oct = 5) {
  let s = 0, a = .5, f = 1, t = 0;
  for (let o = 0; o < oct; o++) { s += a * n(x * f + o * 17.3, y * f - o * 9.1); t += a; a *= .5; f *= 2.03; }
  return s / t;
}
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
function hex(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgba(h, a) { const [r, g, b] = hex(h); return `rgba(${r},${g},${b},${a})`; }
function mix(h1, h2, t) {
  const a = hex(h1), b = hex(h2);
  return '#' + a.map((x, i) => Math.round(lerp(x, b[i], t)).toString(16).padStart(2, '0')).join('');
}

// ═════════ Géométrie et plans ═════════
// L'état de la scène en cours de peinture ou d'animation. use(S) charge une scène,
// keep() y range ce qui a changé : les fonctions de peinture travaillent sur « la scène en cours ».
let G = null;                 // géométrie courante
let L = {};                   // plans : nom → { el, ctx, x, y, w, h, dpr }
let LIGHTS = [];              // sources de lumière (fenêtres, lanternes) : pour l'éclairage et les reflets
let litCount = Infinity;      // pendant l'ouverture, les fenêtres s'allument une à une
let lake = null;              // le lac de la scène (reflets animés)
let HOST = null, CUR = null;  // l'élément qui contient la scène, la scène elle-même

function use(S) {
  CUR = S; HOST = S.host; G = S.G; L = S.L; LIGHTS = S.LIGHTS; litCount = S.litCount; lake = S.lake;
  ({ SCENE_H, HORIZON, WATER_ISLE = 0, TEMPLE_U = 1e6 } = S.cfg);
  TEMPLE_K = 1;
  if (S.G && S.G.templeU != null) { TEMPLE_U = S.G.templeU; TEMPLE_K = S.G.templeK; }
}
// Sur un écran étroit (téléphone, tablette), la pagode se rapproche du bord droit et rapetisse :
// elle reste visible, à droite du plateau, au lieu de sortir de l'écran.
function layoutTemple() {
  const base = CUR.cfg.TEMPLE_U;
  if (base == null || base > 1e5) return;
  const k = clamp(.5 + .5 * (G.half - 230) / 330, .5, 1);
  // marge à droite : la place de la poignée « Joue au Hanoï » (sur téléphone, c'est un bouton en bas :
  // le toit peut alors déborder un peu du bord)
  const margin = G.W > 600 ? 50 / G.s : -8;
  G.templeK = TEMPLE_K = k;
  G.templeU = TEMPLE_U = Math.min(base, G.half - 110 * k - margin);
}
// Un point du dessin de la pagode (fait à l'échelle 1) → sa place dans la scène
function templePt(u, v) {
  const b = WATER_ISLE;          // l'échelle part de la ligne d'eau : l'îlot reste posé sur le lac
  return [TEMPLE_U + (u - TEMPLE_U) * TEMPLE_K, b + (v - b) * TEMPLE_K];
}
function templeFrame(c) {
  const b = WATER_ISLE;
  c.translate(TEMPLE_U, b); c.scale(TEMPLE_K, TEMPLE_K); c.translate(-TEMPLE_U, -b);
}
function keep() { if (CUR) { CUR.G = G; CUR.litCount = litCount; CUR.lake = lake; } }
window.decorAmbiance = () => Object.assign({}, typeof AMBIANCE === 'object' ? AMBIANCE : {});

function geometry(host) {
  let W = host.clientWidth, H = host.clientHeight;
  if (!W) {                                 // onglet encore caché : on peint d'avance à la taille prévue
    W = document.documentElement.clientWidth;
    H = parseFloat(getComputedStyle(host).height) || 0;
  }
  const s = H / SCENE_H;
  return { W, H, s, half: W / 2 / s };
}

// Crée (ou recale) un plan : un <canvas> couvrant [u0,u1] × [v0,v1], à la profondeur `depth`.
function plane(name, depth, u0, v0, u1, v1, dprCap, pad = 28) {
  const g = G, hero = HOST;
  let P = L[name];
  if (!P) {
    const el = document.createElement('canvas');
    el.className = 'scene-layer scene-' + name;
    el.dataset.depth = depth;
    el.setAttribute('aria-hidden', 'true');
    hero.insertBefore(el, hero.querySelector('.hero2-title'));
    P = L[name] = { el, ctx: el.getContext('2d', /sky$/.test(name) ? { willReadFrequently: true } : undefined) };
  }
  const x = Math.max(-pad, g.W / 2 + u0 * g.s), x1 = Math.min(g.W + pad, g.W / 2 + u1 * g.s);
  const y = v0 * g.s, w = Math.max(1, x1 - x), h = (v1 - v0) * g.s;
  const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
  Object.assign(P, { x, y, w, h, dpr, empty: x1 - x < 2 });
  P.el.width = Math.max(1, Math.round(w * dpr));
  P.el.height = Math.max(1, Math.round(h * dpr));
  Object.assign(P.el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  P.ctx.setTransform(1, 0, 0, 1, 0, 0);
  P.ctx.clearRect(0, 0, P.el.width, P.el.height);
  toUnits(P);
  return P;
}
// Repère « unités de scène » pour un plan
function toUnits(P) {
  P.ctx.setTransform(P.dpr * G.s, 0, 0, P.dpr * G.s, P.dpr * (G.W / 2 - P.x), -P.dpr * P.y);
}
// Un conteneur DOM (lanternes qui se balancent, lucioles) qui suit un plan
function fxBox(name, depth, P) {
  const hero = HOST;
  let el = hero.querySelector('.scene-fx-' + name);
  if (!el) {
    el = document.createElement('div');
    el.className = 'scene-layer scene-fx scene-fx-' + name;
    el.dataset.depth = depth;
    el.setAttribute('aria-hidden', 'true');
    hero.insertBefore(el, hero.querySelector('.hero2-title'));
  }
  el.innerHTML = '';
  Object.assign(el.style, { left: P.x + 'px', top: P.y + 'px', width: P.w + 'px', height: P.h + 'px' });
  return el;
}
const px = (P, u) => G.W / 2 + u * G.s - P.x;     // position dans un plan, en pixels CSS
const py = (P, v) => v * G.s - P.y;

// Ellipse douce (dégradé radial étiré)
function softEllipse(c, x, y, rx, ry, color, a, rot = 0) {
  c.save();
  c.translate(x, y); c.rotate(rot); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, rgba(color, a)); g.addColorStop(.55, rgba(color, a * .45)); g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g;
  c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill();
  c.restore();
}
function glow(c, x, y, r, color, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, a)); g.addColorStop(.3, rgba(color, a * .4)); g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}
// Une image basse résolution calculée pixel par pixel, puis étirée sur le plan (brumes, voie lactée)
function lowRes(P, step, fn, op) {
  const cw = Math.ceil(P.w / step), ch = Math.ceil(P.h / step);
  const off = document.createElement('canvas');
  off.width = cw; off.height = ch;
  const oc = off.getContext('2d'), img = oc.createImageData(cw, ch), d = img.data;
  for (let j = 0; j < ch; j++) {
    const v = (P.y + (j + .5) * step) / G.s;
    for (let i = 0; i < cw; i++) {
      const u = (P.x + (i + .5) * step - G.W / 2) / G.s;
      const c = fn(u, v);
      if (!c) continue;
      const k = (j * cw + i) * 4;
      d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = c[3];
    }
  }
  oc.putImageData(img, 0, 0);
  const c = P.ctx;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  if (op) c.globalCompositeOperation = op;
  c.drawImage(off, 0, 0, cw * step * P.dpr, ch * step * P.dpr);
  c.restore();
}
// Léger grain : supprime les « marches » des grands dégradés sombres
function dither(P, amount = 3) {
  const c = P.ctx, w = P.el.width, h = P.el.height;
  const img = c.getImageData(0, 0, w, h), d = img.data;
  let seed = 12345;
  for (let k = 0; k < d.length; k += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = ((seed >> 8) & 255) / 255 - .5;
    d[k] += n * amount; d[k + 1] += n * amount; d[k + 2] += n * amount;
  }
  c.putImageData(img, 0, 0);
}

// ═════════ Le ciel : dégradé, voie lactée, étoiles ═════════
function paintSky() {
  const g = G, P = plane('sky', .04, -g.half - 30, -16, g.half + 30, HORIZON + 30, 1);
  const c = P.ctx, U0 = -g.half - 40, U1 = g.half + 40;
  const sky = c.createLinearGradient(0, -16, 0, HORIZON + 30);
  sky.addColorStop(0, '#04051a');
  sky.addColorStop(.28, '#0a0a2c');
  sky.addColorStop(.55, '#161346');
  sky.addColorStop(.78, '#272060');
  sky.addColorStop(.93, '#433273');
  sky.addColorStop(1, '#53397a');
  c.fillStyle = sky; c.fillRect(U0, -16, U1 - U0, HORIZON + 50);
  // le ciel s'éclaircit autour de la lune
  const mg = c.createRadialGradient(g.moonU, g.moonV, 0, g.moonU, g.moonV, 560);
  mg.addColorStop(0, 'rgba(176,166,240,.26)'); mg.addColorStop(.35, 'rgba(140,130,225,.10)'); mg.addColorStop(1, 'rgba(120,110,210,0)');
  c.fillStyle = mg; c.fillRect(U0, -16, U1 - U0, HORIZON + 50);
  // halos à l'horizon (lanternes du temple, lumières de la ville…)
  for (const [u, v, rx, ry, col, a] of CUR.cfg.glows || []) {
    if (u === 'temple') softEllipse(c, TEMPLE_U - 40 * TEMPLE_K, HORIZON + v, rx * (.4 + .6 * TEMPLE_K), ry, col, a);
    else softEllipse(c, u, HORIZON + v, rx, ry, col, a);
  }
  // l'accueil commence au crépuscule : le couchant rougeoie encore, le haut du ciel est plus clair
  const dusk = g.dusk || 0;
  if (dusk > 0) {
    const ag = c.createLinearGradient(0, HORIZON + 20, 0, -20);
    ag.addColorStop(0, `rgba(255,160,110,${(.62 * dusk).toFixed(3)})`);
    ag.addColorStop(.25, `rgba(240,120,140,${(.42 * dusk).toFixed(3)})`);
    ag.addColorStop(.6, `rgba(150,100,190,${(.22 * dusk).toFixed(3)})`);
    ag.addColorStop(1, 'rgba(90,80,170,0)');
    c.fillStyle = ag; c.fillRect(U0, -16, U1 - U0, HORIZON + 50);
    c.fillStyle = `rgba(80,66,150,${(.2 * dusk).toFixed(3)})`; c.fillRect(U0, -16, U1 - U0, HORIZON + 50);
    softEllipse(c, g.half * .55, HORIZON + 4, 520, 150, '#ffb07a', .45 * dusk);   // le soleil vient de se coucher
  }

  // voie lactée : une bande de nuages d'étoiles traversée de poussières sombres
  const nA = noise2(31), nB = noise2(57);
  const ax = 60, ay = -110, bx = 1050, by = 460;
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
  const band = (u, v) => {
    const t = ((u - ax) * dx + (v - ay) * dy) / (len * len);
    const dist = (u - ax) * nx + (v - ay) * ny + (fbm2(nA, t * 5, 3.3, 3) - .5) * 70;
    return { m: Math.exp(-Math.pow(dist / (58 + 34 * fbm2(nA, t * 3, 8.1, 2)), 2)), t };
  };
  const moonFade = (u, v) => smooth(90, 430, Math.hypot(u - g.moonU, v - g.moonV));
  const horizonFade = v => 1 - smooth(HORIZON - 122, HORIZON + 10, v);
  const grain = rng(4242);
  if (CUR.cfg.milky !== false) lowRes(P, 2, (u, v) => {
    const { m } = band(u, v);
    if (m < .02) return null;
    const cl = fbm2(nA, u * .02, v * .02, 5), dust = fbm2(nB, u * .028, v * .028, 4);
    let val = m * (.3 + .9 * Math.pow(cl, 1.6)) * (1 - .8 * smooth(.48, .64, dust) * clamp(m * 1.8));
    val *= horizonFade(v) * moonFade(u, v) * (.7 + .6 * grain()) * (1 - .85 * dusk);
    if (val <= .01) return null;
    const warm = clamp((cl - .45) * 2.2) * m;
    return [lerp(196, 255, warm), lerp(204, 232, warm), lerp(255, 214, warm), Math.min(255, val * 62)];
  });
  // la poussière d'étoiles minuscules qui fait le grain de la voie lactée
  for (let i = 0; i < (CUR.cfg.milky === false ? 0 : 1400); i++) {
    const u = lerp(U0, U1, grain()), v = grain() * (HORIZON - 30);
    const { m } = band(u, v);
    if (grain() > m * horizonFade(v) * moonFade(u, v)) continue;
    c.fillStyle = `rgba(225,230,255,${.18 + grain() * .4})`;
    const rr = .22 + grain() * .3;
    c.fillRect(u - rr, v - rr, rr * 2, rr * 2);
  }

  // étoiles : beaucoup de minuscules, quelques brillantes ; plus nombreuses dans la voie lactée,
  // rares près de la lune (éblouissement) et près de l'horizon (brume)
  const r = rng(97);
  const COLS = ['#c9d6ff', '#dfe6ff', '#ffffff', '#fff4e2', '#ffe0b6', '#ffcaa0'];
  const n = Math.round((U1 - U0) * HORIZON / 620 * (CUR.cfg.stars || 1));
  for (let i = 0; i < n; i++) {
    const u = lerp(U0, U1, r()), v = r() * (HORIZON - 20);
    const keep = (.32 + 1.5 * band(u, v).m) * horizonFade(v) * (.15 + .85 * moonFade(u, v)) * (1 - .55 * dusk);
    if (r() > keep) continue;
    const big = Math.pow(r(), 9);
    const rad = .32 + big * 1.9, a = .3 + .7 * r() * (.55 + .45 * horizonFade(v));
    const col = COLS[Math.floor(r() * COLS.length)];
    if (rad < .75) {
      c.fillStyle = rgba(col, a * .9);
      c.fillRect(u - rad, v - rad, rad * 2, rad * 2);
    } else {
      glow(c, u, v, rad * 3.6, col, a * .55);
      c.fillStyle = rgba('#ffffff', Math.min(1, a + .1));
      c.beginPath(); c.arc(u, v, rad * .55, 0, Math.PI * 2); c.fill();
    }
  }
  dither(P, 3.2);
}

// ═════════ La lune ═════════
function paintMoon() {
  const g = G, R = g.moonR || CUR.cfg.moonR || 34, cu = g.moonU, cv = g.moonV, warm = !!(g.moonWarm || CUR.cfg.moonWarm);
  const P = plane('moon', .18, cu - 240, cv - 240, cu + 240, cv + 240, 2);
  if (P.empty) return;
  const c = P.ctx;
  // halo : la lumière diffusée par l'air humide
  const h = c.createRadialGradient(cu, cv, R * .9, cu, cv, 240);
  h.addColorStop(0, 'rgba(255,246,222,.42)');
  h.addColorStop(.1, 'rgba(255,240,210,.20)');
  h.addColorStop(.3, 'rgba(200,190,250,.08)');
  h.addColorStop(1, 'rgba(180,170,240,0)');
  c.fillStyle = h; c.fillRect(cu - 240, cv - 240, 480, 480);
  // le disque, assombri sur les bords
  c.save();
  c.beginPath(); c.arc(cu, cv, R, 0, Math.PI * 2); c.clip();
  const d = c.createRadialGradient(cu - R * .25, cv - R * .25, 0, cu, cv, R * 1.05);
  if (warm) { d.addColorStop(0, '#fff8de'); d.addColorStop(.6, '#ffe9b4'); d.addColorStop(.92, '#f0cf8c'); d.addColorStop(1, '#dcb36c'); }
  else { d.addColorStop(0, '#fffcf1'); d.addColorStop(.6, '#f6eed8'); d.addColorStop(.92, '#e2d7bb'); d.addColorStop(1, '#cfc3a6'); }
  c.fillStyle = d; c.fillRect(cu - R, cv - R, R * 2, R * 2);
  // les « mers » de la face visible, à leur place
  const r = rng(5), nM = noise2(77);
  const MARIA = [
    [-.46, -.04, .36, .56, .25, .30], [-.2, -.38, .30, .25, 0, .34], [.17, -.36, .17, .16, 0, .30],
    [.3, -.08, .23, .2, .4, .32], [.63, -.27, .1, .12, 0, .30], [.5, .15, .13, .18, .3, .24],
    [.3, .3, .09, .1, 0, .22], [-.14, .3, .2, .15, 0, .24], [-.42, .33, .1, .1, 0, .22], [0, -.63, .36, .08, 0, .20],
  ];
  for (const [mu, mv, rx, ry, rot, a] of MARIA) {
    for (let k = 0; k < 7; k++) {
      const ox = (r() - .5) * rx * R * .9, oy = (r() - .5) * ry * R * .9;
      softEllipse(c, cu + mu * R + ox, cv + mv * R + oy, rx * R * (.55 + r() * .5), ry * R * (.55 + r() * .5),
                  '#7f7c78', a * .55, rot);
    }
  }
  // grain de la surface
  for (let k = 0; k < 420; k++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * R;
    const x = cu + Math.cos(a) * rr, y = cv + Math.sin(a) * rr;
    const n = fbm2(nM, x * .4, y * .4, 3);
    c.fillStyle = n > .55 ? `rgba(255,255,250,${(n - .55) * .5})` : `rgba(90,86,80,${(.55 - n) * .16})`;
    c.fillRect(x, y, .7, .7);
  }
  // cratères : Tycho et ses rayons, Copernic, Kepler, et de petits cratères
  const tx = cu - .08 * R, ty = cv + .62 * R;
  c.strokeStyle = 'rgba(255,255,248,.10)'; c.lineWidth = .35;
  for (let k = 0; k < 16; k++) {
    const a = r() * Math.PI * 2, l = R * (.25 + r() * .6);
    c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx + Math.cos(a) * l, ty + Math.sin(a) * l); c.stroke();
  }
  glow(c, tx, ty, R * .09, '#ffffff', .95);
  glow(c, cu - .28 * R, cv - .12 * R, R * .07, '#ffffff', .7);
  glow(c, cu - .53 * R, cv - .1 * R, R * .05, '#ffffff', .6);
  for (let k = 0; k < 26; k++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * R * .92, cr = .4 + r() * 1.3;
    const x = cu + Math.cos(a) * rr, y = cv + Math.sin(a) * rr;
    c.fillStyle = 'rgba(95,90,82,.20)'; c.beginPath(); c.arc(x - .25, y - .25, cr, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,246,.22)'; c.beginPath(); c.arc(x + .3, y + .3, cr * .8, 0, Math.PI * 2); c.fill();
  }
  // presque pleine : une ombre très douce sur le bord droit
  const t = c.createLinearGradient(cu + R * .2, 0, cu + R, 0);
  t.addColorStop(0, 'rgba(40,36,80,0)'); t.addColorStop(1, 'rgba(40,36,80,.34)');
  c.fillStyle = t; c.fillRect(cu - R, cv - R, R * 2, R * 2);
  c.restore();
  // bord lumineux
  glow(c, cu, cv, R * 1.6, warm ? '#ffe2a0' : '#fff6dc', warm ? .3 : .22);
}

// ═════════ Nuages fins éclairés par la lune (ils dérivent lentement, en CSS) ═════════
function paintClouds() {
  const g = G, cl = CUR.cfg.clouds || { v0: 40, v1: 250, a: 150, b: 84, k: 1 };
  const P = plane('clouds', .2, -g.half - 110, cl.v0, g.half + 110, cl.v1, 1, 110 * G.s);
  const nC = noise2(141), nS = noise2(167);
  lowRes(P, 3, (u, v) => {
    const band = (Math.exp(-Math.pow((v - cl.a) / 48, 2)) + .45 * Math.exp(-Math.pow((v - cl.b) / 20, 2))) * cl.k;
    const n = fbm2(nC, u * .0042, v * .022, 5);
    let dens = smooth(.5, .78, n * (.62 + .62 * band));
    dens += .35 * smooth(.6, .82, fbm2(nS, u * .009, v * .07, 4)) * band;
    if (dens <= .01) return null;
    const md = Math.hypot(u - g.moonU, (v - g.moonV) * 1.3);
    const lit = Math.exp(-md / 130);
    const col = hex(mix('#3f3d86', '#fff0d0', clamp(.08 + lit * 1.25)));
    return [col[0], col[1], col[2], Math.min(255, dens * (34 + 170 * lit))];
  });
}

// ═════════ Pitons calcaires dans la brume (trois plans) ═════════
const KARST = [
  { name: 'karst1', depth: .26, seed: 11, hmin: 70, hmax: 175, gap: [20, 46], w: [16, 40], valley: [.34, 60, 520],
    body: '#2e2a74', lit: '#504ea3', shade: '#262266', haze: '#3d3483', rim: 'rgba(205,205,255,.10)', mist: .8, tex: .35 },
  { name: 'karst2', depth: .36, seed: 23, hmin: 60, hmax: 165, gap: [26, 62], w: [15, 38], valley: [.2, 90, 540],
    body: '#1d1a55', lit: '#383584', shade: '#16134a', haze: '#2d2869', rim: 'rgba(215,215,255,.14)', mist: .7, tex: .7, farPagoda: true },
  { name: 'karst3', depth: .48, seed: 37, hmin: 50, hmax: 150, gap: [34, 96], w: [17, 44], valley: [.1, 130, 590],
    body: '#100e31', lit: '#24215c', shade: '#0b0a25', haze: '#221d57', rim: 'rgba(230,225,255,.2)', mist: .52, tex: 1, shore: true },
];

function paintKarst(K) {
  const g = G, P = plane(K.name, K.depth, -g.half - 30, HORIZON - 222, g.half + 30, HORIZON + 6, 1);
  const c = P.ctx, r = rng(K.seed), n = noise1(K.seed * 7 + 3);
  const valley = u => K.valley[0] + (1 - K.valley[0]) * smooth(K.valley[1], K.valley[2], Math.abs(u));
  // derrière la pagode, les pitons proches s'effacent (elle se détache mieux sur la brume)
  const clearing = u => K.shore ? 1 - .72 * Math.exp(-Math.pow((u - TEMPLE_U) / 150, 2)) : 1;
  const towers = [];
  for (let u = -g.half - 90 + r() * 40; u < g.half + 90; u += lerp(K.gap[0], K.gap[1], r())) {
    const f = valley(u) * clearing(u);
    const h = lerp(K.hmin, K.hmax, Math.pow(r(), .7)) * f;
    // un piton = un sommet principal et parfois un ou deux épaulements
    const lobes = [{ o: 0, h: 1, w: 1 }];
    const extra = r() < .75 ? 1 + Math.floor(r() * 2) : 0;
    for (let i = 0; i < extra; i++) lobes.push({ o: (r() - .5) * 1.4, h: .42 + r() * .42, w: .4 + r() * .4 });
    towers.push({ c: u, w: lerp(K.w[0], K.w[1], r()) * (.75 + .25 * f), h, lobes,
                  p: 2.4 + r() * 2.6, q: 1.1 + r() * .9, z: r(), off: r() * 500 });
  }
  towers.sort((a, b) => a.z - b.z);
  const base = HORIZON + 4;
  for (const t of towers) {
    if (t.h < 8) continue;
    const pts = [];
    for (let k = -1.7; k <= 1.701; k += .03) {
      const x = t.c + k * t.w;
      let top = 0;
      for (const lb of t.lobes) {
        const tt = (k - lb.o) / lb.w;
        if (Math.abs(tt) < 1) top = Math.max(top, t.h * lb.h * Math.pow(1 - Math.pow(Math.abs(tt), t.p), 1 / t.q));
      }
      top = Math.max(top, (1 - smooth(0, 1.7, Math.abs(k))) * t.h * .13);      // les éboulis au pied
      let y = base - top;
      if (top > 3) {                                                              // crête dentelée de végétation
        const rough = (fbm1(n, x * .17 + t.off) - .5) * (3 + t.h * .055) + (n(x * .95 + t.off) - .5) * 1.5;
        y -= rough * smooth(3, 22, top);
      }
      pts.push([x, y]);
    }
    const path = new Path2D();
    path.moveTo(pts[0][0], base + 6);
    for (const [x, y] of pts) path.lineTo(x, y);
    path.lineTo(pts[pts.length - 1][0], base + 6);
    path.closePath();
    const hz = (1 - t.z) * .3;
    const litLeft = t.c > g.moonU;
    c.save(); c.translate(litLeft ? -.7 : .7, -.7); c.fillStyle = K.rim; c.fill(path); c.restore();
    const lit = mix(K.lit, K.haze, hz), body = mix(K.body, K.haze, hz), shade = mix(K.shade, K.haze, hz);
    const gr = c.createLinearGradient(t.c - t.w * .9, 0, t.c + t.w * .9, 0);
    gr.addColorStop(0, litLeft ? lit : shade); gr.addColorStop(.42, body); gr.addColorStop(1, litLeft ? shade : lit);
    c.fillStyle = gr; c.fill(path);
    // la lune éclaire davantage le haut des pitons
    const vg = c.createLinearGradient(0, base - t.h, 0, base);
    vg.addColorStop(0, rgba(K.lit, .28)); vg.addColorStop(.45, rgba(K.lit, 0)); vg.addColorStop(1, rgba('#05041a', .25));
    c.fillStyle = vg; c.fill(path);
    // falaises : fines coulées claires du côté de la lune
    c.save(); c.clip(path);
    c.strokeStyle = rgba('#c9c6ff', .05 + .05 * K.tex); c.lineWidth = .55;
    for (let i = 0; i < t.w / 3; i++) {
      const x = t.c + (litLeft ? -1 : 1) * r() * t.w * .9, y = base - t.h * (.15 + r() * .7);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - .5) * 2.5, y + 6 + r() * 26); c.stroke();
    }
    c.restore();
  }
  // texture de la jungle sur les parois : des touffes sombres et des feuilles éclairées
  if (K.tex) {
    const nT = noise2(K.seed * 13), nL = noise2(K.seed * 29);
    lowRes(P, 2, (u, v) => {
      const d = smooth(.46, .78, fbm2(nT, u * .085, v * .085, 4));
      const l = smooth(.6, .82, fbm2(nL, u * .14, v * .14, 3));
      if (l > d) return [150, 146, 235, l * 46 * K.tex];
      return [4, 3, 22, d * 120 * K.tex];
    }, 'source-atop');
  }
  // au crépuscule (accueil, premiers niveaux), les pitons lointains prennent la lumière du couchant
  const dusk = (CUR.name === 'home' && g.dusk) || 0;
  if (dusk > 0 && !K.shore) {
    c.save(); c.globalCompositeOperation = 'source-atop';
    const wg = c.createLinearGradient(0, HORIZON - 222, 0, HORIZON);
    wg.addColorStop(0, `rgba(255,150,130,${(.34 * dusk * (K.farPagoda ? .6 : 1)).toFixed(3)})`);
    wg.addColorStop(1, `rgba(220,110,150,${(.16 * dusk).toFixed(3)})`);
    c.fillStyle = wg; c.fillRect(-g.half - 40, HORIZON - 222, 2 * g.half + 80, 230);
    c.restore();
  }
  // brume au pied des pitons
  const mg = c.createLinearGradient(0, HORIZON - 84, 0, HORIZON + 4);
  mg.addColorStop(0, rgba(K.haze, 0)); mg.addColorStop(.6, rgba(K.haze, K.mist * .55)); mg.addColorStop(1, rgba(K.haze, K.mist));
  c.fillStyle = mg; c.fillRect(-g.half - 40, HORIZON - 86, 2 * g.half + 80, 96);
  for (let i = 0; i < 28; i++) {
    softEllipse(c, lerp(-g.half, g.half, r()), HORIZON - 8 - r() * 60, 50 + r() * 160, 4 + r() * 10,
                '#8f89d6', .07 + r() * .12);
  }
  if (K.farPagoda) farPagoda(c);
  if (K.shore) farShore(c, r);
}

// Petite pagode lointaine, à gauche, sur sa colline
function farPagoda(c) {
  const u = -Math.min(300, G.half - 150), base = 328;
  if (u > -150) return;
  c.fillStyle = '#1f1c55';
  c.beginPath(); c.moveTo(u - 90, HORIZON); c.quadraticCurveTo(u - 40, base - 6, u, base - 4);
  c.quadraticCurveTo(u + 46, base - 6, u + 96, HORIZON); c.fill();
  const tiers = [[34, 12], [27, 10], [21, 9], [16, 8]];
  let y = base - 4;
  c.fillStyle = '#26225f';
  for (const [bw, bh] of tiers) {
    c.fillRect(u - bw / 2, y - bh, bw, bh);
    const rw = bw / 2 + 9, ye = y - bh + 2;
    c.beginPath(); c.moveTo(u - rw, ye - 4); c.quadraticCurveTo(u - rw + 6, ye, u, ye);
    c.quadraticCurveTo(u + rw - 6, ye, u + rw, ye - 4); c.lineTo(u + bw * .3, ye - 6); c.lineTo(u - bw * .3, ye - 6); c.fill();
    y = ye - 5;
  }
  c.fillRect(u - .6, y - 9, 1.2, 9);
  c.fillStyle = 'rgba(255,200,120,.75)';
  [[0, base - 10], [-8, base - 10], [8, base - 10], [0, base - 21], [0, base - 31]].forEach(([dx, yy]) => c.fillRect(u + dx - .9, yy - 1.4, 1.8, 2.6));
  glow(c, u, base - 18, 22, '#ffb36b', .12);
  // un voile de brume par-dessus : elle est loin
  softEllipse(c, u, base + 4, 110, 18, '#3b3480', .35);
}

// La rive lointaine : une ligne d'arbres et les lumières d'un village
function farShore(c, r) {
  const g = G, n = noise1(404);
  c.fillStyle = '#0b0a24';
  c.beginPath(); c.moveTo(-g.half - 40, HORIZON + 6);
  for (let u = -g.half - 40; u <= g.half + 40; u += 2) {
    const tree = Math.max(0, fbm1(n, u * .09) - .45) * 14;
    c.lineTo(u, HORIZON - 2.5 - tree - fbm1(n, u * .02 + 50) * 4);
  }
  c.lineTo(g.half + 40, HORIZON + 6); c.closePath(); c.fill();
  for (let i = 0; i < 34; i++) {
    const u = lerp(-g.half, g.half, r());
    if (Math.abs(u) < 150 || Math.abs(u - TEMPLE_U) < 160) continue;
    const v = HORIZON - 1.5 - r() * 3, col = r() < .7 ? '#ffcf8a' : '#ffae6a';
    glow(c, u, v, 4.5, col, .35);
    c.fillStyle = rgba(col, .95); c.fillRect(u - .5, v - .5, 1, 1);
    LIGHTS.push({ u, v, w: 1.2, col, axis: HORIZON, far: true, idx: -1 });
  }
}

// ═════════ La pagode, son îlot, le pont rouge ═════════
const TIERS = [
  { bw: 148, bh: 50, ov: 36, up: 16, rh: 20 },
  { bw: 120, bh: 36, ov: 32, up: 15, rh: 18 },
  { bw: 98, bh: 31, ov: 28, up: 14, rh: 16 },
  { bw: 80, bh: 27, ov: 25, up: 13, rh: 15 },
  { bw: 64, bh: 23, ov: 22, up: 12, rh: 14 },
];

function pagodaPlan(cx, baseV) {
  const plan = { tiers: [], windows: [], lanterns: [] };
  let y0 = baseV - 17;
  TIERS.forEach((T, i) => {
    const next = TIERS[i + 1];
    const ye = y0 - T.bh + 5, yr = ye - T.rh;
    const tier = Object.assign({ i, y0, top: y0 - T.bh, ye, yr, rw: T.bw / 2 + T.ov,
                                 ridge: next ? next.bw / 2 + 4 : 11 }, T);
    plan.tiers.push(tier);
    // fenêtres (la porte en bas), éclairées de bas en haut pendant l'ouverture
    const wins = i === 0 ? [[0, 24, 32, true], [-46, 14, 18], [46, 14, 18]]
               : i === 1 ? [[0, 15, 17], [-34, 10, 14], [34, 10, 14]]
               : i === 2 ? [[0, 13, 15], [-26, 8, 12], [26, 8, 12]]
               : [[0, 12 - (i - 3) * 2, 14 - (i - 3) * 2]];
    for (const [dx, w, h, door] of wins) {
      const top = door ? y0 - h : tier.top + (T.bh - h) / 2 + 4;
      plan.windows.push({ u: cx + dx, v: top, w, h, door: !!door, tier: i });
    }
    if (i <= 2) {
      plan.lanterns.push({ u: cx - tier.rw + 3, v: ye - T.up + 5, tier: i });
      plan.lanterns.push({ u: cx + tier.rw - 3, v: ye - T.up + 5, tier: i });
    }
    y0 = yr + 4;
  });
  plan.spire = { u: cx, v: y0 - 4 };
  return plan;
}

function roofPath(cx, T) {
  const p = new Path2D(), L0 = cx - T.rw, R0 = cx + T.rw;
  p.moveTo(L0, T.ye - T.up);
  p.quadraticCurveTo(L0 + 16, T.ye + 1, L0 + 34, T.ye + 1);
  p.lineTo(R0 - 34, T.ye + 1);
  p.quadraticCurveTo(R0 - 16, T.ye + 1, R0, T.ye - T.up);
  p.quadraticCurveTo(R0 - 22, T.ye - 6, cx + T.ridge, T.yr);
  p.lineTo(cx - T.ridge, T.yr);
  p.quadraticCurveTo(L0 + 22, T.ye - 6, L0, T.ye - T.up);
  p.closePath();
  return p;
}

function drawPagoda(c, plan, cx, baseV) {
  // socle de pierre à deux degrés, et ses marches
  const stone = (x, y, w, h) => {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#4c4880'); g.addColorStop(.5, '#353166'); g.addColorStop(1, '#221f4c');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(210,205,255,.22)'; c.fillRect(x, y, w, .8);
    c.fillStyle = 'rgba(0,0,20,.35)'; c.fillRect(x, y + h - 1, w, 1);
  };
  stone(cx - 100, baseV - 9, 200, 9);
  stone(cx - 86, baseV - 17, 172, 8);
  for (let k = 0; k < 3; k++) stone(cx - 20 + k * 2.5, baseV - 6 - k * 4 + 6, 40 - k * 5, 4);

  for (const T of plan.tiers) {
    const x0 = cx - T.bw / 2;
    // le corps laqué, plus clair du côté de la lune
    const bg = c.createLinearGradient(x0, 0, x0 + T.bw, 0);
    bg.addColorStop(0, '#7a302d'); bg.addColorStop(.35, '#62221f'); bg.addColorStop(1, '#2f0f12');
    c.fillStyle = bg; c.fillRect(x0, T.top, T.bw, T.bh);
    // colonnes
    const ncol = T.i === 0 ? 6 : 4;
    for (let k = 0; k <= ncol; k++) {
      const x = x0 + 3 + k * (T.bw - 6) / ncol;
      c.fillStyle = '#250a0d'; c.fillRect(x - 1.6, T.top, 3.2, T.bh);
      c.fillStyle = 'rgba(255,190,160,.14)'; c.fillRect(x - 1.6, T.top, .8, T.bh);
    }
    // veinage du bois laqué
    for (let k = 0; k < T.bw / 2.2; k++) {
      const x = x0 + (k + .5) * 2.2;
      c.fillStyle = k % 3 ? 'rgba(0,0,0,.06)' : 'rgba(255,200,170,.04)';
      c.fillRect(x, T.top + 4, .6, T.bh - 4);
    }
    // poutre et frise sous le toit
    c.fillStyle = '#3b1214'; c.fillRect(x0 - 2, T.top, T.bw + 4, 4);
    c.fillStyle = 'rgba(232,180,90,.35)'; c.fillRect(x0 - 2, T.top + 4, T.bw + 4, .7);
    // garde-corps des étages
    if (T.i > 0) {
      const yb = T.y0 - 7;
      c.fillStyle = '#4a1517'; c.fillRect(x0 - 4, yb, T.bw + 8, 2.2);
      c.fillStyle = 'rgba(255,200,170,.25)'; c.fillRect(x0 - 4, yb, T.bw + 8, .6);
      c.fillStyle = '#2c0b0e';
      for (let x = x0 - 2; x < x0 + T.bw + 3; x += 4) c.fillRect(x, yb + 2, 1, 5);
    }
    // l'ombre portée du toit sur le mur
    const sh = c.createLinearGradient(0, T.top, 0, T.top + 16);
    sh.addColorStop(0, 'rgba(8,4,20,.75)'); sh.addColorStop(1, 'rgba(8,4,20,0)');
    c.fillStyle = sh; c.fillRect(x0, T.top, T.bw, 16);
  }
  // les fenêtres éteintes : des creux sombres dans un cadre de bois
  for (const w of plan.windows) {
    c.fillStyle = '#1c0708'; c.fillRect(w.u - w.w / 2 - 1.2, w.v - 1.2, w.w + 2.4, w.h + 2.4);
    c.fillStyle = '#0e0408'; c.fillRect(w.u - w.w / 2, w.v, w.w, w.h);
  }
  // le panneau laqué (hoành phi) au-dessus de la porte : fond noir, cadre et motifs d'or
  const T0 = plan.tiers[0], door = plan.windows[0];
  const py0 = door.v - 11;
  c.fillStyle = '#c9963c'; c.fillRect(cx - 17, py0 - 1, 34, 9);
  c.fillStyle = '#16070a'; c.fillRect(cx - 16, py0, 32, 7);
  c.fillStyle = 'rgba(240,200,110,.85)';
  for (const dx of [-10, -2.5, 5]) {
    c.fillRect(cx + dx, py0 + 1.6, 4, .6); c.fillRect(cx + dx + 1.7, py0 + 1.2, .6, 4.6);
    c.fillRect(cx + dx + .4, py0 + 3.6, 3.2, .5); c.fillRect(cx + dx, py0 + 5.2, 4, .5);
  }
  // les toits, du bas vers le haut
  for (const T of plan.tiers) {
    const p = roofPath(cx, T);
    c.save(); c.translate(-.8, -.8); c.fillStyle = 'rgba(205,200,255,.42)'; c.fill(p); c.restore();
    const rg = c.createLinearGradient(0, T.yr, 0, T.ye + 2);
    rg.addColorStop(0, '#4a4890'); rg.addColorStop(.55, '#2c2a68'); rg.addColorStop(1, '#1a1846');
    c.fillStyle = rg; c.fill(p);
    const side = c.createLinearGradient(cx - T.rw, 0, cx + T.rw, 0);
    side.addColorStop(0, 'rgba(160,160,240,.16)'); side.addColorStop(.5, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(5,4,25,.35)');
    c.fillStyle = side; c.fill(p);
    // les rangées de tuiles, qui s'évasent vers les bords
    c.save(); c.clip(p);
    const rows = Math.round(T.rw / 3.4);
    for (let k = -rows; k <= rows; k++) {
      const f = k / rows, xt = cx + f * T.ridge, xb = cx + f * (T.rw - 4);
      const yb = T.ye + 1 - Math.pow(Math.abs(f), 5) * T.up;
      c.strokeStyle = 'rgba(8,6,30,.55)'; c.lineWidth = .7;
      c.beginPath(); c.moveTo(xt, T.yr); c.quadraticCurveTo(lerp(xt, xb, .35), lerp(T.yr, yb, .65), xb, yb); c.stroke();
      c.strokeStyle = 'rgba(190,190,255,.13)'; c.lineWidth = .5;
      c.beginPath(); c.moveTo(xt + .9, T.yr); c.quadraticCurveTo(lerp(xt, xb, .35) + .9, lerp(T.yr, yb, .65), xb + .9, yb); c.stroke();
    }
    c.restore();
    // l'arête faîtière, la bordure laquée du toit
    c.fillStyle = '#5d5ba8'; c.fillRect(cx - T.ridge - 1, T.yr - 1.6, 2 * T.ridge + 2, 2.4);
    c.strokeStyle = '#7d2422'; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(cx - T.rw, T.ye - T.up);
    c.quadraticCurveTo(cx - T.rw + 16, T.ye + 1, cx - T.rw + 34, T.ye + 1); c.lineTo(cx + T.rw - 34, T.ye + 1);
    c.quadraticCurveTo(cx + T.rw - 16, T.ye + 1, cx + T.rw, T.ye - T.up); c.stroke();
    c.strokeStyle = 'rgba(240,190,100,.55)'; c.lineWidth = .6; c.stroke();
    // les pointes relevées en queue de dragon
    for (const s of [-1, 1]) {
      const x = cx + s * T.rw, y = T.ye - T.up;
      c.strokeStyle = '#5c5aa4'; c.lineWidth = 1.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - s * 6, y + 3); c.quadraticCurveTo(x + s * 2, y + 1, x + s * 1, y - 6);
      c.quadraticCurveTo(x - s * 1.5, y - 8.5, x - s * 2.6, y - 5.5); c.stroke();
      c.lineCap = 'butt';
    }
  }
  // la flèche : lotus, anneaux, joyau
  const S = plan.spire;
  c.fillStyle = '#3d3a7e';
  c.beginPath(); c.ellipse(S.u, S.v, 9, 4.5, 0, Math.PI, 0); c.fill();
  c.fillStyle = '#c9963c'; c.fillRect(S.u - 1.1, S.v - 40, 2.2, 40);
  for (let k = 0; k < 6; k++) {
    const y = S.v - 7 - k * 5, rw = 6 - k * .7;
    c.fillStyle = '#d9a54a'; c.beginPath(); c.ellipse(S.u, y, rw, 1.5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,240,200,.55)'; c.fillRect(S.u - rw, y - .6, rw * .8, .5);
  }
  const jg = c.createRadialGradient(S.u - 1.2, S.v - 45, 0, S.u, S.v - 44, 4.5);
  jg.addColorStop(0, '#fff3c4'); jg.addColorStop(.5, '#f1bd57'); jg.addColorStop(1, '#8a5d1d');
  c.fillStyle = jg; c.beginPath(); c.arc(S.u, S.v - 44, 3.6, 0, Math.PI * 2); c.fill();
  glow(c, S.u, S.v - 44, 12, '#fff0c0', .25);
}

function drawIsland(c, cx, baseV, r) {
  const n = noise1(808);
  const pts = [];
  for (let u = cx - 162; u <= cx + 142; u += 3) {
    const t = (u - (cx - 10)) / 152;
    const top = baseV + 2 - (1 - Math.pow(Math.abs(t), 2.6)) * 8 - fbm1(n, u * .11) * 7;
    pts.push([u, Math.min(WATER_ISLE, top)]);
  }
  const p = new Path2D();
  p.moveTo(cx - 166, WATER_ISLE + 1);
  pts.forEach(([x, y]) => p.lineTo(x, y));
  p.lineTo(cx + 146, WATER_ISLE + 1); p.closePath();
  const g = c.createLinearGradient(cx - 160, 0, cx + 140, 0);
  g.addColorStop(0, '#3a3674'); g.addColorStop(.45, '#24215a'); g.addColorStop(1, '#14123a');
  c.fillStyle = g; c.fill(p);
  c.save(); c.clip(p);
  for (let i = 0; i < 130; i++) {                  // rochers : facettes claires et creux sombres
    const x = cx - 160 + r() * 300, y = baseV - 8 + r() * 18;
    c.fillStyle = x < cx ? 'rgba(170,165,240,.16)' : 'rgba(5,4,24,.35)';
    c.beginPath(); c.ellipse(x, y, 2 + r() * 6, 1 + r() * 2.5, (r() - .5) * .8, 0, Math.PI * 2); c.fill();
  }
  const wl = c.createLinearGradient(0, WATER_ISLE - 5, 0, WATER_ISLE + 1);
  wl.addColorStop(0, 'rgba(5,4,24,0)'); wl.addColorStop(1, 'rgba(5,4,24,.6)');
  c.fillStyle = wl; c.fillRect(cx - 170, WATER_ISLE - 6, 320, 8);
  c.restore();
  c.fillStyle = 'rgba(200,196,255,.28)'; c.fillRect(cx - 160, WATER_ISLE - .6, 300, .6);   // la ligne d'eau mouillée
}

function drawTree(c, x, y, h, spread, r) {
  // tronc tortueux
  c.strokeStyle = '#120d26'; c.lineCap = 'round';
  c.lineWidth = 3.2;
  c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x - 6, y - h * .35, x + 8, y - h * .6, x + 2, y - h * .8); c.stroke();
  c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(x + 1, y - h * .5); c.quadraticCurveTo(x + spread * .4, y - h * .62, x + spread * .55, y - h * .78); c.stroke();
  c.beginPath(); c.moveTo(x - 1, y - h * .55); c.quadraticCurveTo(x - spread * .35, y - h * .7, x - spread * .5, y - h * .82); c.stroke();
  c.lineCap = 'butt';
  // feuillage : des grappes, éclairées en haut à gauche
  const blobs = [];
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    blobs.push([x + Math.cos(a) * spread * d, y - h * .85 + Math.sin(a) * h * .28 * d, 3 + r() * 6]);
  }
  c.fillStyle = '#0c0b28';
  blobs.forEach(([bx, by, br]) => { c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill(); });
  blobs.forEach(([bx, by, br]) => {
    c.fillStyle = 'rgba(80,90,150,.30)';
    c.beginPath(); c.arc(bx - br * .35, by - br * .4, br * .45, 0, Math.PI * 2); c.fill();
  });
  for (let i = 0; i < 60; i++) {
    const [bx, by, br] = blobs[Math.floor(r() * blobs.length)];
    c.fillStyle = 'rgba(150,160,220,.22)';
    c.fillRect(bx - br * .6 + r() * br * .5, by - br * .7 + r() * br * .5, 1, 1);
  }
}

function drawBridge(c, x0, x1, r, water = WATER_ISLE, H = 34) {
  const span = x1 - x0, deck = t => water - 3 - H * Math.sin(Math.PI * t);
  // piliers dans l'eau
  c.fillStyle = '#2a0b10';
  for (const t of [.1, .24, .38, .62, .76, .9]) {
    const x = x0 + t * span; c.fillRect(x - 1.5, deck(t), 3, water + 2 - deck(t));
  }
  // le tablier, épais, laqué de rouge
  const top = [], bot = [];
  for (let t = 0; t <= 1.0001; t += .01) { top.push([x0 + t * span, deck(t)]); bot.push([x0 + t * span, deck(t) + 5.5]); }
  const p = new Path2D(); p.moveTo(...top[0]); top.forEach(q => p.lineTo(...q)); bot.reverse().forEach(q => p.lineTo(...q)); p.closePath();
  const g = c.createLinearGradient(0, water - H - 4, 0, water);
  g.addColorStop(0, '#c63631'); g.addColorStop(1, '#7c1a1d');
  c.fillStyle = g; c.fill(p);
  c.strokeStyle = 'rgba(255,170,150,.45)'; c.lineWidth = .7;
  c.beginPath(); top.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.stroke();
  // garde-corps : poteaux et main courante
  const posts = [];
  for (let t = 0; t <= 1.0001; t += 1 / 30) posts.push([x0 + t * span, deck(t)]);
  posts.forEach(([x, y]) => {
    c.fillStyle = '#a5282a'; c.fillRect(x - .9, y - 12, 1.8, 12);
    c.fillStyle = 'rgba(255,190,170,.35)'; c.fillRect(x - .9, y - 12, .6, 12);
    c.fillStyle = '#d4a04a'; c.fillRect(x - 1.3, y - 13.4, 2.6, 1.4);
  });
  c.strokeStyle = '#b52e2e'; c.lineWidth = 1.8;
  c.beginPath(); posts.forEach(([x, y], i) => i ? c.lineTo(x, y - 12) : c.moveTo(x, y - 12)); c.stroke();
  c.strokeStyle = 'rgba(255,190,170,.4)'; c.lineWidth = .5; c.stroke();
  c.strokeStyle = '#8c2124'; c.lineWidth = 1;
  c.beginPath(); posts.forEach(([x, y], i) => i ? c.lineTo(x, y - 6) : c.moveTo(x, y - 6)); c.stroke();
  // une lanterne tous les 5 poteaux
  return posts.filter((_, i) => i % 5 === 3).map(([x, y]) => ({ u: x, v: y - 17 }));
}

function paintTemple() {
  const g = G, cx = TEMPLE_U, baseV = WATER_ISLE - 8;
  const P = plane('temple', .72, cx - 200, 90, cx + 560, WATER_ISLE + 8, 2);
  plane('lights', .72, cx - 200, 90, cx + 560, WATER_ISLE + 8, 2);
  if (P.empty) return null;
  const c = P.ctx, r = rng(2024), K = TEMPLE_K;
  const plan = pagodaPlan(cx, baseV);
  c.save(); templeFrame(c);
  drawBridge(c, cx + 118, cx + 530, r).forEach((b, i) => {
    const [u, v] = templePt(b.u, b.v);
    LIGHTS.push({ u, v, w: 2.2 * K, col: '#ffb46a', axis: WATER_ISLE, lamp: 'bridge', idx: 40 + i, k: K });
  });
  drawTree(c, cx + 120, WATER_ISLE - 4, 50, 22, r);
  drawIsland(c, cx, baseV, r);
  drawTree(c, cx - 132, WATER_ISLE - 6, 74, 34, r);
  drawPagoda(c, plan, cx, baseV);
  // lumière du temple sur les pierres de l'îlot
  c.save(); c.globalCompositeOperation = 'lighter';
  softEllipse(c, cx, baseV + 2, 90, 9, '#ff9a52', .2);
  c.restore();
  c.restore();
  plan.windows.forEach((w, i) => {
    const [u, v] = templePt(w.u, w.v + w.h / 2);
    LIGHTS.push({ u, v, w: w.w * .5 * K, col: '#ffbf6e', axis: WATER_ISLE, win: w, idx: i, k: K });
  });
  plan.lanterns.forEach((l, i) => {
    const [u, v] = templePt(l.u, l.v + 8), at = templePt(l.u, l.v);
    LIGHTS.push({ u, v, w: 2.4 * K, col: '#ff8a55', axis: WATER_ISLE, lamp: 'eave', idx: 20 + i,
                  at: { u: at[0], v: at[1] }, k: K });
  });
  L.lights.plan = plan;
  paintLights();
  return P;
}

// Les fenêtres allumées (plan séparé : pendant l'ouverture, elles s'allument une à une)
function paintLights() {
  const P = L.lights;
  if (!P || P.empty) return;
  const c = P.ctx;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, P.el.width, P.el.height); toUnits(P);
  templeFrame(c);
  for (const Lt of LIGHTS) {
    if (!Lt.win || Lt.idx >= litCount) continue;
    drawLitWindow(c, Lt.win, TIERS_TOP(Lt.win.tier), tierLit(Lt.win.tier) ? 1 : .3);
  }
  // les cinq niveaux réussis : le joyau de la flèche s'illumine
  if (homeLevel >= 5 && litCount === Infinity) {
    const S = L.lights.plan.spire;
    c.save(); c.globalCompositeOperation = 'lighter';
    glow(c, S.u, S.v - 44, 40, '#ffd27a', .55); glow(c, S.u, S.v - 44, 12, '#fff3c8', .9);
    c.restore();
  }
}
// La pagode de l'accueil suit la progression : l'étage n s'allume quand le niveau n+1 est réussi
// (les autres restent en veilleuse). La lumière des fenêtres d'ailleurs (falaise) est toujours pleine.
function tierLit(tier) { return CUR.name !== 'home' || tier < Math.max(0, homeLevel); }
function drawLitWindow(c, w, tierTop, k = 1) {
  {
    const x = w.u - w.w / 2;
    c.save(); c.globalCompositeOperation = 'lighter';
    glow(c, w.u, w.v + w.h / 2, Math.max(w.w, w.h) * 1.7, '#ff9c4a', .32 * k);
    // la lumière qui remonte sous l'avancée du toit
    softEllipse(c, w.u, tierTop + 3, w.w * 1.6, 5, '#ff9a52', .22 * k);
    c.restore();
    const pg = c.createLinearGradient(0, w.v, 0, w.v + w.h);
    if (k >= 1) { pg.addColorStop(0, '#ffd690'); pg.addColorStop(.5, '#ffe9b8'); pg.addColorStop(1, '#ffb259'); }
    else { pg.addColorStop(0, '#6e3a24'); pg.addColorStop(.5, '#8a4a28'); pg.addColorStop(1, '#5a2c1a'); }
    c.fillStyle = pg; c.fillRect(x, w.v, w.w, w.h);
    // croisillons de bois sur le papier
    c.fillStyle = 'rgba(80,25,15,.75)';
    const nx = w.door ? 4 : Math.max(2, Math.round(w.w / 5)), ny = w.door ? 6 : Math.max(2, Math.round(w.h / 5));
    for (let k = 1; k < nx; k++) c.fillRect(x + k * w.w / nx - .35, w.v, .7, w.h);
    for (let k = 1; k < ny; k++) c.fillRect(x, w.v + k * w.h / ny - .35, w.w, .7);
    if (w.door) { c.fillStyle = 'rgba(60,15,10,.85)'; c.fillRect(w.u - .6, w.v, 1.2, w.h); }
  }
}
function TIERS_TOP(i) { return L.lights.plan.tiers[i].top; }

// ═════════ Premier plan : la terrasse, les lanternes de pierre, les lotus ═════════
function drawStoneLantern(c, u, base, r) {
  const block = (x, y, w, h, lip) => {
    const g = c.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#4e4a84'); g.addColorStop(.45, '#33306a'); g.addColorStop(1, '#1a1844');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(215,210,255,.28)'; c.fillRect(x, y, w, lip ? .9 : .6);
    for (let i = 0; i < w * h / 10; i++) {
      c.fillStyle = r() < .5 ? 'rgba(0,0,20,.25)' : 'rgba(200,196,255,.10)';
      c.fillRect(x + r() * w, y + r() * h, .8, .8);
    }
  };
  block(u - 17, base - 8, 34, 8, true);
  block(u - 6.5, base - 40, 13, 32);
  block(u - 15, base - 46, 30, 6, true);
  // la boîte à lumière, ajourée
  block(u - 11, base - 66, 22, 20);
  c.fillStyle = '#1a0c08'; c.fillRect(u - 6.5, base - 62, 13, 12);
  const lg = c.createLinearGradient(0, base - 62, 0, base - 50);
  lg.addColorStop(0, '#ffe3a6'); lg.addColorStop(1, '#ffa24f');
  c.fillStyle = lg; c.fillRect(u - 5.5, base - 61, 11, 10);
  c.fillStyle = 'rgba(60,20,10,.7)'; c.fillRect(u - .4, base - 61, .8, 10);
  // le toit relevé et sa perle
  c.fillStyle = '#2c2960';
  c.beginPath(); c.moveTo(u - 21, base - 66); c.quadraticCurveTo(u - 15, base - 68, u - 9, base - 75);
  c.lineTo(u + 9, base - 75); c.quadraticCurveTo(u + 15, base - 68, u + 21, base - 66); c.closePath(); c.fill();
  c.fillStyle = 'rgba(215,210,255,.32)';
  c.beginPath(); c.moveTo(u - 21, base - 66); c.quadraticCurveTo(u - 15, base - 68, u - 9, base - 75); c.lineTo(u - 7, base - 75);
  c.quadraticCurveTo(u - 13, base - 68.5, u - 19, base - 66); c.fill();
  c.fillStyle = '#3a3676'; c.beginPath(); c.arc(u, base - 78, 3.2, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(220,215,255,.4)'; c.beginPath(); c.arc(u - 1, base - 79, 1.2, 0, Math.PI * 2); c.fill();
  c.save(); c.globalCompositeOperation = 'lighter';
  glow(c, u, base - 56, 34, '#ffa452', .38);
  c.restore();
}

function drawLotus(c, cu, cv, k, r) {
  for (let i = 0; i < 9 * k; i++) {
    const x = cu + (r() - .5) * 150 * k, y = cv + (r() - .5) * 18;
    const rx = 7 + r() * 9, ry = rx * (.24 + (y - 420) * .004);
    const a0 = r() * Math.PI * 2;
    c.fillStyle = '#123341';
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, a0 + .35, a0 + Math.PI * 2 - .05); c.lineTo(x, y); c.fill();
    c.strokeStyle = 'rgba(140,200,215,.35)'; c.lineWidth = .6;
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.85); c.stroke();
    c.fillStyle = 'rgba(0,0,15,.35)'; c.beginPath(); c.ellipse(x + 1, y + ry * .7, rx * .9, ry * .45, 0, 0, Math.PI); c.fill();
  }
  // deux fleurs de lotus
  for (let f = 0; f < 2 * k; f++) {
    const x = cu + (r() - .5) * 110 * k, y = cv - 2 + (r() - .5) * 8;
    for (let p = -3; p <= 3; p++) {
      const ang = p * .32;
      c.save(); c.translate(x, y); c.rotate(ang);
      const pg = c.createLinearGradient(0, -9, 0, 0);
      pg.addColorStop(0, '#ffd3e4'); pg.addColorStop(1, '#c4577f');
      c.fillStyle = pg;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-3.4, -5, 0, -9.5); c.quadraticCurveTo(3.4, -5, 0, 0); c.fill();
      c.restore();
    }
    c.fillStyle = '#ffe6a0'; c.beginPath(); c.arc(x, y - 2, 1.4, 0, Math.PI * 2); c.fill();
  }
}

function paintTerrace() {
  const g = G, P = plane('terrace', .9, -g.half - 30, 396, g.half + 30, SCENE_H + 14, 1.5);
  const c = P.ctx, r = rng(661), U0 = -g.half - 40, U1 = g.half + 40;
  drawLotus(c, -Math.min(520, g.half - 90), 446, 1, r);
  drawLotus(c, Math.min(560, g.half - 50), 450, .7, r);
  // le dallage, vu un peu d'en haut
  const fl = c.createLinearGradient(0, 458, 0, SCENE_H + 14);
  fl.addColorStop(0, '#24205a'); fl.addColorStop(.25, '#1b1849'); fl.addColorStop(1, '#100e30');
  c.fillStyle = fl; c.fillRect(U0, 460, U1 - U0, 80);
  const lip = c.createLinearGradient(0, 455, 0, 464);
  lip.addColorStop(0, '#57538f'); lip.addColorStop(1, '#2a2762');
  c.fillStyle = lip; c.fillRect(U0, 455, U1 - U0, 8);
  c.fillStyle = 'rgba(225,220,255,.35)'; c.fillRect(U0, 455, U1 - U0, .8);
  c.fillStyle = 'rgba(5,4,24,.55)'; c.fillRect(U0, 463, U1 - U0, 1.2);
  // chaque dalle a sa teinte
  const rowsY = [464, 474, 489, 509, SCENE_H + 14];
  for (let j = 0; j < rowsY.length - 1; j++) {
    for (let u = Math.floor(U0 / 58) * 58; u <= U1; u += 58) {
      const k = (r() - .5) * .12;
      c.fillStyle = k > 0 ? `rgba(190,186,255,${k * .55})` : `rgba(0,0,18,${-k * 1.6})`;
      const y0 = rowsY[j], y1 = rowsY[j + 1], f0 = 1 + (y0 - 464) / 70 * .75, f1 = 1 + (y1 - 464) / 70 * .75;
      c.beginPath(); c.moveTo(u * f0, y0); c.lineTo((u + 58) * f0, y0); c.lineTo((u + 58) * f1, y1); c.lineTo(u * f1, y1); c.fill();
    }
  }
  // joints : lignes de fuite et rangées
  c.strokeStyle = 'rgba(5,4,24,.45)'; c.lineWidth = .9;
  for (const y of [474, 489, 509]) { c.beginPath(); c.moveTo(U0, y); c.lineTo(U1, y); c.stroke(); }
  for (let u = Math.ceil(U0 / 58) * 58; u <= U1; u += 58) {
    c.beginPath(); c.moveTo(u, 464); c.lineTo(u * (1 + (SCENE_H + 14 - 464) / 70 * .75), SCENE_H + 14); c.stroke();
  }
  for (let u = Math.ceil(U0 / 26) * 26; u <= U1; u += 26) {
    c.strokeStyle = 'rgba(5,4,24,.3)'; c.lineWidth = .6;
    c.beginPath(); c.moveTo(u, 455); c.lineTo(u, 463); c.stroke();
  }
  for (let i = 0; i < (U1 - U0) * 1.2; i++) {        // grain de la pierre
    c.fillStyle = r() < .5 ? 'rgba(0,0,20,.22)' : 'rgba(190,186,255,.06)';
    c.fillRect(lerp(U0, U1, r()), 464 + r() * 70, .9, .9);
  }
  // reflet de lune sur la pierre, et halos chauds des lanternes
  softEllipse(c, g.moonU * .55, 470, 320, 18, '#c4beff', .13);
  softEllipse(c, g.moonU * .7, 466, 120, 6, '#e6e2ff', .12);
  const lu = g.lantern;
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const u of [-lu, lu]) softEllipse(c, u, 494, 130, 26, '#ff9e52', .16);
  softEllipse(c, 0, 500, 330, 20, '#ffb45e', .06);
  c.restore();
  if (g.lanterns) for (const u of [-lu, lu]) {
    c.save(); c.translate(u, 499); c.scale(LANTERN_K, LANTERN_K); drawStoneLantern(c, 0, 0, r); c.restore();
  }
  return P;
}

// ═════════ Le saule pleureur qui encadre la scène à gauche ═════════
function paintWillow() {
  const g = G, edge = -g.half;
  const P = plane('willow', 1.12, edge - 40, -24, edge + 215, 330, 1.5);
  if (g.half < 520 || P.empty) { P.el.style.display = 'none'; return; }
  P.el.style.display = '';
  const c = P.ctx, r = rng(313);
  // la branche maîtresse, qui entre par le haut
  c.strokeStyle = '#060515'; c.lineCap = 'round';
  c.lineWidth = 9; c.beginPath(); c.moveTo(edge - 40, -14); c.quadraticCurveTo(edge + 70, -4, edge + 180, 6); c.stroke();
  c.lineWidth = 4; c.beginPath(); c.moveTo(edge + 40, -6); c.quadraticCurveTo(edge + 110, 14, edge + 150, 28); c.stroke();
  c.lineWidth = 3; c.beginPath(); c.moveTo(edge + 10, -10); c.quadraticCurveTo(edge + 30, 20, edge + 46, 40); c.stroke();
  for (let s = 0; s < 46; s++) {
    const back = s < 14;                              // rameaux en retrait, voilés par la nuit
    const x0 = edge - 30 + Math.pow(r(), .75) * 210;
    const y0 = -8 + (x0 - edge) * .08 + r() * 24;
    const len = (330 - (x0 - edge) * 1.1) * (.45 + r() * .55);
    if (len < 40) continue;
    const bend = (r() - .35) * 24, sway = (r() - .5) * 10;
    const pts = [];
    for (let t = 0; t <= 1.0001; t += .015) {
      pts.push([x0 + bend * Math.sin(t * Math.PI * .9) + sway * t * t, y0 + t * len]);
    }
    const ink = back ? 'rgba(14,12,40,.75)' : '#06050f';
    c.strokeStyle = ink; c.lineWidth = .55;
    c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.stroke();
    for (let i = 3; i < pts.length; i++) {
      if (r() < .3) continue;
      const [x, y] = pts[i], side = i % 2 ? 1 : -1, ang = side * (.38 + r() * .4) + .05;
      const sz = .75 + (1 - i / pts.length) * .45 + r() * .2;
      c.save(); c.translate(x, y); c.rotate(ang);
      if (!back && side > 0 && r() < .7) {
        c.fillStyle = 'rgba(120,114,205,.42)';
        c.beginPath(); c.ellipse(.5, 2.7 * sz, .62 * sz, 2.8 * sz, 0, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = ink;
      c.beginPath(); c.ellipse(0, 2.7 * sz, .62 * sz, 2.8 * sz, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
  }
  c.lineCap = 'butt';
}

// ═════════ Le lac : reflets, traînée de lune, lumières qui tremblent ═════════
function prepareLake() {
  const g = G;
  const P = plane('lake', .6, -g.half - 30, HORIZON, g.half + 30, SCENE_H + 14, 1.25);
  // Le reflet « au repos » est préparé une fois ; chaque image le redessine par bandes décalées.
  const src = document.createElement('canvas');
  src.width = P.el.width; src.height = P.el.height;
  const s = src.getContext('2d');
  const flip = (layer, axis) => {
    if (!layer || layer.empty) return;
    s.save();
    s.setTransform(P.dpr, 0, 0, -P.dpr, -P.x * P.dpr, (2 * axis * g.s - P.y) * P.dpr);
    s.drawImage(layer.el, layer.x, layer.y, layer.w, layer.h);
    s.restore();
  };
  // fond de l'eau
  s.fillStyle = '#0b0a27'; s.fillRect(0, 0, src.width, src.height);
  for (const [name, axis, clip] of CUR.cfg.reflect) {
    const layer = L[name];
    if (!layer || layer.empty) continue;
    s.save();
    if (clip) { s.beginPath(); s.rect(0, (axis * g.s - P.y) * P.dpr, src.width, src.height); s.clip(); }
    flip(layer, axis);
    s.restore();
  }
  // l'eau reflète moins près de nous (et plus sombre), davantage au loin, vers l'horizon
  const dk = s.createLinearGradient(0, 0, 0, src.height);
  dk.addColorStop(0, 'rgba(14,12,44,.30)'); dk.addColorStop(.35, 'rgba(10,9,34,.55)'); dk.addColorStop(1, 'rgba(6,5,22,.82)');
  s.fillStyle = dk; s.fillRect(0, 0, src.width, src.height);
  // le reflet flou de la lune : une colonne de lumière qui s'élargit vers nous
  s.save(); toUnits({ ctx: s, dpr: P.dpr, x: P.x, y: P.y });
  s.globalCompositeOperation = 'lighter';
  softEllipse(s, g.moonU, HORIZON + 46, 34, 70, '#fff1cc', .16);
  softEllipse(s, g.moonU, HORIZON + 30, 14, 40, '#fff6dc', .14);
  s.restore();
  // une ligne claire de brume à l'horizon
  const hz = s.createLinearGradient(0, 0, 0, 8 * g.s * P.dpr);
  hz.addColorStop(0, 'rgba(150,140,220,.28)'); hz.addColorStop(1, 'rgba(150,140,220,0)');
  s.fillStyle = hz; s.fillRect(0, 0, src.width, 8 * g.s * P.dpr);
  // les éclats de la traînée de lune
  const r = rng(888), glints = [];
  for (let i = 0; i < 340; i++) {
    const v = HORIZON + 1.5 + Math.pow(r(), 1.4) * (SCENE_H - HORIZON - 8);
    const spread = 4 + (v - HORIZON) * .8;
    const u = g.moonU + (r() + r() + r() - 1.5) * spread;
    glints.push({ u, v, len: .8 + (v - HORIZON) * .075 * (.4 + r()), ph: r() * 6.28, sp: .7 + r() * 2.8,
                  a: (.35 + .65 * r()) * (1 - .35 * Math.abs(u - g.moonU) / spread) });
  }
  // et quelques éclats du ciel, partout sur le lac
  for (let i = 0; i < 70; i++) {
    const v = HORIZON + 3 + r() * (SCENE_H - HORIZON - 10);
    glints.push({ u: lerp(-g.half, g.half, r()), v, len: 1 + (v - HORIZON) * .05, ph: r() * 6.28, sp: .5 + r() * 1.5,
                  a: .12 + .2 * r(), cool: true });
  }
  lake = { P, src, glints, t0: performance.now() };
  drawLake(0);
}

function drawLake(t) {
  if (!lake) return;
  const { P, src, glints } = lake, c = P.ctx, g = G;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, P.el.width, P.el.height);
  // les vaguelettes : bandes horizontales décalées, plus amples vers nous
  const H = src.height, band = Math.max(1, Math.round(1.6 * P.dpr * g.s));
  for (let y = 0; y < H; y += band) {
    const depth = y / H;
    const amp = (.6 + 5.5 * Math.pow(depth, 1.3)) * P.dpr * g.s;
    const dx = Math.sin(y * .23 / P.dpr + t * 1.7) * amp * .6 + Math.sin(y * .071 / P.dpr - t * 1.1 + 2) * amp * .55;
    c.drawImage(src, 0, y, src.width, band, dx, y, src.width, band);
  }
  toUnits(P);
  c.save();
  c.globalCompositeOperation = 'lighter';
  // les lumières se reflètent en colonnes qui tremblent
  for (const Lt of LIGHTS) {
    if (Lt.idx >= litCount) continue;
    const v0 = 2 * Lt.axis - Lt.v, len = Lt.len || (Lt.far ? 12 : (Lt.win ? 34 : 26));
    const steps = Lt.far ? 5 : 12;
    for (let k = 0; k < steps; k++) {
      const v = v0 - 2 + k * len / steps;
      if (v < Lt.axis + 1) continue;
      const f = 1 - k / steps;
      const wob = Math.sin(v * .9 + t * 2.3 + Lt.u) * (1 + (v - HORIZON) * .03);
      const w = Lt.w * (1.2 + (1 - f) * 1.4);
      const dimmed = Lt.win && !tierLit(Lt.win.tier) ? .3 : 1;
      c.fillStyle = rgba(Lt.col, (Lt.a || (Lt.far ? .28 : .42)) * dimmed * f * (.7 + .3 * Math.sin(t * 3 + k + Lt.u)));
      c.fillRect(Lt.u - w + wob, v, w * 2, len / steps * .55);
    }
  }
  // ce qui flotte ou brille au-dessus du lac, propre à la scène (lanternes flottantes, feux d'artifice)
  if (CUR.lakeExtra) CUR.lakeExtra(c, t);
  fishFrame(c, t);
  drawRipples(c);
  // la traînée de lune : des éclats qui s'allument et s'éteignent
  for (const q of glints) {
    const b = Math.pow(Math.max(0, Math.sin(t * q.sp + q.ph)), 3) * q.a;
    if (b < .03) continue;
    const th = .45 + (q.v - HORIZON) * .007;
    if (!q.cool && b > .5) { c.fillStyle = `rgba(255,214,150,${(b - .5) * .35})`; c.fillRect(q.u - q.len * 1.6, q.v - th, q.len * 3.2, th * 3); }
    c.fillStyle = q.cool ? `rgba(170,165,255,${b * .5})` : `rgba(255,247,226,${b})`;
    c.fillRect(q.u - q.len, q.v, q.len * 2, th);
  }
  c.restore();
}

// ═════════ Toucher le décor ═════════
// Toucher l'eau fait des ondes ; toucher la lune lance une étoile filante ; de temps en temps,
// un poisson saute. (Sur la page des Défis, une lanterne de la guirlande touchée s'envole.)
function drawRipples(c) {
  const now = performance.now(), list = CUR.ripples;
  if (!list || !list.length) return;
  CUR.ripples = list.filter(rp => now - rp.t0 < 2800);
  for (const rp of CUR.ripples) {
    const age = (now - rp.t0) / 1000;
    if (age < 0) continue;
    const near = clamp((rp.v - HORIZON) / (SCENE_H - HORIZON));
    const flat = .2 + near * .16, size = (.45 + near * 1.3) * (rp.k || 1);
    for (let k = 0; k < 3; k++) {
      const a2 = age - k * .3;
      if (a2 <= 0) continue;
      const rad = a2 * 24 * size, al = Math.max(0, .68 * (1 - a2 / 2.3));
      c.strokeStyle = `rgba(225,220,255,${al.toFixed(3)})`; c.lineWidth = .6 + .5 * size;
      c.beginPath(); c.ellipse(rp.u, rp.v, rad, rad * flat, 0, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = `rgba(255,214,150,${(al * .5).toFixed(3)})`; c.lineWidth = .4 + .3 * size;
      c.beginPath(); c.ellipse(rp.u, rp.v + .8 * size, rad * .92, rad * flat * .92, 0, .15 * Math.PI, .85 * Math.PI); c.stroke();
    }
  }
}
function fishFrame(c, t) {
  if (!CUR.fish) CUR.fish = { next: t + 6 + Math.random() * 8, jump: null };
  const F = CUR.fish, g = G;
  if (!F.jump && t >= F.next) {
    const v = HORIZON + 18 + Math.random() * (SCENE_H - HORIZON - 40);
    const near = clamp((v - HORIZON) / (SCENE_H - HORIZON)), k = .5 + near * 1.2;
    const u = (Math.random() - .5) * 2 * (g.half - 40), dir = Math.random() < .5 ? -1 : 1;
    F.jump = { u, v, k, dir, t0: t };
    (CUR.ripples = CUR.ripples || []).push({ u, v, t0: performance.now(), k: .6 });
  }
  if (!F.jump) return;
  const J = F.jump, p = (t - J.t0) / 1.05;
  if (p >= 1) {
    (CUR.ripples = CUR.ripples || []).push({ u: J.u + J.dir * 20 * J.k, v: J.v, t0: performance.now(), k: .8 });
    F.jump = null; F.next = t + 9 + Math.random() * 14;
    return;
  }
  const x = J.u + J.dir * 20 * J.k * p, y = J.v - Math.sin(p * Math.PI) * 11 * J.k;
  const ang = Math.atan2(-Math.cos(p * Math.PI) * 11 * Math.PI, J.dir * 20) ;
  c.save(); c.globalCompositeOperation = 'source-over';
  c.translate(x, y); c.rotate(J.dir > 0 ? ang : Math.PI - ang); c.scale(J.k, J.k);
  c.fillStyle = '#9aa0d8';
  c.beginPath(); c.ellipse(0, 0, 3.6, 1.3, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.moveTo(-3, 0); c.lineTo(-5.4, -1.5); c.lineTo(-5.4, 1.5); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(-1.5, -1, 3, .45);
  c.restore();
  // des gouttes qui retombent
  c.fillStyle = 'rgba(220,220,255,.6)';
  for (let i = 0; i < 4; i++) c.fillRect(x - J.dir * (2 + i * 2.5) * J.k, y + (1 + i * 1.6) * J.k * p, .7 * J.k, .7 * J.k);
}
function sceneAt(S, ev) {
  const r = S.host.getBoundingClientRect();
  return { u: (ev.clientX - r.left - S.G.W / 2) / S.G.s, v: (ev.clientY - r.top) / S.G.s };
}
function shootStar(S) {
  let el = S.host.querySelector('.shooting-star');
  if (!el) {
    el = document.createElement('i');
    el.className = 'shooting-star';
    el.setAttribute('aria-hidden', 'true');
    S.host.insertBefore(el, S.host.querySelector('.fete-title, .hero2-title'));
  }
  const g = S.G, x = g.W / 2 + g.moonU * g.s, y = g.moonV * g.s;
  const right = g.moonU < 0, a = right ? 18 + Math.random() * 14 : 148 + Math.random() * 14;
  const rad = a * Math.PI / 180, len = 240 + Math.random() * 140, x0 = x + (right ? 30 : -30), y0 = y - 24;
  el.style.setProperty('--x0', (x0 - 150) + 'px'); el.style.setProperty('--y0', y0 + 'px');
  el.style.setProperty('--x1', (x0 - 150 + Math.cos(rad) * len) + 'px'); el.style.setProperty('--y1', (y0 + Math.sin(rad) * len) + 'px');
  el.style.setProperty('--a', a + 'deg');
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
}
function onSceneTouch(S, ev) {
  if (!S.G || !motionOK()) return;
  if (ev.target.closest('button, a, input, .stage-board, .intro-skip, .fete-lamp')) return;
  const { u, v } = sceneAt(S, ev);
  use(S);
  if (Math.hypot(u - G.moonU, v - G.moonV) < (G.moonR || CUR.cfg.moonR || 34) + 16) shootStar(S);
  else if (v > HORIZON + 2) { (CUR.ripples = CUR.ripples || []).push({ u, v, t0: performance.now() }); kickLake(); }
  keep();
}
function onSceneHover(S, ev) {
  if (!S.G || !motionOK()) return;
  const { u, v } = sceneAt(S, ev), cfg = S.cfg;
  const moon = Math.hypot(u - S.G.moonU, v - S.G.moonV) < (S.G.moonR || cfg.moonR || 34) + 16;
  S.host.classList.toggle('touchable', moon || v > cfg.HORIZON + 2);
}
// Une lanterne de la guirlande s'envole quand on la touche, puis revient à sa place
function lampFly(el) {
  if (!motionOK() || el.classList.contains('flying')) return;
  el.classList.add('flying');
  setTimeout(() => { el.classList.remove('flying'); el.classList.add('back'); }, 6200);
  setTimeout(() => el.classList.remove('back'), 7600);
}

let raf = null, sleeping = null;
// Une scène est animée seulement si on la voit (bon onglet, à l'écran, fenêtre visible).
function sceneVisible(S) {
  if (document.hidden || !S.host || !S.host.isConnected) return false;
  if (!S.host.offsetParent && S.name !== 'dawn') return false;
  const r = S.host.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
}
function lakeLoop(now) {
  raf = null;
  let any = false;
  for (const S of SCENES) {
    if (!S.lake || !sceneVisible(S)) continue;
    any = true;
    if (now - (S.last || 0) > 33) {
      const dt = Math.min(.1, (now - (S.last || now)) / 1000);
      S.last = now;
      use(S);
      const t = (now - lake.t0) / 1000;
      if (S.frame) S.frame(t, dt); else drawLake(t);
      if (S.rain) rainFrame(S.rain, dt);
      if (S.name === 'home' && pendingTier !== null && !HOST.classList.contains('intro-play')) tierFlash();
      keep();
    }
  }
  if (any) kickLake();
  else if (!sleeping) sleeping = setTimeout(() => { sleeping = null; kickLake(); }, 500);
}
function kickLake() { if (!raf && motionOK()) raf = requestAnimationFrame(lakeLoop); }

// ═════════ Une barque qui glisse sur le lac, lanterne à la proue ═════════
function drawBoat(c, r) {
  // coque : proue et poupe relevées, liseré de lune sur le bordé
  const hull = new Path2D();
  hull.moveTo(-40, -10); hull.quadraticCurveTo(-34, -3, -24, -2.5); hull.lineTo(26, -2.5);
  hull.quadraticCurveTo(34, -3, 38, -9); hull.quadraticCurveTo(30, 2.5, 18, 2.6); hull.lineTo(-20, 2.6);
  hull.quadraticCurveTo(-32, 2.5, -40, -10); hull.closePath();
  c.fillStyle = '#140c1e'; c.fill(hull);
  c.strokeStyle = 'rgba(205,198,255,.5)'; c.lineWidth = .6;
  c.beginPath(); c.moveTo(-40, -10); c.quadraticCurveTo(-34, -3, -24, -2.5); c.lineTo(26, -2.5); c.quadraticCurveTo(34, -3, 38, -9); c.stroke();
  // le toit de bambou tressé (mui)
  c.fillStyle = '#2b2240';
  c.beginPath(); c.moveTo(-13, -2.5); c.bezierCurveTo(-13, -13, 9, -13, 9, -2.5); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(190,180,240,.22)'; c.lineWidth = .4;
  for (let k = -11; k <= 7; k += 2.2) { c.beginPath(); c.moveTo(k, -2.5); c.quadraticCurveTo(k + .5, -9, k + 1, -10.4); c.stroke(); }
  c.strokeStyle = 'rgba(210,200,255,.4)'; c.lineWidth = .5;
  c.beginPath(); c.moveTo(-13, -3); c.bezierCurveTo(-13, -13, 9, -13, 9, -3); c.stroke();
  // le batelier debout à la poupe, et sa rame
  c.strokeStyle = '#0d0815'; c.lineWidth = 1.1; c.lineCap = 'round';
  c.beginPath(); c.moveTo(16, -24); c.lineTo(31, 6); c.stroke();
  c.fillStyle = '#0f0a18';
  c.beginPath(); c.moveTo(19, -2.5); c.lineTo(20.5, -12); c.lineTo(23.5, -12); c.lineTo(25, -2.5); c.fill();
  c.beginPath(); c.ellipse(22, -15.5, 2.6, 4.2, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(22, -20.2, 1.6, 0, Math.PI * 2); c.fill();
  // le chapeau conique (nón lá), éclairé par la lune sur sa gauche
  c.fillStyle = '#2a2448';
  c.beginPath(); c.moveTo(16.4, -20.3); c.lineTo(22, -25.4); c.lineTo(27.6, -20.3); c.closePath(); c.fill();
  c.fillStyle = 'rgba(214,206,255,.6)';
  c.beginPath(); c.moveTo(16.4, -20.3); c.lineTo(22, -25.4); c.lineTo(21, -20.6); c.closePath(); c.fill();
  // la lanterne au bout de sa perche, à la proue
  c.strokeStyle = '#120a18'; c.lineWidth = .8;
  c.beginPath(); c.moveTo(-31, -5); c.quadraticCurveTo(-34, -14, -36, -21); c.stroke();
  c.lineCap = 'butt';
  c.save(); c.globalCompositeOperation = 'lighter';
  glow(c, -36, -18, 16, '#ff9c52', .55);
  c.restore();
  const lg = c.createRadialGradient(-36.4, -18.6, 0, -36, -18, 2.6);
  lg.addColorStop(0, '#fff3cc'); lg.addColorStop(.5, '#ffad5e'); lg.addColorStop(1, '#c2402a');
  c.fillStyle = lg; c.beginPath(); c.ellipse(-36, -18, 2, 2.6, 0, 0, Math.PI * 2); c.fill();
}

// Une barque sur l'eau (son reflet, la traînée de sa lanterne), qui rame de startU à endU,
// fait demi-tour et revient (animation CSS). Dessinée proue à gauche : retournée si elle part à droite.
function paintBoatAt(name, v, startU, endU, k = 1, depth = .6, dur = 150) {
  const g = G, box = [-48 * k, -32 * k, 48 * k, 28 * k];
  const P = plane(name, depth, startU + box[0], v + box[1], startU + box[2], v + box[3], 2);
  P.el.classList.add('scene-boat');
  const hidden = Math.abs(startU) > g.half + 40 || (endU !== startU && Math.abs(endU - startU) < 30);
  P.el.style.display = hidden ? 'none' : '';
  if (hidden) return P;
  const c = P.ctx, r = rng(71), sx = endU > startU ? -k : k;
  const off = document.createElement('canvas');
  off.width = P.el.width; off.height = P.el.height;
  const o = off.getContext('2d');
  o.setTransform(P.dpr * g.s, 0, 0, P.dpr * g.s, P.dpr * (g.W / 2 - P.x), -P.dpr * P.y);
  o.translate(startU, v); o.scale(sx, k); drawBoat(o, r);
  // le reflet : la barque à l'envers, assombrie, découpée en vaguelettes
  const wl = (v * g.s - P.y) * P.dpr, band = Math.max(1, Math.round(1.4 * P.dpr * g.s * k));
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = .38;
  for (let y = 0; y < off.height - wl; y += band) {
    const dx = Math.sin(y * .5 / k) * 1.4 * P.dpr * k * (1 + y / (30 * k));
    c.drawImage(off, 0, wl - y - band, off.width, band, dx, wl + y, off.width, band);
  }
  c.restore();
  // la traînée de la lanterne sur l'eau
  c.save(); c.translate(startU, v); c.scale(sx, k); c.globalCompositeOperation = 'lighter';
  for (let j = 0; j < 9; j++) {
    c.fillStyle = `rgba(255,160,90,${.3 * (1 - j / 9)})`;
    c.fillRect(-37.5 + Math.sin(j * 1.7) * 1.2, 4 + j * 2.2, 3 + j * .35, 1);
  }
  c.restore();
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(off, 0, 0); c.restore();
  c.save(); c.translate(startU, v); c.scale(sx, k);
  c.fillStyle = 'rgba(200,195,255,.18)'; c.fillRect(-26, 3.2, 48, .5);   // la trace sous la coque
  c.restore();
  P.el.style.setProperty('--route', ((endU - startU) * g.s).toFixed(1) + 'px');
  P.el.style.setProperty('--dur', dur + 's');
  P.el.classList.toggle('boat-still', Math.abs(endU - startU) < 60);
  return P;
}
function paintBoat() {
  // celle de l'accueil rame entre le bord gauche et le plateau du jeu (demi-tour avant lui)
  const g = G;
  if (g.half < 330) { paintBoatAt('boat', 392, -g.half * .2, g.half * .48, .58, .6, 70); return; }
  const startU = -g.half + 60, endU = Math.min(-(g.lantern - 44 + 30), -g.half + 470);
  const P = paintBoatAt('boat', 424, startU, endU, 1, .6, 150);
  if (endU - startU < 30) P.el.style.display = 'none';
}

// ═════════ Ce qui bouge en CSS : brume du lac, lanternes, lucioles ═════════
function paintMist() {
  const g = G, P = plane('mist', .62, -g.half - 120, HORIZON - 42, g.half + 120, HORIZON + 68, 1, 120 * G.s);
  const nF = noise2(919), k = CUR.cfg.mist || 1;
  lowRes(P, 4, (u, v) => {
    const band = (Math.exp(-Math.pow((v - HORIZON - 4) / 16, 2)) + .5 * Math.exp(-Math.pow((v - HORIZON - 30) / 12, 2))) * k;
    const d = smooth(.45, .8, fbm2(nF, u * .006, v * .05, 4)) * band;
    if (d < .01) return null;
    const rgb = CUR.cfg.mistRGB || [150, 144, 220];
    return [rgb[0], rgb[1], rgb[2], d * 70];
  });
}

function lamps(P, box) {
  const hero = HOST;
  for (const Lt of LIGHTS) {
    if (!Lt.lamp) continue;
    const el = document.createElement('i');
    el.className = 'lamp lamp-' + Lt.lamp;
    el.style.left = px(P, Lt.u) + 'px';
    el.style.top = py(P, Lt.lamp === 'eave' ? Lt.at.v : Lt.v) + 'px';
    el.style.setProperty('--k', (G.s * (Lt.k || 1)).toFixed(3));
    el.style.setProperty('--d', (2.6 + (Lt.idx % 5) * .45).toFixed(2) + 's');
    el.style.setProperty('--delay', (-(Lt.idx % 7) * .6).toFixed(1) + 's');
    el.dataset.idx = Lt.idx;
    box.appendChild(el);
  }
  hero.classList.toggle('lamps-lit', litCount === Infinity);
}

function stoneGlows(P, box) {
  if (!G.lanterns) return;
  const lu = G.lantern;
  for (const u of [-lu, lu]) {
    const el = document.createElement('i');
    el.className = 'stone-glow';
    el.style.left = px(P, u) + 'px';
    el.style.top = py(P, 499 - 56 * LANTERN_K) + 'px';
    el.style.setProperty('--k', G.s.toFixed(3));
    box.appendChild(el);
  }
}

function fireflies(box) {
  if (!motionOK()) return;
  const r = rng(51), g = G;
  const spots = [[TEMPLE_U - 130, 340], [TEMPLE_U + 110, 360], [TEMPLE_U - 60, 380], [-g.half + 90, 260],
                 [-g.half + 150, 330], [-380, 430], [380, 430], [-250, 445], [250, 445], [TEMPLE_U + 40, 330],
                 [-470, 400], [520, 400], [-120, 440], [140, 438]];
  for (const [u, v] of spots) {
    if (Math.abs(u) > g.half) continue;
    const el = document.createElement('i');
    el.className = 'firefly';
    el.style.left = (g.W / 2 + u * g.s) + 'px';
    el.style.top = (v * g.s) + 'px';
    el.style.setProperty('--x1', ((r() - .5) * 60) + 'px');
    el.style.setProperty('--y1', ((r() - .7) * 40) + 'px');
    el.style.setProperty('--x2', ((r() - .5) * 70) + 'px');
    el.style.setProperty('--y2', ((r() - .5) * 46) + 'px');
    el.style.setProperty('--dur', (9 + r() * 9).toFixed(1) + 's');
    el.style.setProperty('--blink', (2.2 + r() * 2.6).toFixed(1) + 's');
    el.style.setProperty('--delay', (-r() * 12).toFixed(1) + 's');
    box.appendChild(el);
  }
}

// ═════════ Tout peindre ═════════
function paintHome() {
  const hero = HOST, t0 = performance.now();
  G = geometry(hero);
  layoutTemple();
  G.dusk = duskFor(homeLevel);
  hero.style.setProperty('--dusk', G.dusk.toFixed(2));
  G.moonU = -Math.min(440, G.half - 62); G.moonV = 112;
  if (G.half < 330) { G.moonU = -(G.half - 40); G.moonV = 62; G.moonR = 27; }   // téléphone : la lune monte dans le coin
  if (AMBIANCE.season === 'miautomne') { G.moonR = (G.moonR || 34) * 1.22; G.moonWarm = true; }   // la lune de la mi-automne
  // les lanternes de pierre encadrent le plateau (largeur : min(620px, 86 %), voir le CSS)
  G.lantern = Math.min(310, G.W * .43) / G.s + 44; G.lanterns = G.lantern + 26 < G.half;
  LIGHTS.length = 0;
  hero.classList.add('has-decor');
  paintSky();
  paintMoon();
  paintClouds();
  KARST.forEach(paintKarst);
  const tp = paintTemple();
  prepareLake();
  paintBoat();
  paintMist();
  const fxT = fxBox('temple', .72, L.temple);
  if (tp) lamps(tp, fxT);
  const tr = paintTerrace();
  stoneGlows(tr, fxBox('terrace', .9, tr));
  fireflies(fxBox('flies', .8, { x: 0, y: 0, w: G.W, h: G.H }));
  paintWillow();
  // l'ordre d'empilement, du fond vers l'avant
  const q = sel => hero.querySelector(sel);
  [L.sky.el, q('.stage-stars'), q('.shooting-star'), L.moon.el, L.clouds.el,
   L.karst1.el, L.karst2.el, L.karst3.el, L.lake.el, L.boat.el, L.mist.el, L.temple.el, L.lights.el, fxT,
   q('.sky-lanterns'), L.terrace.el, q('.scene-fx-terrace'), q('.scene-fx-flies'), L.willow.el, q('.intro-skip')]
    .forEach(el => el && hero.insertBefore(el, q('.hero2-title')));
  applyAmbiance(q('.intro-skip') || q('.hero2-title'));
  window._decorMs = Math.round(performance.now() - t0);
  document.dispatchEvent(new Event('decor:painted'));
}

// ═════════ La progression de l'élève dans le décor de l'accueil ═════════
let homeLevel = (() => { try { return +localStorage.getItem('hanoi_niveaux_decor') || 0; } catch (e) { return 0; } })();
let pendingTier = null;
const duskFor = n => clamp((5 - n) / 5) * .8;
let progressSynced = false;          // le premier appel (chargement de la page) synchronise sans éclat
function decorProgress(n) {
  n = clamp(n | 0, 0, 5);
  const first = !progressSynced;
  progressSynced = true;
  if (n === homeLevel) return;
  const prev = homeLevel;
  homeLevel = n;
  try { localStorage.setItem('hanoi_niveaux_decor', String(n)); } catch (e) { /* rien */ }
  const S = home();
  if (!S || !S.G) return;
  if (n > prev && !first) pendingTier = n - 1;          // l'étage s'allumera sous nos yeux
  onHome(() => {
    G.dusk = duskFor(n);
    paintSky();
    KARST.forEach(paintKarst);
    prepareLake();
    paintLights();
    HOST.style.setProperty('--dusk', G.dusk.toFixed(2));
  });
}
// Un étage qui vient de s'allumer : un éclat de lumière, quand on revient voir l'accueil
function tierFlash() {
  const i = pendingTier; pendingTier = null;
  const plan = L.lights && L.lights.plan, box = HOST.querySelector('.scene-fx-temple');
  if (!plan || !box || !plan.tiers[i]) return;
  const T = plan.tiers[i], P = L.temple;
  const el = document.createElement('i');
  el.className = 'tier-flash';
  el.style.left = px(P, TEMPLE_U) + 'px';
  el.style.top = py(P, templePt(0, (T.top + T.y0) / 2)[1]) + 'px';
  el.style.setProperty('--k', (G.s * TEMPLE_K).toFixed(3));
  box.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// Pendant l'ouverture : les fenêtres s'allument une à une, de bas en haut, puis les lanternes.
const home = () => SCENES.find(S => S.name === 'home');
function onHome(fn) { const S = home(); if (!S || !S.G) return; use(S); fn(); keep(); }
function intro(startMs) {
  onHome(() => {
    litCount = 0;
    paintLights();
    drawLake(0);
    HOST.classList.remove('lamps-lit');
    const wins = LIGHTS.filter(l => l.win).length;
    for (let k = 1; k <= wins; k++) {
      setTimeout(() => onHome(() => { if (litCount !== Infinity) { litCount = k; paintLights(); } }), startMs + k * 85);
    }
    setTimeout(decorLightsAll, startMs + wins * 85 + 400);
  });
}
function decorLightsAll() {
  onHome(() => {
    litCount = Infinity;
    paintLights();
    HOST.classList.add('lamps-lit');
    if (!motionOK()) drawLake(0);
  });
}


// ═════════ Défis Fun : la rivière aux lanternes (Tam Cốc, Ninh Bình), un soir de fête ═════════
// Deux immenses falaises calcaires encadrent la rivière. À gauche, une pagode accrochée à la
// paroi et son escalier de lanternes jusqu'à l'eau ; à droite, une grotte éclairée de l'intérieur
// d'où sortent les barques. Au milieu, les pitons dans la brume, la lune sur l'eau, les
// lanternes-fleurs qui dérivent et les lanternes célestes qui montent.
const FETE_CFG = {
  SCENE_H: 440, HORIZON: 300, WATER_ISLE: 338, TEMPLE_U: 1e6,
  stars: 1, moonR: 30, mist: 1,
  clouds: { v0: 20, v1: 200, a: 104, b: 60, k: .7 },
  glows: [[0, 6, 520, 60, '#ff9a5a', .18], [380, 10, 200, 70, '#ffb45e', .14], [-380, 0, 200, 80, '#ff9a62', .10]],
  reflect: [['sky', 300], ['clouds', 300], ['fk1', 300], ['fk2', 300], ['fk3', 300], ['cliffL', 338, true], ['cliffR', 334, true]],
};
const FETE_KARST = [
  { name: 'fk1', depth: .2, seed: 113, hmin: 60, hmax: 150, gap: [20, 46], w: [15, 36], valley: [.3, 60, 420],
    body: '#2e2a74', lit: '#504ea3', shade: '#262266', haze: '#3d3483', rim: 'rgba(205,205,255,.10)', mist: .82, tex: .35 },
  { name: 'fk2', depth: .3, seed: 127, hmin: 50, hmax: 130, gap: [26, 60], w: [15, 36], valley: [.22, 90, 440],
    body: '#1d1a55', lit: '#383584', shade: '#16134a', haze: '#2d2869', rim: 'rgba(215,215,255,.14)', mist: .72, tex: .7 },
  { name: 'fk3', depth: .4, seed: 139, hmin: 40, hmax: 110, gap: [34, 90], w: [17, 40], valley: [.16, 110, 460],
    body: '#100e31', lit: '#24215c', shade: '#0b0a25', haze: '#221d57', rim: 'rgba(230,225,255,.2)', mist: .56, tex: 1, shore: true },
];

// Une falaise = plusieurs pitons géants serrés les uns contre les autres. Les plus proches de la
// rivière sont aussi les plus lointains (plus petits, voilés de brume) ; ceux du bord de l'image,
// tout près de nous, sortent du cadre par le haut.
function paintCliff(side) {
  const g = G, left = side < 0, foot = left ? 338 : 334, E = g.cliffE;
  const n = noise1(left ? 4141 : 5151), r = rng(left ? 61 : 67);
  const P = left ? plane('cliffL', .7, -g.half - 60, -30, -(E - 150), foot + 8, 1.5)
                 : plane('cliffR', .7, E - 110, -30, g.half + 60, foot + 8, 1.5);
  if (P.empty) return null;
  const c = P.ctx;
  const specs = [{ off: -22, w: 58, h: 220, z: 0 }, { off: 34, w: 78, h: 292, z: .25 }, { off: 112, w: 98, h: 370, z: .5 },
                 { off: 214, w: 120, h: 450, z: .75 }, { off: 340, w: 150, h: 530, z: 1 }];
  const masses = specs.map(m => {
    const w = m.w * (.88 + r() * .26), h = m.h * (.9 + r() * .2);
    const lobes = [{ o: 0, h: 1, w: 1 }];             // un sommet principal et des épaulements
    for (let i = 0; i < 2; i++) lobes.push({ o: (r() - .5) * 1.1, h: .55 + r() * .3, w: .45 + r() * .3 });
    return { cx: side * (E + m.off + r() * 18 + w * .78), w, h, z: m.z, lobes,
             p: 2 + r(), q: 1.3 + r() * .7, off: r() * 400 };
  });
  // à gauche, le rocher du temple : un grand pilier calcaire au premier plan, côté rivière,
  // dessiné devant les autres pour que la niche ne chevauche jamais deux pitons
  if (left) masses.push({ cx: side * (E + 62), w: 118, h: 326, z: .85, temple: true,
                          lobes: [{ o: 0, h: 1, w: 1 }, { o: side * .62, h: .72, w: .55 }],
                          p: 2.4, q: 1.7, off: 137 });
  const shape = (m, x) => {
    let top = 0;
    for (const lb of m.lobes) {
      const t = Math.abs((x - m.cx) / m.w - lb.o) / lb.w;
      if (t < 1) top = Math.max(top, m.h * lb.h * Math.pow(1 - Math.pow(t, m.p), 1 / m.q));
    }
    return top;
  };
  const union = new Path2D();
  for (const m of masses) {                          // du fond (près de la rivière) vers l'avant
    const pts = [];
    for (let k = -1.6; k <= 1.601; k += .012) {
      const x = m.cx + k * m.w;
      let top = Math.max(shape(m, x), (1 - smooth(0, 1.6, Math.abs(k))) * m.h * .1);
      let y = foot - top;
      if (top > 4) y -= ((fbm1(n, x * .09 + m.off) - .5) * (5 + m.h * .03) + (n(x * .7 + m.off) - .5) * 2) * smooth(4, 30, top);
      pts.push([x, y]);
    }
    const path = new Path2D();
    path.moveTo(pts[0][0], foot + 1.5);
    pts.forEach(([x, y]) => path.lineTo(x, Math.min(y, foot + 1.5)));
    path.lineTo(pts[pts.length - 1][0], foot + 1.5); path.closePath();
    union.addPath(path);
    m.path = path;
    const hz = (1 - m.z) * .55;
    const lit = mix('#2b2969', '#48418f', hz), body = mix('#0f0d2d', '#2c2769', hz), shade = mix('#07061a', '#252062', hz);
    c.save(); c.translate(-side * 1, -.7); c.fillStyle = `rgba(205,200,255,${(.26 - hz * .2).toFixed(2)})`; c.fill(path); c.restore();
    const gr = c.createLinearGradient(m.cx - side * m.w * 1.1, 0, m.cx + side * m.w, 0);   // éclairée côté rivière
    gr.addColorStop(0, lit); gr.addColorStop(.24, body); gr.addColorStop(1, shade);
    c.fillStyle = gr; c.fill(path);
    const vg = c.createLinearGradient(0, foot - m.h, 0, foot);
    vg.addColorStop(0, 'rgba(120,116,210,.12)'); vg.addColorStop(.5, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,3,18,.45)');
    c.fillStyle = vg; c.fill(path);
    if (hz > .05) {                                   // la brume entre les pitons
      const mg = c.createLinearGradient(0, foot - 90, 0, foot);
      mg.addColorStop(0, 'rgba(60,52,130,0)'); mg.addColorStop(1, `rgba(60,52,130,${hz * .9})`);
      c.save(); c.clip(path); c.fillStyle = mg; c.fillRect(m.cx - m.w * 1.3, foot - 90, m.w * 2.6, 100); c.restore();
    }
  }
  // l'arête de la falaise côté rivière, utile pour y poser la pagode, l'escalier, la grotte
  const edge = v => {
    let best = side * 1e6;
    for (const m of masses) {
      const y = foot - v;
      if (y <= 0) { best = left ? Math.max(best, m.cx + m.w * 1.1) : Math.min(best, m.cx - m.w * 1.1); continue; }
      if (y >= m.h) continue;
      const t = Math.pow(1 - Math.pow(y / m.h, m.q), 1 / m.p);
      const x = m.cx - side * m.w * t;
      best = left ? Math.max(best, x) : Math.min(best, x);
    }
    return best;
  };
  c.save(); c.clip(union);
  // coulées du calcaire
  c.strokeStyle = 'rgba(190,186,255,.05)'; c.lineWidth = .6;
  for (let i = 0; i < 110; i++) {
    const v = -20 + r() * (foot - 10), x = edge(v) + side * r() * 160;
    c.beginPath(); c.moveTo(x, v); c.lineTo(x + (r() - .5) * 3, v + 8 + r() * 34); c.stroke();
  }
  c.restore();
  // la jungle accrochée aux parois
  const nT = noise2(left ? 211 : 223), nL = noise2(left ? 227 : 229);
  lowRes(P, 2, (u, v) => {
    const d = smooth(.46, .76, fbm2(nT, u * .07, v * .07, 4));
    const l = smooth(.6, .82, fbm2(nL, u * .11, v * .11, 3));
    if (l > d) return [150, 146, 235, l * 22];
    return [4, 3, 22, d * 75];
  }, 'source-atop');
  // le pied mouillé de la falaise
  c.save(); c.clip(union);
  const wg = c.createLinearGradient(0, foot - 14, 0, foot);
  wg.addColorStop(0, 'rgba(4,3,18,0)'); wg.addColorStop(1, 'rgba(4,3,18,.8)');
  c.fillStyle = wg; c.fillRect(-g.half - 100, foot - 14, 2 * g.half + 200, 22);
  c.restore();
  const xf = edge(foot - .5);
  c.fillStyle = 'rgba(200,196,255,.25)';
  c.fillRect(left ? -g.half - 60 : xf, foot - .6, left ? xf + g.half + 60 : g.half + 60 - xf, .6);
  return { P, edge, foot, path: union, temple: masses.find(m => m.temple) };
}

// La pagode de la falaise de gauche, comme à Bích Động : nichée dans un creux de la roche, sous
// un surplomb qui lui fait de l'ombre, à moitié cachée par un éperon rocheux et la végétation.
// Son escalier de lanternes suit la paroi jusqu'à un petit portail au bord de l'eau.
function cliffPagoda(C) {
  const { P, edge, foot } = C, T = C.temple, c = P.ctx, r = rng(808), n = noise1(818);
  const K = .42, base = 254, nh = 146, nw = 70, top = base - nh;
  const path = T.path;                                   // la niche ne sort jamais de son rocher
  // le bord du rocher du temple côté rivière, à la hauteur v
  const rockX = v => {
    const y = Math.max(0, foot - v);
    if (y >= T.h) return T.cx;
    return T.cx + T.w * Math.pow(1 - Math.pow(y / T.h, T.q), 1 / T.p);
  };
  const cx = T.cx + 12;
  const archPts = [];
  for (let a = Math.PI; a >= -.001; a -= .035) {         // voûte irrégulière, plus haute côté rivière
    const k = (fbm1(n, a * 2.6) - .5) * .32 + (n(a * 15) - .5) * .09;
    archPts.push([cx + Math.cos(a) * nw * (1 + k * .5),
                  base + 4 - Math.pow(Math.sin(a), .7) * nh * (1 + k) * (1 + .14 * Math.cos(a))]);
  }
  const niche = new Path2D(), arch = new Path2D();
  niche.moveTo(cx - nw, base + 4); archPts.forEach(([x, y]) => niche.lineTo(x, y)); niche.lineTo(cx + nw, base + 4); niche.closePath();
  archPts.forEach(([x, y], i) => i ? arch.lineTo(x, y) : arch.moveTo(x, y));
  // 1. la niche : un creux sombre, réchauffé par la lumière du temple
  c.save(); c.clip(path);
  softEllipse(c, cx, base - nh * .5, nw * 1.3, nh * .72, '#04030d', .42);
  c.fillStyle = '#0b0920'; c.fill(niche);
  c.save(); c.clip(niche);
  const ng = c.createLinearGradient(0, top, 0, base);
  ng.addColorStop(0, 'rgba(3,2,12,.95)'); ng.addColorStop(1, 'rgba(36,24,48,.7)');
  c.fillStyle = ng; c.fillRect(cx - nw - 6, top - 8, nw * 2 + 12, nh + 16);
  for (let i = 0; i < 70; i++) {                       // la roche du fond de la niche, à peine visible
    c.fillStyle = r() < .5 ? 'rgba(120,100,160,.08)' : 'rgba(0,0,0,.25)';
    c.beginPath(); c.ellipse(cx + (r() - .5) * nw * 2, top + r() * nh, 2 + r() * 6, 1 + r() * 3, r(), 0, Math.PI * 2); c.fill();
  }
  c.globalCompositeOperation = 'lighter';
  softEllipse(c, cx, base - 26, nw * 1.1, nh * .55, '#ff9a52', .24);
  c.globalCompositeOperation = 'source-over';
  for (const [lw, a] of [[16, .16], [10, .24], [5, .32]]) {   // les parois s'assombrissent vers le bord
    c.lineWidth = lw; c.strokeStyle = `rgba(3,2,12,${a})`; c.stroke(arch);
  }
  c.restore();
  c.restore();
  // 2. la corniche naturelle qui porte le temple
  const shelf = new Path2D();
  shelf.moveTo(cx - nw - 4, base + 8);
  for (let x = cx - nw - 4; x <= rockX(base) + 4; x += 3) shelf.lineTo(x, base + 1 + (fbm1(n, x * .15 + 9) - .5) * 3.4);
  shelf.lineTo(rockX(base + 14) + 1, base + 13);
  for (let x = rockX(base + 14); x >= cx - nw - 4; x -= 4) shelf.lineTo(x, base + 12 + (n(x * .4) - .5) * 6 + 6 * Math.sin((x - cx) / nw * 1.4));
  shelf.closePath();
  const sg = c.createLinearGradient(0, base, 0, base + 22);
  sg.addColorStop(0, '#1e1b4f'); sg.addColorStop(1, '#0a0822');
  c.fillStyle = sg; c.fill(shelf);
  c.save(); c.clip(shelf);
  for (let i = 0; i < 60; i++) {
    c.fillStyle = r() < .45 ? 'rgba(170,160,230,.10)' : 'rgba(0,0,15,.35)';
    c.beginPath(); c.ellipse(cx - nw + r() * (nw * 2 + 30), base + 2 + r() * 16, 1.5 + r() * 4, .8 + r() * 2, 0, 0, Math.PI * 2); c.fill();
  }
  c.globalCompositeOperation = 'lighter';
  softEllipse(c, cx, base + 2, nw * .9, 4, '#ff9a52', .3);
  c.restore();
  // 3. le temple
  c.save(); c.translate(cx, base); c.scale(K, K); c.translate(-cx, -base);
  const plan = pagodaPlan(cx, base);
  drawPagoda(c, plan, cx, base);
  c.restore();
  // sous le surplomb, la lune n'arrive pas : le temple prend l'ombre chaude de la niche…
  c.save(); c.clip(niche); c.globalCompositeOperation = 'multiply';
  c.fillStyle = '#b39a8c'; c.fillRect(cx - nw - 6, top - 8, nw * 2 + 12, nh + 16);
  c.restore();
  // … et ses fenêtres restent allumées
  c.save(); c.translate(cx, base); c.scale(K, K); c.translate(-cx, -base);
  plan.windows.forEach(w => drawLitWindow(c, w, plan.tiers[w.tier].top));
  c.restore();
  // 4. l'ombre du surplomb sur le haut du temple, puis la lèvre de roche
  c.save(); c.clip(niche);
  const og = c.createLinearGradient(0, top, 0, top + nh * .5);
  og.addColorStop(0, 'rgba(3,2,12,.85)'); og.addColorStop(1, 'rgba(3,2,12,0)');
  c.fillStyle = og; c.fillRect(cx - nw - 6, top - 8, nw * 2 + 12, nh * .5 + 8);
  c.restore();
  c.save(); c.clip(path);
  c.lineWidth = 2.2; c.strokeStyle = 'rgba(5,4,16,.8)'; c.stroke(arch);
  c.restore();
  // 5. l'éperon rocheux côté rivière, devant un bout du toit
  const spur = new Path2D();
  spur.moveTo(cx + nw * .58, base + 8);
  for (let v = base + 8; v >= top + 14; v -= 3) spur.lineTo(cx + nw * (.58 + .3 * (1 - (v - top) / nh)) + (n(v * .3) - .5) * 3, v);
  spur.lineTo(rockX(top + 14) + 1, top + 14);
  for (let v = top + 14; v <= base + 12; v += 3) spur.lineTo(rockX(v) + .5, v);
  spur.closePath();
  const pg = c.createLinearGradient(cx + nw * .5, 0, rockX(base) + 4, 0);
  pg.addColorStop(0, '#0c0a27'); pg.addColorStop(.7, '#1b1950'); pg.addColorStop(1, '#2d2a6c');
  c.fillStyle = pg; c.fill(spur);
  c.save(); c.clip(spur);
  for (let i = 0; i < 90; i++) {
    c.fillStyle = r() < .4 ? 'rgba(150,146,235,.14)' : 'rgba(4,3,22,.4)';
    c.beginPath(); c.arc(cx + nw * .55 + r() * (rockX(base) - cx - nw * .5), top + r() * nh, .6 + r() * 1.8, 0, Math.PI * 2); c.fill();
  }
  c.globalCompositeOperation = 'lighter';
  softEllipse(c, cx + nw * .6, base - 20, 12, 40, '#ff9a52', .14);   // la lumière du temple sur sa joue
  c.restore();
  // 6. la végétation : arbres sur la corniche, buisson sur le surplomb, lianes qui pendent devant
  leafyTree(c, cx - nw + 6, base + 6, 46, 20, r, .9, 140);
  leafyTree(c, cx + nw * .62, base + 7, 26, 12, r, .8, 80);
  for (let k = 0; k < 26; k++) {
    const a = Math.PI * (.2 + r() * .6), x = cx + Math.cos(a) * nw * .9, y = base + 4 - Math.sin(a) * nh * .98;
    c.fillStyle = '#080a1a'; c.beginPath(); c.arc(x + (r() - .5) * 8, y - 2 - r() * 4, 1.6 + r() * 2.6, 0, Math.PI * 2); c.fill();
  }
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (.25 + r() * .5), x = cx + Math.cos(a) * nw * .92, y0 = base + 4 - Math.sin(a) * nh * .95;
    const len = 14 + r() * 34;
    c.strokeStyle = 'rgba(6,6,20,.85)'; c.lineWidth = .5;
    c.beginPath(); c.moveTo(x, y0); c.quadraticCurveTo(x + (r() - .5) * 5, y0 + len * .5, x + (r() - .5) * 3, y0 + len); c.stroke();
    for (let y = y0 + 4; y < y0 + len; y += 4 + r() * 3) {
      c.fillStyle = '#07081a';
      c.beginPath(); c.ellipse(x + (r() - .5) * 3, y, .7, 1.8, (r() - .5) * 1.4, 0, Math.PI * 2); c.fill();
    }
  }
  c.save(); c.globalCompositeOperation = 'lighter';
  softEllipse(c, cx, base - nh * .4, nw * 1.4, nh * .7, '#3d3483', .08);   // un voile d'air entre lui et nous
  c.restore();
  // 7. l'escalier : il suit la paroi, une lanterne de temps en temps, parfois caché par un buisson
  const pts = [[rockX(base) - 8, base + 9]];
  for (let v = base + 9; v < foot - 6;) {
    v = Math.min(foot - 3, v + 13 + r() * 10);
    pts.push([edge(v) - 7 - fbm1(n, v * .05 + 30) * 28, v]);
  }
  c.strokeStyle = 'rgba(140,130,200,.22)'; c.lineWidth = 1.8; c.lineJoin = 'round';
  c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke();
  c.strokeStyle = 'rgba(6,5,20,.7)'; c.lineWidth = .8; c.stroke();
  const lamps = [];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0);
    for (let s2 = 4 + r() * 4; s2 < d; s2 += 9 + r() * 5) lamps.push([lerp(x0, x1, s2 / d), lerp(y0, y1, s2 / d) - 2.2, .3 + r() * .3]);
  }
  for (const [x, y, a] of lamps) {
    c.save(); c.globalCompositeOperation = 'lighter';
    glow(c, x, y + 2, 7, '#ff9a52', a * .35);                 // la marche éclairée sous la lanterne
    glow(c, x, y, 4.6, '#ffa54f', a + .1);
    c.restore();
    c.fillStyle = '#ffd48e'; c.fillRect(x - .55, y - .75, 1.1, 1.5);
    if (y > foot - 24) LIGHTS.push({ u: x, v: y, w: 1.3, col: '#ffb46a', axis: foot, idx: -1, len: 18 });
  }
  for (let k = 0; k < 3; k++) {                         // des arbustes, éclairés par les lanternes, cachent des bouts d'escalier
    const [x, y] = pts[1 + Math.floor(r() * (pts.length - 2))];
    leafyTree(c, x + 3, y + 5, 11 + r() * 5, 5 + r() * 3, r, 1, 34);
  }
  // 8. au bord de l'eau : un petit portail (tam quan) et l'embarcadère
  const [lx] = pts[pts.length - 1], gx = lx + 4;
  c.fillStyle = '#3b2a2a'; c.fillRect(lx - 4, foot - 3, 30, 2.4);
  c.fillStyle = 'rgba(255,210,170,.3)'; c.fillRect(lx - 4, foot - 3.1, 30, .5);
  for (const dx of [-2, 8, 18, 24]) { c.fillStyle = '#20141a'; c.fillRect(lx + dx, foot - 1, 1.2, 5); }
  c.fillStyle = '#6e2420';
  c.fillRect(gx - 7, foot - 16, 1.8, 13); c.fillRect(gx + 7, foot - 16, 1.8, 13);
  c.fillStyle = '#25205a';
  c.beginPath(); c.moveTo(gx - 12, foot - 15); c.quadraticCurveTo(gx - 8, foot - 16, gx - 5, foot - 20);
  c.lineTo(gx + 6.8, foot - 20); c.quadraticCurveTo(gx + 10, foot - 16, gx + 13.8, foot - 15); c.closePath(); c.fill();
  c.fillStyle = 'rgba(205,200,255,.35)'; c.fillRect(gx - 5, foot - 20.3, 11.8, .5);
  for (const dx of [-6, 8]) {
    c.save(); c.globalCompositeOperation = 'lighter'; glow(c, gx + dx, foot - 12, 6, '#ff9a52', .5); c.restore();
    c.fillStyle = '#ff8a4c'; c.beginPath(); c.ellipse(gx + dx, foot - 12, 1.3, 1.7, 0, 0, Math.PI * 2); c.fill();
    LIGHTS.push({ u: gx + dx, v: foot - 12, w: 1.6, col: '#ff9a52', axis: foot, idx: -1, len: 22 });
  }
  return lx;
}

// La grotte de la falaise de droite : une bouche sombre et irrégulière ; des lanternes, au fond,
// éclairent l'eau et le bas de la voûte
function cliffCave(C) {
  const { P, edge, foot, path } = C, c = P.ctx, r = rng(919), n = noise1(929);
  const cu = edge(foot - 110) + 52, hw = 44, hh = 38;      // creusée là où la roche est haute
  const mouth = new Path2D();
  mouth.moveTo(cu - hw, foot);
  for (let a = Math.PI; a >= -.001; a -= .05) {
    const k = (fbm1(n, a * 3) - .5) * .35;
    mouth.lineTo(cu + Math.cos(a) * hw * (1 + k * .4), foot - Math.pow(Math.sin(a), .8) * hh * (1 + k));
  }
  mouth.lineTo(cu + hw, foot); mouth.closePath();
  c.save(); c.clip(path);
  softEllipse(c, cu, foot - hh * .7, hw * 1.9, hh * 1.5, '#04030d', .75);   // l'ombre du surplomb autour de l'entrée
  c.globalCompositeOperation = 'lighter';
  softEllipse(c, cu, foot - 4, 95, 26, '#ff9a52', .16);           // la lueur déborde sur la roche, au ras de l'eau
  c.restore();
  c.fillStyle = '#0c0611'; c.fill(mouth);
  c.save(); c.clip(mouth);
  c.save(); c.translate(cu + 4, foot); c.scale(1.6, 1);
  const ig = c.createRadialGradient(0, 2, 1, 0, 0, 30);
  ig.addColorStop(0, 'rgba(255,226,162,.95)'); ig.addColorStop(.25, 'rgba(255,165,85,.75)');
  ig.addColorStop(.6, 'rgba(130,52,26,.4)'); ig.addColorStop(1, 'rgba(20,8,10,0)');
  c.fillStyle = ig; c.fillRect(-40, -hh - 6, 80, hh + 8);
  c.restore();
  // des rochers en ombre chinoise devant la lumière, et les lanternes suspendues
  c.fillStyle = 'rgba(20,8,10,.85)';
  c.beginPath(); c.moveTo(cu - hw, foot); c.quadraticCurveTo(cu - 26, foot - 11, cu - 14, foot - 4);
  c.quadraticCurveTo(cu - 4, foot - 2, cu + 2, foot); c.fill();
  c.beginPath(); c.moveTo(cu + 18, foot); c.quadraticCurveTo(cu + 30, foot - 9, cu + hw, foot - 3); c.lineTo(cu + hw, foot); c.fill();
  for (const [dx, dy] of [[-14, -22], [6, -27], [22, -19]]) {
    c.strokeStyle = 'rgba(20,8,8,.85)'; c.lineWidth = .5;
    c.beginPath(); c.moveTo(cu + dx, foot - hh); c.lineTo(cu + dx, foot + dy); c.stroke();
    glow(c, cu + dx, foot + dy + 3, 10, '#ffcf86', .65);
    c.fillStyle = '#ffd59a'; c.beginPath(); c.ellipse(cu + dx, foot + dy + 3, 1.8, 2.4, 0, 0, Math.PI * 2); c.fill();
  }
  // stalactites qui pendent de la voûte
  c.fillStyle = '#0a0510';
  for (let x = cu - hw * .85; x < cu + hw * .85; x += 2 + r() * 4) {
    const t = (x - cu) / hw, y = foot - Math.pow(Math.max(0, 1 - t * t), .4) * hh * .98, len = 2 + r() * 8 * (1 - Math.abs(t));
    c.beginPath(); c.moveTo(x - 1.4, y - 1); c.lineTo(x + (r() - .5), y + len); c.lineTo(x + 1.4, y - 1); c.fill();
  }
  c.restore();
  // la lèvre de roche au-dessus de l'entrée : épaisse, sombre, liserée de lune
  c.lineWidth = 3.2; c.strokeStyle = '#06050f'; c.stroke(mouth);
  c.save(); c.translate(0, -1.6); c.lineWidth = .7; c.strokeStyle = 'rgba(200,196,255,.3)'; c.stroke(mouth); c.restore();
  for (const dx of [-24, -10, 4, 18]) LIGHTS.push({ u: cu + dx, v: foot - 8, w: 5, col: '#ffb45e', axis: foot, idx: -1, len: 56, a: .32 });
  return cu;
}

function paintFete() {
  G = geometry(HOST);
  G.moonU = Math.min(250, G.half - 60); G.moonV = 78;
  G.cliffE = Math.max(300, Math.min(G.half * .6, 520));
  LIGHTS.length = 0;
  HOST.classList.add('has-decor');
  paintSky();
  paintMoon();
  paintClouds();
  FETE_KARST.forEach(paintKarst);
  const CL = paintCliff(-1), CR = paintCliff(1);
  const landing = CL ? cliffPagoda(CL) : null;
  const cave = CR ? cliffCave(CR) : null;
  prepareLake();
  CUR.floaters = makeFloaters();
  CUR.lakeExtra = (c, t) => { c.save(); drawFloaters(c, t); c.restore(); };
  drawLake(0);
  paintMist();
  // les barques : une sort de la grotte, une passe tout près, une attend à l'embarcadère
  const E = G.cliffE;
  const b1 = paintBoatAt('fboat1', 356, cave !== null ? cave - 34 : E - 70, -110, .92, .62, 120);
  const b2 = paintBoatAt('fboat2', 412, -Math.min(E - 40, G.half - 70), 140, 1.4, .8, 170);
  const b3 = paintBoatAt('fboat3', 341, landing !== null ? landing + 40 : -E + 40, landing !== null ? landing + 40 : -E + 40, .62, .65, 1);
  const fx = fxBox('cave', .7, CR ? CR.P : { x: 0, y: 0, w: 1, h: 1 });
  if (CR && cave !== null) {
    const el = document.createElement('i');
    el.className = 'stone-glow cave-glow';
    el.style.left = px(CR.P, cave) + 'px'; el.style.top = py(CR.P, CR.foot - 20) + 'px';
    el.style.setProperty('--k', (G.s * 1.6).toFixed(3));
    fx.appendChild(el);
  }
  const sky = feteSkyLanterns();
  const gb = paintGarlands([[-E - 30, 4, E + 30, 4, 58]]);
  const q = sel => HOST.querySelector(sel);
  [L.sky.el, L.moon.el, L.clouds.el, L.fk1.el, L.fk2.el, L.fk3.el, L.lake.el, L.mist.el,
   L.cliffL.el, L.cliffR.el, fx, b3.el, b1.el, sky, b2.el, L.garland.el, gb].forEach(el => el && HOST.insertBefore(el, q('.fete-title')));
  HOST.classList.add('lamps-lit');
  applyAmbiance(L.garland.el);
  if (!motionOK()) HOST.classList.add('is-lit');
}
function feteFrame(t) {
  if (!CUR.lit) { CUR.lit = true; const host = HOST; setTimeout(() => host.classList.add('is-lit'), 60); }
  drawLake(t);
}

// Un arbre de la fête : silhouette dense faite de petites touffes de feuilles, éclairée
// par en dessous (lanternes, projecteurs), quelques reflets de lune sur le haut.
function leafyTree(c, x, y, h, spread, r, warm = .6, n = 140) {
  c.strokeStyle = '#0a0815'; c.lineCap = 'round';
  c.lineWidth = Math.max(1, h * .07);
  c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - spread * .12, y - h * .38, x + spread * .05, y - h * .62); c.stroke();
  c.lineWidth *= .5;
  c.beginPath(); c.moveTo(x, y - h * .42); c.quadraticCurveTo(x + spread * .35, y - h * .5, x + spread * .55, y - h * .66); c.stroke();
  c.beginPath(); c.moveTo(x, y - h * .48); c.quadraticCurveTo(x - spread * .3, y - h * .58, x - spread * .5, y - h * .7); c.stroke();
  c.lineCap = 'butt';
  const cy = y - h * .7, pts = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r());
    pts.push([x + Math.cos(a) * spread * d * (1 + .14 * Math.sin(a * 3)),
              cy + Math.sin(a) * h * .3 * d - (1 - d) * h * .06, (1.1 + r() * 2.4) * (h / 50 + .5)]);
  }
  c.fillStyle = '#080a1a';
  for (const [px_, py_, pr] of pts) { c.beginPath(); c.arc(px_, py_, pr, 0, Math.PI * 2); c.fill(); }
  for (const [px_, py_, pr] of pts) {
    const low = clamp((py_ - (cy - h * .3)) / (h * .6));
    if (r() < .55) {
      c.fillStyle = `rgba(255,168,92,${(.04 + .2 * low * low * warm).toFixed(3)})`;
      c.beginPath(); c.arc(px_ + (r() - .5) * pr * .4, py_ + pr * .35, pr * .55, 0, Math.PI * 2); c.fill();
    }
    if (low < .3 && r() < .3) {
      c.fillStyle = 'rgba(160,160,230,.13)';
      c.beginPath(); c.arc(px_ - pr * .3, py_ - pr * .45, pr * .4, 0, Math.PI * 2); c.fill();
    }
  }
}

// Les guirlandes de lanternes tendues au-dessus du lac (les lanternes sont des éléments
// de la page : elles se balancent et s'allument une à une à l'arrivée)
function paintGarlands(swags) {
  const g = G, P = plane('garland', 1.05, -g.half - 30, -12, g.half + 30, 120, 1.5);
  const c = P.ctx, r = rng(777), box = fxBox('garland', 1.05, P);
  let idx = 0;
  for (const [x0, y0, x1, y1, sag] of swags) {
    const pt = t => [lerp(x0, x1, t), lerp(y0, y1, t) + sag * 4 * t * (1 - t)];
    c.strokeStyle = '#1c1022'; c.lineWidth = 1.1;
    c.beginPath(); for (let t = 0; t <= 1.001; t += .02) { const [x, y] = pt(t); t ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
    c.strokeStyle = 'rgba(255,205,160,.2)'; c.lineWidth = .4;
    c.beginPath(); for (let t = 0; t <= 1.001; t += .02) { const [x, y] = pt(t); t ? c.lineTo(x, y - .5) : c.moveTo(x, y - .5); } c.stroke();
    const n = Math.max(2, Math.round((x1 - x0) / 44));
    for (let k = 1; k < n; k++) {
      const t = k / n + (r() - .5) * .03, [x, y] = pt(t), drop = 3 + r() * 9;
      c.strokeStyle = '#1c1022'; c.lineWidth = .6;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + drop); c.stroke();
      const kind = idx % 3 === 1 ? (r() < .5 ? 'star-red' : 'star-gold') : (r() < .68 ? 'red' : 'gold');
      const el = document.createElement('i');
      el.className = 'fete-lamp lamp-' + kind;
      el.style.left = px(P, x) + 'px';
      el.style.top = py(P, y + drop) + 'px';
      el.style.setProperty('--k', g.s.toFixed(3));
      el.style.setProperty('--d', (2.6 + r() * 2.2).toFixed(2) + 's');
      el.style.setProperty('--delay', (-r() * 3).toFixed(1) + 's');
      el.style.setProperty('--i', idx);
      box.appendChild(el);
      idx++;
    }
  }
  return box;
}

// Les lanternes célestes qui montent du lac
function feteSkyLanterns() {
  let box = HOST.querySelector('.fete-sky');
  if (!box) {
    box = document.createElement('div');
    box.className = 'sky-lanterns fete-sky';
    box.setAttribute('aria-hidden', 'true');
    HOST.appendChild(box);
  }
  box.innerHTML = '';
  if (!motionOK()) return box;
  [[8, .7], [14, .5], [21, .9], [27, .6], [33, .45], [38, .8], [44, .55], [52, .5], [57, .65], [63, .75],
   [69, 1], [74, .5], [79, .65], [85, .85], [91, .55], [96, .6]].forEach(([x, k], i) => {
    const l = document.createElement('i');
    l.className = 'sky-lantern';
    l.style.cssText = `left:${x}%;--s:${k};--dur:${17 + i * 2.6}s;--delay:${-(i * 3.1).toFixed(1)}s;` +
                      `--sway:${(i % 2 ? -1 : 1) * (10 + i * 3)}px`;
    box.appendChild(l);
  });
  return box;
}

// Les lanternes-fleurs (hoa đăng) qui dérivent sur le lac : redessinées à chaque image
function makeFloaters(n = 26, vMax = SCENE_H - 9, kMin = .4, kAdd = 2.2) {
  const r = rng(909), g = G, list = [];
  const cols = ['#ff8fb3', '#ff6b6b', '#ffd36b', '#ff9f5a', '#ffb3d1'];
  for (let i = 0; i < n; i++) {
    const d = Math.pow(r(), 1.1);                        // 0 : au loin ; 1 : tout près
    list.push({ u0: lerp(-g.half - 20, g.half + 20, r()), v: HORIZON + 7 + d * (vMax - HORIZON - 7),
                k: kMin + d * d * kAdd, sp: (1 + r() * 2.4) * (r() < .5 ? -1 : 1) * (.35 + d * .8),
                ph: r() * 6.28, col: cols[i % cols.length] });
  }
  return list.sort((a, b) => a.v - b.v);
}
function drawFloaters(c, t) {
  const g = G, span = 2 * g.half + 60;
  for (const f of CUR.floaters) {
    const u = ((f.u0 + f.sp * t + g.half + 30) % span + span) % span - g.half - 30;
    const v = f.v + Math.sin(t * .9 + f.ph) * .5 * f.k, k = f.k;
    c.globalCompositeOperation = 'lighter';
    softEllipse(c, u, v + .8 * k, 10 * k, 2.8 * k, '#ffb45e', .34);
    for (let j = 0; j < 7; j++) {                      // le reflet de la flamme, qui tremble
      c.fillStyle = `rgba(255,190,110,${(.3 * (1 - j / 7)).toFixed(3)})`;
      c.fillRect(u - (1.3 + j * .3) * k + Math.sin(t * 2.4 + j + f.ph) * .8 * k, v + 1.6 * k + j * 1.6 * k, (2.6 + j * .6) * k, .9 * k);
    }
    c.globalCompositeOperation = 'source-over';
    for (let p = -2; p <= 2; p++) {                    // la corolle de papier
      c.save(); c.translate(u + p * 1.25 * k, v); c.rotate(p * .32);
      c.fillStyle = f.col;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-1.5 * k, -1.8 * k, 0, -3.6 * k); c.quadraticCurveTo(1.5 * k, -1.8 * k, 0, 0); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)';
      c.beginPath(); c.moveTo(0, -1 * k); c.quadraticCurveTo(-.5 * k, -2.2 * k, 0, -3.3 * k); c.quadraticCurveTo(.2 * k, -2 * k, 0, -1 * k); c.fill();
      c.restore();
    }
    c.fillStyle = 'rgba(30,10,20,.5)'; c.fillRect(u - 3.4 * k, v - .2 * k, 6.8 * k, .8 * k);
    c.globalCompositeOperation = 'lighter';
    glow(c, u, v - 2.4 * k, 4.2 * k, '#ffd28a', .8);
    c.fillStyle = '#fff6d8'; c.fillRect(u - .35 * k, v - 3 * k, .7 * k, 1.2 * k);
  }
}

// ═════════ Saisons et météo ═════════
// Selon la date : le Tết (nouvel an lunaire, fin janvier – février) fait fleurir une branche de
// pêcher et tomber des pétales ; la mi-automne (septembre – début octobre) met des lanternes-fleurs
// sur le lac de l'accueil. Et chaque visite a sa météo : le plus souvent claire, parfois une
// pluie fine qui ride l'eau, parfois une brume du matin.
// Aperçu possible : ?saison=tet|miautomne|aucune et ?meteo=pluie|brume|clair dans l'adresse.
const AMBIANCE = (() => {
  let q = null;
  try { q = new URLSearchParams(location.search); } catch (e) { q = new Map(); }
  let season = q.get('saison'), weather = q.get('meteo');
  if (!season) {
    const d = new Date(), md = (d.getMonth() + 1) * 100 + d.getDate();
    season = md >= 115 && md <= 225 ? 'tet' : md >= 901 && md <= 1010 ? 'miautomne' : 'aucune';
  }
  if (!weather) {
    try { weather = sessionStorage.getItem('hanoi_meteo'); } catch (e) { weather = null; }
    if (!weather) {
      const x = Math.random();
      weather = x < .12 ? 'pluie' : x < .24 ? 'brume' : 'clair';
      try { sessionStorage.setItem('hanoi_meteo', weather); } catch (e) { /* rien */ }
    }
  }
  return { season, weather };
})();

function paintFog() {
  const g = G, P = plane('fog', .5, -g.half - 130, HORIZON - 190, g.half + 130, SCENE_H + 14, 1, 130 * G.s);
  const nF = noise2(4747);
  lowRes(P, 4, (u, v) => {
    const low = smooth(HORIZON - 190, HORIZON + 10, v) * (1 - .45 * smooth(HORIZON + 30, SCENE_H, v));
    const d = (.35 + .65 * smooth(.38, .72, fbm2(nF, u * .004, v * .02, 4))) * low;
    return d < .02 ? null : [206, 200, 240, d * 150];
  });
}
// La pluie : des traits fins qui tombent en biais, et des ronds qui naissent sur l'eau.
// Le voile de pluie est peint en basse définition (des traits flous, comme sous la pluie) :
// quatre fois moins de pixels à redessiner à chaque image.
function makeRain() {
  const g = G, P = plane('rain', .95, -g.half - 30, -16, g.half + 30, SCENE_H + 14, .5);
  const drops = [], r = rng(31);
  for (let i = 0; i < 140; i++) drops.push({ x: lerp(-g.half - 30, g.half + 60, r()), y: r() * SCENE_H,
                                             len: 9 + r() * 14, sp: 300 + r() * 220, a: .16 + r() * .24 });
  return { P, drops };
}
function rainFrame(R, dt) {
  const c = R.P.ctx, g = G;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, R.P.el.width, R.P.el.height); toUnits(R.P);
  c.lineWidth = 1.1; c.lineCap = 'round'; c.strokeStyle = 'rgb(205,210,255)';
  for (const d of R.drops) {
    d.y += d.sp * dt; d.x -= d.sp * dt * .18;
    if (d.y > SCENE_H + 10) { d.y = -20 - Math.random() * 40; d.x = lerp(-g.half - 30, g.half + 90, Math.random()); }
    c.globalAlpha = d.a;
    c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x - d.len * .18, d.y + d.len); c.stroke();
  }
  c.globalAlpha = 1;
  if (dt && Math.random() < dt * 14) {
    const v = HORIZON + 6 + Math.random() * (SCENE_H - HORIZON - 12);
    (CUR.ripples = CUR.ripples || []).push({ u: lerp(-g.half, g.half, Math.random()), v, t0: performance.now(), k: .3 });
  }
}
// La branche de pêcher en fleur du Tết, en haut à droite (le saule est à gauche)
function paintBlossom() {
  const g = G, edge = g.half;
  const P = plane('blossom', 1.1, edge - 270, -24, edge + 40, 250, 1.5);
  if (g.half < 520 || P.empty) { P.el.style.display = 'none'; return; }
  P.el.style.display = '';
  const c = P.ctx, r = rng(1515);
  const twig = (x0, y0, x1, y1, w) => {
    c.strokeStyle = '#1a0d14'; c.lineWidth = w; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + (r() - .5) * 30, (y0 + y1) / 2 + 12, x1, y1); c.stroke();
    c.strokeStyle = 'rgba(180,170,230,.25)'; c.lineWidth = w * .3;
    c.beginPath(); c.moveTo(x0, y0 - w * .3); c.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 10, x1, y1 - w * .2); c.stroke();
  };
  const ends = [];
  twig(edge + 40, -14, edge - 120, 70, 9); ends.push([edge - 120, 70]);
  twig(edge - 40, 20, edge - 230, 40, 4); ends.push([edge - 230, 40]);
  twig(edge - 90, 52, edge - 180, 150, 3.4); ends.push([edge - 180, 150]);
  twig(edge - 20, 4, edge - 60, 120, 3); ends.push([edge - 60, 120]);
  twig(edge - 150, 64, edge - 250, 105, 2.2); ends.push([edge - 250, 105]);
  const flower = (x, y, k) => {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 + k;
      c.save(); c.translate(x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6); c.rotate(a);
      const pg = c.createRadialGradient(0, 0, 0, 0, 0, 3.4);
      pg.addColorStop(0, '#ffe2ec'); pg.addColorStop(1, '#f08ab0');
      c.fillStyle = pg; c.beginPath(); c.ellipse(0, 0, 3.2, 2.4, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.fillStyle = '#c23a6a'; c.beginPath(); c.arc(x, y, 1.3, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffe08a'; for (let i = 0; i < 5; i++) c.fillRect(x + (r() - .5) * 3, y + (r() - .5) * 3, .6, .6);
  };
  for (let i = 0; i < 46; i++) {
    const [ex, ey] = ends[Math.floor(r() * ends.length)], t = r();
    const x = lerp(edge - 10, ex, t) + (r() - .5) * 18, y = lerp(0, ey, t) + (r() - .5) * 16;
    if (r() < .25) { c.fillStyle = '#d0507e'; c.beginPath(); c.arc(x, y, 1.6 + r(), 0, Math.PI * 2); c.fill(); }
    else flower(x, y, r() * 6);
  }
}
function petals(host) {
  let box = host.querySelector('.petals');
  if (!box) { box = document.createElement('div'); box.className = 'petals'; box.setAttribute('aria-hidden', 'true'); host.appendChild(box); }
  box.innerHTML = '';
  if (!motionOK()) return box;
  for (let i = 0; i < 16; i++) {
    const p = document.createElement('i');
    p.className = 'petal';
    p.style.cssText = `left:${(52 + (i * 37) % 46)}%;--dur:${9 + (i % 5) * 1.8}s;--delay:${-(i * 1.3).toFixed(1)}s;` +
                      `--drift:${-(60 + (i * 23) % 140)}px;--spin:${(i % 2 ? -1 : 1) * (240 + i * 20)}deg`;
    box.appendChild(p);
  }
  return box;
}
// Ce que la saison et la météo ajoutent à une scène (accueil ou Défis), une fois peinte
function applyAmbiance(anchor) {
  const { season, weather } = AMBIANCE;
  HOST.classList.toggle('w-pluie', weather === 'pluie');
  HOST.classList.toggle('w-brume', weather === 'brume');
  HOST.classList.toggle('s-tet', season === 'tet');
  const extra = [];
  if (weather === 'brume') { paintFog(); extra.push(L.fog.el); }
  CUR.rain = null;
  if (weather === 'pluie') { CUR.rain = makeRain(); extra.push(L.rain.el); rainFrame(CUR.rain, 0); }
  if (season === 'tet') {
    if (CUR.name === 'home') { paintBlossom(); extra.push(L.blossom.el); }
    extra.push(petals(HOST));
  }
  if (season === 'miautomne' && CUR.name === 'home') {
    // Tết Trung Thu : une guirlande de lanternes-étoiles (đèn ông sao) et des fleurs de papier sur le lac
    const box = paintGarlands([[Math.max(60, G.half - 420), -10, G.half + 30, -16, 46]]);
    extra.push(L.garland.el, box);
    CUR.floaters = makeFloaters(18, 452, .75, 1.3);
    CUR.lakeExtra = (c, t) => { c.save(); drawFloaters(c, t); c.restore(); };
    drawLake(0);
  }
  extra.forEach(el => el && HOST.insertBefore(el, anchor));
}

// ═════════ La cérémonie finale : l'aube se lève sur le lac ═════════
// Les cinq niveaux réussis : la nuit s'achève. Les pitons se découpent sur un ciel rose et or,
// le soleil monte derrière la tour reconstruite, sa traînée dorée s'allonge sur le lac ; la
// pagode garde ses lanternes, on lâche des lanternes célestes, des oiseaux passent.
const DAWN_CFG = {
  SCENE_H: 600, HORIZON: 400, WATER_ISLE: 432, TEMPLE_U: 430, mist: 1.3, mistRGB: [255, 196, 170],
  reflect: [['dawnsky', 400], ['dclouds', 400], ['karstd1', 400], ['karstd2', 400], ['karstd3', 400], ['temple', 432, true]],
};
const KARST_DAWN = [
  { name: 'karstd1', depth: 0, seed: 211, hmin: 70, hmax: 170, gap: [22, 50], w: [16, 40], valley: [.36, 90, 560],
    body: '#8a6496', lit: '#c48aa2', shade: '#76568a', haze: '#d49aa6', rim: 'rgba(255,214,180,.4)', mist: .7, tex: .2 },
  { name: 'karstd2', depth: 0, seed: 223, hmin: 60, hmax: 160, gap: [28, 64], w: [15, 38], valley: [.2, 110, 600],
    body: '#56386e', lit: '#8e5478', shade: '#45305f', haze: '#a2668a', rim: 'rgba(255,200,170,.35)', mist: .6, tex: .4 },
  { name: 'karstd3', depth: 0, seed: 239, hmin: 50, hmax: 150, gap: [40, 100], w: [18, 44], valley: [.12, 140, 640],
    body: '#28193e', lit: '#4a2a58', shade: '#1a1030', haze: '#5e3866', rim: 'rgba(255,190,160,.35)', mist: .5, tex: .7, shore: true },
];
function paintDawnSky() {
  const g = G, P = plane('dawnsky', 0, -g.half - 30, -16, g.half + 30, HORIZON + 30, 1);
  const c = P.ctx, U0 = -g.half - 40, U1 = g.half + 40;
  const sk = c.createLinearGradient(0, -16, 0, HORIZON + 30);
  sk.addColorStop(0, '#1c1a54'); sk.addColorStop(.3, '#423a7c'); sk.addColorStop(.56, '#9a6290');
  sk.addColorStop(.78, '#ee9a7c'); sk.addColorStop(.93, '#ffc88c'); sk.addColorStop(1, '#ffe2aa');
  c.fillStyle = sk; c.fillRect(U0, -16, U1 - U0, HORIZON + 50);
  softEllipse(c, g.moonU, HORIZON - 40, 560, 220, '#ffd59a', .55);   // l'horizon s'embrase du côté du soleil
  softEllipse(c, g.moonU, HORIZON - 60, 220, 100, '#fff1c8', .5);
  const r = rng(77);                                               // les dernières étoiles, tout en haut
  for (let i = 0; i < 90; i++) {
    const v = Math.pow(r(), 2) * 150, a = (1 - v / 150) * .6 * r();
    c.fillStyle = `rgba(255,250,240,${a.toFixed(3)})`; c.fillRect(lerp(U0, U1, r()), v, .9, .9);
  }
  dither(P, 3);
  // des nuages en bandes, éclairés par-dessous en rose et or
  const D = plane('dclouds', 0, -g.half - 30, 90, g.half + 30, HORIZON - 30, 1);
  const nC = noise2(331);
  lowRes(D, 3, (u, v) => {
    const band = Math.exp(-Math.pow((v - 250) / 70, 2));
    const d = smooth(.5, .74, fbm2(nC, u * .0035, v * .03, 5) * (.6 + .6 * band));
    if (d < .01) return null;
    const low = clamp((v - 90) / (HORIZON - 120)), near = Math.exp(-Math.abs(u - g.moonU) / 420);
    const col = hex(mix('#6a4a8a', '#ffb88a', clamp(low * .7 + near * .5)));
    return [col[0], col[1], col[2], d * (110 + 90 * low)];
  });
}
function paintSun() {
  const su = G.moonU, sv = G.moonV;
  const P = plane('sun', 0, su - 200, sv - 200, su + 200, sv + 200, 2);
  const c = P.ctx;
  glow(c, su, sv, 200, '#ffd590', .55);
  glow(c, su, sv, 76, '#fff0c8', .75);
  const d = c.createRadialGradient(su - 6, sv - 6, 0, su, sv, 30);
  d.addColorStop(0, '#fffdf0'); d.addColorStop(.7, '#fff0c0'); d.addColorStop(1, '#ffd27a');
  c.fillStyle = d; c.beginPath(); c.arc(su, sv, 30, 0, Math.PI * 2); c.fill();
}
function paintDawn() {
  G = geometry(HOST);
  layoutTemple();
  G.moonU = -Math.min(360, G.half * .5); G.moonV = HORIZON - 108;   // la « lune » des calculs est ici le soleil
  LIGHTS.length = 0;
  paintDawnSky();
  paintSun();
  KARST_DAWN.forEach(paintKarst);
  const tp = paintTemple();
  if (tp) {                                            // à contre-jour : une silhouette, ses fenêtres restent allumées
    const c = tp.ctx;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-atop';           // seulement sur ce qui est déjà peint
    c.fillStyle = 'rgba(58,30,62,.5)'; c.fillRect(0, 0, tp.el.width, tp.el.height);
    const rg = c.createLinearGradient(0, 0, tp.el.width, 0);
    rg.addColorStop(0, 'rgba(255,170,120,.28)'); rg.addColorStop(.5, 'rgba(255,170,120,0)');
    c.fillStyle = rg; c.fillRect(0, 0, tp.el.width, tp.el.height);
    c.restore();
  }
  prepareLake();
  paintMist();
  const fx = fxBox('temple', .72, L.temple);
  if (tp) lamps(tp, fx);
  // lanternes célestes lâchées, et quelques oiseaux
  let box = HOST.querySelector('.sky-lanterns');
  if (!box) { box = document.createElement('div'); box.className = 'sky-lanterns dawn-sky'; HOST.appendChild(box); }
  box.innerHTML = '';
  if (motionOK()) {
    for (let i = 0; i < 22; i++) {
      const l = document.createElement('i');
      l.className = 'sky-lantern';
      l.style.cssText = `left:${(4 + (i * 41) % 92)}%;--s:${(.5 + (i * 7 % 6) / 10).toFixed(2)};--dur:${14 + (i % 7) * 2.2}s;` +
                        `--delay:${-(i * 1.7).toFixed(1)}s;--sway:${(i % 2 ? -1 : 1) * (10 + i * 2)}px`;
      box.appendChild(l);
    }
    for (let i = 0; i < 5; i++) {
      const b = document.createElement('i');
      b.className = 'dawn-bird';
      b.style.cssText = `top:${(12 + i * 5)}%;--dur:${16 + i * 3}s;--delay:${(1.5 + i * 1.3).toFixed(1)}s;--k:${(.7 + (i % 3) * .2).toFixed(1)}`;
      box.appendChild(b);
    }
  }
  const q = sel => HOST.querySelector(sel);
  [L.dawnsky.el, L.dclouds.el, L.sun.el, L.karstd1.el, L.karstd2.el, L.karstd3.el, L.lake.el, L.mist.el,
   L.temple.el, L.lights.el, fx, box].forEach(el => el && HOST.appendChild(el));
  HOST.classList.add('lamps-lit');
}
// Ouvre / ferme la scène de l'aube (appelé par la cérémonie de spectacle.js)
function decorDawn(host) {
  if (!host || !document.createElement('canvas').getContext) return;
  const S = addScene('dawn', host, DAWN_CFG, paintDawn);
  paintScene(S);
}
function decorDawnEnd() {
  for (let i = SCENES.length - 1; i >= 0; i--) if (SCENES[i].name === 'dawn') SCENES.splice(i, 1);
}

// ═════════ La toile de fond des autres onglets ═════════
// Le même pays, en sourdine : deux rangées de pitons dans la brume, au bas de l'écran,
// derrière le contenu (assez sombres pour que le texte reste bien lisible).
const BACK_CFG = { SCENE_H: 600, HORIZON: 612, reflect: [] };
const KARST_BACK = [
  { name: 'bk1', depth: 0, seed: 71, hmin: 90, hmax: 250, gap: [24, 60], w: [16, 40], valley: [.3, 200, 760],
    body: '#1b1849', lit: '#2d2a6b', shade: '#16133f', haze: '#1a1648', rim: 'rgba(205,205,255,.07)', mist: .6, tex: .35 },
  { name: 'bk2', depth: 0, seed: 83, hmin: 60, hmax: 185, gap: [36, 96], w: [18, 46], valley: [.15, 260, 820],
    body: '#0f0d2c', lit: '#1e1b4c', shade: '#0b0a23', haze: '#15123d', rim: 'rgba(220,215,255,.10)', mist: .6, tex: .7 },
];
function paintBackdrop() {
  G = geometry(HOST);
  G.moonU = -1e6; G.moonV = -400;                     // une lumière venue d'en haut à gauche
  KARST_BACK.forEach(paintKarst);
  const P = plane('bkmist', 0, -G.half - 30, 470, G.half + 30, 614, 1);
  const c = P.ctx, r = rng(3131);
  const mg = c.createLinearGradient(0, 520, 0, 614);
  mg.addColorStop(0, 'rgba(60,52,130,0)'); mg.addColorStop(1, 'rgba(60,52,130,.3)');
  c.fillStyle = mg; c.fillRect(-G.half - 40, 520, 2 * G.half + 80, 96);
  for (let i = 0; i < 22; i++) softEllipse(c, lerp(-G.half, G.half, r()), 560 + r() * 40, 80 + r() * 200, 6 + r() * 12, '#7f78c8', .03 + r() * .05);
}

// ═════════ Les scènes ═════════
// Chaque scène : un élément hôte, ses repères (cfg), sa peinture, et éventuellement son
// animation image par image (frame). On repeint une scène seulement si sa largeur change.
const SCENES = [];
function addScene(name, host, cfg, painter, extra) {
  if (!host) return null;
  const S = Object.assign({ name, host, cfg, painter, G: null, L: {}, LIGHTS: [], litCount: Infinity,
                            lake: null, lastW: 0, timer: null, rain: null }, extra);
  SCENES.push(S);
  return S;
}
function paintScene(S, ahead) {
  if (!ahead && (!S.host.clientWidth || !S.host.clientHeight)) return;
  S.lastW = S.host.clientWidth || document.documentElement.clientWidth;
  use(S);
  try { S.painter(); } catch (e) { console.warn('Décor (' + S.name + ') :', e); }
  keep();
  kickLake();
}
function onResize(S) {
  // scène cachée (autre onglet) : largeur 0, on ne repeint pas pour rien
  if (!S.host.clientWidth || (S.G && Math.abs(S.host.clientWidth - S.lastW) < 8 && S.G.H === S.host.clientHeight)) return;
  clearTimeout(S.timer);
  S.timer = setTimeout(() => { if (S.host.clientWidth) paintScene(S); }, S.G ? 220 : 0);
}
function watch(S) {
  new ResizeObserver(() => onResize(S)).observe(S.host);
  window.addEventListener('resize', () => onResize(S));
  if (S.name === 'home' || S.name === 'fete') {
    S.host.addEventListener('click', ev => onSceneTouch(S, ev));
    S.host.addEventListener('mousemove', ev => onSceneHover(S, ev));
    S.host.addEventListener('click', ev => { const l = ev.target.closest('.fete-lamp'); if (l) lampFly(l); });
  }
}

const HOME_CFG = {
  SCENE_H: 520, HORIZON: 372, WATER_ISLE: 404, TEMPLE_U: 430,
  glows: [['temple', 8, 420, 90, '#ff9a62', .13], [-260, 6, 380, 60, '#c98aa8', .08]],
  reflect: [['sky', 372], ['clouds', 372], ['karst1', 372], ['karst2', 372], ['karst3', 372], ['temple', 404, true]],
};
window.decorIntro = intro;
window._decorScenes = SCENES;           // pour les tests automatiques
window.decorProgress = decorProgress;
window.decorDawn = decorDawn;
window.decorDawnEnd = decorDawnEnd;
window.decorLightsAll = decorLightsAll;

document.addEventListener('DOMContentLoaded', () => {
  if (!document.createElement('canvas').getContext) return;
  addScene('home', document.getElementById('heroStage'), HOME_CFG, paintHome);
  const fete = addScene('fete', document.getElementById('feteStage'), FETE_CFG, paintFete, { frame: feteFrame });
  const back = document.createElement('div');
  back.className = 'backdrop';
  back.setAttribute('aria-hidden', 'true');
  document.body.appendChild(back);
  addScene('backdrop', back, BACK_CFG, paintBackdrop);
  // l'accueil est peint tout de suite (l'ouverture en a besoin) ; s'il est caché, à son apparition
  for (const sc of SCENES) { paintScene(sc); watch(sc); }
  // les Défis (si l'onglet est débloqué) sont peints d'avance, après l'ouverture de l'accueil :
  // la scène est prête dès qu'on arrive sur l'onglet, sans écran vide
  const funTab = document.getElementById('tab-fun');
  if (fete) setTimeout(() => {
    if (!fete.G && funTab && !funTab.classList.contains('hidden')) paintScene(fete, true);
  }, 4500);
});
})();
