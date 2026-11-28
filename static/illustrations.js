// ───────── Illustrations animées de la Documentation ─────────
// Une petite scène par section, dans l'univers du TP (lanternes, barque, laiton, laque) :
// une image pour retenir l'idée. Insérées sous l'introduction de chaque section.
// Animations en SVG (animateMotion / animate) et en CSS ; figées si l'élève a demandé
// « moins d'animations » à son ordinateur.

(function () {
'use strict';

// Morceaux réutilisés : dégradés (chaque figure a son préfixe pour ne pas mélanger les id)
const defs = p => `
  <defs>
    <radialGradient id="${p}lit" cx="50%" cy="58%" r="55%">
      <stop offset="0" stop-color="#fff0c4"/><stop offset=".35" stop-color="#ffb067"/>
      <stop offset=".75" stop-color="#e2442e"/><stop offset="1" stop-color="#8e1c17"/>
    </radialGradient>
    <radialGradient id="${p}off" cx="50%" cy="58%" r="55%">
      <stop offset="0" stop-color="#6b4a5a"/><stop offset=".6" stop-color="#3a2440"/><stop offset="1" stop-color="#24152c"/>
    </radialGradient>
    <radialGradient id="${p}glow"><stop offset="0" stop-color="#ffb067" stop-opacity=".75"/><stop offset="1" stop-color="#ff8040" stop-opacity="0"/></radialGradient>
    <linearGradient id="${p}brass" x1="0" x2="1">
      <stop offset="0" stop-color="#3d2908"/><stop offset=".35" stop-color="#f1cf7e"/><stop offset=".45" stop-color="#fff2c6"/>
      <stop offset=".7" stop-color="#9c6f22"/><stop offset="1" stop-color="#4f360d"/>
    </linearGradient>
    <linearGradient id="${p}water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a2468"/><stop offset="1" stop-color="#110f33"/>
    </linearGradient>
    <linearGradient id="${p}gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".65"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".4"/>
    </linearGradient>
  </defs>`;
// Une lanterne de soie suspendue (allumée ou éteinte), son cordon partant de (x, y)
const lantern = (p, x, y, lit, s = 1, cls = '') => `
  <g class="il-lantern ${lit ? 'is-lit' : ''} ${cls}" transform="translate(${x} ${y}) scale(${s})">
    <line x1="0" y1="0" x2="0" y2="8" stroke="#2a1a24" stroke-width="1"/>
    ${lit ? `<circle class="il-halo" cx="0" cy="20" r="22" fill="url(#${p}glow)"/>` : ''}
    <rect x="-6" y="7" width="12" height="3" rx="1" fill="#3a1410"/>
    <ellipse cx="0" cy="20" rx="10" ry="12" fill="url(#${p}${lit ? 'lit' : 'off'})"/>
    <path d="M-5 9 Q-8 20 -5 31 M0 8 V32 M5 9 Q8 20 5 31" stroke="rgba(60,10,10,.35)" stroke-width=".8" fill="none"/>
    <rect x="-6" y="30" width="12" height="3" rx="1" fill="#3a1410"/>
    <line x1="0" y1="33" x2="0" y2="40" stroke="${lit ? '#f2b84a' : '#5a4a3a'}" stroke-width="1.6"/>
  </g>`;
// La barque (sampan) : coque, toit de bambou, batelier au chapeau conique, lanterne à la proue
const boat = (p, extra = '') => `
  <g class="il-boat">
    <path d="M-34 -8 Q-28 -2 -20 -2 L22 -2 Q29 -2 32 -7 Q26 2 15 2 L-17 2 Q-27 2 -34 -8 Z" fill="#140c1e"/>
    <path d="M-34 -8 Q-28 -2 -20 -2 L22 -2 Q29 -2 32 -7" stroke="rgba(205,198,255,.5)" stroke-width=".8" fill="none"/>
    <path d="M-11 -2 C-11 -11 7 -11 7 -2 Z" fill="#2b2240"/>
    <path d="M17 -2 L18 -10 L21 -10 L22 -2 Z M19.5 -16 a2.2 3.6 0 1 0 .01 0 Z" fill="#0f0a18"/>
    <circle cx="19.5" cy="-17.5" r="1.4" fill="#0f0a18"/>
    <path d="M14.5 -17.6 L19.5 -22 L24.5 -17.6 Z" fill="#2a2448"/><path d="M14.5 -17.6 L19.5 -22 L18.6 -17.8 Z" fill="rgba(214,206,255,.6)"/>
    <line x1="14" y1="-20" x2="27" y2="5" stroke="#0d0815" stroke-width="1"/>
    <path d="M-26 -4 Q-29 -12 -31 -18" stroke="#120a18" stroke-width=".8" fill="none"/>
    <circle cx="-31" cy="-16" r="7" fill="url(#${p}glow)"/>
    <ellipse cx="-31" cy="-16" rx="1.8" ry="2.3" fill="#ffad5e"/>
    ${extra}
  </g>`;
const water = (p, y, w = 520) => `
  <rect x="0" y="${y}" width="${w}" height="${190 - y}" fill="url(#${p}water)"/>
  <g class="il-ripples" stroke="rgba(190,186,255,.18)" stroke-width="1">
    <path d="M30 ${y + 14} h40 M120 ${y + 26} h60 M260 ${y + 12} h34 M360 ${y + 30} h70 M440 ${y + 18} h40"/>
  </g>`;
const code = (x, y, txt, anchor = 'middle', cls = '') =>
  `<text class="il-code ${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${txt}</text>`;

// Un petit poteau de Hanoï (tige de laiton, disques laqués, socle de pierre)
const COLS = ['#dc4646', '#e68c32', '#d2c332', '#50b450', '#3c82d2'];
const pole = (p, x, base, disks, maxW = 52) => {
  let out = `<rect x="${x - 2.5}" y="${base - 58}" width="5" height="58" rx="2.5" fill="url(#${p}brass)"/>`;
  disks.forEach((d, i) => {
    const w = 16 + d * (maxW - 16) / 5, y = base - 10 - i * 10;
    out += `<rect x="${x - w / 2}" y="${y}" width="${w}" height="9" rx="4.5" fill="${COLS[(d - 1) % 5]}"/>` +
           `<rect x="${x - w / 2}" y="${y}" width="${w}" height="9" rx="4.5" fill="url(#${p}gloss)"/>`;
  });
  return out;
};

const ILLUS = {
  // ── Les booléens : allumée ou éteinte
  booleens: p => ({
    caption: 'Un booléen, c\'est comme une lanterne : <b>allumée</b> (<ic>True</ic>) ou <b>éteinte</b> (<ic>False</ic>). Rien entre les deux.',
    svg: `${defs(p)}
      <path d="M40 18 Q260 50 480 18" stroke="#2a1a24" stroke-width="1.2" fill="none"/>
      ${lantern(p, 170, 34, true, 1.5, 'il-pulse')}
      ${lantern(p, 350, 34, false, 1.5)}
      ${code(170, 128, '5 == 5')}${code(170, 150, 'True', 'middle', 'il-true')}
      ${code(350, 128, '3 == 0')}${code(350, 150, 'False', 'middle', 'il-false')}`
  }),

  // ── Les conditions : la barque prend un bras de rivière ou l'autre
  conditions: p => ({
    caption: 'Une condition, c\'est un embranchement : <ic>if</ic> la lanterne est allumée, la barque prend le bras du haut ; <ic>else</ic>, celui du bas.',
    svg: `${defs(p)}${water(p, 0)}
      <path d="M0 96 C120 96 170 96 220 96 C290 96 320 46 470 44" stroke="rgba(150,170,255,.35)" stroke-width="22" fill="none" stroke-linecap="round"/>
      <path d="M220 96 C290 96 320 140 470 142" stroke="rgba(150,170,255,.2)" stroke-width="22" fill="none" stroke-linecap="round"/>
      <path id="${p}route" d="M20 96 C120 96 170 96 220 96 C290 96 320 46 450 44" fill="none"/>
      <line x1="226" y1="62" x2="226" y2="84" stroke="#3b2a2a" stroke-width="2"/>
      ${lantern(p, 226, 30, true, .9, 'il-pulse')}
      ${code(226, 22, 'if poles[source].num_disks == 0:', 'middle', 'il-small')}
      ${code(490, 36, 'if', 'end', 'il-true')}${code(490, 150, 'else', 'end', 'il-false')}
      <g>${boat(p)}<animateMotion dur="7s" repeatCount="indefinite" rotate="auto" keyPoints="0;1;1" keyTimes="0;.85;1" calcMode="linear"><mpath href="#${p}route"/></animateMotion></g>`
  }),

  // ── Les fonctions : une machine qui reçoit les poteaux et renvoie une réponse
  fonctions: p => ({
    caption: 'Une fonction, c\'est une petite machine : on lui donne les <b>paramètres</b> (les poteaux), elle travaille, et elle rend une <b>réponse</b>.',
    svg: `${defs(p)}
      <g class="il-slide-in">${pole(p, 70, 120, [3, 2, 1], 44)}<rect x="40" y="120" width="60" height="5" rx="2" fill="#3d3775"/></g>
      ${code(70, 150, 'poles', 'middle', 'il-small')}
      <path d="M118 92 h40" stroke="#f5c15a" stroke-width="2" marker-end="url(#${p}arrow)"/>
      <defs><marker id="${p}arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#f5c15a"/></marker></defs>
      <rect x="168" y="44" width="184" height="96" rx="12" fill="#1e1a52" stroke="rgba(245,193,90,.55)"/>
      <path d="M156 50 Q260 18 364 50 Z" fill="#2c2a68" stroke="#7d2422" stroke-width="2"/>
      ${code(260, 96, 'is_game_over(poles)')}
      <g class="il-blink"><rect x="196" y="110" width="12" height="14" rx="2" fill="#ffd690"/><rect x="254" y="110" width="12" height="14" rx="2" fill="#ffd690"/><rect x="312" y="110" width="12" height="14" rx="2" fill="#ffd690"/></g>
      <path d="M362 92 h40" stroke="#f5c15a" stroke-width="2" marker-end="url(#${p}arrow)"/>
      <g class="il-pop">${lantern(p, 450, 42, true, 1.2)}</g>
      ${code(450, 150, 'True', 'middle', 'il-true')}`
  }),

  // ── return : la barque rapporte la valeur à celui qui l'a envoyée
  retour: p => ({
    caption: '<ic>return</ic>, c\'est la barque qui <b>rapporte</b> la réponse au quai d\'où on l\'a envoyée. Après <ic>return</ic>, la fonction s\'arrête.',
    svg: `${defs(p)}${water(p, 70)}
      <rect x="10" y="64" width="78" height="10" rx="2" fill="#3b2a2a"/>${code(48, 52, 'appel', 'middle', 'il-small')}
      <ellipse cx="452" cy="74" rx="60" ry="12" fill="#183040"/>
      <g class="il-take">${lantern(p, 452, 20, true, 1)}</g>
      ${code(452, 112, 'la réponse', 'middle', 'il-small')}
      <path id="${p}go" d="M110 82 C220 70 320 70 400 80 C330 102 220 104 110 92" fill="none" stroke="rgba(245,193,90,.25)" stroke-dasharray="4 6"/>
      <g>${boat(p, `<g class="il-cargo">${lantern(p, 0, -34, true, .55)}</g>`)}
        <animateMotion dur="8s" repeatCount="indefinite" rotate="auto"><mpath href="#${p}go"/></animateMotion></g>
      ${code(260, 150, 'return True', 'middle', 'il-true')}`
  }),

  // ── Les boucles : la barque fait plusieurs fois le tour de l'îlot
  boucles: p => ({
    caption: '<ic>for tour in range(3):</ic> la barque fait <b>trois fois</b> le tour de l\'îlot ; à chaque tour, la variable <ic>tour</ic> vaut 0, puis 1, puis 2.',
    svg: `${defs(p)}${water(p, 30)}
      <ellipse cx="260" cy="96" rx="58" ry="20" fill="#183040"/><ellipse cx="260" cy="90" rx="40" ry="12" fill="#1e3a44"/>
      <path d="M244 88 L250 66 L256 88 Z M262 88 L270 58 L278 88 Z" fill="#0c1a22"/>
      <path id="${p}loop" d="M260 52 A150 48 0 1 1 259.9 52 Z" fill="none" stroke="rgba(245,193,90,.22)" stroke-dasharray="4 6"/>
      <g>${boat(p)}<animateMotion dur="9s" repeatCount="indefinite" rotate="auto"><mpath href="#${p}loop"/></animateMotion></g>
      <g class="il-count">
        <text class="il-code il-big c0" x="470" y="40" text-anchor="middle">tour = 0</text>
        <text class="il-code il-big c1" x="470" y="40" text-anchor="middle">tour = 1</text>
        <text class="il-code il-big c2" x="470" y="40" text-anchor="middle">tour = 2</text>
      </g>`
  }),

  // ── yield : une lanterne à la fois, et la fonction attend la suivante
  yield: p => ({
    caption: '<ic>yield</ic> donne <b>une</b> lanterne, puis la fonction <b>attend</b> qu\'on lui demande la suivante… et reprend exactement où elle s\'était arrêtée.',
    svg: `${defs(p)}
      <rect x="30" y="58" width="120" height="74" rx="8" fill="#3a1414" stroke="rgba(245,193,90,.45)"/>
      <path d="M22 62 Q90 30 158 62 Z" fill="#6e2420"/>
      ${code(90, 104, 'def lanternes():', 'middle', 'il-small')}
      <path d="M170 60 Q330 30 500 60" stroke="#2a1a24" stroke-width="1.2" fill="none"/>
      <g class="il-y y1">${lantern(p, 240, 46, true, 1)}</g>
      <g class="il-y y2">${lantern(p, 330, 41, true, 1)}</g>
      <g class="il-y y3">${lantern(p, 420, 46, true, 1)}</g>
      <g class="il-pause">${code(285, 140, '⏸ attend', 'middle', 'il-small')}${code(375, 140, '⏸ attend', 'middle', 'il-small')}</g>
      ${code(240, 30, 'yield', 'middle', 'il-small il-true')}${code(330, 24, 'yield', 'middle', 'il-small il-true')}${code(420, 30, 'yield', 'middle', 'il-small il-true')}`
  }),

  // ── La récursion : chaque appel ouvre une pagode plus petite, jusqu'au cas de base
  recursion: p => ({
    caption: 'Chaque appel ouvre une pagode <b>plus petite</b> : <ic>hanoi(3)</ic> appelle <ic>hanoi(2)</ic>, qui appelle <ic>hanoi(1)</ic>… jusqu\'au <b>cas de base</b> ; puis tout remonte.',
    svg: `${defs(p)}
      <g class="il-rec r3"><rect x="40" y="18" width="440" height="140" rx="14" fill="rgba(245,193,90,.05)" stroke="rgba(245,193,90,.55)"/>${code(60, 40, 'hanoi(3)', 'start')}</g>
      <g class="il-rec r2"><rect x="110" y="48" width="300" height="100" rx="12" fill="rgba(245,193,90,.06)" stroke="rgba(245,193,90,.6)"/>${code(128, 68, 'hanoi(2)', 'start')}</g>
      <g class="il-rec r1"><rect x="180" y="76" width="160" height="62" rx="10" fill="rgba(66,220,163,.10)" stroke="rgba(66,220,163,.75)"/>${code(198, 96, 'hanoi(1)', 'start')}${code(260, 124, 'cas de base ✓', 'middle', 'il-small il-true')}</g>
      <g class="il-rec-back">${code(470, 150, '↩ remonte', 'end', 'il-small')}</g>`
  }),

  // ── Accéder à un objet : poles['A'].num_disks
  objets: p => ({
    caption: '<ic>poles[\'A\']</ic> va chercher <b>le poteau A</b> ; <ic>.num_disks</ic> lui demande <b>combien de disques</b> il porte.',
    svg: `${defs(p)}
      <rect x="30" y="132" width="180" height="8" rx="3" fill="#3d3775"/>
      ${pole(p, 120, 132, [5, 3, 1], 70)}
      ${code(120, 160, 'A', 'middle', 'il-small')}
      <g class="il-scan"><circle cx="0" cy="0" r="13" fill="none" stroke="#f5c15a" stroke-width="2.4"/><line x1="9" y1="9" x2="19" y2="19" stroke="#f5c15a" stroke-width="3" stroke-linecap="round"/></g>
      <path d="M200 70 C240 60 260 60 290 64" stroke="rgba(245,193,90,.5)" stroke-width="1.4" fill="none" stroke-dasharray="3 4"/>
      ${code(300, 60, 'poles[\'A\']', 'start')}
      ${code(300, 96, '.num_disks', 'start')}
      <g class="il-count">
        <text class="il-code il-big c0" x="300" y="134" text-anchor="start">→ 1</text>
        <text class="il-code il-big c1" x="300" y="134" text-anchor="start">→ 2</text>
        <text class="il-code il-big c2 il-true" x="300" y="134" text-anchor="start">→ 3</text>
      </g>`
  }),

  // ── Tester et déboguer : le bug est une luciole qu'on finit par attraper
  deboguer: p => ({
    caption: 'Un bug, c\'est une luciole qui s\'échappe. <b>▶ Tester</b> montre où elle se cache (❌), et un <ic>print()</ic> bien placé aide à l\'attraper.',
    svg: `${defs(p)}
      ${[0, 1, 2].map(i => `<g transform="translate(36 ${30 + i * 40})"><rect width="220" height="30" rx="8" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.1)"/>
        <text class="il-code il-small" x="14" y="20">cas ${i + 1}</text>
        <text class="il-code il-small ${i === 1 ? 'il-false' : 'il-true'}" x="206" y="20" text-anchor="end">${i === 1 ? '❌ raté' : '✅ réussi'}</text></g>`).join('')}
      <path d="M380 78 h60 v62 q-30 12 -60 0 Z" fill="rgba(160,200,255,.08)" stroke="rgba(200,220,255,.4)"/>
      <rect x="376" y="70" width="68" height="10" rx="3" fill="#6e4a2a"/>
      ${code(410, 160, 'print()', 'middle', 'il-small')}
      <path id="${p}fly" d="M150 70 C240 10 330 120 300 60 C280 20 420 30 410 110" fill="none"/>
      <g><circle r="9" fill="rgba(214,255,120,.25)"/><circle r="2.6" fill="#f4ffb4"/>
        <animateMotion dur="6s" repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;.8;1" calcMode="linear"><mpath href="#${p}fly"/></animateMotion></g>`
  }),
};

function build() {
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let k = 0;
  for (const id of Object.keys(ILLUS)) {
    const body = document.querySelector('#' + id + ' .doc-body');
    if (!body || body.querySelector('.doc-illus')) continue;
    const { svg, caption } = ILLUS[id]('il' + (k++) + '-');
    const fig = document.createElement('figure');
    fig.className = 'doc-illus il-' + id;
    fig.innerHTML = `<svg viewBox="0 0 520 170" role="img" aria-label="${caption.replace(/<[^>]+>/g, '').replace(/"/g, '&quot;')}">${svg}</svg>` +
                    `<figcaption>${caption}</figcaption>`;
    const first = body.querySelector('.sub');
    body.insertBefore(fig, first ? first.nextSibling : body.firstChild);
    if (reduced) { const s = fig.querySelector('svg'); if (s.pauseAnimations) s.pauseAnimations(); }
  }
}
document.addEventListener('DOMContentLoaded', build);
})();
